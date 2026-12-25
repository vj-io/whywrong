import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PACKS, makeRng, nextItem, packById, simulateAnswer, status } from '@/engine';
import { DEMOS } from '@/content/demo-students';
import { commitment, makeNonce, verifyCommitment } from './commit';
import { addRule, answerRecord, batchRecord, loadSession, newRecord, parseSheetCode, sheetCode, type SessionRecord } from './session';
import { parseStore } from './store';
import { tableBug } from './tableBug';
import { WORKSHEET_SIZE, worksheetItems } from './worksheet';
import { readAnswer } from '@/components/AnswerInput';

/** Play a simulated student through the same record functions the UI uses, seals included. */
async function play(r: SessionRecord, bugId: string | null, seed = 7) {
  const pack = packById(r.packId);
  for (let step = nextItem(loadSession(r)); step; step = nextItem(loadSession(r))) {
    if (step.sealed) { const nonce = makeNonce(); r = { ...r, pending: { ...step.sealed, nonce, commitment: await commitment(step.sealed.itemId, step.sealed.answer, nonce) } }; }
    r = answerRecord(r, step, simulateAnswer(pack, { bugId, slip: 0, lucky: 0 }, step.item, makeRng(seed)));
  }
  return r;
}

describe('commit', () => {
  it('is deterministic and fails when the answer or the nonce changes', async () => {
    const p = { itemId: 'frac-1', answer: '2/5', nonce: makeNonce() };
    const c = await commitment(p.itemId, p.answer, p.nonce);
    expect(c).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyCommitment({ ...p, commitment: c })).toBe(true);
    expect(await verifyCommitment({ ...p, answer: '5/6', commitment: c })).toBe(false);
    expect(await verifyCommitment({ ...p, nonce: makeNonce(), commitment: c })).toBe(false);
  });
});

describe('session records', () => {
  it.each(PACKS.flatMap((p) => p.bugs.map((b) => [p.id, b.id])))('%s / %s is diagnosed through saved records', async (packId, bugId) => {
    const r = await play(newRecord({ packId, seed: 11 }), bugId, 11);
    expect(r.outcome).toMatchObject({ state: 'diagnosed', hypothesisId: bugId });
    expect(r.predictions.some((p) => p.hit)).toBe(true);
    // Through JSON and back, the outcome is the same.
    expect(status(loadSession(JSON.parse(JSON.stringify(r)))).state).toBe('diagnosed');
  });
  it('demo students end where the script says', async () => {
    const ends = await Promise.all(DEMOS.map(async (d) => { const r = await play(newRecord({ packId: d.packId, seed: d.seed, exclude: d.exclude, demo: d.key }), d.bugId, d.seed); return [d.key, r.outcome.state, r.outcome.hypothesisId, r.log.length]; }));
    expect(ends).toEqual([['asha', 'diagnosed', 'frac.add_across', 5], ['ravi', 'diagnosed', 'sub.borrow_across_zero', 5], ['zoya', 'unmodeled', undefined, 5]]);
  });
  it('ignores a second answer to the same question', () => {
    const r = newRecord({ packId: 'fractions', seed: 1 });
    const step = nextItem(loadSession(r))!;
    const once = answerRecord(r, step, '1');
    expect(answerRecord(once, step, '2')).toBe(once);
  });
  it('a new rule must predict fresh answers before it is diagnosed', async () => {
    const zoya = DEMOS[2];
    const r = await play(newRecord({ packId: zoya.packId, seed: 7, exclude: zoya.exclude }), zoya.bugId);
    const pack = packById('fractions'), bug = pack.bugs.find((b) => b.id === zoya.bugId)!;
    const table = Object.fromEntries(loadSession(r).pool.map((i) => [i.id, bug.apply(i)]));
    const added = addRule(r, { id: 'synth-1', name: 'n', description: 'd', studentVoice: 'v', table });
    expect(added.outcome.state).toBe('probing');
    const done = await play(added, zoya.bugId);
    expect(done.outcome).toMatchObject({ state: 'diagnosed', hypothesisId: 'synth-1' });
    expect(done.predictions.filter((p) => p.hypothesisId === 'synth-1' && p.hit).length).toBeGreaterThan(0);
  });
  it('diagnoses a worksheet for every rule and round-trips the sheet code', () => {
    for (const pack of PACKS) for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const items = worksheetItems(pack, seed);
      expect(new Set(items.map((i) => i.id)).size).toBe(WORKSHEET_SIZE);
      expect(batchRecord(pack.id, seed, items.map((i) => pack.correct(i)), null).outcome.state).toBe('mastery');
      for (const bug of pack.bugs) {
        const r = batchRecord(pack.id, seed, items.map((i) => bug.apply(i) ?? pack.correct(i)), null);
        expect(r.outcome, `${bug.id} sheet ${seed}`).toMatchObject({ state: 'diagnosed', hypothesisId: bug.id });
      }
    }
    expect(parseSheetCode(sheetCode('order', 42))).toMatchObject({ seed: 42, pack: { id: 'order' } });
    expect(parseSheetCode('WW-NOPE-1')).toBeNull();
  });
});

describe('tableBug', () => {
  it('returns the table value, null for unknown ids, and ignores inherited keys', () => {
    const b = tableBug({ id: 's', name: '', description: '', studentVoice: '', table: { 'frac-1': '1/2', 'frac-2': null } });
    const item = (id: string) => ({ id, packId: 'fractions', template: '', prompt: '', data: {} });
    expect([b.apply(item('frac-1')), b.apply(item('frac-2')), b.apply(item('x')), b.apply(item('constructor'))]).toEqual(['1/2', null, null, null]);
  });
});

describe('store', () => {
  beforeEach(() => vi.unstubAllGlobals());
  it('keeps good records and drops damaged ones without throwing', async () => {
    const good = await play(newRecord({ packId: 'integers', seed: 2 }), null);
    const parsed = parseStore(JSON.stringify({ version: 1, students: [{ id: 'a', label: 'R.K.' }, 5], records: [good, { ...good, packId: 'nope' }, { ...good, repair: { result: 'repaired_for_now' } }, { ...good, log: [{ itemId: 'x', answer: 'zz' }] }, null] }));
    expect(parsed.records).toEqual([JSON.parse(JSON.stringify(good))]);
    expect(parsed.students).toHaveLength(1);
    for (const bad of [null, '', '{', '[]', '{"version":2}', 'null']) expect(parseStore(bad).records).toEqual([]);
  });
});

describe('readAnswer', () => {
  it('accepts what students type and refuses the rest', () => {
    expect(['3/4', '6/8', '1 1/2', '0.75', '−2', ' 7 '].map(readAnswer)).toEqual(['3/4', '3/4', '3/2', '3/4', '-2', '7']);
    for (const bad of ['abc', '', '3/0', '1/', '1e9', '99999999999999999999', '--2']) expect(readAnswer(bad), bad).toBeNull();
  });
});
