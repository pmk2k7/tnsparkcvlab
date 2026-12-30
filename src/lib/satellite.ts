/**
 * Real satellite cloud imagery for the SAT map.
 *
 * Source: NASA GIBS (Global Imagery Browse Services) — Himawari-9 AHI
 * Band 13 clean infrared. Free, no API key, CORS enabled, ~10 minute frames.
 *
 * The infrared image is converted to a transparent cloud mask in the browser.
 * Only bright/cold cloud tops remain, so the overlay follows the real cloud
 * shapes and the real drift between frames.
 */

export type GeoBounds = [[number, number], [number, number]];

export type SatelliteStyle = 'cloud' | 'storm' | 'ir';

export type CloudFrameMetrics = {
  /** Centroid in lat/lon, alpha-weighted. */
  centroid: [number, number] | null;
  /** Approximate cloud cluster size in km. */
  widthKm: number;
  heightKm: number;
  /** Fraction of frame area covered by cloud pixels (0-100). */
  coverage: number;
  /** Fraction of frame covered by deep convective storm tops (0-100). */
  stormCorePct: number;
  /** Peak cloud intensity score (0-100). */
  maxIntensity: number;
};

export type SatelliteFrame = {
  /** ISO timestamp, or "latest" when the upstream default frame was used. */
  time: string;
  dataUrl: string;
  metrics: CloudFrameMetrics;
};

export type CloudMotion = {
  bearing: number;
  speedKmh: number;
  from: [number, number];
  to: [number, number];
  gapMinutes: number;
};

export type SatelliteCloudSet = {
  frames: SatelliteFrame[];
  bounds: GeoBounds;
  attribution: string;
};

const GIBS_WMS = 'https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi';
const GIBS_WMTS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi';
const LAYER = 'Himawari_AHI_Band13_Clean_Infrared';
const TILE_MATRIX = 'GoogleMapsCompatible_Level7';

export const SATELLITE_ATTRIBUTION = 'Himawari-9 AHI · JAXA · NASA GIBS';

const MAX_FRAMES = 12;
const FRAME_SIZE = 640;
/** IR brightness range that maps to cloud opacity (max RGB channel). */
const CLOUD_LOW = 140;
const CLOUD_HIGH = 205;
const CACHE_LIMIT = 80;

const EARTH_RADIUS = 6378137;
const frameCache = new Map<string, SatelliteFrame>();

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function isAbort(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}

function project(lat: number, lon: number): [number, number] {
  return [
    (lon * Math.PI * EARTH_RADIUS) / 180,
    Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * EARTH_RADIUS,
  ];
}

function unproject(x: number, y: number): [number, number] {
  const lon = (x / EARTH_RADIUS) * (180 / Math.PI);
  const lat = (2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2) * (180 / Math.PI);
  return [lat, lon];
}

function frameSize(bounds: GeoBounds) {
  const sw = project(bounds[0][0], bounds[0][1]);
  const ne = project(bounds[1][0], bounds[1][1]);
  const widthM = Math.max(1, ne[0] - sw[0]);
  const heightM = Math.max(1, ne[1] - sw[1]);
  // Match the image aspect to the map bounds so Leaflet never stretches it.
  const scale = FRAME_SIZE / Math.max(widthM, heightM);
  return {
    bbox: `${sw[0]},${sw[1]},${ne[0]},${ne[1]}`,
    width: Math.max(64, Math.round(widthM * scale)),
    height: Math.max(64, Math.round(heightM * scale)),
  };
}

/** Grow the requested box so clouds just outside the viewport stay visible. */
function expandBounds(bounds: GeoBounds, factor = 1.35): GeoBounds {
  const [[south, west], [north, east]] = bounds;
  const centreLat = (south + north) / 2;
  const centreLon = (west + east) / 2;
  const halfLat = Math.max(0.01, (north - south) / 2) * factor;
  const halfLon = Math.max(0.01, (east - west) / 2) * factor;
  return [
    [clamp(centreLat - halfLat, -85, 85), clamp(centreLon - halfLon, -180, 180)],
    [clamp(centreLat + halfLat, -85, 85), clamp(centreLon + halfLon, -180, 180)],
  ];
}

function isoStamp(time: number) {
  return new Date(time).toISOString().replace('.000Z', 'Z');
}

function parsePeriod(value: string): number | null {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(value.trim());
  if (!match) return null;
  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const ms = ((days * 24 + hours) * 60 + minutes) * 60 * 1000;
  return ms > 0 ? ms : null;
}

/** Parse GIBS DescribeDomains XML into a sorted list of unix timestamps. */
function parseTimeDomain(xml: string): number[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const domain = doc.querySelector('DimensionDomain > Domain')?.textContent ?? '';
  if (!domain) return [];

  const times = new Set<number>();
  for (const segment of domain.split(',')) {
    const [startRaw, endRaw, periodRaw] = segment.trim().split('/');
    const start = Date.parse(startRaw ?? '');
    const end = Date.parse(endRaw ?? '');
    const period = parsePeriod(periodRaw ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(end) || !period) continue;
    for (let t = start; t <= end && times.size < 6000; t += period) times.add(t);
  }
  return [...times].sort((a, b) => a - b);
}

async function describeDay(day: string, signal?: AbortSignal): Promise<number[]> {
  const params = new URLSearchParams({
    SERVICE: 'WMTS',
    REQUEST: 'DescribeDomains',
    VERSION: '1.0.0',
    LAYER,
    TILEMATRIXSET: TILE_MATRIX,
    // GIBS only accepts a single YYYY-MM-DD for this layer (ranges return
    // "Invalid periods start date"), so each day is requested separately.
    TIME: day,
  });
  const response = await fetch(`${GIBS_WMTS}?${params.toString()}`, { signal });
  if (!response.ok) return [];
  return parseTimeDomain(await response.text());
}

async function availableFrames(hours: number, signal?: AbortSignal): Promise<number[]> {
  const end = Date.now();
  const start = end - Math.max(2, hours + 2) * 60 * 60 * 1000;
  const days = new Set<string>();
  for (let t = start; t <= end; t += 24 * 60 * 60 * 1000) {
    days.add(new Date(t).toISOString().slice(0, 10));
  }
  days.add(new Date(end).toISOString().slice(0, 10));

  const times = new Set<number>();
  for (const day of days) {
    try {
      for (const time of await describeDay(day, signal)) times.add(time);
    } catch (error) {
      if (isAbort(error)) throw error;
      // A missing day is fine; other days can still supply frames.
    }
  }
  return [...times].sort((a, b) => a - b).filter((t) => t <= end + 5 * 60 * 1000);
}

/**
 * Pick frame times spread over the requested window. The API has occasional
 * gaps, so each slot takes the nearest available frame.
 */
function pickFrameTimes(available: number[], hours: number, stepMinutes: number): number[] {
  if (!available.length) return [];
  const latest = available[available.length - 1];
  // Try the newest few frames: GIBS lists a timestamp before its pixels are
  // ready, and the blank ones are dropped during processing.
  if (hours <= 0) return available.slice(-5);

  const range = hours * 60 * 60 * 1000;
  const wanted = Math.min(
    MAX_FRAMES,
    Math.max(2, Math.floor(range / (stepMinutes * 60 * 1000)) + 1),
  );
  const chosen: number[] = [];
  for (let i = 0; i < wanted; i += 1) {
    const target = latest - (range / (wanted - 1)) * i;
    let best = available[0];
    for (const time of available) {
      if (Math.abs(time - target) < Math.abs(best - target)) best = time;
    }
    if (Math.abs(best - target) <= 20 * 60 * 1000 && !chosen.includes(best)) {
      chosen.push(best);
    }
  }
  return chosen.sort((a, b) => a - b);
}

function blurAlpha(source: Uint8ClampedArray, width: number, height: number) {
  const horizontal = new Uint8ClampedArray(width * height);
  const output = new Uint8ClampedArray(width * height);

  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const left = source[row + Math.max(0, x - 1)];
      const middle = source[row + x];
      const right = source[row + Math.min(width - 1, x + 1)];
      horizontal[row + x] = (left + middle * 2 + right) / 4;
    }
  }

  for (let y = 0; y < height; y += 1) {
    const up = Math.max(0, y - 1) * width;
    const row = y * width;
    const down = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x += 1) {
      output[row + x] = (horizontal[up + x] + horizontal[row + x] * 2 + horizontal[down + x]) / 4;
    }
  }
  return output;
}

/** Map IR intensity (0..1) to an RGB colour for the chosen satellite style. */
export function colorizeCloudPixel(
  intensity: number,
  style: SatelliteStyle,
): [number, number, number] {
  const t = clamp(intensity, 0, 1);
  if (style === 'cloud') {
    return [236, 243, 255];
  }
  if (style === 'ir') {
    // High-contrast thermal ramp: slate blue -> ice white -> violet/magenta peak.
    if (t < 0.55) {
      const k = t / 0.55;
      return [
        Math.round(148 + k * (248 - 148)),
        Math.round(163 + k * (250 - 163)),
        Math.round(184 + k * (252 - 184)),
      ];
    }
    if (t < 0.8) {
      const k = (t - 0.55) / 0.25;
      return [
        Math.round(248 - k * (248 - 192)),
        Math.round(250 - k * (250 - 132)),
        Math.round(252 - k * (252 - 252)),
      ];
    }
    const k = (t - 0.8) / 0.2;
    return [
      Math.round(192 + k * (225 - 192)),
      Math.round(132 - k * (132 - 29)),
      Math.round(252 - k * (252 - 72)),
    ];
  }
  // 'storm': IMD-style convective cold-top enhancement.
  if (t < 0.35) {
    const k = t / 0.35;
    return [
      Math.round(219 - k * (219 - 56)),
      Math.round(234 - k * (234 - 189)),
      Math.round(254 - k * (254 - 248)),
    ];
  }
  if (t < 0.55) {
    const k = (t - 0.35) / 0.2;
    return [
      Math.round(56 + k * (34 - 56)),
      Math.round(189 + k * (197 - 189)),
      Math.round(248 - k * (248 - 94)),
    ];
  }
  if (t < 0.72) {
    const k = (t - 0.55) / 0.17;
    return [
      Math.round(34 + k * (250 - 34)),
      Math.round(197 + k * (204 - 197)),
      Math.round(94 - k * (94 - 21)),
    ];
  }
  if (t < 0.86) {
    const k = (t - 0.72) / 0.14;
    return [
      Math.round(250 - k * (250 - 249)),
      Math.round(204 - k * (204 - 115)),
      Math.round(21 - k * (21 - 22)),
    ];
  }
  const k = (t - 0.86) / 0.14;
  return [
    Math.round(249 - k * (249 - 217)),
    Math.round(115 - k * (115 - 38)),
    Math.round(22 + k * (166 - 22)),
  ];
}

/** Turn the colourised IR image into a transparent, real cloud mask. */
function cloudMask(
  bitmap: ImageBitmap,
  bounds: GeoBounds,
  style: SatelliteStyle = 'cloud',
): { dataUrl: string; metrics: CloudFrameMetrics } | null {
  const width = bitmap.width;
  const height = bitmap.height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');

  context.drawImage(bitmap, 0, 0);
  const image = context.getImageData(0, 0, width, height);
  const pixels = image.data;
  const alpha = new Uint8ClampedArray(width * height);
  const intensityArr = new Float32Array(width * height);
  let opaque = 0;
  let maxScore = 0;
  let stormPixels = 0;

  // The clean-IR product is a colour enhancement: grey is the warm surface,
  // white/coloured pixels are cold clouds. `max(r,g,b)` catches both the white
  // cloud sheets and the red/yellow/green cold tops.
  for (let i = 0; i < width * height; i += 1) {
    const offset = i * 4;
    if (pixels[offset + 3] > 10) opaque += 1;
    const score = Math.max(pixels[offset], pixels[offset + 1], pixels[offset + 2]);
    const t = clamp((score - CLOUD_LOW) / (255 - CLOUD_LOW), 0, 1);
    intensityArr[i] = t;
    if (score > maxScore) maxScore = score;
    if (score >= 218) stormPixels += 1;
    const alphaT = clamp((score - CLOUD_LOW) / (CLOUD_HIGH - CLOUD_LOW), 0, 1);
    alpha[i] = Math.pow(alphaT, 0.75) * 250;
  }

  // GIBS publishes a frame time a few minutes before the pixels exist; those
  // responses are fully transparent. Treat them as "not yet available".
  if (opaque < width * height * 0.005) return null;

  const softened = blurAlpha(blurAlpha(alpha, width, height), width, height);

  // Cloud metrics in map coordinates (EPSG:3857 meters).
  const sw = project(bounds[0][0], bounds[0][1]);
  const ne = project(bounds[1][0], bounds[1][1]);
  const spanX = Math.max(1, ne[0] - sw[0]);
  const spanY = Math.max(1, ne[1] - sw[1]);
  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  let cloudPixels = 0;

  for (let i = 0; i < width * height; i += 1) {
    const a = softened[i];
    const offset = i * 4;
    const [r, g, b] = colorizeCloudPixel(intensityArr[i], style);
    pixels[offset] = r;
    pixels[offset + 1] = g;
    pixels[offset + 2] = b;
    pixels[offset + 3] = a;
    if (a > 30) {
      const x = i % width;
      const y = Math.floor(i / width);
      const w = a / 255;
      sumW += w;
      sumX += x * w;
      sumY += y * w;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      cloudPixels += 1;
    }
  }

  let centroid: [number, number] | null = null;
  let widthKm = 0;
  let heightKm = 0;
  if (sumW > 0 && cloudPixels > 20) {
    const cx = sumX / sumW;
    const cy = sumY / sumW;
    const mx = sw[0] + (cx / width) * spanX;
    // image row 0 is north/top
    const my = ne[1] - (cy / height) * spanY;
    centroid = unproject(mx, my);
    widthKm = (((maxX - minX + 1) / width) * spanX) / 1000;
    heightKm = (((maxY - minY + 1) / height) * spanY) / 1000;
  }

  context.putImageData(image, 0, 0);
  const totalPixels = width * height;
  return {
    dataUrl: canvas.toDataURL('image/png'),
    metrics: {
      centroid,
      widthKm: Math.round(widthKm * 10) / 10,
      heightKm: Math.round(heightKm * 10) / 10,
      coverage: Math.round((cloudPixels / totalPixels) * 1000) / 10,
      stormCorePct: Math.round((stormPixels / totalPixels) * 1000) / 10,
      maxIntensity: Math.round(clamp((maxScore - CLOUD_LOW) / (255 - CLOUD_LOW), 0, 1) * 100),
    },
  };
}

async function fetchFrame(
  bounds: GeoBounds,
  time: number | null,
  style: SatelliteStyle,
  signal?: AbortSignal,
): Promise<SatelliteFrame | null> {
  const stamp = time === null ? null : new Date(time).toISOString();
  const key = `${style}|${bounds[0][0].toFixed(4)},${bounds[0][1].toFixed(4)},${bounds[1][0].toFixed(4)},${bounds[1][1].toFixed(4)}|${stamp ?? 'latest'}`;
  const cached = frameCache.get(key);
  if (cached) return cached;

  const { bbox, width, height } = frameSize(bounds);
  const params = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.1.1',
    REQUEST: 'GetMap',
    LAYERS: LAYER,
    STYLES: '',
    SRS: 'EPSG:3857',
    BBOX: bbox,
    WIDTH: String(width),
    HEIGHT: String(height),
    FORMAT: 'image/png',
    TRANSPARENT: 'true',
    TIME: stamp ? isoStamp(Date.parse(stamp)) : 'default',
  });

  try {
    const response = await fetch(`${GIBS_WMS}?${params.toString()}`, { signal });
    const type = response.headers.get('content-type') ?? '';
    if (!response.ok || !type.startsWith('image/')) return null;

    const bitmap = await createImageBitmap(await response.blob());
    const masked = cloudMask(bitmap, bounds, style);
    bitmap.close();
    if (!masked) return null;

    const frame: SatelliteFrame = {
      time: stamp ?? 'latest',
      dataUrl: masked.dataUrl,
      metrics: masked.metrics,
    };
    frameCache.set(key, frame);
    if (frameCache.size > CACHE_LIMIT) {
      const oldest = frameCache.keys().next().value;
      if (oldest) frameCache.delete(oldest);
    }
    return frame;
  } catch (error) {
    if (isAbort(error)) throw error;
    return null;
  }
}

/**
 * Fetch real Himawari-9 cloud frames for the given map bounds.
 * `hours = 0` returns the latest available frame only.
 */
export async function fetchSatelliteClouds(
  bounds: GeoBounds,
  options: { hours: number; stepMinutes: number; style?: SatelliteStyle },
  signal?: AbortSignal,
): Promise<SatelliteCloudSet> {
  const hours = clamp(Math.round(options.hours), 0, 24);
  const stepMinutes = clamp(Math.round(options.stepMinutes), 10, 120);
  const style: SatelliteStyle = options.style ?? 'cloud';
  const area = expandBounds(bounds);
  const available = await availableFrames(hours, signal);
  const times = pickFrameTimes(available, hours, stepMinutes);
  const wanted: Array<number | null> = times.length ? times : [null];

  const frames: SatelliteFrame[] = [];
  for (let i = 0; i < wanted.length; i += 4) {
    const batch = wanted.slice(i, i + 4);
    const results = await Promise.all(batch.map((time) => fetchFrame(area, time, style, signal)));
    for (const frame of results) if (frame) frames.push(frame);
  }

  if (!frames.length) {
    throw new Error('No satellite frames available. Check the connection and try again.');
  }

  frames.sort((a, b) => a.time.localeCompare(b.time));
  return {
    frames: hours <= 0 ? frames.slice(-1) : frames.slice(-MAX_FRAMES),
    bounds: area,
    attribution: SATELLITE_ATTRIBUTION,
  };
}

/** Short IST label for a satellite frame timestamp. */
export function formatSatelliteTime(time: string) {
  if (time === 'latest') return 'latest';
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return 'latest';
  return date.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function toRad(deg: number) {
  return (deg * Math.PI) / 180;
}
function toDeg(rad: number) {
  return (rad * 180) / Math.PI;
}

function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearingDeg(a: [number, number], b: [number, number]) {
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLon = toRad(b[1] - a[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

export function destinationPoint(
  start: [number, number],
  bearing: number,
  distanceKm: number,
): [number, number] {
  const R = 6371;
  const br = toRad(bearing);
  const lat1 = toRad(start[0]);
  const lon1 = toRad(start[1]);
  const d = distanceKm / R;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(br),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(br) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2),
    );
  return [toDeg(lat2), ((toDeg(lon2) + 540) % 360) - 180];
}

/** Measure observed cloud motion from recent satellite frames. */
export function measureCloudMotion(set: SatelliteCloudSet): CloudMotion | null {
  const frames = set.frames.filter(
    (f) => f.time !== 'latest' && f.metrics.centroid && f.metrics.coverage > 0.5,
  );
  if (frames.length < 2) return null;

  // Use the widest reliable gap (>=20 min) for stability.
  for (let i = frames.length - 1; i >= 1; i -= 1) {
    for (let j = i - 1; j >= 0; j -= 1) {
      const a = frames[j];
      const b = frames[i];
      const ta = Date.parse(a.time);
      const tb = Date.parse(b.time);
      const gapMinutes = (tb - ta) / 60000;
      if (gapMinutes < 20 || gapMinutes > 180) continue;
      const from = a.metrics.centroid!;
      const to = b.metrics.centroid!;
      const distKm = haversineKm(from, to);
      const speedKmh = (distKm / gapMinutes) * 60;
      // Ignore tiny jitter and implausible jumps.
      if (distKm < 2 || speedKmh > 180) continue;
      return {
        bearing: bearingDeg(from, to),
        speedKmh,
        from,
        to,
        gapMinutes: Math.round(gapMinutes),
      };
    }
  }
  return null;
}

export function bearingLabel(bearing: number) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(bearing / 45) % 8];
}
