import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, storeSession } from './helpers.jsx';
import { exportPath, saveFile } from '../src/export/exportApi.js';
import { localDay } from '../src/history/dates.js';

vi.mock('../src/invoices/invoiceApi.js', () => ({
  uploadInvoice: vi.fn(),
  getInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
  fetchInvoiceImage: vi.fn(),
  extractInvoice: vi.fn(),
}));
const platform = vi.hoisted(() => ({
  isNative: vi.fn(() => false),
  platformName: vi.fn(() => 'web'),
}));
vi.mock('../src/platform/platform.js', () => platform);

const ASHA = '+919876500002';
const summary = (over = {}) => ({
  count: 2,
  debit: '1250.50',
  credit: '400.00',
  net: '850.50',
  signedNet: '850.50',
  type: 'debit',
  ...over,
});
const entry = (over = {}) => ({
  id: 'f'.repeat(32),
  createdAt: '2026-11-19T12:30:00.000Z',
  debit: '1250.50',
  credit: '400.00',
  net: '850.50',
  netRounded: '850.50',
  type: 'debit',
  method: 'ocr',
  ...over,
});
const agent = (over = {}) => ({
  phone: ASHA,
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
  platform.isNative.mockReturnValue(false);
  user = userEvent.setup();
});

// A fetch that answers the pages' normal calls and the export downloads. `download` decides what
// an export request gets; every request is recorded in `calls`.
function stubFetch({ routes, download }) {
  const calls = [];
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const mock = vi.fn(async (url, init = {}) => {
    calls.push({ url, headers: init.headers ?? {} });
    const path = url.replace(/^\/api/, '');
    if (/\/export\?/.test(path)) return download(path);
    const handler = routes[path.split('?')[0]];
    if (!handler) throw new Error(`Unexpected request: ${path}`);
    return json(...handler);
  });
  vi.stubGlobal('fetch', mock);
  return calls;
}

const file = (name = 'ledgerly-2026-11-19.xlsx', type = 'application/octet-stream') => ({
  ok: true,
  status: 200,
  headers: new Headers({ 'Content-Disposition': `attachment; filename="${name}"` }),
  blob: async () => new Blob(['file'], { type }),
});

const agentRoutes = {
  '/auth/me': [200, { phone: ASHA, name: 'Asha Rao', role: 'agent', expiresAt: 'x' }],
  '/my-totals': [200, summary()],
  '/history': [
    200,
    { entries: [entry(), entry({ id: 'e'.repeat(32) })], total: 2, limit: 20, offset: 0 },
  ],
};
const adminRoutes = {
  '/auth/me': [
    200,
    { phone: '+919999900000', name: 'Superadmin', role: 'superadmin', expiresAt: 'x' },
  ],
  '/agents': [200, { agents: [agent()], total: summary() }],
  [`/agents/${encodeURIComponent(ASHA)}`]: [
    200,
    { agent: agent(), entries: [entry()], total: 1, limit: 50, offset: 0 },
  ],
};

describe('export addresses', () => {
  it('leaves blank filters out and sends the person’s time zone', () => {
    const path = exportPath('/history/export', 'csv', {
      q: ' 500 ',
      type: '',
      from: undefined,
      to: null,
    });
    const url = new URL(path, 'http://x');
    expect(url.pathname).toBe('/history/export');
    expect(url.searchParams.get('format')).toBe('csv');
    expect(url.searchParams.get('q')).toBe('500');
    expect([...url.searchParams.keys()].sort()).toEqual(['format', 'q', 'tz']);
    expect(url.searchParams.get('tz')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it('writes a date the way a date box holds it, on the local calendar', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('saving the file', () => {
  it('downloads it in a browser, under the name the server chose', async () => {
    const clicks = [];
    const spy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      clicks.push([this.download, this.href]);
    });
    await saveFile(new Blob(['x']), 'ledgerly-test.csv');
    expect(clicks).toEqual([['ledgerly-test.csv', 'blob:mock/1']]);
    spy.mockRestore();
  });

  it('opens the share sheet inside the phone app, where a web view cannot download', async () => {
    platform.isNative.mockReturnValue(true);
    const share = vi.fn().mockResolvedValue();
    vi.stubGlobal('navigator', { canShare: () => true, share });
    await saveFile(new Blob(['x']), 'ledgerly-test.pdf');
    expect(share).toHaveBeenCalledOnce();
    expect(share.mock.calls[0][0].files[0].name).toBe('ledgerly-test.pdf');
  });

  it('treats closing the share sheet as fine', async () => {
    platform.isNative.mockReturnValue(true);
    const share = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('closed'), { name: 'AbortError' }));
    vi.stubGlobal('navigator', { canShare: () => true, share });
    await expect(saveFile(new Blob(['x']), 'a.pdf')).resolves.toBeUndefined();
  });
});

describe('Export on the History page (agent)', () => {
  async function open(download) {
    storeSession({ phone: ASHA });
    const calls = stubFetch({ routes: agentRoutes, download });
    renderApp('/history');
    await screen.findByRole('heading', { level: 2, name: 'Export' });
    return calls;
  }

  it('offers CSV, Excel and PDF, says how many invoices the file holds, and downloads one', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const calls = await open(() => file('ledgerly-2026-11-19.xlsx'));
    const panel = screen.getByTestId('export-panel');
    await waitFor(() => expect(panel).toHaveTextContent('Download the 2 invoices shown above'));
    for (const name of ['Download CSV', 'Download Excel', 'Download PDF']) {
      expect(within(panel).getByRole('button', { name })).toBeEnabled();
    }
    await user.click(within(panel).getByRole('button', { name: 'Download Excel' }));
    await waitFor(() => expect(panel).toHaveTextContent('Saved ledgerly-2026-11-19.xlsx'));
    const sent = calls.find((c) => c.url.includes('/history/export'));
    expect(sent.url).toMatch(/^\/api\/history\/export\?format=xlsx&tz=/);
    expect(sent.headers.Authorization).toBe('Bearer tok-123');
    expect(click).toHaveBeenCalledOnce();
    click.mockRestore();
  });

  it('exports what the filters show, not everything', async () => {
    const calls = await open(() => file('a.csv'));
    await user.selectOptions(screen.getByLabelText('Show'), 'credit');
    await user.type(screen.getByLabelText('Search'), '500');
    await user.type(screen.getByLabelText('From'), '2026-11-01');
    await waitFor(() => {
      expect(calls.at(-1).url).toContain('type=credit'); // the list reloaded with the filters
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('/history/export'))).toBe(true));
    const url = new URL(calls.find((c) => c.url.includes('/history/export')).url, 'http://x');
    expect(url.searchParams.get('format')).toBe('csv');
    expect(url.searchParams.get('type')).toBe('credit');
    expect(url.searchParams.get('q')).toBe('500');
    expect(url.searchParams.get('from')).toBe(new Date(2026, 10, 1).toISOString());
    expect(url.searchParams.get('to')).toBeNull();
    click.mockRestore();
  });

  it('shows the server’s message when the file cannot be made, and lets the person retry', async () => {
    let first = true;
    await open(async () => {
      if (first) {
        first = false;
        return {
          ok: false,
          status: 413,
          json: async () => ({ error: 'Choose fewer days and try again.' }),
        };
      }
      return file('ok.pdf');
    });
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose fewer days and try again.');
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() =>
      expect(screen.getByTestId('export-panel')).toHaveTextContent('Saved ok.pdf'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    click.mockRestore();
  });

  it('disables all three buttons while a file is being made', async () => {
    let finish;
    await open(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(file('late.csv'));
        }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('button', { name: 'Preparing CSV file' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download Excel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled());
  });

  it('has nothing to download when nothing matches', async () => {
    storeSession({ phone: ASHA });
    stubFetch({
      routes: {
        ...agentRoutes,
        '/history': [200, { entries: [], total: 0, limit: 20, offset: 0 }],
      },
      download: () => file(),
    });
    renderApp('/history');
    const panel = await screen.findByTestId('export-panel');
    await waitFor(() => expect(panel).toHaveTextContent('Nothing to download'));
    for (const b of within(panel).getAllByRole('button')) expect(b).toBeDisabled();
  });
});

describe('Export on the superadmin pages', () => {
  it('exports every agent for the dates picked, with quick ranges', async () => {
    storeSession({ phone: '+919999900000' });
    const calls = stubFetch({ routes: adminRoutes, download: () => file('all.xlsx') });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp('/admin');
    const panel = await screen.findByTestId('export-panel');
    expect(panel).toHaveTextContent('every agent’s invoices');

    await user.click(within(panel).getByRole('button', { name: 'Today' }));
    const today = localDay(new Date());
    expect(within(panel).getByLabelText('From')).toHaveValue(today);
    expect(within(panel).getByLabelText('To')).toHaveValue(today);

    await user.click(within(panel).getByRole('button', { name: 'Download Excel' }));
    await waitFor(() => expect(panel).toHaveTextContent('Saved all.xlsx'));
    const url = new URL(calls.find((c) => c.url.includes('/export')).url, 'http://x');
    expect(url.pathname).toBe('/api/agents/export');
    expect(url.searchParams.get('format')).toBe('xlsx');
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    expect(url.searchParams.get('from')).toBe(start.toISOString());
    expect(Date.parse(url.searchParams.get('to')) - start.getTime()).toBe(24 * 3600 * 1000 - 1);

    await user.click(within(panel).getByRole('button', { name: 'Every day' }));
    expect(within(panel).getByLabelText('From')).toHaveValue('');
    click.mockRestore();
  });

  it('refuses a From date after the To date', async () => {
    storeSession({ phone: '+919999900000' });
    stubFetch({ routes: adminRoutes, download: () => file() });
    renderApp('/admin');
    const panel = await screen.findByTestId('export-panel');
    await user.type(within(panel).getByLabelText('From'), '2026-11-20');
    await user.type(within(panel).getByLabelText('To'), '2026-11-10');
    expect(within(panel).getByRole('alert')).toHaveTextContent('From date is after the To date');
    expect(within(panel).getByRole('button', { name: 'Download CSV' })).toBeDisabled();
  });

  it('exports one agent from their page', async () => {
    storeSession({ phone: '+919999900000' });
    const calls = stubFetch({ routes: adminRoutes, download: () => file('asha.csv') });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderApp(`/admin/agents/${encodeURIComponent(ASHA)}`);
    const panel = await screen.findByTestId('export-panel');
    expect(panel).toHaveTextContent('Asha Rao’s invoices');
    await user.click(within(panel).getByRole('button', { name: 'Download CSV' }));
    await waitFor(() => expect(panel).toHaveTextContent('Saved asha.csv'));
    const url = new URL(calls.find((c) => c.url.includes('/export')).url, 'http://x');
    expect(url.pathname).toBe(`/api/agents/${encodeURIComponent(ASHA)}/export`);
    expect(url.searchParams.has('from')).toBe(false);
    click.mockRestore();
  });
});
