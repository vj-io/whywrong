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
    <div className="space-y-3">
      <p className="text-2xl">Next question: <MathText>{SEAL_ITEM.prompt}</MathText></p>
      <div className="text-chalk">
        <SealedPanel seal={open ? undefined : SEAL} opened={open ? opened : undefined} pack={fractions} item={SEAL_ITEM} />
      </div>
      <button type="button" className="btn btn-primary" onClick={() => setOpen(true)} disabled={open}>{open ? 'The student has answered' : 'Let the student answer'}</button>
      {open && <Verify p={opened} />}
    </div>
  );
}
