import type { CountZone } from './counter';

export type TrackBox = { x: number; y: number; width: number; height: number };

export type SmartTrackerConfig = {
  enabled: boolean;
  /** Target detection/update rate in frames per second (1..30). */
  fps: number;
  /** Minimum IoU (0.05..0.95) for primary box matching. */
  iouThreshold: number;
  /** Number of consecutive missed updates before a track is dropped. */
  maxMissed: number;
};

export type TrackSnapshot = {
  id: number;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  wasInside: boolean;
  counted: boolean;
  missed: number;
};

type KalmanTrack = TrackSnapshot & {
  /** Diagonal covariance variances for position and velocity. */
  px: number;
  py: number;
  pvx: number;
  pvy: number;
  /** Last real detection center and time, so velocity stays exact after predict() or missed frames. */
  lastMeasCx: number;
  lastMeasCy: number;
  lastMeasAt: number;
};

const DEFAULT_CONFIG: SmartTrackerConfig = {
  enabled: false,
  fps: 8,
  iouThreshold: 0.3,
  maxMissed: 8,
};

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function inside(z: CountZone, cx: number, cy: number) {
  return cx >= z.x1 && cx <= z.x2 && cy >= z.y1 && cy <= z.y2;
}

function centroid(b: TrackBox) {
  return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
}

function rectFromCenter(cx: number, cy: number, width: number, height: number): TrackBox {
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

/** Intersection over Union in [0, 1] for two axis-aligned {x, y, width, height} boxes. */
export function boxIoU(a: TrackBox, b: TrackBox): number {
  const ax2 = a.x + a.width;
  const ay2 = a.y + a.height;
  const bx2 = b.x + b.width;
  const by2 = b.y + b.height;
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);
  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  if (inter <= 0) return 0;
  const union = Math.max(0, a.width) * Math.max(0, a.height) + Math.max(0, b.width) * Math.max(0, b.height) - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Lightweight IoU + 2D constant-velocity Kalman tracker used as an opt-in
 * upgrade for `counter_zone` / `counter_count`. Existing `counterState` is
 * untouched when this tracker is disabled (the default).
 */
export class SmartTracker {
  private config: SmartTrackerConfig = { ...DEFAULT_CONFIG };
  private tracks: KalmanTrack[] = [];
  private count = 0;
  private nextId = 1;
  private lastUpdateAt: number | null = null;
  private lastPredictAt: number | null = null;

  configure(partial: Partial<SmartTrackerConfig>) {
    if (partial.enabled !== undefined) this.config.enabled = Boolean(partial.enabled);
    if (partial.fps !== undefined && Number.isFinite(partial.fps)) {
      this.config.fps = clamp(Math.round(partial.fps), 1, 30);
    }
    if (partial.iouThreshold !== undefined && Number.isFinite(partial.iouThreshold)) {
      this.config.iouThreshold = clamp(partial.iouThreshold, 0.05, 0.95);
    }
    if (partial.maxMissed !== undefined && Number.isFinite(partial.maxMissed)) {
      this.config.maxMissed = clamp(Math.round(partial.maxMissed), 1, 30);
    }
  }

  getConfig(): SmartTrackerConfig {
    return { ...this.config };
  }

  isEnabled(): boolean {
    return this.config.enabled;
  }

  getIntervalMs(): number {
    if (!this.config.enabled) return 250;
    return Math.max(33, Math.round(1000 / this.config.fps));
  }

  getCount(): number {
    return this.count;
  }

  getTracks(): TrackSnapshot[] {
    return this.tracks.map(({ id, cx, cy, vx, vy, width, height, wasInside, counted, missed }) => ({
      id,
      cx,
      cy,
      vx,
      vy,
      width,
      height,
      wasInside,
      counted,
      missed,
    }));
  }

  reset() {
    this.count = 0;
    this.tracks = [];
    this.nextId = 1;
    this.lastUpdateAt = null;
    this.lastPredictAt = null;
  }

  resetRun() {
    this.config = { ...DEFAULT_CONFIG };
    this.reset();
  }

  /** Predict step for a single track over `dt` seconds. */
  private predictTrack(t: KalmanTrack, dt: number): KalmanTrack {
    const qPos = 25 * dt;
    const qVel = 120 * dt;
    return {
      ...t,
      cx: t.cx + t.vx * dt,
      cy: t.cy + t.vy * dt,
      px: t.px + t.pvx * dt * dt + qPos,
      py: t.py + t.pvy * dt * dt + qPos,
      pvx: t.pvx + qVel,
      pvy: t.pvy + qVel,
    };
  }

  /**
   * Advance predicted positions on intermediate frames between detections so
   * overlaid track IDs keep moving smoothly without creating phantom counts.
   */
  predict(nowMs?: number) {
    if (!this.tracks.length) return;
    const now = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const base = this.lastPredictAt ?? this.lastUpdateAt;
    const dt = base === null ? 0 : clamp((now - base) / 1000, 0, 0.25);
    this.lastPredictAt = now;
    if (dt <= 0) return;
    this.tracks = this.tracks.map((t) => this.predictTrack(t, dt));
  }

  /** Update tracks with new detection boxes and count zone entries once per track. */
  update(zone: CountZone | null, boxes: TrackBox[], nowMs?: number) {
    if (!zone) return;
    const now = nowMs ?? (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const dtFromUpdate =
      this.lastUpdateAt === null ? 1 / this.config.fps : clamp((now - this.lastUpdateAt) / 1000, 0.01, 1.0);
    // If predict() already moved tracks forward since lastUpdateAt, only advance remaining dt.
    const dtPredict =
      this.lastPredictAt === null
        ? dtFromUpdate
        : clamp((now - this.lastPredictAt) / 1000, 0, 1.0);
    this.lastUpdateAt = now;
    this.lastPredictAt = now;

    // 1. Predict every existing track forward to the current timestamp.
    const predicted = this.tracks.map((t) => this.predictTrack(t, dtPredict));

    // 2. Score every (track, detection) pair using IoU primary + speed-aware centroid fallback.
    type Pair = { ti: number; bi: number; score: number };
    const pairs: Pair[] = [];
    const detCenters = boxes.map(centroid);

    for (let ti = 0; ti < predicted.length; ti++) {
      const tr = predicted[ti];
      const predBox = rectFromCenter(tr.cx, tr.cy, tr.width, tr.height);
      const speed = Math.hypot(tr.vx, tr.vy);

      for (let bi = 0; bi < boxes.length; bi++) {
        const box = boxes[bi];
        const iou = boxIoU(predBox, box);
        if (iou >= this.config.iouThreshold) {
          // IoU matches live in [1.0, 2.0] so they always beat distance-only fallbacks.
          pairs.push({ ti, bi, score: 1 + iou });
          continue;
        }
        const { cx, cy } = detCenters[bi];
        const dist = Math.hypot(tr.cx - cx, tr.cy - cy);
        const sizeGate = Math.max(box.width, box.height, tr.width, tr.height) * 1.3;
        const speedGate = speed * dtFromUpdate * 1.5;
        const maxDist = Math.max(80, sizeGate + speedGate);
        if (dist <= maxDist) {
          // Distance fallback lives in (0, 1).
          pairs.push({ ti, bi, score: Math.max(0.001, 1 - dist / maxDist) });
        }
      }
    }

    // 3. Greedy global-best one-to-one assignment.
    pairs.sort((a, b) => b.score - a.score);
    const matchedTrack = new Set<number>();
    const matchedBox = new Set<number>();
    const nextTracks: KalmanTrack[] = [];

    const rPos = 16;
    const rVel = 64;

    for (const { ti, bi } of pairs) {
      if (matchedTrack.has(ti) || matchedBox.has(bi)) continue;
      matchedTrack.add(ti);
      matchedBox.add(bi);

      const prevOrig = this.tracks[ti];
      const pred = predicted[ti];
      const box = boxes[bi];
      const { cx: mx, cy: my } = detCenters[bi];

      // Kalman gains for position and measured velocity.
      const kx = pred.px / (pred.px + rPos);
      const ky = pred.py / (pred.py + rPos);
      const cx = pred.cx + kx * (mx - pred.cx);
      const cy = pred.cy + ky * (my - pred.cy);
      const px = (1 - kx) * pred.px;
      const py = (1 - ky) * pred.py;

      const dtMeas = clamp((now - prevOrig.lastMeasAt) / 1000, 0.01, 2.0);
      const measVx = (mx - prevOrig.lastMeasCx) / dtMeas;
      const measVy = (my - prevOrig.lastMeasCy) / dtMeas;
      const kvx = pred.pvx / (pred.pvx + rVel);
      const kvy = pred.pvy / (pred.pvy + rVel);
      const vx = pred.vx + kvx * (measVx - pred.vx);
      const vy = pred.vy + kvy * (measVy - pred.vy);
      const pvx = (1 - kvx) * pred.pvx;
      const pvy = (1 - kvy) * pred.pvy;

      const width = pred.width * 0.6 + box.width * 0.4;
      const height = pred.height * 0.6 + box.height * 0.4;
      const isInside = inside(zone, cx, cy);
      let counted = pred.counted;
      if (!counted && !pred.wasInside && isInside) {
        this.count += 1;
        counted = true;
      }

      nextTracks.push({
        id: pred.id,
        cx,
        cy,
        vx,
        vy,
        width,
        height,
        wasInside: isInside,
        counted,
        missed: 0,
        px,
        py,
        pvx,
        pvy,
        lastMeasCx: mx,
        lastMeasCy: my,
        lastMeasAt: now,
      });
    }

    // 4. Create new tracks for unmatched detections.
    for (let bi = 0; bi < boxes.length; bi++) {
      if (matchedBox.has(bi)) continue;
      const box = boxes[bi];
      const { cx, cy } = detCenters[bi];
      const isInside = inside(zone, cx, cy);
      let counted = false;
      if (isInside) {
        this.count += 1;
        counted = true;
      }
      nextTracks.push({
        id: this.nextId++,
        cx,
        cy,
        vx: 0,
        vy: 0,
        width: box.width,
        height: box.height,
        wasInside: isInside,
        counted,
        missed: 0,
        px: 64,
        py: 64,
        pvx: 256,
        pvy: 256,
        lastMeasCx: cx,
        lastMeasCy: cy,
        lastMeasAt: now,
      });
    }

    // 5. Retain unmatched tracks briefly (using Kalman-predicted position) to survive missed frames.
    for (let ti = 0; ti < predicted.length; ti++) {
      if (matchedTrack.has(ti)) continue;
      const tr = predicted[ti];
      if (tr.missed + 1 < this.config.maxMissed) {
        nextTracks.push({
          ...tr,
          missed: tr.missed + 1,
        });
      }
    }

    this.tracks = nextTracks;
  }
}

export const smartTrackerState = new SmartTracker();
