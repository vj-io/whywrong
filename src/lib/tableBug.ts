import type { Answer, Bug } from '@/engine';

/** A rule found by the language model. The browser only ever sees its predictions, never code it could run. */
export interface SynthRule {
  id: string;
  name: string;
  description: string;
  studentVoice: string;
  /** Predicted wrong answer per question id; null where the rule gives the correct answer. */
  table: Record<string, Answer | null>;
  /** Kept as text so /api/explain can re-check it in the server sandbox. Never executed in the browser. */
  code?: string;
  /** The server's signature on the rule, sent back with it to /api/explain. */
  sig?: string;
}

export function tableBug(rule: SynthRule): Bug {
  return {
    id: rule.id,
    name: rule.name,
    description: rule.description,
    studentVoice: rule.studentVoice,
    source: 'Proposed by a language model for this student. Not yet reviewed by a teacher.',
    apply: (item) => (Object.hasOwn(rule.table, item.id) ? rule.table[item.id] : null),
  };
}
