import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CheckClient } from '@/components/check/CheckClient';

export const metadata: Metadata = { title: 'Check a student' };
export default function Page() {
  return <Suspense fallback={<p>Getting the board ready…</p>}><CheckClient /></Suspense>;
}
