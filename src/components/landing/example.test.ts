import { describe, expect, it } from 'vitest';
import { fractions, parseAnswer } from '@/engine';
import { verifyCommitment } from '@/lib/commit';
import { SEAL, SEAL_ITEM, SUMS } from './example';

const rule = fractions.bugs.find((b) => b.id === 'frac.add_across')!;
const item = (x: string, y: string) => {
  const [a, b] = x.split('/').map(Number), [c, d] = y.split('/').map(Number);
  return { ...SEAL_ITEM, data: { a, b, c, d, op: '+' } };
};

describe('landing example', () => {
  it.each(SUMS)('%s + %s = %s is what the rule gives, and is wrong', (x, y, wrote) => {
    expect(rule.apply(item(x, y))).toBe(parseAnswer(wrote));
    expect(parseAnswer(wrote)).not.toBe(fractions.correct(item(x, y)));
  });
  it('the sealed example is real', async () => {
    expect(rule.apply(SEAL_ITEM)).toBe(SEAL.answer);
    expect(await verifyCommitment(SEAL)).toBe(true);
  });
});
