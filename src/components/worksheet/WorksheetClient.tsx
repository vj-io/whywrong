'use client';
import Link from 'next/link';
import { useState } from 'react';
import { PACKS, packById } from '@/engine';
import { sheetCode } from '@/lib/session';
import { worksheetItems } from '@/lib/worksheet';
import { MathText } from '../Maths';

// One A4 page: no site padding, no forced full height (either one spills onto a second page).
const PRINT_CSS = '@media print { @page { size: A4; margin: 12mm; } body { min-height: 0 !important; } main { padding: 0 !important; max-width: none !important; } }';
const VERSIONS = [1, 2, 3, 4, 5, 6, 7, 8];
const FIELD = 'min-h-12 rounded border-2 border-chalk-soft bg-slate-deep px-3 text-chalk';

export function WorksheetClient() {
  const [packId, setPackId] = useState(PACKS[0].id);
  const [version, setVersion] = useState(1);
  const pack = packById(packId);
  const items = worksheetItems(pack, version);
  const code = sheetCode(packId, version);
  const decimals = packId === 'decimals';

  return (
    <div className="space-y-8">
      <style>{PRINT_CSS}</style>
      <div className="no-print space-y-6">
        <div className="max-w-prose space-y-2">
          <h1 className="text-3xl sm:text-4xl">Paper worksheet</h1>
          <p>Ten questions, chosen so that every misconception in the library gives a different set of answers. Print one for each student.</p>
        </div>
        <section className="board max-w-3xl" aria-label="Choose the sheet">
          <div className="flex flex-wrap items-end gap-4 p-5">
            <label className="flex min-w-0 flex-col gap-1 font-bold">Skill
              <select className={`${FIELD} max-w-full font-normal`} value={packId} onChange={(e) => setPackId(e.target.value)}>
                {PACKS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 font-bold">Sheet version
              <select className={`${FIELD} font-normal`} value={version} onChange={(e) => setVersion(Number(e.target.value))}>
                {VERSIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
            <button type="button" className="btn btn-chalk" onClick={() => window.print()}>Print</button>
            <Link className="btn btn-chalk-quiet" href={`/scan?code=${code}`}>I have completed sheets</Link>
          </div>
        </section>
      </div>

      <article data-testid="sheet" className="sheet mx-auto max-w-3xl p-5 sm:p-8 print:max-w-none print:border-0 print:p-0 print:text-black">
        <header className="space-y-3 border-b-2 border-ink pb-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 className="text-2xl">{pack.name}</h2>
            <p className="font-mono">Sheet code: <strong>{code}</strong></p>
          </div>
          <p className="flex items-end gap-3 pt-2">Initials or roll number:<span className="min-w-24 flex-1 border-b-2 border-ink" /></p>
          <p>{decimals ? 'In each question, write the largest number in the box.' : 'Work out each one. Write your answer in the box.'}</p>
        </header>
        <ol className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 print:grid-cols-2">
          {items.map((item, i) => (
            <li key={item.id} className="flex break-inside-avoid flex-col gap-2 print:h-[43mm]">
              <p className="flex min-h-12 items-center gap-3 text-xl">
                <span className="font-bold tabular-nums">{i + 1}.</span>
                <span>{decimals ? (item.data.xs as string[]).map((x) => <span key={x} className="mr-5 inline-block">{x}</span>) : <MathText>{item.prompt}</MathText>}</span>
              </p>
              <div role="img" aria-label={`Answer box for question ${i + 1}`} className="h-24 rounded border-2 border-ink print:h-[26mm]" />
            </li>
          ))}
        </ol>
      </article>
    </div>
  );
}
