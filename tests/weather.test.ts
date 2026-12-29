import { describe, expect, it } from 'vitest';
import {
  buildDriftArrow,
  getWeatherAlerts,
  getWeatherValue,
  INDIA_BOUNDS,
  weatherCodeInfo,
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
  },
  daily: {
    time: ['2026-12-29', '2026-12-30'],
    weather_code: [95, 61],
    temperature_2m_max: [32, 31],
    temperature_2m_min: [25, 24],
    precipitation_sum: [24.5, 6.2],
    precipitation_probability_max: [90, 55],
    wind_speed_10m_max: [45, 26],
  },
};

describe('India SAT weather helpers', () => {
  it('defines India bounds covering mainland, Arabian Sea and Bay of Bengal', () => {
    const [[south, west], [north, east]] = INDIA_BOUNDS;
    expect(south).toBeLessThan(8);
    expect(north).toBeGreaterThan(35);
    expect(west).toBeLessThan(68);
    expect(east).toBeGreaterThan(97);
  });

  it('reads both existing and new hourly weather metrics', () => {
    expect(getWeatherValue(SAMPLE_FORECAST, 'temperature', 0)).toBe(31.4);
    expect(getWeatherValue(SAMPLE_FORECAST, 'apparent_temperature', 0)).toBe(34.2);
    expect(getWeatherValue(SAMPLE_FORECAST, 'precipitation_probability', 0)).toBe(90);
    expect(getWeatherValue(SAMPLE_FORECAST, 'surface_pressure', 0)).toBe(999);
    expect(getWeatherValue(SAMPLE_FORECAST, 'cloud_cover', 1)).toBe(92);
    expect(getWeatherValue(SAMPLE_FORECAST, 'hours', 0)).toBe(2);
  });

  it('maps WMO weather codes to icons and labels', () => {
    expect(weatherCodeInfo(0).label).toBe('Clear');
    expect(weatherCodeInfo(63).label).toBe('Rain');
    expect(weatherCodeInfo(95).label).toBe('Thunderstorm');
  });

  it('raises alerts for heavy rain, low pressure and strong wind', () => {
    const kinds = getWeatherAlerts(SAMPLE_FORECAST).map((a) => a.kind);
    expect(kinds).toContain('rain');
    expect(kinds).toContain('pressure');
    expect(kinds).toContain('wind');
    expect(kinds).not.toContain('heat');
  });

  it('preserves drift arrow direction downwind', () => {
    const arrow = buildDriftArrow(SAMPLE_FORECAST, 0);
    expect(arrow).not.toBeNull();
    expect(arrow!.windFrom).toBe(120);
    expect(arrow!.bearing).toBe(300);
  });
});
