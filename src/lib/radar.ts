/**
 * Live precipitation radar tiles for the SAT map.
 *
 * Source: RainViewer public weather-maps API.
 * Free, no API key, CORS enabled. Provides ~2 hours of observed radar frames
 * plus ~30 minutes of short-range nowcast frames globally.
 */

export type RadarFrame = {
  /** Unix timestamp in seconds. */
  time: number;
  /** Path segment returned by RainViewer API. */
  path: string;
  /** True for short-range forecast (nowcast) frames. */
  isNowcast: boolean;
  /** Ready-to-use Leaflet tile URL template. */
  tileUrl: string;
};

export type RadarData = {
  host: string;
  frames: RadarFrame[];
  fetchedAt: number;
  attribution: string;
};

const RAINVIEWER_URL = 'https://api.rainviewer.com/public/weather-maps.json';
const CACHE_MS = 5 * 60 * 1000;
/** Color scheme 2 = Universal Blue, 6 = NEXRAD Level III. */
const TILE_SIZE = 256;
const COLOR_SCHEME = 2;
const SMOOTH_OPTIONS = '1_1';

export const RADAR_ATTRIBUTION = 'Radar © RainViewer';

let cached: RadarData | null = null;

type RawRadarEntry = { time?: unknown; path?: unknown };
type RawRadarResponse = {
  host?: unknown;
  radar?: {
    past?: RawRadarEntry[];
    nowcast?: RawRadarEntry[];
  };
};

export function buildRadarTileUrl(host: string, path: string, scheme = COLOR_SCHEME): string {
  const cleanHost = host.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${cleanHost}${cleanPath}/${TILE_SIZE}/{z}/{x}/{y}/${scheme}/${SMOOTH_OPTIONS}.png`;
}

export function formatRadarTime(unixSeconds: number): string {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return '--:--';
  return new Date(unixSeconds * 1000).toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function normalizeFrames(
  host: string,
  entries: RawRadarEntry[] | undefined,
  isNowcast: boolean,
): RadarFrame[] {
  if (!Array.isArray(entries)) return [];
  const out: RadarFrame[] = [];
  for (const entry of entries) {
    const time = Number(entry?.time);
    const path = typeof entry?.path === 'string' ? entry.path.trim() : '';
    if (!Number.isFinite(time) || !path) continue;
    out.push({
      time,
      path,
      isNowcast,
      tileUrl: buildRadarTileUrl(host, path),
    });
  }
  return out;
}

/**
 * Parse a RainViewer API payload into a normalized frame list.
 */
export function parseRadarResponse(raw: unknown, now = Date.now()): RadarData {
  const data = (raw ?? {}) as RawRadarResponse;
  const host =
    typeof data.host === 'string' && data.host.startsWith('http')
      ? data.host
      : 'https://tilecache.rainviewer.com';
  const past = normalizeFrames(host, data.radar?.past, false);
  const nowcast = normalizeFrames(host, data.radar?.nowcast, true);
  const frames = [...past, ...nowcast].sort((a, b) => a.time - b.time);
  return {
    host,
    frames,
    fetchedAt: now,
    attribution: RADAR_ATTRIBUTION,
  };
}

/** Fetch latest RainViewer radar + nowcast frames (cached for 5 minutes). */
export async function fetchRainRadar(signal?: AbortSignal): Promise<RadarData> {
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS && cached.frames.length > 0) {
    return cached;
  }

  const response = await fetch(RAINVIEWER_URL, { signal });
  if (!response.ok) {
    throw new Error(`RainViewer radar request failed (${response.status}).`);
  }
  const json = await response.json();
  const parsed = parseRadarResponse(json);
  if (!parsed.frames.length) {
    throw new Error('No live rain radar frames are currently available.');
  }
  cached = parsed;
  return parsed;
}
