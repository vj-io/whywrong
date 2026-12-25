// Can a language model find a rule that is missing from the library?
//   node eval/synthesis.ts                        -> writes eval/synthesis-results.json and eval/SYNTHESIS.md
//   node eval/synthesis.ts --via-claude-cli       -> uses the locally logged-in `claude` instead of an API key
//   node eval/synthesis.ts --replies <dir> --via <label> --model <id>
//                                                 -> uses replies saved as <key>.reply.txt; writes <key>.prompt.txt where one is missing
//   node eval/synthesis.ts --limit 1 --out <dir>  -> the first rule only, written somewhere else
//   node eval/synthesis.ts --slip 0.1 --out <dir> -> the same with careless slips in one answer out of ten
//   node eval/synthesis.ts --seed 11              -> other simulated students (default 7)
//   node eval/synthesis.ts --record-zoya          -> saves one real reply for the Zoya demo instead
//
// For each of the 25 library rules: hide it, let a noise-free simulated student follow it until the engine
// stops, and if the engine says "unmodeled" call the same function /api/synthesize calls. The first accepted
// candidate, which is the one the app would use, counts as a recovery when it gives the same answer as the
// hidden rule on at least 90% of the pool questions the student has not seen.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DEMOS } from '../src/content/demo-students.ts';
import { PACKS, createSession, makeRng, nextItem, packById, simulateAnswer, status, submit } from '../src/engine/index.ts';
import type { Session, SkillPack } from '../src/engine/index.ts';
import type { RecordedSynth } from '../src/lib/synth.ts';
import { EFFORT, modelFor, provider } from '../src/server/llm.ts';
import type { ModelFn } from '../src/server/llm.ts';
import { synthesizeRules } from '../src/server/synthesize.ts';

const SEED = 7;
const NEEDED = 0.9;
const CONCURRENCY = 4;
const CLI = 'Claude Code CLI';
const CLI_TIMEOUT_MS = 180_000;

/** One reply from `claude -p`: no tools, no settings, no project files, from an empty folder. */
export const claudeCli: ModelFn = ({ tier, system, user }) => new Promise((resolve, reject) => {
  const cwd = mkdtempSync(join(tmpdir(), 'whywrong-eval-'));
  const model = modelFor(tier);
  // Without the key the CLI uses its own login, which is what this option is for.
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.CLAUDECODE;
  const child = spawn('claude', [
    '-p', '--model', model, '--effort', EFFORT, '--output-format', 'json', '--system-prompt', system,
    '--tools', '', '--safe-mode', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
  ], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'], timeout: CLI_TIMEOUT_MS });
  let out = '';
  child.stdout.setEncoding('utf8').on('data', (d: string) => { out += d; });
  const done = (settle: () => void) => { rmSync(cwd, { recursive: true, force: true }); settle(); };
  child.on('error', () => done(() => reject(new Error('could not start claude'))));
  child.on('close', (code) => done(() => {
    try {
      const reply = JSON.parse(out) as { is_error?: boolean; result?: unknown; modelUsage?: Record<string, unknown> };
      if (code !== 0 || reply.is_error || typeof reply.result !== 'string') throw new Error();
      const used = Object.keys(reply.modelUsage ?? {});
      const actual = used.find((m) => m.startsWith(model));
      // A different model answering would make the result claim something false.
      if (!actual) { reject(new Error(`claude used ${used.join(', ') || 'an unnamed model'}, not ${model}`)); return; }
      resolve({ text: reply.result, model: actual });
    } catch { reject(new Error(`claude gave no result (exit ${code})`)); }
  }));
  child.stdin.on('error', () => {});
  child.stdin.end(user);
});

/** Replies collected outside this script, one file per prompt. The key is a hash of the prompt, so a reply can only answer the prompt it was given. */
export const savedReplies = (dir: string, model: string): ModelFn => async ({ system, user }) => {
  const prompt = `${system}\n\n${user}`;
  const file = join(dir, createHash('sha256').update(prompt).digest('hex').slice(0, 12));
  if (existsSync(`${file}.reply.txt`)) return { text: readFileSync(`${file}.reply.txt`, 'utf8'), model };
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.prompt.txt`, prompt);
  throw new Error('no saved reply yet');
};

export interface Row {
  packId: string;
  bugId: string;
  /** What the engine said with the rule hidden. The model is only asked when this is "unmodeled". */
  state: string;
  questions: number;
  wrong: number;
  error?: string;
  model?: string;
  ms?: number;
  candidates?: { name: string; accepted: boolean; reproduced: number; contradicted: number; rejected?: string }[];
  chosen?: {
    name: string; code: string; unseen: number;
    /** Unseen questions on which the chosen rule and the hidden rule give the same answer. */
    agree: number;
    /** The same, only on questions where the hidden rule gives a wrong answer. */
    unseenWrong: number; agreeWrong: number;
  };
  recovered: boolean;
}

function simulate(pack: SkillPack, bugId: string, seed: number, slip = 0): Session {
  const rng = makeRng(seed);
  const s = createSession(pack, { seed, exclude: [bugId] });
  for (let step = nextItem(s); step; step = nextItem(s)) submit(s, step, simulateAnswer(pack, { bugId, slip, lucky: 0 }, step.item, rng));
  return s;
}

async function evaluate(pack: SkillPack, bugId: string, slip: number, seed: number, ask?: ModelFn): Promise<Row> {
  const s = simulate(pack, bugId, seed, slip);
  const row: Row = {
    packId: pack.id, bugId, state: status(s).state, questions: s.log.length,
    wrong: s.log.filter((r) => r.answer !== pack.correct(r.item)).length, recovered: false,
  };
  if (row.state !== 'unmodeled') return row;
  try {
    const { candidates, model, ms } = await synthesizeRules({ pack, pool: s.pool, log: s.log, hide: bugId, ask });
    Object.assign(row, { model, ms, candidates: candidates.map((c) => ({ name: c.name, ...c.fit, wrongTotal: undefined, rejected: c.rejected })) });
    const first = candidates.find((c) => c.fit.accepted && c.table);
    if (!first) return row;
    const hidden = pack.bugs.find((b) => b.id === bugId)!;
    const seen = new Set(s.log.map((r) => r.item.id));
    const unseen = s.pool.filter((i) => !seen.has(i.id)).map((i) => {
      const correct = pack.correct(i), truth = hidden.apply(i) ?? correct;
      return { wrong: truth !== correct, agree: (first.table![i.id] ?? correct) === truth };
    });
    const agree = unseen.filter((u) => u.agree).length;
    row.chosen = {
      name: first.name, code: first.code, unseen: unseen.length, agree,
      unseenWrong: unseen.filter((u) => u.wrong).length, agreeWrong: unseen.filter((u) => u.wrong && u.agree).length,
    };
    row.recovered = agree / unseen.length >= NEEDED;
  } catch (e) { row.error = e instanceof Error ? e.message : 'unknown error'; }
  return row;
}

function report(rows: Row[], via: string, date: string, slip: number, seed: number): { json: object; md: string } {
  // callModel sends no effort level to a model chosen in the environment.
  const effort = via === CLI || (via.endsWith(' API') && !process.env.LLM_MODEL_SMART) ? EFFORT : 'not set';
  const asked = rows.filter((r) => r.state === 'unmodeled');
  const failed = asked.filter((r) => r.error);
  const other = rows.filter((r) => r.state !== 'unmodeled');
  const summary = {
    rules: rows.length, unmodeled: asked.length, otherOutcome: other.length, callFailed: failed.length,
    accepted: asked.filter((r) => r.chosen).length, recovered: rows.filter((r) => r.recovered).length,
  };
  const models = [...new Set(rows.flatMap((r) => r.model ?? []))];
  const name = (r: Row) => packById(r.packId).bugs.find((b) => b.id === r.bugId)!.name;
  const cell = (s: string) => s.replace(/\s*[|\r\n]+\s*/g, ' ');
  const md = `# Finding a rule that is missing from the library

Simulated students, not real children. Run on ${date} with ${models.join(', ') || 'no model reply'} via ${via}, effort "${effort}", seed ${seed}. One run, not repeated.

**${summary.recovered} of ${summary.unmodeled} hidden rules recovered**${other.length ? `, from the ${summary.unmodeled} sessions (of ${summary.rules}) that ended with the engine saying it could not explain the errors` : ''}.

For each library rule, the rule is hidden and a simulated student follows it ${slip ? `with a random wrong answer on ${slip * 100}% of questions` : 'without any slips'} until the engine stops. When the engine says "unmodeled", the language model proposes up to five rules and each is run against the answers. "Recovered" means that the first accepted rule, which is the one the app uses, gives the same answer as the hidden rule on at least ${NEEDED * 100}% of the pool questions the student had not seen.

| Outcome | Rules |
|---|---|
| Engine said "unmodeled", so the model was asked | ${summary.unmodeled} |
| A rule was accepted on the answers seen | ${summary.accepted} |
| The accepted rule matched the hidden one on unseen questions | ${summary.recovered} |
| The model call failed (counted as not recovered) | ${summary.callFailed} |
| Session ended another way, so the model was not asked | ${summary.otherOutcome} |

| Skill | Hidden rule | Session ended | Questions | Tested | First accepted rule | Same answer, unseen questions | Same answer, where the hidden rule errs | Recovered |
|---|---|---|---|---|---|---|---|---|
${rows.map((r) => `| ${r.packId} | ${name(r)} | ${r.state} | ${r.questions} | ${r.candidates?.length ?? ''} | ${r.error ? `call failed: ${cell(r.error)}` : r.chosen ? cell(r.chosen.name) : r.state === 'unmodeled' ? 'none' : ''} | ${r.chosen ? `${r.chosen.agree}/${r.chosen.unseen}` : ''} | ${r.chosen ? `${r.chosen.agreeWrong}/${r.chosen.unseenWrong}` : ''} | ${r.state === 'unmodeled' ? (r.recovered ? 'yes' : 'no') : 'not asked'} |`).join('\n')}

What this does not show: most of these 25 rules are published error patterns that a language model has probably read about${slip ? '' : ', and the students make no slips'}. Real students are messier, and a truly new pattern may be harder to find.
`;
  return { json: { date, via, models, effort, seed, slip, needed: NEEDED, summary, rows }, md };
}

export interface Options { via: string; ask?: ModelFn; limit?: number; out?: string; slip?: number; seed?: number }

export async function runEval({ via, ask, limit, out, slip = 0, seed = SEED }: Options): Promise<Row[]> {
  const jobs = PACKS.flatMap((pack) => pack.bugs.map((b) => ({ pack, bugId: b.id }))).slice(0, limit);
  const rows: Row[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < jobs.length) {
      const i = next++;
      rows[i] = await evaluate(jobs[i].pack, jobs[i].bugId, slip, seed, ask);
      console.log(`${rows[i].bugId}: ${rows[i].state}${rows[i].state === 'unmodeled' ? `, ${rows[i].error ?? (rows[i].recovered ? 'recovered' : 'not recovered')}` : ''}`);
    }
  }));
  const dir = out ?? dirname(fileURLToPath(import.meta.url));
  mkdirSync(dir, { recursive: true });
  const { json, md } = report(rows, via, new Date().toISOString().slice(0, 10), slip, seed);
  writeFileSync(join(dir, 'synthesis-results.json'), `${JSON.stringify(json, null, 2)}\n`);
  writeFileSync(join(dir, 'SYNTHESIS.md'), md);
  return rows;
}

/** Save one real reply, unedited, for the demo student whose rule is missing from the library. */
export async function recordZoya({ via, ask, out }: Options): Promise<RecordedSynth> {
  const zoya = DEMOS.find((d) => d.key === 'zoya')!;
  const pack = packById(zoya.packId);
  const s = simulate(pack, zoya.bugId, zoya.seed);
  if (status(s).state !== 'unmodeled') throw new Error(`Zoya's session ended as ${status(s).state}`);
  const res = await synthesizeRules({ pack, pool: s.pool, log: s.log, hide: zoya.bugId, ask });
  const recorded = { ...res, recordedOn: new Date().toISOString().slice(0, 10), via };
  const dir = out ?? join(dirname(fileURLToPath(import.meta.url)), '../src/content');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'demo-zoya-synthesis.json'), `${JSON.stringify(recorded, null, 2)}\n`);
  if (!res.candidates.some((c) => c.fit.accepted)) console.warn('No candidate was accepted, so the demo will end without a new rule.');
  return recorded;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { 'via-claude-cli': { type: 'boolean' }, 'record-zoya': { type: 'boolean' }, replies: { type: 'string' }, via: { type: 'string' }, model: { type: 'string' }, limit: { type: 'string' }, slip: { type: 'string' }, seed: { type: 'string' }, out: { type: 'string' } } });
  const cli = values['via-claude-cli'], { replies, via, model } = values;
  if (replies && !(via && model)) throw new Error('--replies needs --via and --model.');
  if (!cli && !replies && provider() === 'none') throw new Error('Set ANTHROPIC_API_KEY or GEMINI_API_KEY, or pass --via-claude-cli.');
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) throw new Error('--limit must be a whole number above 0.');
  const opts: Options = { via: replies ? via! : cli ? CLI : `${provider()} API`, ask: replies ? savedReplies(replies, model!) : cli ? claudeCli : undefined, limit, out: values.out, slip: Number(values.slip ?? 0), seed: Number(values.seed ?? SEED) };
  if (values['record-zoya']) console.log(`Saved ${(await recordZoya(opts)).candidates.length} candidates.`);
  else {
    const rows = await runEval(opts);
    console.log(`${rows.filter((r) => r.recovered).length} recovered of ${rows.filter((r) => r.state === 'unmodeled').length} unmodeled (${rows.length} rules).`);
  }
}
