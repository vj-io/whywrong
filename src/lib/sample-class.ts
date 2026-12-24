// Thirty simulated students on paper worksheets, so the class page can be seen without a class.
import { makeRng, packById, simulateAnswer } from '@/engine';
import { batchRecord, type SessionRecord } from './session';
import type { Store, Student } from './store';
import { worksheetItems } from './worksheet';

const SHEET = 1;
const SEED = 4100;
// [rule or null for none, how many students]. 15 on each skill.
const PLAN: [string, [string | null, number][]][] = [
  ['fractions', [['frac.add_across', 5], ['frac.add_tops_keep_first_bottom', 3], ['frac.multiply_bottoms_add_tops', 3], [null, 4]]],
  ['subtraction', [['sub.smaller_from_larger', 5], ['sub.borrow_across_zero', 4], ['sub.borrow_no_decrement', 2], [null, 4]]],
];

export function sampleClass(): { students: Student[]; records: SessionRecord[] } {
  const students: Student[] = [];
  const records: SessionRecord[] = [];
  for (const [packId, groups] of PLAN) {
    const pack = packById(packId);
    const items = worksheetItems(pack, SHEET);
    for (const bugId of groups.flatMap(([id, n]) => Array<string | null>(n).fill(id))) {
      const n = String(students.length + 1).padStart(2, '0');
      const rng = makeRng(SEED + students.length);
      const answers = items.map((i) => simulateAnswer(pack, { bugId, slip: 0.04, lucky: 0 }, i, rng));
      students.push({ id: `sample-${n}`, label: `S${n} (simulated)` });
      records.push({ ...batchRecord(packId, SHEET, answers, `sample-${n}`, true), id: `sample-record-${n}`, createdAt: '2026-01-01T00:00:00.000Z' });
    }
  }
  return { students, records };
}

/** The sample students and records the store does not already hold, so loading twice adds nothing. */
export function missingSample(store: Store) {
  const all = sampleClass();
  const has = new Set([...store.students, ...store.records].map((x) => x.id));
  return { students: all.students.filter((s) => !has.has(s.id)), records: all.records.filter((r) => !has.has(r.id)) };
}
