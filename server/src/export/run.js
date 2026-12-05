import { HistoryError } from '../history/store.js';
import { MAX_EXPORT_ROWS, buildReport, parseExportQuery } from './report.js';
import { sendReport } from './send.js';

// One export, start to finish: read the request, find the invoices, write the file.
//   query    the request's query (format, from, to, type, q, tz)
//   search   (criteria) => every matching saved invoice
//   scope    'own' | 'agent' | 'all' (see buildReport)
export async function runExport(
  res,
  { query, search, scope, subject, names, maxRows = MAX_EXPORT_ROWS },
) {
  const { format, tz, criteria } = parseExportQuery(query);
  const entries = await search(criteria);
  if (entries.length > maxRows) {
    throw new HistoryError(
      `That is ${entries.length.toLocaleString('en-IN')} invoices, more than one file can hold ` +
        `(${maxRows.toLocaleString('en-IN')}). Choose fewer days and try again.`,
      { status: 413 },
    );
  }
  const report = buildReport({ scope, subject, entries, names, criteria, tz });
  await sendReport(res, report, format, { subject });
}
