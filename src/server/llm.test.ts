import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BadReply, LlmError, callModel, callModelJson, extractJson } from './llm';
import type { ModelFn } from './llm';
import { clientIp, network, countRetry, resetLimits, take } from './ratelimit';

const call = { tier: 'smart', system: 'be brief', user: 'hello', maxTokens: 100 } as const;
const image = { mediaType: 'image/png', base64: 'AAAA' } as const;

beforeEach(() => {
  resetLimits();
  for (const k of ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'LLM_MODEL_SMART', 'LLM_MODEL_FAST', 'LLM_PER_IP_CAP', 'LLM_DAILY_CALL_CAP', 'VERCEL']) vi.stubEnv(k, '');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const stubFetch = (...replies: (() => Response)[]) => {
  const f = vi.fn<(url: string | URL | Request, init?: RequestInit) => Promise<Response>>(async () => (replies.length > 1 ? replies.shift()! : replies[0])());
  vi.stubGlobal('fetch', f);
  return f;
};

describe('extractJson', () => {
  it('finds the first whole object in prose, fences and code strings', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('Sure!\n```json\n{"a":{"b":2}}\n```\nDone {x}')).toEqual({ a: { b: 2 } });
    expect(extractJson('Use {this}: {"code":"if (x) { return \\"}\\"; }"} ok')).toEqual({ code: 'if (x) { return "}"; }' });
    for (const bad of ['', 'no json', '{"a":', '[1]', '{a:1}']) expect(extractJson(bad), bad).toBeNull();
  });
});

describe('callModelJson', () => {
  const asks = (...texts: string[]) => vi.fn<ModelFn>(async () => ({ text: texts.shift()!, model: 'm' }));
  it('asks once more for valid JSON, then gives up cleanly', async () => {
    const good = asks('nonsense', 'here: {"a":1}');
    expect(await callModelJson(call, (j) => j, good)).toEqual({ value: { a: 1 }, model: 'm' });
    expect(good.mock.calls[1][0].user).toMatch(/^hello\n\n.*not valid JSON/);
    const bad = asks('nonsense', 'still nonsense', '{"a":1}');
    await expect(callModelJson(call, (j) => j, bad)).rejects.toThrow(BadReply);
    expect(bad).toHaveBeenCalledTimes(2);
  });
  it('passes on what the caller found wrong', async () => {
    const ask = asks('{"n":1}', '{"n":2}');
    expect((await callModelJson(call, (j) => (j.n === 2 ? j : 'n must be 2'), ask)).value).toEqual({ n: 2 });
    expect(ask.mock.calls[1][0].user).toContain('n must be 2');
  });
});

describe('callModel', () => {
  it('calls Claude first, with the default model, and skips thinking blocks', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key'); vi.stubEnv('GEMINI_API_KEY', 'other-key');
    const f = stubFetch(() => Response.json({ id: 'x', type: 'message', role: 'assistant', model: 'claude-sonnet-5-6', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: 'hi' }], stop_reason: 'end_turn', usage: {} }));
    expect(await callModel({ ...call, image })).toEqual({ text: 'hi', model: 'claude-sonnet-5-6' });
    expect(String(f.mock.calls[0][0])).toContain('api.anthropic.com');
    const body = JSON.parse(String(f.mock.calls[0][1]!.body));
    expect(body).toMatchObject({ model: 'claude-sonnet-5-6', max_tokens: 100, system: 'be brief', output_config: { effort: 'low' } });
    expect(body.messages[0].content.map((c: { type: string }) => c.type)).toEqual(['image', 'text']);
  });

  it('calls Gemini with the key in a header, never in the address', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'secret-key'); vi.stubEnv('LLM_MODEL_FAST', 'my-model');
    const f = stubFetch(() => Response.json({ candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: 'hi' }] } }] }));
    expect(await callModel({ ...call, tier: 'fast', image })).toEqual({ text: 'hi', model: 'my-model' });
    const [url, init] = f.mock.calls[0];
    expect(String(url)).toBe('https://generativelanguage.googleapis.com/v1beta/models/my-model:generateContent');
    expect(new Headers(init!.headers).get('x-goog-api-key')).toBe('secret-key');
    expect(JSON.parse(String(init!.body)).contents[0].parts[0]).toEqual({ inlineData: { mimeType: 'image/png', data: 'AAAA' } });
  });

  it('never passes provider text or keys on', async () => {
    for (const key of ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY']) {
      vi.stubEnv(key, 'secret-key');
      stubFetch(() => Response.json({ error: { type: 'x', message: 'bad secret-key' } }, { status: 400 }));
      const e = await callModel(call).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(LlmError);
      expect((e as Error).message).toMatch(/^(anthropic|gemini) answered 400$/);
      vi.stubGlobal('fetch', async () => { throw new Error('secret-key leaked'); });
      const down = await callModel(call).catch((x: unknown) => x);
      expect((down as Error).message).toMatch(/^(anthropic|gemini) did not answer$/);
      vi.stubEnv(key, '');
    }
    await expect(callModel(call)).rejects.toThrow('no provider');
  });

  it('gives up after 30 seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort());
    for (const key of ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY']) {
      vi.stubEnv(key, 'k');
      vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { init.signal!.throwIfAborted(); return Response.json({}); });
      await expect(callModel(call)).rejects.toThrow('did not answer');
      vi.stubEnv(key, '');
    }
    expect(timeout.mock.calls).toEqual([[30_000], [30_000]]);
    timeout.mockRestore();
  });
});

describe('a reply made to be slow', () => {
  it('is given up on quickly', () => {
    const t = performance.now();
    expect(extractJson('{'.repeat(96_000))).toBeNull();
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe('rate limits', () => {
  it('caps each address per ten minutes', () => {
    vi.stubEnv('LLM_PER_IP_CAP', '2');
    expect([take('a', 0), take('a', 1000), take('b', 1000)]).toEqual([0, 0, 0]);
    expect(take('a', 60_000)).toBe(540);
    expect(take('a', 600_000)).toBe(0);
  });
  it('caps the day, retries included', () => {
    vi.stubEnv('LLM_DAILY_CALL_CAP', '3');
    const t = Date.now();
    take('a', t); take('b', t); countRetry(t);
    expect(take('c', t)).toBe(86_400);
    expect(take('c', t + 86_400_000)).toBe(0);
  });
  it('uses the defaults when the settings are blank or wrong', () => {
    vi.stubEnv('LLM_PER_IP_CAP', 'lots');
    expect(Array.from({ length: 21 }, () => take('a', 5)).filter((w) => w === 0)).toHaveLength(20);
  });
  it('forgets the oldest address first, so the list stays bounded', () => {
    vi.stubEnv('LLM_PER_IP_CAP', '1'); vi.stubEnv('LLM_DAILY_CALL_CAP', '99999');
    for (let i = 0; i <= 5000; i++) take(`ip${i}`, 0);
    expect(take('ip1', 0)).toBeGreaterThan(0);
    expect(take('ip0', 0)).toBe(0);
  });
  it('counts a whole IPv6 /64 as one address', () => {
    for (const ip of ['2001:db8:1:1::5', '2001:0db8:0001:0001:ffff:1:2:3', '2001:db8:1:1:0:0:0:9']) expect(network(ip), ip).toBe('2001:db8:1:1::/64');
    expect(network('2001:db8:1:2::5')).not.toBe(network('2001:db8:1:1::5'));
    expect(network('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect([network('1.2.3.4'), network('shared'), network('::1')]).toEqual(['1.2.3.4', 'shared', '0:0:0:0::/64']);
  });
  it('believes the address header only on Vercel', () => {
    const req = new Request('http://x', { headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' } });
    expect(clientIp(req)).toBe('shared');
    vi.stubEnv('VERCEL', '1');
    expect(clientIp(req)).toBe('1.2.3.4');
  });
});
