import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="max-w-prose space-y-4">
      <h1 className="text-3xl">There is nothing on this page</h1>
      <p>The address may be mistyped, or the page has moved.</p>
      <Link href="/" className="btn btn-primary">Go to the start</Link>
    </div>
  );
}
