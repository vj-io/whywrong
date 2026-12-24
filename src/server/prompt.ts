// Reads a prompt file and fills its placeholders.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SECTIONS = /\n## System\n([\s\S]*?)\n## User\n([\s\S]*?)(?:\n## Server-side|$)/;

export function loadPrompt(name: 'synthesize' | 'scan' | 'explain', values: Record<string, string>): { system: string; user: string } {
  const m = readFileSync(join(process.cwd(), 'src/server/prompts', `${name}.md`), 'utf8').match(SECTIONS);
  if (!m) throw new Error(`prompt ${name} has no System and User sections`);
  // One pass with a function: a value can hold "$&" or "{{…}}" without being expanded again.
  const fill = (text: string) => text.replace(/\{\{([\w.]+)\}\}/g, (_, key: string) => {
    if (!Object.hasOwn(values, key)) throw new Error(`prompt ${name} needs ${key}`);
    return values[key];
  }).trim();
  return { system: fill(m[1]), user: fill(m[2]) };
}

/** Text that did not come from us: it cannot close the data block it sits in or start a new line. */
export const asData = (s: string) => s.replace(/\s+/g, ' ').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
