// The landing page's own example: four sums by one rule, and one sealed prediction. Checked against the engine in example.test.ts.

/** [first fraction, second fraction, what the child wrote]. Unreduced, as a child would leave it. */
export const SUMS = [
  ['1/2', '1/3', '2/5'],
  ['2/3', '1/4', '3/7'],
  ['1/4', '3/5', '4/9'],
  ['3/8', '1/6', '4/14'],
] as const;

export const SEAL = {
  itemId: 'landing-example',
  hypothesisId: 'frac.add_across',
  answer: '3/7',
  confidence: 0.95,
  nonce: '5f0c9a1e7b2d4c8a9e3f6b1d0a7c2e54',
  commitment: 'c58e3cd09f865074e7b97e7c2151d8e31634d2ad869c36f35d850a4e0506eec8',
};
export const SEAL_ITEM = { id: SEAL.itemId, packId: 'fractions', template: 'example', prompt: '2/5 + 1/2 = ?', data: { a: 2, b: 5, c: 1, d: 2, op: '+' } };
