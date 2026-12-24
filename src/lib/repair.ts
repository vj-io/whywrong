// Choosing and marking the three re-test questions.
import { packById, parseAnswer } from '@/engine';
import type { Answer, Bug, Item, SkillPack } from '@/engine';
import type { RepairResult, SessionRecord } from './session';
import { worksheetItems } from './worksheet';

export const RETEST_SIZE = 3;

/** What a student following the rule writes. */
export const ruleAnswer = (pack: SkillPack, bug: Bug, item: Item): Answer => bug.apply(item) ?? pack.correct(item);

/** Is this question already worked through in the repair text? */
function shownIn(item: Item, text: string): boolean {
  if (item.packId === 'decimals') return (item.data.xs as string[]).every((x) => new RegExp(`(^|[^\\d.])${x.replace('.', '\\.')}(?!\\d|\\.\\d)`).test(text));
  return text.includes(item.prompt.replace(' = ?', ''));
}

/**
 * Three questions that were not asked, where the rule gives a wrong answer and the repair text shows none of them.
 * Prefers different question types and different predicted answers, and new answers over new types.
 */
export function pickRetest(r: SessionRecord, bug: Bug, shownText: string): Item[] {
  const pack = packById(r.packId);
  const asked = new Set(r.log.map((e) => e.itemId));
  if (r.mode === 'batch') for (const i of worksheetItems(pack, r.seed)) asked.add(i.id);
  // Built from the record's seed: a batch session's own pool uses a different one.
  const open = pack.generate(r.seed, r.poolSize).filter((i) => !asked.has(i.id) && ruleAnswer(pack, bug, i) !== pack.correct(i) && !shownIn(i, shownText));
  const out: Item[] = [];
  const newType = (i: Item) => out.every((o) => o.template !== i.template);
  const newPrediction = (i: Item) => out.every((o) => ruleAnswer(pack, bug, o) !== ruleAnswer(pack, bug, i));
  for (const wanted of [(i: Item) => newType(i) && newPrediction(i), newPrediction, newType, () => true]) {
    for (const i of open) if (out.length < RETEST_SIZE && !out.includes(i) && wanted(i)) out.push(i);
  }
  return out;
}

/** Repaired needs at least two right and not one answer the old rule would give. */
export function judge(pack: SkillPack, bug: Bug, items: Item[], answers: Answer[]): RepairResult {
  const right = items.filter((item, i) => answers[i] === parseAnswer(pack.correct(item))).length;
  const oldRule = items.some((item, i) => answers[i] === ruleAnswer(pack, bug, item));
  return right >= 2 && !oldRule ? 'repaired_for_now' : 'still_there';
}
