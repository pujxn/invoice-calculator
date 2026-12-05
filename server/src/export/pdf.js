import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import { formatAmount } from '@ledgerly/money';

// PDF: a title, what was exported, the totals, then a table of invoices that repeats its heading
// on every page, with page numbers. DejaVu Sans is embedded because the standard PDF fonts have
// no ₹ sign. Amounts are shown with every decimal and lakh grouping, as on screen.

const require = createRequire(import.meta.url);
const FONT = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const FONT_BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');

const PINK = '#c2185b';
const BLUSH = '#fce4ef';
const GREEN = '#145c33';
const INK = '#2b1020';
const MUTED = '#7a4a60';
const LINE = '#e6c9d6';

const TYPE_TEXT = { debit: 'Net Debit', credit: 'Net Credit', balanced: 'Balanced' };
const money = (v) => formatAmount(v, { exact: true });
const toneOf = (type) => (type === 'credit' ? GREEN : type === 'debit' ? PINK : MUTED);
const plural = (n) => `${n} ${n === 1 ? 'invoice' : 'invoices'}`;

export function writePdf(report) {
  const doc = new PDFDocument({
    size: 'A4',
    layout: 'landscape',
    margins: { top: 40, bottom: 50, left: 40, right: 40 },
    bufferPages: true,
    info: { Title: `Ledgerly: ${report.title}`, Author: 'Ledgerly', Creator: 'Ledgerly' },
  });
  doc.registerFont('regular', FONT);
  doc.registerFont('bold', FONT_BOLD);

  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottom = () => doc.page.height - doc.page.margins.bottom;

  // ---- Heading
  doc.rect(0, 0, doc.page.width, 8).fill(PINK);
  doc.font('bold').fontSize(20).fillColor(PINK).text('Ledgerly', left, 28);
  doc
    .font('bold')
    .fontSize(14)
    .fillColor(INK)
    .text(report.title, left, doc.y + 2);
  doc.font('regular').fontSize(9).fillColor(MUTED);
  for (const [label, value] of report.filters) doc.text(`${label}: ${value}`);
  doc.text(`Made on ${report.generatedText}`);
  doc.moveDown(0.8);

  // ---- Totals box
  const { summary } = report;
  const boxTop = doc.y;
  const boxHeight = 50;
  doc.roundedRect(left, boxTop, width, boxHeight, 6).fill(BLUSH);
  const cells = [
    ['Debit', money(summary.debit), INK],
    ['Credit', money(summary.credit), INK],
    [
      summary.count ? TYPE_TEXT[summary.type] : 'Net',
      summary.count ? money(summary.net) : '₹0.00',
      toneOf(summary.type),
    ],
    ['Invoices', String(summary.count), INK],
  ];
  const cellWidth = width / cells.length;
  cells.forEach(([label, value, color], i) => {
    const x = left + i * cellWidth + 12;
    doc
      .font('regular')
      .fontSize(8)
      .fillColor(MUTED)
      .text(label, x, boxTop + 9, { width: cellWidth - 16, lineBreak: false });
    doc
      .font('bold')
      .fontSize(13)
      .fillColor(color)
      .text(value, x, boxTop + 23, { width: cellWidth - 16, lineBreak: false });
  });
  doc.y = boxTop + boxHeight + 16;

  // ---- Tables
  function table(columns, rows, { emptyText }) {
    const total = columns.reduce((s, c) => s + c.width, 0);
    const widths = columns.map((c) => (c.width / total) * width);
    const rowHeight = 18;

    const heading = () => {
      const y = doc.y;
      doc.rect(left, y, width, rowHeight).fill(PINK);
      let x = left;
      columns.forEach((c, i) => {
        doc
          .font('bold')
          .fontSize(8)
          .fillColor('#ffffff')
          .text(c.title, x + 5, y + 5, {
            width: widths[i] - 10,
            align: c.align ?? 'left',
            lineBreak: false,
          });
        x += widths[i];
      });
      doc.y = y + rowHeight;
    };

    heading();
    if (!rows.length) {
      doc
        .font('regular')
        .fontSize(9)
        .fillColor(MUTED)
        .text(emptyText, left + 5, doc.y + 6);
      return;
    }
    rows.forEach((row, n) => {
      if (doc.y + rowHeight > bottom()) {
        doc.addPage();
        doc.y = doc.page.margins.top;
        heading();
      }
      const y = doc.y;
      if (row.bold) doc.rect(left, y, width, rowHeight).fill(BLUSH);
      else if (n % 2) doc.rect(left, y, width, rowHeight).fill('#fff7fa');
      doc
        .moveTo(left, y + rowHeight)
        .lineTo(left + width, y + rowHeight)
        .lineWidth(0.4)
        .strokeColor(LINE)
        .stroke();
      let x = left;
      columns.forEach((c, i) => {
        const color = c.tone && row.tone ? row.tone : INK;
        doc
          .font(row.bold || c.bold ? 'bold' : 'regular')
          .fontSize(8.5)
          .fillColor(color)
          .text(String(row.cells[i] ?? ''), x + 5, y + 5, {
            width: widths[i] - 10,
            align: c.align ?? 'left',
            lineBreak: false,
            ellipsis: true,
          });
        x += widths[i];
      });
      doc.y = y + rowHeight;
    });
  }

  if (report.agents) {
    doc.font('bold').fontSize(11).fillColor(INK).text('Each agent’s total', left, doc.y);
    doc.moveDown(0.4);
    table(
      [
        { title: 'Agent', width: 3 },
        { title: 'Number', width: 2 },
        { title: 'Invoices', width: 1.5, align: 'right' },
        { title: 'Debit', width: 3, align: 'right' },
        { title: 'Credit', width: 3, align: 'right' },
        { title: 'Net', width: 3, align: 'right', bold: true },
        { title: 'Result', width: 2, tone: true },
      ],
      report.agents.map((a) => ({
        tone: toneOf(a.type),
        cells: [
          a.name,
          a.phone,
          a.count,
          money(a.debit),
          money(a.credit),
          money(a.net),
          TYPE_TEXT[a.type],
        ],
      })),
      { emptyText: 'No invoices.' },
    );
    doc.moveDown(1.2);
  }

  doc
    .font('bold')
    .fontSize(11)
    .fillColor(INK)
    .text(`Invoices (${plural(summary.count)})`, left, doc.y);
  doc.moveDown(0.4);
  const cols = [{ title: 'Saved at', width: 3 }];
  if (report.showAgent) cols.push({ title: 'Agent', width: 3 });
  cols.push(
    { title: 'Debit', width: 3, align: 'right' },
    { title: 'Credit', width: 3, align: 'right' },
    { title: 'Net', width: 3, align: 'right', bold: true },
    { title: 'Result', width: 2, tone: true },
    { title: 'Read by', width: 2 },
  );
  const body = report.rows.map((r) => ({
    tone: toneOf(r.type),
    cells: [
      r.whenText,
      ...(report.showAgent ? [r.agentName] : []),
      money(r.debit),
      money(r.credit),
      money(r.net),
      r.label,
      r.method,
    ],
  }));
  body.push({
    bold: true,
    tone: toneOf(summary.type),
    cells: [
      'Total',
      ...(report.showAgent ? [''] : []),
      money(summary.debit),
      money(summary.credit),
      money(summary.net),
      summary.count ? TYPE_TEXT[summary.type] : '',
      '',
    ],
  });
  table(cols, report.rows.length ? body : [], { emptyText: 'No invoices match.' });

  // ---- Page numbers
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // the footer sits inside the bottom margin
    doc
      .font('regular')
      .fontSize(8)
      .fillColor(MUTED)
      .text(`Page ${i - range.start + 1} of ${range.count}`, left, doc.page.height - 30, {
        width,
        align: 'right',
        lineBreak: false,
      });
  }
  doc.end();
  return done;
}
