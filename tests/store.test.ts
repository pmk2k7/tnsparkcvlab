import { describe, expect, it } from 'vitest';
import { useLab } from '../src/lib/store';

describe('lab store', () => {
  it('records run-log entries with incrementing ids', () => {
    const before = useLab.getState().log.length;
    useLab.getState().addLog('first entry');
    useLab.getState().addLog('second entry', 'error');
    const log = useLab.getState().log;
    expect(log.length).toBe(before + 2);
    expect(log.at(-2)?.text).toBe('first entry');
    expect(log.at(-2)?.kind).toBe('info');
    expect(log.at(-1)?.kind).toBe('error');
    expect(log.at(-1)!.id).toBeGreaterThan(log.at(-2)!.id);
  });

  it('caps the log so a long video run cannot grow memory forever', () => {
    useLab.getState().clearLog();
    for (let i = 0; i < 120; i++) useLab.getState().addLog(`line ${i}`);
    const log = useLab.getState().log;
    expect(log.length).toBeLessThanOrEqual(80);
    expect(log.at(-1)?.text).toBe('line 119');
  });

  it('clears the log on demand', () => {
    useLab.getState().addLog('to be cleared');
    useLab.getState().clearLog();
    expect(useLab.getState().log).toHaveLength(0);
  });

  it('tracks running state and shutter flashes', () => {
    const { setRunning, triggerFlash } = useLab.getState();
    setRunning(true);
    expect(useLab.getState().running).toBe(true);
    setRunning(false);
    expect(useLab.getState().running).toBe(false);

    const before = useLab.getState().flash;
    triggerFlash();
    expect(useLab.getState().flash).toBe(before + 1);
  });

  it('shows and dismisses toasts', () => {
    useLab.getState().notify('saved');
    expect(useLab.getState().toast?.text).toBe('saved');
    useLab.getState().dismissToast();
    expect(useLab.getState().toast).toBeNull();
  });
});
