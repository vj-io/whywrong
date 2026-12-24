'use client';
import { useState } from 'react';
import { fractions } from '@/engine';
import { SealedPanel, Verify } from '../check/SealedPanel';
import { MathText } from '../Maths';
import { SEAL, SEAL_ITEM } from './example';

/** The same sealed board the check uses, with a made-up next question. */
export function SealedExample() {
  const [open, setOpen] = useState(false);
  const opened = { ...SEAL, actual: SEAL.answer, hit: true };
  return (
    <div>
      <div className="board">
        <div className="space-y-4 p-4 sm:p-5">
          <p className="text-2xl">Next question: <MathText>{SEAL_ITEM.prompt}</MathText></p>
          <button type="button" className="btn btn-chalk" onClick={() => setOpen(true)} disabled={open}>{open ? 'The student has answered' : 'Let the student answer'}</button>
        </div>
        <div className="tray p-3">
          <SealedPanel seal={open ? undefined : SEAL} opened={open ? opened : undefined} pack={fractions} item={SEAL_ITEM} />
        </div>
      </div>
      {open && <Verify p={opened} />}
    </div>
  );
}
