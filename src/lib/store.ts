'use client';
// All student data lives here, in this browser, under one key. There is no server copy.
import { useSyncExternalStore } from 'react';
import { PACKS, parseAnswer } from '@/engine';
import type { SessionRecord } from './session';

const KEY = 'whywrong.v1';
export interface Student { id: string; label: string }
export interface Store { version: 1; students: Student[]; records: SessionRecord[] }
const EMPTY: Store = { version: 1, students: [], records: [] };

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const okAnswer = (a: unknown) => typeof a === 'string' && parseAnswer(a) !== null;
const okLog = (x: unknown) => Array.isArray(x) && x.every((e) => isObj(e) && typeof e.itemId === 'string' && okAnswer(e.answer));

function validRecord(r: unknown): r is SessionRecord {
  return isObj(r) && typeof r.id === 'string' && typeof r.createdAt === 'string'
    && PACKS.some((p) => p.id === r.packId)
    && Number.isInteger(r.seed) && Number.isInteger(r.poolSize) && (r.poolSize as number) <= 200
    && (r.mode === 'live' || r.mode === 'batch')
    && okLog(r.log) && Array.isArray(r.predictions) && r.predictions.every((p) => isObj(p) && okAnswer(p.answer) && okAnswer(p.actual))
    && Array.isArray(r.synthesized) && r.synthesized.every((s) => isObj(s) && typeof s.id === 'string' && isObj(s.table))
    && (r.exclude === undefined || (Array.isArray(r.exclude) && r.exclude.every((x) => typeof x === 'string')))
    && isObj(r.outcome) && typeof r.outcome.state === 'string'
    && (r.repair === undefined || (isObj(r.repair) && okLog(r.repair.retest) && (r.repair.result === 'repaired_for_now' || r.repair.result === 'still_there')));
}

/** Read whatever is in storage. Anything damaged or from another version is dropped, never thrown on. */
export function parseStore(raw: string | null): Store {
  if (!raw) return EMPTY;
  try {
    const d: unknown = JSON.parse(raw);
    if (!isObj(d) || d.version !== 1 || !Array.isArray(d.students) || !Array.isArray(d.records)) return EMPTY;
    return {
      version: 1,
      students: d.students.filter((s): s is Student => isObj(s) && typeof s.id === 'string' && typeof s.label === 'string'),
      records: d.records.filter(validRecord),
    };
  } catch { return EMPTY; }
}

let cache: { raw: string | null; store: Store } = { raw: null, store: EMPTY };
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function getStore(): Store {
  let raw: string | null;
  try { raw = localStorage.getItem(KEY); } catch { return cache.store; } // storage blocked: memory only
  if (raw !== cache.raw) cache = { raw, store: parseStore(raw) };
  return cache.store;
}

function write(store: Store) {
  const raw = JSON.stringify(store);
  try {
    localStorage.setItem(KEY, raw);
    cache = { raw, store };
  } catch { cache = { ...cache, store }; } // blocked or full: keep working in memory for this visit
  notify();
}

/** Insert or replace a record. Only the newest run of each demo student is kept. */
export function saveRecord(r: SessionRecord) {
  const s = getStore();
  const rest = s.records.filter((x) => x.id !== r.id && !(r.demo && x.demo === r.demo));
  write({ ...s, records: [...rest, r] });
}
export function saveMany(students: Student[], records: SessionRecord[]) {
  const s = getStore();
  write({ ...s, students: [...s.students, ...students], records: [...s.records, ...records] });
}
/** Find or create a student by label (case-insensitive) and return the id. */
export function studentIdFor(label: string): string {
  const clean = label.trim().slice(0, 40) || 'Student';
  const s = getStore();
  const found = s.students.find((x) => x.label.toLowerCase() === clean.toLowerCase());
  if (found) return found.id;
  const student = { id: crypto.randomUUID(), label: clean };
  write({ ...s, students: [...s.students, student] });
  return student.id;
}
export const getRecord = (id: string) => getStore().records.find((r) => r.id === id);
export function clearAll() {
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
  cache = { raw: null, store: EMPTY };
  notify();
}

function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener('storage', l);
  return () => { listeners.delete(l); window.removeEventListener('storage', l); };
}
export const useStore = () => useSyncExternalStore(subscribe, getStore, () => EMPTY);
/** False during server render and hydration, true after: use before showing "not found" for stored data. */
export const useHydrated = () => useSyncExternalStore(() => () => {}, () => true, () => false);
