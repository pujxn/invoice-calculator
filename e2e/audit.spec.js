import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { expectNoSideScroll, shot, signIn } from './helpers.js';

// The edit history of a saved invoice: what the reader found, a correction made before saving, a
// correction made after, with the old and new amounts. The reader is the built-in mock.
const PNG = fileURLToPath(new URL('./fixtures/sample-invoice.png', import.meta.url));

const debit = (page) => page.getByLabel(/^Debit/);
const credit = (page) => page.getByLabel(/^Credit/);
const button = (page, name) => page.getByRole('button', { name });
const heading = (page, name) => page.getByRole('heading', { name });
const events = (page) => page.getByTestId('audit-event');

test('an invoice keeps a history of every change to its amounts', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('file-input').setInputFiles(PNG);
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await button(page, 'Read amounts').click();
  await expect(heading(page, 'Amounts we found')).toBeVisible();
  const readDebit = await debit(page).inputValue();
  const readCredit = await credit(page).inputValue();

  // Correct one amount before saving.
  await debit(page).fill('777');
  await button(page, 'Calculate final amount').click();
  await expect(heading(page, 'Final amount')).toBeVisible();
  const status = page.getByTestId('history-status');
  await expect(status).toContainText('Saved to your history');

  // Correct the credit after it was saved (twice, close together: one line in the history).
  await credit(page).fill('11');
  await expect(status).toContainText('Saved to your history');
  await credit(page).fill('12');
  await expect(status).toContainText('Saved to your history');
  await status.getByRole('link', { name: 'View history' }).click();

  // The list says it was edited.
  await expect(page.getByTestId('edited-flag')).toHaveCount(1);
  await shot(page, 'audit-01-list-edited');

  // The invoice shows its history.
  await page.getByRole('list', { name: 'Saved invoices' }).getByRole('link').first().click();
  await expect(heading(page, 'Saved invoice')).toBeVisible();
  await expect(heading(page, 'Edit history')).toBeVisible();
  await expect(page.getByTestId('audit-summary')).toContainText('Amounts were changed 2 times.');
  await expect(events(page)).toHaveCount(3);

  await expect(events(page).nth(0)).toContainText('Read by Demo reader');
  await expect(events(page).nth(0)).toContainText('Debit');

  await expect(events(page).nth(1)).toContainText('Corrected before saving');
  await expect(events(page).nth(1)).toContainText('by you');
  await expect(events(page).nth(1)).toContainText('₹777.00');

  await expect(events(page).nth(2)).toContainText('Changed after saving');
  await expect(events(page).nth(2)).toContainText('₹12.00');
  await expect(events(page).nth(2)).not.toContainText('₹11.00'); // merged into one line

  // The first line is exactly what was read, not what was saved.
  const read = await events(page).nth(0).innerText();
  expect(read.replace(/[^\d]/g, '')).toContain(readDebit.replace(/[^\d]/g, ''));
  expect(read.replace(/[^\d]/g, '')).toContain(readCredit.replace(/[^\d]/g, ''));

  await expectNoSideScroll(page);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  await shot(page, 'audit-02-entry-history');

  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(heading(page, 'Edit history')).toBeVisible();
  await shot(page, 'audit-03-entry-history-dark');
});

test('an invoice nobody changed says so', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('file-input').setInputFiles(PNG);
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await button(page, 'Read amounts').click();
  await expect(heading(page, 'Amounts we found')).toBeVisible();
  await button(page, 'Calculate final amount').click();
  await expect(page.getByTestId('history-status')).toContainText('Saved to your history');
  await page.getByRole('link', { name: 'History', exact: true }).click();
  await expect(page.getByTestId('edited-flag')).toHaveCount(0);
  await page.getByRole('list', { name: 'Saved invoices' }).getByRole('link').first().click();
  await expect(page.getByTestId('audit-summary')).toContainText('No amount has been changed');
  await expect(events(page)).toHaveCount(1);
});

test('an invoice typed by hand starts its history with who typed it', async ({ page }) => {
  await signIn(page);
  await page.getByTestId('file-input').setInputFiles(PNG);
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await button(page, 'Type the amounts instead').click();
  await debit(page).fill('100');
  await credit(page).fill('40.5');
  await button(page, 'Calculate final amount').click();
  await expect(page.getByTestId('history-status')).toContainText('Saved to your history');
  await page.getByRole('link', { name: 'History', exact: true }).click();
  await page.getByRole('list', { name: 'Saved invoices' }).getByRole('link').first().click();
  await expect(events(page)).toHaveCount(1);
  await expect(events(page).first()).toContainText('Amounts typed by hand');
  await expect(events(page).first()).toContainText('by you');
  await expect(events(page).first()).toContainText('₹100.00');
  await expect(events(page).first()).toContainText('₹40.50');
});
