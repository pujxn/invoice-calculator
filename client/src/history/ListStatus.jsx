// The count line, the error box, the empty message and the Show more button that sit around a
// history list. `list` is what useHistoryList returns.
export function ListStatus({ list, emptyNothing, emptyFiltered, filtered }) {
  const { state, data, error, reload } = list;
  return (
    <>
      <div role="status" className="hint history-count" data-testid="history-count">
        {state === 'loading' && 'Loading…'}
        {state === 'ready' &&
          data.total > 0 &&
          `Showing ${data.entries.length} of ${data.total} ${data.total === 1 ? 'invoice' : 'invoices'}`}
      </div>

      {state === 'error' && (
        <div className="status bad" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary" onClick={reload}>
            Try again
          </button>
        </div>
      )}

      {state === 'ready' && data.total === 0 && (
        <div className="note" data-testid="history-empty">
          <p>{filtered ? emptyFiltered : emptyNothing}</p>
        </div>
      )}
    </>
  );
}

export function ShowMore({ list }) {
  const { state, data, loadingMore, showMore } = list;
  if (state !== 'ready' || data.entries.length >= data.total) return null;
  return (
    <div className="actions">
      <button type="button" className="secondary" onClick={showMore} disabled={loadingMore}>
        {loadingMore ? 'Loading…' : 'Show more'}
      </button>
    </div>
  );
}
