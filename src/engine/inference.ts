// Bayesian inference over "what rule is this student following?"
//
// Hypotheses: CORRECT (no misconception), one per bug in the pack, any bugs synthesised
// at runtime, and OTHER (a catch-all that soaks up error patterns nothing explains,
// so the engine can say "I don't know" instead of forcing a wrong diagnosis).
import type { Answer, Hypothesis, Item, ModelParams, Response, SkillPack, Bug } from './types.ts';
import { CORRECT_ID, OTHER_ID, DEFAULT_PARAMS } from './types.ts';

export interface PriorWeights { correct: number; other: number; bugs: number }
export const DEFAULT_PRIOR: PriorWeights = { correct: 0.3, other: 0.08, bugs: 0.62 };

export function bugHypothesis(pack: SkillPack, bug: Bug, prior: number, synthesized = false): Hypothesis {
  return { id: bug.id, kind: 'bug', bug, prior, synthesized, predict: (item) => bug.apply(item) ?? pack.correct(item) };
}

/** Build the hypothesis set for a pack. `exclude` removes library bugs (used by the open-world evaluation). */
export function buildHypotheses(pack: SkillPack, opts: { prior?: PriorWeights; exclude?: string[]; extra?: Bug[] } = {}): Hypothesis[] {
  const prior = opts.prior ?? DEFAULT_PRIOR;
  const bugs = [...pack.bugs.filter((b) => !opts.exclude?.includes(b.id)), ...(opts.extra ?? [])];
  const each = bugs.length ? prior.bugs / bugs.length : 0;
  return [
    { id: CORRECT_ID, kind: 'correct', prior: prior.correct, predict: (item) => pack.correct(item) },
    ...bugs.map((b) => bugHypothesis(pack, b, each, opts.extra?.includes(b))),
    { id: OTHER_ID, kind: 'other', prior: prior.other },
  ];
}

/**
 * For one item, the outcome space is: every distinct answer some hypothesis predicts,
 * plus one bucket for "any other answer". This returns P(outcome | hypothesis) for each.
 */
export interface OutcomeModel {
  correct: Answer;
  /** Distinct predicted answers, correct answer first. */
  answers: Answer[];
  /** predicted[h] = answer predicted by hypothesis h (undefined for OTHER). */
  predicted: (Answer | undefined)[];
  /** prob[h][k] = P(answers[k] | h); prob[h][answers.length] = P(any other answer | h). */
  prob: number[][];
}

// Outcome models depend only on (hypothesis set, params, item), so they are cached per hypothesis set.
const cache = new WeakMap<Hypothesis[], Map<string, OutcomeModel>>();

export function outcomeModel(pack: SkillPack, hyps: Hypothesis[], item: Item, params: ModelParams = DEFAULT_PARAMS): OutcomeModel {
  let perHyps = cache.get(hyps);
  if (!perHyps) { perHyps = new Map(); cache.set(hyps, perHyps); }
  const key = `${item.id}|${params.slip}|${params.lucky}|${params.slipSpread}|${params.otherCorrect}|${params.otherSpread}`;
  let m = perHyps.get(key);
  if (!m) { m = computeOutcomeModel(pack, hyps, item, params); perHyps.set(key, m); }
  return m;
}

function computeOutcomeModel(pack: SkillPack, hyps: Hypothesis[], item: Item, params: ModelParams): OutcomeModel {
  const correct = pack.correct(item);
  const predicted = hyps.map((h) => (h.predict ? h.predict(item) : undefined));
  const answers = [correct];
  for (const p of predicted) if (p !== undefined && !answers.includes(p)) answers.push(p);
  const wrongCount = answers.length - 1;

  const prob = hyps.map((h, i) => {
    const row = new Array(answers.length + 1).fill(0);
    if (h.kind === 'other') {
      row[0] = params.otherCorrect;
      const each = (1 - params.otherCorrect) * params.otherSpread;
      for (let k = 1; k < answers.length; k++) row[k] = each;
      row[answers.length] = Math.max(1e-6, (1 - params.otherCorrect) - each * wrongCount);
      return row;
    }
    const p = predicted[i] as Answer;
    const pk = answers.indexOf(p);
    const each = params.slip * params.slipSpread;
    if (pk === 0) {
      row[0] = 1 - params.slip;
      for (let k = 1; k < answers.length; k++) row[k] = each;
      row[answers.length] = Math.max(1e-6, params.slip - each * wrongCount);
    } else {
      row[pk] = 1 - params.slip - params.lucky;
      row[0] = params.lucky;
      for (let k = 1; k < answers.length; k++) if (k !== pk) row[k] = each;
      row[answers.length] = Math.max(1e-6, params.slip - each * (wrongCount - 1));
    }
    return row;
  });
  return { correct, answers, predicted, prob };
}

export function normalize(w: number[]): number[] {
  const s = w.reduce((a, b) => a + b, 0);
  return s > 0 ? w.map((x) => x / s) : w.map(() => 1 / w.length);
}

export function priorVector(hyps: Hypothesis[]): number[] { return normalize(hyps.map((h) => h.prior)); }

/** Posterior over hypotheses given the whole response log. Recomputed from scratch so the hypothesis set can change. */
export function posterior(pack: SkillPack, hyps: Hypothesis[], log: Response[], params: ModelParams = DEFAULT_PARAMS): number[] {
  let logw = hyps.map((h) => Math.log(h.prior));
  for (const r of log) {
    const m = outcomeModel(pack, hyps, r.item, params);
    const k = m.answers.indexOf(r.answer);
    const col = k === -1 ? m.answers.length : k;
    logw = logw.map((lw, i) => lw + Math.log(m.prob[i][col]));
  }
  const mx = Math.max(...logw);
  return normalize(logw.map((lw) => Math.exp(lw - mx)));
}

export function entropy(p: number[]): number {
  let h = 0;
  for (const x of p) if (x > 0) h -= x * Math.log2(x);
  return h;
}

/** Expected information gain (bits) from asking `item`, given the current belief. */
export function expectedInfoGain(pack: SkillPack, hyps: Hypothesis[], belief: number[], item: Item, params: ModelParams = DEFAULT_PARAMS): number {
  const m = outcomeModel(pack, hyps, item, params);
  const h0 = entropy(belief);
  let expected = 0;
  for (let col = 0; col <= m.answers.length; col++) {
    const joint = belief.map((b, i) => b * m.prob[i][col]);
    const pr = joint.reduce((a, b) => a + b, 0);
    if (pr <= 0) continue;
    expected += pr * entropy(joint.map((x) => x / pr));
  }
  return h0 - expected;
}
