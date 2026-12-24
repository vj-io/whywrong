// One way to call a language model. Claude when ANTHROPIC_API_KEY is set, else Gemini, else nothing.
import Anthropic from '@anthropic-ai/sdk';
import { countRetry } from './ratelimit.ts';

export type Provider = 'anthropic' | 'gemini' | 'none';
export const provider = (): Provider => (process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.GEMINI_API_KEY ? 'gemini' : 'none');

export type Tier = 'smart' | 'fast';
export interface ModelCall {
  tier: Tier;
  system: string;
  user: string;
  image?: { mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; base64: string };
  /** Includes the model's thinking. */
  maxTokens: number;
}
export interface ModelReply { text: string; model: string }
/** Tests and the evaluation pass their own. */
export type ModelFn = (call: ModelCall) => Promise<ModelReply>;

/** The provider failed or refused. The message never holds provider text, which could include request details. */
export class LlmError extends Error {}
/** The model answered, twice, with something that cannot be used. */
export class BadReply extends LlmError {}

// Gemini ids checked on 2026-12-24 at ai.google.dev/gemini-api/docs/models. Both have a free tier; the newer Gemini 4 models are paid only.
const DEFAULTS = {
  anthropic: { smart: 'claude-sonnet-5-6', fast: 'claude-haiku-5-5' },
  gemini: { smart: 'gemini-3.8-flash', fast: 'gemini-3.5-flash-lite' },
};
const override = (tier: Tier) => process.env[tier === 'smart' ? 'LLM_MODEL_SMART' : 'LLM_MODEL_FAST'] || undefined;
export const modelFor = (tier: Tier, via: 'anthropic' | 'gemini' = 'anthropic') => override(tier) ?? DEFAULTS[via][tier];

const TIMEOUT_MS = 30_000;
/** Keeps a reply inside the timeout: these models think before they answer. Every reply is checked by running it. */
export const EFFORT = 'low';

async function anthropic({ tier, system, user, image, maxTokens }: ModelCall, signal: AbortSignal): Promise<ModelReply> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1 });
  const res = await client.messages.create({
    model: modelFor(tier),
    max_tokens: maxTokens,
    system,
    // Not every model someone may choose accepts an effort level.
    ...(override(tier) ? {} : { output_config: { effort: EFFORT } }),
    messages: [{
      role: 'user',
      content: [
        ...(image ? [{ type: 'image' as const, source: { type: 'base64' as const, media_type: image.mediaType, data: image.base64 } }] : []),
        { type: 'text' as const, text: user },
      ],
    }],
  }, { signal });
  return { text: res.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), model: res.model };
}

async function gemini({ tier, system, user, image, maxTokens }: ModelCall, signal: AbortSignal): Promise<ModelReply> {
  const model = modelFor(tier, 'gemini');
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [...(image ? [{ inlineData: { mimeType: image.mediaType, data: image.base64 } }] : []), { text: user }] }],
      generationConfig: {
        maxOutputTokens: maxTokens, responseMimeType: 'application/json',
        ...(override(tier) ? {} : { thinkingConfig: { thinkingLevel: EFFORT } }),
      },
    }),
  });
  if (!res.ok) throw new LlmError(`gemini answered ${res.status}`);
  const data = await res.json() as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  return { text: (data.candidates?.[0]?.content?.parts ?? []).map((p) => (p.thought ? '' : p.text ?? '')).join(''), model };
}

/** One call. The whole call, the SDK's own retry included, ends after 30 seconds. */
export const callModel: ModelFn = async (call) => {
  const via = provider();
  if (via === 'none') throw new LlmError('no provider');
  try {
    return await (via === 'anthropic' ? anthropic : gemini)(call, AbortSignal.timeout(TIMEOUT_MS));
  } catch (e) {
    if (e instanceof LlmError) throw e;
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    throw new LlmError(`${via} ${status ? `answered ${status}` : 'did not answer'}`);
  }
};

/** The first balanced JSON object in a reply that may also hold prose or a code fence. Gives up after 20 places it could start. */
export function extractJson(text: string): Record<string, unknown> | null {
  for (let start = text.indexOf('{'), tries = 0; start >= 0 && tries < 20; tries++, start = text.indexOf('{', start + 1)) {
    let depth = 0, inString = false;
    for (let i = start; i < text.length; i++) {
      const c = text[i];
      if (inString) { if (c === '\\') i++; else if (c === '"') inString = false; continue; }
      if (c === '"') inString = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try { return JSON.parse(text.slice(start, i + 1)); } catch { break; }
      }
    }
  }
  return null;
}

/**
 * Ask for a JSON object. `read` turns it into what the caller needs, or returns a string saying what is wrong;
 * the model gets one more try with that message.
 */
export async function callModelJson<T extends object>(call: ModelCall, read: (json: Record<string, unknown>) => T | string, ask: ModelFn = callModel): Promise<{ value: T; model: string }> {
  let problem = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) countRetry();
    const { text, model } = await ask(attempt ? { ...call, user: `${call.user}\n\n${problem}` } : call);
    const json = extractJson(text);
    const value = json ? read(json) : 'Your last reply was not valid JSON. Reply with only the JSON object, and nothing before or after it.';
    if (typeof value !== 'string') return { value, model };
    problem = value;
  }
  throw new BadReply('the reply could not be used');
}
