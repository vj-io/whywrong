import Link from 'next/link';
import { PACKS } from '@/engine';
import { DEMOS } from '@/content/demo-students';
import type { SessionRecord } from '@/lib/session';
import { MathText } from '../Maths';

const EXAMPLE: Record<string, string> = { fractions: '1/2 + 1/3', decimals: '0.45 or 0.6 ?', subtraction: '403 − 216', integers: '3 − (−5)', order: '2 + 3 × 4' };

export function SkillPicker({ unfinished, onResume, onPick }: { unfinished?: SessionRecord; onResume: (r: SessionRecord) => void; onPick: (packId: string) => void }) {
  return (
    <div className="space-y-8">
      <div className="max-w-prose space-y-2">
        <h1 className="text-3xl sm:text-4xl">Pick a skill to check</h1>
        <p>Answer a few questions. You won&apos;t be told right or wrong until the end. The check stops as soon as there is enough evidence, usually after 6 to 9 questions.</p>
      </div>
      {unfinished && (
        <div className="sheet flex flex-wrap items-center justify-between gap-3 p-4">
          <p>You have an unfinished check: <strong>{PACKS.find((p) => p.id === unfinished.packId)!.name}</strong>, {unfinished.log.length} answered.</p>
          <button type="button" className="btn btn-primary" onClick={() => onResume(unfinished)}>Carry on</button>
        </div>
      )}
      <ul className="board grid overflow-hidden sm:grid-cols-2 lg:grid-cols-5">
        {PACKS.map((p) => (
          <li key={p.id} className="border-b border-slate-line last:border-0 sm:border-r">
            <button type="button" onClick={() => onPick(p.id)} className="flex h-full min-h-28 w-full flex-col justify-between gap-5 p-5 text-left hover:bg-slate-line">
              <span className="hand flex min-h-16 items-center text-3xl text-hand"><span><MathText>{EXAMPLE[p.id]}</MathText></span></span>
              <span><span className="block font-bold">{p.name}</span><span className="text-sm text-chalk-soft">{p.gradeBand}</span></span>
            </button>
          </li>
        ))}
      </ul>
      <div>
        <h2 className="mb-3 text-xl">Or watch a simulated student</h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {DEMOS.map((d) => (
            <li key={d.key}><Link href={`/check?demo=${d.key}`} className="sheet block h-full p-4 hover:border-ink-soft"><strong className="block">{d.name}</strong><span className="text-ink-soft">{d.line}</span></Link></li>
          ))}
        </ul>
      </div>
      <p className="max-w-prose text-ink-soft">To try it as a teacher: pick fractions and answer like a student who adds the tops and adds the bottoms. For 1/2 + 1/3, type 2/5.</p>
    </div>
  );
}
