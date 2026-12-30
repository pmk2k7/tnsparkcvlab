import type { CloudFrameMetrics } from './satellite';
import type { CloudPathInfo } from './mapState';
import { getCloudWind, weatherCodeInfo, type WeatherForecast } from './weather';

export type WeatherSeverity = 'severe' | 'strong' | 'moderate' | 'light' | 'clear';

export type RegionKind = 'bay_of_bengal' | 'arabian_sea' | 'indian_ocean' | 'land';

export type LiveWeatherBrief = {
  placeLabel: string;
  regionKind: RegionKind;
  severity: WeatherSeverity;
  statusLabel: string;
  statusEmoji: string;
  cloudStrengthLabel: string;
  cloudDetail: string;
  windSummary: string;
  movementNote: string;
  pressureNote: string | null;
  stormAlert: string | null;
  headline: string;
  surfaceWind: { speedKmh: number; bearing: number; dirEn: string; dirTa: string } | null;
  steeringWind: {
    speedKmh: number;
    bearing: number;
    dirEn: string;
    dirTa: string;
    level: '700hPa' | '10m';
  } | null;
  movementTone: 'coast' | 'sea' | 'storm' | 'calm';
  dataSourceLabel: string;
};

const DIR_EN = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const DIR_TA = [
  'வடக்கு',
  'வடகிழக்கு',
  'கிழக்கு',
  'தென்கிழக்கு',
  'தெற்கு',
  'தென்மேற்கு',
  'மேற்கு',
  'வடமேற்கு',
] as const;

export function dirIndex(bearing: number): number {
  const norm = ((bearing % 360) + 360) % 360;
  return Math.round(norm / 45) % 8;
}

export function tamilDirection(bearing: number): { en: string; ta: string } {
  const idx = dirIndex(bearing);
  return { en: DIR_EN[idx], ta: DIR_TA[idx] };
}

export function classifyRegion(lat: number, lon: number, locationName?: string | null): RegionKind {
  const lower = (locationName ?? '').toLowerCase();
  if (lower.includes('bay of bengal') || lower.includes('வங்காள')) return 'bay_of_bengal';
  if (lower.includes('arabian sea') || lower.includes('அரபிக்')) return 'arabian_sea';
  if (lat >= 6 && lat <= 22.5 && lon >= 80.5 && lon <= 96) return 'bay_of_bengal';
  if (lat >= 6 && lat <= 23.5 && lon >= 58 && lon <= 73.5) return 'arabian_sea';
  if (lat < 6 && lon >= 55 && lon <= 100) return 'indian_ocean';
  return 'land';
}

function movementForRegion(
  region: RegionKind,
  dirEn: string,
  dirTa: string,
  speedKmh: number,
  sourceText: string,
): { text: string; tone: 'coast' | 'sea' | 'storm' | 'calm' } {
  if (speedKmh < 5) {
    return {
      text: `${sourceText} மிக மெதுவாக (${Math.round(speedKmh)} km/h) உள்ளதால் மேகம் அதே பகுதியில் நீடிக்கும் வாய்ப்பு.`,
      tone: 'calm',
    };
  }

  const dist3h = Math.round(speedKmh * 3);

  if (region === 'bay_of_bengal') {
    if (dirEn === 'W' || dirEn === 'NW' || dirEn === 'SW') {
      return {
        text: `தமிழ்நாடு / ஆந்திரக் கடற்கரை நோக்கி (${dirTa} · ${dirEn}) 3 மணிநேரத்தில் ~${dist3h} கி.மீ நகரும்.`,
        tone: 'coast',
      };
    }
    if (dirEn === 'N') {
      return {
        text: `வடக்குக் கடற்கரை (ஒடிசா / வங்காளம்) நோக்கி 3 மணிநேரத்தில் ~${dist3h} கி.மீ நகரும்.`,
        tone: 'coast',
      };
    }
    if (dirEn === 'E' || dirEn === 'NE') {
      return {
        text: `கடலின் உட்புறம் (${dirTa} · ${dirEn}) நோக்கி விலகிச் செல்லும் (~${dist3h} கி.மீ / 3 மணி).`,
        tone: 'sea',
      };
    }
    return {
      text: `தெற்குக் கடல் பகுதி (${dirTa} · ${dirEn}) நோக்கி ~${dist3h} கி.மீ / 3 மணி நகரும்.`,
      tone: 'sea',
    };
  }

  if (region === 'arabian_sea') {
    if (dirEn === 'E' || dirEn === 'NE' || dirEn === 'SE') {
      return {
        text: `மேற்குக் கடற்கரை (கேரளா / கர்நாடகா / மகாராஷ்டிரா) நோக்கி (${dirTa} · ${dirEn}) ~${dist3h} கி.மீ / 3 மணி நகரும்.`,
        tone: 'coast',
      };
    }
    return {
      text: `ஆழ்கடல் (${dirTa} · ${dirEn}) நோக்கி விலகிச் செல்லும் (~${dist3h} கி.மீ / 3 மணி).`,
      tone: 'sea',
    };
  }

  if (region === 'indian_ocean') {
    if (dirEn === 'N' || dirEn === 'NW' || dirEn === 'NE') {
      return {
        text: `இந்தியக் கடற்கரையை நோக்கி (${dirTa} · ${dirEn}) ~${dist3h} கி.மீ / 3 மணி நகரும்.`,
        tone: 'coast',
      };
    }
    return {
      text: `கடலின் உட்புறம் (${dirTa} · ${dirEn}) நோக்கி ~${dist3h} கி.மீ / 3 மணி நகரும்.`,
      tone: 'sea',
    };
  }

  return {
    text: `${dirTa} (${dirEn}) திசையில் 3 மணிநேரத்தில் ~${dist3h} கி.மீ நகரும்.`,
    tone: speedKmh >= 35 ? 'storm' : 'coast',
  };
}

function describeWindSpeed(speedKmh: number): string {
  if (speedKmh >= 62) return 'புயல் வேகக் காற்று';
  if (speedKmh >= 40) return 'பலத்த காற்று';
  if (speedKmh >= 20) return 'வேகமான காற்று';
  if (speedKmh >= 8) return 'மிதமான காற்று';
  return 'லேசான காற்று';
}

export function buildLiveWeatherBrief(input: {
  lat: number;
  lon: number;
  locationName?: string | null;
  forecast: WeatherForecast | null;
  hour?: number;
  satelliteMetrics?: CloudFrameMetrics | null;
  satelliteTimeLabel?: string | null;
  cloudPath?: CloudPathInfo | null;
}): LiveWeatherBrief {
  const { lat, lon, locationName, forecast, satelliteMetrics, satelliteTimeLabel, cloudPath } =
    input;
  const hour = Math.max(0, Math.round(input.hour ?? 0));
  const placeLabel =
    locationName?.trim() || `${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E`;
  const regionKind = classifyRegion(lat, lon, locationName);

  const current = forecast?.current ?? null;
  const hourly = forecast?.hourly;
  const safeHour = hourly?.time.length ? Math.min(hourly.time.length - 1, hour) : 0;

  const pressure = Number.isFinite(hourly?.surface_pressure?.[safeHour])
    ? hourly!.surface_pressure[safeHour]
    : (current?.surface_pressure ?? NaN);
  const rainProb = Number.isFinite(hourly?.precipitation_probability?.[safeHour])
    ? hourly!.precipitation_probability[safeHour]
    : NaN;
  const cloudCoverForecast = Number.isFinite(hourly?.cloud_cover?.[safeHour])
    ? hourly!.cloud_cover[safeHour]
    : (current?.cloud_cover ?? NaN);
  const wmoCode = Number.isFinite(hourly?.weather_code?.[safeHour])
    ? hourly!.weather_code[safeHour]
    : (current?.weather_code ?? 0);
  const wmo = weatherCodeInfo(wmoCode);

  const s10 = Number.isFinite(hourly?.wind_speed_10m?.[safeHour])
    ? hourly!.wind_speed_10m[safeHour]
    : (current?.wind_speed_10m ?? NaN);
  const d10From = Number.isFinite(hourly?.wind_direction_10m?.[safeHour])
    ? hourly!.wind_direction_10m[safeHour]
    : (current?.wind_direction_10m ?? NaN);
  const surfaceWind =
    Number.isFinite(s10) && Number.isFinite(d10From)
      ? (() => {
          const bearing = ((d10From + 180) % 360 + 360) % 360;
          const dir = tamilDirection(bearing);
          return { speedKmh: Math.round(s10), bearing: Math.round(bearing), dirEn: dir.en, dirTa: dir.ta };
        })()
      : null;

  const upper = forecast ? getCloudWind(forecast, safeHour) : null;
  const steeringWind = upper
    ? (() => {
        const dir = tamilDirection(upper.bearing);
        return {
          speedKmh: Math.round(upper.speedKmh),
          bearing: Math.round(upper.bearing),
          dirEn: dir.en,
          dirTa: dir.ta,
          level: upper.level,
        };
      })()
    : null;

  // Prefer observed satellite cloud motion when available.
  const effectiveSpeed =
    cloudPath?.source === 'observed'
      ? cloudPath.speedKmh
      : (steeringWind?.speedKmh ?? surfaceWind?.speedKmh ?? null);
  const effectiveBearing =
    cloudPath?.source === 'observed'
      ? cloudPath.bearing
      : (steeringWind?.bearing ?? surfaceWind?.bearing ?? null);

  const cov = satelliteMetrics ? satelliteMetrics.coverage : cloudCoverForecast;
  const core = satelliteMetrics?.stormCorePct ?? 0;
  const intensity = satelliteMetrics?.maxIntensity ?? 0;
  const maxWindVal = Math.max(surfaceWind?.speedKmh ?? 0, steeringWind?.speedKmh ?? 0);
  const hasStormCode = wmoCode >= 95;
  const hasLowPressure = Number.isFinite(pressure) && pressure > 0 && pressure < 1002;
  const hasDeepLow = Number.isFinite(pressure) && pressure > 0 && pressure < 996;

  // Determine severity & storm signal dynamically.
  let severity: WeatherSeverity = 'clear';
  let statusEmoji = '☀️';
  let statusLabel = 'தெளிவான வானம்';
  let stormAlert: string | null = null;

  if (core >= 5 || (hasDeepLow && maxWindVal >= 50)) {
    severity = 'severe';
    statusEmoji = '🌀';
    statusLabel = 'தீவிர புயல் அறிகுறி';
    stormAlert = 'தீவிர புயல் / ஆழ்ந்த காற்றழுத்த எச்சரிக்கை (Storm Core மிக அதிகம்)';
  } else if (
    core >= 1.2 ||
    intensity >= 80 ||
    hasStormCode ||
    hasLowPressure ||
    maxWindVal >= 45
  ) {
    severity = 'strong';
    statusEmoji = '⛈️';
    statusLabel = hasStormCode
      ? 'இடி-மின்னல் மழை எச்சரிக்கை'
      : hasLowPressure
        ? 'குறைந்த காற்றழுத்த மண்டலம்'
        : 'வலுவான மேக / புயல் சின்னம்';
    if (hasLowPressure && core >= 1.2) {
      stormAlert = `புயல் சின்னம்: காற்றழுத்தம் ${Math.round(pressure)} hPa · Core ${core.toFixed(1)}%`;
    } else if (hasLowPressure) {
      stormAlert = `குறைந்த காற்றழுத்தம்: ${Math.round(pressure)} hPa`;
    } else if (core >= 1.2) {
      stormAlert = `அடர்த்தியான இடி / புயல் மேக மையம் (Core ${core.toFixed(1)}%)`;
    } else if (hasStormCode) {
      stormAlert = 'இடி-மின்னல் மற்றும் திடீர் மழை வாய்ப்பு';
    } else {
      stormAlert = `பலத்த காற்று எச்சரிக்கை (${Math.round(maxWindVal)} km/h)`;
    }
  } else if (
    (Number.isFinite(cov) && cov >= 35) ||
    intensity >= 50 ||
    (Number.isFinite(rainProb) && rainProb >= 55)
  ) {
    severity = 'moderate';
    statusEmoji = '🌧️';
    statusLabel = 'மிதமான மேகமூட்டம் · மழை வாய்ப்பு';
  } else if ((Number.isFinite(cov) && cov >= 8) || (Number.isFinite(rainProb) && rainProb >= 20)) {
    severity = 'light';
    statusEmoji = '⛅';
    statusLabel = 'லேசான மேகமூட்டம்';
  }

  // Cloud strength detail.
  let cloudStrengthLabel = 'தரவு இல்லை';
  let cloudDetail = '';
  if (satelliteMetrics) {
    if (core >= 1.2) {
      cloudStrengthLabel = 'மிக வலிமையான புயல் / இடி மேகம்';
    } else if (satelliteMetrics.coverage >= 35 || intensity >= 55) {
      cloudStrengthLabel = 'அடர்த்தியான மழை மேகம்';
    } else if (satelliteMetrics.coverage >= 8) {
      cloudStrengthLabel = 'லேசான மேகம்';
    } else {
      cloudStrengthLabel = 'மேகம் மிகக் குறைவு';
    }
    const coreText = core >= 0.1 ? ` · Core ${core.toFixed(1)}%` : '';
    const sizeText =
      satelliteMetrics.widthKm >= 10
        ? ` · ${Math.round(satelliteMetrics.widthKm)}×${Math.round(satelliteMetrics.heightKm)} km`
        : '';
    cloudDetail = `பரவல் ${Math.round(satelliteMetrics.coverage)}%${coreText}${sizeText}${satelliteTimeLabel ? ` (${satelliteTimeLabel} IST)` : ''}`;
  } else if (Number.isFinite(cloudCoverForecast)) {
    cloudStrengthLabel =
      cloudCoverForecast >= 75
        ? 'அடர்த்தியான மேகமூட்டம்'
        : cloudCoverForecast >= 35
          ? 'பகுதி மேகமூட்டம்'
          : cloudCoverForecast >= 10
            ? 'லேசான மேகம்'
            : 'தெளிவான வானம்';
    cloudDetail = `மேகமூட்டம் ${Math.round(cloudCoverForecast)}%${Number.isFinite(rainProb) ? ` · மழை வாய்ப்பு ${Math.round(rainProb)}%` : ''}${wmo.label ? ` · ${wmo.label}` : ''}`;
  }

  // Wind & movement detail.
  let windSummary = 'காற்று தரவு ஏற்றப்படுகிறது…';
  let movementNote = 'காற்று மற்றும் மேக நகர்வைக் கணக்கிடத் தரவு தேவை.';
  let movementTone: 'coast' | 'sea' | 'storm' | 'calm' = 'calm';

  if (effectiveBearing !== null && effectiveSpeed !== null) {
    const dir = tamilDirection(effectiveBearing);
    const speedWord = describeWindSpeed(effectiveSpeed);
    const sourceLabel =
      cloudPath?.source === 'observed'
        ? 'நேரடி செயற்கைக்கோள் நகர்வு'
        : steeringWind?.level === '700hPa'
          ? '700 hPa மேல்நிலை காற்று'
          : '10m தரை காற்று';
    windSummary = `${sourceLabel}: ${speedWord} (${Math.round(effectiveSpeed)} km/h → ${dir.ta} ${dir.en} ${Math.round(effectiveBearing)}°)`;
    const move = movementForRegion(regionKind, dir.en, dir.ta, effectiveSpeed, sourceLabel);
    movementNote = move.text;
    movementTone = severity === 'severe' || severity === 'strong' ? 'storm' : move.tone;
  }

  // Pressure line.
  const pressureNote = Number.isFinite(pressure) && pressure > 0
    ? pressure < 996
      ? `காற்றழுத்தம் ${Math.round(pressure)} hPa (மிகக் குறைவு · புயல்)`
      : pressure < 1002
        ? `காற்றழுத்தம் ${Math.round(pressure)} hPa (குறைந்த காற்றழுத்தம்)`
        : pressure < 1008
          ? `காற்றழுத்தம் ${Math.round(pressure)} hPa (சற்று குறைவு)`
          : `காற்றழுத்தம் ${Math.round(pressure)} hPa (இயல்பு)`
    : null;

  // Dynamic plain-language headline tailored to place + cloud + wind.
  const headParts: string[] = [];
  if (severity === 'severe') {
    headParts.push(`${placeLabel} பகுதியில் தீவிர புயல் சின்னம் தெரிகிறது.`);
  } else if (severity === 'strong') {
    headParts.push(`${placeLabel} பகுதியில் வலுவான மழை/இடி மேகங்கள் காணப்படுகின்றன.`);
  } else if (severity === 'moderate') {
    headParts.push(`${placeLabel} பகுதியில் மழை வாய்ப்புள்ள மேகமூட்டம் உள்ளது.`);
  } else if (severity === 'light') {
    headParts.push(`${placeLabel} பகுதியில் லேசான மேகமூட்டம் மட்டுமே; புயல் அறிகுறி இல்லை.`);
  } else {
    headParts.push(`${placeLabel} பகுதியில் தெளிவான வானம்; புயல் அறிகுறி இல்லை.`);
  }
  if (effectiveBearing !== null && effectiveSpeed !== null) {
    headParts.push(movementNote);
  }

  const dataSourceLabel =
    satelliteMetrics && forecast
      ? 'Himawari-9 + Open-Meteo'
      : satelliteMetrics
        ? 'Himawari-9'
        : forecast
          ? 'Open-Meteo'
          : '—';

  return {
    placeLabel,
    regionKind,
    severity,
    statusLabel,
    statusEmoji,
    cloudStrengthLabel,
    cloudDetail,
    windSummary,
    movementNote,
    pressureNote,
    stormAlert,
    headline: headParts.join(' '),
    surfaceWind,
    steeringWind,
    movementTone,
    dataSourceLabel,
  };
}
