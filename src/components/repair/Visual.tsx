import { Frac, MathText } from '../Maths';
import { orderTrees, VISUALS, type Tok, type Tree, type VisualExample } from './visual-data';

const minus = (s: string | number) => String(s).replace('-', '−');

function Figure({ alt, children }: { alt: string; children: React.ReactNode }) {
  return (
    <figure className="sheet space-y-3 p-4 sm:p-6">
      <div aria-hidden className="space-y-3">{children}</div>
      <figcaption className="text-ink-soft"><MathText>{alt}</MathText></figcaption>
    </figure>
  );
}

function Bar({ label, value, tone }: { label: string; value: string; tone: string }) {
  const [n, d = 1] = value.split('/').map(Number);
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-center gap-3">
      <span className="text-sm leading-tight"><strong className="block">{label}</strong>{d === 1 && n === 1 ? '1 whole' : <Frac n={n} d={d} />}</span>
      <div className="flex h-9 border-2 border-ink">
        {Array.from({ length: d }, (_, i) => <span key={i} className={`flex-1 border-ink ${i ? 'border-l-2' : ''} ${i < n ? tone : ''}`} />)}
      </div>
    </div>
  );
}

function FractionBars({ v }: { v: VisualExample }) {
  const { a, b, c, d } = v.data as Record<string, number>;
  return (
    <Figure alt={`Bars of the same length. ${a}/${b} and ${c}/${d} are put together. The right amount is ${v.right === '1' ? '1 whole' : v.right}. Your rule gives ${v.rule}.`}>
      <Bar label="First" value={`${a}/${b}`} tone="bg-ink-soft" />
      <Bar label="Second" value={`${c}/${d}`} tone="bg-ink-soft" />
      <Bar label="Your rule" value={v.rule} tone="bg-suspect-ink" />
      <Bar label="Right" value={v.right} tone="bg-match" />
    </Figure>
  );
}

function NumberLine({ marks, alt, step }: { marks: [string, number, string][]; alt: string; step: number }) {
  const values = marks.map((m) => m[1]);
  const lo = step < 1 ? 0 : Math.min(0, ...values) - 1;
  const hi = step < 1 ? 1 : Math.max(0, ...values) + 1;
  const at = (x: number) => `${((x - lo) / (hi - lo)) * 100}%`;
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => Math.round((lo + i * step) * 10) / 10);
  return (
    <Figure alt={alt}>
      {marks.map(([label, x, tone]) => (
        <div key={label} className="grid grid-cols-[6.5rem_1fr] items-center gap-4">
          <span className="text-sm leading-tight"><strong className="block">{label}</strong>{minus(x)}</span>
          <div className="relative h-6 border-b border-line">
            <span className={`absolute bottom-0 size-4 -translate-x-1/2 translate-y-1/2 rounded-full ${tone}`} style={{ left: at(x) }} />
          </div>
        </div>
      ))}
      <div className="grid grid-cols-[6.5rem_1fr] gap-4">
        <span />
        <div className="relative h-7 border-t-2 border-ink">
          {ticks.map((t) => (
            <span key={t} className="absolute top-0 -translate-x-1/2 text-center text-xs" style={{ left: at(t) }}>
              <span className="mx-auto block h-2 w-px bg-ink" />
              {/* Only every few labels where they would touch on a phone. */}
              <span className={Math.round(t / step) % Math.ceil(ticks.length / 7) ? 'invisible sm:visible' : ''}>{minus(t)}</span>
            </span>
          ))}
        </div>
      </div>
    </Figure>
  );
}

function PlaceValue({ columns, rows, alt }: { columns: string[]; rows: [string, string[], string][]; alt: string }) {
  return (
    <Figure alt={alt}>
      <table className="w-full table-fixed text-center">
        <thead><tr><th />{columns.map((c) => <th key={c} className="border border-line bg-wall p-0.5 text-[0.7rem] sm:p-1 sm:text-sm">{c}</th>)}</tr></thead>
        <tbody>
          {rows.map(([label, digits, tone]) => (
            <tr key={label}>
              <th className="pr-2 text-left text-sm">{label}</th>
              {digits.map((x, i) => <td key={i} className={`border border-line py-1 text-2xl tabular-nums ${tone}`}>{x}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </Figure>
  );
}

const SYM: Record<string, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };
function Node({ t }: { t: Tree }) {
  if (typeof t === 'number') return <span className="inline-block min-w-8 rounded border border-line px-1.5 text-center">{t}</span>;
  return (
    <span className="inline-flex flex-col items-center">
      <span className="rounded border-2 border-ink px-2 font-bold">{SYM[t.op]} makes {minus(t.value)}</span>
      <span className="h-2 w-px bg-ink" />
      <span className="flex items-start gap-2 border-t border-ink pt-2"><Node t={t.left} /><Node t={t.right} /></span>
    </span>
  );
}
const say = (t: Tree): string => (typeof t === 'number' ? String(t) : `(${say(t.left)} ${SYM[t.op]} ${say(t.right)})`);

function ExpressionTree({ bugId, v }: { bugId: string; v: VisualExample }) {
  const trees = orderTrees(bugId, (v.data as { toks: Tok[] }).toks);
  return (
    <Figure alt={`Your rule works out ${say(trees.rule)} and gets ${v.rule}. The right order is ${say(trees.right)}, which makes ${v.right}.`}>
      <div className="flex flex-wrap justify-around gap-6 text-sm">
        {([['Your rule', trees.rule, 'text-suspect-ink'], ['Right order', trees.right, 'text-match']] as const).map(([label, t, tone]) => (
          <div key={label} className="flex flex-col items-center gap-2"><strong className={tone}>{label}</strong><Node t={t} /></div>
        ))}
      </div>
    </Figure>
  );
}

export function Visual({ bugId, kind }: { bugId: string; kind: string }) {
  const v = VISUALS[bugId];
  if (!v) return null;
  if (kind === 'fraction_bars') return <FractionBars v={v} />;
  if (kind === 'expression_tree') return <ExpressionTree bugId={bugId} v={v} />;
  const d = v.data as { xs: string[]; a: number; b: number; x: number; y: number; op: '+' | '-' };
  if (kind === 'number_line') {
    if (d.xs) {
      return <NumberLine step={0.1} marks={[['Your rule picks', Number(v.rule), 'bg-suspect-ink'], ['Right: bigger', Number(v.right), 'bg-match']]}
        alt={`A number line from 0 to 1. Your rule picks ${v.rule}, but ${v.right} is further along, so it is bigger.`} />;
    }
    return <NumberLine step={1} marks={[['Start', d.x, 'bg-ink-soft'], ['Your rule', Number(v.rule), 'bg-suspect-ink'], ['Right', Number(v.right), 'bg-match']]}
      alt={`A number line. Start at ${minus(d.x)}. Your rule lands on ${minus(v.rule)}. The right answer is ${minus(v.right)}.`} />;
  }
  if (d.xs) {
    const digits = (s: string) => { const [ip, fp = ''] = s.split('.'); return [ip, '.', fp[0] ?? '0', fp[1] ?? '0']; };
    const other = d.xs.find((x) => x !== v.right)!;
    return <PlaceValue columns={['Ones', '.', 'Tenths', 'Hundredths']} rows={[[other, digits(other), ''], [v.right, digits(v.right), 'font-bold']]}
      alt={`Place value chart for ${d.xs.join(' and ')}. Comparing tenths, then hundredths, ${v.right} is bigger.`} />;
  }
  const digits = (n: number | string) => String(n).padStart(3, ' ').split('');
  return <PlaceValue columns={['Hundreds', 'Tens', 'Ones']}
    rows={[['Start', digits(d.a), ''], ['Take away', digits(d.b), ''], ['Your rule', digits(v.rule), 'text-suspect-ink font-bold'], ['Right', digits(v.right), 'text-match font-bold']]}
    alt={`Columns for ${d.a} − ${d.b}. Your rule gives ${v.rule}. The right answer is ${v.right}.`} />;
}
