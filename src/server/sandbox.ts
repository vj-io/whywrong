// Runs a rule written by a language model, or sent back by a client, without trusting it.
//
// 1. The code is parsed and printed again from its syntax tree. The printer is the allowlist: it only knows
//    how to print harmless syntax, so anything else is refused, never passed through.
//    Every name the rule declares is printed with a prefix, so it can never mean a global.
// 2. The printed code runs in an empty vm context with frozen built-ins. Only strings cross the border.
// 3. Loops, function calls and everything that builds a string or array spend from a budget, because the
//    vm timeout stops a slow rule but not one that fills the memory in a few steps.
import vm from 'node:vm';
import { parse } from 'acorn';
import type { AnyNode, Expression, Pattern, VariableDeclaration } from 'acorn';
import { packById, parseAnswer } from '../engine/index.ts';
import type { Answer } from '../engine/index.ts';

export const MAX_CODE = 2000;
const MAX_DEPTH = 60;
const TIMEOUT_MS = 50;
/** Largest numerator or denominator that can be an answer in any pack, with plenty of room. */
const MAX_PART = 1_000_000;

/** The rule was refused. The message is safe to show. */
export class RuleRefused extends Error {}

export interface CompiledRule {
  /** The wrong answer the rule gives, or null when it gives none. Throws RuleRefused if it runs too long. */
  apply(data: unknown): Answer | null;
}

export const PACK_FIELDS: Record<string, string[]> = {
  fractions: ['a', 'b', 'c', 'd', 'op'],
  decimals: ['xs'],
  subtraction: ['a', 'b'],
  integers: ['x', 'y', 'op'],
  order: ['toks'],
};
const HELPERS = ['frac', 'int', 'gcd', 'lcm', 'digits', 'fromDigits', 'dec', 'num', 'evalTokens'];
const METHODS = ['length', 'map', 'filter', 'reduce', 'slice', 'reverse', 'join', 'split', 'includes', 'indexOf', 'push', 'pop', 'concat', 'every', 'some', 'flat', 'toString'];
const MATHS = ['abs', 'min', 'max', 'floor', 'ceil', 'round', 'sign', 'trunc'];
const GLOBALS = ['item', 'h', 'Math', 'Number', 'String', 'undefined'];
const BINARY = ['+', '-', '*', '/', '%', '**', '==', '!=', '===', '!==', '<', '<=', '>', '>=', '&', '|', '^', '<<', '>>', '>>>'];
const UNARY = ['+', '-', '!', '~', 'typeof'];
const ASSIGN = ['=', '+=', '-=', '*=', '/=', '%=', '**='];

/** Check the code and print it back in guarded form. Throws RuleRefused. */
function print(code: string, packId: string): string {
  let ast;
  try {
    ast = parse(code, { ecmaVersion: 2023, sourceType: 'script', allowReturnOutsideFunction: true });
  } catch { throw new RuleRefused('it is not valid JavaScript'); }

  const fields = PACK_FIELDS[packId];
  const properties = new Set(['data', ...fields, ...HELPERS, ...METHODS, ...MATHS]);
  const scopes: Set<string>[] = [];
  const isLocal = (name: string) => scopes.some((s) => s.has(name));
  const no = (what: string): never => { throw new RuleRefused(`it uses ${what}`); };

  let depth = 0;
  const scoped = <T>(names: string[], f: () => T): T => {
    scopes.push(new Set(names));
    try { return f(); } finally { scopes.pop(); }
  };
  const declare = (name: string) => {
    if (GLOBALS.includes(name)) no(`its own "${name}"`);
    scopes.at(-1)!.add(name);
    return `$_${name}`;
  };

  /** The variable an expression starts from: `a` in a[0][1]. */
  const root = (n: AnyNode): string | null => (n.type === 'MemberExpression' ? root(n.object) : n.type === 'Identifier' ? n.name : null);
  const target = (n: AnyNode): string => {
    if (n.type === 'Identifier') return isLocal(n.name) ? `$_${n.name}` : no(`an assignment to "${n.name}"`);
    if (n.type === 'MemberExpression' && n.computed && isLocal(root(n) ?? '')) return expr(n);
    return no('an assignment to something it did not declare');
  };
  const args = (list: AnyNode[]) => list.map(expr).join(', ');

  function expr(n: AnyNode): string {
    if (++depth > MAX_DEPTH) no('code that is nested too deeply');
    try { return exprInner(n); } finally { depth--; }
  }
  function exprInner(n: AnyNode): string {
    switch (n.type) {
      case 'Literal':
        if (typeof n.value === 'string') return JSON.stringify(n.value);
        if (typeof n.value === 'number' && Number.isFinite(n.value)) return `(${n.value})`;
        if (typeof n.value === 'boolean' || n.raw === 'null') return String(n.raw);
        return no('a regular expression or a very large number');
      case 'Identifier':
        if (isLocal(n.name)) return `$_${n.name}`;
        return GLOBALS.includes(n.name) ? n.name : no(`"${n.name}"`);
      case 'TemplateLiteral':
        return `$grow(\`${n.quasis.map((q, i) => q.value.raw + (i < n.expressions.length ? `\${${expr(n.expressions[i])}}` : '')).join('')}\`)`;
      case 'ArrayExpression':
        return `$grow([${n.elements.map((e) => (e ? expr(e) : no('an empty array slot'))).join(', ')}])`;
      case 'SpreadElement': return `...${expr(n.argument)}`;
      case 'UnaryExpression': return UNARY.includes(n.operator) ? `(${n.operator} ${expr(n.argument)})` : no(`"${n.operator}"`);
      case 'UpdateExpression': return n.prefix ? `(${n.operator}${target(n.argument)})` : `(${target(n.argument)}${n.operator})`;
      case 'BinaryExpression': {
        if (!BINARY.includes(n.operator)) no(`"${n.operator}"`);
        const out = `(${expr(n.left)} ${n.operator} ${expr(n.right)})`;
        return n.operator === '+' ? `$grow${out}` : out;
      }
      case 'LogicalExpression': return `(${expr(n.left)} ${n.operator} ${expr(n.right)})`;
      case 'ConditionalExpression': return `(${expr(n.test)} ? ${expr(n.consequent)} : ${expr(n.alternate)})`;
      case 'AssignmentExpression':
        if (!ASSIGN.includes(n.operator)) no(`"${n.operator}"`);
        return `$grow(${target(n.left)} ${n.operator} ${expr(n.right)})`;
      case 'CallExpression':
        return n.optional ? no('"?."') : `${expr(n.callee)}(${args(n.arguments)})`;
      case 'MemberExpression':
        if (n.optional) no('"?."');
        if (n.computed) {
          // $index throws unless the key is a number when the code runs, so no string can name a property.
          if (n.property.type === 'Literal' && typeof n.property.value !== 'number') no('a property looked up by name');
          if (n.object.type === 'Identifier' && !isLocal(n.object.name)) no(`a looked-up property of "${n.object.name}"`);
          return `${expr(n.object)}[$index(${expr(n.property)})]`;
        }
        if (n.property.type !== 'Identifier' || !properties.has(n.property.name)) return no(`".${'name' in n.property ? n.property.name : '#'}"`);
        return `${expr(n.object)}.${n.property.name}`;
      case 'ArrowFunctionExpression': {
        if (n.async) no('"async"');
        return scoped([], () => {
          const params = n.params.map((p) => (p.type === 'Identifier' ? declare(p.name) : no('a pattern as a parameter')));
          return `((${params.join(', ')}) => { $spend(1); ${n.body.type === 'BlockStatement' ? block(n.body.body) : `return ${expr(n.body)};`} })`;
        });
      }
      default: return no(`${n.type}, which is not allowed`);
    }
  }

  const isItemData = (n: Expression | null | undefined) =>
    n?.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'item'
    && n.property.type === 'Identifier' && n.property.name === 'data';

  function declaration(n: VariableDeclaration, loop = false): string {
    if (n.kind !== 'const' && n.kind !== 'let') no(`"${n.kind}"`);
    return `${n.kind} ${n.declarations.map(({ id, init }) => {
      if (loop) return id.type === 'Identifier' ? declare(id.name) : no('a pattern in a loop');
      if (id.type === 'ObjectPattern') {
        if (n.kind !== 'const' || !isItemData(init)) no('a pattern on something other than item.data');
        return `{ ${id.properties.map((p) => {
          if (p.type !== 'Property' || p.computed || p.key.type !== 'Identifier' || !fields.includes(p.key.name) || p.value.type !== 'Identifier') return no('a pattern with something other than the data fields');
          return `${p.key.name}: ${declare(p.value.name)}`;
        }).join(', ')} } = item.data`;
      }
      // Declared before the initialiser is printed so that an arrow function can call itself.
      const name = declare(simple(id));
      return init ? `${name} = ${expr(init)}` : name;
    }).join(', ')}`;
  }
  const simple = (p: Pattern): string => (p.type === 'Identifier' ? p.name : no('an array pattern'));

  const block = (body: AnyNode[]) => scoped([], () => body.map(stmt).join('\n'));
  const loopBody = (n: AnyNode) => `{ $spend(1); ${n.type === 'BlockStatement' ? block(n.body) : stmt(n)} }`;

  function stmt(n: AnyNode): string {
    if (++depth > MAX_DEPTH) no('code that is nested too deeply');
    try { return stmtInner(n); } finally { depth--; }
  }
  function stmtInner(n: AnyNode): string {
    switch (n.type) {
      case 'EmptyStatement': return ';';
      case 'BlockStatement': return `{ ${block(n.body)} }`;
      case 'VariableDeclaration': return `${declaration(n)};`;
      case 'ExpressionStatement': return `(${expr(n.expression)});`;
      case 'ReturnStatement': return n.argument ? `return ${expr(n.argument)};` : 'return null;';
      case 'IfStatement': return `if (${expr(n.test)}) { ${stmt(n.consequent)} }${n.alternate ? ` else { ${stmt(n.alternate)} }` : ''}`;
      case 'WhileStatement': return `while (${expr(n.test)}) ${loopBody(n.body)}`;
      case 'ForStatement':
        return scoped([], () => {
          const init = n.init ? (n.init.type === 'VariableDeclaration' ? declaration(n.init) : expr(n.init)) : '';
          return `for (${init}; ${n.test ? expr(n.test) : ''}; ${n.update ? expr(n.update) : ''}) ${loopBody(n.body)}`;
        });
      case 'ForOfStatement': {
        if (n.await) no('"await"');
        const over = expr(n.right);
        const { left } = n;
        if (left.type !== 'VariableDeclaration') return no('a loop over a variable it did not declare there');
        return scoped([], () => `for (${declaration(left, true)} of ${over}) ${loopBody(n.body)}`);
      }
      case 'BreakStatement':
      case 'ContinueStatement':
        return n.label ? no('a label') : n.type === 'BreakStatement' ? 'break;' : 'continue;';
      default: return no(`${n.type}, which is not allowed`);
    }
  }
  return block(ast.body);
}

// Runs inside the context before the rule. Nothing here is reachable by name from a rule: the printer
// refuses undeclared names and prefixes declared ones with "$_".
const BOOTSTRAP = `'use strict';
const { $run, $grow, $spend, $index, h } = (() => {
  const MAX_SIZE = 1000, BUDGET = 50000;
  const OVER = 'over budget';
  let left = 0;
  const { isFinite, isInteger, isSafeInteger } = Number, { isArray } = Array, { parse } = JSON, { apply } = Reflect;
  const abs = Math.abs;
  const test = RegExp.prototype.test;
  const spend = (n) => { left -= n; if (!(left >= 0)) throw OVER; };
  const grow = (v) => {
    if (typeof v === 'string' || isArray(v)) { if (v.length > MAX_SIZE) throw OVER; spend(v.length + 1); }
    return v;
  };
  const index = (k) => {
    if (typeof k !== 'number') throw 'not a number';
    return k >= 0 && k < MAX_SIZE && k % 1 === 0 ? k : -1;
  };

  // Built-in methods that can build something large pay for what they return.
  const guard = (proto, name, native = proto[name]) => {
    proto[name] = function (...args) { return grow(apply(native, this, args)); };
  };
  for (const m of ['map', 'filter', 'slice', 'reverse', 'concat', 'join']) guard(Array.prototype, m);
  for (const m of ['split', 'concat', 'slice']) guard(String.prototype, m);
  // concat copies every argument before it returns, so what goes in is paid for first.
  const { push, flat, concat } = Array.prototype;
  Array.prototype.concat = function (...args) { for (let i = 0; i < args.length; i++) spend(isArray(args[i]) ? args[i].length + 1 : 1); return apply(concat, this, args); };
  Array.prototype.push = function (...args) { const n = apply(push, this, args); if (n > MAX_SIZE) throw OVER; spend(args.length + 1); return n; };
  Array.prototype.flat = function (depth = 1) {
    let out = this;
    for (let i = 0; i < depth && i < 10; i++) out = grow(apply(flat, out, [1]));
    return out;
  };

  const gcd = (a, b) => { a = abs(a); b = abs(b); while (b) { spend(1); const t = a % b; a = b; b = t; } return a || 1; };
  const frac = (n, d) => {
    if (!isSafeInteger(n) || !isSafeInteger(d) || d === 0) return null;
    const g = d < 0 ? -gcd(n, d) : gcd(n, d);
    return d / g === 1 ? String(n / g) : n / g + '/' + d / g;
  };
  const decimal = (s) => typeof s === 'string' && s.length <= 12 && apply(test, /^-?\\d+(\\.\\d+)?$/, [s]);
  // Fractions as [n, d] pairs; the same passes as the engine's evaluator.
  const value = (toks, passes) => {
    spend(1);
    let line = [];
    for (let i = 0; i < toks.length; i++) line[i] = isArray(toks[i]) ? value(toks[i], passes) : typeof toks[i] === 'number' ? [toks[i], 1] : toks[i];
    for (let p = 0; p < passes.length; p++) {
      const next = [line[0]];
      for (let i = 1; i < line.length; i += 2) {
        spend(1);
        const op = line[i], a = next[next.length - 1], b = line[i + 1];
        if (!passes[p].includes(op)) { next[next.length] = op; next[next.length] = b; continue; }
        const r = op === '+' ? [a[0] * b[1] + b[0] * a[1], a[1] * b[1]] : op === '-' ? [a[0] * b[1] - b[0] * a[1], a[1] * b[1]]
          : op === '*' ? [a[0] * b[0], a[1] * b[1]] : [a[0] * b[1], a[1] * b[0]];
        if (r[1] === 0) throw 'divided by zero';
        next[next.length - 1] = r;
      }
      line = next;
    }
    if (line.length !== 1) throw 'operators left over';
    return line[0];
  };

  const h = {
    frac, gcd,
    int: (n) => (isSafeInteger(n) ? String(n) : null),
    lcm: (a, b) => abs(a * b) / gcd(a, b),
    digits: (n) => { const s = String(isSafeInteger(n) ? abs(n) : ''), out = []; for (let i = s.length - 1; i >= 0; i--) out[out.length] = +s[i]; return out; },
    fromDigits: (ds) => { let n = 0; for (let i = ds.length - 1; i >= 0; i--) { spend(1); n = n * 10 + ds[i]; } return n; },
    dec: (s) => {
      if (!decimal(s)) return null;
      const dot = s.indexOf('.'), places = dot < 0 ? 0 : s.length - dot - 1;
      return frac(+(dot < 0 ? s : s.slice(0, dot) + s.slice(dot + 1)), 10 ** places);
    },
    num: (s) => (decimal(s) ? +s : NaN),
    evalTokens: (toks, passes) => { const v = value(toks, passes); return frac(v[0], v[1]); },
  };

  const run = (rule, json) => {
    left = BUDGET;
    try {
      const out = rule({ data: parse(json) }, h);
      if (out === null || out === undefined) return '';
      return 'ok ' + String(out).slice(0, 60);
    } catch (e) { return e === OVER ? 'over' : ''; }
  };
  for (const C of [Object, Function, Array, String, Number, Boolean, RegExp, Error, (() => {}).constructor, (async () => {}).constructor, (function* () {}).constructor]) {
    delete C.prototype.constructor;
    Object.freeze(C.prototype);
  }
  for (const name of Object.keys(h)) Object.freeze(h[name]);
  for (const o of [h, Math, Number, String]) Object.freeze(o);
  return { $run: run, $grow: grow, $spend: spend, $index: index, h };
})();`;
const bootstrap = new vm.Script(BOOTSTRAP);

/** An empty world for one rule. Exported so the tests can check it without the printer in front. */
export function ruleContext(): vm.Context {
  const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  bootstrap.runInContext(context, { timeout: 1000 });
  return context;
}

export function compileRule(code: string, packId: string): CompiledRule {
  packById(packId);
  if (code.length > MAX_CODE) throw new RuleRefused(`it is longer than ${MAX_CODE} characters`);
  const printed = print(code, packId);
  const context = ruleContext();
  new vm.Script(`'use strict'; const $rule = (item, h) => {\n${printed}\nreturn null;\n};`).runInContext(context, { timeout: TIMEOUT_MS });

  return {
    apply(data) {
      let out: unknown;
      try {
        out = vm.runInContext(`$run($rule, ${JSON.stringify(JSON.stringify(data))})`, context, { timeout: TIMEOUT_MS });
      } catch { throw new RuleRefused('it runs for too long'); }
      if (out === 'over') throw new RuleRefused('it does too much work');
      if (typeof out !== 'string' || !out.startsWith('ok ')) return null;
      const answer = parseAnswer(out.slice(3));
      return answer?.split('/').every((p) => Number.isSafeInteger(Number(p)) && Math.abs(Number(p)) <= MAX_PART) ? answer : null;
    },
  };
}
