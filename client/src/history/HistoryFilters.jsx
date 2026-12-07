import { SORT_OPTIONS, TYPE_OPTIONS } from './labels.js';
import { isChanged } from './useHistoryList.js';

// The search box, Show (Net Debit / Net Credit / Balanced), Sort, date range and, for the
// superadmin, an Agent choice. `list` is what useHistoryList returns; `agents` is
// [{ phone, name, active }] and turns the Agent choice on.
export default function HistoryFilters({ list, agents, idPrefix = 'history' }) {
  const { filters, set, clear, rangeWrong } = list;
  return (
    <form className="history-filters" role="search" onSubmit={(e) => e.preventDefault()}>
      <label htmlFor={`${idPrefix}-q`}>Search</label>
      <input
        id={`${idPrefix}-q`}
        type="search"
        inputMode="search"
        autoComplete="off"
        placeholder="An amount, or debit, credit, balanced"
        value={filters.q}
        onChange={set('q')}
      />
      {agents && (
        <>
          <label htmlFor={`${idPrefix}-agent`}>Agent</label>
          <select id={`${idPrefix}-agent`} value={filters.agent} onChange={set('agent')}>
            <option value="">All agents</option>
            {agents.map((a) => (
              <option key={a.phone} value={a.phone}>
                {a.name} ({a.phone}){a.active ? '' : ' · removed'}
              </option>
            ))}
          </select>
        </>
      )}
      <div className="filter-row choices">
        <div>
          <label htmlFor={`${idPrefix}-type`}>Show</label>
          <select id={`${idPrefix}-type`} value={filters.type} onChange={set('type')}>
            {TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-sort`}>Sort by</label>
          <select id={`${idPrefix}-sort`} value={filters.sort} onChange={set('sort')}>
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="filter-row">
        <div>
          <label htmlFor={`${idPrefix}-from`}>From</label>
          <input id={`${idPrefix}-from`} type="date" value={filters.from} onChange={set('from')} />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-to`}>To</label>
          <input id={`${idPrefix}-to`} type="date" value={filters.to} onChange={set('to')} />
        </div>
      </div>
      {rangeWrong && (
        <p className="field-error" role="alert">
          The From date is after the To date.
        </p>
      )}
      {isChanged(filters) && (
        <button type="button" className="secondary clear-filters" onClick={clear}>
          Clear search and filters
        </button>
      )}
    </form>
  );
}
