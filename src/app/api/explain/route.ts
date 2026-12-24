import { parseAnswer, type Answer, type Item, type SkillPack } from '@/engine';
import { readRepair } from '@/server/explain';
import { BadRequest, handle, isRecord, readJson } from '@/server/http';
import { BadReply, callModelJson } from '@/server/llm';
import { PACK_BRIEFS, itemFromPrompt } from '@/server/packs';
import { asData, loadPrompt } from '@/server/prompt';
import { MAX_CODE, RuleRefused, compileRule } from '@/server/sandbox';
import { isSigned } from '@/server/sign';
import { languageFrom, listFrom, packFrom, textFrom } from '@/server/validate';

export const maxDuration = 75;

interface Input {
  pack: SkillPack;
  bug: { name: string; description: string; studentVoice: string; code: string };
  evidence: { item: Item; answer: Answer }[];
  language: string;
}

async function parse(body: Response): Promise<Input> {
  const b = await readJson(body);
  const pack = packFrom(b.packId);
  if (!isRecord(b.bug)) throw new BadRequest('bug is missing');
  const bug = {
    name: textFrom(b.bug.name, 'bug.name', 80),
    description: textFrom(b.bug.description, 'bug.description', 300),
    studentVoice: textFrom(b.bug.studentVoice, 'bug.studentVoice', 300),
    code: textFrom(b.bug.code, 'bug.code', MAX_CODE),
  };
  if (!isSigned(pack.id, bug, b.bug.sig)) throw new BadRequest('this rule was not made by this server');
  // Only real questions and numbers get through, so the evidence cannot carry a message to the model.
  const evidence = listFrom(b.evidence, 'evidence', 40).map((e) => {
    const item = isRecord(e) && typeof e.prompt === 'string' && e.prompt.length <= 100 ? itemFromPrompt(pack.id, e.prompt) : null;
    const answer = isRecord(e) && typeof e.studentAnswer === 'string' && e.studentAnswer.length <= 20 ? parseAnswer(e.studentAnswer) : null;
    if (!item) throw new BadRequest('evidence has a prompt that is not a question for this skill');
    if (answer === null) throw new BadRequest('evidence has an answer that is not a number');
    return { item, answer };
  });
  return { pack, bug, evidence, language: languageFrom(b.language) };
}

async function run({ pack, bug, evidence, language }: Input) {
  try {
    // Compiled again here: nothing is trusted because it came from our own page.
    const rule = compileRule(bug.code, pack.id);
    const prompt = loadPrompt('explain', {
      language,
      'pack.name': pack.name,
      dataSchema: PACK_BRIEFS[pack.id].schema,
      'bug.name': asData(bug.name),
      'bug.description': asData(bug.description),
      'bug.studentVoice': asData(bug.studentVoice),
      evidence: evidence.map((e) => `${asData(e.item.prompt)}   student: ${pack.display(e.item, e.answer)}`).join('\n'),
    });
    const { value } = await callModelJson({ tier: 'fast', ...prompt, maxTokens: 6000 }, (json) => readRepair(json, pack, rule, evidence.map((e) => e.item)));
    return value;
  } catch (e) {
    if (e instanceof RuleRefused) throw new BadRequest(`the rule was refused: ${e.message}`);
    if (e instanceof BadReply) return { fallback: true };
    throw e;
  }
}

export const POST = (req: Request) => handle(req, { type: 'application/json', maxBytes: 32_000, parse, run });
