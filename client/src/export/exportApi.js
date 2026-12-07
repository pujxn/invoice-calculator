import { apiDownload } from '../api.js';
import { isNative } from '../platform/platform.js';

export const FORMATS = [
  { id: 'csv', label: 'CSV', hint: 'For any spreadsheet' },
  { id: 'xlsx', label: 'Excel', hint: 'An .xlsx workbook' },
  { id: 'pdf', label: 'PDF', hint: 'To print or send' },
];

// The address of an export: `base` is '/history/export', '/agents/export' or
// '/agents/<number>/export'. Filters that are blank are left out, and the person's own time zone
// goes along so the times in the file are the ones they see on screen.
export function exportPath(base, format, filters = {}) {
  const params = new URLSearchParams({ format });
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params.set(key, String(value).trim());
    }
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz) params.set('tz', tz);
  return `${base}?${params}`;
}

// Saves a file the way the device allows: a download in a browser; on a phone app (whose web view
// cannot download), the share sheet, where the person can save it to Files or open it in Excel.
export async function saveFile(blob, filename) {
  if (isNative() && typeof File === 'function' && navigator.canShare && navigator.share) {
    const file = new File([blob], filename, { type: blob.type });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
      } catch (err) {
        if (err?.name !== 'AbortError') throw err; // closing the share sheet is not a failure
      }
      return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// Asks the server for the file and saves it. Resolves to the file name.
export async function downloadExport(base, format, filters, token) {
  const { blob, filename } = await apiDownload(exportPath(base, format, filters), { token });
  const name = filename || `ledgerly-invoices.${format}`;
  await saveFile(blob, name);
  return name;
}
