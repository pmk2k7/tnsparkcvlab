import { useLab } from '../lib/store';

export function Toasts() {
  const toast = useLab((s) => s.toast);
  const dismiss = useLab((s) => s.dismissToast);

  if (!toast) return null;

  return (
    <output className="toast">
      <span>{toast.text}</span>
      <button type="button" className="toast-x" aria-label="Dismiss notification" onClick={dismiss}>
        ✕
      </button>
    </output>
  );
}
