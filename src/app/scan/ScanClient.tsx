'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { readAnswer } from '@/components/AnswerInput';
import { outcomeText } from '@/components/class/summary';
import { ItemText } from '@/components/Maths';
import type { Item } from '@/engine';
import { useLlm } from '@/lib/health';
import { batchRecord, hypothesisName, loadSession, parseSheetCode, sheetCode, type SessionRecord } from '@/lib/session';
import { saveRecord, studentIdFor } from '@/lib/store';
import { WORKSHEET_SIZE, worksheetItems } from '@/lib/worksheet';
import { answersOf, blocker, cellsFromScan, emptyCells, type Cell } from './grid';

const FAILED = "Couldn't reach the AI service. Your answers are safe. Try again or type the answers.";
const FIELD = 'min-h-12 w-full min-w-0 rounded border-2 border-ink-soft bg-sheet px-3';

/** Downscale to at most 1600px JPEG. Keeps the upload small and drops the photo's metadata. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('no image'))), 'image/jpeg', 0.85));
}

export function ScanClient() {
  const [code, setCode] = useState(useSearchParams().get('code') ?? '');
  const [round, setRound] = useState(0);
  const sheet = parseSheetCode(code);
  const clean = sheet && sheetCode(sheet.pack.id, sheet.seed);

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-4xl">Enter worksheet answers</h1>
        <p>Enter the code printed on the sheet, then add one student at a time.</p>
      </div>
      <div className="board">
        <div className="space-y-2 p-5">
          <label htmlFor="code" className="block font-bold">Sheet code</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value.slice(0, 20))} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="WW-FRAC-1"
            aria-invalid={!!code && !sheet} aria-describedby="code-help"
            className="min-h-14 w-full max-w-xs rounded-md border-2 border-dashed border-chalk-soft bg-slate-deep px-4 font-mono text-2xl uppercase text-chalk placeholder:text-chalk-soft" />
          <p id="code-help" role="status" className={code && !sheet ? 'font-bold text-hand' : 'text-chalk-soft'}>
            {sheet ? `${sheet.pack.name}, version ${sheet.seed}.` : code ? "That code isn't one of ours. It looks like WW-FRAC-1: check the top of the sheet." : 'It is at the top of the printed sheet.'}
          </p>
        </div>
      </div>
      {sheet ? <Entry key={`${clean}:${round}`} packId={sheet.pack.id} seed={sheet.seed} items={worksheetItems(sheet.pack, sheet.seed)} onAgain={() => setRound(round + 1)} />
        : <p><Link className="link" href="/worksheet">No sheets yet? Print a worksheet.</Link></p>}
    </div>
  );
}

function Entry({ packId, seed, items, onAgain }: { packId: string; seed: number; items: Item[]; onAgain: () => void }) {
  const llm = useLlm();
  const [cells, setCells] = useState(() => emptyCells(items.length));
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<SessionRecord | null>(null);
  const [fromPhoto, setFromPhoto] = useState(false);
  const why = blocker(cells, label);
  const change = (i: number, patch: Partial<Cell>) => setCells((all) => all.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const upload = async (file: File) => {
    setError('');
    setBusy(true);
    let image: Blob;
    try { image = await shrink(file); } catch {
      setError("Couldn't open that photo. Try another one, or type the answers.");
      setBusy(false);
      return;
    }
    try {
      const form = new FormData();
      form.set('image', image, 'sheet.jpg');
      form.set('packId', packId);
      form.set('seed', String(seed));
      form.set('k', String(WORKSHEET_SIZE));
      const res = await fetch('/api/scan', { method: 'POST', body: form, signal: AbortSignal.timeout(60_000) });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.answers)) throw new Error('bad response');
      setCells(cellsFromScan(data.answers, items.length));
      setFromPhoto(true);
      if (typeof data.label === 'string') setLabel((l) => l || data.label.slice(0, 40));
    } catch { setError(FAILED); }
    setBusy(false);
  };

  const diagnose = () => {
    if (why) return;
    const record = batchRecord(packId, seed, answersOf(cells), studentIdFor(label));
    saveRecord(record);
    setDone(record);
  };

  if (done) {
    const session = loadSession(done);
    const hit = done.outcome.state === 'diagnosed' ? session.hyps.find((h) => h.id === done.outcome.hypothesisId)?.bug : undefined;
    const kind = hit ? 'wrong_rule' : done.outcome.state === 'mastery' ? 'secure' : 'closer_look';
    return (
      <section className="sheet space-y-4 p-5">
        <p role="status" className="text-lg" data-testid="outcome"><strong>{label.trim()}</strong>: {outcomeText({ kind, rule: hit && { ...hit, name: hypothesisName(session, hit.id) } })}.</p>
        <p><Link className="link inline-block py-2" href={`/check?id=${done.id}`}>See how this was worked out</Link></p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn btn-primary" autoFocus onClick={onAgain}>Add another student</button>
          <Link className="btn btn-quiet" href="/class">See the class</Link>
        </div>
      </section>
    );
  }

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); diagnose(); }}>
      {(llm === 'anthropic' || llm === 'gemini') && (
        <section className="sheet space-y-3 p-5">
          <h2 className="text-xl">Take or upload a photo</h2>
          <p id="privacy">The photo is sent to an AI model to read the handwriting. We do not store it. Use initials, not full names.</p>
          <label className="block font-bold">Photo of one sheet
            <input type="file" accept="image/*" capture="environment" disabled={busy} aria-describedby="privacy"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }}
              className="mt-1 block min-h-12 w-full py-2 font-normal" />
          </label>
          <p role="status">{busy ? 'Reading the sheet…' : fromPhoto ? 'Read. Compare each answer with the paper.' : ''}</p>
        </section>
      )}
      {llm === 'none' && <p className="text-ink-soft">Reading a photo of the sheet needs an AI model, and none is connected here.</p>}
      {error && <p role="alert" className="border-l-4 border-suspect-ink pl-3 font-bold">{error}</p>}

      <section className="sheet p-5">
        <h2 className="mb-2 text-xl">Type the answers</h2>
        <ol className="divide-y divide-line">
          {items.map((item, i) => {
            const c = cells[i];
            const bad = !c.blank && !!c.text && readAnswer(c.text) === null;
            return (
              <li key={item.id} data-testid="row" className={`grid items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_14rem] ${c.check ? 'my-1 rounded border-2 border-unsure bg-unsure-bg px-3' : ''}`}>
                <div>
                  <p className="text-lg"><span className="mr-2 text-ink-soft tabular-nums">{i + 1}.</span><ItemText item={item} /></p>
                  {c.read !== undefined && <p className="text-ink-soft">Read from the photo: {c.read ? <span className="text-ink">{c.read}</span> : 'nothing'}</p>}
                </div>
                <div className="group space-y-1">
                  <input aria-label={`Answer to question ${i + 1}`} value={c.text} disabled={c.blank} autoComplete="off" maxLength={24} aria-invalid={bad}
                    onChange={(e) => change(i, { text: e.target.value, check: false })} className={`${FIELD} disabled:opacity-50`} />
                  {bad && <p className="text-sm font-bold text-unsure group-focus-within:hidden">Not a number I can read.</p>}
                  <label className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" className="size-5" checked={c.blank} onChange={(e) => change(i, { blank: e.target.checked, check: false })} />
                    Left blank
                  </label>
                </div>
                {c.check && (
                  <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
                    <p className="font-bold text-unsure">! Check this one</p>
                    <button type="button" className="btn btn-quiet" disabled={readAnswer(c.text) === null} onClick={() => change(i, { check: false })}
                      aria-label={`Question ${i + 1} is correct as shown`}>It is correct</button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <div className="space-y-2">
        <label htmlFor="student" className="block font-bold">Student</label>
        <p id="student-help" className="text-ink-soft">Initials or a roll number, not a full name. It stays in this browser.</p>
        <input id="student" aria-describedby="student-help" value={label} maxLength={40} autoComplete="off" onChange={(e) => setLabel(e.target.value)} className={`${FIELD} max-w-xs`} />
      </div>
      <div className="space-y-2">
        <button type="submit" className="btn btn-primary" disabled={!!why || busy}>Diagnose</button>
        <p role="status" className="text-ink-soft">{why}</p>
      </div>
    </form>
  );
}
