import { useRef } from 'react';
import { Runner } from '../lib/executor';
import { stage } from '../lib/stage';
import { useLab } from '../lib/store';
import { runOnPhone, stopPhone, usePair } from '../lib/pairing';
import { serialize } from '../lib/project';

export function RunControls({
  onFullW,
  onPairM,
}: {
  onFullW?: () => void;
  onPairM?: () => void;
}) {
  const workspace = useLab((s) => s.workspace);
  const running = useLab((s) => s.running);
  const pairStatus = usePair((s) => s.status);
  const runnerRef = useRef<Runner | null>(null);

  const handleRun = () => {
    if (!workspace || running) return;
    if (pairStatus === 'paired') {
      runOnPhone(serialize(workspace, useLab.getState().title));
    }
    const runner = new Runner(workspace, {
      log: (text, kind) => useLab.getState().addLog(text, kind),
      setRunning: (value) => useLab.getState().setRunning(value),
      highlight: () => undefined,
      shutter: () => useLab.getState().triggerFlash(),
    });
    runnerRef.current = runner;
    void runner.start();
  };

  const handleStop = () => {
    runnerRef.current?.stop();
    stopPhone();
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
        onClick={handleStop}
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
      {onPairM && (
        <button
          type="button"
          className="btn ghost small"
          onClick={onPairM}
          title="மொபைலுடன் இணைக்க (Pair a phone)"
        >
          <span className={`pair-dot ${pairStatus}`} aria-hidden="true" />
          PairM
        </button>
      )}
      <span className={`run-state ${running ? 'on' : ''}`}>
        <i />
        {running ? 'running' : 'idle'}
      </span>
    </div>
  );
}
