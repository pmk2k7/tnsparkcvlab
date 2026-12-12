export type TrackPoint = {
  x: number;
  y: number;
  label?: string;
  color?: { r: number; g: number; b: number };
};

type Listener = () => void;

class TrackerState {
  p1: TrackPoint | null = null;
  p2: TrackPoint | null = null;
  listeners = new Set<Listener>();

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  setPoint(which: 1 | 2, pt: TrackPoint | null) {
    if (which === 1) this.p1 = pt;
    else this.p2 = pt;
    this.emit();
  }
  get(which: 1 | 2) {
    return which === 1 ? this.p1 : this.p2;
  }
  clear() {
    this.p1 = null;
    this.p2 = null;
    this.emit();
  }
}

export const trackerState = new TrackerState();

function sampleColor(frame: ImageData, x: number, y: number) {
  const sx = Math.max(0, Math.min(frame.width - 1, Math.round(x)));
  const sy = Math.max(0, Math.min(frame.height - 1, Math.round(y)));
  const i = (sy * frame.width + sx) * 4;
  const d = frame.data;
  return { r: d[i], g: d[i + 1], b: d[i + 2] };
}

// Simple tracking: find nearest detected object center to previous point; fallback to color/patch search nearby.
export function updateTrackedPoint(
  which: 1 | 2,
  frame: ImageData,
  detections: Array<{ label: string; x: number; y: number; width: number; height: number }>,
) {
  const pt = trackerState.get(which);
  if (!pt) return null;
  // Prefer detection nearest to last known position (same label preferred)
  let best: { x: number; y: number; label: string; dist: number; same: boolean } | null = null;
  for (const det of detections) {
    const cx = det.x + det.width / 2,
      cy = det.y + det.height / 2;
    const dist = Math.hypot(cx - pt.x, cy - pt.y);
    const same = !!pt.label && det.label === pt.label;
    if (!best || (same && !best.same) || (same === best.same && dist < best.dist)) {
      best = { x: cx, y: cy, label: det.label, dist, same };
    }
  }
  // Accept detection if reasonably close or same label
  if (best && (best.same || best.dist < Math.max(60, frame.width * 0.15))) {
    const np = {
      x: best.x,
      y: best.y,
      label: best.label,
      color: sampleColor(frame, best.x, best.y),
    };
    trackerState.setPoint(which, np);
    return np;
  }

  // Fallback: local color search around previous point
  if (pt.color) {
    const radius = 50;
    const step = 4;
    let bx = pt.x,
      by = pt.y,
      bd = Infinity;
    const x0 = Math.max(0, Math.round(pt.x - radius)),
      x1 = Math.min(frame.width - 1, Math.round(pt.x + radius));
    const y0 = Math.max(0, Math.round(pt.y - radius)),
      y1 = Math.min(frame.height - 1, Math.round(pt.y + radius));
    for (let y = y0; y <= y1; y += step) {
      for (let x = x0; x <= x1; x += step) {
        const i = (y * frame.width + x) * 4;
        const d = frame.data;
        const dr = d[i] - pt.color.r,
          dg = d[i + 1] - pt.color.g,
          db = d[i + 2] - pt.color.b;
        const cd = dr * dr + dg * dg + db * db;
        const dd = (x - pt.x) * (x - pt.x) + (y - pt.y) * (y - pt.y);
        const score = cd + dd * 0.15;
        if (score < bd) {
          bd = score;
          bx = x;
          by = y;
        }
      }
    }
    // refine
    let rx = bx,
      ry = by,
      rd = Infinity;
    for (let y = Math.max(y0, by - step); y <= Math.min(y1, by + step); y++) {
      for (let x = Math.max(x0, bx - step); x <= Math.min(x1, bx + step); x++) {
        const i = (y * frame.width + x) * 4;
        const d = frame.data;
        const dr = d[i] - pt.color.r,
          dg = d[i + 1] - pt.color.g,
          db = d[i + 2] - pt.color.b;
        const cd = dr * dr + dg * dg + db * db;
        const dd = (x - pt.x) * (x - pt.x) + (y - pt.y) * (y - pt.y);
        const score = cd + dd * 0.1;
        if (score < rd) {
          rd = score;
          rx = x;
          ry = y;
        }
      }
    }
    const np = { x: rx, y: ry, label: pt.label, color: pt.color };
    trackerState.setPoint(which, np);
    return np;
  }
  return pt;
}

export function drawTrackMarkers(frame: ImageData): ImageData {
  const p1 = trackerState.p1,
    p2 = trackerState.p2;
  if (!p1 && !p2) return frame;
  const c = document.createElement('canvas');
  c.width = frame.width;
  c.height = frame.height;
  const ctx = c.getContext('2d')!;
  ctx.putImageData(frame, 0, 0);
  const draw = (p: TrackPoint, label: string, color: string) => {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - 12, p.y);
    ctx.lineTo(p.x + 12, p.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 12);
    ctx.lineTo(p.x, p.y + 12);
    ctx.stroke();
    ctx.font = '12px sans-serif';
    ctx.fillText(`${label} (${Math.round(p.x)},${Math.round(p.y)})`, p.x + 10, p.y - 10);
  };
  if (p1) draw(p1, 'P1', '#00e5ff');
  if (p2) draw(p2, 'P2', '#ff9800');
  if (p1 && p2) {
    ctx.strokeStyle = '#ffeb3b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const mx = (p1.x + p2.x) / 2,
      my = (p1.y + p2.y) / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(mx + 6, my - 18, 90, 18);
    ctx.fillStyle = '#fff';
    ctx.fillText(`${d.toFixed(1)} px`, mx + 10, my - 5);
  }
  return ctx.getImageData(0, 0, frame.width, frame.height);
}
