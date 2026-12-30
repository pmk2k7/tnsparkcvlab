import { describe, expect, it } from 'vitest';
import { buildLiveWeatherBrief, classifyRegion, tamilDirection } from '../src/lib/weatherBrief';
import type { WeatherForecast } from '../src/lib/weather';

function makeForecast(overrides: Partial<{
  pressure: number;
  wind700: number;
  dir700From: number;
  rainProb: number;
  cloudCover: number;
  weatherCode: number;
}> = {}): WeatherForecast {
  const pressure = overrides.pressure ?? 1012;
  const wind700 = overrides.wind700 ?? 12;
  const dir700From = overrides.dir700From ?? 45; // wind FROM NE -> blows TOWARD SW
  const rainProb = overrides.rainProb ?? 10;
  const cloudCover = overrides.cloudCover ?? 15;
  const weatherCode = overrides.weatherCode ?? 1;
  return {
    lat: 11.0168,
    lon: 76.9558,
    utcOffsetSeconds: 19800,
    current: {
      time: '2026-12-30T18:00',
      temperature_2m: 28,
      apparent_temperature: 30,
      relative_humidity_2m: 68,
      precipitation: 0,
      surface_pressure: pressure,
      cloud_cover: cloudCover,
      wind_speed_10m: 10,
      wind_direction_10m: dir700From,
      weather_code: weatherCode,
    },
    hourly: {
      time: ['2026-12-30T18:00'],
      cloud_cover: [cloudCover],
      relative_humidity_2m: [68],
      wind_speed_10m: [10],
      wind_direction_10m: [dir700From],
      precipitation: [0],
      wind_speed_700hPa: [wind700],
      wind_direction_700hPa: [dir700From],
      temperature_2m: [28],
      apparent_temperature: [30],
      precipitation_probability: [rainProb],
      surface_pressure: [pressure],
      weather_code: [weatherCode],
      uv_index: [0],
      visibility: [10000],
      dew_point_2m: [21],
    },
    daily: null,
  };
}

describe('dynamic live weather brief', () => {
  it('classifies regions and Tamil compass directions accurately', () => {
    expect(classifyRegion(14.5, 87.5, 'Bay of Bengal')).toBe('bay_of_bengal');
    expect(classifyRegion(15.0, 68.5, 'Arabian Sea')).toBe('arabian_sea');
    expect(classifyRegion(11.0168, 76.9558, 'Coimbatore')).toBe('land');
    expect(tamilDirection(225)).toEqual({ en: 'SW', ta: 'தென்மேற்கு' });
    expect(tamilDirection(90)).toEqual({ en: 'E', ta: 'கிழக்கு' });
  });

  it('reports coastward storm movement over Bay of Bengal when core & low pressure are high', () => {
    const brief = buildLiveWeatherBrief({
      lat: 14.5,
      lon: 87.5,
      locationName: 'Bay of Bengal',
      forecast: makeForecast({ pressure: 994, wind700: 55, dir700From: 90, weatherCode: 95 }),
      satelliteMetrics: {
        centroid: [14.5, 87.5],
        widthKm: 320,
        heightKm: 280,
        coverage: 64,
        stormCorePct: 6.2,
        maxIntensity: 95,
      },
      satelliteTimeLabel: '17:30',
    });

    expect(brief.severity).toBe('severe');
    expect(brief.stormAlert).not.toBeNull();
    expect(brief.movementNote).toContain('தமிழ்நாடு');
    expect(brief.headline).toContain('Bay of Bengal');
    expect(brief.cloudDetail).toContain('Core 6.2%');
  });

  it('reports calm light-cloud status for inland city without storm signals', () => {
    const brief = buildLiveWeatherBrief({
      lat: 11.0168,
      lon: 76.9558,
      locationName: 'Coimbatore',
      forecast: makeForecast({ pressure: 1013, wind700: 10, dir700From: 33 }),
      satelliteMetrics: {
        centroid: [11.0, 77.0],
        widthKm: 120,
        heightKm: 90,
        coverage: 11,
        stormCorePct: 0,
        maxIntensity: 30,
      },
      satelliteTimeLabel: '17:10',
    });

    expect(brief.severity).toBe('light');
    expect(brief.stormAlert).toBeNull();
    expect(brief.headline).toContain('Coimbatore');
    expect(brief.headline).toContain('புயல் அறிகுறி இல்லை');
    expect(brief.movementNote).toContain('தென்மேற்கு');
  });

  it('adapts wording for seaward drift over Bay of Bengal', () => {
    const brief = buildLiveWeatherBrief({
      lat: 14.5,
      lon: 87.5,
      locationName: 'Bay of Bengal',
      forecast: makeForecast({ pressure: 1009, wind700: 25, dir700From: 225 }), // blows NE
    });

    expect(brief.movementTone).toBe('sea');
    expect(brief.movementNote).toContain('விலகிச் செல்லும்');
  });
});
