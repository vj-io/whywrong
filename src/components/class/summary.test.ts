import { describe, expect, it } from 'vitest';
import { makeRng, nextItem, packById, simulateAnswer } from '@/engine';
import { missingSample, sampleClass } from '@/lib/sample-class';
import { addRule, answerRecord, batchRecord, loadSession, newRecord, type SessionRecord } from '@/lib/session';
import { parseStore, type Store } from '@/lib/store';
import { worksheetItems } from '@/lib/worksheet';
import { classCounts, classRows, repairText, ruleGroups } from './summary';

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

describe('a rule found by the model', () => {
  /** A live check of a student following `bugId`, with that rule hidden from the library. */
  function play(r: SessionRecord, bugId: string) {
    const pack = packById(r.packId);
    for (let step = nextItem(loadSession(r)); step; step = nextItem(loadSession(r))) {
      if (step.sealed) r = { ...r, pending: { ...step.sealed, nonce: 'n', commitment: 'c' } };
      r = answerRecord(r, step, simulateAnswer(pack, { bugId, slip: 0, lucky: 0 }, step.item, makeRng(7)));
    }
    return r;
  }
  it('is labelled new, grouped across students, and practised from its own pool', () => {
    const bugId = 'frac.multiply_instead_of_add';
    const bug = packById('fractions').bugs.find((b) => b.id === bugId)!;
    const start = play(newRecord({ packId: 'fractions', seed: 7, exclude: [bugId] }), bugId);
    const table = Object.fromEntries(loadSession(start).pool.map((i) => [i.id, bug.apply(i)]));
    const done = play(addRule(start, { id: 'synth-1', name: 'n', description: 'd', studentVoice: 'v', table }), bugId);
    const students = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }];
    const rows = classRows({ version: 1, students, records: [{ ...done, studentId: 'a' }, { ...done, id: 'x', studentId: 'b' }] });
    expect(rows.map((r) => [r.kind, r.isNew])).toEqual([['wrong_rule', true], ['wrong_rule', true]]);
    const [group, ...rest] = ruleGroups(rows);
    expect(rest).toEqual([]);
    expect(group).toMatchObject({ isNew: true, key: 'new:n|d' });
    expect(group.students).toHaveLength(2);
    expect(group.practice.length).toBeGreaterThan(0);
    const seen = new Set(loadSession(done).log.map((x) => x.item.prompt));
    for (const i of group.practice) {
      expect(table[i.id]).not.toBeNull();
      expect(seen.has(i.prompt)).toBe(false);
    }
  });

  it('says what the re-test showed', () => {
    const r = batchRecord('fractions', 1, [], 'a');
    expect(repairText({ record: r })).toBeUndefined();
    expect(repairText({ record: { ...r, repair: { retest: [], result: 'still_there' } } })).toContain('still there');
    expect(repairText({ record: { ...r, repair: { retest: [], result: 'repaired_for_now' } } })).toContain('repaired for now');
  });

  it('on paper, one wrong answer is a slip and two are not called secure', () => {
    const pack = packById('subtraction'), items = worksheetItems(pack, 1), right = items.map((i) => pack.correct(i));
    const state = (wrong: number[]) => batchRecord('subtraction', 1, right.map((a, i) => (wrong.includes(i) ? '999' : a)), 'a').outcome.state;
    expect([state([]), state([1])]).toEqual(['mastery', 'mastery']);
    expect(state([1, 8])).toBe('inconclusive');
  });
});
