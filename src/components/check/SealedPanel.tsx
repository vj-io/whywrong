'use client';
import { useState } from 'react';
import type { Item, SkillPack } from '@/engine';
import type { PredictionRecord, Seal } from '@/lib/session';
import { verifyCommitment } from '@/lib/commit';
import { AnswerText } from '../Maths';

export const shortHash = (h: string) => `${h.slice(0, 4)} ${h.slice(4, 8)} ${h.slice(8, 12)} ${h.slice(12, 16)}`;

/** The rear board holds the prediction; the front board covers it until the student has answered. */
export function SealedPanel({ seal, opened, pack, item }: { seal?: Seal; opened?: PredictionRecord; pack: SkillPack; item?: Item }) {
  const p = opened ?? seal;
  if (!p) return null;
  return (
    <div data-testid={opened ? 'prediction-open' : 'prediction-sealed'} className={`relative min-h-32 overflow-hidden rounded border-2 border-wood bg-slate-deep ${opened ? 'slide-open' : ''}`}>
      {/* The hidden answer is only put in the page once the panel opens. */}
      <div className="flex min-h-32 flex-col justify-center px-5 py-4" aria-live="polite">
        {opened && item && (
          <>
            <p className="text-chalk-soft">Written before the answer:</p>
            <p className="flex flex-wrap items-center gap-x-5 text-3xl">
              <span className="font-bold text-suspect"><AnswerText pack={pack} item={item} answer={opened.answer} /></span>
              <span className="text-lg">{opened.hit ? '✓ The student gave exactly this wrong answer.' : <>– The student wrote <span className="hand text-2xl text-hand"><AnswerText pack={pack} item={item} answer={opened.actual} /></span> instead.</>}</span>
            </p>
          </>
        )}
      </div>
      <div className="slide-cover absolute inset-0 flex flex-col justify-center border-b-4 border-wood bg-slate-line px-5 py-4" aria-hidden={!!opened}>
        <p className="text-lg font-bold">The next wrong answer is already written behind this board.</p>
        <p className="mt-1 text-sm">Fingerprint <span className="font-mono text-suspect">{shortHash(p.commitment)}</span></p>
      </div>
    </div>
  );
}

/** Nonce and full hash, with a button that recomputes the fingerprint in this browser. */
export function Verify({ p }: { p: PredictionRecord }) {
  const [state, setState] = useState<'idle' | 'ok' | 'bad'>('idle');
  return (
    <details className="text-sm">
      <summary className="link inline-flex min-h-11 items-center">Check the fingerprint</summary>
      <div className="space-y-1 pb-2 font-mono text-xs break-all">
        <p>text: {p.itemId}|{p.answer}|{p.nonce}</p>
        <p>sha-256: {p.commitment}</p>
      </div>
      <button type="button" className="btn btn-quiet min-h-11 text-sm" onClick={async () => setState((await verifyCommitment(p)) ? 'ok' : 'bad')}>Recompute it here</button>
      <span role="status" className={`ml-3 font-bold ${state === 'bad' ? 'text-suspect-ink' : 'text-match'}`}>{state === 'ok' ? '✓ Same fingerprint. The prediction was not changed.' : state === 'bad' ? '✕ Does not match.' : ''}</span>
    </details>
  );
}
