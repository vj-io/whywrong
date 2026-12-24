import type { Metadata } from 'next';
import { WorksheetClient } from '@/components/worksheet/WorksheetClient';

export const metadata: Metadata = { title: 'Paper worksheet' };
export default function Page() {
  return <WorksheetClient />;
}
