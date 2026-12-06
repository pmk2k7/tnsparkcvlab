/**
 * Open-Meteo hourly forecast + cloud-drift geometry.
 *
 * Free, non-commercial endpoint. Data © Open-Meteo.com (CC BY 4.0).
 * The app only sends the map centre coordinates — no API key is needed.
 */

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const CACHE_MS = 10 * 60 * 1000;

export type LatLon = [number, number];

export type HourlyWeather = {
  time: string[];
  cloud_cover: number[];
  relative_humidity_2m: number[];
  wind_speed_10m: number[];
  wind_direction_10m: number[];
  precipitation: number[];
  wind_speed_700hPa: number[];
  wind_direction_700hPa: number[];
};

export type WeatherForecast = {
  /** Requested location (the map centre), not the model grid cell. */
  lat: number;
  lon: number;
  utcOffsetSeconds: number;
  hourly: HourlyWeather;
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
  ['cloud cover (%)', 'cloud_cover'],
  ['humidity (%)', 'humidity'],
  ['wind speed (km/h)', 'wind_speed'],
  ['wind from (°)', 'wind_direction'],
  ['rain (mm)', 'precipitation'],
  ['cloud drift to (°)', 'drift_bearing'],
  ['hours available', 'hours'],
];

export type WeatherMetric =
  | 'cloud_cover'
  | 'humidity'
  | 'wind_speed'
  | 'wind_direction'
  | 'precipitation'
  | 'drift_bearing'
  | 'hours';

type CacheEntry = { at: number; forecast: WeatherForecast };
const cache = new Map<string, CacheEntry>();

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

/** Fetch 72 hours (forecast_days=3) of hourly weather for one coordinate. */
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
    hourly: [
      'cloud_cover',
      'relative_humidity_2m',
      'wind_speed_10m',
      'wind_direction_10m',
      'precipitation',
      'wind_speed_700hPa',
      'wind_direction_700hPa',
    ].join(','),
    forecast_days: '3',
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

  const length = rawTime.length;
  const forecast: WeatherForecast = {
    lat,
    lon,
    utcOffsetSeconds: finite(data.utc_offset_seconds),
    hourly: {
      time: rawTime.map((value) => String(value)),
      cloud_cover: numericArray(rawHourly.cloud_cover, length),
      relative_humidity_2m: numericArray(rawHourly.relative_humidity_2m, length),
      wind_speed_10m: numericArray(rawHourly.wind_speed_10m, length),
      wind_direction_10m: numericArray(rawHourly.wind_direction_10m, length),
      precipitation: numericArray(rawHourly.precipitation, length),
      wind_speed_700hPa: numericArray(rawHourly.wind_speed_700hPa, length),
      wind_direction_700hPa: numericArray(rawHourly.wind_direction_700hPa, length),
    },
  };

  cache.set(key, { at: Date.now(), forecast });
  return forecast;
}

/** Destination coordinate from a start point, compass bearing and distance. */
export function destination(start: LatLon, bearingDeg: number, distanceKm: number): LatLon {
  const radiusKm = 6371;
  const bearing = toRad(bearingDeg);
  const lat1 = toRad(start[0]);
  const lon1 = toRad(start[1]);
  const fraction = distanceKm / radiusKm;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(fraction) +
      Math.cos(lat1) * Math.sin(fraction) * Math.cos(bearing),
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

/** Read one hourly value for the weather reporter block. */
export function getWeatherValue(
  forecast: WeatherForecast | null,
  metric: string,
  hour: number,
): number {
  if (!forecast) return 0;
  const h = forecast.hourly;
  if (!h.time.length) return 0;

  const index = Math.max(0, Math.min(h.time.length - 1, Math.round(hour)));
  const at = (values: number[]) => finite(values[index]);

  switch (metric) {
    case 'cloud_cover':
      return Math.round(at(h.cloud_cover));
    case 'humidity':
      return Math.round(at(h.relative_humidity_2m));
    case 'wind_speed':
      return Math.round(at(h.wind_speed_10m) * 10) / 10;
    case 'wind_direction':
      return Math.round(at(h.wind_direction_10m));
    case 'precipitation':
      return Math.round(at(h.precipitation) * 10) / 10;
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
