import { useLab } from '../lib/store';

export function Toasts() {
  const toast = useLab((s) => s.toast);
  const dismiss = useLab((s) => s.dismissToast);

  if (!toast) return null;

  return (
    <div className="toast" role="status" onClick={dismiss}>
      {toast.text}
    </div>
  );
}
