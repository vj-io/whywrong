// What the language model is told about each skill, and how to read questions back into data.
import { packById, parseAnswer } from '../engine/index.ts';
import type { Item } from '../engine/index.ts';
import { PACK_FIELDS } from './sandbox.ts';

interface PackBrief {
  schema: string;
  procedure: string;
  /** Library rules rewritten in the sandbox's form. Tested against the engine on the whole pool. */
  examples: { bugId: string; code: string }[];
}

const pickBest = (better: string) =>
  `const digitsOf = (s) => Number(s.split('.')[1]); let best = item.data.xs[0]; for (const x of item.data.xs) { if (${better}) best = x; } return h.dec(best);`;
const byColumn = (step: string) =>
  `const top = h.digits(item.data.a), bottom = h.digits(item.data.b), out = []; for (let i = 0; i < top.length; i++) { const t = top[i], b = i < bottom.length ? bottom[i] : 0; ${step} } return h.int(h.fromDigits(out));`;

export const PACK_BRIEFS: Record<string, PackBrief> = {
  fractions: {
    schema: "`{ a, b, c, d, op }` meaning a/b op c/d, with `op` equal to `'+'` or `'-'`. All four are positive whole numbers.",
    procedure: 'Rewrite both fractions with a common denominator, add or subtract the numerators, keep the denominator, simplify.',
    examples: [
      { bugId: 'frac.add_across', code: "const { a, b, c, d, op } = item.data; if (op === '+') return h.frac(a + c, b + d); if (b === d) return null; return h.frac(Math.abs(a - c), Math.abs(b - d));" },
      { bugId: 'frac.add_tops_keep_bigger_bottom', code: "const { a, b, c, d, op } = item.data; if (b === d) return null; return h.frac(op === '+' ? a + c : a - c, Math.max(b, d));" },
      { bugId: 'frac.multiply_bottoms_add_tops', code: "const { a, b, c, d, op } = item.data; if (b === d) return null; return h.frac(op === '+' ? a + c : a - c, b * d);" },
    ],
  },
  decimals: {
    schema: '`{ xs }`, an array of two or three decimal strings between 0 and 1, such as `["0.45", "0.6"]`. The student picks the largest.',
    procedure: 'Compare place by place from the left: tenths, then hundredths, then thousandths.',
    examples: [
      { bugId: 'dec.longer_is_larger', code: pickBest('digitsOf(x) > digitsOf(best)') },
      { bugId: 'dec.reciprocal_thinking', code: pickBest('digitsOf(x) < digitsOf(best)') },
      { bugId: 'dec.shorter_is_larger', code: 'let best = item.data.xs[0]; for (const x of item.data.xs) { if (x.length < best.length || (x.length === best.length && h.num(x) > h.num(best))) best = x; } return h.dec(best);' },
    ],
  },
  subtraction: {
    schema: '`{ a, b }` meaning a − b, whole numbers with a > b, up to three digits.',
    procedure: 'Column subtraction from the right; when the top digit is smaller, borrow one from the next column (through zeros if needed).',
    examples: [
      { bugId: 'sub.smaller_from_larger', code: byColumn('out.push(Math.abs(t - b));') },
      { bugId: 'sub.borrow_no_decrement', code: byColumn('out.push(t >= b ? t - b : t + 10 - b);') },
      { bugId: 'sub.zero_minus_n_is_n', code: byColumn('if (t >= b) { out.push(t - b); continue; } if (t === 0) { out.push(b); continue; } let j = i + 1; while (j < top.length && top[j] === 0) { top[j] = 9; j++; } if (j < top.length) top[j] -= 1; out.push(t + 10 - b);') },
    ],
  },
  integers: {
    schema: "`{ x, y, op }` meaning x op y, whole numbers from −12 to 12, `op` equal to `'+'` or `'-'`.",
    procedure: 'Add or subtract on the number line; subtracting a negative is adding.',
    examples: [
      { bugId: 'int.subtract_negative_as_subtract', code: "const { x, y, op } = item.data; if (op === '-' && y < 0) return h.int(x - Math.abs(y)); return null;" },
      { bugId: 'int.two_negatives_make_positive', code: "const { x, y, op } = item.data; if (op === '+' && x < 0 && y < 0) return h.int(Math.abs(x) + Math.abs(y)); return null;" },
      { bugId: 'int.no_negative_results', code: "const { x, y, op } = item.data; if (op === '-' && x >= 0 && y >= 0 && x < y) return h.int(y - x); return null;" },
    ],
  },
  order: {
    schema: "`{ toks }`, a list of numbers and operator strings `'+' '-' '*' '/'`; a nested array is a bracketed group.",
    procedure: 'Brackets first, then multiplication and division left to right, then addition and subtraction left to right.',
    examples: [
      { bugId: 'ord.left_to_right', code: "return h.evalTokens(item.data.toks, [['+', '-', '*', '/']]);" },
      { bugId: 'ord.addition_first', code: "return h.evalTokens(item.data.toks, [['+', '-'], ['*', '/']]);" },
      { bugId: 'ord.ignores_brackets', code: "return h.evalTokens(item.data.toks.flat(), [['*', '/'], ['+', '-']]);" },
    ],
  },
};

/** Two example rules for the prompt. `hide` is a rule the evaluation has removed from the library. */
export function examplesFor(packId: string, hide?: string) {
  const { bugs } = packById(packId);
  return PACK_BRIEFS[packId].examples.filter((e) => e.bugId !== hide).slice(0, 2).map(({ bugId, code }) => {
    const { name, description, studentVoice } = bugs.find((b) => b.id === bugId)!;
    return { name, description, studentVoice, code };
  });
}

const OPS: Record<string, string> = { '+': '+', '−': '-', '×': '*', '÷': '/' };
const PROMPTS: Record<string, (p: string) => unknown> = {
  fractions: (p) => {
    const m = p.match(/^(\d+)\/(\d+) ([+−]) (\d+)\/(\d+) = \?$/);
    return m && { a: +m[1], b: +m[2], c: +m[4], d: +m[5], op: OPS[m[3]] };
  },
  decimals: (p) => (p.startsWith('Which is the largest?  ') ? { xs: p.slice(23).split('   ') } : null),
  subtraction: (p) => { const m = p.match(/^(\d+) − (\d+) = \?$/); return m && { a: +m[1], b: +m[2] }; },
  integers: (p) => {
    const m = p.match(/^(\d+|\(−\d+\)) ([+−]) (\d+|\(−\d+\)) = \?$/);
    const n = (s: string) => (s.startsWith('(') ? -Number(s.slice(2, -1)) : Number(s));
    return m && { x: n(m[1]), y: n(m[3]), op: OPS[m[2]] };
  },
  order: (p) => {
    const m = p.match(/^([\d ()+−×÷]+) = \?$/);
    const flat = (s: string) => s.trim().split(/ +/).map((t) => OPS[t] ?? Number(t));
    return m && { toks: m[1].split(/[()]/).flatMap<unknown>((part, i) => (i % 2 ? [flat(part)] : part.trim() ? flat(part) : [])) };
  },
};

const whole = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const sum = (toks: unknown, nested: boolean): boolean =>
  Array.isArray(toks) && toks.length % 2 === 1 && toks.length >= 3 && toks.length <= 9
  && toks.every((t, i) => (i % 2 ? ['+', '-', '*', '/'].includes(t) : whole(t, 0, 999) || (nested && sum(t, false))));
const VALID: Record<string, (d: Record<string, unknown>) => boolean> = {
  fractions: (d) => [d.a, d.b, d.c, d.d].every((v) => whole(v, 1, 99)) && (d.op === '+' || d.op === '-'),
  decimals: ({ xs }) => Array.isArray(xs) && xs.length >= 2 && xs.length <= 3 && xs.every((x) => typeof x === 'string' && /^0\.\d{1,3}$/.test(x)),
  subtraction: (d) => whole(d.a, 1, 999) && whole(d.b, 0, d.a as number),
  integers: (d) => whole(d.x, -99, 99) && whole(d.y, -99, 99) && (d.op === '+' || d.op === '-'),
  order: (d) => sum(d.toks, true),
};

/** An item for data that did not come from the engine, or null when the data is not a question this skill could ask. */
export function itemFrom(packId: string, data: unknown): Item | null {
  if (typeof data !== 'object' || data === null || !VALID[packId](data as Record<string, unknown>)) return null;
  const known = Object.fromEntries(PACK_FIELDS[packId].map((f) => [f, (data as Record<string, unknown>)[f]]));
  const item: Item = { id: 'example', packId, template: 'example', prompt: '', data: known };
  try { return parseAnswer(packById(packId).correct(item)) === null ? null : item; } catch { return null; }
}

/** The question a prompt asks, or null when the text is not one of this skill's questions. */
export const itemFromPrompt = (packId: string, prompt: string): Item | null => {
  const item = itemFrom(packId, PROMPTS[packId](prompt));
  return item && { ...item, prompt };
};
