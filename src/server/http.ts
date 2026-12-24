// The steps every model route goes through, in one order.
import { LlmError, provider } from './llm.ts';
import { clientIp, knock, take } from './ratelimit.ts';

/** Something wrong with the request. The message is shown to the caller. */
export class BadRequest extends Error {}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

const BODY_MS = 10_000;

/** Reads at most `max` bytes, whatever Content-Length says, for at most ten seconds. */
async function readBody(req: Request, max: number, tooBig: string): Promise<Buffer> {
  if (Number(req.headers.get('content-length')) > max) throw new BadRequest(tooBig);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  // Cancelling ends the read; what arrived so far is then refused as incomplete.
  const timer = setTimeout(() => void reader?.cancel().catch(() => {}), BODY_MS);
  try {
    for (let r = await reader?.read(); r && !r.done; r = await reader!.read()) {
      size += r.value.length;
      if (size > max) throw new BadRequest(tooBig);
      chunks.push(r.value);
    }
  } finally {
    clearTimeout(timer);
    void reader?.cancel().catch(() => {});
  }
  return Buffer.concat(chunks);
}

interface Route<T> {
  type: 'application/json' | 'multipart/form-data';
  maxBytes: number;
  tooBig?: string;
  /** Checks the request. Runs before the caller's allowance is touched. */
  parse(body: Response): Promise<T>;
  run(input: T): Promise<unknown>;
}

export async function handle<T>(req: Request, { type, maxBytes, tooBig = 'the request is too large', parse, run }: Route<T>): Promise<Response> {
  if (provider() === 'none') return json({ error: 'llm_unavailable' }, 503);
  // A page on another site must not be able to spend this deployment's calls from a visitor's browser.
  if (req.headers.get('sec-fetch-site') === 'cross-site') return json({ error: 'forbidden' }, 403);
  const ip = clientIp(req);
  const limited = (wait: number) => json({ error: 'rate_limited' }, 429, { 'Retry-After': String(wait) });
  const early = knock(ip);
  if (early) return limited(early);
  try {
    const contentType = req.headers.get('content-type') ?? '';
    if (contentType.split(';')[0].trim().toLowerCase() !== type) throw new BadRequest(`send ${type}`);
    const body = await readBody(req, maxBytes, tooBig);
    const input = await parse(new Response(new Uint8Array(body), { headers: { 'Content-Type': contentType } }));
    const wait = take(ip);
    if (wait) return limited(wait);
    return json(await run(input));
  } catch (e) {
    if (e instanceof BadRequest) return json({ error: 'bad_request', detail: e.message }, 400);
    // Only our own fixed messages are logged: never the request, the reply or the provider's text.
    if (e instanceof LlmError) { console.error(`llm_failed: ${e.message}`); return json({ error: 'llm_failed' }, 502); }
    console.error(`server_error: ${e instanceof Error ? e.name : 'unknown'}`);
    return json({ error: 'server_error' }, 500);
  }
}

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export async function readJson(body: Response): Promise<Record<string, unknown>> {
  const value: unknown = await body.json().catch(() => null);
  if (!isRecord(value)) throw new BadRequest('the body is not a JSON object');
  return value;
}
