import type { Bug, Item, SkillPack } from '@/engine';

/** The pool practice questions for library rules come from. Fixed, so a printed class page is reproducible. */
export const practicePool = (pack: SkillPack): Item[] => pack.generate(99, 120);

/**
 * Up to `n` questions from `pool` on which the rule gives a wrong answer, so following it is caught.
 * Different question types first. `used` holds prompts the students have already seen.
 */
export function practiceItems(pack: SkillPack, rule: Bug, pool: Item[], used: Set<string>, n = 3): Item[] {
  const exposing = pool.filter((i) => {
    const a = rule.apply(i);
    return a !== null && a !== pack.correct(i) && !used.has(i.prompt);
  });
  const chosen: Item[] = [];
  for (const distinct of [true, false]) {
    for (const i of exposing) {
      if (chosen.length >= n) return chosen;
      if (!chosen.some((c) => c.prompt === i.prompt || (distinct && c.template === i.template))) chosen.push(i);
    }
  }
  return chosen;
}
