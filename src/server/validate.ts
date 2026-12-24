// Checks shared by the routes. Everything thrown here is safe to show.
import { PACKS } from '../engine/index.ts';
import type { SkillPack } from '../engine/index.ts';
import { BadRequest } from './http.ts';

export function packFrom(v: unknown): SkillPack {
  const pack = PACKS.find((p) => p.id === v);
  if (!pack) throw new BadRequest('unknown packId');
  return pack;
}

export function seedFrom(v: unknown): number {
  if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 999_999) throw new BadRequest('seed must be a whole number from 1 to 999999');
  return v as number;
}

export function listFrom(v: unknown, what: string, max: number): unknown[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > max) throw new BadRequest(`${what} must have 1 to ${max} entries`);
  return v;
}

export function textFrom(v: unknown, what: string, max: number): string {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw new BadRequest(`${what} must be text of 1 to ${max} characters`);
  return v.trim();
}

/** The English name of a language code such as "en" or "hi". */
export function languageFrom(v: unknown = 'en'): string {
  const name = typeof v === 'string' && /^[a-z]{2}$/.test(v) ? new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(v) : undefined;
  if (!name) throw new BadRequest('language must be a two-letter code');
  return name;
}
