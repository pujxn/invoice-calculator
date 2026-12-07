import { formatAmount } from '@ledgerly/money';

// The whiteboard's marks, one per amount. What the reader found is crossed out when the person
// corrected it ("was ₹5,060"); an amount left as read is ticked. Words carry the meaning (the
// cross and the tick are only decoration), so it reads the same without colour.
//   mark: 'ticked' | 'corrected' | null/undefined (nothing to show)
//   was:  the reading, as exact text ("" when the reader found nothing)
export default function ReadMark({ mark, was, field }) {
  if (mark === 'ticked') {
    return (
      <span className="read-mark ticked" data-testid={`${field}-mark`} data-mark="ticked">
        <span aria-hidden="true">✓ </span>as read
      </span>
    );
  }
  if (mark === 'corrected') {
    return (
      <span className="read-mark corrected" data-testid={`${field}-mark`} data-mark="corrected">
        {was ? (
          <>
            read <s>{formatAmount(was, { exact: true })}</s>, corrected
          </>
        ) : (
          'nothing was read, typed in'
        )}
      </span>
    );
  }
  return null;
}
