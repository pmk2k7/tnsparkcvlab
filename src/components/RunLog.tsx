import { useEffect, useRef } from 'react';
import { useLab } from '../lib/store';

export function RunLog() {
  const log = useLab((s) => s.log);
  const clearLog = useLab((s) => s.clearLog);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = listRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [log]);

  return (
    <section className="log">
      <div className="log-head">
        <h3>Run log</h3>
        <button type="button" className="link-btn" onClick={clearLog} disabled={!log.length}>
          Clear
        </button>
      </div>
      <div className="log-list" ref={listRef}>
        {log.length === 0 && <p className="log-empty">Nothing has run yet.</p>}
        {log.map((entry) => (
          <p key={entry.id} className={`log-line ${entry.kind}`}>
            <i aria-hidden="true" />
            {entry.text}
          </p>
        ))}
      </div>
    </section>
  );
}
