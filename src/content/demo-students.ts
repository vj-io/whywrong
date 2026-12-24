// Three preset simulated students. Fixed seeds and no noise, so each run is identical. Asha's seed was picked so her first sealed prediction is 1/2 + 1/3 = 2/5.
export interface DemoStudent { key: string; name: string; packId: string; bugId: string; seed: number; exclude?: string[]; line: string }

export const DEMOS: DemoStudent[] = [
  { key: 'asha', name: 'Asha', packId: 'fractions', bugId: 'frac.add_across', seed: 90, line: 'Fractions. One hidden rule.' },
  { key: 'ravi', name: 'Ravi', packId: 'subtraction', bugId: 'sub.borrow_across_zero', seed: 7, line: 'Subtraction. Fine, until there is a zero.' },
  { key: 'zoya', name: 'Zoya', packId: 'fractions', bugId: 'frac.multiply_instead_of_add', seed: 7, exclude: ['frac.multiply_instead_of_add'], line: 'A rule that is missing from the library.' },
];
