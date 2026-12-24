import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import { DataTable, Lines, Stack } from '@/components/evidence/Charts';
import results from '@/content/results.json';
import { PACKS } from '@/engine';

export const metadata: Metadata = { title: 'Evidence and limits' };

interface Synthesis { recovered: number; total: number; model: string; via: string; date: string; notes: string; slips: { recovered: number; total: number; slipPct: number; noProposal: number; allRejected: number; example: { name: string; reproduced: number; wrongTotal: number } } }
/** Null until a real run has been recorded. */
function synthesis(): Synthesis | null {
  try {
    const d = JSON.parse(readFileSync(join(process.cwd(), 'src/content/synthesis-summary.json'), 'utf8'));
    return d && typeof d.total === 'number' ? d : null;
  } catch { return null; }
}

const rules = PACKS.reduce((n, p) => n + p.bugs.length, 0);
const adaptive = results.closedWorld.filter((c) => c.policy === 'adaptive');
const noisy = adaptive.at(-1)!;
const medium = adaptive.find((c) => c.noise === 'medium')!;
const paper = results.paper.find((p) => p.noise === 'medium')!;
const unknown = results.openWorld.total;
const two = results.twoRules.find((t) => t.noise === 'none')!;
const packName = (id: string) => results.packs.find((p) => p.id === id)?.name ?? id;
const noiseName = (c: { noise: string; slip: number }) => `${c.noise === 'none' ? 'No' : c.noise[0].toUpperCase() + c.noise.slice(1)} noise (${Math.round(c.slip * 100)}% slips)`;
const noiseOf = (label: string) => noiseName(adaptive.find((c) => c.noise === label)!);
const last = <T,>(xs: T[]) => xs[xs.length - 1];

const LIMITS = [
  ['Not tested with real students.', 'All accuracy figures are from simulation.'],
  ['One misconception at a time.', `It names at most one rule. When a simulated student held two rules from the same skill, it named one of them ${two.oneOfTheTwoPct}% of the time and did not mention the other. In ${two.abstainedPct}% it named no rule.`],
  [`${PACKS.length} skills, ${rules} rules.`, `Real children make errors outside this library. The engine is built to say so, and it does in most simulated cases, but ${unknown.misdiagnosedPct}% of simulated students with an unknown misconception were confidently mislabelled as having a known one.`],
  ['Noisy answering weakens it.', `At ${Math.round(noisy.slip * 100)}% random slips, ${noisy.withBug.abstainPct}% of simulated students with a misconception ended without a diagnosis.`],
  ['Final answers only.', 'It does not read working-out, so two rules that always give the same final answers cannot be told apart.'],
  ['Synthesised rules are unreviewed.', 'A rule that reproduces a child’s answers is a good description of the pattern, not proof of what the child is thinking.'],
  ['Handwriting can be misread.', 'The teacher must confirm every answer the reader was unsure of, and can correct any other.'],
  ['Interventions are short texts, not a curriculum,', 'and were written for this project; a teacher should review them before classroom use.'],
  ['English only', 'in this version.'],
  ['Arithmetic conventions vary.', 'Decimal commas, different long-subtraction layouts and local mnemonics (BODMAS, PEMDAS) are not all covered.'],
  ['Paper is weaker evidence than a live check.', `A sheet cannot ask again or seal a prediction. At ${Math.round(paper.slip * 100)}% random slips it named the right rule for ${paper.withBug.rightPct}% of simulated students, against ${medium.withBug.rightPct}% live.`],
  ['The daily limit on AI calls is approximate.', 'Each copy of the server counts for itself.'],
];

const HOW = [
  ['Ask.', 'The student answers one question at a time. Code picks the question that best separates the rules still in play. Right or wrong is not shown.'],
  ['Weigh.', `Every answer is compared with what each of the ${rules} written rules would give, with room for slips and lucky guesses. (In technical terms: Bayesian updating, with the next question chosen by expected information gain.)`],
  ['Predict.', 'When one rule leads, its next answer is written down and fingerprinted (SHA-256) before the student replies.'],
  ['Decide.', 'In a live check a rule is named only if it fits the wrong answers, shows up reliably, has had a prediction come true, and the student is right where the rule says they should be. Otherwise the result is “no misconception”, “no rule I know” or “not sure yet”.'],
  ['Repair.', 'The student sees their rule, a case where it fails and the idea behind it, then tries three new questions.'],
];

function Block({ title, summary, children }: { title: string; summary: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="sheet space-y-3 p-4 sm:p-6">
      <h2 className="text-2xl">{title}</h2>
      <p className="max-w-prose">{summary}</p>
      {children}
    </section>
  );
}

export default function Page() {
  const found = synthesis();
  const { adaptive: chosen, random } = results.curves;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl sm:text-5xl">Tested on simulated students, not yet on real ones.</h1>
        <p className="text-lg">A program plays a student who follows one rule, sometimes slipping or guessing right, and we count what the engine says. Each cell uses {results.studentsPerCell} simulated students for every rule.</p>
      </div>

      <Block title="What it says, by how noisy the answers are"
        summary={<>When 1 answer in 10 was a random slip, the right rule was named for {medium.withBug.rightPct}% of simulated students who had one, no answer was given for {medium.withBug.abstainPct}%, and a wrong one was named for {medium.withBug.wrongPct}%, after {medium.withBug.meanQuestions} questions on average.</>}>
        {adaptive.map((c) => (
          <Stack key={c.noise} title={noiseName(c)} parts={[
            { label: 'Named correctly', pct: c.withBug.rightPct, tone: 'bg-match' },
            { label: 'No answer given', pct: c.withBug.abstainPct, tone: 'bg-dado' },
            { label: 'Named wrongly', pct: c.withBug.wrongPct, tone: 'bg-ink' },
          ]} />
        ))}
        <DataTable head={['Noise', 'With a rule: right', 'no answer', 'wrong', 'Questions', 'No rule: right', 'no answer', 'wrong']}
          rows={adaptive.map((c) => [noiseName(c), `${c.withBug.rightPct}%`, `${c.withBug.abstainPct}%`, `${c.withBug.wrongPct}%`, c.withBug.meanQuestions, `${c.noBug.rightPct}%`, `${c.noBug.abstainPct}%`, `${c.noBug.wrongPct}%`])} />
      </Block>

      <Block title="Choosing questions beats asking at random"
        summary={<>With 1 answer in 10 a random slip, the leading explanation was the true one for {chosen[3]}% of simulated students after 4 questions when the engine chose them, against {random[3]}% when they were random. After {chosen.length} it was {last(chosen)}% against {last(random)}%.</>}>
        <Lines series={[{ label: 'Engine chooses', values: chosen }, { label: 'At random', values: random, dashed: true }]} />
        <DataTable head={['Questions', 'Engine chooses', 'At random']} rows={chosen.map((v, i) => [i + 1, `${v}%`, `${random[i]}%`])} />
      </Block>

      <Block title="Rules it has never seen"
        summary={<>We hid one rule from the engine and gave a simulated student that rule ({unknown.sessions} sessions, low noise). It said it did not know {unknown.abstainedPct}% of the time, named the wrong rule {unknown.misdiagnosedPct}% and saw no problem {unknown.missedPct}%.</>}>
        <Stack title="All skills" parts={[
          { label: 'Said it did not know', pct: unknown.abstainedPct, tone: 'bg-match' },
          { label: 'Named a wrong rule', pct: unknown.misdiagnosedPct, tone: 'bg-ink' },
          { label: 'Saw no problem', pct: unknown.missedPct, tone: 'bg-unsure' },
        ]} />
        <DataTable head={['Skill', 'Sessions', 'Did not know', 'Wrong rule', 'Saw no problem']}
          rows={results.openWorld.rows.map((r) => [packName(r.pack), r.sessions, `${r.abstainedPct}%`, `${r.misdiagnosedPct}%`, `${r.missedPct}%`])} />
      </Block>

      <Block title="Sealed predictions that came true"
        summary={<>A sealed prediction is written before the simulated student answers. With 1 answer in 10 a random slip, {results.predictions.find((p) => p.noise === 'medium')!.hitRatePct}% came true.</>}>
        {results.predictions.map((p) => (
          <div key={p.noise} className="grid grid-cols-[1fr_auto] items-center gap-x-3">
            <p className="col-span-2 text-sm font-bold">{noiseOf(p.noise)}</p>
            <div aria-hidden className="h-6 border border-ink"><div className="h-full bg-ink-soft" style={{ width: `${p.hitRatePct}%` }} /></div>
            <span className="tabular-nums">{p.hitRatePct}%</span>
          </div>
        ))}
        <DataTable head={['Noise', 'Sealed', 'Came true', 'Rate']} rows={results.predictions.map((p) => [noiseOf(p.noise), p.sealed, p.hits, `${p.hitRatePct}%`])} />
      </Block>

      <Block title="On paper it is less certain"
        summary={<>The same simulated students on a ten-question worksheet. With 1 answer in 10 a random slip, the right rule was named for {paper.withBug.rightPct}%, a wrong one for {paper.withBug.wrongPct}%, and {paper.withBug.abstainPct}% were marked “needs a closer look”.</>}>
        {results.paper.map((c) => (
          <Stack key={c.noise} title={noiseOf(c.noise)} parts={[
            { label: 'Named correctly', pct: c.withBug.rightPct, tone: 'bg-match' },
            { label: 'Needs a closer look', pct: c.withBug.abstainPct, tone: 'bg-dado' },
            { label: 'Named wrongly', pct: c.withBug.wrongPct, tone: 'bg-ink' },
          ]} />
        ))}
        <DataTable head={['Noise', 'With a rule: right', 'closer look', 'wrong', 'No rule: secure', 'closer look', 'wrong']}
          rows={results.paper.map((c) => [noiseOf(c.noise), `${c.withBug.rightPct}%`, `${c.withBug.abstainPct}%`, `${c.withBug.wrongPct}%`, `${c.noBug.rightPct}%`, `${c.noBug.abstainPct}%`, `${c.noBug.wrongPct}%`])} />
      </Block>

      <section id="how" className="scroll-mt-4 space-y-4">
        <h2 className="text-2xl">How it works</h2>
        <ol className="max-w-prose list-decimal space-y-2 pl-6">
          {HOW.map(([head, body]) => <li key={head}><strong>{head}</strong> {body}</li>)}
        </ol>
        <p className="max-w-prose border-l-4 border-slate pl-4"><strong>The model proposes, code decides.</strong> A language model may suggest a new rule, read a photo or word an explanation. Plain code runs the rule against the real answers, makes it predict new ones and decides whether to name it. The teacher confirms every photographed answer the reader was unsure of, and can correct any other.</p>
      </section>

      <section id="limits" className="scroll-mt-4 space-y-4">
        <h2 className="text-2xl">What it can&apos;t do</h2>
        <ol className="max-w-prose list-decimal space-y-2 pl-6">
          {LIMITS.map(([head, body]) => <li key={head}><strong>{head}</strong> {body}</li>)}
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="text-2xl">Where the rules come from</h2>
        {PACKS.map((p) => (
          <details key={p.id} className="sheet px-4">
            <summary className="flex min-h-12 items-center justify-between gap-3 font-bold"><span>{p.name}</span><span className="link text-sm font-normal">{p.bugs.length} rules</span></summary>
            <dl className="space-y-3 pb-4">
              {p.bugs.map((b) => <div key={b.id}><dt className="font-bold">{b.name}</dt><dd className="text-ink-soft">{b.source}</dd></div>)}
            </dl>
          </details>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="text-2xl">AI-written rules</h2>
        {found
          ? <><p className="max-w-prose">A language model recovered {found.recovered} of {found.total} hidden rules from a simulated student&apos;s answers. Model: {found.model}, via {found.via}, {found.date}. {found.notes}</p>
            <p className="max-w-prose"><strong>With careless slips it does much worse.</strong> When {found.slips.slipPct}% of answers were random slips, it recovered {found.slips.recovered} of {found.slips.total}, also in one run. In {found.slips.noProposal} sessions the model proposed nothing, and in {found.slips.allRejected} the code rejected every proposal. In the remaining {found.slips.total - found.slips.recovered - found.slips.noProposal - found.slips.allRejected}, the accepted rule did not match the hidden one.</p>
            <p className="max-w-prose border-l-4 border-slate pl-4"><strong>✕ {found.slips.example.name}: rejected.</strong> It gave {found.slips.example.reproduced} of {found.slips.example.wrongTotal} wrong answers. It was the right rule, but one answer was a slip, and a new rule must explain every wrong answer.</p></>
          : <p>Not run yet.</p>}
      </section>

      <section className="space-y-2">
        <h2 className="text-2xl">How to reproduce</h2>
        <p>In the source code, run:</p>
        <pre className="sheet overflow-x-auto p-4 font-mono">npm run eval</pre>
        <p className="text-ink-soft">The figures on this page were generated on {results.generatedAt.slice(0, 10)}.</p>
      </section>
    </div>
  );
}
