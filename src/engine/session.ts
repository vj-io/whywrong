// A diagnostic session: choose the next question, update beliefs, seal a falsifiable
// prediction once a misconception is suspected, and decide when to stop.
//
// The engine treats a diagnosis like a small experiment. Before it names a misconception it must:
//   1. reach high posterior confidence,
//   2. reproduce at least 75% of the student's wrong answers exactly (fit),
//   3. see the error on at least 70% of the questions where the rule predicts one (consistency),
//   4. have predicted a wrong answer IN ADVANCE and been right (a sealed prediction),
//   5. see the error on four different kinds of question (sensitivity), and
//   6. see correct answers on three kinds of question where the rule predicts none (specificity).
// If it cannot do that, it says so ("unmodeled" / "inconclusive") instead of guessing.
//
// The session state is plain JSON (pack id, seed, response log, synthesised bugs),
// so it can live in localStorage and be replayed anywhere.
import type { Answer, Bug, Hypothesis, Item, ModelParams, Response, SkillPack } from './types.ts';
import { DEFAULT_PARAMS } from './types.ts';
import { buildHypotheses, expectedInfoGain, posterior } from './inference.ts';
import type { PriorWeights } from './inference.ts';
import { makeRng } from './rng.ts';

export interface SessionConfig {
  seed: number;
  poolSize: number;
  minItems: number;
  maxItems: number;
  /** Posterior the top hypothesis must reach before the engine will stop. */
  confidence: number;
  /** Start sealing predictions once a bug hypothesis reaches this posterior. */
  predictAt: number;
  /** A diagnosis must reproduce at least this share of the student's wrong answers. */
  minExplainedShare: number;
  /** Of the questions where the rule predicts an error, the student must make that error on at least this share. */
  minConsistency: number;
  /** Live mode: the error must be seen on this many different question types (if the bug applies to that many). */
  sensitivityTemplates: number;
  /** Live mode: the student must answer correctly on this many different question types where the bug predicts no error. */
  specificityControls: number;
  /** Stop with "no rule I know" only after this many wrong answers the best rule cannot reproduce. */
  minUnexplained: number;
  /** 'adaptive' picks by expected information gain; 'random' is the baseline used in the evaluation. */
  policy: 'adaptive' | 'random';
  /** 'live' asks questions one at a time. 'batch' scores a finished paper worksheet, so nothing can be predicted in advance. */
  mode: 'live' | 'batch';
  params: ModelParams;
  prior?: PriorWeights;
  /** Library bug ids to hide from the engine (open-world evaluation only). */
  exclude?: string[];
}

export const DEFAULT_CONFIG: SessionConfig = {
  seed: 1,
  poolSize: 80,
  minItems: 4,
  maxItems: 16,
  confidence: 0.92,
  predictAt: 0.7,
  minExplainedShare: 0.75,
  minConsistency: 0.7,
  sensitivityTemplates: 4,
  specificityControls: 3,
  minUnexplained: 4,
  policy: 'adaptive',
  mode: 'live',
  params: DEFAULT_PARAMS,
};

export interface SealedPrediction { itemId: string; hypothesisId: string; answer: Answer; confidence: number }

export interface Session {
  pack: SkillPack;
  config: SessionConfig;
  pool: Item[];
  hyps: Hypothesis[];
  log: Response[];
  /** Predictions sealed before the student answered, with whether they came true. */
  predictions: (SealedPrediction & { actual?: Answer; hit?: boolean })[];
}

export function createSession(pack: SkillPack, config: Partial<SessionConfig> = {}, synthesized: Bug[] = []): Session {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  return {
    pack,
    config: cfg,
    pool: pack.generate(cfg.seed, cfg.poolSize),
    hyps: buildHypotheses(pack, { prior: cfg.prior, exclude: cfg.exclude, extra: synthesized }),
    log: [],
    predictions: [],
  };
}

export const belief = (s: Session): number[] => posterior(s.pack, s.hyps, s.log, s.config.params);

export interface Ranked { id: string; kind: Hypothesis['kind']; p: number; hypothesis: Hypothesis }
export function ranked(s: Session): Ranked[] {
  const b = belief(s);
  return s.hyps.map((h, i) => ({ id: h.id, kind: h.kind, p: b[i], hypothesis: h })).sort((x, y) => y.p - x.p);
}

/** How one logged response lines up with one hypothesis. */
export interface Evidence {
  item: Item;
  answer: Answer;
  correct: Answer;
  predicted?: Answer;
  /**
   * explained              wrong answer the rule predicted exactly
   * unexplained            wrong answer the rule did not predict
   * control_passed         rule predicted a correct answer and the student gave it
   * expected_error_missing rule predicted a wrong answer but the student was right
   */
  verdict: 'explained' | 'unexplained' | 'control_passed' | 'expected_error_missing';
}
export function evidenceFor(s: Session, h: Hypothesis): Evidence[] {
  return s.log.map((r) => {
    const correct = s.pack.correct(r.item);
    const predicted = h.predict?.(r.item);
    let verdict: Evidence['verdict'];
    if (r.answer === correct) verdict = predicted !== undefined && predicted !== correct ? 'expected_error_missing' : 'control_passed';
    else verdict = predicted === r.answer ? 'explained' : 'unexplained';
    return { item: r.item, answer: r.answer, correct, predicted, verdict };
  });
}

export interface Tally {
  wrong: number;
  explained: number;
  unexplained: number;
  /** explained / wrong, or 0 when there are no wrong answers. */
  explainedShare: number;
  /** Questions where the rule predicted an error but the student answered correctly. */
  missing: number;
  /** explained / (explained + missing): how reliably the predicted error actually shows up. */
  consistency: number;
  explainedTemplates: Set<string>;
  controlsPassed: number;
  /** Question types on which the student answered correctly where the rule predicts a correct answer. */
  controlTemplates: Set<string>;
}
export function tally(s: Session, h: Hypothesis): Tally {
  const ev = evidenceFor(s, h);
  const explained = ev.filter((e) => e.verdict === 'explained');
  const unexplained = ev.filter((e) => e.verdict === 'unexplained').length;
  const wrong = explained.length + unexplained;
  const missing = ev.filter((e) => e.verdict === 'expected_error_missing').length;
  return {
    wrong,
    explained: explained.length,
    unexplained,
    explainedShare: wrong ? explained.length / wrong : 0,
    missing,
    consistency: explained.length + missing ? explained.length / (explained.length + missing) : 0,
    explainedTemplates: new Set(explained.map((e) => e.item.template)),
    controlsPassed: ev.filter((e) => e.verdict === 'control_passed').length,
    controlTemplates: new Set(ev.filter((e) => e.verdict === 'control_passed').map((e) => e.item.template)),
  };
}

/** Question types in the pool on which a hypothesis predicts an error, and those on which it has control items. */
function reach(s: Session, h: Hypothesis): { errorTemplates: Set<string>; controlTemplates: Set<string> } {
  const errorTemplates = new Set<string>(), controlTemplates = new Set<string>();
  for (const it of s.pool) (h.predict!(it) !== s.pack.correct(it) ? errorTemplates : controlTemplates).add(it.template);
  return { errorTemplates, controlTemplates };
}

/** What a suspected bug still has to show before it can be called a diagnosis. */
export interface Requirements {
  confident: boolean;
  fits: boolean;
  consistent: boolean;
  predictionConfirmed: boolean;
  sensitivity: boolean;
  specificity: boolean;
}
export function requirements(s: Session, r: Ranked): Requirements {
  const t = tally(s, r.hypothesis);
  const live = s.config.mode === 'live';
  const rc = reach(s, r.hypothesis);
  return {
    confident: r.p >= s.config.confidence,
    fits: t.explained >= 2 && t.explainedShare >= s.config.minExplainedShare,
    consistent: t.consistency >= s.config.minConsistency,
    predictionConfirmed: !live || s.predictions.some((p) => p.hit && p.hypothesisId === r.id),
    sensitivity: !live || t.explainedTemplates.size >= Math.min(s.config.sensitivityTemplates, rc.errorTemplates.size),
    specificity: !live || t.controlTemplates.size >= Math.min(s.config.specificityControls, rc.controlTemplates.size),
  };
}

const templatesIn = (items: Item[]) => new Set(items.map((i) => i.template));

/** Per question type: how many wrong answers, and how many correct answers in a row since the last wrong one. */
function templateHistory(s: Session): Map<string, { wrong: number; correctSince: number }> {
  const h = new Map<string, { wrong: number; correctSince: number }>();
  for (const r of s.log) {
    const e = h.get(r.item.template) ?? { wrong: 0, correctSince: 0 };
    if (r.answer === s.pack.correct(r.item)) e.correctSince++; else { e.wrong++; e.correctSince = 0; }
    h.set(r.item.template, e);
  }
  return h;
}
/** Question types with a wrong answer that has not yet been followed by two correct answers ("was that just a slip?"). */
function openSlipTemplates(s: Session): Set<string> {
  return new Set([...templateHistory(s)].filter(([, e]) => e.wrong > 0 && e.correctSince < 2).map(([t]) => t));
}
/** True when some question type has two or more wrong answers that the given rule does not reproduce. */
function repeatedUnexplained(s: Session, h: Hypothesis | undefined): boolean {
  const counts = new Map<string, number>();
  for (const r of s.log) {
    const correct = s.pack.correct(r.item);
    if (r.answer === correct || h?.predict?.(r.item) === r.answer) continue;
    counts.set(r.item.template, (counts.get(r.item.template) ?? 0) + 1);
  }
  return [...counts.values()].some((c) => c >= 2);
}

export type Status =
  | { state: 'probing' }
  /** A named misconception that passed every check. */
  | { state: 'diagnosed'; hypothesisId: string; confidence: number }
  /** Every question type answered correctly; any wrong answer was re-tested and looked like a slip. */
  | { state: 'mastery'; confidence: number }
  /** Systematic errors that no known rule explains. The app should try rule synthesis, then tell the teacher. */
  | { state: 'unmodeled'; confidence: number; unexplained: number }
  /** Ran out of questions without enough evidence either way. */
  | { state: 'inconclusive'; best: string; confidence: number };

export function status(s: Session): Status {
  const r = ranked(s);
  const top = r[0];
  const n = s.log.length;
  const live = s.config.mode === 'live';
  const wrong = s.log.filter((x) => x.answer !== s.pack.correct(x.item)).length;
  const bestBug = r.find((x) => x.kind === 'bug');
  const bugTally = bestBug ? tally(s, bestBug.hypothesis) : null;
  const unexplained = bugTally ? bugTally.unexplained : wrong;
  const explained = bugTally ? bugTally.explained : 0;

  if (n >= s.config.minItems) {
    if (top.kind === 'bug') {
      const req = requirements(s, top);
      if (Object.values(req).every(Boolean)) return { state: 'diagnosed', hypothesisId: top.id, confidence: top.p };
    }
    if (top.kind === 'correct' && top.p >= s.config.confidence) {
      const covered = !live || [...templatesIn(s.pool)].every((t) => s.log.some((x) => x.item.template === t));
      // A sheet cannot ask again, so on paper only a single wrong answer may pass as a slip.
      const slipsCleared = live ? openSlipTemplates(s).size === 0 : wrong <= 1;
      if (covered && slipsCleared && wrong / n <= 0.25) return { state: 'mastery', confidence: top.p };
    }
    // Errors that the best available rule cannot reproduce: stop and say so.
    if (unexplained >= s.config.minUnexplained && unexplained > explained) return { state: 'unmodeled', confidence: top.p, unexplained };
    // The same question type failed repeatedly with no rule to explain it: that is a pattern, not a slip.
    // Four are needed so that rule synthesis can still accept the right rule (3 reproduced, 75%) after one slip.
    if (top.kind !== 'bug' && unexplained >= s.config.minUnexplained && repeatedUnexplained(s, bestBug?.hypothesis)) return { state: 'unmodeled', confidence: top.p, unexplained };
  }
  if (n >= s.config.maxItems) {
    if (wrong >= 3 && (!bugTally || bugTally.explainedShare < s.config.minExplainedShare)) return { state: 'unmodeled', confidence: top.p, unexplained };
    return { state: 'inconclusive', best: top.id, confidence: top.p };
  }
  return { state: 'probing' };
}

export type Purpose =
  /** No leading explanation yet: ask whatever separates the hypotheses fastest. */
  | 'explore'
  /** A bug is suspected: ask a question where it predicts a specific wrong answer. */
  | 'test_prediction'
  /** A bug is suspected: ask a question where it predicts a correct answer. */
  | 'control'
  /** The student looks secure: ask a question type not seen yet. */
  | 'coverage'
  /** One wrong answer on an otherwise secure type: ask that type again. */
  | 'slip_check';

export interface NextStep { item: Item; purpose: Purpose; infoGain: number; sealed?: SealedPrediction }

/** Choose the next item. Returns null when the session is finished. */
export function nextItem(s: Session): NextStep | null {
  if (status(s).state !== 'probing') return null;
  const used = new Set(s.log.map((r) => r.item.id));
  const candidates = s.pool.filter((it) => !used.has(it.id));
  if (!candidates.length) return null;
  const b = belief(s);
  const top = ranked(s)[0];
  const suspect = top.kind === 'bug' && top.p >= s.config.predictAt ? top : null;
  const gainOf = (it: Item) => expectedInfoGain(s.pack, s.hyps, b, it, s.config.params);
  const seenTemplates = templatesIn(s.log.map((r) => r.item));
  const lastTemplate = s.log.at(-1)?.item.template;

  /** Highest information gain, with optional preference for some templates and a nudge toward variety. */
  const pickBest = (from: Item[], prefer?: (it: Item) => boolean): Item => {
    let best = from[0], bestScore = -Infinity;
    for (const it of from) {
      const score = gainOf(it) + (prefer?.(it) ? 10 : 0) - (it.template === lastTemplate ? 0.02 : 0);
      if (score > bestScore) { best = it; bestScore = score; }
    }
    return best;
  };

  let chosen: Item;
  let purpose: Purpose = 'explore';
  if (s.config.policy === 'random') {
    chosen = makeRng(s.config.seed * 7919 + s.log.length).pick(candidates);
    if (suspect) purpose = suspect.hypothesis.predict!(chosen) !== s.pack.correct(chosen) ? 'test_prediction' : 'control';
  } else if (suspect) {
    const predictsError = (it: Item) => suspect.hypothesis.predict!(it) !== s.pack.correct(it);
    const probes = candidates.filter(predictsError);
    const controls = candidates.filter((it) => !predictsError(it));
    const req = requirements(s, suspect);
    const t = tally(s, suspect.hypothesis);
    const needsProbe = !req.predictionConfirmed || !req.sensitivity || !req.fits || !req.consistent || !req.confident;
    const needsControl = !req.specificity;
    // Alternate: confirm a prediction first, then check a control, then widen to a new question type.
    const hits = s.predictions.filter((p) => p.hit && p.hypothesisId === suspect.id).length;
    const wantControl = needsControl && controls.length > 0 && (!needsProbe || hits > t.controlTemplates.size || !probes.length);
    // The question type for a test is drawn at random from the types not yet tried. The engine's own
    // beliefs must not steer this choice: a rule it has never heard of can only be caught on a
    // question type the suspected rule gets wrong, and it cannot know in advance which one that is.
    const rng = makeRng(s.config.seed * 104729 + s.log.length * 31 + 7);
    const fresh = (from: Item[], tried: Set<string>) => {
      const types = [...templatesIn(from)].filter((x) => !tried.has(x)).sort();
      if (!types.length) return from;
      const type = rng.pick(types);
      return from.filter((it) => it.template === type);
    };
    if (wantControl) {
      chosen = pickBest(fresh(controls, t.controlTemplates));
      purpose = 'control';
    } else if (probes.length) {
      chosen = pickBest(fresh(probes, t.explainedTemplates));
      purpose = 'test_prediction';
    } else {
      chosen = pickBest(candidates);
    }
  } else if (top.kind === 'correct' && top.p >= 0.5) {
    const slipTemplates = openSlipTemplates(s);
    const recheck = candidates.filter((it) => slipTemplates.has(it.template));
    const unseen = candidates.filter((it) => !seenTemplates.has(it.template));
    if (recheck.length) { chosen = pickBest(recheck); purpose = 'slip_check'; }
    else if (unseen.length) { chosen = pickBest(unseen); purpose = 'coverage'; }
    else chosen = pickBest(candidates);
  } else {
    chosen = pickBest(candidates);
  }

  let sealed: SealedPrediction | undefined;
  if (suspect) {
    const predicted = suspect.hypothesis.predict!(chosen);
    if (predicted !== s.pack.correct(chosen)) sealed = { itemId: chosen.id, hypothesisId: suspect.id, answer: predicted, confidence: suspect.p };
  }
  return { item: chosen, purpose, infoGain: gainOf(chosen), sealed };
}

/** Record an answer. Pass the NextStep that produced the item so sealed predictions are scored. */
export function submit(s: Session, step: NextStep, answer: Answer): void {
  s.log.push({ item: step.item, answer });
  if (step.sealed) s.predictions.push({ ...step.sealed, actual: answer, hit: answer === step.sealed.answer });
}

/**
 * Add a synthesised bug mid-session. Beliefs are recomputed over the full log, and the session
 * gets extra questions so the new rule has to pass the same checks as a library bug:
 * it must still predict answers it has not seen.
 */
export function addSynthesizedBug(s: Session, bug: Bug, extraQuestions = 8): void {
  const library = s.hyps.filter((h) => h.kind === 'bug' && !h.synthesized).map((h) => h.bug!);
  const synth = [...s.hyps.filter((h) => h.synthesized).map((h) => h.bug!), bug];
  s.hyps = buildHypotheses({ ...s.pack, bugs: library }, { prior: s.config.prior, extra: synth });
  s.config = { ...s.config, maxItems: Math.max(s.config.maxItems, s.log.length + extraQuestions) };
}

/**
 * Score a candidate rule against what the student actually did. Used to accept or reject
 * rules proposed by the language model: a rule is only believed if running it reproduces the evidence.
 */
export interface FitScore { wrongTotal: number; reproduced: number; contradicted: number; accepted: boolean }
export function scoreCandidate(pack: SkillPack, log: Response[], apply: (item: Item) => Answer | null, minReproduced = 3, minShare = 0.75): FitScore {
  let wrongTotal = 0, reproduced = 0, contradicted = 0;
  for (const r of log) {
    const correct = pack.correct(r.item);
    let predicted: Answer;
    try { predicted = apply(r.item) ?? correct; } catch { predicted = correct; }
    if (r.answer !== correct) { wrongTotal++; if (predicted === r.answer) reproduced++; }
    else if (predicted !== correct) contradicted++;
  }
  const accepted = reproduced >= minReproduced && reproduced / Math.max(1, wrongTotal) >= minShare && contradicted <= 1;
  return { wrongTotal, reproduced, contradicted, accepted };
}

/**
 * Design a fixed paper worksheet: greedily pick the k items that, together, tell the
 * hypotheses apart. Each step prefers the item that separates the most pairs of hypotheses
 * not yet separated, then a question type not yet on the sheet, then the most pairs overall
 * (redundancy protects against slips).
 */
export function designWorksheet(pack: SkillPack, k: number, seed = 1, poolSize = 120): Item[] {
  const pool = pack.generate(seed, poolSize);
  const hyps = buildHypotheses(pack).filter((h) => h.predict);
  const chosen: Item[] = [];
  const separated = new Set<string>();
  const pairKey = (a: number, b: number) => `${a}:${b}`;
  while (chosen.length < k) {
    let best: Item | null = null, bestScore = -1;
    for (const it of pool) {
      if (chosen.includes(it)) continue;
      const preds = hyps.map((h) => h.predict!(it));
      let newPairs = 0, anyPairs = 0;
      for (let a = 0; a < preds.length; a++) for (let b = a + 1; b < preds.length; b++) {
        if (preds[a] !== preds[b]) { anyPairs++; if (!separated.has(pairKey(a, b))) newPairs++; }
      }
      const newTemplate = chosen.some((c) => c.template === it.template) ? 0 : 1;
      const score = newPairs * 1000 + newTemplate * 100 + anyPairs;
      if (score > bestScore) { best = it; bestScore = score; }
    }
    if (!best) break;
    chosen.push(best);
    const preds = hyps.map((h) => h.predict!(best!));
    for (let a = 0; a < preds.length; a++) for (let b = a + 1; b < preds.length; b++) if (preds[a] !== preds[b]) separated.add(pairKey(a, b));
  }
  return chosen;
}

/** Diagnose a completed set of answers in one go (paper worksheet mode). */
export function diagnoseBatch(pack: SkillPack, responses: Response[], config: Partial<SessionConfig> = {}): { status: Status; ranked: Ranked[]; session: Session } {
  const s = createSession(pack, { ...config, mode: 'batch', minItems: Math.min(4, responses.length), maxItems: responses.length });
  s.log = responses.slice();
  return { status: status(s), ranked: ranked(s), session: s };
}
