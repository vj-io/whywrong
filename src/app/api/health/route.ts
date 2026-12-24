import { NextResponse } from 'next/server';
import { provider } from '@/server/llm';

export const dynamic = 'force-dynamic';
export const GET = () => NextResponse.json({ llm: provider() }, { headers: { 'Cache-Control': 'no-store' } });
