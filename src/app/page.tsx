import Link from 'next/link';
import { SUMS } from '@/components/landing/example';
import { SealedExample } from '@/components/landing/SealedExample';
import { MathText } from '@/components/Maths';
import { PACKS } from '@/engine';
import { WORKSHEET_SIZE } from '@/lib/worksheet';

export default function Home() {
  return (
    <div className="space-y-16">
      <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-10">
        <figure className="board lg:order-2">
          <ul aria-label="Four answers by one student" className="hand grid grid-cols-2 gap-x-3 gap-y-2 p-3 text-xl text-hand sm:gap-y-6 sm:p-8 sm:text-3xl">
            {SUMS.map(([x, y, wrote]) => <li key={x + y} className="whitespace-nowrap"><MathText>{`${x} + ${y} = ${wrote}`}</MathText></li>)}
          </ul>
          <figcaption className="tray px-3 py-2 text-center text-sm font-bold text-chalk sm:text-base">Same student. One rule. Can you see it?</figcaption>
        </figure>
        <div className="space-y-4 sm:space-y-6">
          <h1 className="text-[1.75rem] sm:text-5xl">Every wrong answer is the right answer to a different question.</h1>
          <p className="max-w-prose sm:text-xl">WhyWrong finds the rule a student is really following, proves it by predicting their next wrong answer, and helps repair it.</p>
          <div className="space-y-2">
            <Link href="/check?demo=asha" className="btn btn-primary w-full text-lg sm:w-auto" data-testid="primary">Watch it diagnose a demo student</Link>
            <p className="flex flex-wrap gap-x-6">
              <Link className="link inline-flex min-h-11 items-center" href="/check">Try it yourself</Link>
              <Link className="link inline-flex min-h-11 items-center" href="/worksheet">Diagnose a class on paper</Link>
            </p>
          </div>
        </div>
      </div>

      <section className="grid items-start gap-6 md:grid-cols-2 md:gap-10">
        <div className="max-w-prose space-y-3">
          <h2 className="text-3xl">It predicts before it names</h2>
          <p>A guess that only explains old answers proves little. So before the next question, WhyWrong writes down the wrong answer it expects and shows a fingerprint of it.</p>
          <p>Only after the student answers is the board moved. If the fingerprint still matches, the prediction was not changed. Try it: the rule here is the one behind the four sums above.</p>
        </div>
        <SealedExample />
      </section>

      <section className="sheet grid gap-4 p-6 sm:p-8 md:grid-cols-[1fr_1.3fr] md:items-center md:gap-10">
        <p className="text-2xl font-bold">&ldquo;These errors follow a pattern I don&rsquo;t recognise.&rdquo;</p>
        <div className="max-w-prose space-y-2">
          <h2 className="text-2xl">It says when it does not know</h2>
          <p>If none of its rules gives the student&rsquo;s answers, it does not pick the closest one. It tells the teacher, and shows the answers.</p>
        </div>
      </section>

      <section className="grid gap-10 md:grid-cols-2">
        <div className="max-w-prose space-y-3">
          <h2 className="text-2xl">Why the rule matters</h2>
          <p>In rural India, only 33.7% of children in Standard III can do a two-digit subtraction. A red cross tells the other two in three that they are wrong. It does not tell anyone why.</p>
          <p>A teacher can find the reason alone with a child. A full class leaves no time for that.</p>
          <p className="text-sm text-ink-soft">Source: <a className="link" href="https://asercentre.org/aser-2024/">ASER 2024</a>, national findings.</p>
        </div>
        <div className="max-w-prose space-y-3">
          <h2 className="text-2xl">It works on paper</h2>
          <p>Print {WORKSHEET_SIZE} questions and hand them out. Then type in the answers, or photograph the sheets where an AI model is connected. You get a list of who is using which rule, and one ten-minute activity for each group.</p>
          <p className="flex flex-wrap gap-x-6">
            <Link className="link inline-flex min-h-11 items-center" href="/worksheet">Print a worksheet</Link>
            <Link className="link inline-flex min-h-11 items-center" href="/class?sample">See a sample class</Link>
          </p>
        </div>
      </section>

      <p className="max-w-prose">What it can&rsquo;t do yet: it has only been tested on simulated students, it knows {PACKS.length} skills, and it reads final answers, not working. <Link className="link" href="/evidence#limits">See every limit</Link>.</p>
    </div>
  );
}
