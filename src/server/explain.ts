// Checks on the repair text a model writes for a new rule. None of it is shown unless it passes.
import { parseAnswer } from '../engine/index.ts';
import type { Item, SkillPack } from '../engine/index.ts';
import { itemFrom } from './packs.ts';
import { PACK_FIELDS } from './sandbox.ts';
import type { CompiledRule } from './sandbox.ts';

export interface Repair { mirror: string; conflict: string; idea: string; teacherMove: string }
const FIELDS = ['mirror', 'conflict', 'idea', 'teacherMove'] as const;
const MAX_TEXT = 700;

const plain = (s: string) => s.replaceAll('−', '-').replaceAll('×', '*').replaceAll('÷', '/');
const numbersIn = (s: string) => (s.match(/-?(?:\d+ \d+\/\d+|\d+ ?\/ ?\d+|\d*\.?\d+)/g) ?? []).map((n) => parseAnswer(n));
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when the text names an evidence question together with its answer. The student may be asked it again. */
export function givesAway(pack: SkillPack, question: Item, text: string): boolean {
  const said = plain(text);
  const { xs } = question.data as { xs?: string[] };
  // The answer to "which is the largest?" is one of the options, so naming them all is already too close.
  if (xs) return xs.every((x) => new RegExp(`(?<![\\d.])${escapeRe(x)}(?!\\d)`).test(said));
  const tokens = plain(question.prompt).replace('= ?', '').match(/\d+|[-+*/()]/g)!;
  // Brackets around a negative number are optional, and the spacing is free.
  const pattern = tokens.map((t) => (t === '(' || t === ')' ? `\\${t}?` : escapeRe(t))).join('\\s*');
  const asked = new RegExp(`(?<!\\d)${pattern}(?!\\d)`, 'g');
  return asked.test(said) && numbersIn(said.replace(asked, ' ; ')).includes(pack.correct(question));
}

/** The four texts, or a message telling the model what to change. */
export function readRepair(json: Record<string, unknown>, pack: SkillPack, rule: CompiledRule, evidence: Item[]): Repair | string {
  const texts = FIELDS.map((f) => json[f]);
  if (!texts.every((t): t is string => typeof t === 'string' && t.trim() !== '' && t.length <= MAX_TEXT)) return `Each of ${FIELDS.join(', ')} must be text of at most ${MAX_TEXT} characters. Reply with only the JSON object.`;

  const example = (json.example ?? {}) as Record<string, unknown>;
  const item = itemFrom(pack.id, example.data);
  if (!item) return 'Your example data is not a question for this skill. Choose a different example.';
  const key = ({ data }: Item) => (data.xs ? [...data.xs].sort().join() : PACK_FIELDS[pack.id].map((f) => JSON.stringify(data[f])).join());
  if (evidence.some((e) => key(e) === key(item))) return "Your example is one of the student's own questions. Choose a different example.";
  const ruleAnswer = rule.apply(item.data), correct = pack.correct(item);
  if (ruleAnswer === null || ruleAnswer === correct) return 'Your example did not check out: the rule does not give a wrong answer there. Choose a different example.';
  const claims = (v: unknown, a: string) => (typeof v === 'string' || typeof v === 'number') && parseAnswer(String(v)) === a;
  if (!claims(example.ruleAnswer, ruleAnswer) || !claims(example.correctAnswer, correct)) {
    return `Your example did not check out: the rule gives ${pack.display(item, ruleAnswer)} and the correct answer is ${pack.display(item, correct)}. Choose a different example.`;
  }
  const [mirror, conflict, idea, teacherMove] = texts.map((t) => t.trim());
  if (!numbersIn(plain(conflict)).includes(ruleAnswer)) return `"conflict" must write out the question and the answer the rule gives, ${pack.display(item, ruleAnswer)}.`;
  if (evidence.some((e) => givesAway(pack, e, texts.join('\n')))) return "Your text gives the answer to one of the student's own questions. Leave those questions out.";
  return { mirror, conflict, idea, teacherMove };
}
