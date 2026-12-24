import type { Answer, Item, SkillPack } from '@/engine';

/** A stacked fraction. Screen readers hear "2 over 5". */
export function Frac({ n, d }: { n: string | number; d: string | number }) {
  return (
    <span role="img" aria-label={`${String(n).replace('−', 'minus ')} over ${d}`} className="mx-[.12em] inline-flex flex-col items-center align-middle leading-[1.05]">
      <span aria-hidden className="px-[.18em]">{n}</span>
      <span aria-hidden className="h-[.07em] min-h-[1.5px] w-full rounded-full bg-current" />
      <span aria-hidden className="px-[.18em]">{d}</span>
    </span>
  );
}

/** Any text with n/d drawn as stacked fractions: "1/2 + 1/3 = ?" */
export function MathText({ children }: { children: string }) {
  const parts = children.split(/(−?\d+\/\d+)/g);
  return <>{parts.map((p, i) => { const m = p.match(/^(−?\d+)\/(\d+)$/); return m ? <Frac key={i} n={m[1]} d={m[2]} /> : <span key={i}>{p}</span>; })}</>;
}

/** The question on the board. `answer` replaces the question mark once the student has written one. */
export function ItemPrompt({ item, answer }: { item: Item; answer?: React.ReactNode }) {
  const hand = answer !== undefined && <span className="hand ml-[.2em] text-hand">{answer}</span>;
  if (item.packId === 'decimals') return <>{answer === undefined ? 'Which is the largest?' : <>Largest of {(item.data.xs as string[]).join(', ')}:{hand}</>}</>;
  return answer === undefined ? <MathText>{item.prompt}</MathText> : <><MathText>{item.prompt.replace('?', '').trimEnd()}</MathText>{hand}</>;
}
/** One-line version for tables, where decimals need their options. */
export function ItemText({ item }: { item: Item }) {
  if (item.packId === 'decimals') return <>Largest of {(item.data.xs as string[]).join(', ')}</>;
  return <MathText>{item.prompt.replace(' = ?', '')}</MathText>;
}

export function AnswerText({ pack, item, answer }: { pack: SkillPack; item: Item; answer: Answer }) {
  return <MathText>{pack.display(item, answer).replace(/^-/, '−')}</MathText>;
}
