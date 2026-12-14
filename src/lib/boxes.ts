/**
 * Rectangle maths for the classic-CV lesson: a student draws a manual box from
 * two corners (x1, y1) → (x2, y2) and the app compares it with the region that
 * `find regions` detected. Everything here is plain picture-pixel geometry.
 */

export type PixelBox = { x1: number; y1: number; x2: number; y2: number };

export type OverlapReport = {
  /** Area shared by both boxes, in square pixels. */
  intersection: number;
  /** Area covered by either box, in square pixels. */
  union: number;
  /** Intersection over union, 0-100 with one decimal. */
  iou: number;
};

/** Put the corners in left/top, right/bottom order (a drag may go backwards). */
export function normaliseBox(x1: number, y1: number, x2: number, y2: number): PixelBox {
  return {
    x1: Math.min(x1, x2),
    y1: Math.min(y1, y2),
    x2: Math.max(x1, x2),
    y2: Math.max(y1, y2),
  };
}

export function boxArea(box: PixelBox): number {
  return Math.max(0, box.x2 - box.x1) * Math.max(0, box.y2 - box.y1);
}

/** The shared rectangle, or null when the two boxes do not touch. */
export function intersectionBox(a: PixelBox, b: PixelBox): PixelBox | null {
  const left = Math.max(a.x1, b.x1);
  const top = Math.max(a.y1, b.y1);
  const right = Math.min(a.x2, b.x2);
  const bottom = Math.min(a.y2, b.y2);
  if (right <= left || bottom <= top) return null;
  return { x1: left, y1: top, x2: right, y2: bottom };
}

export function intersectionArea(a: PixelBox, b: PixelBox): number {
  const shared = intersectionBox(a, b);
  return shared ? boxArea(shared) : 0;
}

export function unionArea(a: PixelBox, b: PixelBox): number {
  return boxArea(a) + boxArea(b) - intersectionArea(a, b);
}

/** Intersection / union as a percentage, so 100 means the boxes match exactly. */
export function iouPercent(a: PixelBox, b: PixelBox): number {
  const union = unionArea(a, b);
  if (union <= 0) return 0;
  return Math.round((intersectionArea(a, b) / union) * 1000) / 10;
}

export function overlapReport(a: PixelBox, b: PixelBox): OverlapReport {
  return {
    intersection: intersectionArea(a, b),
    union: unionArea(a, b),
    iou: iouPercent(a, b),
  };
}

/** Format a pixel area for the preview / run log: 12480 → "12,480 px²". */
export function formatArea(area: number): string {
  return `${Math.round(area).toLocaleString('en-IN')} px²`;
}

class ManualBoxState {
  private box: PixelBox | null = null;
  private colour = '#3B82F6';
  private thickness = 2;

  set(box: PixelBox, colour: string, thickness: number) {
    this.box = box;
    this.colour = colour;
    this.thickness = thickness;
  }

  get current(): PixelBox | null {
    return this.box;
  }

  get drawColour(): string {
    return this.colour;
  }

  get drawThickness(): number {
    return this.thickness;
  }

  /** Forget the box between runs so a stale comparison cannot be shown. */
  resetRun() {
    this.box = null;
  }
}

export const manualBoxState = new ManualBoxState();
