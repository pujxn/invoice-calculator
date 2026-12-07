import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '../src/api.js';
import * as invoiceApi from '../src/invoices/invoiceApi.js';
import { renderApp, storeSession, stubApi } from './helpers.jsx';

vi.mock('../src/invoices/invoiceApi.js', () => ({
  uploadInvoice: vi.fn(),
  getInvoice: vi.fn(),
  deleteInvoice: vi.fn(),
  fetchInvoiceImage: vi.fn(),
  extractInvoice: vi.fn(),
  getReadingMethods: vi.fn(),
}));

const ID = 'a'.repeat(32);
const reading = (over = {}) => ({
  invoiceId: ID,
  provider: 'claude',
  model: 'claude-test',
  imageDeleted: true,
  debit: '1250.50',
  credit: '400.00',
  currency: 'INR',
  confidence: 'high',
  notes: '',
  warnings: [],
  ...over,
});
const user = () => userEvent.setup({ applyAccept: false });
const photo = () => new File(['x'], 'march.jpg', { type: 'image/jpeg' });
const debit = () => screen.getByLabelText(/^Debit/);
const credit = () => screen.getByLabelText(/^Credit/);

async function uploadAPicture() {
  storeSession();
  stubApi({ 'GET /auth/me': [200, { phone: '+447700900123', expiresAt: 'x' }] });
  invoiceApi.uploadInvoice.mockResolvedValue({
    id: ID,
    size: 1234,
    mimeType: 'image/jpeg',
    createdAt: 'x',
  });
  renderApp('/');
  await user().upload(await screen.findByTestId('file-input'), photo());
  await screen.findByText('Picture uploaded.');
}

// A reading the test finishes by hand, so the loading screen can be inspected.
function deferredRead() {
  const d = {};
  invoiceApi.extractInvoice.mockImplementationOnce(
    (id, opts) =>
      new Promise((resolve, reject) => {
        d.opts = opts;
        d.resolve = resolve;
        d.reject = reject;
        opts.signal.addEventListener('abort', () =>
          reject(new DOMException('cancelled', 'AbortError')),
        );
      }),
  );
  return d;
}

async function readIt(result = reading()) {
  invoiceApi.extractInvoice.mockResolvedValueOnce(result);
  await user().click(screen.getByRole('button', { name: 'Read amounts' }));
  await screen.findByRole('heading', { name: 'Amounts we found' });
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  invoiceApi.deleteInvoice.mockResolvedValue({ ok: true });
});

describe('reading the amounts', () => {
  it('offers Read amounts next to Replace and Remove once a picture is uploaded', async () => {
    await uploadAPicture();
    expect(screen.getByRole('button', { name: 'Read amounts' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Replace picture' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('shows a loading state while reading, with Cancel, and nothing else to click', async () => {
    await uploadAPicture();
    const read = deferredRead();
    await user().click(screen.getByRole('button', { name: 'Read amounts' }));

    expect(await screen.findByText(/Reading your invoice/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Reading your invoice');
    expect(screen.getByAltText('Preview of march.jpg')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Read amounts' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replace picture' })).toBeNull();
    expect(invoiceApi.extractInvoice).toHaveBeenCalledWith(ID, {
      token: 'tok-123',
      signal: expect.any(AbortSignal),
    });

    await act(async () => read.resolve(reading()));
    expect(await screen.findByRole('heading', { name: 'Amounts we found' })).toBeInTheDocument();
  });

  it('Cancel stops the reading and keeps the picture', async () => {
    await uploadAPicture();
    const read = deferredRead();
    await user().click(screen.getByRole('button', { name: 'Read amounts' }));
    await user().click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(read.opts.signal.aborted).toBe(true);
    expect(await screen.findByRole('button', { name: 'Read amounts' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(invoiceApi.deleteInvoice).not.toHaveBeenCalled();
  });

  it('shows the detected Debit and Credit, confidence and rupees, and drops the picture', async () => {
    await uploadAPicture();
    await readIt(reading({ notes: 'Slightly blurred.' }));
    expect(debit()).toHaveValue('1250.50');
    expect(credit()).toHaveValue('400.00');
    expect(screen.getByText(/Read with:/)).toHaveTextContent('Amounts in rupees (₹)');
    // AI said "high" for the whole picture, so both amounts are flagged high.
    expect(screen.getByTestId('debit-flag')).toHaveTextContent('High confidence');
    expect(screen.getByTestId('credit-flag')).toHaveTextContent('High confidence');
    expect(screen.getByText('Slightly blurred.')).toBeInTheDocument();
    expect(screen.getByText(/Read from your picture by AI/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    // The server deleted the picture, so the screen lets go of it too.
    expect(screen.queryByAltText('Preview of march.jpg')).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock/1');
  });

  it('says plainly when the values come from the demo (mock) reader', async () => {
    await uploadAPicture();
    await readIt(reading({ provider: 'mock' }));
    expect(screen.getByText(/Demo values, not read from your picture/)).toBeInTheDocument();
  });

  it('shows only the Debit and Credit boxes: no table of lines', async () => {
    await uploadAPicture();
    await readIt(reading({ lineItems: [{ description: 'Parts', column: 'debit', amount: '1' }] }));
    expect(debit()).toHaveValue('1250.50');
    expect(credit()).toHaveValue('400.00');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText(/Lines found on the invoice/)).toBeNull();
    expect(screen.queryByText('Parts')).toBeNull();
  });

  it('shows warnings to check, and a missing amount as a blank box', async () => {
    await uploadAPicture();
    await readIt(
      reading({
        debit: null,
        confidence: 'low',
        warnings: [
          { field: 'debit', code: 'ambiguous', message: '"1,234" could mean 1,234 or 1.234.' },
          { field: 'general', code: 'x', message: 'Second warning.' },
        ],
      }),
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Please check:');
    expect(within(alert).getAllByRole('listitem')).toHaveLength(2);
    expect(alert).toHaveTextContent('could mean 1,234 or 1.234');
    expect(debit()).toHaveValue('');
    expect(
      screen.getByText('No Debit amount found. Leave blank if the invoice has none.'),
    ).toBeInTheDocument();
    // The empty box has no flag; the amount that was read is flagged low.
    expect(screen.queryByTestId('debit-flag')).toBeNull();
    expect(screen.getByTestId('credit-flag')).toHaveTextContent('Low confidence');
    expect(credit()).toHaveValue('400.00');
  });

  it('flags each amount on its own: high in green, low in pink with a line to double-check', async () => {
    await uploadAPicture();
    await readIt(
      reading({
        provider: 'ocr',
        confidence: 'medium',
        amountConfidence: { debit: 'high', credit: 'low' },
      }),
    );
    const debitFlag = screen.getByTestId('debit-flag');
    const creditFlag = screen.getByTestId('credit-flag');
    expect(debitFlag).toHaveTextContent('High confidence');
    expect(debitFlag).toHaveClass('flag', 'high');
    expect(creditFlag).toHaveTextContent('Low confidence');
    expect(creditFlag).toHaveClass('flag', 'low');
    expect(debit()).toHaveAccessibleDescription(/Every reading agreed on this amount/);
    expect(credit()).toHaveAccessibleDescription(/Please double-check this amount/);
    expect(credit()).toHaveClass('flagged-low');
  });

  it('drops the flag once the person changes the amount, and brings it back on reset', async () => {
    await uploadAPicture();
    await readIt(reading({ provider: 'ocr', amountConfidence: { debit: 'low', credit: 'high' } }));
    await user().clear(debit());
    await user().type(debit(), '1250.60');
    expect(screen.queryByTestId('debit-flag')).toBeNull();
    expect(debit()).not.toHaveClass('flagged-low');
    expect(screen.getByTestId('credit-flag')).toHaveTextContent('High confidence');
    await user().click(screen.getByRole('button', { name: 'Reset to what was found' }));
    expect(screen.getByTestId('debit-flag')).toHaveTextContent('Low confidence');
  });
});

describe('crossing out a reading the person corrected', () => {
  it('shows the reading crossed out under a changed amount, and nothing under a kept one', async () => {
    await uploadAPicture();
    await readIt();
    expect(screen.queryByTestId('debit-was')).toBeNull();
    await user().clear(debit());
    await user().type(debit(), '1250');
    const was = screen.getByTestId('debit-was');
    expect(was).toHaveTextContent('The reading was ₹1,250.50. What you typed counts.');
    expect(was.querySelector('s')).toHaveTextContent('₹1,250.50');
    expect(screen.queryByTestId('credit-was')).toBeNull();
    // The same amount written another way is not a correction.
    await user().clear(debit());
    await user().type(debit(), '1,250.5');
    expect(screen.queryByTestId('debit-was')).toBeNull();
  });

  it('says when nothing was read and the person typed an amount', async () => {
    await uploadAPicture();
    await readIt(reading({ credit: null }));
    await user().type(credit(), '75');
    expect(screen.getByTestId('credit-was')).toHaveTextContent('Nothing was read here');
  });

  it('shows nothing for an invoice typed by hand', async () => {
    await uploadAPicture();
    await user().click(screen.getByRole('button', { name: /Type the amounts/ }));
    await user().type(debit(), '10');
    expect(screen.queryByTestId('debit-was')).toBeNull();
  });
});

describe('typing the amounts by hand', () => {
  it('is always offered next to Read amounts, and skips the AI', async () => {
    await uploadAPicture();
    await user().click(screen.getByRole('button', { name: 'Type the amounts instead' }));
    expect(await screen.findByRole('heading', { name: 'Enter the amounts' })).toBeInTheDocument();
    expect(invoiceApi.extractInvoice).not.toHaveBeenCalled();
    // The picture is not needed any more, so it is deleted.
    expect(invoiceApi.deleteInvoice).toHaveBeenCalledWith(ID, 'tok-123');
    expect(debit()).toHaveValue('');
    expect(credit()).toHaveValue('');
    expect(screen.queryByText(/Confidence/)).toBeNull();
    expect(screen.queryByText(/No Debit amount found/)).toBeNull();
    await user().type(debit(), '75.5');
    expect(debit()).toHaveValue('75.5');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('works after reading failed', async () => {
    await uploadAPicture();
    invoiceApi.extractInvoice.mockRejectedValueOnce(
      new ApiError(502, 'The AI service had a problem.', {}),
    );
    await user().click(screen.getByRole('button', { name: 'Read amounts' }));
    await screen.findByRole('alert');
    await user().click(screen.getByRole('button', { name: 'Type the amounts instead' }));
    expect(await screen.findByRole('heading', { name: 'Enter the amounts' })).toBeInTheDocument();
    expect(screen.queryByText('The AI service had a problem.')).toBeNull();
  });
});

describe('when reading fails', () => {
  async function failWith(error) {
    await uploadAPicture();
    invoiceApi.extractInvoice.mockRejectedValueOnce(error);
    await user().click(screen.getByRole('button', { name: 'Read amounts' }));
  }

  it('shows the message, keeps the picture and lets the user try again', async () => {
    await failWith(new ApiError(504, 'Reading the invoice took too long. Please try again.', {}));
    expect(await screen.findByRole('alert')).toHaveTextContent('took too long');
    expect(screen.getByAltText('Preview of march.jpg')).toBeInTheDocument();
    await readIt();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(invoiceApi.extractInvoice).toHaveBeenCalledTimes(2);
  });

  it.each([
    [422, 'We could not find an invoice in this picture.'],
    [502, 'The AI gave an answer we could not use. Try again.'],
    [409, 'This picture is already being read.'],
    [0, 'Cannot reach the server. Check your connection and try again.'],
  ])('shows the server message for %s', async (status, message) => {
    await failWith(new ApiError(status, message, {}));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Read amounts' })).toBeEnabled();
  });

  it('says when to try again after a rate limit', async () => {
    await failWith(
      new ApiError(429, 'The AI service is busy right now.', { retryAfterSeconds: 17 }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The AI service is busy right now. Try again in 17 seconds.',
    );
  });

  it('says "1 second", not "1 seconds"', async () => {
    await failWith(new ApiError(429, 'Busy.', { retryAfterSeconds: 1 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Busy. Try again in 1 second.');
  });

  it('turns long waits into minutes', async () => {
    await failWith(new ApiError(429, 'Too many.', { retryAfterSeconds: 1800 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in 30 minutes.');
  });

  it('asks for a new upload if the picture has gone from the server', async () => {
    await failWith(new ApiError(404, 'Invoice picture not found.', {}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please upload it again');
    expect(await screen.findByRole('button', { name: 'Choose file' })).toBeInTheDocument();
  });

  it('signs the user out if the session ended', async () => {
    await failWith(new ApiError(401, 'Not signed in.', {}));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/login'));
  });

  it('uses a generic message for an unexpected error', async () => {
    await failWith(new Error('boom'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Reading the picture failed. Please try again.',
    );
  });
});

describe('editing the amounts', () => {
  it('lets the user change both values and reset them', async () => {
    await uploadAPicture();
    await readIt();
    expect(screen.queryByRole('button', { name: 'Reset to what was found' })).toBeNull();

    await user().clear(debit());
    await user().type(debit(), '1300');
    await user().clear(credit());
    expect(debit()).toHaveValue('1300');
    expect(credit()).toHaveValue('');
    expect(screen.getByText('Blank counts as none.')).toBeInTheDocument();

    await user().click(screen.getByRole('button', { name: 'Reset to what was found' }));
    expect(debit()).toHaveValue('1250.50');
    expect(credit()).toHaveValue('400.00');
    expect(screen.queryByRole('button', { name: 'Reset to what was found' })).toBeNull();
  });

  it('flags a bad entry next to the box, not with a popup', async () => {
    await uploadAPicture();
    await readIt();
    await user().clear(debit());
    await user().type(debit(), '1.0000000000001');
    expect(debit()).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Use at most 12 decimal places.')).toHaveAttribute('role', 'alert');
    expect(credit()).toHaveAttribute('aria-invalid', 'false');

    // any other amount is fine, however many decimals it has
    await user().clear(debit());
    await user().type(debit(), '12.345');
    expect(debit()).toHaveAttribute('aria-invalid', 'false');
    expect(screen.queryByText('Use at most 12 decimal places.')).toBeNull();

    await user().clear(debit());
    await user().type(debit(), '-5');
    expect(screen.getByText('Amounts cannot be negative.')).toBeInTheDocument();
    await user().clear(debit());
    await user().type(debit(), 'abc');
    expect(screen.getByText(/^Enter a number such as 1250\.50/)).toBeInTheDocument();
    await user().clear(debit());
    await user().type(debit(), '1,300.5');
    expect(debit()).toHaveAttribute('aria-invalid', 'false');
  });

  it('each box is described by its own hint', async () => {
    await uploadAPicture();
    await readIt();
    expect(debit()).toHaveAccessibleDescription(/^\s*The AI was sure of this amount\.$/);
    await user().type(debit(), 'x');
    expect(debit()).toHaveAccessibleDescription(/number such as/);
    expect(debit()).toHaveAttribute('inputmode', 'decimal');
  });
});

describe('keeping and leaving the reading', () => {
  it('keeps the edited values across a reload of this tab', async () => {
    await uploadAPicture();
    await readIt(reading());
    await user().clear(debit());
    await user().type(debit(), '999.99');
    document.body.innerHTML = '';

    stubApi({ 'GET /auth/me': [200, { phone: '+447700900123', expiresAt: 'x' }] });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Amounts we found' })).toBeInTheDocument();
    expect(debit()).toHaveValue('999.99');
    expect(credit()).toHaveValue('400.00');
    expect(screen.getByRole('button', { name: 'Reset to what was found' })).toBeInTheDocument();
  });

  it("does not show one number's reading to another", async () => {
    sessionStorage.setItem(
      'invoice-calculator.extracted',
      JSON.stringify({
        phone: '+447700900999',
        result: reading(),
        values: { debit: '1', credit: '2' },
      }),
    );
    storeSession();
    stubApi({ 'GET /auth/me': [200, { phone: '+447700900123', expiresAt: 'x' }] });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Upload your invoice' })).toBeInTheDocument();
  });

  it('ignores a damaged saved reading', async () => {
    sessionStorage.setItem('invoice-calculator.extracted', '{not json');
    storeSession();
    stubApi({ 'GET /auth/me': [200, { phone: '+447700900123', expiresAt: 'x' }] });
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Upload your invoice' })).toBeInTheDocument();
  });

  it('"Upload a different invoice" goes back to the start and forgets the reading', async () => {
    await uploadAPicture();
    await readIt();
    await user().click(screen.getByRole('button', { name: 'Upload a different invoice' }));
    expect(await screen.findByRole('button', { name: 'Choose file' })).toBeInTheDocument();
    expect(sessionStorage.getItem('invoice-calculator.extracted')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Amounts we found' })).toBeNull();
  });
});
