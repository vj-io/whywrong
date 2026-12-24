// Exact rational arithmetic on small integers. Answers are canonical strings.
import type { Answer } from './types.ts';

export interface Q { n: number; d: number }

export function gcd(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  while (b) { [a, b] = [b, a % b]; }
  return a || 1;
}
export function lcm(a: number, b: number): number { return Math.abs(a * b) / gcd(a, b); }

export function q(n: number, d = 1): Q {
  if (d === 0) throw new Error('zero denominator');
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
export const add = (a: Q, b: Q): Q => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q): Q => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q): Q => q(a.n * b.n, a.d * b.d);
export const div = (a: Q, b: Q): Q => q(a.n * b.d, a.d * b.n);
export const cmp = (a: Q, b: Q): number => a.n * b.d - b.n * a.d;

export function toAnswer(x: Q): Answer { return x.d === 1 ? String(x.n) : `${x.n}/${x.d}`; }
/** Canonical answer from a possibly unreduced fraction. Returns null if the denominator is 0. */
export function frac(n: number, d: number): Answer | null { return d === 0 ? null : toAnswer(q(n, d)); }
export function int(n: number): Answer { return String(n); }

export function fromAnswer(a: Answer): Q {
  const [n, d] = a.split('/');
  return q(Number(n), d ? Number(d) : 1);
}

/** Exact rational from a decimal string such as "0.45" or "-3.2". */
export function fromDecimalString(s: string): Q {
  const neg = s.trim().startsWith('-');
  const [ip, fp = ''] = s.trim().replace('-', '').split('.');
  const n = Number((ip || '0') + fp);
  const out = q(n, 10 ** fp.length);
  return neg ? q(-out.n, out.d) : out;
}

/** Render a canonical answer as a decimal string when it terminates, else as a fraction. */
export function toDecimalString(a: Answer): string {
  const x = fromAnswer(a);
  let d = x.d, places = 0;
  while (d % 2 === 0) { d /= 2; places++; }
  let p5 = 0;
  while (d % 5 === 0) { d /= 5; p5++; }
  if (d !== 1) return a;
  const dp = Math.max(places, p5);
  return (x.n / x.d).toFixed(dp);
}

/**
 * Parse free-form student input into a canonical answer.
 * Accepts integers, decimals, fractions and mixed numbers: "7", "-2", "0.75", ".5", "3/4", "1 1/2".
 * Returns null when the input is not a number, so the UI can ask again instead of guessing.
 */
export function parseAnswer(raw: string): Answer | null {
  const s = raw.trim().replace(/\u2212/g, '-').replace(/\s+/g, ' ');
  if (!s) return null;
  let m = s.match(/^(-?)(\d+) (\d+)\/(\d+)$/); // mixed number
  if (m) {
    const [, sign, w, n, d] = m;
    if (Number(d) === 0) return null;
    const v = add(q(Number(w)), q(Number(n), Number(d)));
    return toAnswer(sign ? q(-v.n, v.d) : v);
  }
  m = s.match(/^(-?\d+)\s?\/\s?(-?\d+)$/);
  if (m) return Number(m[2]) === 0 ? null : toAnswer(q(Number(m[1]), Number(m[2])));
  if (/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return toAnswer(fromDecimalString(s.startsWith('.') ? '0' + s : s.replace(/^-\./, '-0.')));
  return null;
}
