// Sealed predictions: publish SHA-256(itemId|answer|nonce) before the student answers, open it after.
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export const makeNonce = () => hex(crypto.getRandomValues(new Uint8Array(16)));

export async function commitment(itemId: string, answer: string, nonce: string): Promise<string> {
  const data = new TextEncoder().encode(`${itemId}|${answer}|${nonce}`);
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
}

export const verifyCommitment = async (p: { itemId: string; answer: string; nonce: string; commitment: string }) =>
  (await commitment(p.itemId, p.answer, p.nonce)) === p.commitment;
