import { ranked } from '@/engine';
import type { NextStep, Requirements, Session } from '@/engine';
import { hypothesisName, isSynth, suspectChecks } from '@/lib/session';

const PURPOSE: Record<NextStep['purpose'], [string, string]> = {
  explore: ['Exploring', 'This question separates the most explanations.'],
  test_prediction: ['Testing a prediction', "If I'm right, the answer will be the one behind the board."],
  control: ['Control', "If I'm right, this one will be answered correctly."],
  coverage: ['Coverage', 'A kind of question not seen yet.'],
  slip_check: ['Slip check', 'Asking this kind of question again. One wrong answer proves nothing.'],
};
export const CHECKS: [keyof Requirements, string][] = [
  ['confident', 'Sure enough'], ['fits', 'Fits the wrong answers'], ['consistent', 'Shows up reliably'],
  ['predictionConfirmed', 'A prediction came true'], ['sensitivity', 'Seen on several kinds of question'], ['specificity', 'Right where it should be right'],
];

/** What the engine is thinking, for the teacher. */
export function Desk({ session, step }: { session: Session; step: NextStep | null }) {
  const top = ranked(session).slice(0, 3);
  const sc = suspectChecks(session);
  return (
    <div className="space-y-5">
      {step && (
        <p><strong className="block">{PURPOSE[step.purpose][0]}</strong><span className="text-ink-soft">{PURPOSE[step.purpose][1]}</span></p>
      )}
      <div>
        <h3 className="mb-2 font-bold">Who is the suspect?</h3>
        <ul className="space-y-3">
          {top.map((r, i) => {
            const pct = Math.round(r.p * 100);
            return (
              <li key={r.id}>
                <div className="flex justify-between gap-3 text-[0.95rem]"><span className={i === 0 ? 'font-bold' : ''}>{hypothesisName(session, r.id)}{isSynth(session, r.id) && <em className="ml-1 text-unsure"> (new, not reviewed)</em>}</span><span className="tabular-nums">{r.p >= 0.995 ? 'over 99' : r.p < 0.005 ? 'under 1' : pct}%</span></div>
                <div className="mt-1 h-2.5 bg-dado" aria-hidden><div className={`belief-bar h-full ${r.kind === 'bug' ? 'bg-suspect-ink' : 'bg-ink-soft'}`} style={{ width: `${Math.max(1, pct)}%` }} /></div>
              </li>
            );
          })}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 font-bold">Before I may name a rule</h3>
        <ul className="grid gap-1.5 text-[0.95rem]">
          {CHECKS.map(([k, label]) => {
            const ok = !!sc?.checks[k];
            return <li key={k} className={`flex gap-2 ${ok ? 'font-bold text-match' : 'text-ink-soft'}`}><span aria-hidden className="w-4">{ok ? '✓' : '○'}</span>{label}<span className="sr-only">{ok ? ': passed' : ': not yet'}</span></li>;
          })}
        </ul>
      </div>
    </div>
  );
}
