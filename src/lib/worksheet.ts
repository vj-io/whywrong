// A ten-question sheet from the engine, adjusted so every rule in the library shows on at least two questions.
// The engine's own sheet separates every pair of rules, but four of the 25 showed on only one question,
// and one matching answer is never enough to name a rule (see DECISIONS.md).
// Relative, with the extension, so the benchmark can import this file in plain Node.
import { designWorksheet } from '../engine/index.ts';
import type { Item, SkillPack } from '../engine/index.ts';

export const WORKSHEET_SIZE = 10;
const MIN_SHOWS = 2;

const answersFor = (pack: SkillPack, items: Item[]) => pack.bugs.map((b) => items.map((i) => b.apply(i) ?? pack.correct(i)));
const shows = (pack: SkillPack, items: Item[], bug: number) => items.filter((i) => pack.bugs[bug].apply(i) !== null).length;

/** Every rule, and "no misconception", leaves a different set of answers. */
function separates(pack: SkillPack, items: Item[]): boolean {
  const prints = [...answersFor(pack, items), items.map((i) => pack.correct(i))].map((a) => a.join('|'));
  return new Set(prints).size === prints.length;
}

const cache = new Map<string, Item[]>();
export function worksheetItems(pack: SkillPack, seed: number): Item[] {
  const key = `${pack.id}:${seed}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pool = pack.generate(seed, 120);
  let sheet = designWorksheet(pack, WORKSHEET_SIZE, seed);
  for (let b = 0; b < pack.bugs.length; b++) {
    while (shows(pack, sheet, b) < MIN_SHOWS) {
      const before = pack.bugs.map((_, i) => shows(pack, sheet, i));
      const swap = pool.filter((i) => pack.bugs[b].apply(i) !== null && !sheet.some((s) => s.id === i.id))
        .flatMap((add) => sheet.map((_, out) => sheet.with(out, add)))
        .find((next) => separates(pack, next) && pack.bugs.every((_, i) => shows(pack, next, i) >= Math.min(before[i] + (i === b ? 1 : 0), MIN_SHOWS)));
      if (!swap) break;
      sheet = swap;
    }
  }
  cache.set(key, sheet);
  return sheet;
}
