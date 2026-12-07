// CSV: one row per invoice and a total row at the end. Opens in Excel, Google Sheets and Numbers.
// Amounts are plain numbers (1250.50, no ₹ and no commas) so a spreadsheet can add them up; the
// ₹ is in the column headings. A byte order mark makes Excel read the file as UTF-8.

const BOM = '﻿';

// Text that starts with = + - @ (or a tab or return) would be run as a formula by a spreadsheet,
// and agent names are typed by a person (phone numbers are checked digits, amounts are numbers). A leading apostrophe stops that, and shows as nothing.
const defuse = (value) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

const cell = (value) => {
  const t = String(value ?? '');
  return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
};

export function writeCsv(report) {
  const head = ['Saved at'];
  if (report.showAgent) head.push('Agent', 'Agent number');
  head.push('Debit (₹)', 'Credit (₹)', 'Net (₹)', 'Result', 'Read by');

  const lines = [head];
  for (const row of report.rows) {
    const line = [row.whenText];
    if (report.showAgent) line.push(defuse(row.agentName), row.agentPhone);
    line.push(row.debit, row.credit, row.net, row.label, row.method);
    lines.push(line);
  }

  const { summary } = report;
  const total = [`Total (${summary.count} ${summary.count === 1 ? 'invoice' : 'invoices'})`];
  if (report.showAgent) total.push('', '');
  total.push(
    summary.debit,
    summary.credit,
    summary.net,
    summary.count
      ? { debit: 'Net Debit', credit: 'Net Credit', balanced: 'Balanced' }[summary.type]
      : '',
    '',
  );
  lines.push(total);

  return Buffer.from(BOM + lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n', 'utf8');
}
