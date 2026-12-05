import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  expectNoSideScroll,
  expectTouchFriendly,
  freshSuperadmin,
  latestCode,
  registerAgent,
  requestCodeFor,
  shot,
  signIn,
  uniquePhone,
} from './helpers.js';

// Sorting, the Agent choice and the total of what a search shows, on top of the search, kind of
// result and date filters that history.spec.js covers. Invoices are saved straight through the API.

const items = (page) => page.getByRole('list', { name: 'Saved invoices' }).getByRole('link');
const rows = (page) => page.getByRole('list', { name: 'Saved invoices' }).getByRole('listitem');
const button = (page, name) => page.getByRole('button', { name });

// Saved one after the other, so "newest first" has an order to show.
const SEED = [
  { debit: '1250.00', credit: '400.00', method: 'ocr' }, // Net Debit 850
  { debit: '300.00', credit: '975.50', method: 'claude' }, // Net Credit 675.50
  { debit: '500', credit: '500', method: 'manual' }, // Balanced
  { debit: '12,34,567.25', credit: '0', method: 'ocr' }, // Net Debit 12,34,567.25
];

async function seed(page, invoices) {
  const token = await page.evaluate(
    () => JSON.parse(localStorage.getItem('invoice-calculator.session')).token,
  );
  for (const body of invoices) {
    const res = await page.request.post('/api/history', {
      headers: { Authorization: `Bearer ${token}` },
      data: body,
    });
    expect(res.status()).toBe(201);
    await page.waitForTimeout(5); // a different millisecond for each, so the order is certain
  }
}

async function today(page) {
  return page.evaluate(() => {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
}

test('an agent sorts by date or by amount, and the order combines with the other filters', async ({
  page,
}) => {
  await signIn(page);
  await seed(page, SEED);
  await page.getByRole('link', { name: 'History', exact: true }).click();
  await expect(items(page)).toHaveCount(4);

  const sort = page.getByLabel('Sort by');
  await expect(sort).toHaveValue('newest');
  await expect(items(page).first()).toContainText('₹12,34,567.25'); // newest

  await sort.selectOption('oldest');
  await expect(items(page).first()).toContainText('₹850.00');
  await expect(items(page).last()).toContainText('₹12,34,567.25');

  await sort.selectOption('largest');
  await expect(items(page).first()).toContainText('₹12,34,567.25');
  await expect(items(page).nth(1)).toContainText('₹850.00');
  await expect(items(page).nth(2)).toContainText('₹675.50');
  await expect(items(page).last()).toContainText('Balanced');

  await sort.selectOption('smallest');
  await expect(items(page).first()).toContainText('Balanced');
  await expect(items(page).nth(1)).toContainText('₹675.50');
  await expect(items(page).last()).toContainText('₹12,34,567.25');
  await shot(page, 'filters-01-sorted-smallest');

  // Sort and Net Debit together: only the two net debits, largest first. The total below the
  // filters adds up just those two (and is not the agent's overall total at the top).
  await sort.selectOption('largest');
  await page.getByLabel('Show').selectOption('debit');
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).first()).toContainText('₹12,34,567.25');
  await expect(items(page).last()).toContainText('₹850.00');
  const matching = page.getByTestId('matching-totals-net');
  await expect(matching).toContainText('Net Debit');
  await expect(matching).toContainText('₹12,35,417.25');
  await expect(page.getByTestId('matching-totals-debit')).toHaveText('₹12,35,817.25');
  await expect(page.getByTestId('matching-totals-credit')).toHaveText('₹400.00');
  await expect(page.getByTestId('matching-totals-count')).toHaveText('2');
  await expect(page.getByTestId('totals-count')).toHaveText('4'); // the overall total is unchanged
  await shot(page, 'filters-02-debit-largest-total');

  // Plus a date range that holds everything, then one that holds nothing.
  const day = await today(page);
  await page.getByLabel('From').fill(day);
  await page.getByLabel('To').fill(day);
  await expect(items(page)).toHaveCount(2);
  await page.getByLabel('From').fill('2000-01-01');
  await page.getByLabel('To').fill('2000-01-02');
  await expect(page.getByTestId('history-empty')).toContainText('No saved invoices match');
  await expect(page.getByTestId('matching-totals-net')).toHaveCount(0);

  // Clear puts the order back to newest first too.
  await button(page, 'Clear search and filters').click();
  await expect(items(page)).toHaveCount(4);
  await expect(sort).toHaveValue('newest');
  await expect(page.getByTestId('matching-totals-net')).toHaveCount(0);
  await expect(items(page).first()).toContainText('₹12,34,567.25');
  await expectNoSideScroll(page);
  await expectTouchFriendly(page);
});

test('the superadmin searches one agent’s invoices or everyone’s, sorted and filtered', async ({
  page,
  browser,
}) => {
  const ashaPhone = uniquePhone();
  const raviPhone = uniquePhone();
  // Every project run shares one server, so each run's agents get names of their own.
  const asha = `Asha ${ashaPhone.slice(-5)}`;
  const ravi = `Ravi ${raviPhone.slice(-5)}`;
  await registerAgent(ashaPhone, asha);
  await registerAgent(raviPhone, ravi);

  // Each agent saves invoices in a window of their own.
  async function saveAs(agentPhone, invoices) {
    const ctx = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: test.info().project.use.viewport,
      isMobile: test.info().project.use.isMobile,
      hasTouch: test.info().project.use.hasTouch,
    });
    const agentPage = await ctx.newPage();
    await signIn(agentPage, agentPhone);
    await seed(agentPage, invoices);
    await ctx.close();
  }
  await saveAs(ashaPhone, SEED);
  await saveAs(raviPhone, [
    { debit: '99999.50', credit: '0', method: 'ocr' }, // Net Debit 99,999.50
    { debit: '10', credit: '70', method: 'manual' }, // Net Credit 60
  ]);

  const boss = freshSuperadmin();
  await page.goto('/login');
  await requestCodeFor(page, boss, { register: false });
  await page.getByLabel('6-digit code').fill(await latestCode(boss));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible();

  // The header and the Agents page both lead to the search.
  await expect(
    page.getByRole('link', { name: 'Search and filter every agent’s invoices' }),
  ).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'All invoices' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'All invoices' })).toBeFocused();

  // One agent: only their invoices, with their name on each.
  await page.getByLabel('Agent').selectOption(ashaPhone);
  await expect(rows(page)).toHaveCount(4);
  await expect(page.locator('.history-agent')).toHaveText(Array(4).fill(asha));
  await expect(page.getByTestId('matching-totals-count')).toHaveText('4');
  await expect(page.getByText(`Total of the invoices shown: ${asha}`)).toBeVisible();
  // Read only: nothing here opens or changes an agent's own entry.
  await expect(items(page)).toHaveCount(0);

  // Kind of result and order for that agent.
  await page.getByLabel('Show').selectOption('debit');
  await page.getByLabel('Sort by').selectOption('smallest');
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText('₹850.00');
  await expect(rows(page).last()).toContainText('₹12,34,567.25');
  await expect(page.getByTestId('matching-totals-net')).toContainText('₹12,35,417.25');
  await shot(page, 'filters-03-admin-one-agent');

  // Everyone, net credits only: Asha's 675.50 and Ravi's 60.00, with who saved each.
  await page.getByLabel('Agent').selectOption('');
  await page.getByLabel('Show').selectOption('credit');
  await page.getByLabel('Sort by').selectOption('largest');
  await expect(page.getByTestId('matching-totals-net')).toBeVisible();
  // Other tests share this server, so only the shape is checked: agents' names on the rows, every
  // one a net credit, and the sizes never going up.
  await expect(rows(page).first()).toContainText('Net Credit');
  const shown = await rows(page).evaluateAll((els) =>
    els.map((el) => ({
      agent: el.querySelector('.history-agent').textContent,
      label: el.querySelector('.history-label').textContent,
      size: Number(el.querySelector('.history-amount').textContent.replace(/[^\d.]/g, '')),
    })),
  );
  expect(shown.length).toBeGreaterThanOrEqual(2);
  expect(shown.every((r) => r.label.startsWith('Net Credit') && r.agent)).toBe(true);
  expect(shown.map((r) => r.size)).toEqual([...shown.map((r) => r.size)].sort((x, y) => y - x));
  expect(new Set(shown.map((r) => r.agent)).size).toBeGreaterThanOrEqual(2);
  await shot(page, 'filters-04-admin-everyone-credits');

  // Search text and a date range work here too.
  await page.getByLabel('Show').selectOption('');
  await page.getByLabel('Agent').selectOption(raviPhone);
  await page.getByLabel('Search').fill('99,999.5');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('₹99,999.50');
  await page.getByLabel('From').fill('2000-01-01');
  await page.getByLabel('To').fill('2000-01-02');
  await expect(page.getByTestId('history-empty')).toContainText('No saved invoices match');
  await button(page, 'Clear search and filters').click();
  await expect(page.getByLabel('Agent')).toHaveValue('');
  await expect(page.getByLabel('Sort by')).toHaveValue('newest');
  await expectNoSideScroll(page);
  await expectTouchFriendly(page);

  // From an agent's own page, a link opens the search on that agent.
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Agents' })
    .click();
  await page
    .getByTestId('agent')
    .filter({ hasText: raviPhone })
    .getByRole('link', { name: 'View list' })
    .click();
  await page.getByRole('link', { name: `Search and filter ${ravi}’s invoices` }).click();
  await expect(page.getByLabel('Agent')).toHaveValue(raviPhone);
  await expect(rows(page)).toHaveCount(2);
});

test('an agent cannot reach the all-invoices page or its data', async ({ page }) => {
  await signIn(page);
  await page.goto('/admin/invoices');
  await expect(page).toHaveURL(/\/$/);
  const token = await page.evaluate(
    () => JSON.parse(localStorage.getItem('invoice-calculator.session')).token,
  );
  const res = await page.request.get('/api/all-invoices', {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(403);
});

test('the new filter screens work in light and dark, with no accessibility violations', async ({
  page,
}) => {
  await signIn(page);
  await seed(page, SEED);
  await page.getByRole('link', { name: 'History', exact: true }).click();
  await page.getByLabel('Show').selectOption('debit');
  await page.getByLabel('Sort by').selectOption('largest');
  await expect(items(page)).toHaveCount(2);
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations, `${scheme} history`).toEqual([]);
    await shot(page, `filters-history-${scheme}`);
  }
});

test('the all-invoices screen has no accessibility violations in light and dark', async ({
  page,
  browser,
}) => {
  const agentPhone = uniquePhone();
  await registerAgent(agentPhone, 'Asha Rao');
  const ctx = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: test.info().project.use.viewport,
    isMobile: test.info().project.use.isMobile,
    hasTouch: test.info().project.use.hasTouch,
  });
  const agentPage = await ctx.newPage();
  await signIn(agentPage, agentPhone);
  await seed(agentPage, SEED);
  await ctx.close();

  const boss = freshSuperadmin();
  await page.goto('/login');
  await requestCodeFor(page, boss, { register: false });
  await page.getByLabel('6-digit code').fill(await latestCode(boss));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'All invoices' })
    .click();
  await page.getByLabel('Agent').selectOption(agentPhone);
  await expect(rows(page)).toHaveCount(4);
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    const result = await new AxeBuilder({ page }).analyze();
    expect(result.violations, `${scheme} all invoices`).toEqual([]);
    await shot(page, `filters-all-invoices-${scheme}`);
  }
});
