// Skill pack: comparing decimals ("which is the largest?").
// The four bugs are the classic decimal-comparison misconceptions catalogued by
// Resnick et al. (1989) and Stacey & Steinle's Decimal Comparison Test.
import type { Bug, Item, SkillPack } from '../types.ts';
import { cmp, fromDecimalString, toAnswer, toDecimalString } from '../rational.ts';
import { balancedPool, makeRng } from '../rng.ts';

interface DecData { xs: string[] }
const D = (item: Item) => item.data as DecData;
const parts = (s: string) => { const [ip, fp = ''] = s.split('.'); return { ip: Number(ip), fp }; };
const ans = (s: string) => toAnswer(fromDecimalString(s));

/** Pick the element with the largest key; keys are compared lexicographically as number arrays. */
function argmax(xs: string[], key: (s: string) => number[]): string {
  let best = xs[0];
  for (const x of xs.slice(1)) {
    const a = key(x), b = key(best);
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) { if (a[i] > b[i]) best = x; break; }
    }
  }
  return best;
}

const trueValue = (s: string) => { const v = fromDecimalString(s); return v.n / v.d; };

const bugs: Bug[] = [
  {
    id: 'dec.longer_is_larger',
    name: 'Longer decimal is larger',
    description: 'Reads the digits after the point as a whole number, so 0.45 beats 0.6 because 45 is more than 6.',
    studentVoice: 'I look at the number after the dot. The bigger that number, the bigger the decimal.',
    source: 'Whole-number rule (Resnick et al., 1989; Stacey & Steinle, Decimal Comparison Test)',
    apply: (item) => ans(argmax(D(item).xs, (s) => { const p = parts(s); return [p.ip, Number(p.fp || '0')]; })),
  },
  {
    id: 'dec.shorter_is_larger',
    name: 'Shorter decimal is larger',
    description: 'Believes fewer decimal places means bigger pieces, so 0.6 beats 0.75 because tenths are bigger than hundredths.',
    studentVoice: 'Tenths are bigger than hundredths, so the decimal with fewer digits is bigger.',
    source: 'Fraction rule (Resnick et al., 1989; Stacey & Steinle)',
    apply: (item) => ans(argmax(D(item).xs, (s) => { const p = parts(s); return [p.ip, -p.fp.length, trueValue(s)]; })),
  },
  {
    id: 'dec.ignores_zero_after_point',
    name: 'Ignores zeros after the point',
    description: 'Treats a zero right after the decimal point as if it were not there, so 0.07 is read as 0.7.',
    studentVoice: 'The zero after the dot does not count, so I skip it.',
    source: 'Zero rule (Resnick et al., 1989)',
    apply: (item) => ans(argmax(D(item).xs, (s) => {
      const p = parts(s);
      const stripped = p.fp.replace(/^0+/, '') || '0';
      return [p.ip, Number('0.' + stripped)];
    })),
  },
  {
    id: 'dec.reciprocal_thinking',
    name: 'Bigger digits mean a smaller decimal',
    description: 'Treats the digits after the point like a denominator, so a larger number there means a smaller value: 0.3 beats 0.4.',
    studentVoice: 'It works like fractions: the bigger the number after the dot, the smaller the piece.',
    source: 'Reciprocal thinking (Stacey & Steinle, Decimal Comparison Test)',
    apply: (item) => ans(argmax(D(item).xs, (s) => { const p = parts(s); return [p.ip, -Number(p.fp || '0')]; })),
  },
];

function correct(item: Item) {
  const xs = D(item).xs.map(fromDecimalString);
  let best = xs[0];
  for (const x of xs) if (cmp(x, best) > 0) best = x;
  return toAnswer(best);
}

// Question types are structural: are the decimals the same length, is the largest one the
// longest or the shortest, and does any of them start with a zero after the point.
function typeOf(xs: string[]): string {
  const lens = xs.map((x) => parts(x).fp.length);
  const largest = xs.reduce((m, x) => (trueValue(x) > trueValue(m) ? x : m));
  const L = parts(largest).fp.length;
  const shape = new Set(lens).size === 1 ? 'equal_length' : L === Math.max(...lens) ? 'largest_is_longest' : L === Math.min(...lens) ? 'largest_is_shortest' : 'largest_is_middle';
  return shape + (xs.some((x) => parts(x).fp.startsWith('0')) ? '_with_zero' : '');
}
const TYPES = ['equal_length', 'largest_is_longest', 'largest_is_shortest', 'largest_is_middle'].flatMap((t) => [t, `${t}_with_zero`]);

function generate(seed: number, n: number): Item[] {
  const rng = makeRng(seed);
  const digit = (lo = 0) => String(rng.int(lo, 9));
  const make = (len: number, leadingZero: boolean) => {
    let fp = leadingZero ? '0' : digit(1);
    while (fp.length < len) fp += digit();
    if (fp.endsWith('0')) fp = fp.slice(0, -1) + digit(1); // no trailing zeros
    return `0.${fp}`;
  };
  const sample = (): string[] | null => {
    const count = rng.next() < 0.4 ? 2 : 3;
    const equalLength = rng.next() < 0.25;
    const baseLen = rng.int(1, 3);
    const xs: string[] = [];
    for (let i = 0; i < count; i++) {
      const len = equalLength ? baseLen : rng.int(1, 3);
      xs.push(make(len, len > 1 && rng.next() < 0.35));
    }
    return new Set(xs.map(trueValue)).size === count ? xs : null;
  };
  return balancedPool(rng, n, TYPES, sample, typeOf, (xs) => xs.slice().sort().join('|')).map(({ value: xs, type }, i) => ({
    id: `dec-${i}`,
    packId: 'decimals',
    template: type,
    prompt: `Which is the largest?  ${xs.join('   ')}`,
    data: { xs },
  }));
}

export const decimals: SkillPack = {
  id: 'decimals',
  name: 'Comparing decimals',
  gradeBand: 'Grades 4–7',
  description: 'Choose the largest of two or three decimals between 0 and 1.',
  generate,
  correct,
  display: (_item, answer) => toDecimalString(answer),
  bugs,
};
