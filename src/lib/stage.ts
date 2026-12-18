const MAX_EDGE = 900;

export type Pixel = { r: number; g: number; b: number; a: number };
export type DisplaySize = 'small' | 'medium' | 'large';

class Stage {
  readonly sourceCanvas = document.createElement('canvas');
  readonly frameCanvas = document.createElement('canvas');

  private sourceCtx = this.sourceCanvas.getContext('2d', { willReadFrequently: true })!;
  private frameCtx = this.frameCanvas.getContext('2d', { willReadFrequently: true })!;

  original: ImageData | null = null;
  frame: ImageData | null = null;
  label = '';
  version = 0;
  sourceKind: 'image' | 'video' | 'camera' | '' = '';

  /** Text drawn on the preview by a `show` block. */
  displayText: string | null = null;
  /** How large that text is drawn: small (default), medium or large. */
  displaySize: DisplaySize = 'small';

  private listeners = new Set<() => void>();

  get width() {
    return this.sourceCanvas.width;
  }

  get height() {
    return this.sourceCanvas.height;
  }

  get hasImage() {
    return this.original !== null;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getVersion = () => this.version;

  private emit() {
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }

  private sizeFor(src: CanvasImageSource & { width?: number; height?: number }) {
    const el = src as unknown as {
      naturalWidth?: number;
      naturalHeight?: number;
      videoWidth?: number;
      videoHeight?: number;
      width?: number;
      height?: number;
    };
    const w = el.naturalWidth || el.videoWidth || el.width || 640;
    const h = el.naturalHeight || el.videoHeight || el.height || 420;
    const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
    return {
      w: Math.max(1, Math.round(w * scale)),
      h: Math.max(1, Math.round(h * scale)),
    };
  }

  /** Replace the source image. Resets both the "before" and "after" buffers. */
  setImage(src: CanvasImageSource & { width?: number; height?: number }, label: string) {
    const { w, h } = this.sizeFor(src);
    const isVideo = typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement;
    this.sourceKind = isVideo ? (label.toLowerCase().includes('camera') ? 'camera' : 'video') : 'image';
    this.sourceCanvas.width = w;
    this.sourceCanvas.height = h;
    this.frameCanvas.width = w;
    this.frameCanvas.height = h;

    this.sourceCtx.clearRect(0, 0, w, h);
    this.sourceCtx.drawImage(src, 0, 0, w, h);

    this.original = this.sourceCtx.getImageData(0, 0, w, h);
    this.frame = new ImageData(new Uint8ClampedArray(this.original.data), w, h);
    this.label = label;

    this.frameCtx.putImageData(this.frame, 0, 0);
    this.emit();
  }

  /** Push a live frame (video / camera) without disturbing the "before" buffer. */
  pushSourceFrame(src: CanvasImageSource & { width?: number; height?: number }, label: string) {
    if (!this.original) {
      this.setImage(src, label);
      return;
    }
    const isVideo = typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement;
    if (isVideo) this.sourceKind = label.toLowerCase().includes('camera') ? 'camera' : 'video';
    const w = this.width;
    const h = this.height;
    this.frameCtx.clearRect(0, 0, w, h);
    this.frameCtx.drawImage(src, 0, 0, w, h);
    this.frame = this.frameCtx.getImageData(0, 0, w, h);
    this.label = label;
    this.emit();
  }

  /** Push a processed frame produced by an image-processing block. */
  pushFrame(data: ImageData) {
    this.frame = data;
    this.frameCtx.putImageData(data, 0, 0);
    this.emit();
  }

  /** Repaint the current frame, removing any transient overlay drawing. */
  redraw() {
    if (!this.frame) return;
    this.frameCtx.putImageData(this.frame, 0, 0);
    this.emit();
  }

  /** A clean canvas copy of the current frame, without any overlay drawing. */
  cleanFrameCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, this.width);
    canvas.height = Math.max(1, this.height);
    if (this.frame) canvas.getContext('2d')?.putImageData(this.frame, 0, 0);
    return canvas;
  }

  /** Notify subscribers that the visible canvas changed (e.g. detection overlay). */
  refresh() {
    this.emit();
  }

  /** Set (or clear with null) the text shown on the preview canvas. */
  setDisplay(text: string | null, size: DisplaySize = 'small') {
    this.displayText = text;
    this.displaySize = size;
    this.emit();
  }

  reset() {
    if (!this.original) return;
    this.frame = new ImageData(
      new Uint8ClampedArray(this.original.data),
      this.original.width,
      this.original.height,
    );
    this.frameCtx.putImageData(this.frame, 0, 0);
    this.displayText = null;
    this.displaySize = 'small';
    this.emit();
  }

  /** Download the currently visible processed frame as a PNG. */
  savePng(name = 'cvlab-result.png') {
    if (!this.frame) return;
    const link = document.createElement('a');
    link.download = name;
    link.href = this.frameCanvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /** Clear the stage entirely (no image). */
  clear() {
    this.original = null;
    this.frame = null;
    this.label = '';
    this.displayText = null;
    this.displaySize = 'small';
    this.sourceCanvas.width = 0;
    this.sourceCanvas.height = 0;
    this.frameCanvas.width = 0;
    this.frameCanvas.height = 0;
    this.emit();
  }

  getPixel(x: number, y: number): Pixel | null {
    const data = this.frame;
    if (!data) return null;
    if (x < 0 || y < 0 || x >= data.width || y >= data.height) return null;
    const i = (y * data.width + x) * 4;
    return {
      r: data.data[i],
      g: data.data[i + 1],
      b: data.data[i + 2],
      a: data.data[i + 3],
    };
  }
}

export const stage = new Stage();

export function rgbToHex(r: number, g: number, b: number) {
  return `#${[r, g, b]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}
