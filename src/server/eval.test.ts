// The synthesis evaluation, with a canned model. No result here is ever written to eval/.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PACKS } from '@/engine';
import { recordZoya, runEval } from '../../eval/synthesis';
import type { ModelFn } from './llm';
import { PACK_BRIEFS } from './packs';

let out: string;
beforeEach(() => { out = mkdtempSync(join(tmpdir(), 'whywrong-test-')); vi.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { rmSync(out, { recursive: true, force: true }); vi.restoreAllMocks(); });

const across = PACK_BRIEFS.fractions.examples[0].code;
const reply = (code: string) => JSON.stringify({ candidates: [{ name: 'Found | it', description: 'd', studentVoice: 'v', code }] });
const results = () => JSON.parse(readFileSync(join(out, 'synthesis-results.json'), 'utf8'));

it('counts a rule as recovered only when it matches the hidden one on unseen questions', async () => {
  const ask = vi.fn<ModelFn>(async () => ({ text: reply(across), model: 'canned' }));
  const [row] = await runEval({ via: 'test', ask, limit: 1, out });
  expect(row).toMatchObject({ bugId: 'frac.add_across', state: 'unmodeled', recovered: true, model: 'canned' });
  expect(row.chosen).toMatchObject({ unseen: 80 - row.questions, agree: 80 - row.questions });
  expect(row.chosen!.agreeWrong).toBe(row.chosen!.unseenWrong);
  // The hidden rule must not be handed to the model as an example.
  expect(ask.mock.calls[0][0].user).not.toContain('Adds tops and adds bottoms');
  expect(ask.mock.calls[0][0].user).toContain('Adds tops, keeps the bigger bottom');
  const md = readFileSync(join(out, 'SYNTHESIS.md'), 'utf8');
  expect(md).toContain('**1 of 1 hidden rules recovered**');
  expect(md).toContain('| Found it |');
});

it('does not count a rule that only fits the answers seen', async () => {
  let seen = '';
  const ask: ModelFn = async ({ user }) => {
    // A look-up table of the answers in the prompt: a perfect fit that knows nothing.
    seen = [...user.matchAll(/data: (\{.*?\}) {3}student: (\S+) .*WRONG/g)].map(([, d, s]) => {
      const x = JSON.parse(d), [n, m = 1] = s.split('/');
      return `if (a === ${x.a} && b === ${x.b} && c === ${x.c} && d === ${x.d} && op === '${x.op}') return h.frac(${n}, ${m});`;
    }).join(' ');
    return { text: reply(`const { a, b, c, d, op } = item.data; ${seen} return null;`), model: 'canned' };
  };
  const [row] = await runEval({ via: 'test', ask, limit: 1, out });
  expect(seen).toContain('h.frac');
  expect(row.candidates![0].accepted).toBe(true);
  expect(row.recovered).toBe(false);
});

it('keeps every rule in the report, whatever happened to it', async () => {
  const ask: ModelFn = async () => { throw new Error('offline'); };
  await runEval({ via: 'test', ask, out });
  const { summary, rows } = results();
  expect(rows.map((r: { bugId: string }) => r.bugId)).toEqual(PACKS.flatMap((p) => p.bugs.map((b) => b.id)));
  expect(summary.rules).toBe(25);
  expect(summary.unmodeled + summary.otherOutcome).toBe(25);
  expect(summary.callFailed).toBe(summary.unmodeled);
  expect(summary).toMatchObject({ accepted: 0, recovered: 0 });
});

it('records one reply for the Zoya demo', async () => {
  const ask: ModelFn = async () => ({ text: reply("const { a, b, c, d, op } = item.data; return op === '+' ? h.frac(a * c, b * d) : null;"), model: 'canned' });
  await recordZoya({ via: 'test', ask, out });
  const saved = JSON.parse(readFileSync(join(out, 'demo-zoya-synthesis.json'), 'utf8'));
  expect(saved).toMatchObject({ via: 'test', model: 'canned', tried: 1, recordedOn: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
  expect(saved.candidates[0].fit.accepted).toBe(true);
  expect(Object.keys(saved.candidates[0].table)).toHaveLength(80);
});

it('runs under plain node through a stand-in for the claude command', () => {
  // Reports what it was given, so the arguments and stdin are checked too.
  const seenFile = join(out, 'seen.json');
  writeFileSync(join(out, 'claude'), `#!${process.execPath}
const fs = require('node:fs');
const user = fs.readFileSync(0, 'utf8');
fs.writeFileSync(${JSON.stringify(seenFile)}, JSON.stringify({ args: process.argv.slice(2), user, files: fs.readdirSync('.'), key: process.env.ANTHROPIC_API_KEY ?? null }));
const model = process.argv[process.argv.indexOf('--model') + 1];
console.log(JSON.stringify({ type: 'result', is_error: false, result: ${JSON.stringify(reply(across))}, modelUsage: { [model]: {} } }));
`);
  chmodSync(join(out, 'claude'), 0o755);
  const run = (...args: string[]) => execFileSync(process.execPath, ['eval/synthesis.ts', '--via-claude-cli', '--limit', '1', '--out', out, ...args], {
    encoding: 'utf8', env: { ...process.env, PATH: `${out}:${process.env.PATH}`, ANTHROPIC_API_KEY: 'k', LLM_MODEL_SMART: '' },
  });
  expect(run()).toContain('1 recovered of 1 unmodeled (1 rules).');
  expect(results()).toMatchObject({ via: 'Claude Code CLI', models: ['claude-sonnet-5-6'], summary: { recovered: 1 } });
  const seen = JSON.parse(readFileSync(seenFile, 'utf8'));
  expect(seen.user).toContain('<answers>');
  expect(seen.args[seen.args.indexOf('--tools') + 1]).toBe('');
  expect(seen.args[seen.args.indexOf('--system-prompt') + 1]).toContain('You are helping a maths teacher');
  expect(seen).toMatchObject({ files: [], key: null });
  run('--record-zoya');
  expect(existsSync(join(out, 'demo-zoya-synthesis.json'))).toBe(true);
});
