// Simulated students for testing and evaluation.
// A simulated student follows one buggy rule (or none), with noise:
//   slip  = chance of an unsystematic wrong answer on any item
//   lucky = chance of answering correctly on an item where their bug applies
// Real students are messier than this. See docs/06 for what these simulations do and do not show.
import type { Answer, Item, SkillPack } from './types.ts';
import { fromAnswer, q, toAnswer } from './rational.ts';
import type { Rng } from './rng.ts';

export interface StudentSpec { bugId: string | null; slip: number; lucky: number }

export function randomWrongAnswer(pack: SkillPack, item: Item, rng: Rng): Answer {
  const correct = pack.correct(item);
  if (Array.isArray(item.data?.xs)) {
    const others = (item.data.xs as string[]).map((x) => pack.correct({ ...item, data: { xs: [x] } })).filter((a) => a !== correct);
    if (others.length) return rng.pick(others);
  }
  const c = fromAnswer(correct);
  for (let tries = 0; tries < 10; tries++) {
    const delta = rng.pick([-10, -2, -1, 1, 2, 10]);
    const a = toAnswer(q(c.n + delta, c.d));
    if (a !== correct) return a;
  }
  return toAnswer(q(c.n + 1, c.d));
}

export function simulateAnswer(pack: SkillPack, spec: StudentSpec, item: Item, rng: Rng): Answer {
  const correct = pack.correct(item);
  const bug = spec.bugId ? pack.bugs.find((b) => b.id === spec.bugId) : undefined;
  const predicted = bug?.apply(item) ?? correct;
  const u = rng.next();
  if (predicted !== correct) {
    if (u < 1 - spec.slip - spec.lucky) return predicted;
    if (u < 1 - spec.slip) return correct;
    return randomWrongAnswer(pack, item, rng);
  }
  return u < 1 - spec.slip ? correct : randomWrongAnswer(pack, item, rng);
}
