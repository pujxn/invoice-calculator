import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import SignedInHeader from '../components/SignedInHeader.jsx';
import HistoryFilters from '../history/HistoryFilters.jsx';
import HistoryRow from '../history/HistoryRow.jsx';
import { ListStatus, ShowMore } from '../history/ListStatus.jsx';
import useHistoryList, { isNarrowed } from '../history/useHistoryList.js';
import useDocumentTitle from '../useDocumentTitle.js';
import useFocusOnMount from '../useFocusOnMount.js';
import Totals from './Totals.jsx';
import { listAgents, listAllInvoices } from './rolesApi.js';
import useLoad from './useLoad.js';

// The superadmin's search over every agent's saved invoices: by agent, by Net Debit / Net Credit
// / Balanced, by dates and by text, in the order they choose. Read only. `?agent=` opens it on
// one agent (the link on each agent's page).
export default function AllInvoicesPage() {
  const { token } = useAuth();
  const [params] = useSearchParams();
  useDocumentTitle('All invoices');
  const headingRef = useFocusOnMount();
  const agents = useLoad(() => listAgents(token));
  const list = useHistoryList((p) => listAllInvoices(p, token), {
    agent: params.get('agent') ?? '',
  });
  const { data, applied } = list;
  const filtered = isNarrowed(applied);
  const agentList = agents.data?.agents ?? [];
  const chosen = agentList.find((a) => a.phone === applied.agent);

  return (
    <>
      <SignedInHeader />
      <main className="shell wide">
        <h1 ref={headingRef} tabIndex={-1}>
          All invoices
        </h1>
        <p className="hint">Search the saved invoices of every agent, or pick one agent.</p>

        <HistoryFilters list={list} agents={agentList} idPrefix="all" />

        <ListStatus
          list={list}
          filtered={filtered}
          emptyFiltered="No saved invoices match. Try a different search, agent or dates."
          emptyNothing="No agent has saved an invoice yet."
        />

        {list.state === 'ready' && data.summary && data.total > 0 && (
          <Totals
            summary={data.summary}
            title={
              filtered
                ? `Total of the invoices shown${chosen ? `: ${chosen.name}` : ''}`
                : 'Total of all invoices'
            }
            testPrefix="matching-"
          />
        )}

        {data.entries.length > 0 && (
          <ul className="history-list" aria-label="Saved invoices">
            {data.entries.map((entry) => (
              <li key={entry.id}>
                <HistoryRow
                  entry={entry}
                  agentName={entry.agentName ?? entry.agentPhone}
                  showMarks
                />
              </li>
            ))}
          </ul>
        )}

        <ShowMore list={list} />
      </main>
    </>
  );
}
