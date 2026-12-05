import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import {
  expectNoSideScroll,
  expectTouchFriendly,
  freshSuperadmin,
  latestCode,
  registerAgent,
  requestCodeFor,
  shot,
  uniquePhone,
} from './helpers.js';

const PNG = fileURLToPath(new URL('./fixtures/sample-invoice.png', import.meta.url));

async function signInAs(page, phone) {
  await page.goto('/login');
  await requestCodeFor(page, phone, { register: false });
  await page.getByLabel('6-digit code').fill(await latestCode(phone));
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function signOut(page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

// Reads the picture with the demo reader, types the two amounts and works out the final amount,
// which saves the invoice to the agent's history.
async function saveInvoice(page, { debit, credit }) {
  await page.getByTestId('file-input').setInputFiles(PNG);
  await expect(page.getByText('Picture uploaded.')).toBeVisible();
  await page.getByRole('button', { name: 'Read amounts' }).click();
  await expect(page.getByRole('heading', { name: 'Amounts we found' })).toBeVisible();
  await page.getByLabel(/^Debit/).fill(debit);
  await page.getByLabel(/^Credit/).fill(credit);
  await page.getByRole('button', { name: 'Calculate final amount' }).click();
  await expect(page.getByRole('heading', { name: 'Final amount' })).toBeVisible();
  await expect(page.getByTestId('history-status')).toContainText('Saved to your history');
}

// Presses a Download button and returns the file the browser saved: { name, bytes }.
async function download(page, scope, button) {
  const saved = page.waitForEvent('download');
  await scope.getByRole('button', { name: button }).click();
  const file = await saved;
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

const csvLines = ({ bytes }) =>
  bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trim()
    .split('\r\n');

async function sheetOf({ bytes }, name) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes);
  return book.getWorksheet(name);
}

test('an agent downloads their invoices as CSV, Excel and PDF, and the filters narrow the file', async ({
  page,
}) => {
  const phone = uniquePhone();
  await registerAgent(phone, 'Meera Iyer');
  await page.goto('/login');
  await requestCodeFor(page, phone, { register: false });
  await page.getByLabel('6-digit code').fill(await latestCode(phone));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Meera Iyer' })).toBeVisible();

  await saveInvoice(page, { debit: '50000', credit: '10000' });
  await page.getByRole('button', { name: 'Start a new invoice' }).click();
  await saveInvoice(page, { debit: '', credit: '70000.25' });
  await page.getByRole('link', { name: 'History', exact: true }).click();

  const panel = page.getByTestId('export-panel');
  await expect(panel).toContainText('Download the 2 invoices shown above');
  await shot(page, 'export-01-history');

  // CSV: every invoice, then the exact totals.
  const csv = await download(page, panel, 'Download CSV');
  expect(csv.name).toMatch(/^ledgerly-\d{4}-\d{2}-\d{2}\.csv$/);
  const lines = csvLines(csv);
  expect(lines[0]).toBe('Saved at,Debit (₹),Credit (₹),Net (₹),Result,Read by');
  expect(lines).toHaveLength(4);
  expect(lines[1]).toMatch(/,0\.00,70000\.25,70000\.25,Net Credit,/);
  expect(lines[2]).toMatch(/,50000\.00,10000\.00,40000\.00,Net Debit,/);
  expect(lines[3]).toBe('Total (2 invoices),50000.00,80000.25,30000.25,Net Credit,');
  await expect(panel).toContainText(`Saved ${csv.name}`);

  // Excel: real numbers, with the totals row and a summary sheet.
  const xlsx = await download(page, panel, 'Download Excel');
  expect(xlsx.name).toMatch(/\.xlsx$/);
  const sheet = await sheetOf(xlsx, 'Invoices');
  expect(sheet.getRow(2).getCell(3).value).toBe(70000.25);
  expect(sheet.getRow(4).getCell(2).value).toBe(50000);
  expect(sheet.getRow(4).getCell(3).value).toBe(80000.25);
  expect(sheet.getRow(4).getCell(4).value).toBe(30000.25);
  expect(await sheetOf(xlsx, 'Summary')).toBeTruthy();

  // PDF: a real PDF.
  const pdf = await download(page, panel, 'Download PDF');
  expect(pdf.name).toMatch(/\.pdf$/);
  expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');

  // The filters on the page decide what is in the file: only the Net Debit invoice.
  await page.getByLabel('Show').selectOption('debit');
  await expect(panel).toContainText('Download the invoice shown above');
  const debitOnly = csvLines(await download(page, panel, 'Download CSV'));
  expect(debitOnly).toHaveLength(3);
  expect(debitOnly[2]).toBe('Total (1 invoice),50000.00,10000.00,40000.00,Net Debit,');

  // Nothing matches: nothing to download, said plainly.
  await page.getByLabel('Search').fill('999999999');
  await expect(panel).toContainText('Nothing to download');
  for (const b of await panel.getByRole('button').all()) await expect(b).toBeDisabled();
  await shot(page, 'export-02-nothing-to-download');
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(panel).toContainText('Download the 2 invoices shown above');

  await expectNoSideScroll(page);
  await expectTouchFriendly(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await shot(page, 'export-03-history-dark');
  await page.emulateMedia({ colorScheme: 'light' });

  // The superadmin downloads the same agent's invoices, and everyone's.
  await signOut(page);
  await signInAs(page, freshSuperadmin());
  await expect(page.getByRole('heading', { level: 1, name: 'Agents' })).toBeVisible();
  const adminPanel = page.getByTestId('export-panel');
  await expect(adminPanel).toContainText('every agent’s invoices');
  await adminPanel.getByRole('button', { name: 'Today' }).click();
  await shot(page, 'export-04-admin');

  const all = await download(page, adminPanel, 'Download Excel');
  expect(all.name).toMatch(/^ledgerly-all-agents-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.xlsx$/);
  const summary = await sheetOf(all, 'Summary');
  let found;
  summary.eachRow((row) => {
    if (row.getCell(2).value === phone) found = row.values.slice(1);
  });
  expect(found).toEqual(['Meera Iyer', phone, 50000, 80000.25, 30000.25, 'Net Credit']);

  await page
    .getByTestId('agent')
    .filter({ hasText: phone })
    .getByRole('link', { name: 'View list' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Meera Iyer' })).toBeVisible();
  const agentPanel = page.getByTestId('export-panel');
  await expect(agentPanel).toContainText('Meera Iyer’s invoices');
  const one = await download(page, agentPanel, 'Download CSV');
  expect(one.name).toMatch(/^ledgerly-meera-iyer-/);
  const oneLines = csvLines(one);
  expect(oneLines[0]).toBe(
    'Saved at,Agent,Agent number,Debit (₹),Credit (₹),Net (₹),Result,Read by',
  );
  expect(oneLines).toHaveLength(4);
  expect(oneLines[1]).toContain(`Meera Iyer,${phone},`);
  expect(oneLines[3]).toBe('Total (2 invoices),,,50000.00,80000.25,30000.25,Net Credit,');

  // A day with no invoices gives a file with only the total row.
  await agentPanel.getByLabel('From').fill('2000-01-01');
  await agentPanel.getByLabel('To').fill('2000-01-01');
  const empty = csvLines(await download(page, agentPanel, 'Download CSV'));
  expect(empty).toHaveLength(2);
  expect(empty[1]).toBe('Total (0 invoices),,,0.00,0.00,0.00,,');

  // A wrong range is caught before anything is asked of the server.
  await agentPanel.getByLabel('From').fill('2026-11-20');
  await agentPanel.getByLabel('To').fill('2026-11-10');
  await expect(agentPanel.getByRole('alert')).toContainText('From date is after the To date');
  await expect(agentPanel.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
  await shot(page, 'export-05-agent-page');

  await expectNoSideScroll(page);
  await expectTouchFriendly(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('a download the server refuses shows its reason and keeps the page usable', async ({
  page,
}) => {
  const phone = uniquePhone();
  await registerAgent(phone, 'Kiran');
  await page.goto('/login');
  await requestCodeFor(page, phone, { register: false });
  await page.getByLabel('6-digit code').fill(await latestCode(phone));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Kiran' })).toBeVisible();
  await saveInvoice(page, { debit: '100', credit: '' });
  await page.getByRole('link', { name: 'History', exact: true }).click();
  const panel = page.getByTestId('export-panel');
  await expect(panel).toContainText('Download the invoice shown above');

  await page.route('**/api/history/export*', (route) =>
    route.fulfill({
      status: 413,
      contentType: 'application/json',
      body: JSON.stringify({
        error:
          'That is 30,000 invoices, more than one file can hold (20,000). Choose fewer days and try again.',
      }),
    }),
  );
  await panel.getByRole('button', { name: 'Download PDF' }).click();
  await expect(panel.getByRole('alert')).toContainText('more than one file can hold');
  await expect(panel.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  await shot(page, 'export-06-too-many');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
