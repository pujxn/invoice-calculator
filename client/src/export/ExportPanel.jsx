import { useId, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { dayEnd, dayStart, localDay } from '../history/dates.js';
import { downloadExport, FORMATS } from './exportApi.js';

// Quick ranges for the date boxes, counted on the person's own calendar.
const QUICK = [
  { label: 'Today', range: (now) => [now, now] },
  {
    label: 'Last 7 days',
    range: (now) => [new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6), now],
  },
  {
    label: 'This month',
    range: (now) => [new Date(now.getFullYear(), now.getMonth(), 1), now],
  },
];

// Download the invoices as a CSV, Excel or PDF file, with their totals.
//   base       the export address: '/history/export', '/agents/export' or '/agents/<number>/export'
//   filters    what to narrow the file to, { q, type, from, to } (from and to are ISO times); used
//              as they are, when the page already has its own filters (the History page)
//   withDates  show From and To boxes here instead (the superadmin pages, which have no filters)
//   what       says what the file holds, e.g. "your invoices"
//   count      how many invoices match, when the page knows; 0 turns the buttons off
export default function ExportPanel({ base, filters = {}, withDates = false, what, count }) {
  const { token } = useAuth();
  const id = useId();
  const [range, setRange] = useState({ from: '', to: '' });
  const [busy, setBusy] = useState(''); // the format being prepared
  const [done, setDone] = useState('');
  const [error, setError] = useState('');

  const rangeWrong = withDates && range.from && range.to && range.from > range.to;
  const sent = withDates ? { from: dayStart(range.from), to: dayEnd(range.to) } : filters;
  const nothing = count === 0;

  async function run(format) {
    setBusy(format);
    setDone('');
    setError('');
    try {
      setDone(await downloadExport(base, format, sent, token));
    } catch (err) {
      setError(err.message || 'The file could not be made. Try again.');
    } finally {
      setBusy('');
    }
  }

  const pick = (quick) => {
    const [from, to] = quick.range(new Date());
    setRange({ from: localDay(from), to: localDay(to) });
  };

  let summary = `Download ${what}`;
  if (withDates) {
    summary +=
      range.from || range.to ? ' for the dates below' : ': every day, unless you pick dates below';
  } else if (typeof count === 'number') {
    summary = nothing
      ? 'Nothing to download: no saved invoices match.'
      : `Download the ${count === 1 ? 'invoice' : `${count} invoices`} shown above, with ${count === 1 ? 'its' : 'their'} totals.`;
  }

  return (
    <section className="export-panel" aria-labelledby={`${id}-title`} data-testid="export-panel">
      <h2 id={`${id}-title`}>Export</h2>
      <p className="hint">{summary}</p>

      {withDates && (
        <>
          <div className="date-row">
            <div>
              <label htmlFor={`${id}-from`}>From</label>
              <input
                id={`${id}-from`}
                type="date"
                value={range.from}
                onChange={(e) => {
                  setDone('');
                  setRange((r) => ({ ...r, from: e.target.value }));
                }}
              />
            </div>
            <div>
              <label htmlFor={`${id}-to`}>To</label>
              <input
                id={`${id}-to`}
                type="date"
                value={range.to}
                onChange={(e) => {
                  setDone('');
                  setRange((r) => ({ ...r, to: e.target.value }));
                }}
              />
            </div>
          </div>
          <div className="quick-ranges" role="group" aria-label="Quick dates">
            {QUICK.map((q) => (
              <button key={q.label} type="button" className="link" onClick={() => pick(q)}>
                {q.label}
              </button>
            ))}
            {(range.from || range.to) && (
              <button type="button" className="link" onClick={() => setRange({ from: '', to: '' })}>
                Every day
              </button>
            )}
          </div>
          {rangeWrong && (
            <p className="field-error" role="alert">
              The From date is after the To date.
            </p>
          )}
        </>
      )}

      <div className="actions export-actions">
        {FORMATS.map((f) => (
          <button
            key={f.id}
            type="button"
            className="secondary"
            disabled={Boolean(busy) || nothing || rangeWrong}
            aria-label={busy === f.id ? `Preparing ${f.label} file` : `Download ${f.label}`}
            title={f.hint}
            onClick={() => run(f.id)}
          >
            {busy === f.id ? 'Preparing…' : `Download ${f.label}`}
          </button>
        ))}
      </div>

      <div role="status" className="export-status">
        {done && <p className="export-done">Saved {done}. Check your downloads.</p>}
      </div>
      {error && (
        <p className="status bad" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
