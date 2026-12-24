import { parseAnswer } from '@/engine';
import { BadRequest, handle, isRecord, readJson } from '@/server/http';
import { signRule } from '@/server/sign';
import { synthesizeRules, type SynthRequest } from '@/server/synthesize';
import { languageFrom, listFrom, packFrom, seedFrom } from '@/server/validate';

export const maxDuration = 75;
const POOL_SIZE = 80;

async function parse(body: Response): Promise<SynthRequest> {
  const b = await readJson(body);
  const pack = packFrom(b.packId);
  const seed = seedFrom(b.seed);
  if (b.poolSize !== POOL_SIZE) throw new BadRequest(`poolSize must be ${POOL_SIZE}`);
  languageFrom(b.language);
  const entries = listFrom(b.log, 'log', 40);
  const pool = pack.generate(seed, POOL_SIZE);
  const seen = new Set<string>();
  const log = entries.map((e) => {
    const item = isRecord(e) ? pool.find((i) => i.id === e.itemId) : undefined;
    const answer = isRecord(e) && typeof e.answer === 'string' && e.answer.length <= 20 ? parseAnswer(e.answer) : null;
    if (!item) throw new BadRequest('log has a question that is not in this check');
    if (seen.has(item.id)) throw new BadRequest('log has the same question twice');
    if (answer === null) throw new BadRequest('log has an answer that is not a number');
    seen.add(item.id);
    return { item, answer };
  });
  return { pack, pool, log };
}

async function run(input: SynthRequest) {
  const res = await synthesizeRules(input);
  return { ...res, candidates: res.candidates.map((c) => (c.fit.accepted ? { ...c, sig: signRule(input.pack.id, c) } : c)) };
}

export const POST = (req: Request) => handle(req, { type: 'application/json', maxBytes: 16_000, parse, run });
