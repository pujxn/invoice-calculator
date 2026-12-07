import { useCallback, useEffect, useRef, useState } from 'react';
import { dayEnd, dayStart } from './dates.js';
import { whenSaved } from './inflight.js';

export const NO_FILTERS = { q: '', type: '', from: '', to: '', agent: '', sort: 'newest' };

// Filters that narrow the list. The sort only orders it, so it is not a "filter" when deciding
// whether to say "no invoices match" or to offer Clear.
export const NARROWING = ['q', 'type', 'from', 'to', 'agent'];
export const isNarrowed = (filters) => NARROWING.some((k) => filters[k] !== '');
export const isChanged = (filters) => isNarrowed(filters) || filters.sort !== NO_FILTERS.sort;

const PAGE = 20;

// The search, filter and sort state of a history list, and the paged list it asks for.
// `fetchPage(params)` gets { q, type, from, to, agent, sort, limit, offset } and answers
// { entries, total, summary }. Text boxes wait a moment after the last key; everything else
// applies at once. A newer request always wins over an older one still in flight.
export default function useHistoryList(fetchPage, initial = {}) {
  const start = { ...NO_FILTERS, ...initial };
  const [filters, setFilters] = useState(start);
  const [applied, setApplied] = useState(start);
  const [data, setData] = useState({ entries: [], total: 0, summary: null });
  const [state, setState] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  useEffect(() => {
    const timer = setTimeout(() => setApplied(filters), 300);
    return () => clearTimeout(timer);
  }, [filters]);

  const rangeWrong = Boolean(filters.from && filters.to && filters.from > filters.to);

  const load = useCallback(
    async (offset) => {
      const mine = ++request.current;
      if (offset === 0) setState('loading');
      else setLoadingMore(true);
      try {
        await whenSaved(); // a correction that is still being saved shows up in the list
        const page = await fetchRef.current({
          q: applied.q.trim(),
          type: applied.type,
          from: dayStart(applied.from),
          to: dayEnd(applied.to),
          agent: applied.agent,
          sort: applied.sort === NO_FILTERS.sort ? '' : applied.sort,
          limit: PAGE,
          offset,
        });
        if (mine !== request.current) return;
        setData((old) => ({
          total: page.total,
          summary: page.summary ?? null,
          entries: offset === 0 ? page.entries : [...old.entries, ...page.entries],
        }));
        setState('ready');
      } catch (err) {
        if (mine !== request.current) return;
        setError(err.message);
        setState('error');
      } finally {
        if (mine === request.current) setLoadingMore(false);
      }
    },
    [applied],
  );

  useEffect(() => {
    if (rangeWrong) return;
    load(0);
  }, [load, rangeWrong]);

  const set = (field) => (e) => setFilters((f) => ({ ...f, [field]: e.target.value }));
  const clear = () => {
    setFilters(NO_FILTERS);
    setApplied(NO_FILTERS);
  };

  return {
    filters,
    applied,
    set,
    clear,
    rangeWrong,
    data,
    state,
    error,
    loadingMore,
    reload: () => load(0),
    showMore: () => load(data.entries.length),
  };
}
