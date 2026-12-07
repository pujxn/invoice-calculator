import { Link } from 'react-router-dom';
import { formatAmount, LABELS } from '@ledgerly/money';
import { formatWhen } from './dates.js';
import { countEdits } from './AuditTrail.jsx';
import ReadMark from './ReadMark.jsx';

// One saved invoice in a list. `agentName` (superadmin lists) adds who saved it, and
// `showMarks` the whiteboard marks (what was read, crossed out when corrected).
export default function HistoryRow({ entry, to, agentName, showMarks = false }) {
  const body = (
    <>
      <time dateTime={entry.createdAt} className="history-when">
        {formatWhen(entry.createdAt)}
      </time>
      {agentName !== undefined && <span className="history-agent">{agentName}</span>}
      <span className="history-label">
        {LABELS[entry.type]}
        {countEdits(entry.audit) > 0 && (
          <span className="flag low edited-flag" data-testid="edited-flag">
            Edited
          </span>
        )}
      </span>
      <span className="history-amount">{formatAmount(entry.net)}</span>
      <span className="history-sides">
        Debit {formatAmount(entry.debit)} · Credit {formatAmount(entry.credit)}
      </span>
      {showMarks && entry.marks && (
        <span className="entry-marks">
          <ReadMark field="debit" mark={entry.marks.debit} was={entry.read?.debit} />
          <ReadMark field="credit" mark={entry.marks.credit} was={entry.read?.credit} />
        </span>
      )}
    </>
  );
  return to ? (
    <Link to={to} className={`history-item ${entry.type}`}>
      {body}
    </Link>
  ) : (
    <div className={`history-item ${entry.type}`}>{body}</div>
  );
}
