import { describe, expect, it } from 'vitest';
import { PACKS } from '@/engine';
import { practiceItems, practicePool } from './practice';
import { worksheetItems } from './worksheet';

describe('practiceItems', () => {
  it.each(PACKS.flatMap((pack) => pack.bugs.map((bug) => [bug.id, pack, bug] as const)))('%s yields three unseen questions the rule gets wrong', (_id, pack, bug) => {
    const used = new Set([1, 2, 3, 4, 5, 6, 7, 8].flatMap((v) => worksheetItems(pack, v).map((i) => i.prompt)));
    const got = practiceItems(pack, bug, practicePool(pack), used);
    expect(got).toHaveLength(3);
    expect(new Set(got.map((i) => i.prompt)).size).toBe(3);
    for (const i of got) {
      expect(used.has(i.prompt)).toBe(false);
      expect(bug.apply(i)).not.toBeNull();
      expect(bug.apply(i)).not.toBe(pack.correct(i));
    }
  });
});
