import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  approvePhone,
  ensurePairing,
  mobilePairUrl,
  rejectPhone,
  retryPairing,
  setMirror,
  unpair,
  usePair,
} from '../lib/pairing';

type Props = { open: boolean; onClose: () => void };

export function PairDialog({ open, onClose }: Props) {
  const status = usePair((s) => s.status);
  const code = usePair((s) => s.code);
  const secret = usePair((s) => s.secret);
  const phone = usePair((s) => s.phone);
  const message = usePair((s) => s.message);
  const mirror = usePair((s) => s.mirror);
  const phoneRunning = usePair((s) => s.phoneRunning);
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) ensurePairing();
  }, [open]);

  const pairUrl = code ? mobilePairUrl(code, secret) : '';

  useEffect(() => {
    if (!pairUrl) return;
    let alive = true;
    void QRCode.toDataURL(pairUrl, {
      margin: 1,
      width: 232,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (alive) setQr(url);
      })
      .catch(() => {
        if (alive) setQr('');
      });
    return () => {
      alive = false;
    };
  }, [pairUrl]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // Escape closes the dialog; the backdrop handles pointer clicks.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  // The QR image is only rendered while a code exists, so drop it when the link goes away.
  const qrSrc = pairUrl ? qr : '';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(pairUrl);
      setCopied(true);
    } catch {
      window.prompt('இந்த இணைப்பை மொபைலில் திறக்கவும்:', pairUrl);
    }
  };

  const paired = status === 'paired';
  const waiting = status === 'waiting' || status === 'starting';
  const askApprove = status === 'connected';

  return (
    <div
      className="pair-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <dialog className="pair-card" open aria-modal="true" aria-label="Pair a mobile phone">
        <header className="pair-head">
          <div>
            <h2>மொபைலுடன் இணைக்க</h2>
            <p>PairM · phone-ல் உங்கள் நிரல் இயங்கும்</p>
          </div>
          <button type="button" className="pair-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        {status === 'error' && (
          <div className="pair-body pair-center">
            <div className="pair-badge error">இணைப்பு தோல்வி</div>
            <p className="pair-note">{message}</p>
            <button type="button" className="pair-btn primary" onClick={retryPairing}>
              மீண்டும் முயற்சி
            </button>
          </div>
        )}

        {waiting && (
          <div className="pair-body pair-wait">
            <div className="pair-code-wrap">
              <span className="pair-label">குறியீடு</span>
              <div className="pair-code">
                {code.slice(0, 3)} {code.slice(3)}
              </div>
              <p className="pair-note">{message}</p>
            </div>
            <div className="pair-qr">
              {qrSrc ? (
                <img src={qrSrc} alt="Pairing QR code" width={232} height={232} />
              ) : (
                <div className="pair-qr-empty">QR தயாராகிறது…</div>
              )}
              <ol className="pair-steps">
                <li>மொபைலில் camera / QR app திறக்கவும்</li>
                <li>இந்த QR-ஐ ஸ்கேன் செய்யவும்</li>
                <li>Desktop-ல் “அனுமதி” தட்டவும்</li>
              </ol>
            </div>
          </div>
        )}

        {askApprove && (
          <div className="pair-body pair-center">
            <div className="pair-badge ok">📱 {phone} இணைந்தது</div>
            <p className="pair-note">
              இந்த மொபைலுக்கு உங்கள் நிரலை அனுப்பவா? அனுமதித்தால் மட்டுமே phone-ல் Run செய்யப்படும்.
            </p>
            <div className="pair-row">
              <button type="button" className="pair-btn primary" onClick={approvePhone}>
                அனுமதி
              </button>
              <button type="button" className="pair-btn ghost" onClick={rejectPhone}>
                நிராகரி
              </button>
            </div>
          </div>
        )}

        {paired && (
          <div className="pair-body">
            <div className="pair-badge ok">
              ✓ {phone} இணைக்கப்பட்டது
              <span className={`pair-live ${phoneRunning ? 'on' : ''}`}>
                {phoneRunning ? 'இயங்குகிறது' : 'தயார்'}
              </span>
            </div>
            <label
              className="pair-toggle"
              htmlFor="cvlab-mirror-run"
              aria-label="Run-ஐ மொபைலிலும் இயக்கு"
            >
              <input
                id="cvlab-mirror-run"
                type="checkbox"
                checked={mirror}
                onChange={(event) => setMirror(event.target.checked)}
              />
              <span>
                <b>Run-ஐ மொபைலிலும் இயக்கு</b>
                <small>Desktop preview அப்படியே இருக்கும்; phone-ல் தனியாகவும் ஓடும்.</small>
              </span>
            </label>
            <div className="pair-links">
              <a className="pair-btn ghost" href={pairUrl} target="_blank" rel="noreferrer">
                மொபைல் player-ஐத் திற
              </a>
              <button type="button" className="pair-btn danger" onClick={unpair}>
                Unpair
              </button>
            </div>
            <p className="pair-note">
              மொபைலில் <b>கேமராவை அனுமதி</b> பொத்தானை ஒருமுறை தட்டினால் மட்டுமே camera வேலை செய்யும்.
            </p>
          </div>
        )}

        <footer className="pair-foot">
          <button type="button" className="pair-btn ghost" onClick={copyLink} disabled={!pairUrl}>
            {copied ? 'நகலெடுக்கப்பட்டது ✓' : 'இணைப்பை நகலெடு'}
          </button>
          <button type="button" className="pair-btn ghost" onClick={onClose}>
            மூடு
          </button>
        </footer>
      </dialog>
    </div>
  );
}
