/**
 * Open-Meteo hourly forecast + cloud-drift geometry.
 *
 * Free, non-commercial endpoint. Data © Open-Meteo.com (CC BY 4.0).
 * The app only sends the map centre coordinates — no API key is needed.
 */

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_QUALITY_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const CACHE_MS = 10 * 60 * 1000;

/** Bounding box covering India, Arabian Sea and Bay of Bengal. */
export const INDIA_BOUNDS: [[number, number], [number, number]] = [
  [6.0, 66.0],
  [37.5, 98.0],
];

export const INDIA_CENTER: LatLon = [22.0, 79.0];

export type LocationPreset = {
  id: string;
  name: string;
  region: string;
  lat: number;
  lon: number;
  zoom: number;
};

/** Quick-jump locations across India and adjacent seas for weather & cyclone study. */
export const INDIA_PRESETS: LocationPreset[] = [
  { id: 'coimbatore', name: 'Coimbatore', region: 'Tamil Nadu', lat: 11.0168, lon: 76.9558, zoom: 9 },
  { id: 'chennai', name: 'Chennai', region: 'Tamil Nadu', lat: 13.0827, lon: 80.2707, zoom: 9 },
  { id: 'madurai', name: 'Madurai', region: 'Tamil Nadu', lat: 9.9252, lon: 78.1198, zoom: 9 },
  { id: 'bengaluru', name: 'Bengaluru', region: 'Karnataka', lat: 12.9716, lon: 77.5946, zoom: 9 },
  { id: 'mumbai', name: 'Mumbai', region: 'Maharashtra', lat: 19.076, lon: 72.8777, zoom: 9 },
  { id: 'delhi', name: 'Delhi', region: 'NCR', lat: 28.6139, lon: 77.209, zoom: 9 },
  { id: 'kolkata', name: 'Kolkata', region: 'West Bengal', lat: 22.5726, lon: 88.3639, zoom: 9 },
  { id: 'bay-of-bengal', name: 'Bay of Bengal', region: 'Ocean', lat: 14.5, lon: 87.5, zoom: 6 },
  { id: 'arabian-sea', name: 'Arabian Sea', region: 'Ocean', lat: 15.0, lon: 68.5, zoom: 6 },
];

export type LatLon = [number, number];

export type CurrentWeather = {
  time: string;
  temperature_2m: number;
  apparent_temperature: number;
  relative_humidity_2m: number;
  precipitation: number;
  surface_pressure: number;
  cloud_cover: number;
  wind_speed_10m: number;
  wind_direction_10m: number;
  weather_code: number;
};

export type HourlyWeather = {
  time: string[];
  cloud_cover: number[];
  relative_humidity_2m: number[];
  wind_speed_10m: number[];
  wind_direction_10m: number[];
  precipitation: number[];
  wind_speed_700hPa: number[];
  wind_direction_700hPa: number[];
  temperature_2m: number[];
  apparent_temperature: number[];
  precipitation_probability: number[];
  surface_pressure: number[];
  weather_code: number[];
  uv_index: number[];
  visibility: number[];
  dew_point_2m: number[];
};

export type DailyWeather = {
  time: string[];
  weather_code: number[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  precipitation_sum: number[];
  precipitation_probability_max: number[];
  wind_speed_10m_max: number[];
  uv_index_max: number[];
  sunrise: string[];
  sunset: string[];
};

export type AirQualityData = {
  lat: number;
  lon: number;
  us_aqi: number;
  european_aqi: number;
  pm2_5: number;
  pm10: number;
  ozone: number;
  time: string;
};

export type AqiCategory = {
  label: string;
  color: string;
  bg: string;
  advice: string;
};

export type WeatherForecast = {
  /** Requested location (the map centre), not the model grid cell. */
  lat: number;
  lon: number;
  utcOffsetSeconds: number;
  current: CurrentWeather | null;
  hourly: HourlyWeather;
  daily: DailyWeather | null;
};

export type GeocodingResult = {
  id: number;
  name: string;
  admin1?: string;
  country?: string;
  countryCode?: string;
  latitude: number;
  longitude: number;
  label: string;
};

export type WeatherAlert = {
  kind: 'rain' | 'wind' | 'pressure' | 'heat' | 'thunderstorm' | 'uv' | 'visibility';
  severity: 'warning' | 'watch' | 'advisory';
  text: string;
};

export type DriftArrow = {
  id: string;
  time: string;
  start: LatLon;
  end: LatLon;
  /** Direction the cloud is moving TOWARD, in compass degrees. */
  bearing: number;
  /** Direction the wind comes FROM, in compass degrees. */
  windFrom: number;
  windSpeed: number;
  cloudCover: number;
  precipitation: number;
  step: number;
};

export const WEATHER_METRICS: Array<[string, string]> = [
  ['temperature (°C)', 'temperature'],
  ['feels like (°C)', 'apparent_temperature'],
  ['rain chance (%)', 'precipitation_probability'],
  ['pressure (hPa)', 'surface_pressure'],
  ['cloud cover (%)', 'cloud_cover'],
  ['humidity (%)', 'humidity'],
  ['wind speed (km/h)', 'wind_speed'],
  ['wind from (°)', 'wind_direction'],
  ['upper wind 700hPa (km/h)', 'wind_speed_700hPa'],
  ['upper wind from (°)', 'wind_direction_700hPa'],
  ['rain (mm)', 'precipitation'],
  ['UV index', 'uv_index'],
  ['weather code (WMO)', 'weather_code'],
  ['cloud drift to (°)', 'drift_bearing'],
  ['US AQI', 'aqi'],
  ['PM2.5 (µg/m³)', 'pm2_5'],
  ['hours available', 'hours'],
];

export type WeatherMetric =
  | 'temperature'
  | 'apparent_temperature'
  | 'precipitation_probability'
  | 'surface_pressure'
  | 'cloud_cover'
  | 'humidity'
  | 'wind_speed'
  | 'wind_direction'
  | 'wind_speed_700hPa'
  | 'wind_direction_700hPa'
  | 'precipitation'
  | 'uv_index'
  | 'weather_code'
  | 'drift_bearing'
  | 'aqi'
  | 'pm2_5'
  | 'hours';

type CacheEntry = { at: number; forecast: WeatherForecast };
const cache = new Map<string, CacheEntry>();
const aqiCache = new Map<string, { at: number; data: AirQualityData }>();

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

function finite(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function numericArray(value: unknown, length: number): number[] {
  const raw = Array.isArray(value) ? value : [];
  return Array.from({ length }, (_, i) => finite(raw[i], NaN));
}

/** Fetch 7 days (168 hours) of live + hourly + daily weather for one coordinate. */
export async function fetchWeatherForecast(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<WeatherForecast> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('Weather needs a valid map centre.');
  }

  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.forecast;

  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: [
      'temperature_2m',
      'apparent_temperature',
      'relative_humidity_2m',
      'precipitation',
      'surface_pressure',
      'cloud_cover',
      'wind_speed_10m',
      'wind_direction_10m',
      'weather_code',
    ].join(','),
    hourly: [
      'cloud_cover',
      'relative_humidity_2m',
      'wind_speed_10m',
      'wind_direction_10m',
      'precipitation',
      'wind_speed_700hPa',
      'wind_direction_700hPa',
      'temperature_2m',
      'apparent_temperature',
      'precipitation_probability',
      'surface_pressure',
      'weather_code',
      'uv_index',
      'visibility',
      'dew_point_2m',
    ].join(','),
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'precipitation_probability_max',
      'wind_speed_10m_max',
      'uv_index_max',
      'sunrise',
      'sunset',
    ].join(','),
    forecast_days: '7',
    wind_speed_unit: 'kmh',
    timezone: 'auto',
  });

  const response = await fetch(`${FORECAST_URL}?${params.toString()}`, { signal });
  if (!response.ok) {
    throw new Error(`Open-Meteo request failed (${response.status}).`);
  }

  const data = (await response.json()) as Record<string, unknown>;
  const rawHourly = data.hourly as Record<string, unknown> | undefined;
  const rawTime = rawHourly?.time;
  if (!rawHourly || !Array.isArray(rawTime) || rawTime.length === 0) {
    throw new Error('Open-Meteo returned no hourly data.');
  }

  const rawCurrent = data.current as Record<string, unknown> | undefined;
  const current: CurrentWeather | null = rawCurrent
    ? {
        time: String(rawCurrent.time ?? ''),
        temperature_2m: finite(rawCurrent.temperature_2m, NaN),
        apparent_temperature: finite(rawCurrent.apparent_temperature, NaN),
        relative_humidity_2m: finite(rawCurrent.relative_humidity_2m, NaN),
        precipitation: finite(rawCurrent.precipitation, 0),
        surface_pressure: finite(rawCurrent.surface_pressure, NaN),
        cloud_cover: finite(rawCurrent.cloud_cover, 0),
        wind_speed_10m: finite(rawCurrent.wind_speed_10m, 0),
        wind_direction_10m: finite(rawCurrent.wind_direction_10m, 0),
        weather_code: finite(rawCurrent.weather_code, 0),
      }
    : null;

  const rawDaily = data.daily as Record<string, unknown> | undefined;
  const rawDailyTime = rawDaily?.time;
  const daily: DailyWeather | null =
    rawDaily && Array.isArray(rawDailyTime) && rawDailyTime.length > 0
      ? {
          time: rawDailyTime.map((value) => String(value)),
          weather_code: numericArray(rawDaily.weather_code, rawDailyTime.length),
          temperature_2m_max: numericArray(rawDaily.temperature_2m_max, rawDailyTime.length),
          temperature_2m_min: numericArray(rawDaily.temperature_2m_min, rawDailyTime.length),
          precipitation_sum: numericArray(rawDaily.precipitation_sum, rawDailyTime.length),
          precipitation_probability_max: numericArray(
            rawDaily.precipitation_probability_max,
            rawDailyTime.length,
          ),
          wind_speed_10m_max: numericArray(rawDaily.wind_speed_10m_max, rawDailyTime.length),
          uv_index_max: numericArray(rawDaily.uv_index_max, rawDailyTime.length),
          sunrise: Array.isArray(rawDaily.sunrise) ? rawDaily.sunrise.map((v) => String(v)) : [],
          sunset: Array.isArray(rawDaily.sunset) ? rawDaily.sunset.map((v) => String(v)) : [],
        }
      : null;

  const length = rawTime.length;
  const forecast: WeatherForecast = {
    lat,
    lon,
    utcOffsetSeconds: finite(data.utc_offset_seconds),
    current,
    hourly: {
      time: rawTime.map((value) => String(value)),
      cloud_cover: numericArray(rawHourly.cloud_cover, length),
      relative_humidity_2m: numericArray(rawHourly.relative_humidity_2m, length),
      wind_speed_10m: numericArray(rawHourly.wind_speed_10m, length),
      wind_direction_10m: numericArray(rawHourly.wind_direction_10m, length),
      precipitation: numericArray(rawHourly.precipitation, length),
      wind_speed_700hPa: numericArray(rawHourly.wind_speed_700hPa, length),
      wind_direction_700hPa: numericArray(rawHourly.wind_direction_700hPa, length),
      temperature_2m: numericArray(rawHourly.temperature_2m, length),
      apparent_temperature: numericArray(rawHourly.apparent_temperature, length),
      precipitation_probability: numericArray(rawHourly.precipitation_probability, length),
      surface_pressure: numericArray(rawHourly.surface_pressure, length),
      weather_code: numericArray(rawHourly.weather_code, length),
      uv_index: numericArray(rawHourly.uv_index, length),
      visibility: numericArray(rawHourly.visibility, length),
      dew_point_2m: numericArray(rawHourly.dew_point_2m, length),
    },
    daily,
  };

  cache.set(key, { at: Date.now(), forecast });
  return forecast;
}

/** Fetch current Air Quality (US/EU AQI, PM2.5, PM10, Ozone) from Open-Meteo. */
export async function fetchAirQuality(
  lat: number,
  lon: number,
  signal?: AbortSignal,
): Promise<AirQualityData> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('Air quality needs a valid map centre.');
  }
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = aqiCache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.data;

  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: ['us_aqi', 'european_aqi', 'pm2_5', 'pm10', 'ozone'].join(','),
    timezone: 'auto',
  });
  const response = await fetch(`${AIR_QUALITY_URL}?${params.toString()}`, { signal });
  if (!response.ok) {
    throw new Error(`Air quality request failed (${response.status}).`);
  }
  const json = (await response.json()) as Record<string, unknown>;
  const current = (json.current ?? {}) as Record<string, unknown>;
  const data: AirQualityData = {
    lat,
    lon,
    us_aqi: finite(current.us_aqi, NaN),
    european_aqi: finite(current.european_aqi, NaN),
    pm2_5: finite(current.pm2_5, NaN),
    pm10: finite(current.pm10, NaN),
    ozone: finite(current.ozone, NaN),
    time: String(current.time ?? ''),
  };
  aqiCache.set(key, { at: Date.now(), data });
  return data;
}

/** Map US AQI numeric value to a readable badge category. */
export function getAqiCategory(usAqi: number): AqiCategory {
  if (!Number.isFinite(usAqi)) {
    return { label: '—', color: '#475569', bg: '#f1f5f9', advice: 'Unavailable' };
  }
  if (usAqi <= 50) {
    return { label: 'Good', color: '#166534', bg: '#dcfce7', advice: 'Clean air' };
  }
  if (usAqi <= 100) {
    return { label: 'Moderate', color: '#854d0e', bg: '#fef9c3', advice: 'Acceptable' };
  }
  if (usAqi <= 150) {
    return {
      label: 'Sensitive',
      color: '#9a3412',
      bg: '#ffedd5',
      advice: 'Limit prolonged outdoor exertion',
    };
  }
  if (usAqi <= 200) {
    return { label: 'Unhealthy', color: '#991b1b', bg: '#fee2e2', advice: 'Avoid heavy outdoor work' };
  }
  if (usAqi <= 300) {
    return { label: 'Very Unhealthy', color: '#6b21a8', bg: '#f3e8ff', advice: 'Stay indoors' };
  }
  return { label: 'Hazardous', color: '#7f1d1d', bg: '#fecaca', advice: 'Health warning' };
}

function parseGeoResults(raw: unknown): GeocodingResult[] {
  if (!Array.isArray(raw)) return [];
  const out: GeocodingResult[] = [];
  for (const item of raw) {
    const r = item as Record<string, unknown>;
    const lat = Number(r.latitude);
    const lon = Number(r.longitude);
    const name = String(r.name ?? '').trim();
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const admin1 = r.admin1 ? String(r.admin1).trim() : undefined;
    const country = r.country ? String(r.country).trim() : undefined;
    const countryCode = r.country_code ? String(r.country_code).trim() : undefined;
    const parts = [name];
    if (admin1 && admin1 !== name) parts.push(admin1);
    if (country && countryCode !== 'IN') parts.push(country);
    out.push({
      id: finite(r.id, out.length + 1),
      name,
      admin1,
      country,
      countryCode,
      latitude: lat,
      longitude: lon,
      label: parts.join(', '),
    });
  }
  return out;
}

/** Search Indian places first via Open-Meteo Geocoding API, falling back to global results. */
export async function searchLocation(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodingResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const run = async (indiaOnly: boolean) => {
    const params = new URLSearchParams({
      name: q,
      count: '6',
      language: 'en',
      format: 'json',
    });
    if (indiaOnly) params.set('countryCode', 'IN');
    const res = await fetch(`${GEOCODE_URL}?${params.toString()}`, { signal });
    if (!res.ok) return [];
    const data = (await res.json()) as Record<string, unknown>;
    return parseGeoResults(data.results);
  };

  const india = await run(true);
  if (india.length > 0) return india;
  return run(false);
}

/** Map WMO weather code to a compact icon and short label. */
export function weatherCodeInfo(code: number): { icon: string; label: string } {
  const c = Math.round(code);
  if (c === 0) return { icon: '☀️', label: 'Clear' };
  if (c === 1) return { icon: '🌤️', label: 'Mostly clear' };
  if (c === 2) return { icon: '⛅', label: 'Partly cloudy' };
  if (c === 3) return { icon: '☁️', label: 'Overcast' };
  if (c === 45 || c === 48) return { icon: '🌫️', label: 'Fog' };
  if (c >= 51 && c <= 57) return { icon: '🌦️', label: 'Drizzle' };
  if (c >= 61 && c <= 65) return { icon: '🌧️', label: 'Rain' };
  if (c >= 66 && c <= 67) return { icon: '🌧️', label: 'Freezing rain' };
  if (c >= 71 && c <= 77) return { icon: '❄️', label: 'Snow' };
  if (c >= 80 && c <= 82) return { icon: '🌦️', label: 'Showers' };
  if (c >= 85 && c <= 86) return { icon: '🌨️', label: 'Snow showers' };
  if (c >= 95) return { icon: '⛈️', label: 'Thunderstorm' };
  return { icon: '🌤️', label: 'Fair' };
}

/** Real-time alert hints with severity derived from live + next 24h forecast values. */
export function getWeatherAlerts(forecast: WeatherForecast | null): WeatherAlert[] {
  if (!forecast) return [];
  const alerts: WeatherAlert[] = [];
  const h = forecast.hourly;
  const maxRain = Math.max(0, ...h.precipitation.slice(0, 24).filter(Number.isFinite));
  const maxProb = Math.max(0, ...h.precipitation_probability.slice(0, 24).filter(Number.isFinite));
  const maxWind = Math.max(0, ...h.wind_speed_10m.slice(0, 24).filter(Number.isFinite));
  const maxTemp = Math.max(-Infinity, ...h.temperature_2m.slice(0, 24).filter(Number.isFinite));
  const maxUv = Math.max(0, ...((h.uv_index ?? []).slice(0, 24).filter(Number.isFinite)));
  const minVis = Math.min(Infinity, ...((h.visibility ?? []).slice(0, 12).filter((v) => Number.isFinite(v) && v >= 0)));
  const stormAhead =
    (forecast.current?.weather_code ?? 0) >= 95 ||
    h.weather_code.slice(0, 12).some((c) => Number.isFinite(c) && c >= 95);
  const pressure = forecast.current?.surface_pressure ?? NaN;

  if (stormAhead) {
    alerts.push({ kind: 'thunderstorm', severity: 'warning', text: 'Thunderstorm risk' });
  }
  if (maxRain >= 10 || maxProb >= 85) {
    alerts.push({
      kind: 'rain',
      severity: maxRain >= 20 ? 'warning' : 'watch',
      text: `Heavy rain risk (${Math.round(maxProb)}%)`,
    });
  }
  if (Number.isFinite(pressure) && pressure > 0 && pressure < 1002) {
    alerts.push({
      kind: 'pressure',
      severity: pressure < 995 ? 'warning' : 'watch',
      text: `Low pressure (${Math.round(pressure)} hPa)`,
    });
  }
  if (maxWind >= 40) {
    alerts.push({
      kind: 'wind',
      severity: maxWind >= 60 ? 'warning' : 'watch',
      text: `Strong wind (${Math.round(maxWind)} km/h)`,
    });
  }
  if (Number.isFinite(maxTemp) && maxTemp >= 40) {
    alerts.push({
      kind: 'heat',
      severity: maxTemp >= 43 ? 'warning' : 'watch',
      text: `High heat (${Math.round(maxTemp)}°C)`,
    });
  }
  if (maxUv >= 8) {
    alerts.push({
      kind: 'uv',
      severity: maxUv >= 11 ? 'warning' : 'advisory',
      text: `High UV (${maxUv.toFixed(1)})`,
    });
  }
  if (Number.isFinite(minVis) && minVis < 1500) {
    alerts.push({
      kind: 'visibility',
      severity: minVis < 500 ? 'warning' : 'advisory',
      text: `Low visibility (${(minVis / 1000).toFixed(1)} km)`,
    });
  }
  return alerts;
}

/** Great-circle distance in km between two lat/lon points. */
export function haversineDistanceKm(a: LatLon, b: LatLon): number {
  const R = 6371;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing (0-360°) from point a toward point b. */
export function compassBearing(a: LatLon, b: LatLon): number {
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLon = toRad(b[1] - a[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return ((toDeg(Math.atan2(y, x)) % 360) + 360) % 360;
}

/** Compact HH:MM label extracted from an ISO local timestamp like 2026-12-29T15:00. */
export function formatClockTime(iso: string | undefined): string {
  if (!iso) return '—';
  const match = /T(\d{2}:\d{2})/.exec(iso);
  return match ? match[1] : iso.slice(0, 5);
}

/** Destination coordinate from a start point, compass bearing and distance. */
export function destination(start: LatLon, bearingDeg: number, distanceKm: number): LatLon {
  const radiusKm = 6371;
  const bearing = toRad(bearingDeg);
  const lat1 = toRad(start[0]);
  const lon1 = toRad(start[1]);
  const fraction = distanceKm / radiusKm;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(fraction) + Math.cos(lat1) * Math.sin(fraction) * Math.cos(bearing),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(fraction) * Math.cos(lat1),
      Math.cos(fraction) - Math.sin(lat1) * Math.sin(lat2),
    );

  return [toDeg(lat2), ((toDeg(lon2) + 540) % 360) - 180];
}

/** Cloud-steering wind: prefer 700 hPa (~3 km), fall back to 10 m. */
export function getCloudWind(
  forecast: WeatherForecast,
  hour: number,
): { speedKmh: number; bearing: number; from: number; level: '700hPa' | '10m' } | null {
  const h = forecast.hourly;
  if (!h.time.length) return null;
  const index = Math.max(0, Math.min(h.time.length - 1, Math.round(hour)));
  const s700 = finite(h.wind_speed_700hPa[index], NaN);
  const d700 = finite(h.wind_direction_700hPa[index], NaN);
  if (Number.isFinite(s700) && Number.isFinite(d700)) {
    const from = ((d700 % 360) + 360) % 360;
    return { speedKmh: Math.max(0, s700), bearing: (from + 180) % 360, from, level: '700hPa' };
  }
  const s10 = Math.max(0, finite(h.wind_speed_10m[index]));
  const d10 = ((finite(h.wind_direction_10m[index]) % 360) + 360) % 360;
  return { speedKmh: s10, bearing: (d10 + 180) % 360, from: d10, level: '10m' };
}

/**
 * Cloud drift goes DOWNWIND: wind_direction_10m is the direction the wind
 * comes FROM, so the cloud moves toward (wind_direction + 180) % 360.
 */
export function buildDriftArrow(
  forecast: WeatherForecast,
  hour: number,
  step = 0,
): DriftArrow | null {
  const h = forecast.hourly;
  if (!h.time.length) return null;

  const index = Math.max(0, Math.min(h.time.length - 1, Math.round(hour)));
  const windFrom = ((finite(h.wind_direction_10m[index]) % 360) + 360) % 360;
  const bearing = (windFrom + 180) % 360;
  const windSpeed = Math.max(0, finite(h.wind_speed_10m[index]));
  const cloudCover = finite(h.cloud_cover[index]);
  const precipitation = Math.max(0, finite(h.precipitation[index]));

  // Half-hour drift, clamped so short/long forecasts stay readable on the map.
  const distanceKm = Math.max(2, Math.min(25, windSpeed * 0.5));
  const start: LatLon = [forecast.lat, forecast.lon];
  const end = destination(start, bearing, distanceKm);

  return {
    id: `${h.time[index]}-${step}`,
    time: h.time[index],
    start,
    end,
    bearing,
    windFrom,
    windSpeed,
    cloudCover,
    precipitation,
    step,
  };
}

/** Read one hourly value (or current AQI) for the weather reporter block. */
export function getWeatherValue(
  forecast: WeatherForecast | null,
  metric: string,
  hour: number,
  airQuality: AirQualityData | null = null,
): number {
  if (metric === 'aqi') return airQuality && Number.isFinite(airQuality.us_aqi) ? Math.round(airQuality.us_aqi) : 0;
  if (metric === 'pm2_5')
    return airQuality && Number.isFinite(airQuality.pm2_5)
      ? Math.round(airQuality.pm2_5 * 10) / 10
      : 0;
  if (!forecast) return 0;
  const h = forecast.hourly;
  if (!h.time.length) return 0;

  const index = Math.max(0, Math.min(h.time.length - 1, Math.round(hour)));
  const at = (values: number[] | undefined) => (values ? finite(values[index]) : 0);

  switch (metric) {
    case 'temperature':
      return Math.round(at(h.temperature_2m) * 10) / 10;
    case 'apparent_temperature':
      return Math.round(at(h.apparent_temperature) * 10) / 10;
    case 'precipitation_probability':
      return Math.round(at(h.precipitation_probability));
    case 'surface_pressure':
      return Math.round(at(h.surface_pressure));
    case 'cloud_cover':
      return Math.round(at(h.cloud_cover));
    case 'humidity':
      return Math.round(at(h.relative_humidity_2m));
    case 'wind_speed':
      return Math.round(at(h.wind_speed_10m) * 10) / 10;
    case 'wind_direction':
      return Math.round(at(h.wind_direction_10m));
    case 'wind_speed_700hPa':
      return Math.round(at(h.wind_speed_700hPa) * 10) / 10;
    case 'wind_direction_700hPa':
      return Math.round(at(h.wind_direction_700hPa));
    case 'precipitation':
      return Math.round(at(h.precipitation) * 10) / 10;
    case 'uv_index':
      return Math.round(at(h.uv_index) * 10) / 10;
    case 'weather_code':
      return Math.round(at(h.weather_code));
    case 'drift_bearing': {
      const wind = getCloudWind(forecast, hour);
      return wind ? Math.round(wind.bearing) : 0;
    }
    case 'hours':
      return h.time.length;
    default:
      return 0;
  }
}

export const WEATHER_ATTRIBUTION = 'Data © Open-Meteo.com · CC BY 4.0';
