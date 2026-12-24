'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BRAND } from '@/content/brand';
import { useLlm } from '@/lib/health';

const NAV = [['/check', 'Check'], ['/worksheet', 'Worksheet'], ['/class', 'Class'], ['/evidence', 'Evidence']] as const;

export function Header() {
  const path = usePathname();
  return (
    <header className="no-print border-b border-line bg-sheet">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 py-2 sm:px-6">
        <Link href="/" className="flex min-h-11 items-center text-xl font-bold">Why<span className="text-suspect-ink">Wrong</span></Link>
        <nav aria-label="Main" className="-mx-2 flex flex-wrap text-[0.95rem]">
          {NAV.map(([href, label]) => {
            const on = path === href;
            return (
              <Link key={href} href={href} aria-current={on ? 'page' : undefined}
                className={`flex min-h-11 items-center px-2 sm:px-3 ${on ? 'font-bold underline decoration-suspect-ink decoration-2 underline-offset-8' : 'hover:underline'}`}>{label}</Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  const llm = useLlm();
  return (
    <footer className="no-print border-t border-line bg-dado text-sm text-ink">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-4 sm:px-6">
        <Link className="link py-2" href="/evidence">Evidence and limits</Link>
        <Link className="link py-2" href="/evidence#how">How it works</Link>
        <a className="link py-2" href={BRAND.repo}>Source code</a>
        <span className="py-2">Built for SLAY HACKS 2026</span>
        {llm === 'none' && <span className="py-2">Live AI calls are off here. <Link className="link" href="/check?demo=zoya">See a recorded AI run</Link></span>}
      </div>
    </footer>
  );
}
