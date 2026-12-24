// The example drawn for each library rule: the same numbers as its conflict text in interventions.json.
// repair.test.ts checks `rule` and `right` against the engine for every row.

export interface VisualExample {
  /** Engine item data for the pack. */
  data: unknown;
  /** What the rule gives, as the student would write it. */
  rule: string;
  right: string;
}

const frac = (a: number, b: number, c: number, d: number) => ({ a, b, c, d, op: '+' });
const subtraction = (a: number, b: number) => ({ a, b });
const int = (x: number, op: '+' | '-', y: number) => ({ x, y, op });
const ex = (data: unknown, rule: string, right: string): VisualExample => ({ data, rule, right });

export const VISUALS: Record<string, VisualExample> = {
  'frac.add_across': ex(frac(1, 2, 1, 2), '2/4', '1'),
  'frac.add_tops_keep_bigger_bottom': ex(frac(1, 2, 1, 4), '2/4', '3/4'),
  'frac.add_tops_keep_first_bottom': ex(frac(1, 4, 1, 2), '2/4', '3/4'),
  'frac.multiply_bottoms_add_tops': ex(frac(1, 2, 1, 3), '2/6', '5/6'),
  'frac.lcd_keep_tops': ex(frac(1, 4, 1, 6), '2/12', '5/12'),
  'frac.multiply_instead_of_add': ex(frac(1, 2, 1, 2), '1/4', '1'),
  'dec.longer_is_larger': ex({ xs: ['0.25', '0.5'] }, '0.25', '0.5'),
  'dec.shorter_is_larger': ex({ xs: ['0.3', '0.75'] }, '0.3', '0.75'),
  // The rule sees these two as equal, so the engine keeps the first one listed.
  'dec.ignores_zero_after_point': ex({ xs: ['0.07', '0.7'] }, '0.07', '0.7'),
  'dec.reciprocal_thinking': ex({ xs: ['0.3', '0.4'] }, '0.3', '0.4'),
  'sub.smaller_from_larger': ex(subtraction(52, 17), '45', '35'),
  'sub.borrow_no_decrement': ex(subtraction(52, 17), '45', '35'),
  'sub.borrow_across_zero': ex(subtraction(403, 216), '97', '187'),
  'sub.zero_minus_n_is_n': ex(subtraction(408, 132), '336', '276'),
  'sub.zero_minus_n_is_zero': ex(subtraction(408, 132), '306', '276'),
  'int.subtract_negative_as_subtract': ex(int(5, '-', -1), '4', '6'),
  'int.add_sizes_keep_bigger_sign': ex(int(-3, '+', 5), '8', '2'),
  'int.two_negatives_make_positive': ex(int(-4, '+', -3), '7', '-7'),
  'int.no_negative_results': ex(int(3, '-', 8), '5', '-5'),
  'int.detached_minus': ex(int(-5, '-', 3), '-2', '-8'),
  'ord.left_to_right': ex({ toks: [2, '+', 3, '*', 4] }, '20', '14'),
  'ord.addition_before_subtraction': ex({ toks: [10, '-', 3, '+', 2] }, '5', '9'),
  'ord.multiplication_before_division': ex({ toks: [24, '/', 4, '*', 2] }, '3', '12'),
  'ord.addition_first': ex({ toks: [2, '*', 3, '+', 4] }, '14', '10'),
  'ord.ignores_brackets': ex({ toks: [3, '*', [4, '+', 2]] }, '14', '18'),
};

export type Tok = number | string | Tok[];
export type Tree = number | { op: string; value: number; left: Tree; right: Tree };
const valueOf = (t: Tree) => (typeof t === 'number' ? t : t.value);
const calc: Record<string, (a: number, b: number) => number> = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };

/** Group a token list into a tree, doing the operators of each pass left to right. */
export function toTree(toks: Tok[], passes: string[][]): Tree {
  let flat: (Tree | string)[] = toks.map((t) => (Array.isArray(t) ? toTree(t, passes) : t));
  for (const pass of passes) {
    const next: (Tree | string)[] = [flat[0]];
    for (let i = 1; i < flat.length; i += 2) {
      const op = flat[i] as string, right = flat[i + 1] as Tree;
      if (!pass.includes(op)) { next.push(op, right); continue; }
      const left = next[next.length - 1] as Tree;
      next[next.length - 1] = { op, left, right, value: calc[op](valueOf(left), valueOf(right)) };
    }
    flat = next;
  }
  return flat[0] as Tree;
}

const USUAL = [['*', '/'], ['+', '-']];
const RULE_PASSES: Record<string, string[][]> = {
  'ord.left_to_right': [['+', '-', '*', '/']],
  'ord.addition_before_subtraction': [['*', '/'], ['+'], ['-']],
  'ord.multiplication_before_division': [['*'], ['/'], ['+', '-']],
  'ord.addition_first': [['+', '-'], ['*', '/']],
  'ord.ignores_brackets': USUAL,
};
export const orderTrees = (bugId: string, toks: Tok[]) => ({
  rule: toTree(bugId === 'ord.ignores_brackets' ? toks.flat() : toks, RULE_PASSES[bugId]),
  right: toTree(toks, USUAL),
});
