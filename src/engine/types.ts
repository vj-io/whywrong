// Core types for the WhyWrong diagnostic engine.
// Everything here is plain data + pure functions so sessions serialize to JSON
// and the same code runs in the browser, on the server and in tests.

/** Canonical answer: a reduced rational written as "n" or "n/d" (d > 1), e.g. "5/6", "-3", "7". */
export type Answer = string;

export interface Item {
  id: string;
  packId: string;
  /** Template name inside the pack, used for variety and analytics. */
  template: string;
  /** Plain-text prompt shown to the student, e.g. "1/2 + 1/3 = ?" */
  prompt: string;
  /** Pack-specific structured operands. */
  data: any;
}

export interface Bug {
  /** Stable id, namespaced by pack, e.g. "frac.add_across". */
  id: string;
  /** Short teacher-facing name. */
  name: string;
  /** One-sentence description of the wrong rule the student is following. */
  description: string;
  /** The rule in the student's own words. Shown back to the student. */
  studentVoice: string;
  /** Learning-science source for this error pattern. */
  source: string;
  /**
   * Run the buggy procedure. Return the answer the student WOULD give,
   * or null if the bug does not apply to this item (student then behaves correctly).
   */
  apply(item: Item): Answer | null;
}

export interface SkillPack {
  id: string;
  name: string;
  gradeBand: string;
  description: string;
  /** Deterministically generate a pool of candidate items. */
  generate(seed: number, n: number): Item[];
  /** The correct procedure. */
  correct(item: Item): Answer;
  /** Format a canonical answer the way this pack displays it (fraction, decimal, integer). */
  display(item: Item, answer: Answer): string;
  bugs: Bug[];
}

export type HypothesisKind = 'correct' | 'bug' | 'other';

export interface Hypothesis {
  id: string;
  kind: HypothesisKind;
  /** Predicted answer for an item. Undefined for the catch-all "other" hypothesis. */
  predict?: (item: Item) => Answer;
  /** Prior weight (unnormalised). */
  prior: number;
  /** True when the hypothesis was synthesised at runtime rather than taken from the library. */
  synthesized?: boolean;
  bug?: Bug;
}

export interface Response {
  item: Item;
  /** Canonical student answer. */
  answer: Answer;
}

export interface ModelParams {
  /** P(unsystematic error) on any item. */
  slip: number;
  /** P(a student with a bug nonetheless answers correctly on an item where the bug applies). */
  lucky: number;
  /** Share of slip mass that lands on any one specific other predicted answer. */
  slipSpread: number;
  /** P(correct) under the catch-all "other" hypothesis. */
  otherCorrect: number;
  /** Share of "other" wrong mass that lands on any one specific predicted wrong answer. */
  otherSpread: number;
}

export const DEFAULT_PARAMS: ModelParams = {
  slip: 0.08,
  lucky: 0.06,
  slipSpread: 0.05,
  otherCorrect: 0.3,
  otherSpread: 0.06,
};

export const CORRECT_ID = 'CORRECT';
export const OTHER_ID = 'OTHER';
