import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ScanClient } from './ScanClient';

export const metadata: Metadata = { title: 'Scan worksheets' };
export default function Page() {
  return <Suspense fallback={<p>Loading…</p>}><ScanClient /></Suspense>;
}
