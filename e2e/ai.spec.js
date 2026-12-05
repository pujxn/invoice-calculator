import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { expectNoSideScroll, expectTouchFriendly, shot, signIn } from './helpers.js';

// The AI reader, end to end, with no key and no cost: the app server has an AI key that only
// looks set, and its real Anthropic SDK talks real HTTP to a fake Anthropic API
// (e2e/stub-anthropic.mjs, ports in playwright.config.js). Each test queues what the "AI" says.
// The queued answers are the recorded-style fixtures in server/test/fixtures/claude.
const CONTROL = 'http://127.0.0.1:4198';
const demo = (name) => fileURLToPath(new URL(`../docs/demo/${name}`, import.meta.url));
const fixture = (name) =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../server/test/fixtures/claude/${name}.json`, import.meta.url)),
      'utf8',
    ),
  );
const post = (path, body = {}) =>
  fetch(`${CONTROL}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const queue = (...replies) => post('/enqueue', { replies });
const seen = async () => (await fetch(`${CONTROL}/requests`)).json();
const errorBody = (type, message) => ({ type: 'error', error: { type, message } });

const upload = (page, file) => page.getByTestId('file-input').setInputFiles(file);
const readButton = (page) => page.getByRole('button', { name: 'Read amounts' });
const results = (page) => page.getByRole('heading', { name: 'Amounts we found' });
const debit = (page) => page.getByLabel(/^Debit/);
const credit = (page) => page.getByLabel(/^Credit/);

test.beforeEach(async () => {
  await post('/reset');
});

async function chooseAi(page) {
  await signIn(page);
  await expect(page.getByRole('radio', { name: 'AI (Claude)' })).toBeEnabled();
  await page.getByRole('radio', { name: 'AI (Claude)' }).check();
}

test('AI reads a blurry photo: each amount carries its own flag', async ({ page }) => {
  const recorded = fixture('04-demo-4-blurry-one-low');
  await queue({ body: recorded.response });
  await chooseAi(page);
  await upload(page, demo('demo-4-tricky-blurry.jpg'));
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await shot(page, 'ai-01-ready');

  const response = page.waitForResponse((r) => r.url().endsWith('/extract'));
  await readButton(page).click();
  await expect(results(page)).toBeVisible();
  const reading = await (await response).json();
  expect(reading.provider).toBe('claude');
  expect(reading.amountConfidence).toEqual({ debit: 'high', credit: 'low' });

  await expect(debit(page)).toHaveValue('248025.00');
  await expect(credit(page)).toHaveValue('91500.00');
  await expect(page.getByTestId('read-with')).toHaveText('AI (Claude)');
  await expect(page.getByTestId('debit-flag')).toHaveText('High confidence');
  await expect(page.getByTestId('credit-flag')).toHaveText('Low confidence');
  await expect(page.getByText('The AI was sure of this amount.')).toBeVisible();
  await expect(page.getByText(/last digits of the Credit amount are soft/)).toBeVisible();
  await expectNoSideScroll(page);
  await expectTouchFriendly(page);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  await shot(page, 'ai-02-result-with-flags');

  // What the fake API was asked: one call, our key as a bearer token, a picture, medium effort.
  const calls = await seen();
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({ url: '/v1/messages', effort: 'medium', hasKey: true });
  expect(calls[0].imageBytes).toBeGreaterThan(1000);

  await page.getByRole('button', { name: 'Calculate final amount' }).click();
  await expect(page.getByTestId('final')).toContainText('Net Debit');
});

test('a service that is busy: a clear message with how long to wait, then it works', async ({
  page,
}) => {
  const busy = {
    status: 429,
    headers: { 'retry-after': '1' },
    body: errorBody('rate_limit_error', 'slow down'),
  };
  await queue(busy, busy);
  await chooseAi(page);
  await upload(page, demo('demo-1-net-debit.png'));
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await readButton(page).click();
  await expect(page.getByRole('alert')).toContainText('The AI service is busy right now');
  await expect(page.getByRole('alert')).toContainText('Try again in 1 second.');
  await expectNoSideScroll(page);
  await shot(page, 'ai-03-busy');

  await queue({ body: fixture('01-demo-1-clean').response });
  await readButton(page).click();
  await expect(results(page)).toBeVisible();
  await expect(debit(page)).toHaveValue('125050.00');
  await expect(credit(page)).toHaveValue('40000.00');
});

test('a service that is too slow: gives up at the time limit and keeps the picture for a retry', async ({
  page,
}) => {
  await queue({ delayMs: 6000, body: fixture('01-demo-1-clean').response });
  await chooseAi(page);
  await upload(page, demo('demo-1-net-debit.png'));
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await readButton(page).click();
  await expect(page.getByRole('alert')).toContainText('took too long', { timeout: 10_000 });
  await expect(readButton(page)).toBeVisible();
  await expectNoSideScroll(page);
  await shot(page, 'ai-04-too-slow');
  await page.getByRole('button', { name: 'Type the amounts instead' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the amounts' })).toBeVisible();
});

test('an answer the app cannot use is never half-trusted, and the amounts can be typed', async ({
  page,
}) => {
  const prose = fixture('16-prose-instead-of-json').response;
  await queue({ body: prose });
  await chooseAi(page);
  await upload(page, demo('demo-1-net-debit.png'));
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await readButton(page).click();
  await expect(page.getByRole('alert')).toContainText('answer we could not use');
  await expect(results(page)).toHaveCount(0);
  await shot(page, 'ai-05-unusable-answer');
  await page.getByRole('button', { name: 'Type the amounts instead' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the amounts' })).toBeVisible();
});

test('an amount the AI gave with more than two decimals is kept, flagged Low and explained', async ({
  page,
}) => {
  await queue({ body: fixture('07-three-decimals-kept-but-flagged').response });
  await chooseAi(page);
  await upload(page, demo('demo-1-net-debit.png'));
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await readButton(page).click();
  await expect(results(page)).toBeVisible();
  await expect(debit(page)).toHaveValue('12.3456');
  await expect(page.getByTestId('debit-flag')).toHaveText('Low confidence');
  await expect(page.getByTestId('credit-flag')).toHaveText('High confidence');
  await expect(page.getByText(/Debit has more than two decimals/)).toBeVisible();
  await shot(page, 'ai-06-many-decimals');
});
