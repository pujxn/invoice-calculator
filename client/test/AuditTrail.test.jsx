import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import AuditTrail, { countEdits } from '../src/history/AuditTrail.jsx';
import { renderApp, storeSession, stubApi } from './helpers.jsx';

const ME = '+447700900123';
const id = 'f'.repeat(32);
const AUTH = { 'GET /auth/me': [200, { phone: ME, expiresAt: 'x' }] };

const trail = [
  {
    at: '2026-11-19T12:29:00.000Z',
    by: null,
    kind: 'read',
    stage: null,
    source: 'ocr',
    changes: [
      { field: 'debit', from: null, to: '1250.00' },
      { field: 'credit', from: null, to: '400.00' },
    ],
  },
  {
    at: '2026-11-19T12:30:00.000Z',
    by: ME,
    kind: 'edited',
    stage: 'before_save',
    source: 'ocr',
    changes: [{ field: 'debit', from: '1250.00', to: '1520.00' }],
  },
  {
    at: '2026-11-20T08:00:00.000Z',
    by: '+919999900001',
    kind: 'edited',
    stage: 'after_save',
    source: null,
    changes: [{ field: 'credit', from: null, to: '450.00' }],
  },
];

describe('AuditTrail', () => {
  it('lists what was read, then each correction with who and old and new values', () => {
    render(<AuditTrail audit={trail} me={ME} />);
    expect(screen.getByRole('heading', { name: 'Edit history' })).toBeInTheDocument();
    expect(screen.getByTestId('audit-summary')).toHaveTextContent('Amounts were changed 2 times.');
    const events = screen.getAllByTestId('audit-event');
    expect(events).toHaveLength(3);

    expect(events[0]).toHaveTextContent('Read by Local OCR');
    expect(events[0]).toHaveTextContent('Debit ₹1,250.00');
    expect(events[0]).toHaveTextContent('Credit ₹400.00');
    expect(events[0]).not.toHaveTextContent('by you');

    expect(events[1]).toHaveTextContent('Corrected before saving');
    expect(events[1]).toHaveTextContent('by you');
    expect(within(events[1]).getByText('₹1,250.00')).toBeInTheDocument();
    expect(within(events[1]).getByText('₹1,520.00')).toBeInTheDocument();
    expect(events[1]).toHaveTextContent('changed to');

    expect(events[2]).toHaveTextContent('Changed after saving');
    expect(events[2]).toHaveTextContent('by +919999900001');
    expect(events[2]).toHaveTextContent('nothing');
    expect(events[2]).toHaveTextContent('₹450.00');
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(3);
  });

  it('says so when nothing was changed, and when there is no history at all', () => {
    const { rerender } = render(<AuditTrail audit={[trail[0]]} me={ME} />);
    expect(screen.getByTestId('audit-summary')).toHaveTextContent(
      'No amount has been changed since it was read.',
    );
    rerender(<AuditTrail audit={[]} me={ME} />);
    expect(screen.getByTestId('audit-empty')).toHaveTextContent(/before edit history existed/);
    rerender(<AuditTrail me={ME} />);
    expect(screen.getByTestId('audit-empty')).toBeInTheDocument();
  });

  it('a single change reads "once"; typed-by-hand entries are labelled', () => {
    render(
      <AuditTrail
        me={ME}
        audit={[
          {
            at: '2026-11-19T12:30:00.000Z',
            by: ME,
            kind: 'entered',
            stage: null,
            source: null,
            changes: [{ field: 'debit', from: null, to: '10.00' }],
          },
          trail[1],
        ]}
      />,
    );
    expect(screen.getByTestId('audit-summary')).toHaveTextContent('Amounts were changed once.');
    expect(screen.getAllByTestId('audit-event')[0]).toHaveTextContent('Amounts typed by hand');
  });

  it('countEdits counts person edits only', () => {
    expect(countEdits(trail)).toBe(2);
    expect(countEdits([trail[0]])).toBe(0);
    expect(countEdits(undefined)).toBe(0);
  });
});

describe('the saved invoice page and the history list', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });
  const entry = (over = {}) => ({
    id,
    agentId: ME,
    createdAt: '2026-11-19T12:30:00.000Z',
    updatedAt: '2026-11-20T08:00:00.000Z',
    debit: '1520.00',
    credit: '450.00',
    net: '1070.00',
    netRounded: '1070.00',
    type: 'debit',
    imageRef: 'a'.repeat(32),
    method: 'ocr',
    audit: trail,
    ...over,
  });

  it('opening a saved invoice shows its edit history', async () => {
    storeSession();
    stubApi({ ...AUTH, [`GET /history/${id}`]: [200, entry()] });
    renderApp(`/history/${id}`);
    expect(await screen.findByTestId('audit-trail')).toBeInTheDocument();
    expect(screen.getAllByTestId('audit-event')).toHaveLength(3);
  });

  it('the list marks an invoice whose amounts were changed, and not one that was not', async () => {
    storeSession();
    stubApi({
      ...AUTH,
      'GET /history?limit=20&offset=0': [
        200,
        {
          entries: [entry(), entry({ id: 'e'.repeat(32), audit: [trail[0]] })],
          total: 2,
          limit: 20,
          offset: 0,
        },
      ],
    });
    renderApp('/history');
    const flags = await screen.findAllByTestId('edited-flag');
    expect(flags).toHaveLength(1);
    expect(flags[0]).toHaveTextContent('Edited');
  });
});
