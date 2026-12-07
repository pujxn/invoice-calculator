import { LABELS } from '@ledgerly/money';
import { summarize } from '../agents/totals.js';
import { HistoryError } from '../history/store.js';

// What an export holds, worked out once and then written as CSV, Excel or PDF. The three writers
// only lay this out; every figure comes from here, and every sum is exact (BigInt rupee units, as
// everywhere else in Ledgerly), never a floating point number.

export const FORMATS = ['csv', 'xlsx', 'pdf'];
export const MAX_EXPORT_ROWS = 20_000;
export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const METHOD_NAMES = {
  ocr: 'Local OCR',
  claude: 'AI (Claude)',
  mock: 'Demo values',
  manual: 'Typed',
};

const text = (v) => (typeof v === 'string' ? v : undefined);

// The request's ?format=&from=&to=&type=&q=&tz= made safe to use. Throws HistoryError (a 400).
// `from` and `to` are checked by the history store itself when it selects the records.
export function parseExportQuery(query = {}) {
  const format = text(query.format)?.toLowerCase();
  if (!FORMATS.includes(format)) {
    throw new HistoryError('Choose a format: csv, xlsx or pdf.', { field: 'format' });
  }
  const tz = text(query.tz) || DEFAULT_TIMEZONE;
  if (tz.length > 64) throw new HistoryError('That time zone is not valid.', { field: 'tz' });
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
  } catch {
    throw new HistoryError('That time zone is not valid.', { field: 'tz' });
  }
  return {
    format,
    tz,
    criteria: {
      q: text(query.q),
      type: text(query.type),
      from: text(query.from),
      to: text(query.to),
    },
  };
}

// The calendar and clock figures of a moment in a time zone.
function localParts(date, tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
  };
}

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-11-19 17:30", the same everywhere and sorts the right way in a spreadsheet.
export const stamp = (p) =>
  `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
const dayText = (p) => `${p.day} ${MONTHS[p.month - 1]} ${p.year}`;

// "19 Nov 2026" for the day a date filter names. A bare day ("2026-11-19") is shown as it is;
// an exact time is shown as the day it falls on in the person's own time zone.
function filterDay(value, tz) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return `${d} ${MONTHS[m - 1]} ${y}`;
  }
  return dayText(localParts(new Date(value), tz));
}

// Builds the report from saved invoices.
//   scope    'own' (an agent's own list), 'agent' (one agent, for the superadmin) or 'all'
//   subject  the agent's name, for 'own' and 'agent'
//   names    Map of phone -> agent name (to name the agents in an 'all' report)
export function buildReport({
  scope,
  subject = '',
  entries,
  names = new Map(),
  criteria = {},
  tz = DEFAULT_TIMEZONE,
  generatedAt = new Date(),
}) {
  const title =
    scope === 'all'
      ? 'Invoices of all agents'
      : scope === 'agent'
        ? `Invoices of ${subject}`
        : 'My invoices';

  const filters = [];
  if (criteria.from) filters.push(['From', filterDay(criteria.from, tz)]);
  if (criteria.to) filters.push(['To', filterDay(criteria.to, tz)]);
  if (criteria.type)
    filters.push(['Showing', criteria.type === 'balanced' ? 'Balanced' : LABELS[criteria.type]]);
  if (criteria.q?.trim()) filters.push(['Search', criteria.q.trim()]);
  if (!filters.length) filters.push(['Showing', 'Every saved invoice']);

  const showAgent = scope !== 'own';
  const nameOf = (phone) => names.get(phone) ?? phone;

  const rows = entries.map((entry) => {
    const parts = localParts(new Date(entry.createdAt), tz);
    return {
      // The clock reading in the person's time zone, as a UTC date, so a spreadsheet shows it as is.
      when: new Date(Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)),
      whenText: stamp(parts),
      agentName: showAgent ? nameOf(entry.owner) : '',
      agentPhone: showAgent ? entry.owner : '',
      debit: entry.debit,
      credit: entry.credit,
      net: entry.net,
      type: entry.type,
      label: LABELS[entry.type],
      method: METHOD_NAMES[entry.method] ?? entry.method ?? '',
    };
  });

  let agents = null;
  if (scope === 'all') {
    const byOwner = new Map();
    for (const entry of entries) {
      if (!byOwner.has(entry.owner)) byOwner.set(entry.owner, []);
      byOwner.get(entry.owner).push(entry);
    }
    agents = [...byOwner.entries()]
      .map(([phone, list]) => ({ phone, name: nameOf(phone), ...summarize(list) }))
      .sort((a, b) => a.name.localeCompare(b.name) || a.phone.localeCompare(b.phone));
  }

  const generatedParts = localParts(generatedAt, tz);
  return {
    title,
    scope,
    showAgent,
    filters,
    tz,
    generatedAt,
    generatedText: `${stamp(generatedParts)} (${tz})`,
    rows,
    summary: summarize(entries),
    agents,
  };
}

// "ledgerly-asha-2026-11-01-to-2026-11-19.csv": plain letters, digits and dashes only.
export function reportFilename(report, format, { subject = '' } = {}) {
  const slug = (value) =>
    value
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-')
      .toLowerCase()
      .slice(0, 40);
  const day = (label) => report.filters.find(([k]) => k === label)?.[1];
  const iso = (d) => {
    if (!d) return '';
    const [dd, mon, yyyy] = d.split(' ');
    return `${yyyy}-${pad(MONTHS.indexOf(mon) + 1)}-${pad(Number(dd))}`;
  };
  const from = iso(day('From'));
  const to = iso(day('To'));
  const range = from && to ? `${from}-to-${to}` : from ? `from-${from}` : to ? `until-${to}` : '';
  const who = report.scope === 'all' ? 'all-agents' : report.scope === 'agent' ? slug(subject) : '';
  const base = [
    'ledgerly',
    who,
    range || stamp(localParts(report.generatedAt, report.tz)).slice(0, 10),
  ]
    .filter(Boolean)
    .join('-');
  return `${base}.${format}`;
}
