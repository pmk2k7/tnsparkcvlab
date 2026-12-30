import { describe, expect, it } from 'vitest';
import {
  buildDriftArrow,
  compassBearing,
  formatClockTime,
  getAqiCategory,
  getWeatherAlerts,
  getWeatherValue,
  haversineDistanceKm,
  INDIA_BOUNDS,
  INDIA_PRESETS,
  weatherCodeInfo,
  type AirQualityData,
  type WeatherForecast,
} from '../src/lib/weather';

const SAMPLE_FORECAST: WeatherForecast = {
  lat: 13.08,
  lon: 80.27,
  utcOffsetSeconds: 19800,
  current: {
    time: '2026-12-29T15:00',
    temperature_2m: 31.4,
    apparent_temperature: 34.2,
    relative_humidity_2m: 78,
    precipitation: 4.5,
    surface_pressure: 998.6,
    cloud_cover: 88,
    wind_speed_10m: 44.2,
    wind_direction_10m: 120,
    weather_code: 95,
  },
  hourly: {
    time: ['2026-12-29T15:00', '2026-12-29T16:00'],
    cloud_cover: [88, 92],
    relative_humidity_2m: [78, 82],
    wind_speed_10m: [44.2, 30.0],
    wind_direction_10m: [120, 125],
    precipitation: [12.4, 3.0],
    wind_speed_700hPa: [50, 48],
    wind_direction_700hPa: [130, 130],
    temperature_2m: [31.4, 30.1],
    apparent_temperature: [34.2, 32.8],
    precipitation_probability: [90, 65],
    surface_pressure: [998.6, 999.2],
    weather_code: [95, 63],
    uv_index: [8.4, 6.2],
    visibility: [1200, 4000],
    dew_point_2m: [26.8, 26.2],
  },
  daily: {
    time: ['2026-12-29', '2026-12-30'],
    weather_code: [95, 61],
    temperature_2m_max: [32, 31],
    temperature_2m_min: [25, 24],
    precipitation_sum: [24.5, 6.2],
    precipitation_probability_max: [90, 55],
    wind_speed_10m_max: [45, 26],
    uv_index_max: [8.4, 7.1],
    sunrise: ['2026-12-29T06:28', '2026-12-30T06:29'],
    sunset: ['2026-12-29T17:52', '2026-12-30T17:53'],
  },
};

const SAMPLE_AQI: AirQualityData = {
  lat: 13.08,
  lon: 80.27,
  us_aqi: 112,
  european_aqi: 55,
  pm2_5: 38.4,
  pm10: 64.0,
  ozone: 72,
  time: '2026-12-29T15:00',
};

describe('India SAT weather helpers', () => {
  it('defines India bounds covering mainland, Arabian Sea and Bay of Bengal', () => {
    const [[south, west], [north, east]] = INDIA_BOUNDS;
    expect(south).toBeLessThan(8);
    expect(north).toBeGreaterThan(35);
    expect(west).toBeLessThan(68);
    expect(east).toBeGreaterThan(97);
    expect(INDIA_PRESETS.some((p) => p.id === 'chennai')).toBe(true);
    expect(INDIA_PRESETS.some((p) => p.id === 'bay-of-bengal')).toBe(true);
  });

  it('reads existing, upper-wind, UV and AQI metrics', () => {
    expect(getWeatherValue(SAMPLE_FORECAST, 'temperature', 0)).toBe(31.4);
    expect(getWeatherValue(SAMPLE_FORECAST, 'apparent_temperature', 0)).toBe(34.2);
    expect(getWeatherValue(SAMPLE_FORECAST, 'precipitation_probability', 0)).toBe(90);
    expect(getWeatherValue(SAMPLE_FORECAST, 'surface_pressure', 0)).toBe(999);
    expect(getWeatherValue(SAMPLE_FORECAST, 'cloud_cover', 1)).toBe(92);
    expect(getWeatherValue(SAMPLE_FORECAST, 'wind_speed_700hPa', 0)).toBe(50);
    expect(getWeatherValue(SAMPLE_FORECAST, 'uv_index', 0)).toBe(8.4);
    expect(getWeatherValue(SAMPLE_FORECAST, 'weather_code', 0)).toBe(95);
    expect(getWeatherValue(SAMPLE_FORECAST, 'aqi', 0, SAMPLE_AQI)).toBe(112);
    expect(getWeatherValue(SAMPLE_FORECAST, 'pm2_5', 0, SAMPLE_AQI)).toBe(38.4);
    expect(getWeatherValue(SAMPLE_FORECAST, 'hours', 0)).toBe(2);
  });

  it('maps WMO weather codes and AQI categories', () => {
    expect(weatherCodeInfo(0).label).toBe('Clear');
    expect(weatherCodeInfo(63).label).toBe('Rain');
    expect(weatherCodeInfo(95).label).toBe('Thunderstorm');
    expect(getAqiCategory(25).label).toBe('Good');
    expect(getAqiCategory(80).label).toBe('Moderate');
    expect(getAqiCategory(112).label).toBe('Sensitive');
    expect(getAqiCategory(180).label).toBe('Unhealthy');
  });

  it('raises severity-tagged alerts for storm, rain, pressure, wind, UV and visibility', () => {
    const alerts = getWeatherAlerts(SAMPLE_FORECAST);
    const kinds = alerts.map((a) => a.kind);
    expect(kinds).toContain('thunderstorm');
    expect(kinds).toContain('rain');
    expect(kinds).toContain('pressure');
    expect(kinds).toContain('wind');
    expect(kinds).toContain('uv');
    expect(kinds).toContain('visibility');
    expect(kinds).not.toContain('heat');
    expect(alerts.find((a) => a.kind === 'thunderstorm')?.severity).toBe('warning');
  });

  it('preserves drift arrow direction downwind and computes distance/bearing', () => {
    const arrow = buildDriftArrow(SAMPLE_FORECAST, 0);
    expect(arrow).not.toBeNull();
    expect(arrow!.windFrom).toBe(120);
    expect(arrow!.bearing).toBe(300);

    // Chennai to Bengaluru is roughly 290 km west.
    const dist = haversineDistanceKm([13.0827, 80.2707], [12.9716, 77.5946]);
    expect(dist).toBeGreaterThan(280);
    expect(dist).toBeLessThan(305);
    const brg = compassBearing([13.0827, 80.2707], [12.9716, 77.5946]);
    expect(brg).toBeGreaterThan(260);
    expect(brg).toBeLessThan(280);
    expect(formatClockTime('2026-12-29T06:28')).toBe('06:28');
  });
});
