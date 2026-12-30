import { describe, expect, it } from 'vitest';
import {
  buildViewportGridCoords,
  sampleWindGrid,
  windSpeedColor,
  windToUV,
  type WindGrid,
} from '../src/lib/windGrid';

describe('Open-Meteo viewport wind grid', () => {
  it('converts meteorological FROM direction to eastward/northward UV components', () => {
    const east = windToUV(20, 270);
    expect(east.u).toBeCloseTo(20, 3);
    expect(east.v).toBeCloseTo(0, 3);

    const north = windToUV(15, 180);
    expect(north.u).toBeCloseTo(0, 3);
    expect(north.v).toBeCloseTo(15, 3);
  });

  it('builds clamped grid coordinates covering the viewport', () => {
    const spec = buildViewportGridCoords(
      [
        [8, 74],
        [16, 84],
      ],
      7,
      5,
    );
    expect(spec.lats.length).toBe(35);
    expect(spec.lons.length).toBe(35);
    expect(spec.south).toBeLessThan(8);
    expect(spec.north).toBeGreaterThan(16);
  });

  it('bilinearly interpolates UV vectors inside a wind grid', () => {
    const grid: WindGrid = {
      south: 0,
      north: 10,
      west: 0,
      east: 10,
      rows: 2,
      cols: 2,
      level: '700hPa',
      u: new Float32Array([10, 30, 10, 30]),
      v: new Float32Array([0, 0, 20, 20]),
      fetchedAt: Date.now(),
    };
    const mid = sampleWindGrid(grid, 5, 5);
    expect(mid).not.toBeNull();
    expect(mid!.u).toBeCloseTo(20, 3);
    expect(mid!.v).toBeCloseTo(10, 3);
    expect(mid!.speedKmh).toBeCloseTo(Math.hypot(20, 10), 3);
    expect(sampleWindGrid(grid, 20, 5)).toBeNull();
  });

  it('maps wind speeds to readable storm/breeze colours', () => {
    expect(windSpeedColor(5)).toBe('#38bdf8');
    expect(windSpeedColor(18)).toBe('#22c55e');
    expect(windSpeedColor(32)).toBe('#facc15');
    expect(windSpeedColor(48)).toBe('#f97316');
    expect(windSpeedColor(72)).toBe('#ef4444');
  });
});
