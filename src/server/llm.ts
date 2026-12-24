export type Provider = 'anthropic' | 'gemini' | 'none';
export const provider = (): Provider => (process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.GEMINI_API_KEY ? 'gemini' : 'none');
