import { describe, expect, it } from 'vitest';
import { buildRadarTileUrl, formatRadarTime, parseRadarResponse } from '../src/lib/radar';
import { colorizeCloudPixel } from '../src/lib/satellite';
import { mapState } from '../src/lib/mapState';

describe('SAT next-level helpers', () => {
  it('parses RainViewer past and nowcast frames in chronological order', () => {
    const parsed = parseRadarResponse({
      host: 'https://tilecache.rainviewer.com/',
      radar: {
        past: [
          { time: 2000, path: '/v2/radar/2000' },
          { time: 1000, path: '/v2/radar/1000' },
        ],
        nowcast: [{ time: 2600, path: '/v2/radar/2600' }],
      },
    });
    expect(parsed.frames.map((f) => f.time)).toEqual([1000, 2000, 2600]);
    expect(parsed.frames[0].isNowcast).toBe(false);
    expect(parsed.frames[2].isNowcast).toBe(true);
    expect(buildRadarTileUrl('https://tilecache.rainviewer.com/', 'v2/radar/1000')).toBe(
      'https://tilecache.rainviewer.com/v2/radar/1000/256/{z}/{x}/{y}/2/1_1.png',
    );
    expect(formatRadarTime(0)).toBe('--:--');
    expect(formatRadarTime(1700000000)).toMatch(/^\d{2}:\d{2}$/);
  });

  it('colorizes cloud pixels distinctly for cloud, storm and ir styles', () => {
    expect(colorizeCloudPixel(0.9, 'cloud')).toEqual([236, 243, 255]);
    const stormHigh = colorizeCloudPixel(0.95, 'storm');
    expect(stormHigh[0]).toBeGreaterThan(200); // orange/red/magenta peak
    expect(stormHigh[1]).toBeLessThan(120);
    const irLow = colorizeCloudPixel(0.2, 'ir');
    const irPeak = colorizeCloudPixel(0.98, 'ir');
    expect(irPeak[0]).toBeGreaterThan(irLow[0]);
  });

  it('bumps viewSeq only on explicit camera moves and manages pins', () => {
    const startSeq = mapState.viewSeq;
    mapState.setWeatherStatus('loading');
    mapState.setWindOverlay(true);
    mapState.setLayer('dark');
    expect(mapState.viewSeq).toBe(startSeq);

    mapState.setZoom(8);
    expect(mapState.viewSeq).toBe(startSeq + 1);
    mapState.setLocation(13.08, 80.27, 'Chennai', 9);
    expect(mapState.viewSeq).toBe(startSeq + 2);

    mapState.togglePin(13.08, 80.27, 'Chennai');
    expect(mapState.isPinned(13.08, 80.27)).toBe(true);
    mapState.togglePin(13.08, 80.27, 'Chennai');
    expect(mapState.isPinned(13.08, 80.27)).toBe(false);
    mapState.setWindOverlay(false);
    mapState.setLayer('street');
  });

  it('toggles freehand draw mode, color, undo and clear cleanly', () => {
    mapState.clearDrawings();
    mapState.setMeasureMode(true);
    expect(mapState.measureMode).toBe(true);

    mapState.setDrawMode(true);
    expect(mapState.drawMode).toBe(true);
    expect(mapState.measureMode).toBe(false);

    mapState.setDrawColor('#06b6d4');
    expect(mapState.drawColor).toBe('#06b6d4');

    mapState.addDrawing([
      [13.08, 80.27],
      [13.2, 81.0],
    ]);
    mapState.addDrawing([
      [12.5, 80.5],
      [12.8, 82.0],
    ]);
    expect(mapState.drawings.length).toBe(2);
    expect(mapState.drawings[0].color).toBe('#06b6d4');

    mapState.undoDrawing();
    expect(mapState.drawings.length).toBe(1);

    mapState.clearDrawings();
    expect(mapState.drawings.length).toBe(0);
    mapState.setDrawMode(false);
    mapState.setDrawColor('#ef4444');
  });

  it('toggles windFlow independently from windOverlay', () => {
    mapState.setWindOverlay(false);
    mapState.setWindFlow(false);
    mapState.setWindFlow(true);
    expect(mapState.windFlow).toBe(true);
    expect(mapState.windOverlay).toBe(false);
    mapState.setWindOverlay(true);
    expect(mapState.windFlow).toBe(true);
    expect(mapState.windOverlay).toBe(true);
    mapState.setWindFlow(false);
    mapState.setWindOverlay(false);
  });

  it('pauses map and stops active satellite/radar animations', () => {
    mapState.startSatelliteAnimation(500);
    mapState.startRadarAnimation(500);
    expect(mapState.satelliteAnimation).not.toBeNull();
    expect(mapState.radarAnimation).not.toBeNull();

    mapState.setPaused(true);
    expect(mapState.paused).toBe(true);
    expect(mapState.satelliteAnimation).toBeNull();
    expect(mapState.radarAnimation).toBeNull();

    mapState.setPaused(false);
    expect(mapState.paused).toBe(false);
  });
});
