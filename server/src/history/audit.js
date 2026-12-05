import { parseAmount, unitsToString } from '@ledgerly/money';

// The audit trail of one saved invoice: who changed an amount, when, and from what to what.
//
// An entry's `audit` is a list of events, oldest first, only ever added to by this module:
//
//   { at, by, kind, stage, source, changes: [{ field: 'debit' | 'credit', from, to }] }
//
//   kind   'read'    what the reader (OCR or AI) found in the picture; `by` is null, `source` is
//                    the reader ("ocr", "claude", "mock"), and every change goes from null
//          'entered' amounts typed by hand with nothing read first; `by` is who typed them
//          'edited'  a person changed an amount the reader found, or one that was already saved
//   stage  'before_save' for a correction made on the amounts screen before the invoice was saved
//          'after_save'  for a correction made later (on the final amount screen or in history)
//          null          for 'read' and 'entered'
//   by     the phone number of the agent who made the change, or null for the reader
//
// Amounts are exact decimal strings, as everywhere else. `from` is null where nothing was there.

export const MAX_EVENTS = 500;
// Corrections by one person to the same invoice this close together are one edit: someone typing
// "1", "12", "125" with pauses should leave one line, from the first value to the last.
export const MERGE_WINDOW_MS = 30_000;

const FIELDS = ['debit', 'credit'];
const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';

// The same amount in the same spelling, so "5", "5.00" and " 5 " are not a change. Blank counts as
// 0 (that is how the calculation treats it). Text that is not an amount is kept as it came.
function canon(value) {
  if (isBlank(value)) return unitsToString(0n);
  const parsed = parseAmount(String(value), { allowNegative: false });
  return parsed.ok ? unitsToString(parsed.units) : String(value).trim();
}

// Field-by-field differences between two sets of amounts. `from` keeps null when the reader found
// nothing; `to` is the saved spelling.
function diff(before, after) {
  const changes = [];
  for (const field of FIELDS) {
    if (canon(before[field]) === canon(after[field])) continue;
    changes.push({
      field,
      from: isBlank(before[field]) ? null : canon(before[field]),
      to: canon(after[field]),
    });
  }
  return changes;
}

const event = (at, by, kind, stage, source, changes) => ({ at, by, kind, stage, source, changes });

// The first events of a new invoice. `worked` is the saved debit and credit; `reading` is what
// the reader found ({ provider, at, debit, credit }) or null when nothing was read.
export function firstEvents({ at, by, worked, reading }) {
  if (!reading) {
    return [
      event(
        at,
        by,
        'entered',
        null,
        null,
        FIELDS.map((field) => ({ field, from: null, to: canon(worked[field]) })),
      ),
    ];
  }
  const found = FIELDS.filter((f) => !isBlank(reading[f])).map((field) => ({
    field,
    from: null,
    to: canon(reading[field]),
  }));
  const events = [event(reading.at, null, 'read', null, reading.provider, found)];
  const fixes = diff(reading, worked);
  if (fixes.length > 0)
    events.push(event(at, by, 'edited', 'before_save', reading.provider, fixes));
  return events;
}

// Adds a correction made after the invoice was saved. Returns the new audit list (the old one is
// not changed); the same list when nothing differs.
export function withEdit(audit, { at, by, before, after, nowMs }) {
  const changes = diff(before, after);
  if (changes.length === 0) return audit;
  const list = [...audit];
  const last = list.at(-1);
  if (
    last &&
    last.kind === 'edited' &&
    last.stage === 'after_save' &&
    last.by === by &&
    nowMs - Date.parse(last.at) <= MERGE_WINDOW_MS
  ) {
    // Fold into the previous line: its "from" stays, its "to" moves, and an amount that is back
    // where it started drops out (and the whole line, if nothing is left).
    const started = { ...before };
    for (const c of last.changes) started[c.field] = c.from;
    const merged = diff(started, after);
    list.pop();
    if (merged.length > 0) list.push({ ...last, at, changes: merged });
    return list;
  }
  list.push(event(at, by, 'edited', 'after_save', null, changes));
  // Never grow without end: past the cap the oldest correction after the first two lines goes.
  if (list.length > MAX_EVENTS) list.splice(2, list.length - MAX_EVENTS);
  return list;
}
