'use client';
import { useEffect, useRef, useState } from 'react';
import { parseAnswer } from '@/engine';
import type { Answer, Item } from '@/engine';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '−', '0', '/', '.', 'space'] as const;
const SAFE = 9_999_999;

/** Reads what a student typed. Null means "ask again"; nothing is recorded. */
export function readAnswer(raw: string): Answer | null {
  if (raw.length > 24) return null;
  const a = parseAnswer(raw);
  if (a === null) return null;
  return a.split('/').every((n) => Math.abs(Number(n)) <= SAFE) ? a : null;
}

/**
 * Number entry in the chalk tray, or big tappable choices for decimals.
 * `typed` puts the field under the control of a simulated student.
 */
export function AnswerInput({ item, disabled, typed, onAnswer }: { item: Item; disabled?: boolean; typed?: string; onAnswer: (a: Answer) => void }) {
  const [raw, setRaw] = useState('');
  const [bad, setBad] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const group = useRef<HTMLDivElement>(null);
  const demo = typed !== undefined;
  const choices = item.packId === 'decimals' ? (item.data.xs as string[]) : null;

  useEffect(() => {
    // Focus for keyboards only: on a phone this would push the question off screen.
    if (!demo && !disabled && window.matchMedia('(pointer: fine)').matches) (ref.current ?? group.current)?.focus({ preventScroll: true });
  }, [demo, disabled]);

  if (choices) {
    return (
      <div ref={group} tabIndex={-1} className="flex flex-wrap gap-3 outline-none" role="group" aria-label="Choose the largest">
        {choices.map((x) => (
          <button key={x} type="button" disabled={disabled || demo} onClick={() => onAnswer(parseAnswer(x)!)}
            className={`min-h-16 min-w-28 flex-1 rounded-md border-2 px-5 text-3xl ${typed === x ? 'border-hand bg-slate-line text-hand' : 'border-chalk-soft text-chalk hover:bg-slate-line'}`}>{x}</button>
        ))}
      </div>
    );
  }

  const submit = () => {
    const a = readAnswer(raw);
    if (a === null) { setBad(true); ref.current?.focus(); return; }
    onAnswer(a);
  };
  const press = (k: string) => { setBad(false); setRaw((r) => (r + (k === 'space' ? ' ' : k)).slice(0, 24)); };

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!disabled && !demo) submit(); }}>
      <div className="flex gap-3">
        <input ref={ref} value={demo ? typed : raw} readOnly={demo} disabled={disabled} onChange={(e) => { setBad(false); setRaw(e.target.value.slice(0, 24)); }}
          inputMode="none" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="next"
          aria-label="Your answer" aria-invalid={bad} aria-describedby="answer-help"
          className="hand h-16 w-full min-w-0 rounded-md border-2 border-dashed border-chalk-soft bg-slate-deep px-4 text-4xl text-hand" />
        <button type="submit" className="btn btn-chalk h-16 px-7 text-lg" disabled={disabled || demo}>Next</button>
      </div>
      <p id="answer-help" role="status" className={`mt-2 min-h-6 text-sm ${bad ? 'font-bold text-hand' : 'text-chalk-soft'}`}>
        {bad ? "I couldn't read that as a number. Try again." : 'Whole numbers, 3/4, 1 1/2 and 0.75 all work.'}
      </p>
      {!demo && (
        <div className="mt-2 grid grid-cols-7 gap-1.5 sm:gap-2" role="group" aria-label="Number keys">
          {KEYS.map((k) => (
            <button key={k} type="button" disabled={disabled} onClick={() => press(k)} aria-label={k === '−' ? 'minus' : k === '/' ? 'fraction bar' : k === '.' ? 'decimal point' : k}
              className="min-h-12 rounded border border-slate-line bg-slate-deep text-xl text-chalk hover:bg-slate-line active:bg-slate-line">{k === 'space' ? <span className="text-xs">space</span> : k}</button>
          ))}
          <button type="button" disabled={disabled} onClick={() => { setBad(false); setRaw((r) => r.slice(0, -1)); }} className="col-span-7 min-h-11 rounded border border-slate-line text-sm text-chalk hover:bg-slate-line">Rub out last</button>
        </div>
      )}
    </form>
  );
}
