import { describe, expect, it } from 'vitest';
import { boxIoU, SmartTracker } from '../src/lib/smartTracker';
import { counterState } from '../src/lib/counter';

const ZONE = { x1: 200, y1: 0, x2: 350, y2: 200 };

describe('SmartTracker (opt-in IoU + Kalman tracking)', () => {
  it('defaults to OFF and preserves classic 250 ms interval', () => {
    const tracker = new SmartTracker();
    expect(tracker.isEnabled()).toBe(false);
    expect(tracker.getIntervalMs()).toBe(250);
  });

  it('computes IoU accurately and clamps config values', () => {
    const a = { x: 0, y: 0, width: 100, height: 100 };
    const b = { x: 50, y: 0, width: 100, height: 100 };
    expect(boxIoU(a, a)).toBe(1);
    expect(boxIoU(a, b)).toBeCloseTo(1 / 3, 5);
    expect(boxIoU(a, { x: 200, y: 0, width: 50, height: 50 })).toBe(0);

    const tracker = new SmartTracker();
    tracker.configure({ enabled: true, fps: 100, iouThreshold: 0.01 });
    expect(tracker.getConfig().fps).toBe(30);
    expect(tracker.getConfig().iouThreshold).toBe(0.05);
    expect(tracker.getIntervalMs()).toBe(33);
  });

  it('counts a moving object once across the zone even with a missed frame', () => {
    const tracker = new SmartTracker();
    tracker.configure({ enabled: true, fps: 10, iouThreshold: 0.25, maxMissed: 5 });

    // Frame 0..2: fast object moving right at 40 px per 100 ms (400 px/s)
    tracker.update(ZONE, [{ x: 40, y: 60, width: 50, height: 50 }], 0);
    tracker.update(ZONE, [{ x: 80, y: 60, width: 50, height: 50 }], 100);
    tracker.update(ZONE, [{ x: 120, y: 60, width: 50, height: 50 }], 200);
    expect(tracker.getCount()).toBe(0);

    // Intermediate frame prediction keeps motion moving without phantom counts
    tracker.predict(250);
    expect(tracker.getCount()).toBe(0);
    expect(tracker.getTracks()[0].cx).toBeGreaterThan(145);

    // Frame 3: missed detection while approaching the zone
    tracker.update(ZONE, [], 300);
    expect(tracker.getTracks()).toHaveLength(1);
    expect(tracker.getTracks()[0].missed).toBe(1);

    // Frame 4: reappears inside the zone -> same track ID, counted once
    const idBefore = tracker.getTracks()[0].id;
    tracker.update(ZONE, [{ x: 200, y: 60, width: 50, height: 50 }], 400);
    expect(tracker.getCount()).toBe(1);
    expect(tracker.getTracks()[0].id).toBe(idBefore);

    // Frame 5: still inside zone -> must NOT double-count
    tracker.update(ZONE, [{ x: 240, y: 60, width: 50, height: 50 }], 500);
    expect(tracker.getCount()).toBe(1);
  });

  it('tracks two objects crossing together without mixing IDs or double-counting', () => {
    const tracker = new SmartTracker();
    tracker.configure({ enabled: true, fps: 10, iouThreshold: 0.25 });

    tracker.update(
      ZONE,
      [
        { x: 100, y: 20, width: 40, height: 40 },
        { x: 100, y: 120, width: 40, height: 40 },
      ],
      0,
    );
    const ids = tracker.getTracks().map((t) => t.id).sort();

    tracker.update(
      ZONE,
      [
        { x: 145, y: 20, width: 40, height: 40 },
        { x: 145, y: 120, width: 40, height: 40 },
      ],
      100,
    );
    tracker.update(
      ZONE,
      [
        { x: 210, y: 20, width: 40, height: 40 },
        { x: 210, y: 120, width: 40, height: 40 },
      ],
      200,
    );
    expect(tracker.getCount()).toBe(2);
    expect(tracker.getTracks().map((t) => t.id).sort()).toEqual(ids);

    tracker.update(
      ZONE,
      [
        { x: 260, y: 20, width: 40, height: 40 },
        { x: 260, y: 120, width: 40, height: 40 },
      ],
      300,
    );
    expect(tracker.getCount()).toBe(2);
  });

  it('resetRun turns tracking OFF again without affecting classic counterState', () => {
    counterState.clear();
    counterState.setZone(ZONE);
    counterState.update([{ x: 220, y: 50, width: 40, height: 40 }]);
    expect(counterState.getCount()).toBe(1);

    const tracker = new SmartTracker();
    tracker.configure({ enabled: true, fps: 15, iouThreshold: 0.4 });
    tracker.update(ZONE, [{ x: 220, y: 50, width: 40, height: 40 }], 0);
    expect(tracker.getCount()).toBe(1);

    tracker.resetRun();
    expect(tracker.isEnabled()).toBe(false);
    expect(tracker.getCount()).toBe(0);
    expect(tracker.getIntervalMs()).toBe(250);
    // Classic counter remains untouched
    expect(counterState.getCount()).toBe(1);
    counterState.clear();
  });
});
