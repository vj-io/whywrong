import { describe, expect, it } from 'vitest';
import { packById } from '@/engine';
import { missingSample, sampleClass } from '@/lib/sample-class';
import { batchRecord, loadSession } from '@/lib/session';
import { parseStore, type Store } from '@/lib/store';
import { worksheetItems } from '@/lib/worksheet';
import { classCounts, classRows, ruleGroups } from './summary';

const empty: Store = { version: 1, students: [], records: [] };
const sample = (): Store => ({ version: 1, ...sampleClass() });

describe('sample class', () => {
  it('is 30 labelled simulated students that survive storage', () => {
    const s = sample();
    expect(s.students).toHaveLength(30);
    expect(s.records).toHaveLength(30);
    expect(s.students.every((x) => / \(simulated\)$/.test(x.label))).toBe(true);
    expect(s.records.every((r) => r.simulated && r.mode === 'batch')).toBe(true);
    expect(new Set(s.records.map((r) => r.packId))).toEqual(new Set(['fractions', 'subtraction']));
    expect(parseStore(JSON.stringify(s)).records).toHaveLength(30);
  });
  it('is the same every time', () => expect(sampleClass()).toEqual(sampleClass()));
  it('adds nothing the second time', () => {
    expect(missingSample(empty).records).toHaveLength(30);
    expect(missingSample(sample())).toEqual({ students: [], records: [] });
  });
});

describe('class summary', () => {
  it('groups the sample class by rule, with secure students and unseen practice', () => {
    const rows = classRows(sample());
    const groups = ruleGroups(rows);
    expect(groups.filter((g) => g.students.length >= 2).length).toBeGreaterThanOrEqual(3);
    expect(rows.some((r) => r.kind === 'secure')).toBe(true);
    const c = classCounts(rows);
    expect(c.checked).toBe(30);
    expect(c.wrong + c.secure + c.closer).toBe(30);
    for (const g of groups) {
      expect(g.practice).toHaveLength(3);
      const seen = new Set(rows.filter((r) => g.students.includes(r.student)).flatMap((r) => loadSession(r.record).log.map((x) => x.item.prompt)));
      expect(g.practice.some((i) => seen.has(i.prompt))).toBe(false);
    }
  });
  it('keeps only the newest check per student and skill, and skips one-off checks', () => {
    const pack = packById('fractions');
    const items = worksheetItems(pack, 1);
    const right = items.map((i) => pack.correct(i));
    const wrong = items.map((i) => pack.bugs[0].apply(i) ?? pack.correct(i));
    const student = { id: 'a', label: 'R.K.' };
    const old = { ...batchRecord('fractions', 1, wrong, 'a'), createdAt: '2026-01-01T00:00:00.000Z' };
    const now = { ...batchRecord('fractions', 1, right, 'a'), createdAt: '2026-02-01T00:00:00.000Z' };
    const rows = classRows({ version: 1, students: [student], records: [now, old, batchRecord('fractions', 1, wrong, null)] });
    expect(rows.map((r) => [r.record.id, r.kind])).toEqual([[now.id, 'secure']]);
    expect(classRows({ version: 1, students: [student], records: [old] })[0].rule?.id).toBe('frac.add_across');
  });
});
