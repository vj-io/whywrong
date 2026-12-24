// Ask a model for rules that could explain a student's answers, then find out by running them.
// Used by /api/synthesize and by eval/synthesis.ts, so both measure the same thing.
import { scoreCandidate } from '../engine/index.ts';
import type { Answer, Item, Response, SkillPack } from '../engine/index.ts';
import type { Candidate, SynthResponse } from '../lib/synth.ts';
import { callModelJson } from './llm.ts';
import type { ModelFn } from './llm.ts';
import { PACK_BRIEFS, examplesFor } from './packs.ts';
import { asData, loadPrompt } from './prompt.ts';
import { MAX_CODE, RuleRefused, compileRule } from './sandbox.ts';

const MAX_CANDIDATES = 5;

export interface SynthRequest {
  pack: SkillPack;
  pool: Item[];
  log: Response[];
  /** Evaluation only: a library rule that is hidden, so it must not appear among the examples. */
  hide?: string;
  ask?: ModelFn;
}

function promptFor({ pack, log, hide }: SynthRequest) {
  const { schema, procedure } = PACK_BRIEFS[pack.id];
  return loadPrompt('synthesize', {
    'pack.name': pack.name,
    'pack.gradeBand': pack.gradeBand,
    'pack.description': pack.description,
    dataSchema: schema,
    correctProcedure: procedure,
    fewShot: examplesFor(pack.id, hide).map((e) => JSON.stringify(e)).join('\n'),
    rows: log.map(({ item, answer }, i) => {
      const correct = pack.correct(item);
      return `Q${i + 1}. ${asData(item.prompt)}   data: ${JSON.stringify(item.data)}   student: ${asData(pack.display(item, answer))}   correct: ${pack.display(item, correct)}   ${answer === correct ? 'right' : 'WRONG'}`;
    }).join('\n'),
  });
}

const text = (v: unknown, max: number, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);

/** Run one proposed rule on every question and compare it with what the student did. */
export function testCandidate(raw: Record<string, unknown>, id: string, { pack, pool, log }: SynthRequest): Candidate {
  const code = typeof raw.code === 'string' ? raw.code : '';
  const base = {
    id, name: text(raw.name, 80, 'Unnamed rule'), description: text(raw.description, 300), studentVoice: text(raw.studentVoice, 300),
    code: code.slice(0, MAX_CODE),
  };
  try {
    const rule = compileRule(code, pack.id);
    const table: Record<string, Answer | null> = {};
    for (const item of pool) {
      const answer = rule.apply(item.data);
      table[item.id] = answer === pack.correct(item) ? null : answer;
    }
    const fit = scoreCandidate(pack, log, (item) => table[item.id]);
    return { ...base, fit, ...(fit.accepted ? { table } : {}) };
  } catch (e) {
    if (!(e instanceof RuleRefused)) throw e;
    const wrongTotal = log.filter((r) => r.answer !== pack.correct(r.item)).length;
    return { ...base, rejected: e.message, fit: { wrongTotal, reproduced: 0, contradicted: 0, accepted: false } };
  }
}

export async function synthesizeRules(req: SynthRequest): Promise<SynthResponse> {
  const started = Date.now();
  const { value, model } = await callModelJson({ tier: 'smart', ...promptFor(req), maxTokens: 8000 }, ({ candidates }) =>
    (Array.isArray(candidates) ? { candidates } : 'Your last reply had no "candidates" list. Reply with only the JSON object described above.'), req.ask);
  const candidates = value.candidates
    .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
    .slice(0, MAX_CANDIDATES)
    .map((c, i) => testCandidate(c, `synth-${i + 1}`, req))
    .sort((a, b) => Number(b.fit.accepted) - Number(a.fit.accepted) || Number(!!a.rejected) - Number(!!b.rejected) || b.fit.reproduced - a.fit.reproduced || a.code.length - b.code.length);
  return { candidates, tried: candidates.length, model, ms: Date.now() - started };
}
