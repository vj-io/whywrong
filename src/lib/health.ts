'use client';
import { useEffect, useState } from 'react';

/** True on the static copy, which has no API routes. */
export const NO_SERVER = Boolean(process.env.NEXT_PUBLIC_PAGES_CSP);

export type Llm = 'anthropic' | 'gemini' | 'none';

/** Which model provider this deployment has. null while unknown; 'none' if the check fails. */
export function useLlm(): Llm | null {
  const [llm, setLlm] = useState<Llm | null>(NO_SERVER ? 'none' : null);
  useEffect(() => {
    if (NO_SERVER) return;
    let live = true;
    fetch('/api/health').then((r) => r.json()).then((d) => { if (live) setLlm(d.llm === 'anthropic' || d.llm === 'gemini' ? d.llm : 'none'); })
      .catch(() => { if (live) setLlm('none'); });
    return () => { live = false; };
  }, []);
  return llm;
}
