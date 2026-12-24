// Print one diagnostic session as a readable transcript.
//   node eval/demo.ts [packId] [bugId|none] [seed] [slip]
//   node eval/demo.ts fractions frac.add_across 7
import { packById, createSession, nextItem, submit, status, ranked, evidenceFor, requirements, simulateAnswer, makeRng } from '../src/engine/index.ts';

const [packId = 'fractions', bugArg = 'frac.add_across', seedArg = '7', slipArg = '0'] = process.argv.slice(2);
const pack = packById(packId);
const bugId = bugArg === 'none' ? null : bugArg;
const seed = Number(seedArg), slip = Number(slipArg);
const s = createSession(pack, { seed });
const rng = makeRng(seed);
const name = (id: string) => pack.bugs.find((b) => b.id === id)?.name ?? (id === 'CORRECT' ? 'No misconception' : 'Something not in the library');

console.log(`Pack: ${pack.name}\nSimulated student: ${bugId ? name(bugId) : 'no misconception'} (slip ${slip})\n`);
for (let step = nextItem(s), i = 1; step; step = nextItem(s), i++) {
  const answer = simulateAnswer(pack, { bugId, slip, lucky: slip / 2 }, step.item, rng);
  const correct = pack.correct(step.item);
  console.log(`Q${i}  [${step.purpose}]  ${step.item.prompt}`);
  if (step.sealed) console.log(`      sealed prediction: student will answer ${pack.display(step.item, step.sealed.answer)}  (suspect: ${name(step.sealed.hypothesisId)}, ${(step.sealed.confidence * 100).toFixed(0)}%)`);
  console.log(`      student: ${pack.display(step.item, answer)}   correct: ${pack.display(step.item, correct)}   ${answer === correct ? 'right' : 'WRONG'}${step.sealed ? (answer === step.sealed.answer ? '   -> prediction came true' : '   -> prediction missed') : ''}`);
  submit(s, step, answer);
  console.log(`      belief: ${ranked(s).slice(0, 3).map((r) => `${name(r.id)} ${(r.p * 100).toFixed(0)}%`).join(' | ')}\n`);
}
const st = status(s);
console.log(`Result after ${s.log.length} questions: ${st.state.toUpperCase()}`);
if (st.state === 'diagnosed') {
  const top = ranked(s)[0];
  console.log(`  ${name(st.hypothesisId)} (${(st.confidence * 100).toFixed(1)}%)`);
  console.log(`  In the student's words: "${top.hypothesis.bug!.studentVoice}"`);
  console.log(`  Checks passed: ${Object.entries(requirements(s, top)).filter(([, v]) => v).map(([k]) => k).join(', ')}`);
  const ev = evidenceFor(s, top.hypothesis);
  console.log(`  Evidence: ${ev.filter((e) => e.verdict === 'explained').length} wrong answers reproduced exactly, ${ev.filter((e) => e.verdict === 'unexplained').length} not explained, ${ev.filter((e) => e.verdict === 'control_passed').length} controls passed, ${s.predictions.filter((p) => p.hit).length}/${s.predictions.length} sealed predictions came true`);
}
