// Skill pack: adding and subtracting fractions.
// Bugs follow well-documented error patterns ("whole-number bias": treating numerator
// and denominator as two separate whole numbers). See data/misconception_catalog.json.
import type { Bug, Item, SkillPack } from '../types.ts';
import { frac, lcm, q, add, sub, toAnswer } from '../rational.ts';
import { balancedPool, makeRng } from '../rng.ts';

interface FracData { a: number; b: number; c: number; d: number; op: '+' | '-' }
const D = (item: Item) => item.data as FracData;
const sgn = (x: FracData) => (x.op === '+' ? 1 : -1);

const bugs: Bug[] = [
  {
    id: 'frac.add_across',
    name: 'Adds tops and adds bottoms',
    description: 'Combines numerators and combines denominators separately, as if a fraction were two unrelated whole numbers.',
    studentVoice: 'I add the top numbers together and add the bottom numbers together.',
    source: 'Whole-number bias (Ni & Zhou, 2005); Ashlock, Error Patterns in Computation',
    apply: (item) => {
      const { a, b, c, d, op } = D(item);
      if (op === '+') return frac(a + c, b + d);
      if (b === d) return null; // would give a zero denominator; this student does something else here
      return frac(Math.abs(a - c), Math.abs(b - d));
    },
  },
  {
    id: 'frac.add_tops_keep_bigger_bottom',
    name: 'Adds tops, keeps the bigger bottom',
    description: 'Adds or subtracts the numerators and copies the larger denominator without converting either fraction.',
    studentVoice: 'I add the tops and use the bigger bottom number.',
    source: 'Ashlock, Error Patterns in Computation',
    apply: (item) => { const x = D(item); return x.b === x.d ? null : frac(x.a + sgn(x) * x.c, Math.max(x.b, x.d)); },
  },
  {
    id: 'frac.add_tops_keep_first_bottom',
    name: 'Adds tops, keeps the first bottom',
    description: 'Adds or subtracts the numerators and copies the first denominator.',
    studentVoice: 'I add the tops and keep the bottom number of the first fraction.',
    source: 'Ashlock, Error Patterns in Computation',
    apply: (item) => { const x = D(item); return x.b === x.d ? null : frac(x.a + sgn(x) * x.c, x.b); },
  },
  {
    id: 'frac.multiply_bottoms_add_tops',
    name: 'Multiplies bottoms but does not convert tops',
    description: 'Finds a common denominator by multiplying the denominators, then adds the original numerators unchanged.',
    studentVoice: 'I multiply the bottoms to get a common bottom, then add the tops.',
    source: 'Common-denominator procedure applied to denominators only (Siegler et al., 2011)',
    apply: (item) => { const x = D(item); return x.b === x.d ? null : frac(x.a + sgn(x) * x.c, x.b * x.d); },
  },
  {
    id: 'frac.lcd_keep_tops',
    name: 'Uses the lowest common bottom but keeps the tops',
    description: 'Finds the lowest common denominator correctly, then adds the original numerators without scaling them.',
    studentVoice: 'I find the smallest number both bottoms go into, then add the tops.',
    source: 'Equivalence not applied to numerators (Siegler et al., 2011)',
    apply: (item) => { const x = D(item); return x.b === x.d ? null : frac(x.a + sgn(x) * x.c, lcm(x.b, x.d)); },
  },
  {
    id: 'frac.multiply_instead_of_add',
    name: 'Multiplies across instead of adding',
    description: 'Applies the fraction multiplication procedure (top times top, bottom times bottom) to an addition problem.',
    studentVoice: 'I multiply the tops and multiply the bottoms.',
    source: 'Procedure confusion between fraction operations (Siegler et al., 2011)',
    apply: (item) => { const x = D(item); return x.op === '+' ? frac(x.a * x.c, x.b * x.d) : null; },
  },
];

function correct(item: Item) {
  const { a, b, c, d, op } = D(item);
  return toAnswer(op === '+' ? add(q(a, b), q(c, d)) : sub(q(a, b), q(c, d)));
}

// Question types are structural: same or different bottoms, shared factor or not,
// bigger bottom first or second, adding or subtracting.
function typeOf({ a: _a, b, c: _c, d, op }: FracData): string {
  const base = b === d ? 'like' : `${lcm(b, d) === b * d ? 'unlike_coprime' : 'unlike_shared_factor'}_${b > d ? 'bigger_first' : 'smaller_first'}`;
  return `${base}_${op === '+' ? 'add' : 'sub'}`;
}
const TYPES = ['like', 'unlike_coprime_bigger_first', 'unlike_coprime_smaller_first', 'unlike_shared_factor_bigger_first', 'unlike_shared_factor_smaller_first']
  .flatMap((t) => [`${t}_add`, `${t}_sub`]);

function generate(seed: number, n: number): Item[] {
  const rng = makeRng(seed);
  const dens = [2, 3, 4, 5, 6, 8, 9, 10, 12];
  const sample = (): FracData | null => {
    const op = rng.next() < 0.5 ? '+' : '-';
    const b = rng.pick(dens);
    const d = rng.next() < 0.2 ? b : rng.pick(dens);
    const a = rng.int(1, b - 1), c = rng.int(1, d - 1);
    if (op === '-' && a * d <= c * b) return null; // keep differences positive
    return { a, b, c, d, op };
  };
  return balancedPool(rng, n, TYPES, sample, typeOf, (x) => `${x.a}/${x.b}${x.op}${x.c}/${x.d}`).map(({ value: x, type }, i) => ({
    id: `frac-${i}`,
    packId: 'fractions',
    template: type,
    prompt: `${x.a}/${x.b} ${x.op === '+' ? '+' : '−'} ${x.c}/${x.d} = ?`,
    data: x,
  }));
}

export const fractions: SkillPack = {
  id: 'fractions',
  name: 'Adding and subtracting fractions',
  gradeBand: 'Grades 4–6',
  description: 'Add or subtract two proper fractions with like or unlike denominators.',
  generate,
  correct,
  display: (_item, answer) => answer,
  bugs,
};
