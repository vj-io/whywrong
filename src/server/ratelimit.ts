// Caps on model calls, so a public link cannot run up a bill.
// Counts live in memory: on a serverless host every instance keeps its own and loses it when it stops, so the
// real ceiling is these caps times the number of live instances. The spending limit in the provider's console is
// the hard stop.
import { isIPv6 } from 'node:net';

const WINDOW_MS = 10 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const MAX_IPS = 5000;

const cap = (name: string, fallback: number) => {
  const n = Number(process.env[name] || fallback);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

type Counts = Map<string, { start: number; count: number }>;
const ips: Counts = new Map();
const knocks: Counts = new Map();
let day = { start: 0, count: 0 };

const today = (now: number) => {
  if (now - day.start >= DAY_MS) day = { start: now, count: 0 };
  return day;
};

/** Counts one in this address's ten-minute window. Returns 0, or the seconds to wait when the window is full. */
function hit(counts: Counts, ip: string, max: number, now: number): number {
  let seen = counts.get(ip);
  if (!seen || now - seen.start >= WINDOW_MS) {
    seen = { start: now, count: 0 };
    counts.delete(ip);
    // A Map keeps insertion order, so the first key is the oldest window.
    if (counts.size >= MAX_IPS) counts.delete(counts.keys().next().value!);
    counts.set(ip, seen);
  }
  if (seen.count >= max) return Math.ceil((seen.start + WINDOW_MS - now) / 1000);
  seen.count++;
  return 0;
}

/** Every request, good or bad, before any work is done on it. */
export const knock = (ip: string, now = Date.now()) => hit(knocks, ip, 10 * cap('LLM_PER_IP_CAP', 20), now);

/** Count one request that will call the model. Returns 0 when it may go ahead, else the seconds to wait. */
export function take(ip: string, now = Date.now()): number {
  if (today(now).count >= cap('LLM_DAILY_CALL_CAP', 400)) return Math.ceil((day.start + DAY_MS - now) / 1000);
  const wait = hit(ips, ip, cap('LLM_PER_IP_CAP', 20), now);
  if (!wait) day.count++;
  return wait;
}

/** A second model call inside one request also counts towards the day. */
export const countRetry = (now = Date.now()) => { today(now).count++; };

export function resetLimits() { ips.clear(); knocks.clear(); day = { start: 0, count: 0 }; }

/** One household or phone gets a whole IPv6 /64, so that is what counts as one address. */
export function network(ip: string): string {
  if (!isIPv6(ip) || ip.includes('.')) return ip;
  const [head, tail = ''] = ip.split('%')[0].split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const all = ip.includes('::') ? [...h, ...Array<string>(8 - h.length - t.length).fill('0'), ...t] : h;
  return `${all.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':')}::/64`;
}

/** Vercel overwrites x-forwarded-for with the real client address. Anywhere else a client can write it, so everyone shares one count. */
export const clientIp = (req: Request) => network((process.env.VERCEL && req.headers.get('x-forwarded-for')?.split(',')[0].trim()) || 'shared');
