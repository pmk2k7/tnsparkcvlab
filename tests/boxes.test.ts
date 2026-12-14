import { describe, expect, it } from 'vitest';
import {
  boxArea,
  formatArea,
  intersectionArea,
  intersectionBox,
  iouPercent,
  manualBoxState,
  normaliseBox,
  overlapReport,
  unionArea,
} from '../src/lib/boxes';

const A = { x1: 0, y1: 0, x2: 100, y2: 100 };

describe('box geometry for the classic overlap lesson', () => {
  it('puts corners in left/top order even when the student drags backwards', () => {
    expect(normaliseBox(300, 200, 100, 50)).toEqual({ x1: 100, y1: 50, x2: 300, y2: 200 });
  });

  it('measures area in square pixels', () => {
    expect(boxArea(A)).toBe(10000);
    expect(boxArea({ x1: 10, y1: 10, x2: 10, y2: 80 })).toBe(0);
  });

  it('finds the shared rectangle when the boxes overlap', () => {
    expect(intersectionBox(A, { x1: 50, y1: 50, x2: 150, y2: 150 })).toEqual({
      x1: 50,
      y1: 50,
      x2: 100,
      y2: 100,
    });
    expect(intersectionArea(A, { x1: 200, y1: 200, x2: 240, y2: 260 })).toBe(0);
  });

  it('computes intersection, union and IoU for the same box', () => {
    const report = overlapReport(A, A);
    expect(report.intersection).toBe(10000);
    expect(report.union).toBe(10000);
    expect(report.iou).toBe(100);
  });

  it('computes half overlap as 33.3 % IoU', () => {
    const B = { x1: 50, y1: 0, x2: 150, y2: 100 };
    expect(intersectionArea(A, B)).toBe(5000);
    expect(unionArea(A, B)).toBe(15000);
    expect(iouPercent(A, B)).toBe(33.3);
  });

  it('returns 0 IoU when the boxes do not touch', () => {
    expect(iouPercent(A, { x1: 200, y1: 0, x2: 260, y2: 60 })).toBe(0);
  });

  it('keeps the manual box between runs and forgets it on a new run', () => {
    manualBoxState.set(normaliseBox(80, 60, 320, 260), '#3B82F6', 2);
    expect(manualBoxState.current).toEqual({ x1: 80, y1: 60, x2: 320, y2: 260 });
    expect(manualBoxState.drawColour).toBe('#3B82F6');
    manualBoxState.resetRun();
    expect(manualBoxState.current).toBeNull();
  });

  it('formats pixel areas for the preview', () => {
    expect(formatArea(12480)).toMatch(/12,480 px/);
  });
});
