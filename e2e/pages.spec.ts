import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Any console error or page error fails the test that caused it. */
test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') throw new Error(`console: ${m.text()} ${m.location().url}`); });
});

/** WCAG A and AA rules, and nothing wider than the screen. */
async function sound(page: Page) {
  // Colour is measured on settled pixels, not halfway through a transition.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
}

for (const path of ['/', '/check', '/worksheet', '/scan', '/class', '/repair', '/evidence']) {
  test(`${path} is accessible and fits the screen`, async ({ page }) => {
    await page.goto(`.${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await sound(page);
  });
}

test('landing: the sealed example opens, and the main button starts the demo', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Let the student answer' }).click();
  await expect(page.getByText('exactly this wrong answer')).toBeVisible();
  await sound(page);
  await page.getByTestId('primary').click();
  await expect(page).toHaveURL(/\/check\/?\?.*demo=asha/);
  await expect(page.getByText('Asha is a simulated student.')).toBeVisible();
});

const toFraction = (names: string[]) => names.map((n) => n.split(' over ').map(Number));
/** Answers the three re-test questions; `right` chooses a correct answer or the old rule's. */
async function retest(page: Page, right: boolean) {
  for (let i = 1; i <= 3; i++) {
    await expect(page.getByText(`Question ${i} of 3`)).toBeVisible();
    const q = page.getByTestId('question');
    const [[a, b], [c, d]] = toFraction(await q.getByRole('img').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!)));
    const plus = !(await q.innerText()).includes('−');
    const n = right ? (plus ? a * d + c * b : a * d - c * b) : plus ? a + c : Math.abs(a - c);
    const m = right ? b * d : plus ? b + d : Math.abs(b - d);
    await page.getByRole('textbox', { name: 'Your answer' }).fill(`${n}/${m}`);
    await page.getByRole('textbox', { name: 'Your answer' }).press('Enter');
  }
}

for (const [right, result] of [[true, 'repaired_for_now'], [false, 'still_there']] as const) {
  test(`repair, re-test answered ${right ? 'correctly' : 'with the old rule'}: ${result}`, async ({ page }) => {
    await page.goto('./check?demo=asha');
    await page.getByRole('button', { name: 'Skip to result' }).click();
    await expect(page.getByTestId('result')).toBeVisible();
    await sound(page);
    await page.getByTestId('result').getByRole('link', { name: /repair/i }).or(page.getByRole('link', { name: /start the repair/i })).first().click();
    await expect(page.getByRole('heading', { name: "Here's what you've been doing." })).toBeVisible();
    await sound(page);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByText('Does that seem right?')).toBeVisible();
    await sound(page);
    await page.getByRole('button', { name: 'No', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Here is the idea.' })).toBeVisible();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await retest(page, right);
    await expect(page.getByTestId('retest-result')).toHaveAttribute('data-result', result);
    await sound(page);
  });
}

test('paper: print a sheet, type the answers, get the rule, see the student in the class', async ({ page }) => {
  await page.goto('./worksheet');
  await expect(page.getByTestId('sheet').getByRole('listitem')).toHaveCount(10);
  await page.getByRole('link', { name: 'I have completed sheets' }).click();
  await expect(page.getByLabel('Sheet code')).toHaveValue('WW-FRAC-1');
  const rows = page.getByTestId('row');
  await expect(rows).toHaveCount(10);
  const diagnose = page.getByRole('button', { name: 'Diagnose' });
  await expect(diagnose).toBeDisabled();
  for (let i = 0; i < 10; i++) {
    const [[a, b], [c, d]] = toFraction(await rows.nth(i).getByRole('img').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!)));
    const plus = !(await rows.nth(i).innerText()).includes('−');
    await rows.nth(i).getByRole('textbox').fill(plus ? `${a + c}/${b + d}` : b === d ? `${a - c}/${b}` : `${Math.abs(a - c)}/${Math.abs(b - d)}`);
  }
  await page.getByLabel('Student').fill('R7');
  await sound(page);
  await diagnose.click();
  await expect(page.getByTestId('outcome')).toContainText('Adds tops and adds bottoms');
  await page.getByRole('link', { name: 'See the class' }).click();
  await expect(page.getByTestId('map-row')).toContainText('R7');
});

test('a sealed prediction on the check page is accessible', async ({ page }) => {
  await page.goto('./check?demo=asha');
  await expect(page.getByTestId('prediction-sealed')).toBeVisible({ timeout: 20_000 });
  await sound(page);
});

test('class: the sample is labelled as simulated, groups appear, and clearing removes everything', async ({ page }) => {
  await page.goto('./class');
  await page.getByRole('button', { name: 'Load a sample class' }).click();
  await expect(page.getByTestId('summary')).toContainText('30 students checked');
  await expect(page.getByText('This class includes simulated students')).toBeVisible();
  expect(await page.getByTestId('group').count()).toBeGreaterThan(3);
  await sound(page);
  await page.getByRole('button', { name: 'Load a sample class' }).click();
  await expect(page.getByTestId('summary')).toContainText('30 students checked');
  await page.getByRole('button', { name: 'Clear all data' }).click();
  await page.getByRole('button', { name: 'Clear everything' }).click();
  await expect(page.getByText('No students yet.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('No students yet.')).toBeVisible();
});

test('the worksheet prints on one page', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium' || info.project.name !== 'desktop');
  for (const pack of ['fractions', 'decimals', 'subtraction', 'integers', 'order']) {
    await page.goto('./worksheet');
    await page.getByLabel('Skill').selectOption(pack);
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
    expect(pdf.match(/\/Type\s*\/Page\b/g), pack).toHaveLength(1);
  }
});

test('security headers are set', async ({ request }) => {
  test.skip(Boolean(process.env.PAGES), 'GitHub Pages cannot send them');
  const h = (await request.get('./')).headers();
  expect(h['content-security-policy']).toContain("default-src 'self'");
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['x-powered-by']).toBeUndefined();
});

test('"See a sample class" opens with the class loaded, once', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'See a sample class' }).click();
  await expect(page.getByTestId('summary')).toContainText('30 students checked');
  await expect(page).toHaveURL(/\/class\/?$/);
});

test('every column of the evidence table is on screen', async ({ page }) => {
  await page.goto('./check?demo=asha');
  await page.getByRole('button', { name: 'Skip to result' }).click();
  const width = page.viewportSize()!.width;
  for (const text of ['Predicted in advance', 'Rule gives this exact answer']) {
    const box = (await page.getByText(text).first().boundingBox())!;
    expect(box.x, text).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, text).toBeLessThanOrEqual(width);
  }
  // A fraction is a small stack of two numbers, never stretched across the row.
  const widths = await page.locator('table [role=img]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  expect(widths.length).toBeGreaterThan(5);
  expect(Math.max(...widths)).toBeLessThan(60);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});

test('paper: two wrong answers that fit no rule are not called secure', async ({ page }) => {
  await page.goto('./scan?code=WW-SUB-1');
  const rows = page.getByTestId('row');
  await expect(rows).toHaveCount(10);
  for (let i = 0; i < 10; i++) {
    const [a, b] = (await rows.nth(i).innerText()).replace(/^\s*\d+\.\s*/, '').match(/\d+/g)!.map(Number);
    await rows.nth(i).getByRole('textbox').fill(i === 1 || i === 8 ? '999' : String(a - b));
  }
  await page.getByLabel('Student').fill('R9');
  await page.getByRole('button', { name: 'Diagnose' }).click();
  await expect(page.getByTestId('outcome')).toContainText('Needs a closer look');
});
