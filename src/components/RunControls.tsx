import { useRef } from 'react';
import { Runner } from '../lib/executor';
import { stage } from '../lib/stage';
import { useLab } from '../lib/store';

export function RunControls({ onFullW }: { onFullW?: () => void }) {
  const workspace = useLab((s) => s.workspace);
  const running = useLab((s) => s.running);
  const runnerRef = useRef<Runner | null>(null);

  const handleRun = () => {
    if (!workspace || running) return;
    const runner = new Runner(workspace, {
      log: (text, kind) => useLab.getState().addLog(text, kind),
      setRunning: (value) => useLab.getState().setRunning(value),
      highlight: () => undefined,
      shutter: () => useLab.getState().triggerFlash(),
    });
    runnerRef.current = runner;
    void runner.start();
  };

  return (
    <div className="controls-row">
      <button
        type="button"
        className="btn run"
        onClick={handleRun}
        disabled={running || !workspace}
      >
        <span className="glyph" aria-hidden="true">
          ▶
        </span>
        Run
      </button>
      <button
        type="button"
        className="btn stop"
        onClick={() => runnerRef.current?.stop()}
        disabled={!running}
      >
        <span className="glyph" aria-hidden="true">
          ■
        </span>
        Stop
      </button>
      <button
        type="button"
        className="btn ghost small"
        onClick={() => stage.reset()}
        title="Restore the loaded image"
      >
        Reset
      </button>
      {onFullW && (
        <button
          type="button"
          className="btn ghost small"
          onClick={onFullW}
          title="View preview full window"
        >
          FullW
        </button>
      )}
      <span className={`run-state ${running ? 'on' : ''}`}>
        <i />
        {running ? 'running' : 'idle'}
      </span>
    </div>
  );
}
