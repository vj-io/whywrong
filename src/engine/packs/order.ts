// Skill pack: order of operations.
// Items are token lists; each bug is a different evaluation order over the same tokens.
import type { Answer, Bug, Item, SkillPack } from '../types.ts';
import { add, div, mul, q, sub, toAnswer } from '../rational.ts';
import type { Q } from '../rational.ts';
import { makeRng } from '../rng.ts';

type Op = '+' | '-' | '*' | '/';
type Tok = number | Op | Tok[]; // a nested array is a parenthesised group
interface OrdData { toks: Tok[] }
const D = (item: Item) => item.data as OrdData;

const applyOp = (a: Q, op: Op, b: Q): Q => (op === '+' ? add(a, b) : op === '-' ? sub(a, b) : op === '*' ? mul(a, b) : div(a, b));

/**
 * Evaluate a flat token list by collapsing operators in the given passes.
 * Each pass is a set of operators evaluated left to right before moving on.
 * Correct order is [['*','/'], ['+','-']]. Throws on division by zero.
 */
function evalPasses(toks: Tok[], passes: Op[][]): Q {
  let flat: (Q | Op)[] = toks.map((t) => (Array.isArray(t) ? evalPasses(t, passes) : typeof t === 'number' ? q(t) : t));
  for (const pass of passes) {
    const next: (Q | Op)[] = [flat[0]];
    for (let i = 1; i < flat.length; i += 2) {
      const op = flat[i] as Op, rhs = flat[i + 1] as Q;
      if (pass.includes(op)) next[next.length - 1] = applyOp(next[next.length - 1] as Q, op, rhs);
      else next.push(op, rhs);
    }
    flat = next;
  }
  return flat[0] as Q;
}

const CORRECT_PASSES: Op[][] = [['*', '/'], ['+', '-']];
const correctValue = (item: Item) => evalPasses(D(item).toks, CORRECT_PASSES);

function tryBug(item: Item, f: () => Q): Answer | null {
  try {
    const v = toAnswer(f());
    return v === toAnswer(correctValue(item)) ? null : v;
  } catch { return null; }
}

const bugs: Bug[] = [
  {
    id: 'ord.left_to_right',
    name: 'Works strictly left to right',
    description: 'Evaluates operations in the order they are written, ignoring that multiplication and division come first.',
    studentVoice: 'I just work it out from left to right, like reading.',
    source: 'Linchevski & Livneh (1999), Structure sense',
    apply: (item) => tryBug(item, () => evalPasses(D(item).toks, [['+', '-', '*', '/']])),
  },
  {
    id: 'ord.addition_before_subtraction',
    name: 'Does all addition before any subtraction',
    description: 'Reads PEMDAS/BODMAS literally: addition has to be finished before subtraction, so 10 − 3 + 2 becomes 10 − 5.',
    studentVoice: 'A comes before S, so I add first and then subtract.',
    source: 'Literal mnemonic reading (Glidden, 2008; Linchevski & Livneh, 1999)',
    apply: (item) => tryBug(item, () => evalPasses(D(item).toks, [['*', '/'], ['+'], ['-']])),
  },
  {
    id: 'ord.multiplication_before_division',
    name: 'Does all multiplication before any division',
    description: 'Reads PEMDAS literally: multiplication has to be finished before division, so 24 ÷ 4 × 2 becomes 24 ÷ 8.',
    studentVoice: 'M comes before D, so I multiply first and then divide.',
    source: 'Literal mnemonic reading (Glidden, 2008)',
    apply: (item) => tryBug(item, () => evalPasses(D(item).toks, [['*'], ['/'], ['+', '-']])),
  },
  {
    id: 'ord.addition_first',
    name: 'Does addition and subtraction before multiplication',
    description: 'Gives addition and subtraction priority over multiplication and division, so 2 × 3 + 4 becomes 2 × 7.',
    studentVoice: 'I do the adding first because it is easier, then the times.',
    source: 'Inverted precedence (Linchevski & Livneh, 1999)',
    apply: (item) => tryBug(item, () => evalPasses(D(item).toks, [['+', '-'], ['*', '/']])),
  },
  {
    id: 'ord.ignores_brackets',
    name: 'Ignores the brackets',
    description: 'Drops the brackets and then applies the usual order, so 3 × (4 + 2) becomes 3 × 4 + 2.',
    studentVoice: 'I times the first number, then add the other one.',
    source: 'Partial distribution / bracket neglect (Booth & Koedinger, 2008)',
    apply: (item) => tryBug(item, () => evalPasses((D(item).toks as Tok[]).flat(1) as Tok[], CORRECT_PASSES)),
  },
];

const SYM: Record<Op, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };
const render = (toks: Tok[]): string => toks.map((t) => (Array.isArray(t) ? `(${render(t)})` : typeof t === 'number' ? String(t) : SYM[t])).join(' ');

function generate(seed: number, n: number): Item[] {
  const rng = makeRng(seed);
  const out: Item[] = [];
  const seen = new Set<string>();
  const r = (lo: number, hi: number) => rng.int(lo, hi);
  const templates: Record<string, () => Tok[] | null> = {
    add_mul: () => [r(2, 9), '+', r(2, 9), '*', r(2, 9)],
    mul_add: () => [r(2, 9), '*', r(2, 9), '+', r(2, 9)],
    sub_add: () => { const b = r(2, 6), c = r(2, 6); return [b + c + r(2, 9), '-', b, '+', c]; },
    sub_mul: () => { const b = r(2, 5), c = r(2, 5); return [b * c + r(2, 9), '-', b, '*', c]; },
    div_mul: () => { const b = r(2, 4), c = r(2, 4); return [b * c * r(2, 4), '/', b, '*', c]; },
    add_div: () => { const c = r(2, 5); return [r(2, 9), '+', c * r(2, 6), '/', c]; },
    mul_add_mul: () => [r(2, 5), '*', r(2, 5), '+', r(2, 5), '*', r(2, 5)],
    paren_mul: () => [r(2, 6), '*', [r(2, 6), '+', r(2, 6)]],
    sub_add_mul: () => { const b = r(2, 5), c = r(2, 4), d = r(2, 4); return [b + c * d + r(3, 9), '-', b, '+', c, '*', d]; },
  };
  const names = Object.keys(templates);
  let guard = 0;
  while (out.length < n && guard++ < n * 300) {
    const name = names[out.length % names.length];
    const toks = templates[name]();
    if (!toks) continue;
    const prompt = `${render(toks)} = ?`;
    if (seen.has(prompt)) continue;
    seen.add(prompt);
    out.push({ id: `ord-${out.length}`, packId: 'order', template: name, prompt, data: { toks } });
  }
  return out;
}

export const order: SkillPack = {
  id: 'order',
  name: 'Order of operations',
  gradeBand: 'Grades 5–7',
  description: 'Evaluate short expressions that mix +, −, × and ÷, with and without brackets.',
  generate,
  correct: (item) => toAnswer(correctValue(item)),
  display: (_item, answer) => answer.replace('-', '−'),
  bugs,
};
