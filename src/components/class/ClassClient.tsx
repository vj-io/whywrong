'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef } from 'react';
import interventions from '@/content/interventions.json';
import { missingSample } from '@/lib/sample-class';
import { clearAll, getStore, saveMany, useHydrated, useStore } from '@/lib/store';
import { ItemText } from '../Maths';
import { classCounts, classRows, confidenceWords, outcomeText, repairText, ruleGroups, type Group, type Row } from './summary';

const NEW_LABEL = 'New pattern, not yet reviewed by a teacher';
const moves = interventions as unknown as Record<string, { teacherMove?: string } | undefined>;
const loadSample = () => { const s = missingSample(getStore()); saveMany(s.students, s.records); };

export function ClassClient() {
  const store = useStore();
  const hydrated = useHydrated();
  const rows = useMemo(() => classRows(store), [store]);
  const groups = useMemo(() => ruleGroups(rows), [rows]);
  const dialog = useRef<HTMLDialogElement>(null);

  // /class?sample opens with the sample class already loaded.
  const router = useRouter();
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('sample')) return;
    loadSample();
    router.replace('/class');
  }, [router]);

  if (!hydrated) return <p role="status">Opening the register…</p>;
  if (!rows.length) {
    return (
      <div className="max-w-prose space-y-4">
        <h1 className="text-3xl sm:text-4xl">Class</h1>
        <p>No students yet. Scan a worksheet or load a sample class.</p>
        <div className="flex flex-wrap gap-3">
          <Link className="btn btn-primary" href="/scan">Scan a worksheet</Link>
          <button type="button" className="btn btn-quiet" onClick={loadSample}>Load a sample class</button>
        </div>
      </div>
    );
  }

  const c = classCounts(rows);
  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <h1 className="text-3xl sm:text-4xl">Class</h1>
        {rows.some((r) => r.record.simulated) && (
          <p className="border-l-4 border-suspect-ink pl-3">This class includes <strong>simulated students</strong>, not real children. They are marked (simulated).</p>
        )}
        <p className="text-lg" data-testid="summary">{c.checked} {c.checked === 1 ? 'student' : 'students'} checked: {c.wrong} using a wrong rule, {c.secure} secure, {c.closer} {c.closer === 1 ? 'needs' : 'need'} a closer look.</p>
        <div className="no-print flex flex-wrap gap-3">
          <Link className="btn btn-primary" href="/scan">Scan a worksheet</Link>
          <button type="button" className="btn btn-quiet" onClick={() => window.print()}>Print</button>
          <button type="button" className="btn btn-quiet" onClick={loadSample}>Load a sample class</button>
          <button type="button" className="btn btn-quiet" onClick={() => dialog.current?.showModal()}>Clear all data</button>
        </div>
      </header>

      <section aria-labelledby="map" className="board print:border-2 print:border-ink print:bg-none print:bg-sheet print:text-ink print:shadow-none">
        <div className="p-5 sm:p-8">
          <h2 id="map" className="mb-4 text-2xl">Misconception map</h2>
          {groups.length ? (
            <ul className="divide-y divide-slate-line">
              {groups.map((g) => (
                <li key={g.key} data-testid="map-row" className="grid break-inside-avoid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] sm:gap-6">
                  <div>
                    <p className="text-xl font-bold text-suspect print:text-suspect-ink">{g.rule.name}</p>
                    <p className="text-chalk-soft print:text-ink">{g.skill}. {g.students.length} {g.students.length === 1 ? 'student' : 'students'}</p>
                    {g.isNew && <p className="font-bold text-hand print:text-ink">{NEW_LABEL}</p>}
                  </div>
                  <ul className="flex flex-wrap content-start gap-x-6 gap-y-1 text-lg">{g.students.map((s) => <li key={s.id}>{s.label}</li>)}</ul>
                </li>
              ))}
            </ul>
          ) : <p>No wrong rule found yet.</p>}
        </div>
      </section>

      <Groups groups={groups.filter((g) => g.students.length > 1)} rows={rows} />

      <section className="space-y-3 print:break-before-page">
        <h2 className="text-2xl">Every student</h2>
        <div className="sheet overflow-x-auto print:overflow-visible" tabIndex={0} role="region" aria-label="All checks">
          <table className="stack w-full text-left print:text-sm">
            <thead><tr className="border-b-2 border-ink-soft [&>th]:px-3 [&>th]:py-3"><th scope="col">Student</th><th scope="col">Skill</th><th scope="col">Outcome</th><th scope="col">Confidence</th><th scope="col">Date</th><th scope="col" className="no-print">Result</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.record.id} className="border-b border-line align-top last:border-0 [&>td]:px-3 [&>td]:py-2">
                  <td data-label="Student"><div>{r.student.label}</div></td>
                  <td data-label="Skill"><div>{r.skill}</div></td>
                  <td data-label="Outcome"><div>{outcomeText(r)}{r.record.repair && <span className="block font-bold">{repairText(r)}</span>}{r.isNew && <span className="block font-bold">{NEW_LABEL}</span>}</div></td>
                  <td data-label="Confidence"><div>{confidenceWords(r)}</div></td>
                  <td data-label="Date" className="whitespace-nowrap"><div>{new Date(r.record.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</div></td>
                  <td data-label="Result" className="no-print"><Link className="link inline-flex min-h-11 items-center" href={`/check?id=${r.record.id}`} aria-label={`Open result for ${r.student.label}, ${r.skill}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <dialog ref={dialog} aria-labelledby="clear-title" className="sheet m-auto w-[min(26rem,calc(100vw-2rem))] p-6 text-ink backdrop:bg-ink/60">
        <h2 id="clear-title" className="text-2xl">Clear all data?</h2>
        <p className="my-3">This removes every student and result from this browser. It cannot be undone.</p>
        <form method="dialog" className="flex flex-wrap justify-end gap-3">
          <button className="btn btn-quiet" autoFocus>Cancel</button>
          <button className="btn btn-primary" onClick={clearAll}>Clear everything</button>
        </form>
      </dialog>
    </div>
  );
}

function Groups({ groups, rows }: { groups: Group[]; rows: Row[] }) {
  const listed = (kind: Row['kind']) => rows.filter((r) => r.kind === kind);
  return (
    <section className="space-y-4 print:break-before-page">
      <h2 className="text-2xl">Groups to teach</h2>
      {groups.map((g) => (
        <article key={g.key} data-testid="group" className="sheet break-inside-avoid space-y-3 p-5">
          <h3 className="text-xl">{g.rule.name}</h3>
          {g.isNew && <p className="font-bold text-unsure">{NEW_LABEL}</p>}
          <p><strong>Who:</strong> {g.students.map((s) => s.label).join(', ')}</p>
          <p className="max-w-prose"><strong>The rule:</strong> {g.rule.description}</p>
          <p className="max-w-prose"><strong>Ten-minute activity:</strong> {(!g.isNew && moves[g.key]?.teacherMove) || 'No activity has been written for this new pattern yet.'}</p>
          {g.practice.length > 0 && (
            <div>
              <h4 className="font-bold">Practice questions</h4>
              <ol className="ml-5 list-decimal">{g.practice.map((i) => <li key={i.id} className="py-1"><ItemText item={i} /></li>)}</ol>
            </div>
          )}
        </article>
      ))}
      {([['secure', 'Secure', 'No misconception found. Ready for harder work.'], ['closer_look', 'Needs a closer look', 'The answers do not point to one rule. Ask each student to talk through a few questions.']] as const).map(([kind, title, note]) => {
        const who = listed(kind);
        return who.length > 0 && (
          <article key={kind} data-testid={`group-${kind}`} className="sheet break-inside-avoid space-y-2 p-5">
            <h3 className="text-xl">{title}</h3>
            <p>{note}</p>
            <p>{who.map((r) => `${r.student.label} (${r.skill})`).join(', ')}</p>
          </article>
        );
      })}
    </section>
  );
}
