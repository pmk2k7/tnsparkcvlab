import type { Detection } from './detector';

export type CountZone = { x1: number; y1: number; x2: number; y2: number };

type Tracked = {
  id: number;
  cx: number;
  cy: number;
  wasInside: boolean;
  counted: boolean;
  missed: number;
};

function inside(z: CountZone, cx: number, cy: number) {
  return cx >= z.x1 && cx <= z.x2 && cy >= z.y1 && cy <= z.y2;
}

function centroid(b: { x: number; y: number; width: number; height: number }) {
  return { cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
}

class CounterState {
  zone: CountZone | null = null;
  count = 0;
  private tracked: Tracked[] = [];
  private nextId = 1;

  setZone(zone: CountZone) {
    this.zone = zone;
  }

  reset() {
    this.count = 0;
    this.tracked = [];
    this.nextId = 1;
  }

  clear() {
    this.zone = null;
    this.reset();
  }

  update(boxes: Array<Pick<Detection, 'x' | 'y' | 'width' | 'height'>>) {
    if (!this.zone) return;
    const zone = this.zone;
    const used = new Set<number>();
    const next: Tracked[] = [];

    for (const box of boxes) {
      const { cx, cy } = centroid(box);
      // nearest previous track
      let bestIdx = -1;
      let bestD = Infinity;
      for (let i = 0; i < this.tracked.length; i++) {
        if (used.has(i)) continue;
        const t = this.tracked[i];
        const d = Math.hypot(t.cx - cx, t.cy - cy);
        if (d < bestD) { bestD = d; bestIdx = i; }
      }
      const maxD = Math.max(80, Math.max(box.width, box.height) * 1.2);
      const prev = bestIdx >= 0 && bestD <= maxD ? this.tracked[bestIdx] : null;
      if (bestIdx >= 0 && prev) used.add(bestIdx);
      const isInside = inside(zone, cx, cy);
      const wasInside = prev ? prev.wasInside : false;
      let counted = prev ? prev.counted : false;
      // count once when an object crosses from outside to inside the zone
      if (!counted && !wasInside && isInside) {
        this.count += 1;
        counted = true;
      }
      next.push({ id: prev ? prev.id : this.nextId++, cx, cy, wasInside: isInside, counted, missed: 0 });
    }

    // keep unmatched tracks briefly to survive missed detections
    for (let i = 0; i < this.tracked.length; i++) {
      if (used.has(i)) continue;
      const t = this.tracked[i];
      if (t.missed < 5) next.push({ ...t, missed: t.missed + 1 });
    }
    this.tracked = next;
  }

  getZone() { return this.zone; }
  getCount() { return this.count; }
}

export const counterState = new CounterState();
