/**
 * Open-Meteo multi-point wind grid (free, no API key, CORS enabled).
 * Fetches a viewport-wide grid of wind speed/direction and interpolates
 * smooth (u, v) velocity vectors anywhere inside the visible map.
 */

export type WindLevel = '700hPa' | '10m';

export type WindVector = {
  /** Eastward velocity component (km/h). */
  u: number;
  /** Northward velocity component (km/h). */
  v: number;
  speedKmh: number;
  /** Direction the wind is blowing TOWARD (0-360° compass bearing). */
  bearing: number;
};

export type WindGrid = {
  south: number;
  north: number;
  west: number;
  east: number;
  rows: number;
  cols: number;
  level: WindLevel;
  /** Row-major south->north, west->east arrays of length rows * cols. */
  u: Float32Array;
  v: Float32Array;
  fetchedAt: number;
};

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const CACHE_MS = 10 * 60 * 1000;
const CACHE_LIMIT = 20;

const gridCache = new Map<string, WindGrid>();

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

/** Convert meteorological wind (speed + direction FROM) to (u, v) vector toward. */
export function windToUV(speedKmh: number, directionFromDeg: number): { u: number; v: number } {
  const safeSpeed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;
  const safeFrom = Number.isFinite(directionFromDeg) ? directionFromDeg : 0;
  const toRad = (((safeFrom + 180) % 360) * Math.PI) / 180;
  return {
    u: safeSpeed * Math.sin(toRad),
    v: safeSpeed * Math.cos(toRad),
  };
}

/** Generate evenly spaced (lat, lon) sample points across a bounding box. */
export function buildViewportGridCoords(
  bounds: [[number, number], [number, number]],
  cols = 7,
  rows = 5,
): {
  south: number;
  north: number;
  west: number;
  east: number;
  rows: number;
  cols: number;
  lats: number[];
  lons: number[];
} {
  const s = clamp(Math.min(bounds[0][0], bounds[1][0]), -80, 80);
  const n = clamp(Math.max(bounds[0][0], bounds[1][0]), -80, 80);
  const w = clamp(Math.min(bounds[0][1], bounds[1][1]), -180, 180);
  const e = clamp(Math.max(bounds[0][1], bounds[1][1]), -180, 180);

  const latSpan = Math.max(0.4, n - s);
  const lonSpan = Math.max(0.4, e - w);
  const south = clamp(s - latSpan * 0.08, -80, 80);
  const north = clamp(n + latSpan * 0.08, -80, 80);
  const west = clamp(w - lonSpan * 0.08, -180, 180);
  const east = clamp(e + lonSpan * 0.08, -180, 180);

  const lats: number[] = [];
  const lons: number[] = [];
  for (let r = 0; r < rows; r += 1) {
    const lat = south + ((north - south) * r) / Math.max(1, rows - 1);
    for (let c = 0; c < cols; c += 1) {
      const lon = west + ((east - west) * c) / Math.max(1, cols - 1);
      lats.push(Math.round(lat * 100) / 100);
      lons.push(Math.round(lon * 100) / 100);
    }
  }

  return { south, north, west, east, rows, cols, lats, lons };
}

/** Bilinearly interpolate wind (u, v) at any (lat, lon) inside the grid. */
export function sampleWindGrid(grid: WindGrid, lat: number, lon: number): WindVector | null {
  if (lat < grid.south || lat > grid.north || lon < grid.west || lon > grid.east) {
    return null;
  }
  const latSpan = grid.north - grid.south;
  const lonSpan = grid.east - grid.west;
  if (latSpan <= 0 || lonSpan <= 0) return null;

  const fy = ((lat - grid.south) / latSpan) * (grid.rows - 1);
  const fx = ((lon - grid.west) / lonSpan) * (grid.cols - 1);

  const r0 = Math.floor(fy);
  const c0 = Math.floor(fx);
  const r1 = Math.min(grid.rows - 1, r0 + 1);
  const c1 = Math.min(grid.cols - 1, c0 + 1);
  const ty = fy - r0;
  const tx = fx - c0;

  const idx00 = r0 * grid.cols + c0;
  const idx01 = r0 * grid.cols + c1;
  const idx10 = r1 * grid.cols + c0;
  const idx11 = r1 * grid.cols + c1;

  const u0 = grid.u[idx00] * (1 - tx) + grid.u[idx01] * tx;
  const u1 = grid.u[idx10] * (1 - tx) + grid.u[idx11] * tx;
  const u = u0 * (1 - ty) + u1 * ty;

  const v0 = grid.v[idx00] * (1 - tx) + grid.v[idx01] * tx;
  const v1 = grid.v[idx10] * (1 - tx) + grid.v[idx11] * tx;
  const v = v0 * (1 - ty) + v1 * ty;

  if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
  const speedKmh = Math.hypot(u, v);
  const bearing = ((Math.atan2(u, v) * 180) / Math.PI + 360) % 360;
  return { u, v, speedKmh, bearing };
}

/** Colour ramp for wind streamlines based on speed (km/h). */
export function windSpeedColor(speedKmh: number): string {
  if (speedKmh >= 60) return '#ef4444';
  if (speedKmh >= 40) return '#f97316';
  if (speedKmh >= 26) return '#facc15';
  if (speedKmh >= 14) return '#22c55e';
  return '#38bdf8';
}

function makeCacheKey(
  bounds: [[number, number], [number, number]],
  level: WindLevel,
  cols: number,
  rows: number,
): string {
  const step = Math.max(0.5, Math.min(10, Math.abs(bounds[1][0] - bounds[0][0]) / 6));
  const round = (x: number) => Math.round(x / step) * step;
  return `${level}|${cols}x${rows}|${round(bounds[0][0]).toFixed(1)},${round(bounds[0][1]).toFixed(1)},${round(bounds[1][0]).toFixed(1)},${round(bounds[1][1]).toFixed(1)}`;
}

/**
 * Fetch a multi-point wind grid from Open-Meteo covering the visible map bounds.
 * Cached for 10 minutes per rounded region & wind level.
 */
export async function fetchWindGrid(
  bounds: [[number, number], [number, number]],
  level: WindLevel = '700hPa',
  signal?: AbortSignal,
): Promise<WindGrid> {
  const cols = 7;
  const rows = 5;
  const cacheKey = makeCacheKey(bounds, level, cols, rows);
  const cached = gridCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached;

  const spec = buildViewportGridCoords(bounds, cols, rows);
  const params = new URLSearchParams({
    latitude: spec.lats.join(','),
    longitude: spec.lons.join(','),
    current: 'wind_speed_10m,wind_direction_10m',
    hourly: 'wind_speed_700hPa,wind_direction_700hPa',
    forecast_days: '1',
    wind_speed_unit: 'kmh',
    timezone: 'auto',
  });

  const response = await fetch(`${FORECAST_URL}?${params.toString()}`, { signal });
  if (!response.ok) {
    throw new Error(`Open-Meteo wind grid failed (${response.status}).`);
  }

  const raw = (await response.json()) as unknown;
  const items = Array.isArray(raw) ? raw : [raw];
  const count = spec.rows * spec.cols;
  const u = new Float32Array(count);
  const v = new Float32Array(count);

  const nowHour = new Date().getHours();

  for (let i = 0; i < count; i += 1) {
    const entry = (items[i] ?? {}) as Record<string, unknown>;
    const current = (entry.current ?? {}) as Record<string, unknown>;
    const hourly = (entry.hourly ?? {}) as Record<string, unknown>;
    const s700Arr = Array.isArray(hourly.wind_speed_700hPa) ? hourly.wind_speed_700hPa : [];
    const d700Arr = Array.isArray(hourly.wind_direction_700hPa) ? hourly.wind_direction_700hPa : [];
    const hrIdx = Math.min(Math.max(0, nowHour), Math.max(0, s700Arr.length - 1));

    const s700 = Number(s700Arr[hrIdx]);
    const d700 = Number(d700Arr[hrIdx]);
    const s10 = Number(current.wind_speed_10m);
    const d10 = Number(current.wind_direction_10m);

    const speed =
      level === '700hPa' && Number.isFinite(s700) && Number.isFinite(d700)
        ? s700
        : Number.isFinite(s10)
          ? s10
          : 0;
    const dirFrom =
      level === '700hPa' && Number.isFinite(s700) && Number.isFinite(d700)
        ? d700
        : Number.isFinite(d10)
          ? d10
          : 0;

    const vec = windToUV(speed, dirFrom);
    u[i] = vec.u;
    v[i] = vec.v;
  }

  const grid: WindGrid = {
    south: spec.south,
    north: spec.north,
    west: spec.west,
    east: spec.east,
    rows: spec.rows,
    cols: spec.cols,
    level,
    u,
    v,
    fetchedAt: Date.now(),
  };

  gridCache.set(cacheKey, grid);
  if (gridCache.size > CACHE_LIMIT) {
    const oldest = gridCache.keys().next().value;
    if (oldest) gridCache.delete(oldest);
  }
  return grid;
}
