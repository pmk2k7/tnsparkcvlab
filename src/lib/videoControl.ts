type Listener = () => void;

class VideoControl {
  paused = false;
  stopRequested = false;
  hasVideo = false;
  private listeners = new Set<Listener>();

  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  private emit() { this.listeners.forEach((fn) => fn()); }

  setPaused(v: boolean) {
    if (this.paused === v) return;
    this.paused = v;
    this.emit();
  }
  toggle() { this.setPaused(!this.paused); }
  play() { this.setPaused(false); }
  pause() { this.setPaused(true); }
  requestStop() { this.stopRequested = true; this.paused = false; this.emit(); }
  begin() { this.paused = false; this.stopRequested = false; this.hasVideo = true; this.emit(); }
  end() { this.paused = false; this.stopRequested = false; this.hasVideo = false; this.emit(); }
  reset() { this.end(); }
}

export const videoControl = new VideoControl();
