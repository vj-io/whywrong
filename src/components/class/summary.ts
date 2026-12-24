// What the class page shows, worked out from the saved store. Pure, so it can be tested.
import type { Bug, Item } from '@/engine';
import { loadSession, type SessionRecord } from '@/lib/session';
import type { Store, Student } from '@/lib/store';
import { practiceItems, practicePool } from '@/lib/practice';

export type Kind = 'wrong_rule' | 'secure' | 'closer_look';

export interface Row {
  record: SessionRecord;
  student: Student;
  skill: string;
  kind: Kind;
  rule?: Bug;
  /** The rule was proposed by the language model, not taken from the library. */
  isNew: boolean;
}

export interface Group { key: string; rule: Bug; isNew: boolean; skill: string; packId: string; students: Student[]; practice: Item[] }

/** The newest saved check per student and skill. */
export function classRows(store: Store): Row[] {
  const newest = new Map<string, SessionRecord>();
  for (const r of store.records) {
    if (!r.studentId) continue;
    const key = `${r.studentId}|${r.packId}`;
    const old = newest.get(key);
    if (!old || r.createdAt >= old.createdAt) newest.set(key, r);
  }
  return [...newest.values()].flatMap((record) => {
    const student = store.students.find((s) => s.id === record.studentId);
    if (!student) return [];
    const { pack, hyps } = loadSession(record);
    const hit = record.outcome.state === 'diagnosed' ? hyps.find((h) => h.id === record.outcome.hypothesisId) : undefined;
    const kind: Kind = hit?.bug ? 'wrong_rule' : record.outcome.state === 'mastery' ? 'secure' : 'closer_look';
    return [{ record, student, skill: pack.name, kind, rule: hit?.bug, isNew: !!hit?.bug && record.synthesized.some((s) => s.id === hit.id) }];
  }).sort((a, b) => a.student.label.localeCompare(b.student.label, undefined, { numeric: true }) || a.skill.localeCompare(b.skill));
}

/** Students, not checks: one student with a wrong rule in any skill counts once, there. */
export function classCounts(rows: Row[]) {
  const kinds = new Map<string, Kind[]>();
  for (const r of rows) kinds.set(r.student.id, [...(kinds.get(r.student.id) ?? []), r.kind]);
  const each = [...kinds.values()];
  const wrong = each.filter((k) => k.includes('wrong_rule')).length;
  const secure = each.filter((k) => k.every((x) => x === 'secure')).length;
  return { checked: each.length, wrong, secure, closer: each.length - wrong - secure };
}

/** One entry per wrong rule found, most students first. Practice avoids every question those students have seen. */
export function ruleGroups(rows: Row[]): Group[] {
  const byRule = new Map<string, Row[]>();
  for (const r of rows) {
    if (!r.rule) continue;
    // Model-made ids are only unique within one check, so new rules are matched by what they say.
    const key = r.isNew ? `new:${r.rule.name}|${r.rule.description}` : r.rule.id;
    byRule.set(key, [...(byRule.get(key) ?? []), r]);
  }
  return [...byRule].map(([key, members]) => {
    const { rule, isNew, record, skill } = members[0];
    const sessions = members.map((m) => loadSession(m.record));
    const seen = new Set(sessions.flatMap((s) => s.log.map((x) => x.item.prompt)));
    // A model-made rule only knows the questions of the check it came from.
    const pool = isNew ? sessions[0].pool : practicePool(sessions[0].pack);
    return { key, rule: rule!, isNew, skill, packId: record.packId, students: members.map((m) => m.student), practice: practiceItems(sessions[0].pack, rule!, pool, seen) };
  }).sort((a, b) => b.students.length - a.students.length || a.rule.name.localeCompare(b.rule.name));
}

export function confidenceWords({ kind, record }: Row): string {
  if (kind === 'closer_look') return 'Not enough to say';
  const p = record.outcome.confidence;
  return `${p >= 0.97 ? 'Very confident' : 'Confident'} (${p >= 0.995 ? 'over 99' : Math.round(p * 100)}%)`;
}

/** What the re-test after a repair showed, if there was one. */
export const repairText = ({ record }: Pick<Row, 'record'>) =>
  record.repair && (record.repair.result === 'repaired_for_now' ? 'Re-test: repaired for now. Check again in a few days.' : 'Re-test: the rule is still there.');

export const outcomeText = (row: Pick<Row, 'kind' | 'rule'>) =>
  row.kind === 'wrong_rule' ? `Using a wrong rule: ${row.rule!.name}` : row.kind === 'secure' ? 'Secure' : 'Needs a closer look';
