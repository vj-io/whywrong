// Skill pack: adding and subtracting signed integers.
import type { Bug, Item, SkillPack } from '../types.ts';
import { int } from '../rational.ts';
import { makeRng } from '../rng.ts';

interface IntData { x: number; y: number; op: '+' | '-' }
const D = (item: Item) => item.data as IntData;
const value = ({ x, y, op }: IntData) => (op === '+' ? x + y : x - y);
const differs = (item: Item, v: number) => (v === value(D(item)) ? null : int(v));
const show = (n: number) => (n < 0 ? `(−${Math.abs(n)})` : String(n));

const bugs: Bug[] = [
  {
    id: 'int.subtract_negative_as_subtract',
    name: 'Ignores the double negative',
    description: 'Treats subtracting a negative number as ordinary subtraction: 5 − (−3) becomes 5 − 3.',
    studentVoice: 'Minus a negative is still taking away.',
    source: 'Vlassis (2004), Making sense of the minus sign',
    apply: (item) => { const { x, y, op } = D(item); return op === '-' && y < 0 ? differs(item, x - Math.abs(y)) : null; },
  },
  {
    id: 'int.add_sizes_keep_bigger_sign',
    name: 'Adds the sizes, keeps the sign of the bigger number',
    description: 'When adding numbers with different signs, adds their sizes and gives the answer the sign of the number that looks bigger: −3 + 5 becomes 8.',
    studentVoice: 'Adding always makes it more. I add the numbers and use the sign of the bigger one.',
    source: 'Vlassis (2004); Bofferding (2014), Negative integer understanding',
    apply: (item) => {
      const { x, y, op } = D(item);
      if (op !== '+' || Math.sign(x) * Math.sign(y) >= 0) return null;
      const s = Math.abs(x) >= Math.abs(y) ? Math.sign(x) : Math.sign(y);
      return differs(item, s * (Math.abs(x) + Math.abs(y)));
    },
  },
  {
    id: 'int.two_negatives_make_positive',
    name: 'Two negatives make a positive (when adding)',
    description: 'Overextends the multiplication rule to addition: (−4) + (−3) becomes +7.',
    studentVoice: 'Two negatives make a positive.',
    source: 'Overgeneralised sign rule (Vlassis, 2004)',
    apply: (item) => { const { x, y, op } = D(item); return op === '+' && x < 0 && y < 0 ? differs(item, Math.abs(x) + Math.abs(y)) : null; },
  },
  {
    id: 'int.no_negative_results',
    name: 'Always takes the smaller from the larger',
    description: 'Believes you cannot take a bigger number from a smaller one, so 3 − 8 is answered as 8 − 3.',
    studentVoice: 'You cannot take 8 from 3, so I do 8 take away 3.',
    source: 'Bofferding (2014); commutativity overgeneralised to subtraction',
    apply: (item) => { const { x, y, op } = D(item); return op === '-' && x >= 0 && y >= 0 && x < y ? differs(item, y - x) : null; },
  },
  {
    id: 'int.detached_minus',
    name: 'Detaches the leading minus sign',
    description: 'Sets the first minus sign aside, works out the rest, then puts the sign back: −5 − 3 becomes −(5 − 3) = −2.',
    studentVoice: 'I do 5 take away 3 first, then put the minus back on.',
    source: 'Detachment from the minus sign (Linchevski & Livneh, 1999; Vlassis, 2004)',
    apply: (item) => { const { x, y, op } = D(item); return op === '-' && x < 0 && y > 0 ? differs(item, -(Math.abs(x) - y)) : null; },
  },
];

// Items are generated round-robin over sign patterns so every bug has plenty of chances to show.
const PATTERNS: { name: string; op: '+' | '-'; sx: 1 | -1; sy: 1 | -1; needSmallerFirst?: boolean }[] = [
  { name: 'pos_minus_bigger_pos', op: '-', sx: 1, sy: 1, needSmallerFirst: true },
  { name: 'neg_minus_pos', op: '-', sx: -1, sy: 1 },
  { name: 'pos_minus_neg', op: '-', sx: 1, sy: -1 },
  { name: 'neg_minus_neg', op: '-', sx: -1, sy: -1 },
  { name: 'neg_plus_pos', op: '+', sx: -1, sy: 1 },
  { name: 'pos_plus_neg', op: '+', sx: 1, sy: -1 },
  { name: 'neg_plus_neg', op: '+', sx: -1, sy: -1 },
];

function generate(seed: number, n: number): Item[] {
  const rng = makeRng(seed);
  const out: Item[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (out.length < n && guard++ < n * 300) {
    const pat = PATTERNS[guard % PATTERNS.length];
    let ax = rng.int(1, 12), ay = rng.int(1, 12);
    if (ax === ay) continue;
    if (pat.needSmallerFirst && ax > ay) [ax, ay] = [ay, ax];
    const x = pat.sx * ax, y = pat.sy * ay, op = pat.op;
    const key = `${x}${op}${y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: `int-${out.length}`, packId: 'integers', template: pat.name, prompt: `${show(x)} ${op === '+' ? '+' : '−'} ${show(y)} = ?`, data: { x, y, op } });
  }
  return out;
}

export const integers: SkillPack = {
  id: 'integers',
  name: 'Adding and subtracting negative numbers',
  gradeBand: 'Grades 6–8',
  description: 'Add or subtract two integers between −12 and 12.',
  generate,
  correct: (item) => int(value(D(item))),
  display: (_item, answer) => answer.replace('-', '−'),
  bugs,
};
