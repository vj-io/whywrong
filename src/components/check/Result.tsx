'use client';
import Link from 'next/link';
import { useState } from 'react';
import { evidenceFor, ranked, requirements, status } from '@/engine';
import type { Session } from '@/engine';
import { hypothesisName, isSynth, type SessionRecord } from '@/lib/session';
import { saveRecord, studentIdFor, useStore } from '@/lib/store';
import { ItemText, AnswerText } from '../Maths';
import { CHECKS } from './Desk';
import { NewRule } from './NewRule';
import { Verify } from './SealedPanel';

const pctWords = (p: number) => `${p >= 0.97 ? 'Very confident' : 'Confident'} (${p >= 0.995 ? 'over 99' : Math.round(p * 100)}%)`;
const VERDICT = {
  explained: '✓ Rule gives this exact answer',
  unexplained: '? Not explained by the rule',
  control_passed: '✓ Right, as the rule expects',
  expected_error_missing: '– Expected an error, got it right',
} as const;

export function Result({ record, session, student }: { record: SessionRecord; session: Session; student: boolean }) {
  const st = status(session);
  const rank = ranked(session);
  const top = rank[0];
  const lead = st.state === 'diagnosed' ? top : rank.find((r) => r.kind === 'bug');
  const wrong = session.log.filter((r) => r.answer !== session.pack.correct(r.item));
  const types = new Set(session.pool.map((i) => i.template)).size;
  const synth = st.state === 'diagnosed' && isSynth(session, top.id);

  if (student) {
    return (
      <section className="board mx-auto max-w-2xl"><div className="space-y-5 p-6 sm:p-10">
        <h1 className="text-4xl">That&apos;s all the questions. Thank you!</h1>
        <p className="text-lg">{st.state === 'diagnosed' ? 'I noticed how you work these out. Let’s look at it together.' : 'Your teacher can look at the answers now.'}</p>
        {st.state === 'diagnosed' && <Link href={`/repair?id=${record.id}&view=student`} className="btn btn-chalk">Look at my rule</Link>}
        <p><Link href={`/check?id=${record.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">Teacher: open the result</Link></p>
      </div></section>
    );
  }

  return (
    <div className="space-y-10">
      {record.simulated && <p className="border-l-4 border-suspect-ink pl-3">This is a <strong>simulated student</strong>, not a real child.</p>}
      <section className="board" data-testid="result" data-state={st.state}><div className="space-y-5 p-6 sm:p-10">
        {st.state === 'diagnosed' && (
          <>
            {synth && <p className="inline-block bg-hand px-3 py-1 font-bold text-ink">New pattern, not yet reviewed by a teacher</p>}
            <p className="text-chalk-soft">The student is using this rule:</p>
            <h1 className="text-4xl text-suspect sm:text-5xl">{top.hypothesis.bug!.name}</h1>
            <p className="hand max-w-prose text-2xl text-hand">“{top.hypothesis.bug!.studentVoice}”</p>
            <p className="max-w-prose">{top.hypothesis.bug!.description}</p>
            <p>{pctWords(st.confidence)}, after {session.log.length} questions{record.mode === 'live' && <>. {record.predictions.filter((p) => p.hit).length} of {record.predictions.length} sealed predictions came true</>}.</p>
            <Link href={`/repair?id=${record.id}`} className="btn btn-chalk text-lg">Start the repair</Link>
          </>
        )}
        {st.state === 'mastery' && (
          <>
            <h1 className="text-4xl sm:text-5xl">No misconception found</h1>
            <p className="max-w-prose text-lg">{record.mode === 'live' ? <>Checked across all {types} question types.</> : <>Checked on one {session.log.length}-question worksheet.</>}
              {wrong.map((w) => <span key={w.item.id}> One wrong answer on question {session.log.indexOf(w) + 1} looked like a slip{record.mode === 'live' ? ': the same kind of question was answered correctly twice afterwards' : ''}.</span>)}</p>
          </>
        )}
        {st.state === 'unmodeled' && (
          <>
            <h1 className="text-4xl sm:text-5xl">No rule I know explains these answers</h1>
            <p className="max-w-prose text-lg">I compared them with all {session.pack.bugs.length - (record.exclude?.length ?? 0)} rules I know for this skill, and no single one fits. It could be a new rule, a mix of rules, or guesses, so I won&apos;t name one.</p>
            <NewRule record={record} />
          </>
        )}
        {st.state === 'inconclusive' && (
          <>
            <h1 className="text-4xl sm:text-5xl">I&apos;m not sure yet</h1>
            <p className="max-w-prose text-lg">The answers don&apos;t point clearly one way. My best guess is “{hypothesisName(session, st.best)}”, but it hasn&apos;t passed every check, so please don&apos;t act on it yet.</p>
            {lead && <Missing session={session} lead={lead} />}
          </>
        )}
      </div></section>

      <Evidence record={record} session={session} lead={st.state === 'mastery' ? undefined : lead} diagnosed={st.state === 'diagnosed'} />

      {st.state === 'diagnosed' && (
        <section className="max-w-prose space-y-2">
          <h2 className="text-2xl">What else it could have been</h2>
          <ul>{rank.slice(1, 3).map((r) => <li key={r.id} className="flex justify-between border-b border-line py-2"><span>{hypothesisName(session, r.id)}</span><span className="tabular-nums">{r.p < 0.005 ? 'under 1' : Math.round(r.p * 100)}%</span></li>)}</ul>
        </section>
      )}

      <SaveToClass record={record} />
      <div className="flex flex-wrap gap-3">
        <Link href="/check" className="btn btn-primary">{record.demo ? 'Try it yourself' : 'Check another student'}</Link>
        <Link href="/evidence" className="btn btn-quiet">How far can I trust this?</Link>
      </div>
    </div>
  );
}

function Missing({ session, lead }: { session: Session; lead: ReturnType<typeof ranked>[number] }) {
  const req = requirements(session, lead);
  const open = CHECKS.filter(([k]) => !req[k]);
  return open.length ? <p>Still missing: {open.map(([, l]) => l.toLowerCase()).join(', ')}.</p> : null;
}

function Evidence({ record, session, lead, diagnosed }: { record: SessionRecord; session: Session; lead?: ReturnType<typeof ranked>[number]; diagnosed: boolean }) {
  // Without a leading rule the table compares with "no misconception": right or wrong only.
  const rows = lead ? evidenceFor(session, lead.hypothesis) : evidenceFor(session, session.hyps.find((h) => h.kind === 'correct')!);
  const showRule = diagnosed && lead;
  return (
    <section className="space-y-3">
      <h2 className="text-2xl">{diagnosed ? 'How I know' : 'The answers'}</h2>
      {record.packId === 'fractions' && <p className="text-ink-soft">Fractions are shown in lowest terms, so 2/8 appears as 1/4.</p>}
      <div className="sheet overflow-x-auto" tabIndex={0} role="region" aria-label="Evidence table">
        <table className="stack w-full text-left">
          <thead><tr className="border-b-2 border-ink-soft [&>th]:px-4 [&>th]:py-3"><th scope="col">Question</th><th scope="col">Student wrote</th><th scope="col">Correct</th>{showRule && <th scope="col">Rule predicts</th>}<th scope="col">What it shows</th></tr></thead>
          <tbody>
            {rows.map((e, i) => {
              const p = record.predictions.find((x) => x.itemId === e.item.id && (!lead || x.hypothesisId === lead.id));
              return (
                <tr key={e.item.id} className="border-b border-line align-top last:border-0 [&>td]:px-4 [&>td]:py-3">
                  <td data-label="Question"><span className="mr-2 text-ink-soft tabular-nums">{i + 1}.</span><ItemText item={e.item} /></td>
                  <td data-label="Student wrote"><span className="hand text-xl"><AnswerText pack={session.pack} item={e.item} answer={e.answer} /></span></td>
                  <td data-label="Correct"><AnswerText pack={session.pack} item={e.item} answer={e.correct} /></td>
                  {showRule && <td data-label="Rule predicts" className="text-suspect-ink"><AnswerText pack={session.pack} item={e.item} answer={e.predicted!} /></td>}
                  <td data-label="What it shows">
                    <div>{showRule ? VERDICT[e.verdict] : e.answer === e.correct ? '✓ Correct' : '✕ Not correct'}
                    {showRule && p && <><strong className="mt-1 block text-suspect-ink">{p.hit ? 'Predicted in advance' : 'Predicted in advance, and missed'}</strong><Verify p={p} /></>}</div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function SaveToClass({ record }: { record: SessionRecord }) {
  const store = useStore();
  const [label, setLabel] = useState('');
  if (record.demo) return null;
  const saved = record.studentId && store.students.find((s) => s.id === record.studentId);
  if (saved) return <p className="text-lg">Saved to the class as <strong>{saved.label}</strong>. <Link className="link" href="/class">See the class</Link></p>;
  return (
    <form className="sheet max-w-xl space-y-2 p-5" onSubmit={(e) => { e.preventDefault(); if (label.trim()) saveRecord({ ...record, studentId: studentIdFor(label) }); }}>
      <label htmlFor="label" className="font-bold">Save to the class</label>
      <p id="label-help" className="text-ink-soft">Use initials or a roll number, not a full name. It stays in this browser.</p>
      <div className="flex gap-2">
        <input id="label" aria-describedby="label-help" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} className="min-h-12 w-full min-w-0 rounded border-2 border-ink-soft px-3" />
        <button className="btn btn-primary" disabled={!label.trim()}>Save</button>
      </div>
    </form>
  );
}
