import { formatAmount } from '@ledgerly/money';
import { formatWhen } from './dates.js';
import { METHOD_LABELS } from './labels.js';

// The edit history of one saved invoice: what the reader found, and every time an amount was
// changed, by whom, when, and from what to what. The server keeps it (server/src/history/audit.js)
// and only ever adds to it, so this screen only shows it.

const FIELD_NAMES = { debit: 'Debit', credit: 'Credit' };

// How many times a person changed an amount of this invoice (the reader's own line is not one).
export const countEdits = (audit = []) => audit.filter((e) => e.kind === 'edited').length;

function titleFor(event) {
  const reader = METHOD_LABELS[event.source] ?? event.source;
  if (event.kind === 'read') return `Read by ${reader}`;
  if (event.kind === 'entered') return 'Amounts typed by hand';
  return event.stage === 'before_save' ? 'Corrected before saving' : 'Changed after saving';
}

const money = (value) => formatAmount(value, { exact: true });

function Change({ change, showFrom }) {
  const name = FIELD_NAMES[change.field] ?? change.field;
  if (!showFrom) {
    return (
      <li data-testid="audit-change">
        <span className="audit-field">{name}</span> <span className="num">{money(change.to)}</span>
      </li>
    );
  }
  return (
    <li data-testid="audit-change">
      <span className="audit-field">{name}</span>{' '}
      <span className="audit-old">{change.from === null ? 'nothing' : money(change.from)}</span>
      <span aria-hidden="true"> → </span>
      <span className="sr-only"> changed to </span>
      <span className="audit-new num">{money(change.to)}</span>
    </li>
  );
}

export default function AuditTrail({ audit = [], me }) {
  const edits = countEdits(audit);
  return (
    <section aria-labelledby="audit-heading" className="audit" data-testid="audit-trail">
      <h2 id="audit-heading">Edit history</h2>
      {audit.length === 0 ? (
        <p className="hint" data-testid="audit-empty">
          No edit history was recorded for this invoice. It was saved before edit history existed.
        </p>
      ) : (
        <>
          <p className="hint" data-testid="audit-summary">
            {edits === 0
              ? 'No amount has been changed since it was read.'
              : `Amounts were changed ${edits === 1 ? 'once' : `${edits} times`}.`}
          </p>
          <ol className="audit-list">
            {audit.map((event, i) => (
              <li
                key={`${event.at}-${i}`}
                className={`audit-event ${event.kind}`}
                data-testid="audit-event"
              >
                <p className="audit-title">{titleFor(event)}</p>
                <p className="audit-meta">
                  <time dateTime={event.at}>{formatWhen(event.at)}</time>
                  {event.by && <> · by {event.by === me ? 'you' : event.by}</>}
                </p>
                <ul className="audit-changes">
                  {event.changes.map((c) => (
                    <Change key={c.field} change={c} showFrom={event.kind === 'edited'} />
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
