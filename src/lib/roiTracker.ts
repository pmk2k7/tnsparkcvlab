/**
 * User-drawn ROI tracker.
 *
 * A student drags a rectangle around any object on the preview (a ball, a
 * pen, a leaf, a car — anything). The tracker stores a small grey-level
 * template plus the average colour of that patch and, on every new video /
 * camera frame, searches for the patch again with normalised cross
 * correlation. No pre-trained model is involved, so it works for objects that
 * COCO-SSD and custom models have never seen.
 *
 * Several regions can be tracked at the same time. Each one keeps its own
 * name, its own colour and a stable track id (#1, #2, …).
 */

export type RoiRect = { x: number; y: number; width: number; height: number };

export type RoiTemplate = {
  /** Normalised grey-level grid sampled inside the box (GRID × GRID). */
  gray: Float32Array;
  mean: number;
  std: number;
  r: number;
  g: number;
  b: number;
};

export type DrawnRoi = {
  id: string;
  name: string;
  color: string;
  /** Rectangle the student drew (stage pixels). */
  base: RoiRect;
  /** Where the tracker currently believes the object is. */
  rect: RoiRect;
  /** Stable id shown next to the name (#1, #2, …). */
  trackId: number;
  found: boolean;
  score: number;
  /** Consecutive misses — used to widen the search window. */
  lost: number;
  velocity: { x: number; y: number };
  template: RoiTemplate | null;
  /** Frames since the template was last refreshed. */
  age: number;
  /** Picture size the rectangle was drawn on (0,0 = unknown). */
  origin: { width: number; height: number };
};

/** Serialised region, stored in project files / share links / local storage. */
export type RoiSnapshot = {
  name: string;
  color: string;
  trackId: number;
  base: RoiRect;
  /** Optional: picture size the rectangle was drawn on. */
  stageWidth?: number;
  stageHeight?: number;
};

type RoiSnapshotFile = {
  version: 1;
  rois: RoiSnapshot[];
};

const STORAGE_KEY = 'tnspark.cvlab.rois.v1';
const GRID = 16;
const MIN_SIDE = 8;
const ACCEPT_SCORE = 0.45;

/** Colours handed out to new regions; also used by the panel swatches. */
export const ROI_PALETTE = [
  '#22D3EE',
  '#F97316',
  '#A3E635',
  '#E879F9',
  '#FACC15',
  '#60A5FA',
  '#FB7185',
  '#34D399',
  '#C084FC',
  '#F59E0B',
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function lumaAt(data: Uint8ClampedArray, width: number, height: number, x: number, y: number) {
  const sx = x < 0 ? 0 : x >= width ? width - 1 : x | 0;
  const sy = y < 0 ? 0 : y >= height ? height - 1 : y | 0;
  const i = (sy * width + sx) * 4;
  return (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114) / 255;
}

function rgbAt(data: Uint8ClampedArray, width: number, height: number, x: number, y: number) {
  const sx = x < 0 ? 0 : x >= width ? width - 1 : x | 0;
  const sy = y < 0 ? 0 : y >= height ? height - 1 : y | 0;
  const i = (sy * width + sx) * 4;
  return { r: data[i], g: data[i + 1], b: data[i + 2] };
}

/** Sample the patch's grey grid + average colour to build a template. */
export function buildTemplate(frame: ImageData, rect: RoiRect): RoiTemplate | null {
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  if (width < MIN_SIDE || height < MIN_SIDE) return null;
  if (rect.x >= frame.width || rect.y >= frame.height) return null;

  const gray = new Float32Array(GRID * GRID);
  let sum = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let gy = 0; gy < GRID; gy += 1) {
    const py = rect.y + ((gy + 0.5) / GRID) * height;
    for (let gx = 0; gx < GRID; gx += 1) {
      const px = rect.x + ((gx + 0.5) / GRID) * width;
      const value = lumaAt(frame.data, frame.width, frame.height, px, py);
      gray[gy * GRID + gx] = value;
      sum += value;
      if ((gx + gy) % 2 === 0) {
        const rgb = rgbAt(frame.data, frame.width, frame.height, px, py);
        r += rgb.r;
        g += rgb.g;
        b += rgb.b;
      }
    }
  }
  const count = GRID * GRID;
  const mean = sum / count;
  let variance = 0;
  for (let i = 0; i < count; i += 1) {
    const d = gray[i] - mean;
    variance += d * d;
  }
  const samples = count / 2;
  return {
    gray,
    mean,
    std: Math.sqrt(variance / count),
    r: r / samples,
    g: g / samples,
    b: b / samples,
  };
}

/**
 * Score how well the template sits at a candidate position/scale.
 * Combines normalised cross correlation (shape) with an average-colour check.
 */
function scoreAt(
  frame: ImageData,
  template: RoiTemplate,
  left: number,
  top: number,
  width: number,
  height: number,
  scratch: Float32Array,
) {
  const count = GRID * GRID;
  let sum = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let gy = 0; gy < GRID; gy += 1) {
    const py = top + ((gy + 0.5) / GRID) * height;
    for (let gx = 0; gx < GRID; gx += 1) {
      const px = left + ((gx + 0.5) / GRID) * width;
      const value = lumaAt(frame.data, frame.width, frame.height, px, py);
      const index = gy * GRID + gx;
      scratch[index] = value;
      sum += value;
      if ((gx + gy) % 2 === 0) {
        const rgb = rgbAt(frame.data, frame.width, frame.height, px, py);
        r += rgb.r;
        g += rgb.g;
        b += rgb.b;
      }
    }
  }
  const mean = sum / count;
  let covariance = 0;
  let frameVariance = 0;
  for (let i = 0; i < count; i += 1) {
    const df = scratch[i] - mean;
    covariance += df * (template.gray[i] - template.mean);
    frameVariance += df * df;
  }
  const templateVariance = template.std * template.std * count;
  const ncc =
    frameVariance > 1e-6 && templateVariance > 1e-6
      ? covariance / Math.sqrt(frameVariance * templateVariance)
      : 0;

  const samples = count / 2;
  const colourDistance =
    (Math.abs(r / samples - template.r) +
      Math.abs(g / samples - template.g) +
      Math.abs(b / samples - template.b)) /
    765;
  const colourScore = 1 - Math.min(1, colourDistance * 2.2);

  // Flat patches (a plain wall, a coloured card) have no reliable shape, so
  // lean on colour; textured objects rely mostly on the grey pattern.
  const shapeWeight = template.std >= 0.045 ? 0.82 : 0.35;
  return ncc * shapeWeight + colourScore * (1 - shapeWeight);
}

type Match = { rect: RoiRect; score: number };

function locate(frame: ImageData, roi: DrawnRoi, template: RoiTemplate): Match | null {
  const prev = roi.rect;
  const width = Math.max(MIN_SIDE, prev.width);
  const height = Math.max(MIN_SIDE, prev.height);
  const speed = Math.hypot(roi.velocity.x, roi.velocity.y);
  const predictedCx = prev.x + width / 2 + roi.velocity.x;
  const predictedCy = prev.y + height / 2 + roi.velocity.y;

  // Full-frame sweep when the object has been missing for a while; otherwise
  // search around the predicted position. The window grows while the box is
  // lost so fast motion can still be recovered.
  const fullSearch = roi.lost >= 12 && roi.lost % 12 === 0;
  const radius = fullSearch
    ? Math.max(frame.width, frame.height)
    : Math.min(
        Math.max(32, Math.max(width, height) * 1.6) + speed * 2 + roi.lost * 8,
        Math.max(frame.width, frame.height),
      );

  const scratch = new Float32Array(GRID * GRID);
  let bestScore = -Infinity;
  let bestCx = predictedCx;
  let bestCy = predictedCy;
  let bestScale = 1;

  const cxMin = clamp(predictedCx - radius, width / 2, frame.width - width / 2);
  const cxMax = clamp(predictedCx + radius, width / 2, frame.width - width / 2);
  const cyMin = clamp(predictedCy - radius, height / 2, frame.height - height / 2);
  const cyMax = clamp(predictedCy + radius, height / 2, frame.height - height / 2);

  const coarseStep = Math.max(2, Math.round(Math.min(width, height) / 12));
  const pass = (scales: number[], step: number, x0: number, x1: number, y0: number, y1: number) => {
    for (const scale of scales) {
      const w = Math.max(MIN_SIDE, width * scale);
      const h = Math.max(MIN_SIDE, height * scale);
      const left0 = x0 - w / 2;
      const left1 = x1 - w / 2;
      const top0 = y0 - h / 2;
      const top1 = y1 - h / 2;
      for (let cy = top0; cy <= top1; cy += step) {
        for (let cx = left0; cx <= left1; cx += step) {
          if (cx < 0 || cy < 0 || cx + w > frame.width || cy + h > frame.height) continue;
          const score = scoreAt(frame, template, cx, cy, w, h, scratch);
          if (score > bestScore) {
            bestScore = score;
            bestCx = cx + w / 2;
            bestCy = cy + h / 2;
            bestScale = scale;
          }
        }
      }
    }
  };

  pass([1], coarseStep, cxMin, cxMax, cyMin, cyMax);
  if (bestScore < 0.72) {
    pass([0.9, 1.1], coarseStep, cxMin, cxMax, cyMin, cyMax);
  }
  if (Number.isFinite(bestScore)) {
    const w = width * bestScale;
    const h = height * bestScale;
    const refineX0 = clamp(bestCx - coarseStep, w / 2, frame.width - w / 2);
    const refineX1 = clamp(bestCx + coarseStep, w / 2, frame.width - w / 2);
    const refineY0 = clamp(bestCy - coarseStep, h / 2, frame.height - h / 2);
    const refineY1 = clamp(bestCy + coarseStep, h / 2, frame.height - h / 2);
    pass([bestScale], 1, refineX0, refineX1, refineY0, refineY1);
  }

  if (!Number.isFinite(bestScore)) return null;
  const finalWidth = width * bestScale;
  const finalHeight = height * bestScale;
  return {
    rect: {
      x: clamp(bestCx - finalWidth / 2, 0, Math.max(0, frame.width - finalWidth)),
      y: clamp(bestCy - finalHeight / 2, 0, Math.max(0, frame.height - finalHeight)),
      width: finalWidth,
      height: finalHeight,
    },
    score: clamp(bestScore, -1, 1),
  };
}

function isSnapshot(value: unknown): value is RoiSnapshot {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<RoiSnapshot>;
  const rect = candidate.base as RoiRect | undefined;
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.color === 'string' &&
    typeof candidate.trackId === 'number' &&
    !!rect &&
    typeof rect.x === 'number' &&
    typeof rect.y === 'number' &&
    typeof rect.width === 'number' &&
    typeof rect.height === 'number'
  );
}

class RoiTrackerState {
  private rois: DrawnRoi[] = [];
  private nextTrackId = 1;
  private listeners = new Set<() => void>();
  private version = 0;
  showLabels = true;

  constructor() {
    this.restoreFromStorage();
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

  private persist() {
    if (typeof localStorage === 'undefined') return;
    try {
      const payload: RoiSnapshotFile = { version: 1, rois: this.toJSON() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* private mode / quota — tracking still works for this session */
    }
  }

  private restoreFromStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      const file = parsed as Partial<RoiSnapshotFile> | null;
      const list = file && Array.isArray(file.rois) ? file.rois : [];
      this.replaceAll(list.filter(isSnapshot));
    } catch {
      /* ignore corrupted storage */
    }
  }

  private replaceAll(snapshots: RoiSnapshot[]) {
    this.rois = [];
    this.nextTrackId = 1;
    for (const snapshot of snapshots) {
      const trackId =
        Number.isFinite(snapshot.trackId) && snapshot.trackId > 0
          ? Math.round(snapshot.trackId)
          : this.nextTrackId;
      this.rois.push({
        id: `roi-${trackId}-${Math.random().toString(36).slice(2, 8)}`,
        name: snapshot.name || `Object ${trackId}`,
        color: snapshot.color || ROI_PALETTE[(trackId - 1) % ROI_PALETTE.length],
        base: { ...snapshot.base },
        rect: { ...snapshot.base },
        trackId,
        found: false,
        score: 0,
        lost: 0,
        velocity: { x: 0, y: 0 },
        template: null,
        age: 0,
        origin: {
          width: snapshot.stageWidth ?? 0,
          height: snapshot.stageHeight ?? 0,
        },
      });
      this.nextTrackId = Math.max(this.nextTrackId, trackId + 1);
    }
  }

  get roisCount() {
    return this.rois.length;
  }

  getRois(): DrawnRoi[] {
    return this.rois.map((roi) => ({
      ...roi,
      base: { ...roi.base },
      rect: { ...roi.rect },
      velocity: { ...roi.velocity },
      origin: { ...roi.origin },
    }));
  }

  /** Add a region that the student just dragged on the preview. */
  add(rect: RoiRect, frame: ImageData | null, name?: string, color?: string) {
    const width = clamp(Math.round(rect.width), MIN_SIDE, frame?.width ?? 10000);
    const height = clamp(Math.round(rect.height), MIN_SIDE, frame?.height ?? 10000);
    const x = clamp(Math.round(rect.x), 0, Math.max(0, (frame?.width ?? width) - width));
    const y = clamp(Math.round(rect.y), 0, Math.max(0, (frame?.height ?? height) - height));
    const trackId = this.nextTrackId;
    this.nextTrackId += 1;
    const box: RoiRect = { x, y, width, height };
    const roi: DrawnRoi = {
      id: `roi-${trackId}-${Math.random().toString(36).slice(2, 8)}`,
      name: name?.trim() || `Object ${trackId}`,
      color: color || ROI_PALETTE[(trackId - 1) % ROI_PALETTE.length],
      base: { ...box },
      rect: { ...box },
      trackId,
      found: false,
      score: 0,
      lost: 0,
      velocity: { x: 0, y: 0 },
      template: frame ? buildTemplate(frame, box) : null,
      age: 0,
      origin: frame ? { width: frame.width, height: frame.height } : { width: 0, height: 0 },
    };
    this.rois.push(roi);
    this.persist();
    this.emit();
    return { ...roi, base: { ...roi.base }, rect: { ...roi.rect } };
  }

  remove(id: string) {
    const before = this.rois.length;
    this.rois = this.rois.filter((roi) => roi.id !== id);
    if (this.rois.length !== before) {
      this.persist();
      this.emit();
    }
  }

  clear() {
    this.rois = [];
    this.nextTrackId = 1;
    this.persist();
    this.emit();
  }

  rename(id: string, name: string) {
    const roi = this.rois.find((item) => item.id === id);
    if (!roi) return;
    roi.name = name.trim().slice(0, 40) || roi.name;
    this.persist();
    this.emit();
  }

  setColor(id: string, color: string) {
    const roi = this.rois.find((item) => item.id === id);
    if (!roi) return;
    roi.color = color;
    this.persist();
    this.emit();
  }

  setShowLabels(value: boolean) {
    if (this.showLabels === value) return;
    this.showLabels = value;
    this.emit();
  }

  /** Put every box back on its drawn spot (start of every run). */
  resetForRun() {
    for (const roi of this.rois) {
      roi.rect = { ...roi.base };
      roi.velocity = { x: 0, y: 0 };
      roi.lost = 0;
      roi.found = false;
      roi.score = 0;
      roi.age = 0;
    }
    this.emit();
  }

  /**
   * If the picture size changed since the box was drawn (a different photo,
   * a camera frame), scale the rectangle with it so it still sits on the same
   * part of the object. Returns true when something moved.
   */
  private rescaleTo(width: number, height: number, roi: DrawnRoi) {
    if (!roi.origin.width || !roi.origin.height) {
      roi.origin = { width, height };
      return false;
    }
    if (roi.origin.width === width && roi.origin.height === height) return false;
    const sx = width / roi.origin.width;
    const sy = height / roi.origin.height;
    const scale = (rect: RoiRect): RoiRect => ({
      x: rect.x * sx,
      y: rect.y * sy,
      width: rect.width * sx,
      height: rect.height * sy,
    });
    roi.base = scale(roi.base);
    roi.rect = scale(roi.rect);
    roi.origin = { width, height };
    roi.template = null;
    roi.velocity = { x: 0, y: 0 };
    return true;
  }

  /** Keep drawn boxes on the same part of the object when the picture resizes. */
  fitToFrame(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    let changed = false;
    for (const roi of this.rois) {
      if (this.rescaleTo(width, height, roi)) changed = true;
    }
    if (changed) this.emit();
  }

  /** Build any missing templates from the current frame. */
  ensureTemplates(frame: ImageData) {
    for (const roi of this.rois) {
      this.rescaleTo(frame.width, frame.height, roi);
      if (!roi.template) {
        roi.rect = {
          ...roi.rect,
          x: clamp(roi.rect.x, 0, Math.max(0, frame.width - roi.rect.width)),
          y: clamp(roi.rect.y, 0, Math.max(0, frame.height - roi.rect.height)),
        };
        roi.template = buildTemplate(frame, roi.rect);
        if (roi.template) roi.base = { ...roi.base };
      }
    }
  }

  /**
   * Match every drawn region on the frame. Returns how many were found.
   * Boxes that were missed keep their last position (drawn dashed).
   */
  track(frame: ImageData) {
    if (!this.rois.length) return 0;
    let foundCount = 0;
    for (const roi of this.rois) {
      this.rescaleTo(frame.width, frame.height, roi);
      if (!roi.template) roi.template = buildTemplate(frame, roi.rect);
      const match = roi.template ? locate(frame, roi, roi.template) : null;
      roi.age += 1;

      if (match && match.score >= ACCEPT_SCORE) {
        const oldCx = roi.rect.x + roi.rect.width / 2;
        const oldCy = roi.rect.y + roi.rect.height / 2;
        const newCx = match.rect.x + match.rect.width / 2;
        const newCy = match.rect.y + match.rect.height / 2;
        // Light smoothing stops the box from shaking on noisy frames while
        // still following real motion quickly.
        roi.rect = {
          x: roi.rect.x * 0.3 + match.rect.x * 0.7,
          y: roi.rect.y * 0.3 + match.rect.y * 0.7,
          width: match.rect.width,
          height: match.rect.height,
        };
        roi.velocity = {
          x: roi.velocity.x * 0.5 + (newCx - oldCx) * 0.5,
          y: roi.velocity.y * 0.5 + (newCy - oldCy) * 0.5,
        };
        roi.found = true;
        roi.score = match.score;
        roi.lost = 0;
        foundCount += 1;
        // Refresh the template occasionally so slow appearance changes (light,
        // rotation, distance) do not break tracking.
        if (match.score > 0.82 && roi.age >= 10) {
          const refreshed = buildTemplate(frame, roi.rect);
          if (refreshed) {
            roi.template = refreshed;
            roi.age = 0;
          }
        }
      } else {
        roi.found = false;
        roi.lost += 1;
        if (match) roi.score = match.score;
        if (roi.lost > 90) {
          // Give up gracefully: return to the drawn spot so the box stays
          // visible instead of drifting to a wrong place.
          roi.rect = { ...roi.base };
          roi.velocity = { x: 0, y: 0 };
          roi.lost = 12;
        }
      }
    }
    this.emit();
    return foundCount;
  }

  /** Pick the region a reporter is asking about (`any`, a name or a #id). */
  private pick(target: string): DrawnRoi | null {
    if (!this.rois.length) return null;
    const text = String(target ?? '')
      .trim()
      .toLowerCase();
    if (!text || text === 'any' || text === 'all' || text === 'first') {
      return this.rois.find((roi) => roi.found) ?? this.rois[0];
    }
    const byName = this.rois.find((roi) => roi.name.toLowerCase() === text);
    if (byName) return byName;
    const numeric = Number(text.replace(/^#/, ''));
    if (Number.isFinite(numeric)) {
      return this.rois.find((roi) => roi.trackId === numeric) ?? null;
    }
    return null;
  }

  /** Value used by the `drawn region … of …` reporter block. */
  value(prop: string, target: string): string | number | boolean {
    if (prop === 'count') return this.rois.length;
    if (prop === 'list') {
      return this.rois.map((roi) => `${roi.name} #${roi.trackId}`).join(', ');
    }
    const roi = this.pick(target);
    if (!roi) return prop === 'found' ? false : prop === 'score' ? 0 : '';
    switch (prop) {
      case 'name':
        return roi.name;
      case 'id':
        return roi.trackId;
      case 'x':
        return Math.round(roi.rect.x);
      case 'y':
        return Math.round(roi.rect.y);
      case 'w':
        return Math.round(roi.rect.width);
      case 'h':
        return Math.round(roi.rect.height);
      case 'color':
        return roi.color;
      case 'score':
        return Math.round(Math.max(0, roi.score) * 100);
      case 'found':
        return roi.found;
      default:
        return '';
    }
  }

  toJSON(): RoiSnapshot[] {
    return this.rois.map((roi) => ({
      name: roi.name,
      color: roi.color,
      trackId: roi.trackId,
      base: { ...roi.base },
      stageWidth: roi.origin.width || undefined,
      stageHeight: roi.origin.height || undefined,
    }));
  }

  restore(snapshots: unknown) {
    if (!Array.isArray(snapshots)) return;
    this.replaceAll(snapshots.filter(isSnapshot));
    this.persist();
    this.emit();
  }
}

export const roiState = new RoiTrackerState();

/**
 * Draw every tracked region on a preview canvas.
 * `stageWidth/Height` are the picture size, `dx/dy/dw/dh` the fitted drawing
 * rectangle, so the same helper works in the desktop and phone previews.
 */
export function drawRoiOverlay(
  context: CanvasRenderingContext2D,
  rois: DrawnRoi[],
  stageWidth: number,
  stageHeight: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  showLabels = true,
) {
  if (!rois.length || stageWidth <= 0 || stageHeight <= 0 || dw <= 0 || dh <= 0) return;
  const scale = Math.max(1, dw / 640);
  const fontSize = Math.max(11, Math.round(13 * scale));
  const chipPad = Math.round(6 * scale);

  context.save();
  context.lineWidth = Math.max(2, Math.round(2.4 * scale));
  context.font = `700 ${fontSize}px "Segoe UI", Inter, system-ui, sans-serif`;
  context.textAlign = 'left';
  context.textBaseline = 'middle';

  for (const roi of rois) {
    const x = dx + (roi.rect.x / stageWidth) * dw;
    const y = dy + (roi.rect.y / stageHeight) * dh;
    const w = (roi.rect.width / stageWidth) * dw;
    const h = (roi.rect.height / stageHeight) * dh;

    context.globalAlpha = roi.found ? 1 : 0.6;
    if (!roi.found) context.setLineDash([Math.round(6 * scale), Math.round(4 * scale)]);
    else context.setLineDash([]);

    context.strokeStyle = roi.color;
    context.strokeRect(x, y, w, h);

    // Corner ticks make the box easy to read on a busy picture.
    context.setLineDash([]);
    const tick = Math.max(6, Math.round(10 * scale));
    context.lineWidth = Math.max(3, Math.round(3.4 * scale));
    const corners: Array<[number, number, number, number]> = [
      [x, y, x + tick, y],
      [x, y, x, y + tick],
      [x + w, y, x + w - tick, y],
      [x + w, y, x + w, y + tick],
      [x, y + h, x + tick, y + h],
      [x, y + h, x, y + h - tick],
      [x + w, y + h, x + w - tick, y + h],
      [x + w, y + h, x + w, y + h - tick],
    ];
    for (const [x1, y1, x2, y2] of corners) {
      context.beginPath();
      context.moveTo(x1, y1);
      context.lineTo(x2, y2);
      context.stroke();
    }
    context.lineWidth = Math.max(2, Math.round(2.4 * scale));

    if (showLabels) {
      const label = `${roi.name} · #${roi.trackId}`;
      const textWidth = context.measureText(label).width;
      const chipW = textWidth + chipPad * 2;
      const chipH = fontSize + chipPad;
      const chipX = clamp(x, dx, dx + dw - chipW);
      let chipY = y - chipH - 2;
      if (chipY < dy) chipY = Math.min(dy + dh - chipH, y + h + 2);
      context.fillStyle = 'rgba(15, 23, 42, 0.85)';
      context.fillRect(chipX, chipY, chipW, chipH);
      context.fillStyle = roi.color;
      context.fillRect(chipX, chipY, Math.max(3, Math.round(3 * scale)), chipH);
      context.fillStyle = '#F8FAFC';
      context.fillText(label, chipX + chipPad + 2, chipY + chipH / 2 + 1);
    }
    context.globalAlpha = 1;
  }

  context.setLineDash([]);
  context.restore();
}
