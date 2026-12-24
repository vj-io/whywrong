// One cell per question, the same for typed and photographed sheets.
import { readAnswer } from '@/components/AnswerInput';
import type { Answer } from '@/engine';

export const MAX_BLANKS = 4;
export interface Cell { text: string; blank: boolean; /** Read from a photo with doubt: the teacher must confirm or retype. */ check: boolean; read?: string }
export interface ScanAnswer { q: number; raw: string; canonical: string | null; confidence: 'high' | 'low' | 'unreadable' }

export const emptyCells = (k: number): Cell[] => Array.from({ length: k }, () => ({ text: '', blank: false, check: false }));

/** Cells from a /api/scan response. Anything missing or doubtful has to be checked. */
export function cellsFromScan(answers: unknown[], k: number): Cell[] {
  return Array.from({ length: k }, (_, i) => {
    const a = answers.find((x) => (x as ScanAnswer | null)?.q === i + 1) as ScanAnswer | undefined;
    const raw = typeof a?.raw === 'string' ? a.raw.slice(0, 24) : '';
    const canonical = typeof a?.canonical === 'string' ? readAnswer(a.canonical) : null;
    // Show the student's own writing when it reads to the same number.
    const text = canonical === null ? '' : readAnswer(raw) === canonical ? raw : canonical;
    return { text, blank: false, check: a?.confidence !== 'high' || canonical === null, read: raw };
  });
}

export const answersOf = (cells: Cell[]): (Answer | null)[] => cells.map((c) => (c.blank ? null : readAnswer(c.text)));

/** Why Diagnose is not yet possible, or null when it is. */
export function blocker(cells: Cell[], label: string): string | null {
  const unsure = cells.filter((c) => c.check).length;
  if (unsure) return `Check ${unsure === 1 ? '1 answer' : `${unsure} answers`} first.`;
  const missing = cells.filter((c) => !c.blank && readAnswer(c.text) === null).length;
  if (missing) return `${missing === 1 ? '1 question needs' : `${missing} questions need`} an answer or "Left blank".`;
  if (cells.filter((c) => c.blank).length > MAX_BLANKS) return `At most ${MAX_BLANKS} questions can be left blank.`;
  if (!label.trim()) return 'Add the student\'s initials or roll number.';
  return null;
}
