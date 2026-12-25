import { expect, test, type Page } from '@playwright/test';

/** Any console error, page error or failed request fails the test that caused it. */
test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') throw new Error(`console: ${m.text()} ${m.location().url}`); });
});

const frac = (s: string) => s.split('/').map(Number);
/** Reads the fraction question from its accessible names: "1 over 2 + 1 over 3 = ?" */
async function readFractions(page: Page) {
  const names = await page.getByTestId('question').getByRole('img').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!));
  const [[a, b], [c, d]] = names.map((n) => frac(n.replace(' over ', '/')));
  const op = (await page.getByTestId('question').innerText()).includes('−') ? '-' : '+';
  return { a, b, c, d, op };
}
const right = ({ a, b, c, d, op }: Awaited<ReturnType<typeof readFractions>>) => `${op === '+' ? a * d + c * b : a * d - c * b}/${b * d}`;
const addsAcross = (q: Awaited<ReturnType<typeof readFractions>>) =>
  q.op === '+' ? `${q.a + q.c}/${q.b + q.d}` : q.b === q.d ? right(q) : `${Math.abs(q.a - q.c)}/${Math.abs(q.b - q.d)}`;

async function answerAll(page: Page, rule: (q: Awaited<ReturnType<typeof readFractions>>) => string, onSealed?: () => Promise<void>) {
  for (let i = 0; i < 20; i++) {
    if (await page.getByTestId('result').isVisible()) return;
    const input = page.getByRole('textbox', { name: 'Your answer' });
    await expect(input).toBeEnabled();
    const progress = await page.getByTestId('progress').innerText();
    const answer = rule(await readFractions(page));
    if (await page.getByTestId('prediction-sealed').isVisible()) await onSealed?.();
    await input.fill(answer);
    await input.press('Enter');
    const next = page.getByRole('button', { name: /Next question|See the result/ });
    // After an answer: a reveal, the next question, or the result.
    await expect.poll(async () => (await next.isVisible()) || (await page.getByTestId('result').isVisible()) || (await page.getByTestId('progress').innerText().catch(() => '')) !== progress).toBe(true);
    if (await next.isVisible()) await next.click();
  }
}

test('demo: a sealed fingerprint appears before the answer, then opens and matches', async ({ page }) => {
  await page.goto('./check?demo=asha');
  const sealed = page.getByTestId('prediction-sealed');
  await expect(sealed).toBeVisible({ timeout: 20_000 });
  await expect(sealed).toContainText(/Fingerprint [0-9a-f]{4} [0-9a-f]{4}/);
  await expect(page.getByRole('textbox')).toHaveValue('');
  await expect(page.getByTestId('prediction-open')).toContainText('exactly this wrong answer', { timeout: 15_000 });
  await expect(page.getByTestId('result')).toContainText('Adds tops and adds bottoms', { timeout: 60_000 });
});

for (const [key, state, text] of [['asha', 'diagnosed', 'Adds tops and adds bottoms'], ['ravi', 'diagnosed', 'Skips over zeros'], ['zoya', 'unmodeled', 'No rule I know explains these answers']] as const) {
  test(`demo ${key}: skip to result`, async ({ page }) => {
    await page.goto(`./check?demo=${key}`);
    await page.getByRole('button', { name: 'Skip to result' }).click();
    await expect(page.getByTestId('result')).toHaveAttribute('data-state', state);
    await expect(page.getByTestId('result')).toContainText(text);
    await expect(page.getByText('simulated student', { exact: false }).first()).toBeVisible();
  });
}

test('demo zoya: a recorded rule is tested, goes on trial and is confirmed on fresh questions', async ({ page }) => {
  await page.goto('./check?demo=zoya');
  await page.getByRole('button', { name: 'Skip to result' }).click();
  await page.getByRole('button', { name: 'Look for a new rule' }).click();
  await expect(page.getByTestId('candidates')).toContainText('Recorded from a real run on 2026-12-25 (claude-sonnet-5-6, Claude Code subagents)');
  await expect(page.getByTestId('candidates')).toContainText('Gives 4 of 4 wrong answers');
  await page.getByRole('button', { name: 'Continue the check' }).click();
  await expect(page.getByTestId('result')).toHaveAttribute('data-state', 'diagnosed', { timeout: 60_000 });
  await expect(page.getByTestId('result')).toContainText('Multiplies straight across when adding');
  await expect(page.getByTestId('result')).toContainText(/not (yet )?reviewed by a teacher/i);
});

test('typing the rule by hand reaches a diagnosis; the fingerprint verifies; reload keeps it', async ({ page }) => {
  await page.goto('./check');
  await page.getByRole('button', { name: /Adding and subtracting fractions/ }).click();
  let sealedSeen = 0;
  await answerAll(page, addsAcross, async () => { sealedSeen++; });
  expect(sealedSeen).toBeGreaterThan(0);
  await expect(page.getByTestId('result')).toContainText('Adds tops and adds bottoms');
  await page.getByText('Check the fingerprint').first().click();
  await page.getByRole('button', { name: 'Recompute it here' }).first().click();
  await expect(page.getByText('Same fingerprint')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('result')).toContainText('Adds tops and adds bottoms');
});

test('all correct ends in no misconception', async ({ page }) => {
  await page.goto('./check');
  await page.getByRole('button', { name: /Adding and subtracting fractions/ }).click();
  await answerAll(page, right);
  await expect(page.getByTestId('result')).toHaveAttribute('data-state', 'mastery');
  await expect(page.getByTestId('result')).toContainText('across all 10 question types');
});

test('bad input asks again and records nothing; reload resumes; student view hides the engine', async ({ page }) => {
  await page.goto('./check');
  await page.getByRole('button', { name: /Adding and subtracting fractions/ }).click();
  const input = page.getByRole('textbox', { name: 'Your answer' });
  for (const bad of ['abc', '', '3/0']) {
    await input.fill(bad);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText("couldn't read that as a number")).toBeVisible();
    await expect(page.getByTestId('progress')).toHaveText('Question 1');
  }
  await input.fill(right(await readFractions(page)));
  await input.press('Enter');
  await expect(page.getByTestId('progress')).toHaveText('Question 2');
  await page.reload();
  await expect(page.getByTestId('progress')).toHaveText('Question 2');
  await page.getByRole('button', { name: 'Student view' }).click();
  await expect(page.getByText("Teacher's desk")).toBeHidden();
  await expect(page.getByText(/Who is the suspect|Fingerprint/)).toHaveCount(0);
});

test('the on-screen keys can type a mixed number', async ({ page }) => {
  await page.goto('./check');
  await page.getByRole('button', { name: /Adding and subtracting fractions/ }).click();
  for (const k of ['1', 'space', '1', 'fraction bar', '2']) await page.getByRole('button', { name: k, exact: true }).click();
  await expect(page.getByRole('textbox')).toHaveValue('1 1/2');
  await page.getByRole('button', { name: 'Rub out last' }).click();
  await expect(page.getByRole('textbox')).toHaveValue('1 1/');
});
