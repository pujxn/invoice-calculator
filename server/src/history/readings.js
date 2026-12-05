// What a reader (OCR or AI) found in each picture, kept just long enough to be written into the
// invoice's audit trail when the invoice is first saved. The picture is deleted as soon as it is
// read, so this is the only place that remembers what the reader said before a person changed
// anything. It is held by the server, never taken from the browser, so the "as read" figures in
// the trail cannot be made up by a request.
//
//   record(owner, invoiceId, { provider, debit, credit })
//   get(owner, invoiceId) -> { provider, debit, credit, at } | null
//
// Kept in memory only: after a server restart, an invoice saved from a picture read before it has
// no "as read" line (its trail starts at the save). Entries expire after a day and the log never
// holds more than `max` of them.
export function createReadingLog({ now = Date.now, ttlMs = 24 * 60 * 60 * 1000, max = 5000 } = {}) {
  const readings = new Map(); // "owner:invoiceId" -> reading, oldest first
  const key = (owner, id) => `${owner}:${id}`;

  function sweep() {
    const cutoff = now() - ttlMs;
    for (const [k, r] of readings) {
      if (Date.parse(r.at) >= cutoff) break; // insertion order is time order
      readings.delete(k);
    }
    while (readings.size > max) readings.delete(readings.keys().next().value);
  }

  return {
    record(owner, invoiceId, { provider, debit = null, credit = null }) {
      const k = key(owner, invoiceId);
      readings.delete(k); // a second reading of the same id is newer, so it moves to the end
      readings.set(k, { provider, debit, credit, at: new Date(now()).toISOString() });
      sweep();
    },
    get(owner, invoiceId) {
      sweep();
      return readings.get(key(owner, invoiceId)) ?? null;
    },
  };
}
