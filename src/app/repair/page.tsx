import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RepairClient } from '@/components/repair/RepairClient';

export const metadata: Metadata = { title: 'Repair' };
export default function Page() {
  return <Suspense fallback={<p>Getting the board ready…</p>}><RepairClient /></Suspense>;
}
