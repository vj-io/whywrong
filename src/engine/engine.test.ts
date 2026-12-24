import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PACKS, fractions, decimals, subtraction, integers, order,
  parseAnswer, makeRng, createSession, nextItem, submit, status, ranked, belief,
  simulateAnswer, scoreCandidate, designWorksheet, diagnoseBatch, buildHypotheses, frac, addSynthesizedBug,
} from './index.ts';
import type { Item, SkillPack, StudentSpec } from './index.ts';

const item = (pack: SkillPack, data: any): Item => ({ id: 't', packId: pack.id, template: 't', prompt: '', data });
const bug = (pack: SkillPack, id: string) => pack.bugs.find((b) => b.id === id)!;

test('parseAnswer accepts the forms students actually type', () => {
  assert.equal(parseAnswer('3/4'), '3/4');
  assert.equal(parseAnswer(' 6/8 '), '3/4');
  assert.equal(parseAnswer('1 1/2'), '3/2');
  assert.equal(parseAnswer('0.75'), '3/4');
  assert.equal(parseAnswer('.5'), '1/2');
  assert.equal(parseAnswer('-2'), '-2');
  assert.equal(parseAnswer('\u22122'), '-2');
  assert.equal(parseAnswer('7'), '7');
  assert.equal(parseAnswer('3/0'), null);
  assert.equal(parseAnswer('abc'), null);
  assert.equal(parseAnswer(''), null);
});

test('fraction bugs reproduce the documented wrong answers', () => {
  const half_third = item(fractions, { a: 1, b: 2, c: 1, d: 3, op: '+' });
  assert.equal(fractions.correct(half_third), '5/6');
  assert.equal(bug(fractions, 'frac.add_across').apply(half_third), '2/5');
  assert.equal(bug(fractions, 'frac.add_tops_keep_bigger_bottom').apply(half_third), '2/3');
  assert.equal(bug(fractions, 'frac.add_tops_keep_first_bottom').apply(half_third), '1');
  assert.equal(bug(fractions, 'frac.multiply_bottoms_add_tops').apply(half_third), '1/3');
  assert.equal(bug(fractions, 'frac.multiply_instead_of_add').apply(half_third), '1/6');
  const q_sixth = item(fractions, { a: 1, b: 4, c: 1, d: 6, op: '+' });
  assert.equal(bug(fractions, 'frac.multiply_bottoms_add_tops').apply(q_sixth), '1/12');
  assert.equal(bug(fractions, 'frac.lcd_keep_tops').apply(q_sixth), '1/6');
  const sub = item(fractions, { a: 3, b: 4, c: 1, d: 2, op: '-' });
  assert.equal(fractions.correct(sub), '1/4');
  assert.equal(bug(fractions, 'frac.add_across').apply(sub), '1');
});

test('decimal bugs reproduce the documented wrong choices', () => {
  const a = item(decimals, { xs: ['0.45', '0.6'] });
  assert.equal(decimals.correct(a), '3/5');
  assert.equal(bug(decimals, 'dec.longer_is_larger').apply(a), '9/20');
  const b = item(decimals, { xs: ['0.6', '0.75'] });
  assert.equal(decimals.correct(b), '3/4');
  assert.equal(bug(decimals, 'dec.shorter_is_larger').apply(b), '3/5');
  const c = item(decimals, { xs: ['0.07', '0.5'] });
  assert.equal(bug(decimals, 'dec.ignores_zero_after_point').apply(c), '7/100');
  const d = item(decimals, { xs: ['0.3', '0.4'] });
  assert.equal(bug(decimals, 'dec.reciprocal_thinking').apply(d), '3/10');
  assert.equal(decimals.display(a, '3/5'), '0.6');
});

test('subtraction bugs match the BUGGY catalogue', () => {
  const x = item(subtraction, { a: 432, b: 158 });
  assert.equal(subtraction.correct(x), '274');
  assert.equal(bug(subtraction, 'sub.smaller_from_larger').apply(x), '326');
  assert.equal(bug(subtraction, 'sub.borrow_no_decrement').apply(x), '384');
  const z = item(subtraction, { a: 305, b: 127 });
  assert.equal(subtraction.correct(z), '178');
  assert.equal(bug(subtraction, 'sub.borrow_across_zero').apply(z), '88');
  const o = item(subtraction, { a: 340, b: 125 });
  assert.equal(subtraction.correct(o), '215');
  assert.equal(bug(subtraction, 'sub.zero_minus_n_is_n').apply(o), '225');
  assert.equal(bug(subtraction, 'sub.zero_minus_n_is_zero').apply(o), '220');
  // A bug that does not change the answer reports "not applicable".
  assert.equal(bug(subtraction, 'sub.smaller_from_larger').apply(item(subtraction, { a: 587, b: 123 })), null);
});

test('the correct column algorithm agrees with ordinary subtraction on every pool item', () => {
  for (const it of subtraction.generate(3, 200)) {
    assert.equal(subtraction.correct(it), String(it.data.a - it.data.b));
  }
});

test('integer bugs reproduce the documented wrong answers', () => {
  const I = (x: number, op: string, y: number) => item(integers, { x, y, op });
  assert.equal(integers.correct(I(5, '-', -3)), '8');
  assert.equal(bug(integers, 'int.subtract_negative_as_subtract').apply(I(5, '-', -3)), '2');
  assert.equal(bug(integers, 'int.add_sizes_keep_bigger_sign').apply(I(-3, '+', 5)), '8');
  assert.equal(bug(integers, 'int.add_sizes_keep_bigger_sign').apply(I(-7, '+', 2)), '-9');
  assert.equal(bug(integers, 'int.two_negatives_make_positive').apply(I(-4, '+', -3)), '7');
  assert.equal(bug(integers, 'int.no_negative_results').apply(I(3, '-', 8)), '5');
  assert.equal(bug(integers, 'int.detached_minus').apply(I(-5, '-', 3)), '-2');
});

test('order-of-operations bugs reproduce the documented wrong answers', () => {
  const O = (toks: any[]) => item(order, { toks });
  assert.equal(order.correct(O([2, '+', 3, '*', 4])), '14');
  assert.equal(bug(order, 'ord.left_to_right').apply(O([2, '+', 3, '*', 4])), '20');
  assert.equal(order.correct(O([10, '-', 3, '+', 2])), '9');
  assert.equal(bug(order, 'ord.addition_before_subtraction').apply(O([10, '-', 3, '+', 2])), '5');
  assert.equal(order.correct(O([24, '/', 4, '*', 2])), '12');
  assert.equal(bug(order, 'ord.multiplication_before_division').apply(O([24, '/', 4, '*', 2])), '3');
  assert.equal(bug(order, 'ord.addition_first').apply(O([2, '*', 3, '+', 4])), '14');
  assert.equal(order.correct(O([3, '*', [4, '+', 2]])), '18');
  assert.equal(bug(order, 'ord.ignores_brackets').apply(O([3, '*', [4, '+', 2]])), '14');
});

test('every bug is observable and every pair of bugs can be told apart', () => {
  for (const pack of PACKS) {
    const pool = pack.generate(1, 80);
    assert.ok(pool.length >= 60, `${pack.id} pool too small: ${pool.length}`);
    for (const b of pack.bugs) {
      const shows = pool.filter((it) => { const p = b.apply(it); return p !== null && p !== pack.correct(it); });
      assert.ok(shows.length >= 5, `${b.id} shows on only ${shows.length} items`);
    }
    for (let i = 0; i < pack.bugs.length; i++) for (let j = i + 1; j < pack.bugs.length; j++) {
      const a = pack.bugs[i], c = pack.bugs[j];
      const differ = pool.some((it) => (a.apply(it) ?? pack.correct(it)) !== (c.apply(it) ?? pack.correct(it)));
      assert.ok(differ, `${a.id} and ${c.id} are indistinguishable`);
    }
  }
});

function run(pack: SkillPack, spec: StudentSpec, seed: number, config = {}) {
  const s = createSession(pack, { seed: 1, ...config });
  const rng = makeRng(seed);
  for (let step = nextItem(s); step; step = nextItem(s)) submit(s, step, simulateAnswer(pack, spec, step.item, rng));
  return s;
}

test('a noise-free student with each bug is diagnosed correctly, with a prediction that comes true', () => {
  for (const pack of PACKS) for (const b of pack.bugs) {
    const s = run(pack, { bugId: b.id, slip: 0, lucky: 0 }, 42);
    const st = status(s);
    assert.equal(st.state, 'diagnosed', `${b.id}: ${JSON.stringify(st)}`);
    assert.equal((st as any).hypothesisId, b.id);
    assert.ok(s.log.length <= 12, `${b.id} took ${s.log.length} items`);
    assert.ok(s.predictions.some((p) => p.hit), `${b.id}: no sealed prediction came true`);
  }
});

test('a student with no misconception is reported as mastery', () => {
  for (const pack of PACKS) {
    const s = run(pack, { bugId: null, slip: 0, lucky: 0 }, 7);
    assert.equal(status(s).state, 'mastery', pack.id);
  }
});

test('an error pattern outside the library is not forced onto a known bug', () => {
  // Hide the true bug from the engine and check it abstains instead of diagnosing confidently.
  const s = run(fractions, { bugId: 'frac.multiply_instead_of_add', slip: 0, lucky: 0 }, 11, { exclude: ['frac.multiply_instead_of_add'] });
  const st = status(s);
  assert.notEqual(st.state, 'mastery');
  assert.notEqual(st.state, 'diagnosed');
});

test('scoreCandidate accepts a rule that reproduces the evidence and rejects one that does not', () => {
  const s = run(fractions, { bugId: 'frac.multiply_instead_of_add', slip: 0, lucky: 0 }, 11, { exclude: ['frac.multiply_instead_of_add'] });
  const truth = (it: Item) => (it.data.op === '+' ? frac(it.data.a * it.data.c, it.data.b * it.data.d) : null);
  const wrong = (it: Item) => frac(it.data.a + it.data.c, it.data.b + it.data.d);
  assert.equal(scoreCandidate(fractions, s.log, truth).accepted, true);
  assert.equal(scoreCandidate(fractions, s.log, wrong).accepted, false);
  assert.equal(scoreCandidate(fractions, s.log, () => { throw new Error('boom'); }).accepted, false);
});

test('beliefs are a pure function of the log (sessions can be replayed)', () => {
  const s = run(integers, { bugId: 'int.detached_minus', slip: 0.1, lucky: 0.05 }, 5);
  const replay = createSession(integers, { seed: 1 });
  replay.log = JSON.parse(JSON.stringify(s.log));
  assert.deepEqual(belief(replay), belief(s));
  assert.equal(ranked(replay)[0].id, ranked(s)[0].id);
});

test('a designed worksheet separates every pair of hypotheses and diagnoses from one sheet', () => {
  for (const pack of PACKS) {
    const sheet = designWorksheet(pack, 10);
    assert.equal(new Set(sheet.map((i) => i.id)).size, 10);
    const hyps = buildHypotheses(pack).filter((h) => h.predict);
    for (let i = 0; i < hyps.length; i++) for (let j = i + 1; j < hyps.length; j++) {
      assert.ok(sheet.some((it) => hyps[i].predict!(it) !== hyps[j].predict!(it)), `${pack.id}: ${hyps[i].id} vs ${hyps[j].id} not separated`);
    }
    for (const b of pack.bugs) {
      const rng = makeRng(3);
      const responses = sheet.map((it) => ({ item: it, answer: simulateAnswer(pack, { bugId: b.id, slip: 0, lucky: 0 }, it, rng) }));
      const d = diagnoseBatch(pack, responses);
      assert.equal(d.ranked[0].id, b.id, `${b.id} misread from worksheet`);
    }
  }
});

test('a synthesised rule joins the session and must still earn its diagnosis with fresh predictions', () => {
  // The library does not know "multiplies across". The engine abstains, a rule is proposed
  // (here by hand; in the app by the language model), checked against the log, then tested live.
  const hidden = 'frac.multiply_instead_of_add';
  const spec = { bugId: hidden, slip: 0, lucky: 0 };
  const s = run(fractions, spec, 11, { exclude: [hidden] });
  assert.equal(status(s).state, 'unmodeled');
  const apply = (it: Item) => (it.data.op === '+' ? frac(it.data.a * it.data.c, it.data.b * it.data.d) : null);
  assert.equal(scoreCandidate(fractions, s.log, apply).accepted, true);
  addSynthesizedBug(s, { id: 'synth.1', name: 'Multiplies across', description: '', studentVoice: '', source: 'synthesised', apply });
  assert.equal(status(s).state, 'probing', 'a synthesised rule is not accepted on past evidence alone');
  const before = s.predictions.length;
  const rng = makeRng(99);
  for (let step = nextItem(s); step; step = nextItem(s)) submit(s, step, simulateAnswer(fractions, spec, step.item, rng));
  const st = status(s);
  assert.equal(st.state, 'diagnosed');
  assert.equal((st as any).hypothesisId, 'synth.1');
  assert.ok(s.predictions.slice(before).some((p) => p.hit && p.hypothesisId === 'synth.1'));
});
