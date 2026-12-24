import type { SkillPack } from '../types.ts';
import { fractions } from './fractions.ts';
import { decimals } from './decimals.ts';
import { subtraction } from './subtraction.ts';
import { integers } from './integers.ts';
import { order } from './order.ts';

export const PACKS: SkillPack[] = [fractions, decimals, subtraction, integers, order];
export const packById = (id: string): SkillPack => {
  const p = PACKS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown pack: ${id}`);
  return p;
};
export { fractions, decimals, subtraction, integers, order };
