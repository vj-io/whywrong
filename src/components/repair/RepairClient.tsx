'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { evidenceFor } from '@/engine';
import type { Answer, Bug, Item, Session } from '@/engine';
import interventions from '@/content/interventions.json';
import { DEMOS } from '@/content/demo-students';
import { NO_SERVER } from '@/lib/health';
import { judge, pickRetest, RETEST_SIZE } from '@/lib/repair';
import { loadSession, type SessionRecord } from '@/lib/session';
import { saveRecord, useHydrated, useStore } from '@/lib/store';
import { AnswerInput } from '../AnswerInput';
import { AnswerText, ItemPrompt, ItemText, MathText } from '../Maths';
import { Visual } from './Visual';

interface Text { mirror: string; conflict: string; idea: string; teacherMove: string; example?: { prompt?: string } }
const LIBRARY = interventions as unknown as Record<string, Text & { visual: string }>;
const RESULT = {
  repaired_for_now: 'Repaired for now. Check again in a few days.',
  still_there: 'Still there. That’s fine: this one usually takes more than one go. Work through one with your teacher next.',
};

export function RepairClient() {
  const params = useSearchParams();
  const hydrated = useHydrated();
  const store = useStore();
  const record = store.records.find((r) => r.id === params.get('id'));
  if (!hydrated) return <p role="status">Getting the board ready…</p>;

  const id = record?.outcome.state === 'diagnosed' ? record.outcome.hypothesisId : undefined;
  const session = record && id ? loadSession(record) : undefined;
  const bug = session?.hyps.find((h) => h.id === id)?.bug;
  if (!record || !session || !bug) {
    return (
      <div className="max-w-prose space-y-4">
        <h1 className="text-3xl">Nothing to repair here yet</h1>
        <p>A repair starts after a check has named a rule. This link does not point to one on this device.</p>
        <Link href="/check" className="btn btn-primary">Check a student</Link>
      </div>
    );
  }
  return <Repair key={record.id} record={record} session={session} bug={bug} student={params.get('view') === 'student'} />;
}

/** undefined while asking; null when there is no usable text. */
function useExplanation(session: Session, bug: Bug, record: SessionRecord, wanted: boolean): Text | null | undefined {
  const [text, setText] = useState<Text | null>();
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const { code, sig } = record.synthesized.find((s) => s.id === bug.id) ?? {};
    fetch('/api/explain', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        packId: record.packId,
        bug: { id: bug.id, name: bug.name, description: bug.description, studentVoice: bug.studentVoice, code, sig },
        evidence: session.log.map((r) => ({ prompt: r.item.prompt, studentAnswer: session.pack.display(r.item, r.answer) })),
        language: 'en',
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const ok = d && !d.fallback && ['mirror', 'conflict', 'idea', 'teacherMove'].every((k) => typeof d[k] === 'string' && d[k]);
        if (live) setText(ok ? d : null);
      })
      .catch(() => { if (live) setText(null); });
    return () => { live = false; };
    // Asked once per page: the record only changes when the re-test is saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, bug.id]);
  return wanted ? text : null;
}

function Repair({ record, session, bug, student }: { record: SessionRecord; session: Session; bug: Bug; student: boolean }) {
  const library = Object.hasOwn(LIBRARY, bug.id) ? LIBRARY[bug.id] : undefined;
  const made = useExplanation(session, bug, record, !library && !NO_SERVER);
  const text: Text | null | undefined = library ?? made;
  const [step, setStep] = useState(0);
  const [saidYes, setSaidYes] = useState(false);
  const steps = text === null ? ['Mirror', 'Conflict', 'Re-test'] : ['Mirror', 'Conflict', 'Idea', 'Re-test'];
  const name = steps[step];
  const own = evidenceFor(session, session.hyps.find((h) => h.id === bug.id)!);
  // Show the answer that was predicted in advance, if one was.
  const predicted = new Set(record.predictions.filter((p) => p.hit && p.hypothesisId === bug.id).map((p) => p.itemId));
  const example = own.find((e) => e.verdict === 'explained' && predicted.has(e.item.id)) ?? own.find((e) => e.verdict === 'explained');
  const go = (n: number) => { setStep(n); window.scrollTo({ top: 0 }); };
  const next = <button type="button" className="btn btn-primary" onClick={() => go(step + 1)}>Next</button>;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {!library && <p className="border-l-4 border-unsure bg-unsure-bg px-3 py-2 font-bold text-unsure">New pattern, not yet reviewed by a teacher</p>}
      {record.simulated && <p className="border-l-4 border-suspect-ink pl-3">This is a <strong>simulated student</strong>, not a real child.</p>}
      <ol aria-label="Steps" className="flex flex-wrap gap-x-2 border-b border-line">
        {steps.map((s, i) => (
          <li key={s}>
            <button type="button" onClick={() => go(i)} disabled={i > step} aria-current={i === step ? 'step' : undefined}
              className={`min-h-11 border-b-4 px-2 ${i === step ? 'border-slate font-bold' : 'border-transparent text-ink-soft'}`}>{i + 1}. {s}{i < step && <span aria-label="done"> ✓</span>}</button>
          </li>
        ))}
      </ol>

      {text === undefined && <p role="status">Writing this up…</p>}

      {text !== undefined && name === 'Mirror' && (
        <>
          <h1 className="text-3xl">Here&apos;s what you&apos;ve been doing.</h1>
          <section className="board"><div className="space-y-4 p-6">
            <p className="text-2xl"><MathText>{text ? text.mirror : bug.studentVoice}</MathText></p>
            {example && (
              <p className="flex flex-wrap items-center gap-x-4 text-xl">
                <span>For <ItemText item={example.item} />, you wrote</span>
                <span className="hand text-4xl text-hand"><AnswerText pack={session.pack} item={example.item} answer={example.answer} /></span>
                {record.packId === 'fractions' && <span className="text-base text-chalk-soft">(in lowest terms)</span>}
              </p>
            )}
          </div></section>
          {next}
        </>
      )}

      {text && name === 'Conflict' && (
        <>
          <h1 className="text-3xl">Try your rule on this one.</h1>
          <section className="board"><p className="p-6 text-2xl leading-relaxed"><MathText>{text.conflict}</MathText></p></section>
          {library && <Visual bugId={bug.id} kind={library.visual} />}
          <div role="group" aria-labelledby="seem" className="flex flex-wrap items-center gap-3">
            <p id="seem" className="w-full text-lg font-bold sm:w-auto">Does that seem right?</p>
            <button type="button" className="btn btn-quiet" onClick={() => { setSaidYes(true); go(step + 1); }}>Yes</button>
            <button type="button" className="btn btn-quiet" onClick={() => { setSaidYes(false); go(step + 1); }}>No</button>
          </div>
        </>
      )}

      {text === null && name === 'Conflict' && (
        <>
          <h1 className="text-3xl">Your answers beside the right ones</h1>
          <div className="sheet overflow-x-auto">
            <table className="w-full text-left">
              <thead><tr className="border-b-2 border-ink-soft [&>th]:px-3 [&>th]:py-2"><th scope="col">Question</th><th scope="col">You wrote</th><th scope="col">Right answer</th></tr></thead>
              <tbody>
                {own.map((e) => (
                  <tr key={e.item.id} className="border-b border-line last:border-0 [&>td]:px-3 [&>td]:py-2">
                    <td><ItemText item={e.item} /></td>
                    <td className="hand text-xl"><AnswerText pack={session.pack} item={e.item} answer={e.answer} /></td>
                    <td><AnswerText pack={session.pack} item={e.item} answer={e.correct} /> {e.answer === e.correct ? '✓' : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-lg font-bold">Work through one of these with your teacher.</p>
          {next}
        </>
      )}

      {text && name === 'Idea' && (
        <>
          <h1 className="text-3xl">Here is the idea.</h1>
          {saidYes && <p className="border-l-4 border-slate pl-3">It can feel right. Look again: the answer your rule gave does not pass the check.</p>}
          <p className="sheet p-6 text-2xl leading-relaxed"><MathText>{text.idea}</MathText></p>
          {next}
        </>
      )}

      {text !== undefined && name === 'Re-test' && (
        <Retest record={record} session={session} bug={bug} shown={text ? [text.mirror, text.conflict, text.idea, text.teacherMove, text.example?.prompt].join(' ') : ''} />
      )}

      {!student && text && (
        <aside className="sheet space-y-1 p-5">
          <h2 className="text-xl">For the teacher: ten minutes, small group</h2>
          <p><MathText>{text.teacherMove}</MathText></p>
        </aside>
      )}

      {record.demo && <NextDemo current={record.demo} />}
    </div>
  );
}

function NextDemo({ current }: { current: string }) {
  const next = DEMOS[DEMOS.findIndex((d) => d.key === current) + 1];
  return next ? <p><Link className="link inline-flex min-h-11 items-center" href={`/check?demo=${next.key}`}>Watch the next demo: {next.name}</Link></p> : null;
}

function Retest({ record, session, bug, shown }: { record: SessionRecord; session: Session; bug: Bug; shown: string }) {
  const [items] = useState<Item[]>(() => pickRetest(record, bug, shown));
  const [answers, setAnswers] = useState<Answer[]>([]);
  const { pack } = session;

  const done = record.repair;
  if (done) {
    const pool = pack.generate(record.seed, record.poolSize);
    return (
      <section className="board" data-testid="retest-result" data-result={done.result}><div className="space-y-4 p-6">
        <h1 className="text-3xl">{done.result === 'repaired_for_now' ? '✓ ' : ''}{RESULT[done.result]}</h1>
        <ul className="space-y-3">
          {done.retest.map((r) => {
            const item = pool.find((i) => i.id === r.itemId);
            if (!item) return null;
            const ok = r.answer === pack.correct(item);
            return (
              <li key={r.itemId} className="flex flex-wrap items-center gap-x-4 border-t border-slate-line pt-3">
                <ItemText item={item} />
                <span>you wrote <span className="hand text-2xl text-hand"><AnswerText pack={pack} item={item} answer={r.answer} /></span></span>
                <span>{ok ? '✓ right' : <>✕ the answer is <AnswerText pack={pack} item={item} answer={pack.correct(item)} /></>}</span>
              </li>
            );
          })}
        </ul>
        {!record.demo && (
          <p className="flex flex-wrap gap-x-6">
            {record.studentId && <Link href="/class" className="inline-flex min-h-11 items-center underline underline-offset-4">See the class</Link>}
            <Link href={`/check?id=${record.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">Back to the result</Link>
            <Link href="/check" className="inline-flex min-h-11 items-center underline underline-offset-4">Start another check</Link>
          </p>
        )}
      </div></section>
    );
  }

  if (items.length < RETEST_SIZE) return <p className="sheet p-5">There are not enough new questions to re-test this rule. Work through one with your teacher.</p>;

  const item = items[answers.length];
  const answer = (a: Answer) => {
    const all = [...answers, a];
    if (all.length < items.length) return setAnswers(all);
    saveRecord({ ...record, repair: { retest: items.map((i, n) => ({ itemId: i.id, answer: all[n] })), result: judge(pack, bug, items, all) } });
  };
  return (
    <section className="board"><div className="space-y-4 p-5 sm:p-8">
      <h1 className="text-2xl">Three new ones</h1>
      <p role="status">Question {answers.length + 1} of {items.length}. You will see how you did at the end.</p>
      <p data-testid="question" className="flex min-h-24 items-center text-5xl"><span><ItemPrompt item={item} /></span></p>
      <AnswerInput key={item.id} item={item} onAnswer={answer} />
    </div></section>
  );
}
