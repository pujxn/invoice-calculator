import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import ExportPanel from '../export/ExportPanel.jsx';
import SignedInHeader from '../components/SignedInHeader.jsx';
import { dayEnd, dayStart } from '../history/dates.js';
import HistoryFilters from '../history/HistoryFilters.jsx';
import HistoryRow from '../history/HistoryRow.jsx';
import { ListStatus, ShowMore } from '../history/ListStatus.jsx';
import { listHistory } from '../history/historyApi.js';
import useHistoryList, { isNarrowed } from '../history/useHistoryList.js';
import Totals from '../roles/Totals.jsx';
import { getMyTotals } from '../roles/rolesApi.js';
import useDocumentTitle from '../useDocumentTitle.js';

// Every invoice that was read and worked out, with a search box, a filter for the kind of result
// and the dates, and a choice of order (newest first to start with). Opening one shows its
// details (HistoryEntryPage).
export default function HistoryPage() {
  const { token } = useAuth();
  useDocumentTitle('History');
  const list = useHistoryList((params) => listHistory(params, token));
  const { data, applied } = list;
  // The agent's total over every saved invoice (the list below is paged and filtered, so it
  // cannot add them up). If it cannot be loaded the list still works without it.
  const [totals, setTotals] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getMyTotals(token)
      .then((t) => !cancelled && setTotals(t))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token]);

  const filtered = isNarrowed(applied);

  return (
    <>
      <SignedInHeader />
      <main className="shell">
        <h1>History</h1>
        {totals && <Totals summary={totals} title="Your total, all saved invoices" />}

        <HistoryFilters list={list} />

        {!list.rangeWrong && (
          <ExportPanel
            base="/history/export"
            what="your invoices"
            count={list.state === 'ready' ? data.total : undefined}
            filters={{
              q: applied.q.trim(),
              type: applied.type,
              from: dayStart(applied.from),
              to: dayEnd(applied.to),
            }}
          />
        )}

        <ListStatus
          list={list}
          filtered={filtered}
          emptyFiltered="No saved invoices match. Try a different search or dates."
          emptyNothing="Nothing saved yet. Every invoice you read is saved here once you reach its final amount."
        />

        {filtered && list.state === 'ready' && data.summary && data.total > 0 && (
          <Totals
            summary={data.summary}
            title="Total of the invoices shown by this search"
            testPrefix="matching-"
          />
        )}

        {data.entries.length > 0 && (
          <ul className="history-list" aria-label="Saved invoices">
            {data.entries.map((entry) => (
              <li key={entry.id}>
                <HistoryRow entry={entry} to={`/history/${entry.id}`} />
              </li>
            ))}
          </ul>
        )}

        <ShowMore list={list} />
      </main>
    </>
  );
}
