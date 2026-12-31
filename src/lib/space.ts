/**
 * Space & Astronomy (SPC) module for TN SPARK CV Lab.
 *
 * Provides:
 * - Real NASA & ISRO image loading (APOD + NASA Image & Video Library, no key needed for search)
 * - Live space data (NASA Near-Earth Objects, ISS live position, ISRO spacecrafts)
 * - Offline astronomical image analysis (star/crater/bright-spot detection, SNR, color spectrum, enhancements)
 */

export type SpaceImageSource =
  | 'apod'
  | 'nasa_search'
  | 'isro_mission'
  | 'moon'
  | 'mars'
  | 'sun'
  | 'galaxy'
  | 'nebula'
  | 'iss'
  | 'demo_offline';

export type SpaceImageMeta = {
  title: string;
  date: string;
  source: string;
  description: string;
  imageUrl: string;
  width: number;
  height: number;
};

export type SpaceFeatureMode = 'stars' | 'craters' | 'bright';
export type SpaceSensitivity = 'low' | 'medium' | 'high';
export type SpaceEnhanceMode =
  | 'stretch'
  | 'nebula'
  | 'solar'
  | 'lunar'
  | 'infrared'
  | 'clear';

export type SpaceFeature = {
  x: number;
  y: number;
  radius: number;
  area: number;
  brightness: number;
};

export type SpaceAnalysisStats = {
  starCount: number;
  craterCount: number;
  brightCount: number;
  trailCount: number;
  smallCraters: number;
  mediumCraters: number;
  largeCraters: number;
  craterAreaPct: number;
  avgBrightness: number;
  maxBrightness: number;
  backgroundNoise: number;
  snr: number;
  redPct: number;
  greenPct: number;
  bluePct: number;
  starClass: string;
  estTempK: number;
  frameChangePct: number;
  apertureFlux: number;
  apertureMag: number;
  apertureSnr: number;
  colorIndexBv: number;
  measuredKm: number;
  kmPerPx: number;
  pinCount: number;
  stackedFrames: number;
  lightCurvePoints: number;
};

export type SpacePin = {
  x: number;
  y: number;
  label: string;
};

export type SpaceTrail = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  thickness: number;
  angleDeg: number;
};

export type LightCurvePoint = {
  index: number;
  label: string;
  flux: number;
  mag: number;
};

export type SpaceDataKind = 'neo' | 'iss' | 'isro';

export type SpaceLiveData = {
  asteroidCount: number;
  closestAsteroidKm: number;
  fastestAsteroidKms: number;
  largestAsteroidM: number;
  issLat: number;
  issLon: number;
  issAltitudeKm: number;
  issSpeedKmh: number;
  isroSpacecraftCount: number;
};

const EMPTY_STATS: SpaceAnalysisStats = {
  starCount: 0,
  craterCount: 0,
  brightCount: 0,
  trailCount: 0,
  smallCraters: 0,
  mediumCraters: 0,
  largeCraters: 0,
  craterAreaPct: 0,
  avgBrightness: 0,
  maxBrightness: 0,
  backgroundNoise: 0,
  snr: 0,
  redPct: 0,
  greenPct: 0,
  bluePct: 0,
  starClass: '',
  estTempK: 0,
  frameChangePct: 0,
  apertureFlux: 0,
  apertureMag: 0,
  apertureSnr: 0,
  colorIndexBv: 0,
  measuredKm: 0,
  kmPerPx: 0,
  pinCount: 0,
  stackedFrames: 0,
  lightCurvePoints: 0,
};

const EMPTY_LIVE_DATA: SpaceLiveData = {
  asteroidCount: 0,
  closestAsteroidKm: 0,
  fastestAsteroidKms: 0,
  largestAsteroidM: 0,
  issLat: 0,
  issLon: 0,
  issAltitudeKm: 0,
  issSpeedKmh: 0,
  isroSpacecraftCount: 0,
};

/** Fallback ISRO spacecraft list used if the community API is unreachable offline. */
export const ISRO_KNOWN_SPACECRAFTS = [
  'Aryabhata',
  'Bhaskara-I',
  'Rohini',
  'INSAT-1A',
  'IRS-1A',
  'Kalpana-1',
  'Cartosat-1',
  'Chandrayaan-1',
  'Mars Orbiter Mission (Mangalyaan)',
  'Astrosat',
  'Chandrayaan-2',
  'Chandrayaan-3',
  'Aditya-L1',
  'XPoSat',
  'INSAT-3DS',
];

class SpaceState {
  imageMeta: SpaceImageMeta | null = null;
  stats: SpaceAnalysisStats = { ...EMPTY_STATS };
  liveData: SpaceLiveData = { ...EMPTY_LIVE_DATA };
  lastFeatures: SpaceFeature[] = [];
  lastFeatureMode: SpaceFeatureMode = 'stars';
  lastTrails: SpaceTrail[] = [];
  referenceFrame: ImageData | null = null;
  stackFrames: ImageData[] = [];
  lightCurve: LightCurvePoint[] = [];
  pins: SpacePin[] = [];
  apiKey = loadStoredApiKey();

  setApiKey(key: string) {
    const clean = key.trim() || 'DEMO_KEY';
    this.apiKey = clean;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(API_KEY_STORAGE, clean);
      }
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  getApiKey(): string {
    return this.apiKey || 'DEMO_KEY';
  }

  setImageMeta(meta: SpaceImageMeta) {
    this.imageMeta = meta;
  }

  getImageInfo(field: string): string | number {
    const m = this.imageMeta;
    if (!m) return field === 'width' || field === 'height' ? 0 : '';
    switch (field) {
      case 'title':
        return m.title;
      case 'date':
        return m.date;
      case 'source':
        return m.source;
      case 'description':
        return m.description;
      case 'width':
        return m.width;
      case 'height':
        return m.height;
      default:
        return m.title;
    }
  }

  getAnalysisValue(metric: string): number {
    const s = this.stats;
    switch (metric) {
      case 'star_count':
        return s.starCount;
      case 'crater_count':
        return s.craterCount;
      case 'bright_count':
        return s.brightCount;
      case 'small_craters':
        return s.smallCraters;
      case 'medium_craters':
        return s.mediumCraters;
      case 'large_craters':
        return s.largeCraters;
      case 'crater_area_pct':
        return round2(s.craterAreaPct);
      case 'avg_brightness':
        return round2(s.avgBrightness);
      case 'max_brightness':
        return round2(s.maxBrightness);
      case 'background_noise':
        return round2(s.backgroundNoise);
      case 'snr':
        return round2(s.snr);
      case 'red_pct':
        return round2(s.redPct);
      case 'green_pct':
        return round2(s.greenPct);
      case 'blue_pct':
        return round2(s.bluePct);
      case 'est_temp_k':
        return Math.round(s.estTempK);
      case 'frame_change_pct':
        return round2(s.frameChangePct);
      case 'trail_count':
        return s.trailCount;
      case 'aperture_flux':
        return round2(s.apertureFlux);
      case 'aperture_mag':
        return round2(s.apertureMag);
      case 'aperture_snr':
        return round2(s.apertureSnr);
      case 'color_index_bv':
        return round2(s.colorIndexBv);
      case 'measured_km':
        return round2(s.measuredKm);
      case 'km_per_px':
        return Math.round(s.kmPerPx * 1000) / 1000;
      case 'pin_count':
        return this.pins.length;
      case 'stacked_frames':
        return this.stackFrames.length;
      case 'light_curve_points':
        return this.lightCurve.length;
      default:
        return 0;
    }
  }

  getDataValue(metric: string): number {
    const d = this.liveData;
    switch (metric) {
      case 'asteroid_count':
        return d.asteroidCount;
      case 'closest_asteroid_km':
        return Math.round(d.closestAsteroidKm);
      case 'fastest_asteroid_kms':
        return round2(d.fastestAsteroidKms);
      case 'largest_asteroid_m':
        return Math.round(d.largestAsteroidM);
      case 'iss_lat':
        return round2(d.issLat);
      case 'iss_lon':
        return round2(d.issLon);
      case 'iss_altitude_km':
        return round2(d.issAltitudeKm);
      case 'iss_speed_kmh':
        return round2(d.issSpeedKmh);
      case 'isro_spacecraft_count':
        return d.isroSpacecraftCount;
      default:
        return 0;
    }
  }

  reset() {
    this.imageMeta = null;
    this.stats = { ...EMPTY_STATS };
    this.liveData = { ...EMPTY_LIVE_DATA };
    this.lastFeatures = [];
    this.lastTrails = [];
    this.referenceFrame = null;
    this.stackFrames = [];
    this.lightCurve = [];
    this.pins = [];
  }
}

const API_KEY_STORAGE = 'cvlab_nasa_api_key';
const CACHE_PREFIX = 'cvlab_spc_cache_v1_';

function loadStoredApiKey(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(API_KEY_STORAGE)?.trim() || 'DEMO_KEY';
    }
  } catch {
    // Ignore storage errors
  }
  return 'DEMO_KEY';
}

function readCache<T>(key: string, ttlMs: number): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts: number; data: T };
    if (Date.now() - parsed.ts > ttlMs) {
      localStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore quota / privacy mode errors
  }
}

export const spaceState = new SpaceState();

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/* ------------------------------------------------------------------ */
/* Image Fetching (NASA APOD & NASA/ISRO Image Library)               */
/* ------------------------------------------------------------------ */

const PRESET_QUERIES: Record<Exclude<SpaceImageSource, 'apod' | 'demo_offline'>, string> = {
  nasa_search: 'James Webb nebula',
  isro_mission: 'Chandrayaan-3 ISRO',
  moon: 'lunar craters moon surface',
  mars: 'Mars rover surface',
  sun: 'solar flare SDO sun',
  galaxy: 'Andromeda galaxy Hubble',
  nebula: 'Carina Nebula Webb',
  iss: 'International Space Station Earth',
};

function resolveQuery(source: SpaceImageSource, customQuery: string): string {
  if (source === 'apod' || source === 'demo_offline') return '';
  const trimmed = customQuery.trim();
  // Only apply the free-text query box to NASA Search / ISRO Mission.
  // Preset choices (Moon, Mars, Sun, Galaxy, Nebula, ISS) always use their
  // dedicated astronomy query so the default "Chandrayaan-3" text never hijacks them.
  if (source === 'nasa_search') {
    return trimmed.length > 0 ? trimmed : PRESET_QUERIES.nasa_search;
  }
  if (source === 'isro_mission') {
    if (trimmed.length === 0) return PRESET_QUERIES.isro_mission;
    return trimmed.toLowerCase().includes('isro') ? trimmed : `${trimmed} ISRO`;
  }
  return PRESET_QUERIES[source];
}

function toHttpsUrl(rawUrl: string): string {
  if (rawUrl.startsWith('http://')) {
    return 'https://' + rawUrl.slice('http://'.length);
  }
  return rawUrl;
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function fetchSpaceImageMeta(
  source: SpaceImageSource,
  customQuery: string,
  signal?: AbortSignal,
): Promise<SpaceImageMeta> {
  const candidates = await fetchSpaceImageCandidates(source, customQuery, signal);
  if (candidates.length === 0) {
    throw new Error(`No real space images found for "${source}"`);
  }
  return candidates[0];
}

/**
 * Fetch multiple real candidate images from NASA & ISRO/Wikimedia Commons
 * archives so the executor can try the next real image if one URL fails CORS
 * or returns 404. Never returns fake/generated demo images.
 */
export async function fetchSpaceImageCandidates(
  source: SpaceImageSource,
  customQuery: string,
  signal?: AbortSignal,
): Promise<SpaceImageMeta[]> {
  if (source === 'demo_offline') return [];

  const candidates: SpaceImageMeta[] = [];
  const errors: string[] = [];

  if (source === 'apod') {
    const todayKey = `apod_${new Date().toISOString().slice(0, 10)}`;
    const cached = readCache<SpaceImageMeta>(todayKey, 12 * 60 * 60 * 1000);
    if (cached) {
      candidates.push(cached);
    } else {
      try {
        const apiKey = encodeURIComponent(spaceState.getApiKey());
        const res = await fetch(`https://api.nasa.gov/planetary/apod?api_key=${apiKey}`, { signal });
        if (!res.ok) {
          throw new Error(`NASA APOD HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          title?: string;
          date?: string;
          explanation?: string;
          url?: string;
          media_type?: string;
          copyright?: string;
        };
        if (json.media_type === 'image' && json.url) {
          const meta: SpaceImageMeta = {
            title: json.title ?? 'NASA APOD',
            date: json.date ?? '',
            source: json.copyright ? `NASA APOD · ${json.copyright}` : 'NASA APOD',
            description: (json.explanation ?? '').slice(0, 260),
            imageUrl: toHttpsUrl(json.url),
            width: 0,
            height: 0,
          };
          writeCache(todayKey, meta);
          candidates.push(meta);
        }
        // Also search NASA Image Library by APOD title so if apod.nasa.gov blocks
        // CORS we immediately load a real, CORS-enabled NASA archive photo.
        if (json.title) {
          try {
            const matches = await fetchCandidatesFromNasaLibrary(
              json.title,
              'NASA Image Library',
              signal,
            );
            candidates.push(...matches);
          } catch {
            // ignore secondary search failure
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }

    // Secondary CORS-enabled real NASA space archive candidates for APOD
    if (candidates.length < 2) {
      try {
        const extra = await fetchCandidatesFromNasaLibrary(
          'James Webb galaxy nebula',
          'NASA Image Library',
          signal,
        );
        candidates.push(...extra);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        errors.push(err instanceof Error ? err.message : String(err));
      }
    }
    if (candidates.length === 0) {
      throw new Error(errors.join('; ') || 'No real NASA APOD images available');
    }
    return candidates;
  }

  const query = resolveQuery(source, customQuery);

  // For ISRO missions, Wikimedia Commons has official real ISRO photographs
  // (Chandrayaan-3, Vikram, Pragyan, Aditya-L1, Mangalyaan, PSLV) with full CORS.
  if (source === 'isro_mission') {
    try {
      const wiki = await fetchCandidatesFromWikimedia(query, 'ISRO / Wikimedia Commons', signal);
      candidates.push(...wiki);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      errors.push(err instanceof Error ? err.message : String(err));
    }
    try {
      const nasa = await fetchCandidatesFromNasaLibrary(query, 'NASA / ISRO Archive', signal);
      candidates.push(...nasa);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      errors.push(err instanceof Error ? err.message : String(err));
    }
  } else {
    // NASA Image & Video Library first (CORS enabled via images-assets.nasa.gov)
    try {
      const nasa = await fetchCandidatesFromNasaLibrary(query, 'NASA Image Library', signal);
      candidates.push(...nasa);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      errors.push(err instanceof Error ? err.message : String(err));
    }
    // Wikimedia Commons as a second real, CORS-enabled astronomy image source
    try {
      const wiki = await fetchCandidatesFromWikimedia(query, 'Wikimedia Commons', signal);
      candidates.push(...wiki);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  if (candidates.length === 0) {
    throw new Error(errors.join('; ') || `No real space images found for "${query}"`);
  }
  return candidates;
}

type NasaSearchItem = {
  data?: Array<{
    title?: string;
    date_created?: string;
    center?: string;
    description?: string;
  }>;
  links?: Array<{
    href?: string;
    rel?: string;
    render?: string;
  }>;
};

async function fetchCandidatesFromNasaLibrary(
  query: string,
  sourceLabel: string,
  signal?: AbortSignal,
): Promise<SpaceImageMeta[]> {
  const url = `https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}&media_type=image&page_size=12`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`NASA Images API HTTP ${res.status}`);
  const json = (await res.json()) as {
    collection?: { items?: NasaSearchItem[] };
  };
  const items = json.collection?.items ?? [];
  const results: SpaceImageMeta[] = [];
  for (const item of items) {
    const link = item.links?.find((l) => l.render === 'image' && l.href);
    if (!link?.href) continue;
    const meta = item.data?.[0];
    results.push({
      title: meta?.title ?? query,
      date: (meta?.date_created ?? '').slice(0, 10),
      source: meta?.center ? `${sourceLabel} · ${meta.center}` : sourceLabel,
      description: (meta?.description ?? '').slice(0, 260),
      imageUrl: toHttpsUrl(link.href),
      width: 0,
      height: 0,
    });
  }
  return results;
}

type WikimediaPage = {
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    mime?: string;
    extmetadata?: {
      ImageDescription?: { value?: string };
      DateTimeOriginal?: { value?: string };
      Artist?: { value?: string };
    };
  }>;
};

async function fetchCandidatesFromWikimedia(
  query: string,
  sourceLabel: string,
  signal?: AbortSignal,
): Promise<SpaceImageMeta[]> {
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
    `&gsrnamespace=6&gsrlimit=12&gsrsearch=${encodeURIComponent(query)}` +
    `&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=900&format=json&origin=*`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Wikimedia API HTTP ${res.status}`);
  const json = (await res.json()) as {
    query?: { pages?: Record<string, WikimediaPage> };
  };
  const pages = Object.values(json.query?.pages ?? {});
  const results: SpaceImageMeta[] = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = info.mime ?? '';
    if (!mime.startsWith('image/jpeg') && !mime.startsWith('image/png') && !mime.startsWith('image/webp')) {
      continue;
    }
    const imgUrl = info.thumburl || info.url;
    if (!imgUrl) continue;
    const cleanTitle = (page.title ?? query).replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '');
    const rawDesc = info.extmetadata?.ImageDescription?.value ?? '';
    const rawDate = info.extmetadata?.DateTimeOriginal?.value ?? '';
    const artist = stripHtml(info.extmetadata?.Artist?.value ?? '');
    results.push({
      title: cleanTitle,
      date: stripHtml(rawDate).slice(0, 10),
      source: artist ? `${sourceLabel} · ${artist.slice(0, 40)}` : sourceLabel,
      description: stripHtml(rawDesc).slice(0, 260),
      imageUrl: toHttpsUrl(imgUrl),
      width: 0,
      height: 0,
    });
  }
  return results;
}

export async function loadSpaceImageElement(
  url: string,
  signal?: AbortSignal,
): Promise<HTMLImageElement> {
  const safeUrl = toHttpsUrl(url);
  // 1) Try standard CORS <img> load first
  try {
    return await loadImgViaTag(safeUrl, signal);
  } catch (tagErr) {
    if (tagErr instanceof Error && tagErr.name === 'AbortError') throw tagErr;
  }

  // 2) Fallback: fetch as CORS blob (bypasses poisoned non-CORS browser image cache)
  const res = await fetch(safeUrl, { mode: 'cors', signal });
  if (!res.ok) throw new Error(`Image HTTP ${res.status}`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await loadImgViaTag(objectUrl, signal);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadImgViaTag(url: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const onAbort = () => {
      img.src = '';
      reject(new DOMException('Aborted', 'AbortError'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    img.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      resolve(img);
    };
    img.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Could not load image (CORS or network error)'));
    };
    img.src = url;
  });
}

/**
 * Deterministic built-in space image generator used as a reliable fallback
 * when NASA/ISRO external APIs are offline, rate-limited, or blocked by CORS.
 * Ensures every SPC block produces clear, analyzable visual output immediately.
 */
export function generateFallbackSpaceCanvas(source: SpaceImageSource): {
  canvas: HTMLCanvasElement;
  meta: SpaceImageMeta;
} {
  const w = 640;
  const h = 420;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Simple seeded PRNG so each source looks consistent every run
  let seed = 42;
  for (const ch of source) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  if (source === 'moon' || source === 'isro_mission') {
    // Lunar cratered surface (Chandrayaan-3 style)
    const grad = ctx.createRadialGradient(w * 0.45, h * 0.4, 30, w * 0.5, h * 0.5, w * 0.7);
    grad.addColorStop(0, '#CBD5E1');
    grad.addColorStop(0.6, '#94A3B8');
    grad.addColorStop(1, '#334155');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Add realistic craters (dark interiors with bright sunlit rims)
    for (let i = 0; i < 24; i++) {
      const cx = 40 + rand() * (w - 80);
      const cy = 40 + rand() * (h - 80);
      const r = 8 + rand() * 34;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.beginPath();
      ctx.arc(cx + 2, cy + 2, r + 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(30, 41, 59, ${0.45 + rand() * 0.35})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return {
      canvas,
      meta: {
        title: source === 'isro_mission' ? 'Chandrayaan Lunar Surface (Demo)' : 'Lunar Craters (Demo)',
        date: new Date().toISOString().slice(0, 10),
        source: 'Offline Demo Pack',
        description: 'Built-in cratered lunar surface for offline SPC analysis.',
        imageUrl: '',
        width: w,
        height: h,
      },
    };
  }

  if (source === 'sun') {
    ctx.fillStyle = '#09060A';
    ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w / 2, h / 2, 60, w / 2, h / 2, 210);
    glow.addColorStop(0, '#FEF08A');
    glow.addColorStop(0.45, '#F97316');
    glow.addColorStop(0.68, '#9A3412');
    glow.addColorStop(1, 'rgba(9,6,10,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 210, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = rand() * Math.PI * 2;
      const dist = 20 + rand() * 80;
      ctx.fillStyle = 'rgba(124, 45, 18, 0.7)';
      ctx.beginPath();
      ctx.arc(w / 2 + Math.cos(a) * dist, h / 2 + Math.sin(a) * dist, 5 + rand() * 10, 0, Math.PI * 2);
      ctx.fill();
    }
    return {
      canvas,
      meta: {
        title: 'Solar Active Disk (Demo)',
        date: new Date().toISOString().slice(0, 10),
        source: 'Offline Demo Pack',
        description: 'Built-in solar disk image for offline SPC analysis.',
        imageUrl: '',
        width: w,
        height: h,
      },
    };
  }

  if (source === 'mars') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#9A3412');
    grad.addColorStop(0.55, '#C2410C');
    grad.addColorStop(1, '#431407');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) {
      const cx = 30 + rand() * (w - 60);
      const cy = 30 + rand() * (h - 60);
      const r = 8 + rand() * 28;
      ctx.fillStyle = 'rgba(67, 20, 7, 0.6)';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return {
      canvas,
      meta: {
        title: 'Mars Cratered Plains (Demo)',
        date: new Date().toISOString().slice(0, 10),
        source: 'Offline Demo Pack',
        description: 'Built-in Mars surface image for offline SPC analysis.',
        imageUrl: '',
        width: w,
        height: h,
      },
    };
  }

  // Deep sky starfield (with optional nebula/galaxy glow)
  ctx.fillStyle = '#050814';
  ctx.fillRect(0, 0, w, h);
  if (source === 'nebula' || source === 'galaxy' || source === 'apod') {
    const g1 = ctx.createRadialGradient(w * 0.45, h * 0.48, 12, w * 0.45, h * 0.48, 180);
    g1.addColorStop(0, source === 'galaxy' ? 'rgba(254, 249, 195, 0.85)' : 'rgba(56, 189, 248, 0.55)');
    g1.addColorStop(0.4, source === 'galaxy' ? 'rgba(129, 140, 248, 0.35)' : 'rgba(192, 132, 252, 0.35)');
    g1.addColorStop(1, 'rgba(5, 8, 20, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);
  }

  const starColors = ['#BFDBFE', '#FFFFFF', '#FEF08A', '#FDBA74'];
  for (let i = 0; i < 65; i++) {
    const sx = 12 + rand() * (w - 24);
    const sy = 12 + rand() * (h - 24);
    const sr = 1 + rand() * 3.2;
    ctx.fillStyle = starColors[i % starColors.length];
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    canvas,
    meta: {
      title: `Deep Space Field (${source.toUpperCase()} Demo)`,
      date: new Date().toISOString().slice(0, 10),
      source: 'Offline Demo Pack',
      description: 'Built-in deep-space starfield for offline SPC analysis.',
      imageUrl: '',
      width: w,
      height: h,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Live Space Data (NASA NEO, ISS, ISRO)                              */
/* ------------------------------------------------------------------ */

export async function fetchSpaceData(
  kind: SpaceDataKind,
  signal?: AbortSignal,
): Promise<{ summary: string; data: Partial<SpaceLiveData> }> {
  if (kind === 'neo') {
    const today = new Date().toISOString().slice(0, 10);
    const cacheKey = `neo_${today}`;
    const cached = readCache<{ summary: string; data: Partial<SpaceLiveData> }>(
      cacheKey,
      6 * 60 * 60 * 1000,
    );
    if (cached) {
      Object.assign(spaceState.liveData, cached.data);
      return { ...cached, summary: `${cached.summary} (cached)` };
    }
    const apiKey = encodeURIComponent(spaceState.getApiKey());
    const url = `https://api.nasa.gov/neo/rest/v1/feed?start_date=${today}&end_date=${today}&api_key=${apiKey}`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`NASA NEO error (${res.status}). Tip: set your own NASA API key if DEMO_KEY is rate-limited.`);
    const json = (await res.json()) as {
      element_count?: number;
      near_earth_objects?: Record<
        string,
        Array<{
          estimated_diameter?: { meters?: { estimated_diameter_max?: number } };
          close_approach_data?: Array<{
            miss_distance?: { kilometers?: string };
            relative_velocity?: { kilometers_per_second?: string };
          }>;
        }>
      >;
    };
    const all = Object.values(json.near_earth_objects ?? {}).flat();
    let closest = Infinity;
    let fastest = 0;
    let largest = 0;
    for (const neo of all) {
      const diam = neo.estimated_diameter?.meters?.estimated_diameter_max ?? 0;
      if (diam > largest) largest = diam;
      const app = neo.close_approach_data?.[0];
      const dist = Number(app?.miss_distance?.kilometers ?? Infinity);
      const vel = Number(app?.relative_velocity?.kilometers_per_second ?? 0);
      if (Number.isFinite(dist) && dist < closest) closest = dist;
      if (Number.isFinite(vel) && vel > fastest) fastest = vel;
    }
    const count = json.element_count ?? all.length;
    const closestKm = Number.isFinite(closest) ? closest : 0;
    const patch: Partial<SpaceLiveData> = {
      asteroidCount: count,
      closestAsteroidKm: closestKm,
      fastestAsteroidKms: fastest,
      largestAsteroidM: largest,
    };
    Object.assign(spaceState.liveData, patch);
    const result = {
      summary: `NASA NEO: ${count} asteroids today · closest ${Math.round(closestKm).toLocaleString()} km`,
      data: patch,
    };
    writeCache(cacheKey, result);
    return result;
  }

  if (kind === 'iss') {
    const cached = readCache<{ summary: string; data: Partial<SpaceLiveData> }>(
      'iss_live',
      15 * 1000,
    );
    if (cached) {
      Object.assign(spaceState.liveData, cached.data);
      return cached;
    }
    const res = await fetch('https://api.wheretheiss.at/v1/satellites/25544', { signal });
    if (!res.ok) throw new Error(`ISS API error (${res.status})`);
    const json = (await res.json()) as {
      latitude?: number;
      longitude?: number;
      altitude?: number;
      velocity?: number;
    };
    const patch: Partial<SpaceLiveData> = {
      issLat: Number(json.latitude ?? 0),
      issLon: Number(json.longitude ?? 0),
      issAltitudeKm: Number(json.altitude ?? 0),
      issSpeedKmh: Number(json.velocity ?? 0),
    };
    Object.assign(spaceState.liveData, patch);
    const result = {
      summary: `ISS: ${round2(patch.issLat ?? 0)}°, ${round2(patch.issLon ?? 0)}° · alt ${round2(patch.issAltitudeKm ?? 0)} km`,
      data: patch,
    };
    writeCache('iss_live', result);
    return result;
  }

  // ISRO spacecrafts
  const cachedIsro = readCache<{ summary: string; data: Partial<SpaceLiveData> }>(
    'isro_spacecrafts',
    24 * 60 * 60 * 1000,
  );
  if (cachedIsro) {
    Object.assign(spaceState.liveData, cachedIsro.data);
    return cachedIsro;
  }
  try {
    const res = await fetch('https://isro.vercel.app/api/spacecrafts', { signal });
    if (!res.ok) throw new Error(`ISRO API error (${res.status})`);
    const json = (await res.json()) as { spacecrafts?: Array<{ id?: number; name?: string }> };
    const count = json.spacecrafts?.length ?? ISRO_KNOWN_SPACECRAFTS.length;
    const patch: Partial<SpaceLiveData> = { isroSpacecraftCount: count };
    Object.assign(spaceState.liveData, patch);
    const result = {
      summary: `ISRO spacecrafts: ${count} missions recorded`,
      data: patch,
    };
    writeCache('isro_spacecrafts', result);
    return result;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    const count = ISRO_KNOWN_SPACECRAFTS.length;
    const patch: Partial<SpaceLiveData> = { isroSpacecraftCount: count };
    Object.assign(spaceState.liveData, patch);
    return {
      summary: `ISRO (offline catalog): ${count} notable missions`,
      data: patch,
    };
  }
}

/* ------------------------------------------------------------------ */
/* Offline Astronomy Image Analysis                                   */
/* ------------------------------------------------------------------ */

export function analyzeSpaceImage(data: ImageData): SpaceAnalysisStats {
  const { data: d, width, height } = data;
  const total = width * height;
  if (total === 0) return { ...EMPTY_STATS };

  const hist = new Uint32Array(256);
  let sum = 0;
  let max = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let brightCount = 0;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = luminance(r, g, b);
    const bin = Math.max(0, Math.min(255, Math.round(lum)));
    hist[bin] += 1;
    sum += lum;
    if (lum > max) max = lum;
    if (lum >= 120) {
      rSum += r;
      gSum += g;
      bSum += b;
      brightCount += 1;
    }
  }

  const avgBrightness = sum / total;

  // Median luminance serves as a robust background sky estimate
  let cumulative = 0;
  let backgroundNoise = 0;
  const half = total / 2;
  for (let i = 0; i < 256; i++) {
    cumulative += hist[i];
    if (cumulative >= half) {
      backgroundNoise = i;
      break;
    }
  }

  // Standard deviation around background
  let varSum = 0;
  for (let i = 0; i < 256; i++) {
    const diff = i - backgroundNoise;
    varSum += hist[i] * diff * diff;
  }
  const std = Math.sqrt(varSum / total);
  const snr = std > 0.001 ? (max - backgroundNoise) / std : 0;

  // Color distribution of bright pixels
  const rgbTotal = rSum + gSum + bSum;
  const redPct = rgbTotal > 0 ? (rSum / rgbTotal) * 100 : 33.33;
  const greenPct = rgbTotal > 0 ? (gSum / rgbTotal) * 100 : 33.33;
  const bluePct = rgbTotal > 0 ? (bSum / rgbTotal) * 100 : 33.33;

  let starClass = 'White (A/F)';
  let estTempK = 8000;
  if (brightCount === 0) {
    starClass = 'Dim field';
    estTempK = 0;
  } else if (bluePct - redPct > 8) {
    starClass = 'Blue-hot (O/B)';
    estTempK = 20000;
  } else if (redPct - bluePct > 12) {
    starClass = 'Orange/Red (K/M)';
    estTempK = 3800;
  } else if (redPct - bluePct > 4 && greenPct > bluePct) {
    starClass = 'Yellow (G)';
    estTempK = 5800;
  }

  return {
    starCount: spaceState.stats.starCount,
    craterCount: spaceState.stats.craterCount,
    brightCount: spaceState.stats.brightCount,
    smallCraters: spaceState.stats.smallCraters,
    mediumCraters: spaceState.stats.mediumCraters,
    largeCraters: spaceState.stats.largeCraters,
    craterAreaPct: spaceState.stats.craterAreaPct,
    avgBrightness,
    maxBrightness: max,
    backgroundNoise,
    snr,
    redPct,
    greenPct,
    bluePct,
    starClass,
    estTempK,
    trailCount: spaceState.stats.trailCount,
    frameChangePct: spaceState.stats.frameChangePct,
    apertureFlux: spaceState.stats.apertureFlux,
    apertureMag: spaceState.stats.apertureMag,
    apertureSnr: spaceState.stats.apertureSnr,
    colorIndexBv: spaceState.stats.colorIndexBv,
    measuredKm: spaceState.stats.measuredKm,
    kmPerPx: spaceState.stats.kmPerPx,
    pinCount: spaceState.pins.length,
    stackedFrames: spaceState.stackFrames.length,
    lightCurvePoints: spaceState.lightCurve.length,
  };
}

export function findSpaceFeatures(
  data: ImageData,
  mode: SpaceFeatureMode,
  sensitivity: SpaceSensitivity = 'medium',
): SpaceFeature[] {
  const { width: w, height: h, data: d } = data;
  if (w === 0 || h === 0) return [];

  // Downsample stride for large images to keep detection instant
  const maxDim = Math.max(w, h);
  const step = maxDim > 450 ? 2 : 1;
  const gw = Math.ceil(w / step);
  const gh = Math.ceil(h / step);
  const lum = new Float32Array(gw * gh);

  let sum = 0;
  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(h - 1, gy * step);
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(w - 1, gx * step);
      const idx = (sy * w + sx) * 4;
      const v = luminance(d[idx], d[idx + 1], d[idx + 2]);
      lum[gy * gw + gx] = v;
      sum += v;
    }
  }

  const mean = sum / lum.length;
  let varSum = 0;
  for (let i = 0; i < lum.length; i++) {
    const diff = lum[i] - mean;
    varSum += diff * diff;
  }
  const std = Math.sqrt(varSum / lum.length);

  // Tile-based local background estimation (4x4 grid) so stars inside bright
  // nebulae or uneven lunar lighting are detected more accurately.
  const tileCols = 4;
  const tileRows = 4;
  const tileMean = new Float32Array(tileCols * tileRows);
  const tileStd = new Float32Array(tileCols * tileRows);
  const tileW = Math.max(1, Math.ceil(gw / tileCols));
  const tileH = Math.max(1, Math.ceil(gh / tileRows));

  for (let tr = 0; tr < tileRows; tr++) {
    for (let tc = 0; tc < tileCols; tc++) {
      let tSum = 0;
      let tCount = 0;
      const y0 = tr * tileH;
      const y1 = Math.min(gh, y0 + tileH);
      const x0 = tc * tileW;
      const x1 = Math.min(gw, x0 + tileW);
      for (let gy = y0; gy < y1; gy++) {
        for (let gx = x0; gx < x1; gx++) {
          tSum += lum[gy * gw + gx];
          tCount += 1;
        }
      }
      const tm = tCount > 0 ? tSum / tCount : mean;
      let tVar = 0;
      for (let gy = y0; gy < y1; gy++) {
        for (let gx = x0; gx < x1; gx++) {
          const df = lum[gy * gw + gx] - tm;
          tVar += df * df;
        }
      }
      tileMean[tr * tileCols + tc] = tm;
      tileStd[tr * tileCols + tc] = tCount > 0 ? Math.sqrt(tVar / tCount) : std;
    }
  }

  const kMap: Record<SpaceSensitivity, number> = {
    low: 2.2,
    medium: 1.5,
    high: 1.0,
  };
  const k = kMap[sensitivity];

  const isDark = mode === 'craters';
  const localThreshold = (gx: number, gy: number): number => {
    const tc = Math.min(tileCols - 1, Math.floor(gx / tileW));
    const tr = Math.min(tileRows - 1, Math.floor(gy / tileH));
    const tIdx = tr * tileCols + tc;
    const lm = tileMean[tIdx] * 0.65 + mean * 0.35;
    const ls = Math.max(tileStd[tIdx], std * 0.6);
    return isDark ? Math.max(12, lm - ls * (k * 0.85)) : Math.min(245, lm + ls * k);
  };

  const minArea = mode === 'stars' ? 1 : mode === 'bright' ? 12 : 8;
  const maxArea = mode === 'stars' ? Math.max(80, Math.round((gw * gh) * 0.008)) : Math.round((gw * gh) * 0.15);

  const visited = new Uint8Array(gw * gh);
  const features: SpaceFeature[] = [];
  const queueX = new Int32Array(gw * gh);
  const queueY = new Int32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const startIdx = gy * gw + gx;
      if (visited[startIdx]) continue;
      const val = lum[startIdx];
      const th = localThreshold(gx, gy);
      const match = isDark ? val <= th : val >= th;
      if (!match) continue;

      let head = 0;
      let tail = 0;
      queueX[tail] = gx;
      queueY[tail] = gy;
      tail += 1;
      visited[startIdx] = 1;

      let area = 0;
      let sumX = 0;
      let sumY = 0;
      let sumB = 0;

      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head += 1;
        const cIdx = cy * gw + cx;
        area += 1;
        sumX += cx;
        sumY += cy;
        sumB += lum[cIdx];

        const neighbors = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const nIdx = ny * gw + nx;
          if (visited[nIdx]) continue;
          const nVal = lum[nIdx];
          const nTh = localThreshold(nx, ny);
          if (isDark ? nVal <= nTh : nVal >= nTh) {
            visited[nIdx] = 1;
            queueX[tail] = nx;
            queueY[tail] = ny;
            tail += 1;
          }
        }
      }

      if (area >= minArea && area <= maxArea) {
        const cx = (sumX / area) * step;
        const cy = (sumY / area) * step;
        const radius = Math.max(4, Math.sqrt(area / Math.PI) * step);
        features.push({
          x: cx,
          y: cy,
          radius,
          area: area * step * step,
          brightness: sumB / area,
        });
      }
    }
  }

  // Sort strongest first and keep up to 150 markers so the preview stays clean
  features.sort((a, b) => (isDark ? a.brightness - b.brightness : b.brightness - a.brightness));
  return features.slice(0, 150);
}

export function drawSpaceFeatures(
  ctx: CanvasRenderingContext2D,
  features: SpaceFeature[],
  mode: SpaceFeatureMode,
) {
  const color =
    mode === 'stars' ? '#38BDF8' : mode === 'craters' ? '#FBBF24' : '#C084FC';
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.font = '600 10px system-ui, sans-serif';

  features.forEach((f, idx) => {
    const r = Math.max(5, Math.min(48, f.radius + 3));
    ctx.beginPath();
    ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
    ctx.stroke();

    if (idx < 20) {
      ctx.fillText(String(idx + 1), f.x + r + 2, f.y - r + 4);
    }
  });
  ctx.restore();
}

export function enhanceSpaceImage(src: ImageData, mode: SpaceEnhanceMode): ImageData {
  const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
  if (mode === 'clear') return out;
  const d = out.data;

  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const lum = luminance(r, g, b) / 255;

    if (mode === 'stretch') {
      // Gentle arcsinh stretch brings out faint galaxies & stars without blowing out cores
      const k = 8;
      const gain = lum > 0.0001 ? Math.asinh(lum * k) / (Math.asinh(k) * lum) : 1;
      d[i] = clamp255(r * gain);
      d[i + 1] = clamp255(g * gain);
      d[i + 2] = clamp255(b * gain);
    } else if (mode === 'nebula') {
      // Deep-space false color: indigo -> magenta -> cyan -> white
      const t = Math.pow(lum, 0.72);
      d[i] = clamp255(t < 0.5 ? t * 2 * 180 : 180 + (t - 0.5) * 2 * 75);
      d[i + 1] = clamp255(t < 0.4 ? t * 40 : (t - 0.4) * 1.66 * 255);
      d[i + 2] = clamp255(40 + Math.sin(t * Math.PI) * 215);
    } else if (mode === 'solar') {
      // Solar amber palette (like NASA SDO / Aditya-L1 EUV)
      const t = Math.pow(lum, 0.8);
      d[i] = clamp255(t * 255 * 1.35);
      d[i + 1] = clamp255(Math.pow(t, 1.5) * 255);
      d[i + 2] = clamp255(Math.pow(t, 3.0) * 180);
    } else if (mode === 'lunar') {
      // High-contrast lunar crater emphasis
      const c = (lum - 0.5) * 1.9 + 0.5;
      const v = clamp255(c * 255);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = clamp255(v * 1.04);
    } else if (mode === 'infrared') {
      // Thermal-style IR palette
      const t = lum;
      d[i] = clamp255(t < 0.5 ? t * 2 * 255 : 255);
      d[i + 1] = clamp255(t < 0.25 ? 0 : t < 0.75 ? (t - 0.25) * 2 * 255 : 255);
      d[i + 2] = clamp255(t < 0.3 ? (0.3 - t) * 3.3 * 180 : t > 0.75 ? (t - 0.75) * 4 * 255 : 0);
    }
  }
  return out;
}

function clamp255(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/* ------------------------------------------------------------------ */
/* Crater Size Distribution                                           */
/* ------------------------------------------------------------------ */

export type CraterDistribution = {
  small: number;
  medium: number;
  large: number;
  areaPct: number;
};

export function computeCraterDistribution(
  features: SpaceFeature[],
  imageWidth: number,
  imageHeight: number,
): CraterDistribution {
  const totalPixels = Math.max(1, imageWidth * imageHeight);
  let small = 0;
  let medium = 0;
  let large = 0;
  let totalArea = 0;
  for (const f of features) {
    totalArea += f.area;
    if (f.radius < 10) small += 1;
    else if (f.radius < 22) medium += 1;
    else large += 1;
  }
  return {
    small,
    medium,
    large,
    areaPct: (totalArea / totalPixels) * 100,
  };
}

/* ------------------------------------------------------------------ */
/* Radial Brightness Profile (Center -> Edge)                         */
/* ------------------------------------------------------------------ */

export function computeRadialProfile(data: ImageData, bins = 24): number[] {
  const { width: w, height: h, data: d } = data;
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.max(1, Math.hypot(cx, cy));
  const sums = new Float64Array(bins);
  const counts = new Uint32Array(bins);

  const step = Math.max(1, Math.floor(Math.max(w, h) / 180));
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const r = Math.hypot(x - cx, y - cy);
      const b = Math.min(bins - 1, Math.floor((r / maxR) * bins));
      const idx = (y * w + x) * 4;
      sums[b] += luminance(d[idx], d[idx + 1], d[idx + 2]);
      counts[b] += 1;
    }
  }
  return Array.from({ length: bins }, (_, i) => (counts[i] > 0 ? sums[i] / counts[i] : 0));
}

export function drawRadialProfileOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  profile: number[],
) {
  const pw = Math.min(220, Math.round(width * 0.44));
  const ph = 86;
  const x0 = 12;
  const y0 = height - ph - 12;
  const maxV = Math.max(1, ...profile);

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x0, y0, pw, ph, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText('Radial Brightness (center → edge)', x0 + 8, y0 + 15);

  const gx = x0 + 10;
  const gy = y0 + 24;
  const gw = pw - 20;
  const gh = ph - 36;

  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  profile.forEach((v, i) => {
    const px = gx + (i / Math.max(1, profile.length - 1)) * gw;
    const py = gy + gh - (v / maxV) * gh;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 9px system-ui, sans-serif';
  ctx.fillText('0%', gx, y0 + ph - 4);
  ctx.fillText('100%', gx + gw - 24, y0 + ph - 4);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Star Color / Temperature Guide Card Overlay (H-R Mini Card)        */
/* ------------------------------------------------------------------ */

export function drawStarTempCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  stats: SpaceAnalysisStats,
) {
  const cw = Math.min(220, Math.round(width * 0.44));
  const ch = 104;
  const x0 = Math.max(8, width - cw - 12);
  const y0 = 12;

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x0, y0, cw, ch, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillText('Star Temperature Guide', x0 + 10, y0 + 16);

  const rows = [
    { color: '#60A5FA', label: 'O/B Blue-hot  ~20,000 K' },
    { color: '#F1F5F9', label: 'A/F White     ~8,000 K' },
    { color: '#FDE047', label: 'G   Yellow    ~5,800 K' },
    { color: '#FB923C', label: 'K/M Red/Cool  ~3,800 K' },
  ];
  ctx.font = '500 9.5px system-ui, sans-serif';
  rows.forEach((row, i) => {
    const ry = y0 + 32 + i * 14;
    ctx.fillStyle = row.color;
    ctx.beginPath();
    ctx.arc(x0 + 15, ry - 3, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#CBD5E1';
    ctx.fillText(row.label, x0 + 24, ry);
  });

  const activeText = stats.estTempK
    ? `Now: ${stats.starClass} (~${stats.estTempK.toLocaleString()} K)`
    : 'Now: Dim / no bright stars';
  ctx.fillStyle = '#A5B4FC';
  ctx.font = '600 9.5px system-ui, sans-serif';
  ctx.fillText(activeText, x0 + 10, y0 + ch - 10);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Time-Series Frame Compare (Blink / Asteroid Diff)                  */
/* ------------------------------------------------------------------ */

export function compareSpaceFrames(
  ref: ImageData,
  cur: ImageData,
): { diffImage: ImageData; changePct: number } {
  const w = Math.min(ref.width, cur.width);
  const h = Math.min(ref.height, cur.height);
  const out = new ImageData(w, h);
  let changed = 0;
  const total = Math.max(1, w * h);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const iRef = (y * ref.width + x) * 4;
      const iCur = (y * cur.width + x) * 4;
      const iOut = (y * w + x) * 4;
      const dr = Math.abs(cur.data[iCur] - ref.data[iRef]);
      const dg = Math.abs(cur.data[iCur + 1] - ref.data[iRef + 1]);
      const db = Math.abs(cur.data[iCur + 2] - ref.data[iRef + 2]);
      const diff = (dr + dg + db) / 3;
      if (diff >= 18) {
        changed += 1;
        out.data[iOut] = 255;
        out.data[iOut + 1] = clamp255(80 + diff * 0.6);
        out.data[iOut + 2] = 60;
      } else {
        const g = luminance(cur.data[iCur], cur.data[iCur + 1], cur.data[iCur + 2]) * 0.4;
        out.data[iOut] = clamp255(g);
        out.data[iOut + 1] = clamp255(g);
        out.data[iOut + 2] = clamp255(g * 1.1);
      }
      out.data[iOut + 3] = 255;
    }
  }
  return {
    diffImage: out,
    changePct: (changed / total) * 100,
  };
}

/* ------------------------------------------------------------------ */
/* Lightweight 2D FITS Parser (.fits)                                 */
/* ------------------------------------------------------------------ */

export function parseSimpleFits(buffer: ArrayBuffer): ImageData {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('ascii');
  let offset = 0;
  let bitpix = 8;
  let naxis1 = 0;
  let naxis2 = 0;
  let foundEnd = false;

  while (offset + 2880 <= bytes.length && !foundEnd) {
    const block = decoder.decode(bytes.subarray(offset, offset + 2880));
    offset += 2880;
    for (let i = 0; i < 2880; i += 80) {
      const card = block.slice(i, i + 80);
      if (card.startsWith('END')) {
        foundEnd = true;
        break;
      }
      if (card.startsWith('BITPIX')) {
        bitpix = parseInt(card.split('=')[1]?.split('/')[0]?.trim() ?? '8', 10);
      } else if (card.startsWith('NAXIS1')) {
        naxis1 = parseInt(card.split('=')[1]?.split('/')[0]?.trim() ?? '0', 10);
      } else if (card.startsWith('NAXIS2')) {
        naxis2 = parseInt(card.split('=')[1]?.split('/')[0]?.trim() ?? '0', 10);
      }
    }
  }

  if (naxis1 <= 0 || naxis2 <= 0) {
    throw new Error('Invalid FITS header: missing NAXIS1 / NAXIS2');
  }

  const count = naxis1 * naxis2;
  const view = new DataView(buffer, offset);
  const values = new Float32Array(count);
  let min = Infinity;
  let max = -Infinity;

  for (let i = 0; i < count; i++) {
    let v = 0;
    if (bitpix === 8) v = view.getUint8(i);
    else if (bitpix === 16) v = view.getInt16(i * 2, false);
    else if (bitpix === 32) v = view.getInt32(i * 4, false);
    else if (bitpix === -32) v = view.getFloat32(i * 4, false);
    else if (bitpix === -64) v = view.getFloat64(i * 8, false);
    values[i] = Number.isFinite(v) ? v : 0;
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }

  const span = max - min || 1;
  const data = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const norm = Math.max(0, Math.min(1, (values[i] - min) / span));
    const gray = clamp255(Math.pow(norm, 0.7) * 255);
    const p = i * 4;
    data[p] = gray;
    data[p + 1] = gray;
    data[p + 2] = gray;
    data[p + 3] = 255;
  }
  return new ImageData(data, naxis1, naxis2);
}

/* ------------------------------------------------------------------ */
/* Research Report Export (PNG & CSV)                                 */
/* ------------------------------------------------------------------ */

export function buildSpaceReportCsv(): string {
  const m = spaceState.imageMeta;
  const s = spaceState.stats;
  const d = spaceState.liveData;
  const rows: Array<[string, string | number]> = [
    ['Title', m?.title ?? 'Untitled space image'],
    ['Source', m?.source ?? 'Uploaded / Stage'],
    ['Date', m?.date ?? new Date().toISOString().slice(0, 10)],
    ['Stars detected', s.starCount],
    ['Craters detected', s.craterCount],
    ['Small craters', s.smallCraters],
    ['Medium craters', s.mediumCraters],
    ['Large craters', s.largeCraters],
    ['Crater area %', round2(s.craterAreaPct)],
    ['Bright spots', s.brightCount],
    ['Avg brightness', round2(s.avgBrightness)],
    ['Max brightness', round2(s.maxBrightness)],
    ['Background noise', round2(s.backgroundNoise)],
    ['SNR', round2(s.snr)],
    ['Star class', s.starClass || 'N/A'],
    ['Est. temp (K)', s.estTempK],
    ['Frame change %', round2(s.frameChangePct)],
    ['Red %', round2(s.redPct)],
    ['Green %', round2(s.greenPct)],
    ['Blue %', round2(s.bluePct)],
    ['NASA asteroids today', d.asteroidCount],
    ['Closest asteroid (km)', Math.round(d.closestAsteroidKm)],
    ['ISS lat', round2(d.issLat)],
    ['ISS lon', round2(d.issLon)],
    ['ISRO spacecraft count', d.isroSpacecraftCount],
  ];
  return [
    'Metric,Value',
    ...rows.map(([k, v]) => `"${String(k).replace(/"/g, '""')}","${String(v).replace(/"/g, '""')}"`),
  ].join('\n');
}

export type SpaceReportFormat = 'png' | 'csv' | 'json' | 'catalog';

export function buildStarCatalogCsv(): string {
  const header = 'ID,X_px,Y_px,Radius_px,Area_px2,MeanBrightness';
  const rows = spaceState.lastFeatures.map(
    (f, i) =>
      `${i + 1},${round2(f.x)},${round2(f.y)},${round2(f.radius)},${Math.round(f.area)},${round2(f.brightness)}`,
  );
  return [header, ...rows].join('\n');
}

export function buildDiscoveryJson(): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      image: spaceState.imageMeta,
      stats: spaceState.stats,
      liveData: spaceState.liveData,
      pins: spaceState.pins,
      trails: spaceState.lastTrails,
      lightCurve: spaceState.lightCurve,
      featuresCount: spaceState.lastFeatures.length,
      featuresSample: spaceState.lastFeatures.slice(0, 50),
    },
    null,
    2,
  );
}

export function exportSpaceReport(
  format: SpaceReportFormat,
  sourceCanvas?: HTMLCanvasElement,
): string {
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'csv' || format === 'catalog' || format === 'json') {
    const content =
      format === 'csv'
        ? buildSpaceReportCsv()
        : format === 'catalog'
          ? buildStarCatalogCsv()
          : buildDiscoveryJson();
    const mime = format === 'json' ? 'application/json' : 'text/csv;charset=utf-8;';
    const ext = format === 'json' ? 'json' : 'csv';
    const filename =
      format === 'catalog'
        ? `tnspark-star-catalog-${stamp}.csv`
        : `tnspark-spc-report-${stamp}.${ext}`;
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `Exported ${filename}`;
  }

  const w = sourceCanvas?.width || 640;
  const h = sourceCanvas?.height || 400;
  const footerH = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h + footerH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (sourceCanvas) {
    ctx.drawImage(sourceCanvas, 0, 0, w, h);
  }
  const m = spaceState.imageMeta;
  const s = spaceState.stats;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(`TN SPARK CV Lab · Space Report: ${m?.title ?? 'Stage Image'}`, 14, h + 26);
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 12px system-ui, sans-serif';
  ctx.fillText(
    `Source: ${m?.source ?? 'Local'} · Date: ${m?.date || stamp}`,
    14,
    h + 48,
  );
  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.fillText(
    `Stars: ${s.starCount} · Craters: ${s.craterCount} (S:${s.smallCraters} M:${s.mediumCraters} L:${s.largeCraters}) · Trails: ${s.trailCount} · SNR: ${round2(s.snr)}`,
    14,
    h + 72,
  );
  ctx.fillStyle = '#A5B4FC';
  ctx.fillText(
    `Class: ${s.starClass || 'N/A'} (~${s.estTempK} K) · Change: ${round2(s.frameChangePct)}% · Pins: ${spaceState.pins.length}`,
    14,
    h + 94,
  );
  if (s.measuredKm > 0 || s.apertureMag !== 0) {
    ctx.fillStyle = '#38BDF8';
    ctx.fillText(
      `Distance: ${round2(s.measuredKm)} km · Mag: ${round2(s.apertureMag)} · B-V: ${round2(s.colorIndexBv)}`,
      14,
      h + 114,
    );
  }

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `tnspark-spc-report-${stamp}.png`;
  a.click();
  return `Exported PNG report (${a.download})`;
}

/* ------------------------------------------------------------------ */
/* Auto-Alignment for Blink Comparator                                */
/* ------------------------------------------------------------------ */

export function alignImageToReference(
  ref: ImageData,
  cur: ImageData,
): { aligned: ImageData; dx: number; dy: number } {
  const refStars = findSpaceFeatures(ref, 'stars', 'low').slice(0, 6);
  const curStars = findSpaceFeatures(cur, 'stars', 'low').slice(0, 6);

  let dx = 0;
  let dy = 0;
  if (refStars.length > 0 && curStars.length > 0) {
    const r0 = refStars[0];
    let bestDist = Infinity;
    let bestMatch = curStars[0];
    for (const c of curStars) {
      const dist = Math.hypot(c.x - r0.x, c.y - r0.y);
      if (dist < bestDist) {
        bestDist = dist;
        bestMatch = c;
      }
    }
    if (bestDist < Math.max(ref.width, ref.height) * 0.25) {
      dx = Math.round(r0.x - bestMatch.x);
      dy = Math.round(r0.y - bestMatch.y);
    }
  }

  if (dx === 0 && dy === 0) return { aligned: cur, dx: 0, dy: 0 };

  const w = cur.width;
  const h = cur.height;
  const out = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    const sy = y - dy;
    if (sy < 0 || sy >= h) continue;
    for (let x = 0; x < w; x++) {
      const sx = x - dx;
      if (sx < 0 || sx >= w) continue;
      const si = (sy * w + sx) * 4;
      const di = (y * w + x) * 4;
      out.data[di] = cur.data[si];
      out.data[di + 1] = cur.data[si + 1];
      out.data[di + 2] = cur.data[si + 2];
      out.data[di + 3] = cur.data[si + 3];
    }
  }
  return { aligned: out, dx, dy };
}

/* ------------------------------------------------------------------ */
/* Moving Object / Satellite Trail Detector                           */
/* ------------------------------------------------------------------ */

export function findSpaceTrails(data: ImageData): SpaceTrail[] {
  const { width: w, height: h, data: d } = data;
  if (w === 0 || h === 0) return [];
  const step = Math.max(w, h) > 450 ? 2 : 1;
  const gw = Math.ceil(w / step);
  const gh = Math.ceil(h / step);
  const lum = new Float32Array(gw * gh);
  let sum = 0;
  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(h - 1, gy * step);
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(w - 1, gx * step);
      const i = (sy * w + sx) * 4;
      const v = luminance(d[i], d[i + 1], d[i + 2]);
      lum[gy * gw + gx] = v;
      sum += v;
    }
  }
  const mean = sum / lum.length;
  let vSum = 0;
  for (let i = 0; i < lum.length; i++) vSum += (lum[i] - mean) ** 2;
  const std = Math.sqrt(vSum / lum.length);
  const th = Math.min(245, mean + std * 1.45);

  const visited = new Uint8Array(gw * gh);
  const qx = new Int32Array(gw * gh);
  const qy = new Int32Array(gw * gh);
  const trails: SpaceTrail[] = [];

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const start = gy * gw + gx;
      if (visited[start] || lum[start] < th) continue;
      let head = 0;
      let tail = 0;
      qx[tail] = gx;
      qy[tail] = gy;
      tail += 1;
      visited[start] = 1;

      let minX = gx;
      let maxX = gx;
      let minY = gy;
      let maxY = gy;
      let area = 0;

      while (head < tail) {
        const cx = qx[head];
        const cy = qy[head];
        head += 1;
        area += 1;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        const nbs = [
          [cx - 1, cy],
          [cx + 1, cy],
          [cx, cy - 1],
          [cx, cy + 1],
        ];
        for (const [nx, ny] of nbs) {
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
          const ni = ny * gw + nx;
          if (visited[ni] || lum[ni] < th) continue;
          visited[ni] = 1;
          qx[tail] = nx;
          qy[tail] = ny;
          tail += 1;
        }
      }

      if (area < 14) continue;
      const bw = Math.max(1, maxX - minX + 1);
      const bh = Math.max(1, maxY - minY + 1);
      const diag = Math.hypot(bw, bh);
      const approxThickness = area / diag;
      const aspect = diag / Math.max(1, approxThickness);
      if (diag >= 16 && aspect >= 3.2) {
        trails.push({
          x1: minX * step,
          y1: minY * step,
          x2: maxX * step,
          y2: maxY * step,
          length: diag * step,
          thickness: approxThickness * step,
          angleDeg: (Math.atan2(bh, bw) * 180) / Math.PI,
        });
      }
    }
  }
  return trails.sort((a, b) => b.length - a.length).slice(0, 30);
}

export function drawSpaceTrails(ctx: CanvasRenderingContext2D, trails: SpaceTrail[]) {
  ctx.save();
  ctx.strokeStyle = '#F43F5E';
  ctx.fillStyle = '#FFE4E6';
  ctx.lineWidth = 2;
  ctx.font = '600 10px system-ui, sans-serif';
  trails.forEach((t, i) => {
    ctx.strokeRect(t.x1 - 3, t.y1 - 3, Math.max(8, t.x2 - t.x1 + 6), Math.max(8, t.y2 - t.y1 + 6));
    ctx.fillText(`T${i + 1} (${Math.round(t.length)}px)`, t.x1, Math.max(12, t.y1 - 6));
  });
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Aperture Photometry & B-V Color Index                              */
/* ------------------------------------------------------------------ */

export type ApertureResult = {
  x: number;
  y: number;
  radius: number;
  outerRadius: number;
  netFlux: number;
  skyBg: number;
  snr: number;
  mag: number;
  bv: number;
  estTempK: number;
};

export function measureAperturePhotometry(
  data: ImageData,
  cx: number,
  cy: number,
  radius: number,
): ApertureResult {
  const { width: w, height: h, data: d } = data;
  const rIn = Math.max(2, Math.min(80, Math.round(radius)));
  const rMid = rIn + 4;
  const rOut = rMid + 6;

  let starSum = 0;
  let starCount = 0;
  let rSum = 0;
  let bSum = 0;
  const skyVals: number[] = [];

  const y0 = Math.max(0, Math.floor(cy - rOut));
  const y1 = Math.min(h - 1, Math.ceil(cy + rOut));
  const x0 = Math.max(0, Math.floor(cx - rOut));
  const x1 = Math.min(w - 1, Math.ceil(cx + rOut));

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      const i = (y * w + x) * 4;
      const lum = luminance(d[i], d[i + 1], d[i + 2]);
      if (dist <= rIn) {
        starSum += lum;
        rSum += d[i];
        bSum += d[i + 2];
        starCount += 1;
      } else if (dist >= rMid && dist <= rOut) {
        skyVals.push(lum);
      }
    }
  }

  skyVals.sort((a, b) => a - b);
  const skyBg = skyVals.length > 0 ? skyVals[Math.floor(skyVals.length / 2)] : 0;
  const skyStd =
    skyVals.length > 1
      ? Math.sqrt(skyVals.reduce((acc, v) => acc + (v - skyBg) ** 2, 0) / skyVals.length)
      : 1;

  const netFlux = Math.max(0, starSum - skyBg * starCount);
  const snr = starCount > 0 && skyStd > 0.01 ? netFlux / (skyStd * Math.sqrt(starCount)) : 0;
  const mag = netFlux > 1 ? -2.5 * Math.log10(netFlux) + 25 : 25;

  const meanR = starCount > 0 ? rSum / starCount : 1;
  const meanB = starCount > 0 ? bSum / starCount : 1;
  const bv = meanB > 0 && meanR > 0 ? -2.5 * Math.log10(meanB / meanR) : 0;
  const estTempK = Math.round(4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)));

  return {
    x: cx,
    y: cy,
    radius: rIn,
    outerRadius: rOut,
    netFlux,
    skyBg,
    snr,
    mag,
    bv,
    estTempK: Math.max(2200, Math.min(40000, Number.isFinite(estTempK) ? estTempK : 5800)),
  };
}

export function drawApertureOverlay(ctx: CanvasRenderingContext2D, res: ApertureResult) {
  ctx.save();
  ctx.strokeStyle = '#22D3EE';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(res.x, res.y, res.radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = '#A78BFA';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(res.x, res.y, res.outerRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fillRect(res.x + res.outerRadius + 6, res.y - 24, 148, 44);
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText(`Mag: ${round2(res.mag)}  SNR: ${round2(res.snr)}`, res.x + res.outerRadius + 12, res.y - 9);
  ctx.fillStyle = '#38BDF8';
  ctx.fillText(`B-V: ${round2(res.bv)} (~${res.estTempK} K)`, res.x + res.outerRadius + 12, res.y + 9);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Line Slice Intensity Profile                                       */
/* ------------------------------------------------------------------ */

export function computeLineSlice(
  data: ImageData,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  samples = 80,
): number[] {
  const { width: w, height: h, data: d } = data;
  const out: number[] = [];
  for (let i = 0; i < samples; i++) {
    const t = samples > 1 ? i / (samples - 1) : 0;
    const x = Math.max(0, Math.min(w - 1, Math.round(x1 + (x2 - x1) * t)));
    const y = Math.max(0, Math.min(h - 1, Math.round(y1 + (y2 - y1) * t)));
    const idx = (y * w + x) * 4;
    out.push(luminance(d[idx], d[idx + 1], d[idx + 2]));
  }
  return out;
}

export function drawLineSliceOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  _height: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  values: number[],
) {
  ctx.save();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  const pw = Math.min(250, Math.round(width * 0.48));
  const ph = 86;
  const px0 = 12;
  const py0 = 12;
  const maxV = Math.max(1, ...values);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(px0, py0, pw, ph, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FEF08A';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText('Line Slice Intensity Profile', px0 + 8, py0 + 15);

  const gx = px0 + 10;
  const gy = py0 + 24;
  const gw = pw - 20;
  const gh = ph - 34;

  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 2;
  ctx.beginPath();
  values.forEach((v, i) => {
    const px = gx + (i / Math.max(1, values.length - 1)) * gw;
    const py = gy + gh - (v / maxV) * gh;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Multi-Frame Light Curve Overlay                                    */
/* ------------------------------------------------------------------ */

export function drawLightCurveOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  points: LightCurvePoint[],
) {
  if (points.length === 0) return;
  const pw = Math.min(260, Math.round(width * 0.5));
  const ph = 98;
  const x0 = Math.max(8, width - pw - 12);
  const y0 = Math.max(8, height - ph - 12);

  const vals = points.map((p) => p.flux);
  const minV = Math.min(...vals);
  const maxV = Math.max(minV + 0.001, ...vals);

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x0, y0, pw, ph, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#6EE7B7';
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.fillText(`Light Curve (${points.length} frames)`, x0 + 10, y0 + 16);

  const gx = x0 + 14;
  const gy = y0 + 26;
  const gw = pw - 28;
  const gh = ph - 40;

  ctx.strokeStyle = '#34D399';
  ctx.lineWidth = 2;
  ctx.beginPath();
  points.forEach((p, i) => {
    const px = gx + (points.length > 1 ? (i / (points.length - 1)) * gw : gw / 2);
    const py = gy + gh - ((p.flux - minV) / (maxV - minV)) * gh;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();

  ctx.fillStyle = '#A7F3D0';
  points.forEach((p, i) => {
    const px = gx + (points.length > 1 ? (i / (points.length - 1)) * gw : gw / 2);
    const py = gy + gh - ((p.flux - minV) / (maxV - minV)) * gh;
    ctx.beginPath();
    ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Image Stacking (Average / Median)                                  */
/* ------------------------------------------------------------------ */

export function stackSpaceFrames(
  frames: ImageData[],
  mode: 'average' | 'median',
): ImageData {
  if (frames.length === 0) return new ImageData(1, 1);
  if (frames.length === 1) return frames[0];
  const w = Math.min(...frames.map((f) => f.width));
  const h = Math.min(...frames.map((f) => f.height));
  const out = new ImageData(w, h);
  const n = frames.length;
  const scratch = new Uint8Array(n);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const oi = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        if (mode === 'average') {
          let sum = 0;
          for (let k = 0; k < n; k++) {
            const f = frames[k];
            sum += f.data[(y * f.width + x) * 4 + c];
          }
          out.data[oi + c] = Math.round(sum / n);
        } else {
          for (let k = 0; k < n; k++) {
            const f = frames[k];
            scratch[k] = f.data[(y * f.width + x) * 4 + c];
          }
          scratch.sort();
          out.data[oi + c] = scratch[n >> 1];
        }
      }
      out.data[oi + 3] = 255;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Sky Background Gradient Removal                                    */
/* ------------------------------------------------------------------ */

export function removeSkyGradient(src: ImageData): ImageData {
  const { width: w, height: h, data: d } = src;
  const out = new ImageData(w, h);
  const cols = 6;
  const rows = 6;
  const cellW = Math.max(1, Math.ceil(w / cols));
  const cellH = Math.max(1, Math.ceil(h / rows));
  const bg = new Float32Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const vals: number[] = [];
      const y0 = r * cellH;
      const y1 = Math.min(h, y0 + cellH);
      const x0 = c * cellW;
      const x1 = Math.min(w, x0 + cellW);
      const step = Math.max(1, Math.floor(Math.max(cellW, cellH) / 14));
      for (let y = y0; y < y1; y += step) {
        for (let x = x0; x < x1; x += step) {
          const i = (y * w + x) * 4;
          vals.push(luminance(d[i], d[i + 1], d[i + 2]));
        }
      }
      vals.sort((a, b) => a - b);
      // 25th percentile represents sky background without stars
      bg[r * cols + c] = vals.length > 0 ? vals[Math.floor(vals.length * 0.25)] : 0;
    }
  }

  for (let y = 0; y < h; y++) {
    const r = Math.min(rows - 1, Math.floor(y / cellH));
    for (let x = 0; x < w; x++) {
      const c = Math.min(cols - 1, Math.floor(x / cellW));
      const sky = bg[r * cols + c];
      const i = (y * w + x) * 4;
      out.data[i] = clamp255(d[i] - sky * 0.9);
      out.data[i + 1] = clamp255(d[i + 1] - sky * 0.9);
      out.data[i + 2] = clamp255(d[i + 2] - sky * 0.9);
      out.data[i + 3] = 255;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Scale Bar, Distance Measurement & Annotation Pins                  */
/* ------------------------------------------------------------------ */

export function drawScaleAndMeasurement(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  distanceKm: number,
  kmPerPx: number,
) {
  ctx.save();
  // Measurement line
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(mx - 42, my - 22, 84, 18);
  ctx.fillStyle = '#38BDF8';
  ctx.font = '700 10.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${round2(distanceKm)} km`, mx, my - 9);
  ctx.textAlign = 'left';

  // Scale bar (bottom left)
  const barPx = Math.min(120, Math.round(width * 0.2));
  const barKm = barPx * kmPerPx;
  const bx = 14;
  const by = height - 18;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.fillRect(bx - 6, by - 22, barPx + 12, 28);
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx + barPx, by);
  ctx.moveTo(bx, by - 4);
  ctx.lineTo(bx, by + 4);
  ctx.moveTo(bx + barPx, by - 4);
  ctx.lineTo(bx + barPx, by + 4);
  ctx.stroke();
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText(`${round2(barKm)} km`, bx + 2, by - 8);
  ctx.restore();
}

export function drawSpacePins(ctx: CanvasRenderingContext2D, pins: SpacePin[]) {
  ctx.save();
  pins.forEach((pin, idx) => {
    ctx.fillStyle = '#F97316';
    ctx.strokeStyle = '#FFF7ED';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(pin.x, pin.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFF7ED';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(idx + 1), pin.x, pin.y + 3);
    ctx.textAlign = 'left';

    const label = pin.label || `Pin ${idx + 1}`;
    const tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(pin.x + 10, pin.y - 10, tw, 18);
    ctx.fillStyle = '#FED7AA';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText(label, pin.x + 15, pin.y + 3);
  });
  ctx.restore();
}
