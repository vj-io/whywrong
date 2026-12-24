'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeRng, nextItem, packById, simulateAnswer } from '@/engine';
import type { Answer, NextStep, Session } from '@/engine';
import { DEMOS, type DemoStudent } from '@/content/demo-students';
import { commitment, makeNonce } from '@/lib/commit';
import { answerRecord, loadSession, newRecord, type PredictionRecord, type SessionRecord } from '@/lib/session';
import { saveRecord, useHydrated, useStore } from '@/lib/store';
import { AnswerInput } from '../AnswerInput';
import { AnswerText, ItemPrompt } from '../Maths';
import { Desk } from './Desk';
import { Result } from './Result';
import { SealedPanel } from './SealedPanel';
import { SkillPicker } from './SkillPicker';

async function sealFor(record: SessionRecord, step: NextStep): Promise<SessionRecord> {
  if (!step.sealed || record.pending?.itemId === step.item.id) return record;
  const nonce = makeNonce();
  return { ...record, pending: { ...step.sealed, nonce, commitment: await commitment(step.sealed.itemId, step.sealed.answer, nonce) } };
}

const demoAnswer = (demo: DemoStudent, step: NextStep): Answer =>
  simulateAnswer(packById(demo.packId), { bugId: demo.bugId, slip: 0, lucky: 0 }, step.item, makeRng(demo.seed));

export function CheckClient() {
  const params = useSearchParams();
  const router = useRouter();
  const hydrated = useHydrated();
  const store = useStore();
  const demo = DEMOS.find((d) => d.key === params.get('demo'));
  const id = params.get('id');
  const student = params.get('view') === 'student';
  const record = id ? store.records.find((r) => r.id === id) : undefined;

  const open = useCallback((r: SessionRecord, replace = false) => {
    saveRecord(r);
    const q = new URLSearchParams({ id: r.id, ...(r.demo ? { demo: r.demo } : {}), ...(student ? { view: 'student' } : {}) });
    router[replace ? 'replace' : 'push'](`/check?${q}`);
  }, [router, student]);

  // ?demo=asha with no session yet: start a fresh one.
  const started = useRef<string | null>(null);
  useEffect(() => {
    if (!hydrated || !demo || id || started.current === demo.key) return;
    started.current = demo.key;
    open(newRecord({ packId: demo.packId, seed: demo.seed, exclude: demo.exclude, demo: demo.key }), true);
  }, [hydrated, demo, id, open]);
  useEffect(() => { if (id) started.current = null; }, [id]);

  if (!hydrated || (demo && !id)) return <p role="status">Getting the board ready…</p>;
  if (id && !record) {
    return (
      <div className="max-w-prose space-y-4">
        <h1 className="text-3xl">That check isn&apos;t on this device</h1>
        <p>Checks are kept only in the browser they were done in, and this one was not found here. It may have been cleared.</p>
        <button type="button" className="btn btn-primary" onClick={() => router.push('/check')}>Start a new check</button>
      </div>
    );
  }
  if (!record) {
    const unfinished = store.records.findLast((r) => r.mode === 'live' && !r.demo && r.outcome.state === 'probing' && r.log.length > 0);
    return <SkillPicker unfinished={unfinished} onResume={(r) => open(r)} onPick={(packId) => open(newRecord({ packId, seed: 1 + Math.floor(Math.random() * 99_999) }))} />;
  }
  return <Run key={record.id} record={record} demo={record.demo ? DEMOS.find((d) => d.key === record.demo) : undefined} student={student} />;
}

function Run({ record, demo, student }: { record: SessionRecord; demo?: DemoStudent; student: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const session: Session = useMemo(() => loadSession(record), [record]);
  const step = useMemo(() => (record.mode === 'live' && record.outcome.state === 'probing' ? nextItem(session) : null), [session, record]);
  const [reveal, setReveal] = useState<PredictionRecord | null>(null);
  const sealed = !step?.sealed || record.pending?.itemId === step.item.id;

  // Seal the prediction before the question can be answered.
  useEffect(() => {
    if (!step || sealed) return;
    let live = true;
    sealFor(record, step).then((r) => { if (live) saveRecord(r); });
    return () => { live = false; };
  }, [step, sealed, record]);

  const answer = useCallback((a: Answer) => {
    if (!step || !sealed) return;
    const next = answerRecord(record, step, a);
    saveRecord(next);
    if (!student && next.predictions.length > record.predictions.length) setReveal(next.predictions.at(-1)!);
  }, [record, step, sealed, student]);

  const skip = async () => {
    let r = record;
    for (let s = nextItem(loadSession(r)); s && demo; s = nextItem(loadSession(r))) r = answerRecord(await sealFor(r, s), s, demoAnswer(demo, s));
    setReveal(null);
    saveRecord(r);
  };

  if (!step && !reveal) return <Result record={record} session={session} student={student} />;

  const shownItem = reveal ? session.pool.find((i) => i.id === reveal.itemId)! : step!.item;
  const number = reveal ? record.log.length : record.log.length + 1;
  const last = record.predictions.at(-1);
  const toggleView = () => {
    const q = new URLSearchParams(params);
    if (student) q.delete('view'); else q.set('view', 'student');
    setReveal(null);
    router.replace(`/check?${q}`);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl">{session.pack.name}</h1>
          <p className="text-ink-soft" data-testid="progress">Question {number}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {demo && <button type="button" className="btn btn-quiet" onClick={skip}>Skip to result</button>}
          {!demo && <button type="button" className="btn btn-quiet" onClick={toggleView}>{student ? 'Show the engine' : 'Student view'}</button>}
        </div>
      </div>
      {demo && <p className="mb-4 border-l-4 border-suspect-ink pl-3"><strong>{demo.name} is a simulated student.</strong> The answers are typed by a program that follows one wrong rule.</p>}

      <div className={student ? 'mx-auto max-w-2xl' : 'grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]'}>
        <section aria-label="Question" className="board self-start">
          <div className="p-5 sm:p-8">
            <p data-testid="question" className="flex min-h-28 items-center text-5xl sm:min-h-36 sm:text-6xl"><span><ItemPrompt item={shownItem} answer={reveal ? <AnswerText pack={session.pack} item={shownItem} answer={reveal.actual} /> : undefined} /></span></p>
            {!student && (reveal || record.pending) && (
              <div className="tray -mx-5 my-5 p-2.5 sm:-mx-8">
                <SealedPanel key={(reveal ?? record.pending)!.itemId} seal={reveal ? undefined : record.pending} opened={reveal ?? undefined} pack={session.pack} item={shownItem} />
              </div>
            )}
            {reveal ? (
              <Reveal key={reveal.itemId} auto={!!demo} onNext={() => setReveal(null)} finished={!step} />
            ) : demo ? (
              <DemoTyping key={step!.item.id} step={step!} demo={demo} ready={sealed} onAnswer={answer} />
            ) : (
              <AnswerInput key={step!.item.id} item={step!.item} disabled={!sealed} onAnswer={answer} />
            )}
          </div>
        </section>

        {!student && (
          <section aria-label="What the engine is thinking" className="sheet self-start p-5">
            <details open className="group">
              <summary className="mb-4 flex min-h-11 items-center justify-between text-lg font-bold lg:pointer-events-none">Teacher&apos;s desk <span className="link text-sm font-normal lg:hidden">show or hide</span></summary>
              <Desk session={session} step={reveal ? null : step} />
              {last && <p className="mt-5 border-t border-line pt-4 text-[0.95rem]">Predictions that came true so far: <strong>{record.predictions.filter((p) => p.hit).length} of {record.predictions.length}</strong></p>}
            </details>
          </section>
        )}
      </div>
    </div>
  );
}

function Reveal({ auto, finished, onNext }: { auto: boolean; finished: boolean; onNext: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const cb = useRef(onNext);
  useEffect(() => { cb.current = onNext; });
  useEffect(() => {
    if (!auto) { ref.current?.focus({ preventScroll: true }); return; }
    const t = setTimeout(() => cb.current(), 3200);
    return () => clearTimeout(t);
  }, [auto]);
  return <button ref={ref} type="button" className="btn btn-chalk text-lg" onClick={onNext}>{finished ? 'See the result' : 'Next question'}</button>;
}

/** Types a simulated student's answer at a readable speed. */
function DemoTyping({ step, demo, ready, onAnswer }: { step: NextStep; demo: DemoStudent; ready: boolean; onAnswer: (a: Answer) => void }) {
  const text = packById(demo.packId).display(step.item, demoAnswer(demo, step));
  const [n, setN] = useState(0);
  const cb = useRef(onAnswer);
  useEffect(() => { cb.current = onAnswer; });
  useEffect(() => {
    if (!ready) return;
    const t = n < text.length
      ? setTimeout(() => setN(n + 1), n === 0 ? (step.sealed ? 2600 : 1500) : 220)
      : setTimeout(() => cb.current(demoAnswer(demo, step)), 800);
    return () => clearTimeout(t);
  }, [n, text, ready, step, demo]);
  return <AnswerInput item={step.item} typed={text.slice(0, n)} onAnswer={() => {}} />;
}
