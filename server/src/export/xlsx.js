import ExcelJS from 'exceljs';

// Excel: an "Invoices" sheet (a heading row, one row per invoice and a total row, so it sorts,
// filters and pivots) and a "Summary" sheet (what was exported, the totals and, for every agent,
// each agent's own totals). Amounts are real numbers, shown with lakh grouping, whenever Excel can
// hold them exactly (about 15 digits); longer ones are written as text so no digit is ever changed.

const PINK = 'FFC2185B';
const BLUSH = 'FFFCE4EF';
const GREEN = 'FF145C33';
const WHITE = 'FFFFFFFF';

const TYPE_TEXT = { debit: 'Net Debit', credit: 'Net Credit', balanced: 'Balanced' };

// Indian grouping (12,34,567.50) as an Excel number format, with every decimal the amount has.
export function amountFormat(amount) {
  const decimals = Math.max(2, (/\.(\d*?)0*$/.exec(amount)?.[1] ?? '').length);
  const zeros = '0'.repeat(decimals);
  return `[>=10000000]##\\,##\\,##\\,##0.${zeros};[>=100000]##\\,##\\,##0.${zeros};##,##0.${zeros}`;
}

// The number Excel can hold exactly, or null when it cannot (then the text is written instead).
export function exactNumber(amount) {
  const clean = String(amount)
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
  const n = Number(clean);
  return Number.isFinite(n) && String(n) === clean ? n : null;
}

function setAmount(cell, amount) {
  const n = exactNumber(amount);
  if (n === null) {
    cell.value = String(amount);
    cell.alignment = { horizontal: 'right' };
  } else {
    cell.value = n;
    cell.numFmt = amountFormat(String(amount));
  }
}

const header = (row) => {
  row.font = { bold: true, color: { argb: WHITE } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PINK } };
  row.alignment = { vertical: 'middle' };
};

export async function writeXlsx(report) {
  const book = new ExcelJS.Workbook();
  book.creator = 'Ledgerly';
  book.created = report.generatedAt;

  // ---- Invoices
  const sheet = book.addWorksheet('Invoices', { views: [{ state: 'frozen', ySplit: 1 }] });
  const columns = [{ header: 'Saved at', key: 'when', width: 18 }];
  if (report.showAgent) {
    columns.push(
      { header: 'Agent', key: 'agentName', width: 24 },
      { header: 'Agent number', key: 'agentPhone', width: 16 },
    );
  }
  columns.push(
    { header: 'Debit (₹)', key: 'debit', width: 18 },
    { header: 'Credit (₹)', key: 'credit', width: 18 },
    { header: 'Net (₹)', key: 'net', width: 18 },
    { header: 'Result', key: 'label', width: 12 },
    { header: 'Read by', key: 'method', width: 14 },
  );
  sheet.columns = columns;
  header(sheet.getRow(1));
  sheet.getRow(1).height = 22;

  const col = (key) => sheet.getColumn(key).number;
  for (const row of report.rows) {
    const added = sheet.addRow({
      when: row.when,
      agentName: row.agentName,
      agentPhone: row.agentPhone,
      label: row.label,
      method: row.method,
    });
    added.getCell(col('when')).numFmt = 'yyyy-mm-dd hh:mm';
    added.getCell(col('when')).alignment = { horizontal: 'left' };
    for (const key of ['debit', 'credit', 'net']) setAmount(added.getCell(col(key)), row[key]);
    if (row.type === 'credit') added.getCell(col('label')).font = { color: { argb: GREEN } };
  }

  const { summary } = report;
  const total = sheet.addRow({
    when: `Total (${summary.count} ${summary.count === 1 ? 'invoice' : 'invoices'})`,
    label: summary.count ? TYPE_TEXT[summary.type] : '',
  });
  for (const key of ['debit', 'credit', 'net']) setAmount(total.getCell(col(key)), summary[key]);
  total.font = { bold: true };
  total.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUSH } };
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };

  // ---- Summary
  const info = book.addWorksheet('Summary');
  info.columns = [
    { width: 26 },
    { width: 24 },
    { width: 20 },
    { width: 20 },
    { width: 20 },
    { width: 14 },
  ];
  const title = info.addRow([`Ledgerly: ${report.title}`]);
  title.font = { bold: true, size: 16, color: { argb: PINK } };
  info.addRow(['Made on', report.generatedText]);
  for (const [label, value] of report.filters) info.addRow([label, value]);
  info.addRow([]);

  const totals = info.addRow(['Totals', '', 'Debit (₹)', 'Credit (₹)', 'Net (₹)', 'Result']);
  header(totals);
  const all = info.addRow([`${summary.count} ${summary.count === 1 ? 'invoice' : 'invoices'}`]);
  setAmount(all.getCell(3), summary.debit);
  setAmount(all.getCell(4), summary.credit);
  setAmount(all.getCell(5), summary.net);
  all.getCell(6).value = summary.count ? TYPE_TEXT[summary.type] : '';
  all.font = { bold: true };

  if (report.agents) {
    info.addRow([]);
    header(info.addRow(['Agent', 'Number', 'Debit (₹)', 'Credit (₹)', 'Net (₹)', 'Result']));
    for (const agent of report.agents) {
      const line = info.addRow([agent.name, agent.phone]);
      setAmount(line.getCell(3), agent.debit);
      setAmount(line.getCell(4), agent.credit);
      setAmount(line.getCell(5), agent.net);
      line.getCell(6).value = TYPE_TEXT[agent.type];
    }
  }

  return Buffer.from(await book.xlsx.writeBuffer());
}
