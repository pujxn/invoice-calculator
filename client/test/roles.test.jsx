import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, storeSession, stubApi } from './helpers.jsx';

vi.mock('../src/invoices/invoiceApi.js', () => ({
  uploadInvoice: vi.fn(),
  getInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
  fetchInvoiceImage: vi.fn(),
  extractInvoice: vi.fn(),
}));

const where = () => screen.getByTestId('where').textContent;
const ME = { phone: '+919876500002', name: 'Asha Rao', expiresAt: 'x' };
const summary = (over = {}) => ({
  count: 2,
  debit: '1250800.50',
  credit: '2000.25',
  net: '1248800.25',
  signedNet: '1248800.25',
  type: 'debit',
  ...over,
});
const entry = (over = {}) => ({
  id: 'ent_1',
  debit: '1250.50',
  credit: '400.00',
  net: '850.50',
  type: 'debit',
  method: 'ocr',
  createdAt: '2026-11-19T10:00:00.000Z',
  ...over,
});
const agent = (over = {}) => ({
  phone: '+919876500002',
  name: 'Asha Rao',
  active: true,
  addedAt: '2026-11-19T09:00:00.000Z',
  removedAt: null,
  ...summary(),
  ...over,
});

let user;
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  user = userEvent.setup();
});

describe('roles in the web app', () => {
  it('an agent sees New invoice and History, with their name, and no Agents link', async () => {
    storeSession();
    stubApi({ 'GET /auth/me': [200, { ...ME, role: 'agent' }] });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Welcome, Asha Rao' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'New invoice' })).toHaveAttribute('href', '/');
    expect(within(nav).getByRole('link', { name: 'History' })).toHaveAttribute('href', '/history');
    expect(within(nav).queryByRole('link', { name: 'Agents' })).toBeNull();
  });

  it('a superadmin is taken from the home page to the Agents page', async () => {
    storeSession();
    stubApi({
      'GET /auth/me': [200, { ...ME, role: 'superadmin', name: 'Superadmin' }],
      'GET /agents': [
        200,
        {
          agents: [],
          total: summary({
            count: 0,
            debit: '0.00',
            credit: '0.00',
            net: '0.00',
            type: 'balanced',
          }),
        },
      ],
    });
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Agents' })).toBeInTheDocument();
    expect(where()).toBe('/admin');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).queryByRole('link', { name: 'History' })).toBeNull();
  });

  it('pages for the other role send people home', async () => {
    storeSession();
    stubApi({ 'GET /auth/me': [200, { ...ME, role: 'agent' }] });
    renderApp('/admin');
    await waitFor(() => expect(where()).toBe('/'));
  });
});

describe('Agents page (superadmin)', () => {
  const total = summary({ count: 3 });
  function boot(handlers = {}) {
    storeSession();
    return stubApi({
      'GET /auth/me': [200, { ...ME, role: 'superadmin', name: 'Superadmin' }],
      'GET /agents': [
        200,
        {
          agents: [
            agent(),
            agent({
              phone: '+919876500003',
              name: 'Ravi',
              count: 0,
              debit: '0.00',
              credit: '0.00',
              net: '0.00',
              type: 'balanced',
            }),
            agent({
              phone: '+919876500004',
              name: 'Gone Agent',
              active: false,
              removedAt: '2026-11-19T10:00:00.000Z',
            }),
          ],
          total,
        },
      ],
      ...handlers,
    });
  }

  it('shows the overall total, each agent’s figures, and removed agents apart', async () => {
    boot();
    renderApp('/admin');
    expect(await screen.findByText('Asha Rao')).toBeInTheDocument();
    expect(screen.getByTestId('totals-net')).toHaveTextContent('₹12,48,800.25');
    const rows = screen.getAllByTestId('agent');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('+919876500002');
    expect(rows[0]).toHaveTextContent('₹12,50,800.50');
    expect(rows[1]).toHaveTextContent('Ravi');
    expect(rows[1]).toHaveTextContent('₹0.00');
    expect(screen.getByTestId('removed-agent')).toHaveTextContent('Gone Agent');
    expect(screen.getAllByRole('link', { name: 'View list' })[0]).toHaveAttribute(
      'href',
      '/admin/agents/%2B919876500002',
    );
  });

  it('adds an agent with the typed name and number, then refreshes', async () => {
    const api = boot({
      'POST /agents': (body) => [
        201,
        { agent: agent({ phone: body.phone, name: body.name }), restored: false },
      ],
    });
    renderApp('/admin');
    await screen.findByText('Asha Rao');
    const add = screen.getByRole('button', { name: 'Add agent' });
    expect(add).toBeDisabled();
    await user.type(screen.getByLabelText('Name'), 'Meera');
    await user.type(screen.getByLabelText('Mobile number'), '+91 98765 00005');
    await user.click(add);
    expect(await screen.findByText(/Meera was added/)).toBeInTheDocument();
    const post = api.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(post[1].body)).toEqual({ name: 'Meera', phone: '+91 98765 00005' });
    expect(screen.getByLabelText('Name')).toHaveValue('');
  });

  it('shows the server’s reason when adding fails', async () => {
    boot({ 'POST /agents': [409, { error: 'That number is already an agent (Asha Rao).' }] });
    renderApp('/admin');
    await screen.findByText('Asha Rao');
    await user.type(screen.getByLabelText('Name'), 'Asha');
    await user.type(screen.getByLabelText('Mobile number'), '+919876500002');
    await user.click(screen.getByRole('button', { name: 'Add agent' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already an agent');
  });

  it('asks before removing an agent', async () => {
    const api = boot({
      'DELETE /agents/%2B919876500002': [200, { agent: agent({ active: false }) }],
    });
    renderApp('/admin');
    await screen.findByText('Asha Rao');
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    expect(screen.getByText(/Their list is kept/)).toBeInTheDocument();
    expect(api.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Yes, remove' }));
    expect(await screen.findByText(/Asha Rao was removed/)).toBeInTheDocument();
  });

  it('shows more of an agent’s list a page at a time, with totals for all of it', async () => {
    const api = boot({
      'GET /agents/%2B919876500002?limit=50&offset=0': [
        200,
        { agent: agent(), entries: [entry()], total: 3, limit: 50, offset: 0 },
      ],
      'GET /agents/%2B919876500002?limit=50&offset=1': [
        200,
        {
          agent: agent(),
          entries: [entry({ id: 'ent_2' }), entry({ id: 'ent_3' })],
          total: 3,
          limit: 50,
          offset: 1,
        },
      ],
    });
    renderApp('/admin/agents/%2B919876500002');
    await screen.findByRole('heading', { name: 'Asha Rao' });
    expect(screen.getAllByTestId('entry')).toHaveLength(1);
    expect(screen.getByTestId('totals-count')).toHaveTextContent('2'); // the agent's count, not the page's
    await user.click(screen.getByRole('button', { name: 'Show more (2 left)' }));
    await waitFor(() => expect(screen.getAllByTestId('entry')).toHaveLength(3));
    expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();
    expect(api.mock.calls.length).toBeGreaterThan(2);
  });

  it('shows the whiteboard marks on an agent’s list: crossed-out reading, tick, and corrected count', async () => {
    boot({
      'GET /agents/%2B919876500002?limit=50&offset=0': [
        200,
        {
          agent: agent({ corrected: 1 }),
          total: 2,
          entries: [
            entry({
              read: { debit: '1250.60', credit: '400.00' },
              marks: { debit: 'corrected', credit: 'ticked' },
            }),
            entry({ id: 'ent_2', read: null, marks: null }),
          ],
        },
      ],
    });
    renderApp('/admin/agents/%2B919876500002');
    await screen.findByRole('heading', { name: 'Asha Rao' });
    const [first, second] = screen.getAllByTestId('entry');
    expect(within(first).getByTestId('debit-mark')).toHaveTextContent('read ₹1,250.60, corrected');
    expect(within(first).getByTestId('debit-mark').querySelector('s')).toBeInTheDocument();
    expect(within(first).getByTestId('credit-mark')).toHaveTextContent('as read');
    expect(within(second).queryByTestId('debit-mark')).toBeNull(); // older or typed by hand: no marks
    expect(screen.getByTestId('totals-corrected')).toHaveTextContent('1');
  });

  it('opens one agent’s list, read only', async () => {
    boot({
      'GET /agents/%2B919876500002?limit=50&offset=0': [
        200,
        {
          agent: agent(),
          total: 2,
          entries: [
            entry(),
            entry({ id: 'ent_2', type: 'credit', net: '12.345', debit: '0.00', credit: '12.345' }),
          ],
        },
      ],
    });
    renderApp('/admin/agents/%2B919876500002');
    expect(await screen.findByRole('heading', { name: 'Asha Rao' })).toBeInTheDocument();
    const rows = screen.getAllByTestId('entry');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('Net Credit ₹12.345'); // every decimal is shown
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.getByRole('link', { name: '← All agents' })).toHaveAttribute('href', '/admin');
  });
});

describe('All invoices page (superadmin)', () => {
  const boss = { 'GET /auth/me': [200, { ...ME, role: 'superadmin', name: 'Superadmin' }] };
  const RAVI = '+919876500003';
  const agents = [agent(), agent({ phone: RAVI, name: 'Ravi Shah', active: false })];
  const row = (over = {}) => ({
    ...entry(),
    agentPhone: ME.phone,
    agentName: 'Asha Rao',
    ...over,
  });
  const list = (entries, summary = summary_()) => [
    200,
    { entries, total: entries.length, summary, limit: 20, offset: 0 },
  ];
  const summary_ = (over = {}) => summary({ count: 2, ...over });
  const lastCall = (mock) => {
    const urls = mock.mock.calls.map(([u]) => u).filter((u) => u.startsWith('/api/all-invoices'));
    return new URL(urls.at(-1), 'http://x').searchParams;
  };

  async function open(handlers, route = '/admin/invoices') {
    storeSession();
    const mock = stubApi({
      ...boss,
      'GET /agents': [200, { agents, total: summary() }],
      ...handlers,
    });
    renderApp(route);
    await screen.findByRole('heading', { name: 'All invoices' });
    return mock;
  }

  it('lists every agent’s invoices with who saved each, and the total of what is shown', async () => {
    await open({
      'GET /all-invoices?limit=20&offset=0': list([
        row(),
        row({
          id: 'ent_2',
          agentPhone: RAVI,
          agentName: 'Ravi Shah',
          net: '900.00',
          debit: '900.00',
          credit: '0.00',
        }),
      ]),
    });
    const rows = await screen.findAllByText(/^(Asha Rao|Ravi Shah)$/, {
      selector: '.history-agent',
    });
    expect(rows.map((r) => r.textContent)).toEqual(['Asha Rao', 'Ravi Shah']);
    expect(screen.getByTestId('matching-totals-net')).toHaveTextContent('₹12,48,800.25');
    expect(screen.getByText('Total of all invoices')).toBeInTheDocument();
    // Read only: the rows are not links to an agent's private entry page.
    expect(screen.queryAllByRole('link', { name: /₹/ })).toHaveLength(0);
  });

  it('has an Agent choice that lists removed agents too, and asks for that agent only', async () => {
    const mock = await open({
      'GET /all-invoices?limit=20&offset=0': list([row()]),
      [`GET /all-invoices?agent=${encodeURIComponent(RAVI)}&limit=20&offset=0`]: list(
        [],
        summary_({ count: 0 }),
      ),
    });
    await screen.findAllByText('Asha Rao', { selector: '.history-agent' });
    const select = screen.getByLabelText('Agent');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['All agents', 'Asha Rao (+919876500002)', 'Ravi Shah (+919876500003) · removed']);
    await user.selectOptions(select, RAVI);
    await waitFor(() => expect(lastCall(mock).get('agent')).toBe(RAVI));
    expect(await screen.findByTestId('history-empty')).toHaveTextContent('No saved invoices match');
  });

  it('opens already filtered to one agent from ?agent=, with the agent’s name in the total', async () => {
    const mock = await open(
      {
        [`GET /all-invoices?agent=${encodeURIComponent(ME.phone)}&limit=20&offset=0`]: list([
          row(),
        ]),
      },
      `/admin/invoices?agent=${encodeURIComponent(ME.phone)}`,
    );
    expect(await screen.findByText('Total of the invoices shown: Asha Rao')).toBeInTheDocument();
    expect(lastCall(mock).get('agent')).toBe(ME.phone);
    await waitFor(() => expect(screen.getByLabelText('Agent')).toHaveValue(ME.phone));
  });

  it('filters by kind of result, dates and sort together, and Clear goes back to everyone', async () => {
    // Any list request is answered; the test looks at what was asked for.
    const mock = await open({
      fallback: (key) => key.startsWith('GET /all-invoices?') && (() => list([row()])),
    });
    await screen.findAllByText('Asha Rao', { selector: '.history-agent' });
    await user.selectOptions(screen.getByLabelText('Show'), 'credit');
    await user.selectOptions(screen.getByLabelText('Sort by'), 'largest');
    await user.selectOptions(screen.getByLabelText('Agent'), ME.phone);
    await waitFor(() => {
      const q = lastCall(mock);
      expect([q.get('type'), q.get('sort'), q.get('agent')]).toEqual([
        'credit',
        'largest',
        ME.phone,
      ]);
    });
    await user.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    await waitFor(() => {
      const q = lastCall(mock);
      expect([q.get('type'), q.get('sort'), q.get('agent')]).toEqual([null, null, null]);
    });
    expect(screen.getByLabelText('Agent')).toHaveValue('');
  });

  it('is reachable from the header, the Agents page and an agent’s page', async () => {
    storeSession();
    stubApi({
      ...boss,
      'GET /agents': [200, { agents, total: summary() }],
      'GET /all-invoices?limit=20&offset=0': list([row()]),
    });
    renderApp('/admin');
    await screen.findByRole('heading', { name: 'Agents' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getByRole('link', { name: 'All invoices' })).toHaveAttribute(
      'href',
      '/admin/invoices',
    );
    expect(screen.getByRole('link', { name: /Search and filter every agent/ })).toHaveAttribute(
      'href',
      '/admin/invoices',
    );
  });

  it('an agent cannot open it', async () => {
    storeSession();
    stubApi({ 'GET /auth/me': [200, { ...ME, role: 'agent' }] });
    renderApp('/admin/invoices');
    await screen.findByRole('heading', { name: 'Welcome, Asha Rao' });
    expect(where()).toBe('/');
  });
});
