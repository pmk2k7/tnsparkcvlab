import { beforeEach, describe, expect, it } from 'vitest';
import { buildTemplate, roiState, type RoiRect } from '../src/lib/roiTracker';

/** White picture. */
function blank(width = 200, height = 140) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 255;
    data[i + 2] = 255;
    data[i + 3] = 255;
  }
  return new ImageData(data, width, height);
}

/** Paint a solid rectangle onto a picture. */
function box(img: ImageData, rect: RoiRect, rgb: [number, number, number]) {
  for (let y = Math.round(rect.y); y < Math.round(rect.y + rect.height); y += 1) {
    for (let x = Math.round(rect.x); x < Math.round(rect.x + rect.width); x += 1) {
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
      const i = (y * img.width + x) * 4;
      img.data[i] = rgb[0];
      img.data[i + 1] = rgb[1];
      img.data[i + 2] = rgb[2];
      img.data[i + 3] = 255;
    }
  }
}

describe('drawn region tracker', () => {
  beforeEach(() => {
    roiState.clear();
  });

  it('builds a template whose colour matches the drawn patch', () => {
    const frame = blank();
    box(frame, { x: 30, y: 30, width: 30, height: 30 }, [220, 30, 30]);
    // Add a light stripe so the patch has some texture to correlate on.
    box(frame, { x: 42, y: 30, width: 6, height: 30 }, [250, 240, 240]);
    const template = buildTemplate(frame, { x: 30, y: 30, width: 30, height: 30 });
    expect(template).not.toBeNull();
    expect(template!.r).toBeGreaterThan(150);
    expect(template!.g).toBeLessThan(130);
    expect(template!.b).toBeLessThan(130);
    expect(template!.std).toBeGreaterThan(0.05);
  });

  it('follows a red object when it moves to a new position', () => {
    const first = blank();
    box(first, { x: 20, y: 20, width: 24, height: 24 }, [230, 40, 40]);
    const roi = roiState.add({ x: 20, y: 20, width: 24, height: 24 }, first, 'Red ball');
    expect(roi.name).toBe('Red ball');
    expect(roi.trackId).toBe(1);

    const second = blank();
    box(second, { x: 40, y: 26, width: 24, height: 24 }, [230, 40, 40]);
    const found = roiState.track(second);

    expect(found).toBe(1);
    const tracked = roiState.getRois()[0];
    expect(tracked.found).toBe(true);
    expect(Math.abs(tracked.rect.x - 40)).toBeLessThanOrEqual(6);
    expect(Math.abs(tracked.rect.y - 26)).toBeLessThanOrEqual(6);
  });

  it('tracks several regions at once with their own names and colours', () => {
    const first = blank(260, 160);
    box(first, { x: 20, y: 20, width: 26, height: 26 }, [230, 40, 40]);
    box(first, { x: 170, y: 90, width: 30, height: 30 }, [40, 70, 220]);
    roiState.add({ x: 20, y: 20, width: 26, height: 26 }, first, 'Red box');
    roiState.add({ x: 170, y: 90, width: 30, height: 30 }, first, 'Blue box');

    const rois = roiState.getRois();
    expect(rois).toHaveLength(2);
    expect(rois[0].name).toBe('Red box');
    expect(rois[1].name).toBe('Blue box');
    expect(rois[0].color).not.toBe(rois[1].color);
    expect(rois[0].trackId).toBe(1);
    expect(rois[1].trackId).toBe(2);

    const second = blank(260, 160);
    box(second, { x: 30, y: 24, width: 26, height: 26 }, [230, 40, 40]);
    box(second, { x: 160, y: 96, width: 30, height: 30 }, [40, 70, 220]);
    expect(roiState.track(second)).toBe(2);
  });

  it('reports count, names, ids, boxes and match score to blocks', () => {
    const frame = blank();
    box(frame, { x: 10, y: 10, width: 20, height: 20 }, [220, 30, 30]);
    roiState.add({ x: 10, y: 10, width: 20, height: 20 }, frame, 'Pen');
    roiState.track(frame);

    expect(roiState.value('count', 'any')).toBe(1);
    expect(roiState.value('list', 'any')).toBe('Pen #1');
    expect(roiState.value('name', 'Pen')).toBe('Pen');
    expect(roiState.value('id', 'any')).toBe(1);
    expect(roiState.value('x', 'any')).toBe(10);
    expect(roiState.value('w', 'any')).toBe(20);
    expect(roiState.value('found', 'any')).toBe(true);
    expect(Number(roiState.value('score', 'any'))).toBeGreaterThan(50);
  });

  it('keeps names and colours through save / restore', () => {
    const frame = blank();
    box(frame, { x: 10, y: 10, width: 20, height: 20 }, [220, 30, 30]);
    roiState.add({ x: 10, y: 10, width: 20, height: 20 }, frame, 'Sticker');
    roiState.setColor(roiState.getRois()[0].id, '#123456');
    const saved = roiState.toJSON();

    roiState.clear();
    expect(roiState.roisCount).toBe(0);

    roiState.restore(saved);
    const restored = roiState.getRois()[0];
    expect(restored.name).toBe('Sticker');
    expect(restored.color).toBe('#123456');
    expect(restored.trackId).toBe(1);
    expect(restored.rect).toEqual(restored.base);
  });

  it('scales boxes when the same project is opened on a bigger picture', () => {
    const small = blank(200, 140);
    box(small, { x: 40, y: 30, width: 20, height: 20 }, [220, 30, 30]);
    roiState.add({ x: 40, y: 30, width: 20, height: 20 }, small, 'Ball');
    const saved = roiState.toJSON();
    expect(saved[0].stageWidth).toBe(200);
    expect(saved[0].stageHeight).toBe(140);

    roiState.clear();
    roiState.restore(saved);
    roiState.fitToFrame(400, 280);

    const roi = roiState.getRois()[0];
    expect(roi.base.x).toBeCloseTo(80, 0);
    expect(roi.base.y).toBeCloseTo(60, 0);
    expect(roi.base.width).toBeCloseTo(40, 0);
    expect(roi.rect).toEqual(roi.base);

    const big = blank(400, 280);
    box(big, { x: 82, y: 62, width: 40, height: 40 }, [220, 30, 30]);
    expect(roiState.track(big)).toBe(1);
    expect(roiState.getRois()[0].found).toBe(true);
  });

  it('finds the object again after it disappears and reappears far away', () => {
    const first = blank(300, 200);
    box(first, { x: 20, y: 20, width: 24, height: 24 }, [230, 40, 40]);
    roiState.add({ x: 20, y: 20, width: 24, height: 24 }, first, 'Red card');
    expect(roiState.track(first)).toBe(1);

    // The object leaves the picture for a while.
    const empty = blank(300, 200);
    for (let i = 0; i < 12; i += 1) roiState.track(empty);
    expect(roiState.getRois()[0].found).toBe(false);

    // It comes back on the far side; the full-frame recovery sweep finds it.
    const later = blank(300, 200);
    box(later, { x: 220, y: 140, width: 24, height: 24 }, [230, 40, 40]);
    expect(roiState.track(later)).toBe(1);
    // The box deliberately eases towards the new spot, so give it a few frames.
    roiState.track(later);
    roiState.track(later);
    const roi = roiState.getRois()[0];
    expect(roi.found).toBe(true);
    expect(Math.abs(roi.rect.x - 220)).toBeLessThanOrEqual(20);
    expect(Math.abs(roi.rect.y - 140)).toBeLessThanOrEqual(20);
  });
});
