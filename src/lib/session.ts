// Pure functions between the diagnostic engine and the saved record.
// A SessionRecord is plain JSON; the engine Session is always rebuilt from it, so
// reload, replay and React strict mode cannot double-count an answer.
import {
  CORRECT_ID, OTHER_ID, createSession, diagnoseBatch, packById, ranked, requirements, status,
} from '@/engine';
import type { Answer, NextStep, Ranked, Requirements, Session, SkillPack, Status } from '@/engine';
import { tableBug, type SynthRule } from './tableBug';
import { worksheetItems } from './worksheet';

export const POOL_SIZE = 80;

export interface Seal { itemId: string; hypothesisId: string; answer: Answer; confidence: number; nonce: string; commitment: string }
export interface PredictionRecord extends Seal { actual: Answer; hit: boolean }
export type RepairResult = 'repaired_for_now' | 'still_there';

export interface SessionRecord {
  id: string;
  /** Set when the check is saved to the class; null for a one-off check. */
  studentId: string | null;
  createdAt: string;
  packId: string;
  seed: number;
  poolSize: number;
  mode: 'live' | 'batch';
  log: { itemId: string; answer: Answer }[];
  /** Sealed for the question now on screen, before it is answered. */
  pending?: Seal;
  predictions: PredictionRecord[];
  synthesized: SynthRule[];
  maxItems?: number;
  /** Library rules hidden for the "unknown pattern" demo. */
  exclude?: string[];
  /** Simulated students are always labelled as such. */
  demo?: string;
  simulated?: boolean;
  outcome: { state: Status['state']; hypothesisId?: string; confidence: number };
  repair?: { retest: { itemId: string; answer: Answer }[]; result: RepairResult };
}

export function newRecord(opts: { packId: string; seed: number; exclude?: string[]; demo?: string }): SessionRecord {
  return {
    id: crypto.randomUUID(),
    studentId: null,
    createdAt: new Date().toISOString(),
    packId: opts.packId,
    seed: opts.seed,
    poolSize: POOL_SIZE,
    mode: 'live',
    log: [],
    predictions: [],
    synthesized: [],
    exclude: opts.exclude,
    demo: opts.demo,
    simulated: opts.demo ? true : undefined,
    outcome: { state: 'probing', confidence: 0 },
  };
}

/** Rebuild the engine session from a record. */
export function loadSession(r: SessionRecord): Session {
  const pack = packById(r.packId);
  const synth = r.synthesized.map(tableBug);
  if (r.mode === 'batch') {
    const items = worksheetItems(pack, r.seed);
    const log = r.log.flatMap((e) => {
      const item = items.find((i) => i.id === e.itemId);
      return item ? [{ item, answer: e.answer }] : [];
    });
    return diagnoseBatch(pack, log).session;
  }
  const s = createSession(pack, {
    seed: r.seed, poolSize: r.poolSize, ...(r.exclude ? { exclude: r.exclude } : {}), ...(r.maxItems ? { maxItems: r.maxItems } : {}),
  }, synth);
  for (const e of r.log) {
    const item = s.pool.find((i) => i.id === e.itemId);
    if (item) s.log.push({ item, answer: e.answer });
  }
  s.predictions = r.predictions.map(({ itemId, hypothesisId, answer, confidence, actual, hit }) => ({ itemId, hypothesisId, answer, confidence, actual, hit }));
  return s;
}

export function outcomeOf(s: Session): SessionRecord['outcome'] {
  const st = status(s);
  return {
    state: st.state,
    hypothesisId: st.state === 'diagnosed' ? st.hypothesisId : undefined,
    confidence: st.state === 'probing' ? 0 : st.confidence,
  };
}

/** Record one answer. Ignores a repeat for a question already in the log. */
export function answerRecord(r: SessionRecord, step: NextStep, answer: Answer): SessionRecord {
  if (r.log.some((e) => e.itemId === step.item.id)) return r;
  const seal = r.pending?.itemId === step.item.id ? r.pending : undefined;
  const next: SessionRecord = {
    ...r,
    log: [...r.log, { itemId: step.item.id, answer }],
    predictions: seal ? [...r.predictions, { ...seal, actual: answer, hit: answer === seal.answer }] : r.predictions,
    pending: undefined,
  };
  return { ...next, outcome: outcomeOf(loadSession(next)) };
}

/** Add a rule found by the language model. It must still earn its diagnosis on new questions. */
export function addRule(r: SessionRecord, rule: SynthRule, extraQuestions = 8): SessionRecord {
  const next: SessionRecord = {
    ...r,
    synthesized: [...r.synthesized, rule],
    maxItems: Math.max(r.maxItems ?? 16, r.log.length + extraQuestions),
    pending: undefined,
  };
  return { ...next, outcome: outcomeOf(loadSession(next)) };
}

/** A finished paper worksheet as a record. `answers` lines up with worksheetItems(pack, seed). */
export function batchRecord(packId: string, seed: number, answers: (Answer | null)[], studentId: string | null, simulated = false): SessionRecord {
  const items = worksheetItems(packById(packId), seed);
  const base: SessionRecord = {
    ...newRecord({ packId, seed }),
    mode: 'batch',
    poolSize: 120,
    studentId,
    simulated: simulated || undefined,
    log: items.flatMap((item, i) => (answers[i] ? [{ itemId: item.id, answer: answers[i]! }] : [])),
  };
  return { ...base, outcome: outcomeOf(loadSession(base)) };
}

export const isSynth = (s: Session, id: string) => s.hyps.some((h) => h.id === id && h.synthesized);

export function hypothesisName(s: Session, id: string): string {
  if (id === CORRECT_ID) return 'No misconception';
  if (id === OTHER_ID) return 'Something not in my library';
  return s.hyps.find((h) => h.id === id)?.bug?.name ?? s.pack.bugs.find((b) => b.id === id)?.name ?? 'Unknown rule';
}

/** The six checks for the leading suspect, or null while no rule is leading. */
export function suspectChecks(s: Session): { suspect: Ranked; checks: Requirements } | null {
  if (!s.log.length) return null;
  const top = ranked(s)[0];
  return top.kind === 'bug' ? { suspect: top, checks: requirements(s, top) } : null;
}

const PACK_CODES: Record<string, string> = { fractions: 'FRAC', decimals: 'DEC', subtraction: 'SUB', integers: 'INT', order: 'ORD' };
export const sheetCode = (packId: string, seed: number) => `WW-${PACK_CODES[packId]}-${seed}`;
export function parseSheetCode(code: string): { pack: SkillPack; seed: number } | null {
  const m = code.trim().toUpperCase().match(/^WW-([A-Z]+)-(\d{1,6})$/);
  const packId = m && Object.keys(PACK_CODES).find((k) => PACK_CODES[k] === m[1]);
  return packId ? { pack: packById(packId), seed: Number(m![2]) } : null;
}
