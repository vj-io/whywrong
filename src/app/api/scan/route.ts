import { parseAnswer, type SkillPack } from '@/engine';
import { WORKSHEET_SIZE, worksheetItems } from '@/lib/worksheet';
import { BadRequest, handle, isRecord } from '@/server/http';
import { BadReply, callModelJson, type ModelCall } from '@/server/llm';
import { asData, loadPrompt } from '@/server/prompt';
import { packFrom, seedFrom } from '@/server/validate';

export const maxDuration = 75;
// Vercel refuses request bodies over 4.5 MB, so the page shrinks photos before sending them.
const MAX_IMAGE = 4 * 1024 * 1024;
const TOO_BIG = 'the image must be 4 MB or smaller';

type Image = NonNullable<ModelCall['image']>;
type Confidence = 'high' | 'low' | 'unreadable';
interface Cell { q: number; raw: string; canonical: string | null; confidence: Confidence }
interface Input { pack: SkillPack; seed: number; image: Image }

/** What the bytes are, whatever the file claims to be. */
function imageType(b: Buffer): Image['mediaType'] | null {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function parse(body: Response): Promise<Input> {
  const form = await body.formData().catch(() => { throw new BadRequest('the form could not be read'); });
  const pack = packFrom(form.get('packId'));
  const seed = seedFrom(Number(form.get('seed')));
  if (Number(form.get('k') ?? WORKSHEET_SIZE) !== WORKSHEET_SIZE) throw new BadRequest(`k must be ${WORKSHEET_SIZE}`);
  const file = form.get('image');
  if (!(file instanceof File)) throw new BadRequest('image is missing');
  if (file.size > MAX_IMAGE) throw new BadRequest(TOO_BIG);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mediaType = imageType(bytes);
  if (!mediaType) throw new BadRequest('the image must be a JPEG, PNG or WebP');
  return { pack, seed, image: { mediaType, base64: bytes.toString('base64') } };
}

const unreadable = (q: number): Cell => ({ q, raw: '', canonical: null, confidence: 'unreadable' });

async function run({ pack, seed, image }: Input) {
  const items = worksheetItems(pack, seed);
  const cell = (entry: Record<string, unknown>, i: number): Cell => {
    const raw = typeof entry.raw === 'string' ? entry.raw.trim() : '';
    const canonical = raw.length <= 20 ? parseAnswer(raw) : null;
    // Anything that is not a number is dropped, so text on the page can never travel further.
    if (canonical === null || entry.confidence === 'unreadable') return unreadable(i + 1);
    const { xs } = items[i].data as { xs?: string[] };
    const offered = !xs || xs.some((x) => parseAnswer(x) === canonical);
    return { q: i + 1, raw, canonical, confidence: entry.confidence === 'high' && offered ? 'high' : 'low' };
  };
  const prompt = loadPrompt('scan', { questions: items.map((it, i) => `${i + 1}. ${asData(it.prompt)}`).join('\n'), count: String(items.length) });
  try {
    const { value } = await callModelJson({ tier: 'smart', ...prompt, image, maxTokens: 6000 }, ({ label, answers }) => {
      const list = Array.isArray(answers) ? answers.filter(isRecord) : [];
      const inOrder = items.map((_, i) => list.find((a) => a.q === i + 1));
      if (list.length !== items.length || inOrder.includes(undefined)) return `"answers" must have exactly ${items.length} entries, numbered 1 to ${items.length}. Reply with only the JSON object.`;
      return {
        label: (typeof label === 'string' && label.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 40)) || null,
        answers: inOrder.map((a, i) => cell(a!, i)),
      };
    });
    return value;
  } catch (e) {
    // The teacher can still type the answers.
    if (e instanceof BadReply) return { label: null, answers: items.map((_, i) => unreadable(i + 1)) };
    throw e;
  }
}

export const POST = (req: Request) => handle(req, { type: 'multipart/form-data', maxBytes: MAX_IMAGE + 10_000, tooBig: TOO_BIG, parse, run });
