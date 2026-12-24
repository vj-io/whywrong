// Small HTML and SVG charts. Every number is passed in from results.json.

export interface Part { label: string; pct: number; tone: string }

/** One 100% bar with its values written underneath. */
export function Stack({ title, parts }: { title: string; parts: Part[] }) {
  return (
    <div>
      <p className="font-bold">{title}</p>
      <div aria-hidden className="flex h-7 border border-ink">
        {parts.map((p) => <span key={p.label} className={p.tone} style={{ width: `${p.pct}%` }} />)}
      </div>
      <ul className="mt-1 flex flex-wrap gap-x-5 text-sm">
        {parts.map((p) => <li key={p.label} className="flex items-center gap-1.5"><span aria-hidden className={`size-3 border border-ink ${p.tone}`} />{p.label} {p.pct}%</li>)}
      </ul>
    </div>
  );
}

export function Lines({ series }: { series: { label: string; values: number[]; dashed?: boolean }[] }) {
  const n = series[0].values.length;
  const x = (i: number) => (i / (n - 1)) * 100;
  return (
    <div aria-hidden>
      <ul className="mb-2 flex flex-wrap gap-x-5 text-sm">
        {series.map((s) => <li key={s.label} className="flex items-center gap-2"><span className={`w-8 border-t-4 ${s.dashed ? 'border-dashed border-ink-soft' : 'border-ink'}`} />{s.label}: {s.values.at(-1)}% after {n}</li>)}
      </ul>
      <div className="flex gap-2">
        <div className="flex flex-col justify-between text-xs text-ink-soft"><span>100%</span><span>50%</span><span>0%</span></div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-52 min-w-0 flex-1 overflow-visible border-b border-l border-ink">
          <line x1="0" x2="100" y1="50" y2="50" className="stroke-line" vectorEffect="non-scaling-stroke" />
          {series.map((s) => (
            <polyline key={s.label} points={s.values.map((v, i) => `${x(i)},${100 - v}`).join(' ')} fill="none" strokeWidth="3" vectorEffect="non-scaling-stroke"
              strokeDasharray={s.dashed ? '7 5' : undefined} className={s.dashed ? 'stroke-ink-soft' : 'stroke-ink'} />
          ))}
        </svg>
      </div>
      <div className="relative ml-10 mt-1 h-5 text-xs text-ink-soft">
        {series[0].values.map((_, i) => <span key={i} className="absolute -translate-x-1/2" style={{ left: `${x(i)}%` }}>{i + 1}</span>)}
      </div>
      <p className="text-center text-sm text-ink-soft">Questions answered</p>
    </div>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details>
      <summary className="link inline-flex min-h-11 items-center">Show the numbers as a table</summary>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Data table">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b-2 border-ink-soft">{head.map((h) => <th key={h} scope="col" className="px-2 py-2">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-line">{r.map((c, j) => <td key={j} className="px-2 py-2 tabular-nums">{c}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}
