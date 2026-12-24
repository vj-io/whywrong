'use client';
import Link from 'next/link';

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="max-w-prose space-y-4" role="alert">
      <h1 className="text-3xl">Something went wrong</h1>
      <p>Your saved checks are safe on this device.</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={() => retry()}>Try again</button>
        <Link href="/" className="btn btn-quiet">Go to the start</Link>
      </div>
    </div>
  );
}
