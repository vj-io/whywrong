'use client';
import { useState } from 'react';
import recordedJson from '@/content/demo-zoya-synthesis.json';
import { useLlm } from '@/lib/health';
import { addRule, type SessionRecord } from '@/lib/session';
import { saveRecord } from '@/lib/store';
import type { Candidate, RecordedSynth, SynthResponse } from '@/lib/synth';

const recorded = recordedJson as unknown as RecordedSynth | null;
type State = { at: 'idle' } | { at: 'asking' | 'error' } | { at: 'done'; res: SynthResponse };

/** Ask for candidate rules, show how each one did against the real answers, and let the best one go on trial. */
export function NewRule({ record }: { record: SessionRecord }) {
  const llm = useLlm();
  const [state, setState] = useState<State>({ at: 'idle' });
  const replay = record.demo === 'zoya' ? recorded : null;
  const tried = record.synthesized.length > 0;

  if (tried) return <p className="max-w-prose">A new rule was tried and did not hold up on fresh questions. Flag this one for the teacher.</p>;
  if (record.mode === 'batch') return <p className="max-w-prose">Flag this for the teacher, or run a live check with the student to look closer.</p>;
  if (!replay && llm === null) return null;
  if (!replay && llm === 'none') return <p className="max-w-prose border-l-4 border-suspect pl-3"><strong>Flag for the teacher.</strong> On a deployment with an AI model connected, WhyWrong can also look for a new rule here.</p>;

  const look = async () => {
    if (replay) { setState({ at: 'done', res: replay }); return; }
    setState({ at: 'asking' });
    try {
      const res = await fetch('/api/synthesize', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packId: record.packId, seed: record.seed, poolSize: record.poolSize, log: record.log, language: 'en' }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setState({ at: 'done', res: await res.json() });
    } catch { setState({ at: 'error' }); }
  };

  if (state.at === 'idle' || state.at === 'error') {
    return (
      <div className="space-y-3">
        {state.at === 'error' && <p role="alert" className="font-bold text-hand">Couldn&apos;t reach the AI service. Your answers are safe. Try again in a minute.</p>}
        <button type="button" className="btn btn-chalk text-lg" onClick={look}>Look for a new rule</button>
        <p className="max-w-prose text-sm text-chalk-soft">An AI model suggests rules as small programs. Each one is run against these answers. Only question numbers and answers are sent.</p>
      </div>
    );
  }
  if (state.at !== 'done') return <p role="status" className="text-lg">Asking for candidate explanations…</p>;

  const { candidates } = state.res;
  const best = candidates.find((c) => c.fit.accepted && c.table);
  const accept = (c: Candidate) => saveRecord(addRule(record, { id: c.id, name: c.name, description: c.description, studentVoice: c.studentVoice, table: c.table!, code: c.code, sig: c.sig }));
  return (
    <div className="space-y-4" data-testid="candidates">
      {replay && <p className="text-sm text-chalk-soft">Recorded from a real run on {replay.recordedOn} ({replay.model}, {replay.via}).</p>}
      <h2 className="text-2xl" role="status">Tested {candidates.length} {candidates.length === 1 ? 'explanation' : 'explanations'} against this student&apos;s answers</h2>
      <ul className="divide-y divide-slate-line border-y border-slate-line">
        {candidates.map((c) => (
          <li key={c.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
            <span className="max-w-prose"><strong className={c.fit.accepted ? 'text-suspect' : 'text-chalk-soft'}>{c.name}</strong><span className={`block ${c.fit.accepted ? '' : 'text-chalk-soft'}`}>{c.description}</span></span>
            <span className={c.fit.accepted ? 'font-bold text-match-chalk' : 'text-chalk-soft'}>
              {c.fit.accepted ? '✓ ' : '✕ '}{c.rejected ? 'Refused: not a safe rule' : `Gives ${c.fit.reproduced} of ${c.fit.wrongTotal} wrong answers${c.fit.contradicted ? `, and gets ${c.fit.contradicted} right answer${c.fit.contradicted > 1 ? 's' : ''} wrong` : ''}`}{!c.fit.accepted && !c.rejected && ', rejected'}
            </span>
          </li>
        ))}
      </ul>
      {best ? (
        <>
          <p className="max-w-prose text-lg">A rule fits. It still has to predict answers it hasn&apos;t seen.</p>
          <button type="button" className="btn btn-chalk text-lg" onClick={() => accept(best)}>Continue the check</button>
        </>
      ) : <p className="max-w-prose text-lg">None of these explains the answers. They may be careless slips, or a pattern I can&apos;t describe yet. Flag this for the teacher.</p>}
    </div>
  );
}
