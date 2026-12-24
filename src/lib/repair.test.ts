import { describe, expect, it } from 'vitest';
import { PACKS, parseAnswer } from '@/engine';
import interventions from '@/content/interventions.json';
import { orderTrees, VISUALS, type Tok } from '@/components/repair/visual-data';
import { judge, pickRetest, ruleAnswer } from './repair';
import { batchRecord, loadSession, newRecord } from './session';
import { worksheetItems } from './worksheet';

const RULES = PACKS.flatMap((pack) => pack.bugs.map((bug) => ({ id: bug.id, pack, bug, text: interventions[bug.id as Exclude<keyof typeof interventions, '_about'>] })));

describe('visual examples', () => {
  it('covers exactly the 25 library rules', () => {
    expect(RULES).toHaveLength(25);
    expect(Object.keys(VISUALS).sort()).toEqual(RULES.map((r) => r.id).sort());
  });
  it.each(RULES)('$id shows what the engine gives, with the numbers in its text', ({ id, pack, bug, text }) => {
    const v = VISUALS[id];
    const item = { id: 'x', packId: pack.id, template: 'x', prompt: '', data: v.data as Record<string, unknown> };
    expect(ruleAnswer(pack, bug, item)).toBe(parseAnswer(v.rule));
    expect(pack.correct(item)).toBe(parseAnswer(v.right));
    expect(parseAnswer(v.rule)).not.toBe(parseAnswer(v.right));
    const d = v.data as Record<string, unknown>;
    const numbers = (id.startsWith('frac') ? [`${d.a}/${d.b}`, `${d.c}/${d.d}`] : [d.xs, d.a, d.b, d.x, d.y, d.toks].flat(2))
      .filter((n) => typeof n === 'number' || (typeof n === 'string' && /\d/.test(n)));
    expect(numbers.length).toBeGreaterThan(1);
    const said = text.conflict.replaceAll('−', '-');
    for (const n of numbers) expect(said).toContain(String(Math.abs(Number(n)) || n));
    if (pack.id === 'order') {
      const trees = orderTrees(id, d.toks as Tok[]);
      expect([trees.rule, trees.right].map((t) => (typeof t === 'number' ? t : t.value))).toEqual([Number(v.rule), Number(v.right)]);
    }
  });
});

describe('re-test', () => {
  const textOf = (t: (typeof RULES)[number]['text']) => `${t.mirror} ${t.conflict} ${t.idea} ${t.teacherMove}`;
  it.each(RULES)('$id gets three fresh questions, for live and paper checks', ({ pack, bug, text }) => {
    for (const seed of [1, 7, 42]) {
      const live = newRecord({ packId: pack.id, seed });
      const used = loadSession(live).pool.slice(0, 8);
      live.log = used.map((i) => ({ itemId: i.id, answer: pack.correct(i) }));
      const sheet = worksheetItems(pack, seed);
      const paper = batchRecord(pack.id, seed, sheet.map((i) => ruleAnswer(pack, bug, i)), null);
      for (const [r, asked] of [[live, used], [paper, sheet]] as const) {
        const items = pickRetest(r, bug, textOf(text));
        expect(items).toHaveLength(3);
        expect(new Set(items.map((i) => i.id)).size).toBe(3);
        for (const i of items) {
          expect(asked.map((a) => a.prompt)).not.toContain(i.prompt);
          expect(ruleAnswer(pack, bug, i)).not.toBe(pack.correct(i));
          if (pack.id !== 'decimals') expect(textOf(text)).not.toContain(i.prompt.replace(' = ?', ''));
        }
      }
    }
  });
  it('the live pool is the one picked from', () => {
    const r = newRecord({ packId: 'fractions', seed: 3 });
    expect(PACKS[0].generate(r.seed, r.poolSize)).toEqual(loadSession(r).pool);
  });
  it('passes on two right and no old-rule answer, fails otherwise', () => {
    const { pack, bug } = RULES[0];
    const items = pickRetest(newRecord({ packId: pack.id, seed: 7 }), bug, '');
    const good = items.map((i) => pack.correct(i)), old = items.map((i) => ruleAnswer(pack, bug, i));
    expect(judge(pack, bug, items, good)).toBe('repaired_for_now');
    expect(judge(pack, bug, items, [good[0], good[1], '999'])).toBe('repaired_for_now');
    expect(judge(pack, bug, items, [good[0], good[1], old[2]])).toBe('still_there');
    expect(judge(pack, bug, items, [good[0], '999', '998'])).toBe('still_there');
  });
});
