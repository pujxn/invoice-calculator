import { Link } from 'react-router-dom';
import { formatAmount, LABELS } from '@ledgerly/money';
import { formatWhen } from './dates.js';
import { countEdits } from './AuditTrail.jsx';

// One saved invoice in a list. `agentName` (superadmin lists) adds who saved it.
export default function HistoryRow({ entry, to, agentName }) {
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
