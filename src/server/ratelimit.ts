// Caps on model calls, so a public link cannot run up a bill.
// Counts live in memory: on a serverless host every instance keeps its own and loses it when it stops, so the
// real ceiling is these caps times the number of live instances. The spending limit in the provider's console is
// the hard stop.
const WINDOW_MS = 10 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const MAX_IPS = 5000;

const cap = (name: string, fallback: number) => {
  const n = Number(process.env[name] || fallback);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

const ips = new Map<string, { start: number; count: number }>();
let day = { start: 0, count: 0 };

const today = (now: number) => {
  if (now - day.start >= DAY_MS) day = { start: now, count: 0 };
  return day;
};

/** Count one request. Returns 0 when it may go ahead, else the seconds to wait. */
export function take(ip: string, now = Date.now()): number {
  if (today(now).count >= cap('LLM_DAILY_CALL_CAP', 400)) return Math.ceil((day.start + DAY_MS - now) / 1000);
  let seen = ips.get(ip);
  if (!seen || now - seen.start >= WINDOW_MS) {
    seen = { start: now, count: 0 };
    ips.delete(ip);
    // A Map keeps insertion order, so the first key is the oldest window.
    if (ips.size >= MAX_IPS) ips.delete(ips.keys().next().value!);
    ips.set(ip, seen);
  }
  if (seen.count >= cap('LLM_PER_IP_CAP', 20)) return Math.ceil((seen.start + WINDOW_MS - now) / 1000);
  seen.count++;
  day.count++;
  return 0;
}

/** A second model call inside one request also counts towards the day. */
export const countRetry = (now = Date.now()) => { today(now).count++; };

export function resetLimits() { ips.clear(); day = { start: 0, count: 0 }; }

/** Vercel overwrites x-forwarded-for with the real client address. Anywhere else a client can write it, so everyone shares one count. */
export const clientIp = (req: Request) => (process.env.VERCEL && req.headers.get('x-forwarded-for')?.split(',')[0].trim()) || 'shared';
