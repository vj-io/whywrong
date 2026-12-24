// The shape /api/synthesize returns, shared by the route, the demo recording and the result screen.
import type { SynthRule } from './tableBug';

export interface Fit { wrongTotal: number; reproduced: number; contradicted: number; accepted: boolean }
export interface Candidate extends Omit<SynthRule, 'table' | 'code'> {
  code: string;
  /** Set when the rule was refused before running (it broke the sandbox's rules). */
  rejected?: string;
  fit: Fit;
  /** Only for accepted candidates. */
  table?: SynthRule['table'];
}
export interface SynthResponse { candidates: Candidate[]; tried: number; model: string; ms: number }
/** A real response saved for the auto-played demo. */
export interface RecordedSynth extends SynthResponse { recordedOn: string; via: string }
