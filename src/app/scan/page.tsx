import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ScanClient } from './ScanClient';

export const metadata: Metadata = { title: 'Enter worksheet answers' };
export default function Page() {
  return <Suspense fallback={<p>Loading…</p>}><ScanClient /></Suspense>;
}
