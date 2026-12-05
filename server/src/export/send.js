import { reportFilename } from './report.js';
import { writeCsv } from './csv.js';
import { writePdf } from './pdf.js';
import { writeXlsx } from './xlsx.js';

const TYPES = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

const writers = {
  csv: async (report) => writeCsv(report),
  xlsx: writeXlsx,
  pdf: async (report) => writePdf(report),
};

// Writes the file and sends it as a download. The name is only ever made of letters, digits and
// dashes (reportFilename), so it is safe in the header.
export async function sendReport(res, report, format, { subject = '' } = {}) {
  const body = await writers[format](report);
  res.set({
    'Content-Type': TYPES[format],
    'Content-Disposition': `attachment; filename="${reportFilename(report, format, { subject })}"`,
    'Content-Length': String(body.length),
  });
  res.send(body);
}
