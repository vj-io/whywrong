import type { Metadata } from 'next';
import { ClassClient } from '@/components/class/ClassClient';

export const metadata: Metadata = { title: 'Class' };
export default function Page() {
  return <ClassClient />;
}
