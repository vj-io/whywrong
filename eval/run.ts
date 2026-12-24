// Reproducible simulation benchmark for the diagnostic engine.
//   node eval/run.ts            -> writes eval/results.json and eval/RESULTS.md
//   N=20 node eval/run.ts       -> quicker, noisier run
//
// What it measures (all on simulated students; RESULTS.md states the caveats):
//   1. Closed world: the student's bug is in the library. Does the engine name it, and in how many questions?
//      Compared against the same engine asking random questions.
//   2. Learning curve: top-1 accuracy after k questions, adaptive vs random.
//   3. Open world: the student's bug is hidden from the library. Does the engine abstain
//      ("I can't explain this") instead of confidently naming the wrong bug?
//   4. Sealed predictions: how often the wrong answer predicted in advance is the one the student gives.
//   5. Strictness trade-off: how the evidence requirements trade questions for caution.
//   7. Two rules at once: the student holds two of the library's rules. The engine names at most one.
//   6. Paper: the same students on a fixed ten-question worksheet, where nothing can be asked again.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PACKS, CORRECT_ID, DEFAULT_CONFIG, createSession, nextItem, submit, status, ranked, simulateAnswer, makeRng } from '../src/engine/index.ts';
import type { Session, SessionConfig, SkillPack } from '../src/engine/index.ts';
import { diagnoseBatch } from '../src/engine/index.ts';
import { WORKSHEET_SIZE, worksheetItems } from '../src/lib/worksheet.ts';

const N = Number(process.env.N ?? 100);
const NOISE = [
  { label: 'none', slip: 0, lucky: 0 },
  { label: 'low', slip: 0.05, lucky: 0.03 },
  { label: 'medium', slip: 0.1, lucky: 0.06 },
  { label: 'high', slip: 0.2, lucky: 0.1 },
];
type Noise = (typeof NOISE)[number];

// One template session per configuration so item pools and outcome models are shared across students.
const templates = new Map<string, Session>();
function fresh(pack: SkillPack, config: Partial<SessionConfig>): Session {
  const key = pack.id + JSON.stringify(config);
  if (!templates.has(key)) templates.set(key, createSession(pack, config));
  return { ...templates.get(key)!, log: [], predictions: [] };
}

function runStudent(pack: SkillPack, truth: string, noise: Noise, config: Partial<SessionConfig>, seed: number, onStep?: (s: Session) => void): Session {
  const s = fresh(pack, config);
  // Each student gets their own random stream for question-type draws (and for the random policy).
  s.config = { ...s.config, seed: seed };
  const rng = makeRng(seed);
  const spec = { bugId: truth === CORRECT_ID ? null : truth, slip: noise.slip, lucky: noise.lucky };
  for (let step = nextItem(s); step; step = nextItem(s)) {
    submit(s, step, simulateAnswer(pack, spec, step.item, rng));
    onStep?.(s);
  }
  return s;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (num: number, den: number) => (den ? r1((100 * num) / den) : 0);

interface Cell { n: number; right: number; wrong: number; abstain: number; items: number[] }
const cell = (): Cell => ({ n: 0, right: 0, wrong: 0, abstain: 0, items: [] });
const summarize = (c: Cell) => ({ sessions: c.n, rightPct: pct(c.right, c.n), wrongPct: pct(c.wrong, c.n), abstainPct: pct(c.abstain, c.n), meanQuestions: r1(mean(c.items)) });

function closedWorld(noise: Noise, config: Partial<SessionConfig>, seedBase: number) {
  const bug = cell(), none = cell();
  const byPack: Record<string, Cell> = {};
  let sealed = 0, hits = 0;
  for (const pack of PACKS) {
    byPack[pack.id] = cell();
    for (const truth of [CORRECT_ID, ...pack.bugs.map((b) => b.id)]) for (let i = 0; i < N; i++) {
      const s = runStudent(pack, truth, noise, config, seedBase + i * 31 + truth.length * 7);
      const st = status(s);
      const c = truth === CORRECT_ID ? none : bug;
      const right = truth === CORRECT_ID ? st.state === 'mastery' : st.state === 'diagnosed' && st.hypothesisId === truth;
      const wrong = !right && (st.state === 'diagnosed' || st.state === 'mastery');
      for (const x of truth === CORRECT_ID ? [c] : [c, byPack[pack.id]]) {
        x.n++; x.items.push(s.log.length);
        if (right) x.right++; else if (wrong) x.wrong++; else x.abstain++;
      }
      sealed += s.predictions.length; hits += s.predictions.filter((p) => p.hit).length;
    }
  }
  return { withBug: summarize(bug), noBug: summarize(none), byPack: Object.fromEntries(Object.entries(byPack).map(([k, v]) => [k, summarize(v)])), sealed, hits };
}

function openWorld(config: Partial<SessionConfig>) {
  const rows = PACKS.map((pack) => {
    const r = { pack: pack.id, sessions: 0, abstained: 0, misdiagnosed: 0, missed: 0 };
    for (const b of pack.bugs) for (let i = 0; i < N; i++) {
      const s = runStudent(pack, b.id, NOISE[1], { ...config, exclude: [b.id] }, 9000 + i * 13 + b.id.length);
      const st = status(s);
      r.sessions++;
      if (st.state === 'diagnosed') r.misdiagnosed++; else if (st.state === 'mastery') r.missed++; else r.abstained++;
    }
    return r;
  });
  const total = rows.reduce((a, r) => ({ sessions: a.sessions + r.sessions, abstained: a.abstained + r.abstained, misdiagnosed: a.misdiagnosed + r.misdiagnosed, missed: a.missed + r.missed }), { sessions: 0, abstained: 0, misdiagnosed: 0, missed: 0 });
  const withPct = (r: any) => ({ ...r, abstainedPct: pct(r.abstained, r.sessions), misdiagnosedPct: pct(r.misdiagnosed, r.sessions), missedPct: pct(r.missed, r.sessions) });
  return { rows: rows.map(withPct), total: withPct(total) };
}

const t0 = Date.now();
const results: any = {
  generatedAt: new Date().toISOString(),
  studentsPerCell: N,
  defaults: { confidence: DEFAULT_CONFIG.confidence, minExplainedShare: DEFAULT_CONFIG.minExplainedShare, minConsistency: DEFAULT_CONFIG.minConsistency, sensitivityTemplates: DEFAULT_CONFIG.sensitivityTemplates, specificityControls: DEFAULT_CONFIG.specificityControls, maxItems: DEFAULT_CONFIG.maxItems, modelParams: DEFAULT_CONFIG.params },
  packs: PACKS.map((p) => ({ id: p.id, name: p.name, bugs: p.bugs.length, questionTypes: new Set(p.generate(1, 80).map((i) => i.template)).size })),
  closedWorld: [], curves: {}, predictions: [],
};

// 1 + 4. Closed world and sealed predictions
for (const noise of NOISE) for (const policy of ['adaptive', 'random'] as const) {
  const r = closedWorld(noise, { policy }, 1000);
  results.closedWorld.push({ noise: noise.label, slip: noise.slip, lucky: noise.lucky, policy, withBug: r.withBug, noBug: r.noBug, byPack: r.byPack });
  if (policy === 'adaptive') results.predictions.push({ noise: noise.label, sealed: r.sealed, hits: r.hits, hitRatePct: pct(r.hits, r.sealed) });
}

// 2. Learning curve at medium noise: top-1 accuracy after k questions, no early stopping
const K = 12;
for (const policy of ['adaptive', 'random'] as const) {
  const hits = new Array(K).fill(0); let total = 0;
  for (const pack of PACKS) for (const truth of [CORRECT_ID, ...pack.bugs.map((b) => b.id)]) for (let i = 0; i < N; i++) {
    total++;
    runStudent(pack, truth, NOISE[2], { policy, confidence: 2, minItems: K, maxItems: K }, 5000 + i * 17 + truth.length * 3, (s) => {
      if (ranked(s)[0].id === truth) hits[s.log.length - 1]++;
    });
  }
  results.curves[policy] = hits.map((h) => pct(h, total));
}

// 3. Open world at low noise
results.openWorld = openWorld({});

// 5. Strictness trade-off: fewer checks = fewer questions but more confident mistakes on unknown bugs
results.strictness = [[2, 1], [3, 2], [4, 3]].map(([sens, spec]) => {
  const cfg = { sensitivityTemplates: sens, specificityControls: spec };
  const cw = closedWorld(NOISE[2], cfg, 1000);
  return { sensitivityTemplates: sens, specificityControls: spec, closedMedium: cw.withBug, openLow: openWorld(cfg).total };
});

// 6. Paper worksheets, ten different sheets per skill
results.paper = NOISE.map((noise) => {
  const bug = cell(), none = cell();
  for (const pack of PACKS) for (const truth of [CORRECT_ID, ...pack.bugs.map((b) => b.id)]) for (let i = 0; i < N; i++) {
    const rng = makeRng(20_000 + i * 31 + truth.length * 7);
    const spec = { bugId: truth === CORRECT_ID ? null : truth, slip: noise.slip, lucky: noise.lucky };
    const st = diagnoseBatch(pack, worksheetItems(pack, 1 + (i % 10)).map((item) => ({ item, answer: simulateAnswer(pack, spec, item, rng) }))).status;
    const c = truth === CORRECT_ID ? none : bug;
    c.n++; c.items.push(WORKSHEET_SIZE);
    if (truth === CORRECT_ID ? st.state === 'mastery' : st.state === 'diagnosed' && st.hypothesisId === truth) c.right++;
    else if (st.state === 'diagnosed' || st.state === 'mastery') c.wrong++; else c.abstain++;
  }
  return { noise: noise.label, slip: noise.slip, withBug: summarize(bug), noBug: summarize(none) };
});

// 7. Two rules at once: the first rule wherever it gives a wrong answer, otherwise the second
results.twoRules = [NOISE[0], NOISE[2]].map((noise) => {
  const r = { noise: noise.label, slip: noise.slip, sessions: 0, oneOfTheTwo: 0, another: 0, abstained: 0, missed: 0 };
  for (const pack of PACKS) for (const a of pack.bugs) for (const b of pack.bugs) if (a !== b) for (let i = 0; i < Math.ceil(N / 10); i++) {
    const both = { ...pack, bugs: [{ ...a, id: 'both', apply: (item: any) => { const x = a.apply(item); return x === null || x === pack.correct(item) ? b.apply(item) : x; } }] };
    const seed = 30_000 + i * 31 + a.id.length * 7 + b.id.length;
    const s = fresh(pack, {});
    s.config = { ...s.config, seed };
    const rng = makeRng(seed);
    for (let step = nextItem(s); step; step = nextItem(s)) submit(s, step, simulateAnswer(both, { bugId: 'both', slip: noise.slip, lucky: noise.lucky }, step.item, rng));
    const st = status(s);
    r.sessions++;
    if (st.state === 'diagnosed') { if (st.hypothesisId === a.id || st.hypothesisId === b.id) r.oneOfTheTwo++; else r.another++; }
    else if (st.state === 'mastery') r.missed++; else r.abstained++;
  }
  return { ...r, oneOfTheTwoPct: pct(r.oneOfTheTwo, r.sessions), anotherPct: pct(r.another, r.sessions), abstainedPct: pct(r.abstained, r.sessions), missedPct: pct(r.missed, r.sessions) };
});
results.runtimeSeconds = r1((Date.now() - t0) / 1000);

// Write outputs ---------------------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(here, 'results.json'), JSON.stringify(results, null, 2));

const cw = (noise: string, policy: string) => results.closedWorld.find((r: any) => r.noise === noise && r.policy === policy);
const totalBugs = PACKS.reduce((a, p) => a + p.bugs.length, 0);
const d = results.defaults;
let md = `# Engine benchmark results

Generated by \`node eval/run.ts\` on ${results.generatedAt.slice(0, 10)}. ${N} simulated students per cell, ${PACKS.length} skill packs, ${totalBugs} library bugs. Runtime ${results.runtimeSeconds}s on 2 CPU cores.

**These are simulated students.** Each one follows a single buggy rule with random noise. The numbers show that the algorithm does what it was designed to do and how it degrades as students get noisier. They say nothing yet about real children, who can hold several misconceptions at once and drift between them. That needs a classroom study.

Noise levels: none (slip 0), low (slip 0.05, lucky 0.03), medium (slip 0.10, lucky 0.06), high (slip 0.20, lucky 0.10). "Slip" is the chance of a random wrong answer on any question. "Lucky" is the chance that a student with a bug answers correctly on a question where the bug applies. The engine's own noise model stays fixed at slip ${d.modelParams.slip}, lucky ${d.modelParams.lucky}, so the low and high rows also show what happens when its assumptions are off.

Engine settings: confidence ${d.confidence}, fit ≥ ${d.minExplainedShare}, consistency ≥ ${d.minConsistency}, error seen on ${d.sensitivityTemplates} question types, controls passed on ${d.specificityControls} question types, at most ${d.maxItems} questions.

## 1. Closed world: the student's misconception is in the library

For students with a misconception: "named correctly" means the engine stopped and named the true bug; "named wrongly" means it named a different bug or declared mastery; "abstained" means it finished without a confident answer. For students with no misconception: "confirmed" means it declared mastery; "false alarm" means it named a bug.

| Student noise | Questions chosen | Named correctly | Named wrongly | Abstained | Mean questions | No-bug students confirmed | False alarm | Mean questions |
|---|---|---|---|---|---|---|---|---|
`;
for (const noise of NOISE) for (const policy of ['adaptive', 'random']) {
  const r = cw(noise.label, policy);
  md += `| ${noise.label} | ${policy === 'adaptive' ? 'by the engine' : 'at random'} | ${r.withBug.rightPct}% | ${r.withBug.wrongPct}% | ${r.withBug.abstainPct}% | ${r.withBug.meanQuestions} | ${r.noBug.rightPct}% | ${r.noBug.wrongPct}% | ${r.noBug.meanQuestions} |\n`;
}
md += `\nPer skill pack, questions chosen by the engine, medium noise, students with a misconception:\n\n| Pack | Bugs | Question types | Named correctly | Named wrongly | Abstained | Mean questions |\n|---|---|---|---|---|---|---|\n`;
for (const p of results.packs) { const r = cw('medium', 'adaptive').byPack[p.id]; md += `| ${p.name} | ${p.bugs} | ${p.questionTypes} | ${r.rightPct}% | ${r.wrongPct}% | ${r.abstainPct}% | ${r.meanQuestions} |\n`; }
md += `\n## 2. Does choosing questions help? Top-1 accuracy after k questions (medium noise, no early stopping)\n\n"Top-1" means the engine's single most likely hypothesis is the true one.\n\n| Questions asked | ${Array.from({ length: K }, (_, i) => i + 1).join(' | ')} |\n|---|${'---|'.repeat(K)}\n`;
md += `| Chosen by the engine | ${results.curves.adaptive.map((x: number) => x + '%').join(' | ')} |\n| Chosen at random | ${results.curves.random.map((x: number) => x + '%').join(' | ')} |\n`;
md += `\n## 3. Open world: the student's misconception is hidden from the library (low noise)\n\nEach bug in turn is removed from the library and a student with that bug is tested. The right behaviour is to abstain; in the app that triggers rule synthesis and a note to the teacher. "Misdiagnosed" means the engine confidently named a different bug. "Missed" means it declared mastery.\n\n| Pack | Abstained | Misdiagnosed | Missed |\n|---|---|---|---|\n`;
for (const r of results.openWorld.rows) md += `| ${r.pack} | ${r.abstainedPct}% | ${r.misdiagnosedPct}% | ${r.missedPct}% |\n`;
const owt = results.openWorld.total;
md += `| **All packs** | **${owt.abstainedPct}%** | **${owt.misdiagnosedPct}%** | **${owt.missedPct}%** |\n`;
md += `\n## 4. Sealed predictions\n\nOnce a bug is suspected, the engine commits to the exact wrong answer it expects before the student answers. Share of those predictions that came true (questions chosen by the engine):\n\n| Student noise | Predictions sealed | Came true |\n|---|---|---|\n`;
for (const p of results.predictions) md += `| ${p.noise} | ${p.sealed} | ${p.hitRatePct}% |\n`;
md += `\nA noise-free student who really has the bug gives the predicted answer every time. Misses come from slips, lucky answers and from predictions sealed while the engine was still following a wrong lead.\n`;
md += `\n## 5. How strict should the evidence checks be?\n\nBefore naming a bug in a live session the engine must see the error on several different question types and see correct answers on several question types where the bug predicts none. Fewer checks mean fewer questions, but more confident mistakes when the real misconception is one the library has never seen.\n\n| Error seen on | Controls passed on | Named correctly (medium noise) | Named wrongly | Mean questions | Unknown bug: abstained | Unknown bug: misdiagnosed |\n|---|---|---|---|---|---|---|\n`;
for (const s of results.strictness) md += `| ${s.sensitivityTemplates} types | ${s.specificityControls} type${s.specificityControls === 1 ? "" : "s"} | ${s.closedMedium.rightPct}% | ${s.closedMedium.wrongPct}% | ${s.closedMedium.meanQuestions} | ${s.openLow.abstainedPct}% | ${s.openLow.misdiagnosedPct}% |\n`;
md += `\nThe default is ${d.sensitivityTemplates} and ${d.specificityControls}.\n`;
md += `\n## 6. Paper worksheets\n\nThe same kinds of students on a fixed ${WORKSHEET_SIZE}-question sheet (ten different sheets per skill). Nothing can be asked again and no prediction can be sealed, so a result from paper is weaker evidence than a live check.\n\n| Student noise | Named correctly | Named wrongly | No answer | No-bug students called secure | False alarm | No answer |\n|---|---|---|---|---|---|---|\n`;
for (const p of results.paper) md += `| ${p.noise} | ${p.withBug.rightPct}% | ${p.withBug.wrongPct}% | ${p.withBug.abstainPct}% | ${p.noBug.rightPct}% | ${p.noBug.wrongPct}% | ${p.noBug.abstainPct}% |\n`;
md += `\n## 7. Two rules at once\n\nThe engine looks for one rule. Here a student holds two rules from the same skill: every ordered pair, the first rule wherever it gives a wrong answer, otherwise the second. Naming one of the two is true but incomplete: the other one goes unreported.\n\n| Student noise | Named one of the two | Named another rule | Abstained | Called secure |\n|---|---|---|---|---|\n`;
for (const p of results.twoRules) md += `| ${p.noise} | ${p.oneOfTheTwoPct}% | ${p.anotherPct}% | ${p.abstainedPct}% | ${p.missedPct}% |\n`;
writeFileSync(join(here, 'RESULTS.md'), md);
console.log(md);
