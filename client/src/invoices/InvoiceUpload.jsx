import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { ApiError } from '../api.js';
import {
  deleteInvoice,
  extractInvoice,
  fetchInvoiceImage,
  getInvoice,
  uploadInvoice,
} from './invoiceApi.js';
import { PICTURE_KEY } from '../storageKeys.js';
import { isNative } from '../platform/platform.js';
import { CaptureError, UnavailableError, choosePhoto, takePhoto } from '../platform/camera.js';
import ReadingMethod, { useReadingMethod } from './ReadingMethod.jsx';
import useDropZone from './useDropZone.js';
import { ACCEPT, MAX_LABEL, TYPE_LABEL, formatSize, validateFile } from './validate.js';

// Remembers the current picture for this browser tab, so a reload shows it again.
const KEEP_KEY = PICTURE_KEY;
const keep = {
  read() {
    try {
      return JSON.parse(sessionStorage.getItem(KEEP_KEY));
    } catch {
      return null;
    }
  },
  write(value) {
    try {
      if (value) sessionStorage.setItem(KEEP_KEY, JSON.stringify(value));
      else sessionStorage.removeItem(KEEP_KEY);
    } catch {
      // storage blocked: the picture simply is not remembered across reloads
    }
  },
};

function Preview({ url, name }) {
  const [failed, setFailed] = useState(false);
  // A new picture gets a fresh chance to load.
  useEffect(() => setFailed(false), [url]);
  if (failed) {
    return (
      <div className="preview preview-missing" role="img" aria-label={`No preview of ${name}`}>
        <p>
          <strong>No preview</strong>
          <br />
          This browser cannot show this kind of picture. It will still be used.
        </p>
      </div>
    );
  }
  return (
    <div className="preview">
      <img src={url} alt={`Preview of ${name}`} onError={() => setFailed(true)} />
    </div>
  );
}

// `onExtracted(result)` is called with the server's reading once the amounts have been read.
// `onBatch(files)` is called when several pictures are chosen or dropped at once (or with no files
// for "Several invoices at once"), to carry on in the batch screen. Without it, one picture only.
export default function InvoiceUpload({ onExtracted, onBatch, focusHeading = false }) {
  const { token, logout } = useAuth();
  const { choices, method, choose: chooseMethod } = useReadingMethod(token);
  const [current, setCurrent] = useState(null); // { id, name, size, mimeType, previewUrl }
  const [uploading, setUploading] = useState(null); // { name, size, previewUrl, progress }
  const [error, setError] = useState('');
  const [restoring, setRestoring] = useState(() => keep.read() !== null);
  const [reading, setReading] = useState(false); // the AI is reading the current picture
  const abortRef = useRef(null);
  const readAbortRef = useRef(null);
  const fileInput = useRef(null);
  const cameraInput = useRef(null);
  const urls = useRef(new Set()); // every object URL we made, revoked on unmount
  const headingRef = useRef(null);

  // Coming back here from the amounts: say so to screen readers and keep the keyboard place.
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus({ preventScroll: true });
  }, [focusHeading]);

  const makeUrl = useCallback((blob) => {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    return url;
  }, []);
  const dropUrl = useCallback((url) => {
    if (url && urls.current.delete(url)) URL.revokeObjectURL(url);
  }, []);

  // A 401 means the session ended: sign out locally, and the route guard shows the login page.
  const handleFailure = useCallback(
    (err, fallback) => {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        return;
      }
      setError(err instanceof ApiError ? err.message : fallback);
    },
    [logout],
  );

  // On first load, show the picture this tab uploaded earlier, if it still exists.
  useEffect(() => {
    const saved = keep.read();
    if (!saved || !token) return;
    let cancelled = false;
    (async () => {
      try {
        const [meta, blob] = await Promise.all([
          getInvoice(saved.id, token),
          fetchInvoiceImage(saved.id, token),
        ]);
        if (cancelled) return;
        setCurrent({
          id: meta.id,
          name: saved.name || 'Invoice picture',
          size: meta.size,
          mimeType: meta.mimeType,
          previewUrl: makeUrl(blob),
        });
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) keep.write(null);
        else handleFailure(err, 'Could not load your earlier picture.');
      } finally {
        if (!cancelled) setRestoring(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Runs once; token changes only on sign-in/out, which remounts this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const made = urls.current;
    return () => {
      abortRef.current?.abort();
      readAbortRef.current?.abort();
      made.forEach((u) => URL.revokeObjectURL(u));
      made.clear();
    };
  }, []);

  async function choose(file) {
    setError('');
    const problem = validateFile(file);
    if (problem) return setError(problem);

    const controller = new AbortController();
    abortRef.current = controller;
    const previewUrl = makeUrl(file);
    setUploading({ name: file.name, size: file.size, previewUrl, progress: 0 });
    try {
      const meta = await uploadInvoice(file, {
        token,
        signal: controller.signal,
        onProgress: (progress) => setUploading((u) => u && { ...u, progress }),
      });
      const previous = current;
      setCurrent({
        id: meta.id,
        name: file.name,
        size: meta.size,
        mimeType: meta.mimeType,
        previewUrl,
      });
      keep.write({ id: meta.id, name: file.name });
      if (previous) {
        dropUrl(previous.previewUrl);
        // Replacing: the old picture is no longer needed. Failure here is harmless
        // (the server also deletes old pictures after a day).
        deleteInvoice(previous.id, token).catch(() => {});
      }
    } catch (err) {
      dropUrl(previewUrl);
      if (err?.name !== 'AbortError') handleFailure(err, 'The upload failed. Please try again.');
    } finally {
      setUploading(null);
      abortRef.current = null;
    }
  }

  // On a phone app the camera and photo library open through the native plugin. If the plugin
  // is missing, or this is a browser, the ordinary file inputs below are used instead.
  async function pickNative(getFile, fallbackInput) {
    setError('');
    if (!isNative()) return fallbackInput.current.click();
    try {
      const file = await getFile();
      if (file) choose(file);
    } catch (err) {
      if (err instanceof UnavailableError) return fallbackInput.current.click();
      setError(err instanceof CaptureError ? err.message : 'Could not get the picture.');
    }
  }
  const takePicture = () => pickNative(takePhoto, cameraInput);
  const choosePicture = () => pickNative(choosePhoto, fileInput);

  // One picture carries on here; several go to the batch screen.
  function take(files) {
    if (files.length > 1 && onBatch) onBatch(files);
    else if (files[0]) choose(files[0]);
  }
  function onPick(e) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ''; // lets the same file be chosen again after an error or removal
    take(files);
  }
  const { over, dropProps } = useDropZone((files) => {
    if (!uploading && !reading) take(files);
  });

  async function remove() {
    setError('');
    try {
      await deleteInvoice(current.id, token);
    } catch (err) {
      // Already gone on the server is the same as removed.
      if (!(err instanceof ApiError && err.status === 404)) {
        return handleFailure(err, 'Could not remove the picture. Please try again.');
      }
    }
    dropUrl(current.previewUrl);
    setCurrent(null);
    keep.write(null);
  }

  // Sends the picture to be read. The server deletes it once it has been read, so on success this
  // screen gives way to the results; on failure the picture stays and can be read again.
  async function read() {
    setError('');
    const controller = new AbortController();
    readAbortRef.current = controller;
    setReading(true);
    try {
      const result = await extractInvoice(current.id, {
        token,
        signal: controller.signal,
        method,
      });
      dropUrl(current.previewUrl);
      setCurrent(null);
      keep.write(null);
      onExtracted?.(result);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (err instanceof ApiError && err.status === 404) {
        // Expired or removed elsewhere: nothing left to read.
        dropUrl(current.previewUrl);
        setCurrent(null);
        keep.write(null);
        return setError('That picture is no longer available. Please upload it again.');
      }
      if (err instanceof ApiError && err.status === 429 && err.data?.retryAfterSeconds) {
        const secs = err.data.retryAfterSeconds;
        return setError(
          `${err.message} Try again in ${secs < 90 ? `${secs} ${secs === 1 ? 'second' : 'seconds'}` : `${Math.ceil(secs / 60)} minutes`}.`,
        );
      }
      handleFailure(err, 'Reading the picture failed. Please try again.');
    } finally {
      if (readAbortRef.current === controller) readAbortRef.current = null;
      setReading(false);
    }
  }

  // AI-3: reading can always be skipped. The picture is not needed then, so it is deleted.
  async function typeByHand() {
    setError('');
    deleteInvoice(current.id, token).catch(() => {});
    dropUrl(current.previewUrl);
    setCurrent(null);
    keep.write(null);
    onExtracted?.({
      invoiceId: current.id,
      provider: 'manual',
      model: null,
      imageDeleted: true,
      debit: null,
      credit: null,
      currency: 'INR',
      confidence: null,
      notes: '',
      warnings: [],
    });
  }

  const picker = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept={ACCEPT}
        multiple={Boolean(onBatch)}
        hidden
        data-testid="file-input"
        onChange={onPick}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-testid="camera-input"
        onChange={onPick}
      />
    </>
  );

  return (
    <section
      className={`upload${over ? ' over' : ''}`}
      aria-labelledby="upload-title"
      {...dropProps}
    >
      <h2 id="upload-title" ref={headingRef} tabIndex={-1}>
        Upload your invoice
      </h2>
      <p className="hint">
        Take a clear photo of the whole invoice, or choose one you already have. {TYPE_LABEL}, up to{' '}
        {MAX_LABEL}.
        {onBatch && ' Have many? Choose or drop several at once and get one combined total.'}
      </p>
      {picker}

      <ReadingMethod
        choices={choices}
        method={method}
        onChoose={chooseMethod}
        disabled={reading || Boolean(uploading)}
      />

      {error && (
        <p className="status bad" role="alert">
          {error}
        </p>
      )}

      {restoring && <p className="hint">Loading your earlier picture…</p>}

      {uploading && (
        <div className="picture" aria-busy="true">
          <Preview url={uploading.previewUrl} name={uploading.name} />
          <p className="filename">
            {uploading.name} <span className="hint">({formatSize(uploading.size)})</span>
          </p>
          <progress max="100" value={uploading.progress} aria-label="Upload progress" />
          <p className="hint" role="status">
            Uploading… {uploading.progress}%
          </p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => abortRef.current?.abort()}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {!uploading && current && (
        <div className="picture" aria-busy={reading}>
          <Preview url={current.previewUrl} name={current.name} />
          <p className="filename">
            {current.name} <span className="hint">({formatSize(current.size)})</span>
          </p>
          {reading ? (
            <>
              <p className="status reading" role="status">
                <span className="spinner" aria-hidden="true" />
                {method === 'ocr'
                  ? 'Reading your invoice with local OCR… usually a few seconds, up to a minute for a hard photo.'
                  : 'Reading your invoice… this can take up to a minute.'}
              </p>
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => readAbortRef.current?.abort()}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="status good" role="status">
                Picture uploaded.
              </p>
              <div className="actions">
                <button type="button" onClick={read}>
                  Read amounts
                </button>
                <button type="button" className="secondary" onClick={choosePicture}>
                  Replace picture
                </button>
                <button type="button" className="secondary" onClick={typeByHand}>
                  Type the amounts instead
                </button>
                <button type="button" className="secondary" onClick={remove}>
                  Remove
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {!uploading && !current && !restoring && (
        <div className="actions pick">
          <button type="button" className="camera-only" onClick={takePicture}>
            Take photo
          </button>
          <button type="button" onClick={choosePicture}>
            {isNative() ? 'Choose from photos' : 'Choose file'}
          </button>
          {onBatch && (
            <button type="button" className="secondary" onClick={() => onBatch([])}>
              Several invoices at once
            </button>
          )}
        </div>
      )}
    </section>
  );
}
