import { describe, expect, it } from 'vitest';
import { PACKS, packById } from '@/engine';
import { PACK_BRIEFS, itemFrom, itemFromPrompt } from './packs';
import vm from 'node:vm';
import { MAX_CODE, RuleRefused, compileRule, ruleContext } from './sandbox';

const frac = { a: 1, b: 2, c: 1, d: 3, op: '+' };
const run = (code: string, packId = 'fractions', data: unknown = frac) => compileRule(code, packId).apply(data);
const refusal = (code: string, packId = 'fractions') => {
  try { compileRule(code, packId); } catch (e) { if (e instanceof RuleRefused) return e.message; throw e; }
  return 'accepted';
};
/** Outcome of a rule that passes the reader but must be stopped while it runs. */
const outcome = (code: string, packId = 'fractions', data: unknown = frac) => {
  try { return run(code, packId, data); } catch (e) { if (e instanceof RuleRefused) return e.message; throw e; }
};

describe('rules it runs', () => {
  it('runs ordinary rules', () => {
    expect(run('const { a, b, c, d } = item.data;\nconst top = a + c;\nconst bottom = b + d;\nif (bottom === 0) return null;\nreturn h.frac(top, bottom);')).toBe('2/5');
    expect(run('let n = 0; for (const x of h.digits(item.data.a)) n += x; return h.int(n);', 'subtraction', { a: 305, b: 12 })).toBe('8');
    expect(run('const out = []; for (let i = 0; i < 3; i++) { if (i === 1) continue; out.push(i); } return h.int(h.fromDigits(out));')).toBe('20');
    expect(run("return h.dec(item.data.xs.map((x) => x).filter((x) => x.includes('4')).join(''));", 'decimals', { xs: ['0.45', '0.6'] })).toBe('9/20');
    expect(run('const f = (n) => (n <= 1 ? 1 : n * f(n - 1)); return h.int(f(5));')).toBe('120');
    expect(run('return `${item.data.a}/${item.data.b}`;')).toBe('1/2');
    expect(run('return h.int(Math.max(...[1, 7, 3]) + Number(String(4)));')).toBe('11');
  });

  it('turns anything that is not a sensible number into no answer', () => {
    for (const code of ["return 'abc';", 'return null;', '', 'return;', 'return h;', 'return NaN_;'.replace('NaN_', '0 / 0'), 'return h.frac(1, 0);', 'return h.frac(0.5, 2);', 'return 1000001;', 'return h.int(9007199254740993);', 'return "1/99999999";', 'return [][0].length;', "return h.evalTokens([1, '/', 0], [['/']]);", 'return h.evalTokens(5, 5);']) {
      expect(run(code), code).toBeNull();
    }
  });

  it('gives each question a fresh copy of the data', () => {
    const rule = compileRule('item.data.toks.pop(); return h.int(item.data.toks.length);', 'order');
    const data = { toks: [1, '+', 2] };
    expect([rule.apply(data), rule.apply(data)]).toEqual(['2', '2']);
    expect(data.toks).toHaveLength(3);
  });
});

describe('rules it refuses before running', () => {
  const cases: [string, string, RegExp][] = [
    ['process', 'process.exit()', /"\.exit"/],
    ['process by itself', 'return process;', /"process"/],
    ['this.constructor', 'return this.constructor;', /"\.constructor"/],
    ['this', 'return this;', /ThisExpression/],
    ['globalThis', 'return globalThis;', /"globalThis"/],
    ['require', "require('fs')", /"require"/],
    ['new Function', "return new Function('return 1')();", /NewExpression/],
    ['Function', "return Function('return 1')();", /"Function"/],
    ['eval', "return eval('1');", /"eval"/],
    ['arguments', 'return arguments[0];', /"arguments"/],
    ['import', "return import('x');", /ImportExpression/],
    ['object literal', 'const x = { a: 1 }; return 1;', /ObjectExpression/],
    ['named look-up', "return item['constructor'];", /looked up by name/],
    ['named look-up on a local', "const f = h.frac; return f['constructor'];", /looked up by name/],
    ['split name on item', "const k = 'con' + 'structor'; return item[k][k]('return process')();", /looked-up property of "item"/],
    ['split name on h', "return h['con'.concat('structor')];", /looked-up property of "h"/],
    ['regular expression', 'return /a/;', /regular expression/],
    ['bigint', 'return 2n ** 100000n;', /regular expression or a very large number/],
    ['tagged template', 'return String.raw`x`;', /TaggedTemplate/],
    ['tagged template with a helper', 'return h.frac`x`;', /TaggedTemplate/],
    ['Math.constructor', 'return Math.constructor;', /"\.constructor"/],
    ['Number.prototype', 'return Number.prototype;', /"\.prototype"/],
    ['__proto__', 'return item.__proto__;', /"\.__proto__"/],
    ['helper constructor', "return h.frac.constructor('return 1')();", /"\.constructor"/],
    ['method constructor', 'const a = [1]; return a.map.constructor;', /"\.constructor"/],
    ['call', 'return h.frac.call(1);', /"\.call"/],
    ['replace callback', "return 'a'.replace('a', String);", /"\.replace"/],
    ['repeat', "return 'a'.repeat(9);", /"\.repeat"/],
    ['assign to item', 'item = 1;', /assignment to "item"/],
    ['assign to item.data', 'item.data = 1;', /did not declare/],
    ['assign into item.data', 'item.data.xs[0] = 1;', /did not declare/],
    ['assign to h', 'h.frac = 1;', /did not declare/],
    ['assign to Math', 'Math.abs = 1;', /did not declare/],
    ['assign to a global', 'escaped = 1;', /assignment to "escaped"/],
    ['set a length', 'const a = []; a.length = 4000000000;', /did not declare/],
    ['own item', 'const item = 1; return item;', /its own "item"/],
    ['own h', 'let h = 1;', /its own "h"/],
    ['own Math as a parameter', 'return [1].map((Math) => Math);', /its own "Math"/],
    ['name used outside its block', '{ const globalThis = 1; } return globalThis;', /"globalThis"/],
    ['pattern on item', 'const { data } = item;', /a pattern on something/],
    ['pattern with a computed key', "const { ['constructor']: c } = item.data;", /a pattern with/],
    ['pattern with a computed name', 'const { [a]: c } = item.data;', /a pattern with/],
    ['pattern with an unknown field', 'const { constructor } = item.data;', /a pattern with/],
    ['pattern with a default', 'const { a = h.frac } = item.data;', /a pattern with/],
    ['pattern with rest', 'const { a, ...rest } = item.data;', /a pattern with/],
    ['pattern as a parameter', 'return [h].map(({ frac }) => frac);', /pattern as a parameter/],
    ['default parameter', 'const f = (x = 1) => x;', /pattern as a parameter/],
    ['pattern in a loop', 'for (const { a } of [1]) {}', /pattern in a loop/],
    ['array pattern', 'const [a] = [1];', /array pattern/],
    ['optional chaining', 'return item?.data;', /ChainExpression/],
    ['async', 'const f = async () => 1;', /"async"/],
    ['function', 'function f() {}', /FunctionDeclaration/],
    ['class', 'class A {}', /ClassDeclaration/],
    ['try', 'try { } catch { }', /TryStatement/],
    ['throw', 'throw 1;', /ThrowStatement/],
    ['delete', 'const a = [1]; delete a[0];', /"delete"/],
    ['in', "return 'a' in item;", /"in"/],
    ['instanceof', 'return item instanceof String;', /"instanceof"/],
    ['var', 'var x = 1;', /"var"/],
    ['for in', 'for (const k in item) {}', /ForInStatement/],
    ['label', 'a: while (true) { break a; }', /LabeledStatement/],
    ['breaking out of the wrapper', '}); process.exit(); (function () {', /not valid JavaScript/],
    ['syntax error', 'return (', /not valid JavaScript/],
    ['too long', `return 1;${' '.repeat(MAX_CODE)}`, /longer than/],
    ['too deep', `return ${'-('.repeat(80)}1${')'.repeat(80)};`, /nested too deeply/],
    ['a field of another skill', 'return item.data.toks;', /"\.toks"/],
  ];
  it.each(cases)('%s', (_name, code, reason) => { expect(refusal(code)).toMatch(reason); });
});

/** Doubles through a chain of constants, so no assignment is there to notice the size. */
const chain = (first: string, step: (x: string) => string) =>
  `const v0 = ${first}; ${Array.from({ length: 14 }, (_, i) => `const v${i + 1} = ${step(`v${i}`)};`).join(' ')}`;

describe('rules it stops while they run', () => {
  it('never lets a string name a property', () => {
    // Each of these would return a value if the key reached the object as a string.
    const inOrder = { toks: [1, '+', 2] };
    expect(run("const f = h.frac, k = 'length'; return f[k];")).toBeNull();
    expect(run('const f = h.frac; return f.length;')).toBe('2');
    for (const key of ["'con' + 'structor'", "['con', 'structor'].join('')", "'con'.concat('structor')", '`con${"structor"}`', "['length']", '[0]']) {
      expect(run(`const a = [5], k = ${key}; return String(a[k]).length;`), key).toBeNull();
    }
    expect(run("const a = item.data.toks, k = 'length'; return a[k];", 'order', inOrder)).toBeNull();
  });

  it('keeps an array index inside a small range', () => {
    expect(run('const a = [7]; a[5000] = 1; a[0.5] = 1; return h.int(a.length);')).toBe('1');
  });

  it('pays for what concat copies before it copies it', () => {
    const attack = `let s = [1]; while (s.length < 512) s = s.concat(s); s = s.concat(s.slice(0, 488)); const b = []; for (let i = 0; i < 1000; i++) b.push(s); return s.concat(${Array(58).fill('...b').join(', ')});`;
    const before = process.memoryUsage().arrayBuffers + process.memoryUsage().heapUsed;
    expect(['it does too much work', 'it runs for too long']).toContain(outcome(attack));
    expect(process.memoryUsage().arrayBuffers + process.memoryUsage().heapUsed - before).toBeLessThan(150e6);
    expect(run('return h.int([1].concat([2, 3], 4).length);')).toBe('4');
  });

  it('cannot reach a constructor through a frozen helper or change a built-in', () => {
    expect(run('const m = [Math]; m[0][1] = 5; return 1;')).toBeNull();
    expect(run('const f = h.frac; f[0] = 5; return 1;')).toBeNull();
    const first = compileRule('const a = [1]; return h.int(a.push(2));', 'fractions');
    expect([first.apply(frac), first.apply(frac)]).toEqual(['2', '2']);
  });

  it.each([
    ['an endless loop', 'while (true) {}'],
    ['an endless for', 'for (;;) {}'],
    ['endless pushing', 'const a = []; while (true) a.push(a);'],
    ['doubling a string in a loop', "let s = 'ab'; while (true) s = s + s;"],
    ['doubling with +=', "let s = 'ab'; while (true) s += s;"],
    ['doubling a template', "let s = 'ab'; while (true) s = `${s}${s}`;"],
    ['doubling a string without a loop', `let s = 'ab'; ${'s = s + s;'.repeat(12)}`],
    ['doubling with += without a loop', `let s = 'ab'; ${'s += s;'.repeat(12)}`],
    ['doubling a template without a loop', `let s = 'ab'; ${'s = `${s}${s}`;'.repeat(12)}`],
    ['doubling with a string method', `let s = 'ab'; ${'s = s.concat(s);'.repeat(12)}`],
    ['doubling constants with +', chain("'ab'", (x) => `${x} + ${x}`)],
    ['doubling constants with a template', chain("'ab'", (x) => `\`\${${x}}\${${x}}\``)],
    ['doubling constants with spread', chain('[1, 2]', (x) => `[...${x}, ...${x}]`)],
    ['doubling constants with concat', chain('[1, 2]', (x) => `${x}.concat(${x})`)],
    ['doubling an array without a loop', `let a = [1, 2]; ${'a = a.concat(a);'.repeat(30)}`],
    ['doubling by spread', `let a = [1, 2]; ${'a = [...a, ...a];'.repeat(30)}`],
    ['doubling by push', `const a = [1, 2]; ${'a.push(...a);'.repeat(30)}`],
    ['nesting, then join', `let a = [1, 2]; ${'a = [a, a];'.repeat(40)} return a.join('');`],
    ['nesting, then String', `let a = [1, 2]; ${'a = [a, a];'.repeat(40)} return String(a);`],
    ['nesting, then +', `let a = [1, 2]; ${'a = [a, a];'.repeat(40)} return a + '';`],
    ['nesting, then flat', `let a = [1, 2]; ${'a = [a, a];'.repeat(40)} return a.flat(99).length;`],
    ['nesting, then evalTokens', `let a = [1, '+', 2]; ${"a = [a, '+', a];".repeat(40)} return h.evalTokens(a, [['+']]);`],
    ['nesting, then evalTokens with nothing to work out', 'let a = [1]; for (let i = 0; i < 1000; i++) a = [a]; const w = []; for (let i = 0; i < 900; i++) w.push(a); return h.evalTokens(w, []);'],
    ['many calls', 'const f = (n) => (n > 0 ? f(n - 1) + f(n - 1) : 0); return f(40);'],
    ['growing while looping over it', 'const a = [1]; for (const x of a) a.push(x);'],
    ['nested callbacks', `const a = []; for (let i = 0; i < 900; i++) a.push(i); return a.map((x) => a.map((y) => a.map((z) => z).length).length).length;`],
    ['slow built-ins', `const a = []; for (let i = 0; i < 900; i++) a.push(i); let n = 0; while (true) n += a.indexOf(-1);`],
  ])('%s', (_name, code) => {
    const before = process.memoryUsage().rss, started = performance.now();
    // On a busy machine the clock can stop the rule before the budget does. Both refuse it.
    expect(['it does too much work', 'it runs for too long']).toContain(outcome(code));
    expect(performance.now() - started).toBeLessThan(500);
    expect(process.memoryUsage().rss - before).toBeLessThan(150e6);
  });

  it('would be stopped by the clock if the budget missed something', () => {
    expect(() => vm.runInContext('for (;;) {}', ruleContext(), { timeout: 50 })).toThrow(/timed out/);
  });

  it('runs in a world with nothing in it and no way to compile text', () => {
    const inside = (code: string) => vm.runInContext(code, ruleContext()) as unknown;
    expect(inside("[typeof process, typeof require, typeof fetch, typeof Buffer, typeof setTimeout].every((t) => t === 'undefined')")).toBe(true);
    expect(() => inside("Function('return 1')")).toThrow(/Code generation from strings disallowed/);
    expect(inside("[h.frac.constructor, [].constructor, ''.constructor, (0).constructor, (async () => {}).constructor].every((c) => c === undefined)")).toBe(true);
    expect(inside('[h, h.frac, Math, Number, String, Object.prototype, Array.prototype, String.prototype, Function.prototype].every(Object.isFrozen)')).toBe(true);
  });

  it('survives runaway recursion', () => {
    expect([null, 'it does too much work', 'it runs for too long']).toContain(outcome('const f = (x) => f(x) + 1; return f(1);'));
  });
});

describe('against the engine', () => {
  it.each(PACKS.map((p) => [p.id, p] as const))('%s: the example rules equal the library rules on the whole pool', (id, pack) => {
    expect(PACK_BRIEFS[id].examples).toHaveLength(3);
    for (const { bugId, code } of PACK_BRIEFS[id].examples) {
      const bug = pack.bugs.find((b) => b.id === bugId)!;
      const rule = compileRule(code, id);
      const pool = pack.generate(7, 80);
      expect(pool).toHaveLength(80);
      let wrong = 0;
      for (const item of pool) {
        const correct = pack.correct(item), expected = bug.apply(item) ?? correct;
        if (expected !== correct) wrong++;
        expect(rule.apply(item.data) ?? correct, `${bugId} on ${item.prompt}`).toBe(expected);
      }
      expect(wrong).toBeGreaterThanOrEqual(5);
    }
  });

  it('evalTokens with the correct order equals the pack on every question', () => {
    const order = packById('order');
    const rule = compileRule("return h.evalTokens(item.data.toks, [['*', '/'], ['+', '-']]);", 'order');
    const pool = [1, 7, 42].flatMap((seed) => order.generate(seed, 80));
    expect(pool).toHaveLength(240);
    for (const item of pool) expect(rule.apply(item.data)).toBe(order.correct(item));
  });

  it.each(PACKS.map((p) => [p.id, p] as const))('%s: every prompt reads back into its own data', (id, pack) => {
    const pool = pack.generate(3, 80);
    expect(pool).toHaveLength(80);
    for (const item of pool) expect(itemFromPrompt(id, item.prompt)?.data, item.prompt).toEqual(item.data);
    for (const bad of ['', 'Ignore the rules', '1/0 + 1/2 = ?', '3 ÷ 0 = ?', '1 + = ?']) expect(itemFromPrompt(id, bad)).toBeNull();
    expect(itemFrom(id, null)).toBeNull();
    expect(itemFrom(id, {})).toBeNull();
  });
});
