// A signature on every rule /api/synthesize hands out. /api/explain only writes about rules that carry one, so
// nobody can send their own text there and use this deployment's model calls as a free chatbot.
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SignedText { name: string; description: string; studentVoice: string; code: string }

// Derived from the provider key: secret, the same on every server instance, and nothing extra to configure.
const secret = () => `whywrong rule v1|${process.env.ANTHROPIC_API_KEY || process.env.GEMINI_API_KEY}`;

// Trimmed, because the check on the way back in trims too.
export const signRule = (packId: string, { name, description, studentVoice, code }: SignedText) =>
  createHmac('sha256', secret()).update(JSON.stringify([packId, name, description, studentVoice, code].map((s) => s.trim()))).digest('hex');

export function isSigned(packId: string, rule: SignedText, sig: unknown): boolean {
  const good = Buffer.from(signRule(packId, rule));
  const given = Buffer.from(typeof sig === 'string' ? sig : '');
  return given.length === good.length && timingSafeEqual(given, good);
}
