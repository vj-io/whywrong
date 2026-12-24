// Small seeded PRNG (mulberry32) so item pools, simulations and evals are reproducible.
export interface Rng {
  next(): number;
  int(lo: number, hi: number): number;
  pick<T>(xs: readonly T[]): T;
  shuffle<T>(xs: readonly T[]): T[];
}

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  return {
    next,
    int,
    pick: (xs) => xs[int(0, xs.length - 1)],
    shuffle: (xs) => {
      const out = xs.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(0, i);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}

/**
 * Build a pool that is balanced across question types. `sample` proposes a random item
 * (or null), `typeOf` names its structural type; types are filled round-robin.
 */
export function balancedPool<T>(rng: Rng, n: number, types: readonly string[], sample: () => T | null, typeOf: (x: T) => string, keyOf: (x: T) => string): { value: T; type: string }[] {
  const out: { value: T; type: string }[] = [];
  const seen = new Set<string>();
  let misses = 0;
  while (out.length < n && misses < types.length * 2) {
    const target = types[(out.length + misses) % types.length];
    let found = false;
    for (let tries = 0; tries < 400 && !found; tries++) {
      const x = sample();
      if (x === null || typeOf(x) !== target || seen.has(keyOf(x))) continue;
      seen.add(keyOf(x));
      out.push({ value: x, type: target });
      found = true;
    }
    misses = found ? 0 : misses + 1;
  }
  return out;
}
