// Skill pack: multi-digit subtraction with borrowing.
// These are the original "procedural bugs" from Brown & Burton's BUGGY (1978)
// and VanLehn's Mind Bugs (1990). Each one is a small edit to the correct column algorithm.
import type { Bug, Item, SkillPack } from '../types.ts';
import { int } from '../rational.ts';
import { balancedPool, makeRng } from '../rng.ts';

interface SubData { a: number; b: number }
const D = (item: Item) => item.data as SubData;

/** Digits least-significant first, padded to the same length. */
function columns(a: number, b: number): { top: number[]; bot: number[] } {
  const ta = String(a).split('').reverse().map(Number);
  const tb = String(b).split('').reverse().map(Number);
  while (tb.length < ta.length) tb.push(0);
  return { top: ta, bot: tb };
}
const fromDigits = (ds: number[]) => Number(ds.slice().reverse().join(''));

type ZeroRule = 'borrow' | 'write_bottom' | 'write_zero';

/**
 * Column subtraction with switches for each documented bug.
 *  decrement:   false = adds ten to the column but never takes one from the next column
 *  acrossZero:  'nines' is correct; 'skip' leaves the zeros untouched when borrowing across them
 *  zeroRule:    what the student does when the top digit is 0 and the bottom digit is larger
 */
function columnSubtract(a: number, b: number, opts: { decrement: boolean; acrossZero: 'nines' | 'skip'; zeroRule: ZeroRule }): number {
  const { top, bot } = columns(a, b);
  const out: number[] = [];
  for (let i = 0; i < top.length; i++) {
    if (top[i] >= bot[i]) { out.push(top[i] - bot[i]); continue; }
    if (top[i] === 0 && opts.zeroRule !== 'borrow') {
      out.push(opts.zeroRule === 'write_bottom' ? bot[i] : 0);
      continue;
    }
    if (opts.decrement) {
      let j = i + 1;
      while (j < top.length && top[j] === 0) j++;
      if (j < top.length) {
        top[j] -= 1;
        if (opts.acrossZero === 'nines') for (let k = i + 1; k < j; k++) top[k] = 9;
      }
    }
    out.push(top[i] + 10 - bot[i]);
  }
  return fromDigits(out);
}

const CORRECT = { decrement: true, acrossZero: 'nines', zeroRule: 'borrow' } as const;
const bugged = (item: Item, value: number) => (value === D(item).a - D(item).b ? null : int(value));

const bugs: Bug[] = [
  {
    id: 'sub.smaller_from_larger',
    name: 'Takes the smaller digit from the larger',
    description: 'In every column subtracts the smaller digit from the larger one, whichever is on top, so never borrows.',
    studentVoice: 'In each column I take the small number away from the big number.',
    source: 'BUGGY "Smaller-From-Larger" (Brown & Burton, 1978)',
    apply: (item) => {
      const { top, bot } = columns(D(item).a, D(item).b);
      return bugged(item, fromDigits(top.map((t, i) => Math.abs(t - bot[i]))));
    },
  },
  {
    id: 'sub.borrow_no_decrement',
    name: 'Borrows but forgets to take one away',
    description: 'Adds ten to the column that needs it but does not reduce the next column.',
    studentVoice: 'When the top is too small I make it ten bigger and carry on.',
    source: 'BUGGY "Borrow-No-Decrement" (Brown & Burton, 1978)',
    apply: (item) => bugged(item, columnSubtract(D(item).a, D(item).b, { ...CORRECT, decrement: false })),
  },
  {
    id: 'sub.borrow_across_zero',
    name: 'Skips over zeros when borrowing',
    description: 'When the next column is 0, borrows from the column after it but leaves the 0 unchanged instead of turning it into 9.',
    studentVoice: 'If there is a zero next door I borrow from the number after it.',
    source: 'BUGGY "Borrow-Across-Zero" (Brown & Burton, 1978; VanLehn, 1990)',
    apply: (item) => bugged(item, columnSubtract(D(item).a, D(item).b, { ...CORRECT, acrossZero: 'skip' })),
  },
  {
    id: 'sub.zero_minus_n_is_n',
    name: 'Zero take away N is N',
    description: 'When the top digit is 0, writes the bottom digit instead of borrowing.',
    studentVoice: 'Zero take away a number is just that number.',
    source: 'BUGGY "0-N=N" (Brown & Burton, 1978)',
    apply: (item) => bugged(item, columnSubtract(D(item).a, D(item).b, { ...CORRECT, zeroRule: 'write_bottom' })),
  },
  {
    id: 'sub.zero_minus_n_is_zero',
    name: 'Zero take away N is zero',
    description: 'When the top digit is 0, writes 0 instead of borrowing.',
    studentVoice: 'You cannot take anything away from zero, so I write zero.',
    source: 'BUGGY "0-N=0" (Brown & Burton, 1978)',
    apply: (item) => bugged(item, columnSubtract(D(item).a, D(item).b, { ...CORRECT, zeroRule: 'write_zero' })),
  },
];

/** Structural question type: where the zeros are on top and which columns need a borrow. */
function shape(a: number, b: number): string {
  const { top, bot } = columns(a, b);
  const zeroOnes = top[0] === 0, zeroTens = top[1] === 0;
  const borrowOnes = top[0] < bot[0], borrowTens = top[1] < bot[1];
  if (zeroOnes && zeroTens) return 'double_zero';
  if (zeroOnes) return 'zero_ones';
  if (zeroTens) return borrowOnes ? 'zero_tens_borrow_through' : 'zero_tens';
  if (!borrowOnes && !borrowTens) return 'no_borrow';
  if (borrowOnes && borrowTens) return 'borrow_twice';
  return borrowOnes ? 'borrow_ones' : 'borrow_tens';
}

const TYPES = ['no_borrow', 'borrow_ones', 'borrow_tens', 'borrow_twice', 'zero_tens', 'zero_tens_borrow_through', 'zero_ones', 'double_zero'];

function generate(seed: number, n: number): Item[] {
  const rng = makeRng(seed);
  const sample = (): SubData | null => {
    const kind = rng.pick(['any', 'any', 'zero_tens', 'zero_ones', 'double_zero'] as const);
    let a = rng.int(200, 999);
    if (kind === 'zero_tens') a = rng.int(2, 9) * 100 + rng.int(1, 9);
    if (kind === 'zero_ones') a = rng.int(2, 9) * 100 + rng.int(1, 9) * 10;
    if (kind === 'double_zero') a = rng.int(3, 9) * 100;
    const b = rng.int(12, a - 11);
    return { a, b };
  };
  return balancedPool(rng, n, TYPES, sample, (x) => shape(x.a, x.b), (x) => `${x.a}-${x.b}`).map(({ value: x, type }, i) => ({
    id: `sub-${i}`, packId: 'subtraction', template: type, prompt: `${x.a} − ${x.b} = ?`, data: x,
  }));
}

export const subtraction: SkillPack = {
  id: 'subtraction',
  name: 'Multi-digit subtraction',
  gradeBand: 'Grades 2–4',
  description: 'Subtract two- and three-digit whole numbers, including borrowing across zeros.',
  generate,
  correct: (item) => int(D(item).a - D(item).b),
  display: (_item, answer) => answer,
  bugs,
};

// Exported for tests.
export const _columnSubtract = columnSubtract;
