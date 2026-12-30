import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { mapState, type MapLayer } from '../lib/mapState';
import {
  buildDriftArrow,
  compassBearing,
  destination,
  fetchAirQuality,
  fetchWeatherForecast,
  formatClockTime,
  getAqiCategory,
  getCloudWind,
  getWeatherAlerts,
  haversineDistanceKm,
  INDIA_BOUNDS,
  INDIA_PRESETS,
  searchLocation,
  WEATHER_ATTRIBUTION,
  weatherCodeInfo,
  type DriftArrow,
  type GeocodingResult,
  type WeatherForecast,
} from '../lib/weather';
import {
  bearingLabel,
  fetchSatelliteClouds,
  formatSatelliteTime,
  type SatelliteStyle,
} from '../lib/satellite';
import { fetchRainRadar, formatRadarTime, RADAR_ATTRIBUTION } from '../lib/radar';
import { buildLiveWeatherBrief, tamilDirection } from '../lib/weatherBrief';
import { downloadSatMapGif, downloadSatMapPng, type MapExportParams } from '../lib/mapExport';

function formatDayLabel(isoDate: string, index: number): string {
  if (index === 0) return 'Today';
  const parsed = Date.parse(`${isoDate}T00:00:00`);
  if (!Number.isFinite(parsed)) return isoDate;
  return new Date(parsed).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
}

L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const OSM_TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTR = '© OpenStreetMap contributors';
const ESRI_TILES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_ATTR = 'Tiles © Esri';
const TOPO_TILES = 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png';
const TOPO_ATTR = '© OpenTopoMap · SRTM';

const TILE_CONFIG: Record<
  Exclude<MapLayer, 'none'>,
  { url: string; attr: string; className?: string; maxZoom?: number }
> = {
  street: { url: OSM_TILES, attr: OSM_ATTR },
  satellite: { url: ESRI_TILES, attr: ESRI_ATTR },
  topo: { url: TOPO_TILES, attr: TOPO_ATTR, maxZoom: 17 },
  dark: { url: OSM_TILES, attr: OSM_ATTR, className: 'dark-basemap' },
};

const DRAW_COLORS = [
  '#ef4444',
  '#f97316',
  '#facc15',
  '#22c55e',
  '#06b6d4',
  '#3b82f6',
  '#ffffff',
  '#111827',
];

const CLOUD_BASE = 200;

function cloudOpacity(cover: number) {
  if (cover >= 80) return 0.95;
  if (cover >= 50) return 0.85;
  if (cover >= 20) return 0.7;
  return 0.5;
}

function cloudIcon(scale: number, opacity: number) {
  return L.divIcon({
    className: 'cloud-icon',
    html: `<div class="cloud-sprite" style="transform:scale(${scale.toFixed(3)});opacity:${opacity.toFixed(2)}"></div>`,
    iconSize: [CLOUD_BASE, CLOUD_BASE],
    iconAnchor: [CLOUD_BASE / 2, CLOUD_BASE / 2],
  });
}

function windChevronIcon(bearing: number, color: string, size = 18) {
  return L.divIcon({
    className: 'wind-chevron-icon',
    html: `<div style="width:${size}px;height:${size}px;transform:rotate(${Math.round(bearing)}deg);display:grid;place-items:center;">
      <svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M5.5 14.5L12 6.5L18.5 14.5" stroke="rgba(255,255,255,0.9)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M5.5 14.5L12 6.5L18.5 14.5" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function windArrowIcon(bearing: number, color: string, size = 34) {
  return L.divIcon({
    className: 'wind-arrow-icon',
    html: `<div style="width:${size}px;height:${size}px;transform:rotate(${Math.round(bearing)}deg);display:grid;place-items:center;">
      <svg width="${size}" height="${size}" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M16 4V26" stroke="rgba(255,255,255,0.85)" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M16 4L9.5 13H22.5L16 4Z" fill="rgba(255,255,255,0.9)"/>
        <path d="M16 5.5V26" stroke="${color}" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M16 5L11 12.5H21L16 5Z" fill="${color}"/>
      </svg>
    </div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function CompassRose({
  windBearing,
  positionClass,
}: {
  windBearing: number | null;
  positionClass: string;
}) {
  const ticks = Array.from({ length: 16 }, (_, idx) => idx * 22.5);
  return (
    <div
      className={`sat-compass ${positionClass}`}
      aria-label="திசை காட்டி (வடக்கு, கிழக்கு, தெற்கு, மேற்கு)"
      title={
        windBearing !== null
          ? `திசை காட்டி · பச்சை முனை = 700 hPa காற்று (${bearingLabel(windBearing)} ${Math.round(windBearing)}°)`
          : 'திசை காட்டி · N வடக்கு · E கிழக்கு · S தெற்கு · W மேற்கு'
      }
    >
      <svg viewBox="0 0 100 100" className="sat-compass-svg" aria-hidden="true">
        <defs>
          <radialGradient id="satCompassBg" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="rgba(30, 41, 59, 0.92)" />
            <stop offset="100%" stopColor="rgba(15, 23, 42, 0.88)" />
          </radialGradient>
        </defs>
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="url(#satCompassBg)"
          stroke="rgba(248, 250, 252, 0.36)"
          strokeWidth="1.6"
        />
        <circle
          cx="50"
          cy="50"
          r="35"
          fill="none"
          stroke="rgba(148, 163, 184, 0.35)"
          strokeWidth="0.9"
          strokeDasharray="2 3"
        />
        {ticks.map((deg) => {
          const major = deg % 90 === 0;
          const mid = deg % 45 === 0 && !major;
          return (
            <line
              key={deg}
              x1="50"
              y1={major ? '16' : mid ? '18' : '20'}
              x2="50"
              y2="23"
              stroke={major ? 'rgba(248,250,252,0.85)' : 'rgba(148,163,184,0.5)'}
              strokeWidth={major ? '1.6' : '0.9'}
              transform={`rotate(${deg} 50 50)`}
            />
          );
        })}

        {/* 4-point two-tone compass star */}
        {/* North */}
        <polygon points="50,20 45.5,50 50,50" fill="#ef4444" />
        <polygon points="50,20 54.5,50 50,50" fill="#fca5a5" />
        {/* South */}
        <polygon points="50,80 45.5,50 50,50" fill="#64748b" />
        <polygon points="50,80 54.5,50 50,50" fill="#e2e8f0" />
        {/* East */}
        <polygon points="80,50 50,45.5 50,50" fill="#cbd5e1" />
        <polygon points="80,50 50,54.5 50,50" fill="#475569" />
        {/* West */}
        <polygon points="20,50 50,45.5 50,50" fill="#475569" />
        <polygon points="20,50 50,54.5 50,50" fill="#cbd5e1" />

        {/* Live 700hPa steering wind bearing heading bug on outer bezel */}
        {windBearing !== null && (
          <g transform={`rotate(${Math.round(windBearing)} 50 50)`}>
            <polygon points="50,0.5 45.8,8.5 54.2,8.5" fill="#22c55e" stroke="#fff" strokeWidth="0.9" />
          </g>
        )}

        {/* Center cap */}
        <circle cx="50" cy="50" r="3.4" fill="#f8fafc" stroke="#0f172a" strokeWidth="1.2" />

        {/* Clear 4 cardinal direction labels (EN + Tamil) */}
        <text x="50" y="14.5" textAnchor="middle" className="compass-lbl compass-n">
          N · வ
        </text>
        <text x="50" y="92" textAnchor="middle" className="compass-lbl">
          S · தெ
        </text>
        <text x="88" y="49.5" textAnchor="middle" className="compass-lbl">
          E
        </text>
        <text x="88" y="58" textAnchor="middle" className="compass-lbl-ta">
          கி
        </text>
        <text x="12" y="49.5" textAnchor="middle" className="compass-lbl">
          W
        </text>
        <text x="12" y="58" textAnchor="middle" className="compass-lbl-ta">
          மே
        </text>
      </svg>
    </div>
  );
}

type ForecastTab = 'today' | 'week' | 'compare';
type PlayerMode = 'clouds' | 'radar';

type PinWeatherSummary = {
  temp?: number;
  rainProb?: number;
  wind?: number;
  code?: number;
  loading?: boolean;
  error?: boolean;
};

function HourlySparkline({ forecast }: { forecast: WeatherForecast }) {
  const h = forecast.hourly;
  const count = Math.min(24, h.time.length);
  if (count < 2) return null;

  const temps = h.temperature_2m.slice(0, count).map((v) => (Number.isFinite(v) ? v : 0));
  const probs = h.precipitation_probability
    .slice(0, count)
    .map((v) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0));
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const spanT = Math.max(1, maxT - minT);

  const w = 320;
  const ch = 64;
  const padX = 12;
  const padTop = 14;
  const padBot = 16;
  const innerW = w - padX * 2;
  const innerH = ch - padTop - padBot;

  const xAt = (i: number) => padX + (i / (count - 1)) * innerW;
  const yAt = (t: number) => padTop + (1 - (t - minT) / spanT) * innerH;

  const linePath = temps
    .map((t, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(t).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${xAt(count - 1).toFixed(1)},${ch - padBot} L${xAt(0).toFixed(1)},${ch - padBot} Z`;

  const labelIndices = [0, 6, 12, 18, count - 1].filter((v, idx, arr) => arr.indexOf(v) === idx);

  return (
    <div className="forecast-spark">
      <div className="forecast-spark-head">
        <span>Next 24h temperature &amp; rain %</span>
        <span>
          {Math.round(minT)}°–{Math.round(maxT)}°C
        </span>
      </div>
      <svg viewBox={`0 0 ${w} ${ch}`} className="forecast-spark-svg" aria-label="24 hour forecast chart">
        {probs.map((p, i) => {
          const barH = (p / 100) * (innerH * 0.85);
          if (barH < 1) return null;
          return (
            <rect
              key={`p-${i}`}
              x={xAt(i) - 3}
              y={ch - padBot - barH}
              width={6}
              height={barH}
              rx={1.5}
              fill="rgba(37, 99, 235, 0.28)"
            />
          );
        })}
        <path d={areaPath} fill="rgba(234, 88, 12, 0.1)" />
        <path d={linePath} fill="none" stroke="#ea580c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {labelIndices.map((idx) => (
          <g key={`lbl-${idx}`}>
            <circle cx={xAt(idx)} cy={yAt(temps[idx])} r={2.4} fill="#ea580c" />
            <text
              x={xAt(idx)}
              y={yAt(temps[idx]) - 4.5}
              textAnchor={idx === 0 ? 'start' : idx === count - 1 ? 'end' : 'middle'}
              fontSize="7.5"
              fontWeight="700"
              fill="#1e293b"
            >
              {Math.round(temps[idx])}°
            </text>
            <text
              x={xAt(idx)}
              y={ch - 3.5}
              textAnchor={idx === 0 ? 'start' : idx === count - 1 ? 'end' : 'middle'}
              fontSize="7"
              fill="#64748b"
            >
              {formatClockTime(h.time[idx])}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function MapPane({
  fullscreen = false,
  className = '',
  variant = 'processing',
}: {
  fullscreen?: boolean;
  className?: string;
  variant?: 'original' | 'processing';
}) {
  const version = useSyncExternalStore(mapState.subscribe, mapState.getVersion);
  const isOriginal = variant === 'original';
  // Snapshot reactive singleton fields once per render so React effect deps stay exact.
  const snapLat = mapState.lat;
  const snapLon = mapState.lon;
  const snapZoom = mapState.zoom;
  const snapLocationName = mapState.locationName;
  const snapLayer = mapState.layer;
  const snapMarkers = mapState.markers;
  const snapCloudUrl = mapState.cloudDataUrl;
  const snapCloudBounds = mapState.cloudBounds;
  const snapOpacity = mapState.opacity;
  const snapCloudCover = mapState.cloudCover;
  const snapCloudAnim = mapState.cloudAnimation;
  const snapCloudPath = mapState.cloudPath;
  const snapForecast = mapState.forecast;
  const snapSelectedHour = mapState.selectedHour;
  const snapWindOverlay = mapState.windOverlay;
  const snapWindFlow = mapState.windFlow;
  const snapPaused = mapState.paused;
  const snapMeasurePoints = mapState.measurePoints;
  const snapDrawMode = mapState.drawMode;
  const snapDrawColor = mapState.drawColor;
  const snapDrawings = mapState.drawings;
  const snapSatClouds = mapState.satelliteClouds;
  const snapSatFrame = mapState.satelliteFrame;
  const snapSatOpacity = mapState.satelliteOpacity;
  const snapSatRunId = mapState.satelliteAnimation?.runId ?? 0;
  const snapRadarData = mapState.radarData;
  const snapRadarFrame = mapState.radarFrame;
  const snapRadarOpacity = mapState.radarOpacity;
  const snapRadarRunId = mapState.radarAnimation?.runId ?? 0;
  const snapFitReq = mapState.fitBoundsRequest;
  const snapViewSeq = mapState.viewSeq;
  const snapPins = mapState.pinnedLocations;
  void version;
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const lastTileLayerRef = useRef<MapLayer | null>(null);
  const cloudRef = useRef<L.ImageOverlay | null>(null);
  const lastCloudUrlRef = useRef<string | null>(null);
  const lastCloudOpacityRef = useRef<number>(-1);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const lastRadarUrlRef = useRef<string | null>(null);
  const lastRadarOpacityRef = useRef<number>(-1);
  const markerRef = useRef<L.LayerGroup | null>(null);
  const lastMarkersRef = useRef(mapState.markers);
  const coverRef = useRef<L.LayerGroup | null>(null);
  const animRef = useRef<L.LayerGroup | null>(null);
  const cloudPathRef = useRef<L.LayerGroup | null>(null);
  const windRef = useRef<L.LayerGroup | null>(null);
  const windFlowRef = useRef<L.LayerGroup | null>(null);
  const measureRef = useRef<L.LayerGroup | null>(null);
  const drawRef = useRef<L.LayerGroup | null>(null);
  const activeStrokeRef = useRef<L.Polyline | null>(null);
  const activeStrokePtsRef = useRef<Array<[number, number]>>([]);
  const activeStrokeLastPxRef = useRef<[number, number] | null>(null);
  const satelliteRef = useRef<L.LayerGroup | null>(null);
  const satelliteImageRef = useRef<L.ImageOverlay | null>(null);
  const satelliteTagRef = useRef<L.Marker | null>(null);
  const pickPinRef = useRef<L.CircleMarker | null>(null);
  const lastFitIdRef = useRef(0);
  const lastViewSeqRef = useRef(-1);
  const weatherAbortRef = useRef<AbortController | null>(null);
  const satAbortRef = useRef<AbortController | null>(null);
  const radarAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showForecast, setShowForecast] = useState(false);
  const [forecastTab, setForecastTab] = useState<ForecastTab>('today');
  const [playerMode, setPlayerMode] = useState<PlayerMode>('clouds');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [satBusy, setSatBusy] = useState(false);
  const [satNote, setSatNote] = useState<string | null>(null);
  const [uiNote, setUiNote] = useState<string | null>(null);
  const [windInfoOpen, setWindInfoOpen] = useState(true);
  const [flowZoom, setFlowZoom] = useState(mapState.zoom);
  const [savingImage, setSavingImage] = useState(false);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    lat: number;
    lon: number;
  } | null>(null);
  const [pinSummaries, setPinSummaries] = useState<Record<string, PinWeatherSummary>>({});

  const loadForecastFor = useCallback(
    async (lat: number, lon: number, label: string | null, zoom?: number) => {
      if (isOriginal) return;
      weatherAbortRef.current?.abort();
      const controller = new AbortController();
      weatherAbortRef.current = controller;
      setUiNote(null);
      setShowForecast(true);
      mapState.setLocation(lat, lon, label, zoom);
      mapState.setWeatherStatus('loading');
      mapState.setAqiStatus('loading');

      const weatherPromise = fetchWeatherForecast(lat, lon, controller.signal);
      const aqiPromise = fetchAirQuality(lat, lon, controller.signal).catch(() => null);

      try {
        const forecast = await weatherPromise;
        if (controller.signal.aborted) return;
        mapState.setForecast(forecast);
      } catch (error) {
        if (controller.signal.aborted) return;
        const msg = error instanceof Error ? error.message : String(error);
        mapState.setWeatherStatus('error', msg);
      }

      const aqi = await aqiPromise;
      if (!controller.signal.aborted) {
        mapState.setAirQuality(aqi);
      }
    },
    [isOriginal],
  );

  const loadSatelliteLayer = useCallback(
    async (styleOverride?: SatelliteStyle, preserveAutoPlay = true) => {
      if (isOriginal) return;
      const map = mapRef.current;
      const bounds = map
        ? ([
            [map.getBounds().getSouth(), map.getBounds().getWest()],
            [map.getBounds().getNorth(), map.getBounds().getEast()],
          ] as [[number, number], [number, number]])
        : (mapState.bounds ?? INDIA_BOUNDS);
      const style = styleOverride ?? mapState.satelliteStyle;
      satAbortRef.current?.abort();
      const controller = new AbortController();
      satAbortRef.current = controller;
      setSatBusy(true);
      setSatNote(null);
      setPlayerMode('clouds');
      try {
        const set = await fetchSatelliteClouds(
          bounds,
          { hours: 3, stepMinutes: 30, style },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        mapState.clearCloudCover();
        mapState.clearCloudAnimation();
        mapState.setSatelliteStyle(style);
        mapState.setSatelliteClouds(set, set.frames.length - 1);
        if (preserveAutoPlay && set.frames.length >= 2) {
          mapState.setSatelliteFrame(0);
          mapState.startSatelliteAnimation(650);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setSatNote(error instanceof Error ? error.message : 'Satellite unavailable.');
      } finally {
        if (!controller.signal.aborted) setSatBusy(false);
      }
    },
    [isOriginal],
  );

  const handleToggleSatellite = useCallback(() => {
    if (mapState.satelliteClouds) {
      satAbortRef.current?.abort();
      mapState.clearSatelliteClouds();
      setSatNote(null);
      if (mapState.radarData) setPlayerMode('radar');
      return;
    }
    void loadSatelliteLayer();
  }, [loadSatelliteLayer]);

  const handleToggleRadar = useCallback(async () => {
    if (isOriginal) return;
    if (mapState.radarData) {
      radarAbortRef.current?.abort();
      mapState.clearRadar();
      if (mapState.satelliteClouds) setPlayerMode('clouds');
      return;
    }
    radarAbortRef.current?.abort();
    const controller = new AbortController();
    radarAbortRef.current = controller;
    mapState.setRadarStatus('loading');
    setPlayerMode('radar');
    try {
      const data = await fetchRainRadar(controller.signal);
      if (controller.signal.aborted) return;
      mapState.setRadarData(data, 0);
      if (data.frames.length >= 2) mapState.startRadarAnimation(550);
    } catch (error) {
      if (controller.signal.aborted) return;
      mapState.setRadarStatus(
        'error',
        error instanceof Error ? error.message : 'Radar unavailable.',
      );
    }
  }, [isOriginal]);

  const handleToggleWind = useCallback(() => {
    const next = !mapState.windOverlay;
    mapState.setWindOverlay(next);
    if (next && !mapState.forecast && mapState.weatherStatus !== 'loading') {
      void loadForecastFor(
        mapState.lat,
        mapState.lon,
        mapState.locationName ?? `${mapState.lat.toFixed(2)}°N, ${mapState.lon.toFixed(2)}°E`,
      );
    }
  }, [loadForecastFor]);

  const handleToggleWindFlow = useCallback(() => {
    const next = !mapState.windFlow;
    mapState.setWindFlow(next);
    if (next && !mapState.forecast && mapState.weatherStatus !== 'loading') {
      void loadForecastFor(
        mapState.lat,
        mapState.lon,
        mapState.locationName ?? `${mapState.lat.toFixed(2)}°N, ${mapState.lon.toFixed(2)}°E`,
      );
    }
  }, [loadForecastFor]);

  useEffect(() => {
    if (isOriginal) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearching(true);
      try {
        const hits = await searchLocation(trimmed, controller.signal);
        if (!controller.signal.aborted) setResults(hits);
      } catch {
        if (!controller.signal.aborted) setResults([]);
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [query, isOriginal]);

  // Fetch lightweight comparison weather whenever user opens the Compare tab.
  useEffect(() => {
    if (isOriginal || !showForecast || forecastTab !== 'compare') return;
    if (!snapPins.length) return;
    let cancelled = false;

    for (const pin of snapPins) {
      if (pinSummaries[pin.id]?.temp !== undefined || pinSummaries[pin.id]?.loading) continue;
      setPinSummaries((prev) => ({ ...prev, [pin.id]: { loading: true } }));
      fetchWeatherForecast(pin.lat, pin.lon)
        .then((fc) => {
          if (cancelled) return;
          setPinSummaries((prev) => ({
            ...prev,
            [pin.id]: {
              temp: fc.current?.temperature_2m ?? fc.hourly.temperature_2m[0],
              rainProb: fc.hourly.precipitation_probability[0],
              wind: fc.current?.wind_speed_10m ?? fc.hourly.wind_speed_10m[0],
              code: fc.current?.weather_code ?? fc.hourly.weather_code[0],
            },
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setPinSummaries((prev) => ({ ...prev, [pin.id]: { error: true } }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [forecastTab, showForecast, isOriginal, snapPins, pinSummaries]);

  useEffect(() => {
    return () => {
      weatherAbortRef.current?.abort();
      satAbortRef.current?.abort();
      radarAbortRef.current?.abort();
      searchAbortRef.current?.abort();
    };
  }, []);

  // Create Leaflet map instance once.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || mapRef.current) return;

    const map = L.map(host, {
      center: [mapState.lat, mapState.lon],
      zoom: mapState.zoom,
      zoomControl: true,
    });
    mapRef.current = map;
    map.createPane('satelliteClouds');
    const satellitePane = map.getPane('satelliteClouds');
    if (satellitePane) satellitePane.style.zIndex = '340';
    map.createPane('rainRadar');
    const radarPane = map.getPane('rainRadar');
    if (radarPane) radarPane.style.zIndex = '360';
    map.createPane('cloudPath');
    const cloudPathPane = map.getPane('cloudPath');
    if (cloudPathPane) cloudPathPane.style.zIndex = '420';
    map.createPane('windFlow');
    const windFlowPane = map.getPane('windFlow');
    if (windFlowPane) windFlowPane.style.zIndex = '425';
    map.createPane('windVectors');
    const windPane = map.getPane('windVectors');
    if (windPane) windPane.style.zIndex = '430';
    map.createPane('measurePane');
    const measurePane = map.getPane('measurePane');
    if (measurePane) measurePane.style.zIndex = '460';
    map.createPane('drawPane');
    const drawPane = map.getPane('drawPane');
    if (drawPane) drawPane.style.zIndex = '470';

    markerRef.current = L.layerGroup().addTo(map);
    coverRef.current = L.layerGroup().addTo(map);
    animRef.current = L.layerGroup().addTo(map);
    cloudPathRef.current = L.layerGroup().addTo(map);
    windFlowRef.current = L.layerGroup().addTo(map);
    windRef.current = L.layerGroup().addTo(map);
    measureRef.current = L.layerGroup().addTo(map);
    drawRef.current = L.layerGroup().addTo(map);

    const syncBounds = () => {
      const b = map.getBounds();
      const c = map.getCenter();
      const z = map.getZoom();
      setFlowZoom(z);
      mapState.syncViewport(c.lat, c.lng, z, [
        [b.getSouth(), b.getWest()],
        [b.getNorth(), b.getEast()],
      ]);
    };
    const onMapClick = (event: L.LeafletMouseEvent) => {
      setCtxMenu(null);
      if (isOriginal || mapState.drawMode || mapState.paused) return;
      const { lat, lng } = event.latlng;
      if (mapState.measureMode) {
        mapState.addMeasurePoint(lat, lng);
        return;
      }
      const label = `${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E`;
      setShowSuggestions(false);
      void loadForecastFor(lat, lng, label);
    };
    map.on('moveend zoomend', syncBounds);
    map.on('click', onMapClick);
    syncBounds();
    lastViewSeqRef.current = mapState.viewSeq;

    return () => {
      map.off('moveend zoomend', syncBounds);
      map.off('click', onMapClick);
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      lastTileLayerRef.current = null;
      cloudRef.current = null;
      lastCloudUrlRef.current = null;
      radarLayerRef.current = null;
      lastRadarUrlRef.current = null;
      markerRef.current = null;
      coverRef.current = null;
      animRef.current = null;
      cloudPathRef.current = null;
      windFlowRef.current = null;
      windRef.current = null;
      measureRef.current = null;
      drawRef.current = null;
      activeStrokeRef.current = null;
      activeStrokePtsRef.current = [];
      satelliteRef.current = null;
      satelliteImageRef.current = null;
      satelliteTagRef.current = null;
      pickPinRef.current = null;
    };
  }, [isOriginal, loadForecastFor]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const id = window.requestAnimationFrame(() => map.invalidateSize());
    return () => window.cancelAnimationFrame(id);
  }, [fullscreen]);

  // Only move camera when fitBoundsRequest or explicit viewSeq changes.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (snapFitReq && snapFitReq.id !== lastFitIdRef.current) {
      lastFitIdRef.current = snapFitReq.id;
      lastViewSeqRef.current = snapViewSeq;
      map.fitBounds(snapFitReq.bounds as L.LatLngBoundsExpression, {
        padding: [16, 16],
        animate: false,
      });
      return;
    }

    if (snapViewSeq !== lastViewSeqRef.current) {
      lastViewSeqRef.current = snapViewSeq;
      const target = L.latLng(snapLat, snapLon);
      map.setView(target, snapZoom, { animate: false });
    }
  }, [snapFitReq, snapViewSeq, snapLat, snapLon, snapZoom]);

  // Active target pin.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isOriginal) return;
    if (pickPinRef.current) {
      map.removeLayer(pickPinRef.current);
      pickPinRef.current = null;
    }
    if (snapLocationName) {
      pickPinRef.current = L.circleMarker([snapLat, snapLon], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: '#2563eb',
        fillOpacity: 0.95,
      })
        .bindTooltip(snapLocationName, { permanent: false })
        .addTo(map);
    }
  }, [snapLat, snapLon, snapLocationName, isOriginal]);

  // Tile layer — only rebuild when `layer` actually changes (zero flicker!).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const layer: MapLayer = isOriginal ? 'street' : snapLayer;
    if (lastTileLayerRef.current === layer) return;
    lastTileLayerRef.current = layer;

    if (tileRef.current) {
      map.removeLayer(tileRef.current);
      tileRef.current = null;
    }
    if (layer !== 'none') {
      const cfg = TILE_CONFIG[layer];
      tileRef.current = L.tileLayer(cfg.url, {
        attribution: cfg.attr,
        className: cfg.className,
        crossOrigin: 'anonymous',
        ...(cfg.maxZoom ? { maxZoom: cfg.maxZoom } : {}),
      }).addTo(map);
    }
  }, [snapLayer, isOriginal]);

  // Markers — only rebuild when reference changes.
  useEffect(() => {
    const group = markerRef.current;
    if (!group) return;
    if (lastMarkersRef.current === snapMarkers && group.getLayers().length > 0) return;
    lastMarkersRef.current = snapMarkers;

    group.clearLayers();
    for (const marker of snapMarkers) {
      L.marker([marker.lat, marker.lon])
        .bindTooltip(marker.label, { permanent: false })
        .addTo(group);
    }
  }, [snapMarkers]);

  // Processed stage cloud overlay.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const url = isOriginal ? null : snapCloudUrl;
    const opacity = snapOpacity / 100;

    if (!url || !snapCloudBounds) {
      if (cloudRef.current) {
        map.removeLayer(cloudRef.current);
        cloudRef.current = null;
        lastCloudUrlRef.current = null;
      }
      return;
    }

    if (lastCloudUrlRef.current === url && cloudRef.current) {
      if (lastCloudOpacityRef.current !== opacity) {
        cloudRef.current.setOpacity(opacity);
        lastCloudOpacityRef.current = opacity;
      }
      return;
    }

    if (cloudRef.current) map.removeLayer(cloudRef.current);
    cloudRef.current = L.imageOverlay(url, snapCloudBounds as L.LatLngBoundsExpression, {
      opacity,
    }).addTo(map);
    lastCloudUrlRef.current = url;
    lastCloudOpacityRef.current = opacity;
  }, [snapCloudUrl, snapCloudBounds, snapOpacity, isOriginal]);

  // Live RainViewer radar tile overlay.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const radar = isOriginal ? null : snapRadarData;
    const frame = radar?.frames[Math.min(radar.frames.length - 1, Math.max(0, snapRadarFrame))];
    const url = frame?.tileUrl ?? null;
    const opacity = snapRadarOpacity / 100;

    if (!url) {
      if (radarLayerRef.current) {
        map.removeLayer(radarLayerRef.current);
        radarLayerRef.current = null;
        lastRadarUrlRef.current = null;
      }
      return;
    }

    if (lastRadarUrlRef.current === url && radarLayerRef.current) {
      if (lastRadarOpacityRef.current !== opacity) {
        radarLayerRef.current.setOpacity(opacity);
        lastRadarOpacityRef.current = opacity;
      }
      return;
    }

    if (radarLayerRef.current) {
      radarLayerRef.current.setUrl(url);
      radarLayerRef.current.setOpacity(opacity);
    } else {
      radarLayerRef.current = L.tileLayer(url, {
        pane: 'rainRadar',
        opacity,
        maxNativeZoom: 7,
        maxZoom: 19,
        crossOrigin: 'anonymous',
        attribution: RADAR_ATTRIBUTION,
      }).addTo(map);
    }
    lastRadarUrlRef.current = url;
    lastRadarOpacityRef.current = opacity;
  }, [snapRadarData, snapRadarFrame, snapRadarOpacity, isOriginal]);

  // Radar animation loop.
  useEffect(() => {
    if (!snapRadarRunId || !snapRadarData || snapRadarData.frames.length < 2 || isOriginal) return;
    const anim = mapState.radarAnimation;
    if (!anim) return;

    let index = mapState.radarFrame;
    const timer = window.setInterval(() => {
      index = (index + 1) % snapRadarData.frames.length;
      mapState.setRadarFrame(index);
    }, anim.frameMs);

    return () => window.clearInterval(timer);
  }, [snapRadarRunId, snapRadarData, isOriginal]);

  // Model cloud cover patch.
  useEffect(() => {
    const map = mapRef.current;
    const group = coverRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (map.hasLayer(group)) map.removeLayer(group);
    if (isOriginal || !snapCloudCover) return;

    const time = snapForecast?.hourly.time[snapCloudCover.hour] ?? `hour ${snapCloudCover.hour}`;
    const size = map.getSize();
    const radius = Math.min(
      Math.max(24, Math.min(size.x, size.y) * 0.24),
      24 + snapCloudCover.cover * 0.5,
    );
    L.marker(L.latLng(snapLat, snapLon), {
      icon: cloudIcon(radius / (CLOUD_BASE * 0.4), cloudOpacity(snapCloudCover.cover)),
    })
      .bindTooltip(
        [
          `<b>${time}</b>`,
          `Cloud cover ${Math.round(snapCloudCover.cover)}%`,
          'Modelled value, not a satellite image.',
          `<span style="opacity:.7">${WEATHER_ATTRIBUTION}</span>`,
        ].join('<br>'),
        { sticky: true },
      )
      .addTo(group);

    group.addTo(map);
  }, [snapCloudCover, snapLat, snapLon, snapForecast, isOriginal]);

  // Forecast cloud drift animation.
  useEffect(() => {
    const map = mapRef.current;
    const group = animRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (map.hasLayer(group)) map.removeLayer(group);
    if (isOriginal) return;

    const config = mapState.cloudAnimation;
    const forecast = mapState.forecast;
    if (!config || !forecast || forecast.hourly.time.length < 3) return;

    const total = forecast.hourly.time.length;
    const start = Math.max(0, Math.min(total - 3, Math.round(config.startHour)));
    const count = Math.max(3, Math.min(total - start, Math.round(config.hours)));
    const frames: DriftArrow[] = [];
    for (let i = 0; i < count; i += 1) {
      const frame = buildDriftArrow(forecast, start + i);
      if (!frame) break;
      frames.push(frame);
    }
    if (frames.length < 3) return;

    const size = map.getSize();
    const maxTravel = Math.max(34, Math.min(size.x, size.y) * 0.24);
    const maxRadius = Math.max(22, Math.min(size.x, size.y) * 0.22);
    const rawSteps = frames
      .slice(0, -1)
      .map((frame) => Math.max(2.5, Math.min(16, 2 + frame.windSpeed * 0.45)));
    const rawTotal = rawSteps.reduce((sum, step) => sum + step, 0);
    const scale = rawTotal > maxTravel ? maxTravel / rawTotal : 1;

    const cum: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
    for (let i = 1; i < frames.length; i += 1) {
      const step = rawSteps[i - 1] * scale;
      const rad = (frames[i - 1].bearing * Math.PI) / 180;
      const prev = cum[i - 1];
      cum.push({ x: prev.x + Math.sin(rad) * step, y: prev.y - Math.cos(rad) * step });
    }

    const origin = L.latLng(forecast.lat, forecast.lon);
    const at = (base: L.Point, point: { x: number; y: number }) =>
      map.layerPointToLatLng(base.add(L.point(point.x, point.y)));

    const trail = L.polyline([], {
      color: '#0EA5E9',
      weight: 1.6,
      opacity: 0.5,
      dashArray: '3 7',
      lineCap: 'round',
    }).addTo(group);

    const ghosts = [0, 1, 2].map(() =>
      L.marker([forecast.lat, forecast.lon], {
        interactive: false,
        icon: cloudIcon(0.4, 0.2),
      }).addTo(group),
    );

    const main = L.marker([forecast.lat, forecast.lon], {
      icon: cloudIcon(0.6, 0.8),
    }).addTo(group);
    main.bindTooltip('', { sticky: true });

    const tag = L.marker([forecast.lat, forecast.lon], {
      interactive: false,
      icon: L.divIcon({ className: 'cloud-tag', html: '<span></span>', iconSize: [0, 0] }),
    }).addTo(group);

    const setSprite = (marker: L.Marker, radius: number, opacity: number) => {
      const el = marker.getElement()?.querySelector('.cloud-sprite') as HTMLElement | null;
      if (!el) return;
      el.style.transform = `scale(${(radius / (CLOUD_BASE * 0.4)).toFixed(3)})`;
      el.style.opacity = opacity.toFixed(2);
    };

    group.addTo(map);
    const span = frames.length - 1;
    const frameMs = Math.max(180, config.frameMs);
    const started = performance.now();
    let lastHour = -1;
    let raf = 0;

    const sampleAt = (hourValue: number) => {
      const clamped = Math.max(0, Math.min(span, hourValue));
      const baseIndex = Math.min(span - 1, Math.floor(clamped));
      const frac = clamped - baseIndex;
      const p0 = cum[baseIndex];
      const p1 = cum[baseIndex + 1];
      return {
        x: p0.x + (p1.x - p0.x) * frac,
        y: p0.y + (p1.y - p0.y) * frac,
        cover:
          frames[baseIndex].cloudCover +
          (frames[baseIndex + 1].cloudCover - frames[baseIndex].cloudCover) * frac,
        hour: Math.round(clamped),
      };
    };

    const draw = (now: number) => {
      const elapsed = Math.max(0, now - started) / frameMs;
      const hourValue = Math.min(span, elapsed);
      const sample = sampleAt(hourValue);
      const base = map.latLngToLayerPoint(origin);
      const centreLatLng = at(base, sample);

      const trailPoints: L.LatLng[] = [at(base, cum[0])];
      for (let i = 1; i <= Math.floor(hourValue); i += 1) trailPoints.push(at(base, cum[i]));
      trailPoints.push(centreLatLng);
      trail.setLatLngs(trailPoints);

      const radius = Math.min(maxRadius, 16 + sample.cover * 0.4);
      main.setLatLng(centreLatLng);
      setSprite(main, radius, cloudOpacity(sample.cover));

      ghosts.forEach((ghost, index) => {
        const ghostSample = sampleAt(Math.max(0, hourValue - (index + 1)));
        ghost.setLatLng(at(base, ghostSample));
        setSprite(
          ghost,
          Math.min(maxRadius, 16 + ghostSample.cover * 0.4),
          Math.max(0.06, cloudOpacity(ghostSample.cover) * (0.4 - index * 0.1)),
        );
      });

      tag.setLatLng(centreLatLng);
      if (sample.hour !== lastHour) {
        lastHour = sample.hour;
        const frame = frames[Math.min(frames.length - 1, sample.hour)];
        const label = tag.getElement()?.querySelector('span');
        if (label) label.textContent = `Cloud ${Math.round(frame.cloudCover)}%`;
        main.setTooltipContent(
          [
            `<b>${frame.time}</b>`,
            `Cloud cover ${Math.round(frame.cloudCover)}%`,
            `Drift ${Math.round(frame.bearing)}° · ${frame.windSpeed.toFixed(1)} km/h`,
            'Modelled drift, not a satellite image.',
            `<span style="opacity:.7">${WEATHER_ATTRIBUTION}</span>`,
          ].join('<br>'),
        );
      }

      group.addTo(map);
      if (elapsed < span) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [snapCloudAnim, snapForecast, isOriginal]);

  // Predicted cloud path.
  useEffect(() => {
    const map = mapRef.current;
    const group = cloudPathRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (map.hasLayer(group)) map.removeLayer(group);
    if (isOriginal) return;

    const path = mapState.cloudPath;
    if (!path || !path.points.length) return;

    const sourceColor = path.source === 'observed' ? '#16A34A' : '#0284C7';
    const sourceLabel =
      path.source === 'observed' ? 'Observed satellite motion' : 'Forecast wind (700 hPa/10 m)';
    const start: L.LatLngExpression = [mapState.lat, mapState.lon];
    const latlngs: L.LatLngExpression[] = [
      start,
      ...path.points.map((p) => [p.lat, p.lon] as L.LatLngExpression),
    ];

    L.polyline(latlngs, {
      color: '#FFFFFF',
      weight: 7,
      opacity: 0.75,
      dashArray: '8 10',
      lineCap: 'round',
      pane: 'cloudPath',
    }).addTo(group);
    L.polyline(latlngs, {
      color: sourceColor,
      weight: 4,
      opacity: 0.95,
      dashArray: '8 10',
      lineCap: 'round',
      pane: 'cloudPath',
    })
      .bindTooltip(
        [
          `<b>Cloud path · ${path.source}</b>`,
          `${bearingLabel(path.bearing)} ${Math.round(path.bearing)}° · ${path.speedKmh.toFixed(1)} km/h`,
          sourceLabel,
        ].join('<br>'),
        { sticky: true },
      )
      .addTo(group);

    path.points.forEach((point, index) => {
      const ll = L.latLng(point.lat, point.lon);
      const rad = (point.bearing * Math.PI) / 180;
      const p = map.latLngToLayerPoint(ll);
      const center = p.clone().add(L.point(Math.sin(rad) * 10, -Math.cos(rad) * 10));
      const tip = center.clone().add(L.point(Math.sin(rad) * 12, -Math.cos(rad) * 12));
      const back = center.clone().add(L.point(-Math.sin(rad) * 7, Math.cos(rad) * 7));
      const left = back.clone().add(L.point(-Math.cos(rad) * 7, -Math.sin(rad) * 7));
      const right = back.clone().add(L.point(Math.cos(rad) * 7, Math.sin(rad) * 7));
      L.polygon(
        [map.layerPointToLatLng(tip), map.layerPointToLatLng(left), map.layerPointToLatLng(right)],
        {
          color: '#FFFFFF',
          weight: 1.5,
          fillColor: sourceColor,
          fillOpacity: 0.95,
          opacity: 0.95,
          pane: 'cloudPath',
          interactive: false,
        },
      ).addTo(group);

      L.circleMarker(ll, {
        radius: index === path.points.length - 1 ? 5 : 4,
        color: '#FFFFFF',
        weight: 2,
        fillColor: sourceColor,
        fillOpacity: 1,
        pane: 'cloudPath',
      }).addTo(group);

      L.marker(ll, {
        interactive: false,
        pane: 'cloudPath',
        icon: L.divIcon({
          className: 'cloud-path-chip-icon',
          html: `<span class="cloud-path-chip">${point.timeLabel} · ${point.eta}</span>`,
          iconSize: [0, 0],
        }),
      }).addTo(group);
    });

    const last = path.points[path.points.length - 1];
    if (path.widthKm > 0 && path.heightKm > 0) {
      const radiusM = Math.max(path.widthKm, path.heightKm) * 500;
      L.circle([last.lat, last.lon], {
        radius: radiusM,
        color: sourceColor,
        weight: 2,
        opacity: 0.7,
        fillColor: sourceColor,
        fillOpacity: 0.08,
        dashArray: '4 8',
        pane: 'cloudPath',
        interactive: false,
      }).addTo(group);
    }

    group.addTo(map);
  }, [snapCloudPath, snapLat, snapLon, isOriginal]);

  // Wind vector compass arrows (10m surface + 700hPa steering wind).
  useEffect(() => {
    const map = mapRef.current;
    const group = windRef.current;
    if (!map || !group) return;
    group.clearLayers();
    if (isOriginal || !snapWindOverlay || !snapForecast) return;

    const fc = snapForecast;
    const origin = [snapLat, snapLon] as [number, number];
    const hour = snapSelectedHour;
    const s10 = fc.hourly.wind_speed_10m[hour] ?? fc.current?.wind_speed_10m ?? 0;
    const d10From = fc.hourly.wind_direction_10m[hour] ?? fc.current?.wind_direction_10m ?? 0;
    const b10 = (d10From + 180) % 360;
    const upper = getCloudWind(fc, hour);

    // Draw a subtle grid of surface wind arrows around the target.
    const offsets: Array<[number, number]> = [
      [0, 0],
      [0.45, 0],
      [-0.45, 0],
      [0, 0.55],
      [0, -0.55],
    ];
    offsets.forEach(([dLat, dLon], idx) => {
      const pos: L.LatLngExpression = [origin[0] + dLat, origin[1] + dLon];
      L.marker(pos, {
        pane: 'windVectors',
        interactive: idx === 0,
        icon: windArrowIcon(b10, '#0284c7', idx === 0 ? 38 : 26),
      })
        .bindTooltip(
          `<b>10m Surface Wind</b><br>${s10.toFixed(1)} km/h → ${bearingLabel(b10)} ${Math.round(b10)}°`,
          { sticky: true },
        )
        .addTo(group);
    });

    if (upper && upper.level === '700hPa') {
      L.marker([origin[0] + 0.12, origin[1] - 0.12], {
        pane: 'windVectors',
        icon: windArrowIcon(upper.bearing, '#16a34a', 34),
      })
        .bindTooltip(
          `<b>700 hPa Steering Wind (~3 km)</b><br>${upper.speedKmh.toFixed(1)} km/h → ${bearingLabel(upper.bearing)} ${Math.round(upper.bearing)}°`,
          { sticky: true },
        )
        .addTo(group);
    }
  }, [snapWindOverlay, snapForecast, snapLat, snapLon, snapSelectedHour, isOriginal]);

  // Continuous dotted wind direction streamlines (from -> toward).
  useEffect(() => {
    const map = mapRef.current;
    const group = windFlowRef.current;
    if (!map || !group) return;
    group.clearLayers();
    if (isOriginal || !snapWindFlow || !snapForecast) return;

    const fc = snapForecast;
    const hour = snapSelectedHour;
    const upper = getCloudWind(fc, hour);
    const s10 = fc.hourly.wind_speed_10m[hour] ?? fc.current?.wind_speed_10m ?? 0;
    const d10From = fc.hourly.wind_direction_10m[hour] ?? fc.current?.wind_direction_10m ?? 0;
    const b10 = ((d10From + 180) % 360 + 360) % 360;

    const primary = upper ?? {
      speedKmh: s10,
      bearing: b10,
      from: d10From,
      level: '10m' as const,
    };
    const isUpper = primary.level === '700hPa';
    const color = isUpper ? '#16a34a' : '#0284c7';
    const toDir = tamilDirection(primary.bearing);
    const fromDir = tamilDirection((primary.bearing + 180) % 360);

    // Scale streamline span to zoom so it looks balanced on both India & city views.
    const z = Math.max(3, Math.min(13, flowZoom));
    const halfSpanKm = Math.max(12, Math.min(900, 1200 / Math.pow(2, z - 4)));
    const laneStepKm = halfSpanKm * 0.28;
    const perpBearing = (primary.bearing + 90) % 360;
    const center: [number, number] = [snapLat, snapLon];

    const lanes = [-2, -1, 0, 1, 2];
    const samples = 10;

    lanes.forEach((lane) => {
      const laneOrigin =
        lane === 0
          ? center
          : destination(center, lane > 0 ? perpBearing : (perpBearing + 180) % 360, Math.abs(lane) * laneStepKm);
      const startPt = destination(laneOrigin, (primary.bearing + 180) % 360, halfSpanKm);
      const endPt = destination(laneOrigin, primary.bearing, halfSpanKm);
      const pts: L.LatLngExpression[] = [];
      for (let i = 0; i <= samples; i += 1) {
        const dist = (halfSpanKm * 2 * i) / samples;
        pts.push(destination(startPt, primary.bearing, dist));
      }

      const isCenter = lane === 0;
      const weight = isCenter ? 3.4 : 2.1;
      const opacity = isCenter ? 0.96 : 0.62;

      // Subtle white halo for contrast over Satellite & Dark maps.
      L.polyline(pts, {
        color: 'rgba(255,255,255,0.68)',
        weight: weight + 2.4,
        dashArray: '4 10',
        lineCap: 'round',
        pane: 'windFlow',
        interactive: false,
      }).addTo(group);

      L.polyline(pts, {
        color,
        weight,
        opacity,
        dashArray: '4 10',
        lineCap: 'round',
        pane: 'windFlow',
        className: isCenter ? 'wind-flow-line wind-flow-center' : 'wind-flow-line',
        interactive: isCenter,
      })
        .bindTooltip(
          `<b>காற்று ஓட்டம் (${primary.level})</b><br>${fromDir.ta} (${fromDir.en}) → ${toDir.ta} (${toDir.en})<br>${primary.speedKmh.toFixed(1)} km/h · ${Math.round(primary.bearing)}°`,
          { sticky: true },
        )
        .addTo(group);

      // Directional chevrons along the dotted path pointing FROM -> TO.
      const chevronFracs = isCenter ? [0.22, 0.5, 0.78] : [0.35, 0.7];
      chevronFracs.forEach((f) => {
        const cp = destination(startPt, primary.bearing, halfSpanKm * 2 * f);
        L.marker(cp, {
          pane: 'windFlow',
          interactive: false,
          icon: windChevronIcon(primary.bearing, color, isCenter ? 20 : 14),
        }).addTo(group);
      });

      if (isCenter) {
        // Start marker ("எங்கிருந்து").
        L.circleMarker(startPt, {
          radius: 5.5,
          color: '#ffffff',
          weight: 2,
          fillColor: '#0f172a',
          fillOpacity: 0.95,
          pane: 'windFlow',
          interactive: false,
        }).addTo(group);

        L.marker(startPt, {
          pane: 'windFlow',
          interactive: false,
          icon: L.divIcon({
            className: 'wind-flow-chip-icon',
            html: `<span class="wind-flow-chip from">இங்கிருந்து: ${fromDir.ta} (${fromDir.en})</span>`,
            iconSize: [0, 0],
          }),
        }).addTo(group);

        // End marker ("நோக்கி").
        L.marker(endPt, {
          pane: 'windFlow',
          interactive: false,
          icon: windArrowIcon(primary.bearing, color, 28),
        }).addTo(group);

        L.marker(endPt, {
          pane: 'windFlow',
          interactive: false,
          icon: L.divIcon({
            className: 'wind-flow-chip-icon',
            html: `<span class="wind-flow-chip to" style="border-color:${color}">நோக்கி: ${toDir.ta} (${toDir.en})</span>`,
            iconSize: [0, 0],
          }),
        }).addTo(group);
      } else {
        // Small tail dot on side streamlines so direction is readable everywhere.
        L.circleMarker(startPt, {
          radius: 2.8,
          color: '#ffffff',
          weight: 1,
          fillColor: color,
          fillOpacity: 0.85,
          pane: 'windFlow',
          interactive: false,
        }).addTo(group);
      }
    });
  }, [snapWindFlow, snapForecast, snapLat, snapLon, snapSelectedHour, flowZoom, isOriginal]);

  // Measure distance tool overlay.
  useEffect(() => {
    const map = mapRef.current;
    const group = measureRef.current;
    if (!map || !group) return;
    group.clearLayers();
    if (isOriginal) return;

    const pts = snapMeasurePoints;
    if (!pts.length) return;

    if (pts.length >= 2) {
      L.polyline(pts, {
        color: '#f59e0b',
        weight: 3,
        dashArray: '6 6',
        pane: 'measurePane',
        interactive: false,
      }).addTo(group);

      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1];
        const b = pts[i];
        const dist = haversineDistanceKm(a, b);
        const mid: L.LatLngExpression = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        L.marker(mid, {
          pane: 'measurePane',
          interactive: false,
          icon: L.divIcon({
            className: 'measure-chip-icon',
            html: `<span class="measure-chip">${dist < 10 ? dist.toFixed(1) : Math.round(dist)} km</span>`,
            iconSize: [0, 0],
          }),
        }).addTo(group);
      }
    }

    pts.forEach((pt, idx) => {
      L.circleMarker(pt, {
        radius: 5,
        color: '#ffffff',
        weight: 2,
        fillColor: idx === 0 ? '#16a34a' : '#f59e0b',
        fillOpacity: 1,
        pane: 'measurePane',
        interactive: false,
      }).addTo(group);
    });
  }, [snapMeasurePoints, isOriginal]);

  // Committed freehand map drawings.
  useEffect(() => {
    const group = drawRef.current;
    if (!group) return;
    group.clearLayers();
    if (isOriginal) return;

    for (const stroke of snapDrawings) {
      if (stroke.points.length < 2) continue;
      L.polyline(stroke.points, {
        color: stroke.color,
        weight: stroke.weight,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
        pane: 'drawPane',
        interactive: false,
      }).addTo(group);
    }
  }, [snapDrawings, isOriginal]);

  // Freehand pencil drawing interaction (mouse + touch).
  useEffect(() => {
    const map = mapRef.current;
    const host = hostRef.current;
    if (!map || !host || isOriginal) return;

    if (!snapDrawMode) {
      if (!snapPaused) {
        map.dragging.enable();
        map.doubleClickZoom.enable();
      }
      return;
    }

    map.dragging.disable();
    map.doubleClickZoom.disable();

    const toLatLng = (ev: PointerEvent): [number, number] => {
      const rect = host.getBoundingClientRect();
      const ll = map.containerPointToLatLng(L.point(ev.clientX - rect.left, ev.clientY - rect.top));
      return [ll.lat, ll.lng];
    };

    const cleanupTemp = () => {
      if (activeStrokeRef.current) {
        map.removeLayer(activeStrokeRef.current);
        activeStrokeRef.current = null;
      }
      activeStrokePtsRef.current = [];
      activeStrokeLastPxRef.current = null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      const target = ev.target as HTMLElement | null;
      if (target && target.closest('.leaflet-control')) return;
      ev.preventDefault();
      host.setPointerCapture?.(ev.pointerId);
      const pt = toLatLng(ev);
      activeStrokePtsRef.current = [pt];
      activeStrokeLastPxRef.current = [ev.clientX, ev.clientY];
      activeStrokeRef.current = L.polyline([pt], {
        color: mapState.drawColor,
        weight: 3.5,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
        pane: 'drawPane',
        interactive: false,
      }).addTo(map);
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!activeStrokeRef.current) return;
      const last = activeStrokeLastPxRef.current;
      if (last && Math.hypot(ev.clientX - last[0], ev.clientY - last[1]) < 2.5) return;
      ev.preventDefault();
      const pt = toLatLng(ev);
      activeStrokeLastPxRef.current = [ev.clientX, ev.clientY];
      activeStrokePtsRef.current.push(pt);
      activeStrokeRef.current.addLatLng(pt);
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!activeStrokeRef.current) return;
      if (host.hasPointerCapture?.(ev.pointerId)) {
        host.releasePointerCapture(ev.pointerId);
      }
      const pts = [...activeStrokePtsRef.current];
      const color = mapState.drawColor;
      cleanupTemp();
      if (pts.length >= 2) {
        mapState.addDrawing(pts, color, 3.5);
      }
    };

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerUp);

    return () => {
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerUp);
      cleanupTemp();
      if (!mapState.paused) {
        map.dragging.enable();
        map.doubleClickZoom.enable();
      }
    };
  }, [snapDrawMode, snapPaused, isOriginal]);

  // Freeze / Resume map camera interactions.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isOriginal) return;
    if (snapPaused) {
      map.dragging.disable();
      map.scrollWheelZoom.disable();
      map.doubleClickZoom.disable();
      map.touchZoom.disable();
      map.boxZoom.disable();
      map.keyboard.disable();
    } else {
      if (!mapState.drawMode) {
        map.dragging.enable();
        map.doubleClickZoom.enable();
      }
      map.scrollWheelZoom.enable();
      map.touchZoom.enable();
      map.boxZoom.enable();
      map.keyboard.enable();
    }
  }, [snapPaused, isOriginal]);

  // Close right-click menu on Escape or outside click.
  useEffect(() => {
    if (!ctxMenu) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCtxMenu(null);
    };
    const onDocClick = () => setCtxMenu(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onDocClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onDocClick);
    };
  }, [ctxMenu]);

  // Real Himawari-9 satellite cloud overlay.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const set = isOriginal ? null : snapSatClouds;
    if (!set || !set.frames.length) {
      if (satelliteRef.current) {
        map.removeLayer(satelliteRef.current);
        satelliteRef.current = null;
        satelliteImageRef.current = null;
        satelliteTagRef.current = null;
      }
      return;
    }

    const index = Math.min(set.frames.length - 1, Math.max(0, snapSatFrame));
    const frame = set.frames[index];
    if (!frame) return;

    const opacity = snapSatOpacity / 100;
    const centre: L.LatLngExpression = [
      (set.bounds[0][0] + set.bounds[1][0]) / 2,
      (set.bounds[0][1] + set.bounds[1][1]) / 2,
    ];

    if (!satelliteRef.current) {
      const group = L.layerGroup().addTo(map);
      satelliteImageRef.current = L.imageOverlay(
        frame.dataUrl,
        set.bounds as L.LatLngBoundsExpression,
        {
          pane: 'satelliteClouds',
          opacity,
          interactive: false,
          className: 'satellite-cloud-image',
        },
      ).addTo(group);

      satelliteTagRef.current = L.marker(centre, {
        icon: L.divIcon({
          className: 'cloud-tag satellite-tag',
          html: `<span>Satellite · ${formatSatelliteTime(frame.time)} IST</span>`,
          iconSize: [0, 0],
        }),
      }).addTo(group);

      satelliteRef.current = group;
    } else {
      satelliteImageRef.current?.setUrl(frame.dataUrl);
      satelliteImageRef.current?.setOpacity(opacity);
      satelliteImageRef.current?.setBounds(L.latLngBounds(set.bounds as L.LatLngBoundsLiteral));
      satelliteTagRef.current?.setLatLng(centre);
      satelliteTagRef.current?.setIcon(
        L.divIcon({
          className: 'cloud-tag satellite-tag',
          html: `<span>Satellite · ${formatSatelliteTime(frame.time)} IST</span>`,
          iconSize: [0, 0],
        }),
      );
    }

    satelliteTagRef.current?.unbindTooltip();
    satelliteTagRef.current?.bindTooltip(
      [
        '<b>Real satellite clouds</b>',
        frame.time === 'latest'
          ? 'Latest available frame'
          : `${formatSatelliteTime(frame.time)} IST`,
        `Coverage ${frame.metrics.coverage}% · Storm core ${frame.metrics.stormCorePct ?? 0}%`,
        `<span style="opacity:.75">${set.attribution}</span>`,
      ].join('<br>'),
      { sticky: true },
    );
  }, [snapSatClouds, snapSatFrame, snapSatOpacity, isOriginal]);

  // Satellite animation loop.
  useEffect(() => {
    if (!snapSatRunId || !snapSatClouds || snapSatClouds.frames.length < 2 || isOriginal) return;
    const anim = mapState.satelliteAnimation;
    if (!anim) return;

    let index = mapState.satelliteFrame;
    const timer = window.setInterval(() => {
      index = (index + 1) % snapSatClouds.frames.length;
      mapState.setSatelliteFrame(index);
    }, anim.frameMs);

    return () => window.clearInterval(timer);
  }, [snapSatRunId, snapSatClouds, isOriginal]);

  const handlePickPlace = (place: GeocodingResult) => {
    setQuery(place.name);
    setShowSuggestions(false);
    void loadForecastFor(place.latitude, place.longitude, place.label, 9);
  };

  const handleIndiaView = () => {
    setShowSuggestions(false);
    setUiNote(null);
    mapState.requestFitBounds(INDIA_BOUNDS);
  };

  const handleGps = () => {
    setShowSuggestions(false);
    if (!navigator.geolocation) {
      setUiNote('GPS is not supported in this browser.');
      setShowForecast(true);
      return;
    }
    setGpsBusy(true);
    setUiNote(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        void loadForecastFor(pos.coords.latitude, pos.coords.longitude, 'My location', 10);
      },
      () => {
        setGpsBusy(false);
        setUiNote('Location permission denied or unavailable.');
        setShowForecast(true);
      },
      { enableHighAccuracy: false, timeout: 10000 },
    );
  };

  const handleForecastToggle = () => {
    if (!showForecast) {
      setShowForecast(true);
      if (!mapState.forecast && mapState.weatherStatus !== 'loading') {
        void loadForecastFor(
          mapState.lat,
          mapState.lon,
          mapState.locationName ?? `${mapState.lat.toFixed(2)}°N, ${mapState.lon.toFixed(2)}°E`,
        );
      }
    } else {
      setShowForecast(false);
    }
  };

  const handleMapContextMenu = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (isOriginal) return;
    const map = mapRef.current;
    const host = hostRef.current;
    if (!map || !host) return;
    ev.preventDefault();
    const rect = host.getBoundingClientRect();
    const relX = ev.clientX - rect.left;
    const relY = ev.clientY - rect.top;
    const ll = map.containerPointToLatLng(L.point(relX, relY));
    const paneRect = host.parentElement?.getBoundingClientRect() ?? rect;
    const menuW = 240;
    const menuH = 210;
    const x = Math.max(8, Math.min(paneRect.width - menuW - 8, ev.clientX - paneRect.left));
    const y = Math.max(8, Math.min(paneRect.height - menuH - 8, ev.clientY - paneRect.top));
    setCtxMenu({ x, y, lat: ll.lat, lon: ll.lng });
  };

  const buildExportParams = (): MapExportParams | null => {
    const map = mapRef.current;
    const host = hostRef.current;
    if (!map || !host) return null;
    const fc = mapState.forecast;
    const hr = mapState.selectedHour;
    const s10 = fc
      ? (fc.hourly.wind_speed_10m[hr] ?? fc.current?.wind_speed_10m ?? NaN)
      : NaN;
    const d10From = fc
      ? (fc.hourly.wind_direction_10m[hr] ?? fc.current?.wind_direction_10m ?? NaN)
      : NaN;
    const surfaceWind =
      Number.isFinite(s10) && Number.isFinite(d10From)
        ? { speedKmh: s10, bearing: ((d10From + 180) % 360 + 360) % 360 }
        : null;
    const steering = fc ? getCloudWind(fc, hr) : null;
    const activeSat = mapState.satelliteClouds;
    const activeSatFrame =
      activeSat?.frames[Math.min(activeSat.frames.length - 1, Math.max(0, mapState.satelliteFrame))];
    const locationLabel =
      mapState.locationName ?? `${mapState.lat.toFixed(2)}°N, ${mapState.lon.toFixed(2)}°E`;
    const showBrief = Boolean(mapState.windOverlay || mapState.windFlow || activeSat);
    const brief = showBrief
      ? buildLiveWeatherBrief({
          lat: mapState.lat,
          lon: mapState.lon,
          locationName: mapState.locationName,
          forecast: fc,
          hour: hr,
          satelliteMetrics: activeSatFrame?.metrics ?? null,
          satelliteTimeLabel: activeSatFrame ? formatSatelliteTime(activeSatFrame.time) : null,
          cloudPath: mapState.cloudPath,
        })
      : null;

    return {
      map,
      hostEl: host,
      layer: mapState.layer,
      targetLat: mapState.lat,
      targetLon: mapState.lon,
      locationLabel,
      satSet: activeSat,
      satFrameIndex: mapState.satelliteFrame,
      satOpacity: mapState.satelliteOpacity,
      cloudDataUrl: mapState.cloudDataUrl,
      cloudBounds: mapState.cloudBounds,
      cloudOpacity: mapState.opacity,
      cloudPath: mapState.cloudPath,
      windOverlay: mapState.windOverlay,
      windFlow: mapState.windFlow,
      surfaceWind,
      steeringWind: steering
        ? { speedKmh: steering.speedKmh, bearing: steering.bearing, level: steering.level }
        : null,
      measurePoints: mapState.measurePoints,
      drawings: mapState.drawings,
      brief,
      showBrief,
    };
  };

  const handleDownloadSnapshot = async () => {
    if (savingImage) return;
    const params = buildExportParams();
    if (!params) return;
    setCtxMenu(null);
    setSavingImage(true);
    setSaveNote('படம் உருவாக்கப்படுகிறது…');
    try {
      await downloadSatMapPng(params);
      setSaveNote('✓ படம் சேமிக்கப்பட்டது');
      window.setTimeout(() => setSaveNote(null), 2600);
    } catch (error) {
      setSaveNote(`பிழை: ${error instanceof Error ? error.message : 'Download failed'}`);
      window.setTimeout(() => setSaveNote(null), 3200);
    } finally {
      setSavingImage(false);
    }
  };

  const handleDownloadGif = async () => {
    if (savingImage) return;
    const params = buildExportParams();
    if (!params) return;
    setCtxMenu(null);
    setSavingImage(true);
    setSaveNote('GIF உருவாக்கப்படுகிறது… 0/8');
    try {
      await downloadSatMapGif(params, {
        frameCount: 8,
        delayMs: 550,
        maxWidth: 780,
        onProgress: (curr, total) => setSaveNote(`GIF உருவாக்கப்படுகிறது… ${curr}/${total}`),
      });
      setSaveNote('✓ 8-காட்சி GIF சேமிக்கப்பட்டது');
      window.setTimeout(() => setSaveNote(null), 2800);
    } catch (error) {
      setSaveNote(`பிழை: ${error instanceof Error ? error.message : 'GIF failed'}`);
      window.setTimeout(() => setSaveNote(null), 3200);
    } finally {
      setSavingImage(false);
    }
  };

  const measureSummary = useMemo(() => {
    if (snapMeasurePoints.length < 2) return null;
    let total = 0;
    for (let i = 1; i < snapMeasurePoints.length; i += 1) {
      total += haversineDistanceKm(snapMeasurePoints[i - 1], snapMeasurePoints[i]);
    }
    const bearing = compassBearing(snapMeasurePoints[0], snapMeasurePoints[snapMeasurePoints.length - 1]);
    return { totalKm: total, bearing, segments: snapMeasurePoints.length - 1 };
  }, [snapMeasurePoints]);

  const path = !isOriginal ? mapState.cloudPath : null;
  const forecast = !isOriginal ? mapState.forecast : null;
  const current = forecast?.current ?? null;
  const daily = forecast?.daily ?? null;
  const aqi = !isOriginal ? mapState.airQuality : null;
  const aqiCat = aqi ? getAqiCategory(aqi.us_aqi) : null;
  const alerts = getWeatherAlerts(forecast);
  const currentInfo = current ? weatherCodeInfo(current.weather_code) : null;
  const currentRainProb = forecast?.hourly.precipitation_probability?.[0];
  const currentUv = forecast?.hourly.uv_index?.[0];
  const currentVis = forecast?.hourly.visibility?.[0];
  const isCurrentPinned = mapState.isPinned(mapState.lat, mapState.lon);

  const satSet = !isOriginal ? mapState.satelliteClouds : null;
  const radarData = !isOriginal ? mapState.radarData : null;
  const hasPlayer = !isOriginal && Boolean(satSet || radarData || satBusy || mapState.radarStatus === 'loading');
  const activeMode: PlayerMode =
    playerMode === 'radar' && (radarData || mapState.radarStatus === 'loading')
      ? 'radar'
      : satSet || satBusy
        ? 'clouds'
        : 'radar';

  const satFrame = satSet?.frames[Math.min(satSet.frames.length - 1, Math.max(0, mapState.satelliteFrame))];
  const radarFrame =
    radarData?.frames[Math.min(radarData.frames.length - 1, Math.max(0, mapState.radarFrame))];

  const weekTemps = daily
    ? {
        min: Math.min(...daily.temperature_2m_min.slice(0, 7).filter(Number.isFinite)),
        max: Math.max(...daily.temperature_2m_max.slice(0, 7).filter(Number.isFinite)),
      }
    : null;

  return (
    <div
      className={`map-pane ${fullscreen ? 'fullscreen' : ''} ${mapState.measureMode && !isOriginal ? 'measure-cursor' : ''} ${snapDrawMode && !isOriginal ? 'draw-cursor' : ''} ${className}`.trim()}
    >
      <div className="map-head">
        <span>SAT Map</span>
        <span className="map-readout" title={mapState.weatherError ?? WEATHER_ATTRIBUTION}>
          {mapState.locationName ? `${mapState.locationName} · ` : ''}
          {mapState.lat.toFixed(4)}, {mapState.lon.toFixed(4)} · z{mapState.zoom}
          {!isOriginal && mapState.weatherStatus === 'loading' ? ' · weather…' : ''}
          {!isOriginal && mapState.satelliteClouds ? ' · Himawari-9' : ''}
          {!isOriginal && mapState.radarData ? ' · Radar' : ''}
          {!isOriginal && mapState.windOverlay ? ' · Wind' : ''}
        </span>
      </div>
      {!isOriginal && (
        <div className="sat-toolbar">
          <div className="sat-search-wrap">
            <input
              type="search"
              className="sat-search-input"
              value={query}
              placeholder="Search city in India…"
              aria-label="Search city or town for weather forecast"
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowSuggestions(false);
                if (e.key === 'Enter' && results.length > 0) handlePickPlace(results[0]);
              }}
            />
            {showSuggestions && query.trim().length >= 2 && (
              <div className="sat-suggestions" aria-label="Search suggestions">
                {searching ? (
                  <div className="sat-suggestion-empty">Searching…</div>
                ) : results.length === 0 ? (
                  <div className="sat-suggestion-empty">No matching places</div>
                ) : (
                  results.map((place) => (
                    <button
                      key={place.id}
                      type="button"
                      className="sat-suggestion-item"
                      onClick={() => handlePickPlace(place)}
                    >
                      <span>{place.label}</span>
                      <span className="sat-suggestion-coord">
                        {place.latitude.toFixed(2)}, {place.longitude.toFixed(2)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          <select
            className="sat-select"
            aria-label="Base map layer"
            value={mapState.layer}
            onChange={(e) => mapState.setLayer(e.target.value as MapLayer)}
          >
            <option value="street">Street</option>
            <option value="satellite">Satellite</option>
            <option value="topo">Topo</option>
            <option value="dark">Dark</option>
            <option value="none">Blank</option>
          </select>
          <button
            type="button"
            className="sat-btn"
            onClick={handleIndiaView}
            title="Zoom to full India map"
          >
            India
          </button>
          <button
            type="button"
            className="sat-btn"
            onClick={handleGps}
            disabled={gpsBusy}
            title="Use my current location (GPS)"
          >
            {gpsBusy ? 'GPS…' : 'My loc'}
          </button>
          <button
            type="button"
            className={`sat-btn ${mapState.satelliteClouds ? 'active sat-active-sky' : ''}`}
            onClick={handleToggleSatellite}
            disabled={satBusy}
            aria-pressed={Boolean(mapState.satelliteClouds)}
            title="Toggle live Himawari-9 infrared cloud & storm tops loop"
          >
            {satBusy ? 'Clouds…' : 'Clouds'}
          </button>
          <button
            type="button"
            className={`sat-btn ${mapState.radarData ? 'active sat-active-blue' : ''}`}
            onClick={() => void handleToggleRadar()}
            disabled={mapState.radarStatus === 'loading'}
            aria-pressed={Boolean(mapState.radarData)}
            title="Toggle live RainViewer precipitation radar"
          >
            {mapState.radarStatus === 'loading' ? 'Radar…' : 'Radar'}
          </button>
          <button
            type="button"
            className={`sat-btn ${mapState.windOverlay ? 'active sat-active-teal' : ''}`}
            onClick={handleToggleWind}
            aria-pressed={mapState.windOverlay}
            title="Toggle 10m surface & 700 hPa steering wind arrows"
          >
            Wind
          </button>
          <button
            type="button"
            className={`sat-btn ${snapWindFlow ? 'active sat-active-emerald' : ''}`}
            onClick={handleToggleWindFlow}
            aria-pressed={snapWindFlow}
            title="Show continuous dotted wind direction flow (from → to)"
          >
            Flow
          </button>
          <button
            type="button"
            className={`sat-btn ${mapState.measureMode ? 'active sat-active-amber' : ''}`}
            onClick={() => mapState.setMeasureMode(!mapState.measureMode)}
            aria-pressed={mapState.measureMode}
            title="Click points on map to measure distance in km"
          >
            Measure
          </button>
          <button
            type="button"
            className={`sat-btn sat-draw-toggle ${snapDrawMode ? 'active sat-active-rose' : ''}`}
            onClick={() => mapState.setDrawMode(!snapDrawMode)}
            aria-pressed={snapDrawMode}
            title="Draw freehand on the map with pencil"
          >
            <span aria-hidden="true">✏️</span> Draw
            <span
              className="sat-draw-dot"
              style={{ background: snapDrawColor }}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            className={`sat-btn ${showForecast ? 'active' : ''}`}
            onClick={handleForecastToggle}
            aria-pressed={showForecast}
            title="Show or hide 7-day weather forecast & AQI"
          >
            Forecast
          </button>
        </div>
      )}
      <div className="map-canvas" ref={hostRef} onContextMenu={handleMapContextMenu} />

      {!isOriginal && snapPaused && (
        <div className="sat-paused-badge" aria-live="polite">
          <span>⏸ மேப் நிறுத்தப்பட்டுள்ளது (Right-click → PNG சேமிக்க)</span>
          <button type="button" onClick={() => mapState.setPaused(false)}>
            ▶ இயக்கு
          </button>
        </div>
      )}

      {!isOriginal && saveNote && (
        <div className="sat-save-toast" aria-live="polite">
          {saveNote}
        </div>
      )}

      {!isOriginal && ctxMenu && (
        <div
          className="sat-ctx-menu"
          role="menu"
          tabIndex={-1}
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setCtxMenu(null);
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              mapState.setPaused(!mapState.paused);
              setCtxMenu(null);
            }}
          >
            <span>{mapState.paused ? '▶' : '⏸'}</span>
            <span>{mapState.paused ? 'மேப்பை இயக்கு (Resume)' : 'மேப்பை நிறுத்து (Freeze)'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={savingImage}
            onClick={() => void handleDownloadSnapshot()}
          >
            <span>💾</span>
            <span>{savingImage ? 'சேமிக்கிறது…' : 'படமாக சேமி (Download PNG)'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={savingImage}
            onClick={() => void handleDownloadGif()}
          >
            <span>🎞</span>
            <span>{savingImage ? 'உருவாக்குகிறது…' : 'அனிமேஷன் GIF சேமி (8 காட்சிகள்)'}</span>
          </button>
          <div className="sat-ctx-sep" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              mapState.setDrawMode(!mapState.drawMode);
              setCtxMenu(null);
            }}
          >
            <span>✏️</span>
            <span>{mapState.drawMode ? 'வரைதலை முடி (Done Draw)' : 'வரைதல் பென்சில் (Draw)'}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const label = `${ctxMenu.lat.toFixed(2)}°N, ${ctxMenu.lon.toFixed(2)}°E`;
              setCtxMenu(null);
              void loadForecastFor(ctxMenu.lat, ctxMenu.lon, label);
            }}
          >
            <span>📍</span>
            <span>இந்த இடத்தின் வானிலை</span>
          </button>
          {snapDrawings.length > 0 && (
            <>
              <div className="sat-ctx-sep" />
              <button
                type="button"
                role="menuitem"
                className="danger"
                onClick={() => {
                  mapState.clearDrawings();
                  setCtxMenu(null);
                }}
              >
                <span>🗑</span>
                <span>வரைபடக் கோடுகளை அழி</span>
              </button>
            </>
          )}
        </div>
      )}

      {!isOriginal && snapDrawMode && (
        <div className="sat-draw-bar" aria-label="Pencil drawing tools">
          <fieldset className="sat-draw-swatches" aria-label="Choose pencil color">
            {DRAW_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`sat-color-swatch ${snapDrawColor.toLowerCase() === color ? 'selected' : ''}`}
                style={{ background: color }}
                onClick={() => mapState.setDrawColor(color)}
                aria-label={`Color ${color}`}
                aria-pressed={snapDrawColor.toLowerCase() === color}
              />
            ))}
            <label className="sat-color-picker-wrap" title="Pick any custom color">
              <input
                type="color"
                value={snapDrawColor}
                onChange={(e) => mapState.setDrawColor(e.target.value)}
                aria-label="Custom pencil color"
              />
            </label>
          </fieldset>
          <div className="sat-draw-actions">
            <button
              type="button"
              onClick={() => mapState.undoDrawing()}
              disabled={!snapDrawings.length}
              title="Undo last stroke"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => mapState.clearDrawings()}
              disabled={!snapDrawings.length}
              title="Clear all drawings"
            >
              Clear
            </button>
            <button
              type="button"
              className="done"
              onClick={() => mapState.setDrawMode(false)}
              title="Finish drawing and resume map panning"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {!isOriginal && mapState.measureMode && (
        <div className="sat-measure-pill" aria-live="polite">
          <span>
            {measureSummary
              ? `${measureSummary.totalKm < 10 ? measureSummary.totalKm.toFixed(2) : measureSummary.totalKm.toFixed(1)} km · ${bearingLabel(measureSummary.bearing)} ${Math.round(measureSummary.bearing)}°`
              : mapState.measurePoints.length === 1
                ? 'Click another point…'
                : 'Click 2+ points to measure'}
          </span>
          {mapState.measurePoints.length > 0 && (
            <button type="button" onClick={() => mapState.clearMeasurePoints()}>
              Clear
            </button>
          )}
          <button type="button" onClick={() => mapState.setMeasureMode(false)}>
            Done
          </button>
        </div>
      )}

      {!isOriginal && (mapState.windOverlay || snapWindFlow || satSet) && (() => {
        const brief = buildLiveWeatherBrief({
          lat: mapState.lat,
          lon: mapState.lon,
          locationName: mapState.locationName,
          forecast,
          hour: mapState.selectedHour,
          satelliteMetrics: satFrame?.metrics ?? null,
          satelliteTimeLabel: satFrame ? formatSatelliteTime(satFrame.time) : null,
          cloudPath: path,
        });

        return (
          <div
            className={`sat-wind-legend sev-${brief.severity} ${windInfoOpen ? 'expanded' : 'collapsed'}`}
            aria-label="நேரடி வானிலை தகவல்"
            aria-live="polite"
          >
            <div className="wind-legend-head">
              <div className="wind-legend-summary">
                <span aria-hidden="true">{brief.statusEmoji}</span>
                <span className="brief-place">{brief.placeLabel}</span>
                <span className={`brief-sev-dot sev-${brief.severity}`} aria-hidden="true" />
              </div>
              <button
                type="button"
                className="wind-legend-toggle"
                onClick={() => setWindInfoOpen((v) => !v)}
                aria-expanded={windInfoOpen}
                title={windInfoOpen ? 'சுருக்கவும்' : 'விவரத்தைக் காட்டவும்'}
              >
                {windInfoOpen ? '▴' : '▾'}
              </button>
            </div>
            {windInfoOpen && (
              <div className="wind-legend-body">
                <div className={`brief-status-pill sev-${brief.severity}`}>
                  {brief.statusLabel}
                </div>

                <div className="brief-headline">{brief.headline}</div>

                {brief.stormAlert && (
                  <div className={`brief-alert sev-${brief.severity}`}>
                    ⚠ {brief.stormAlert}
                  </div>
                )}

                <div className="brief-rows">
                  <div className="brief-row">
                    <span className="brief-row-k">மேக வலு</span>
                    <span className="brief-row-v">
                      <b>{brief.cloudStrengthLabel}</b>
                      {brief.cloudDetail ? <small>{brief.cloudDetail}</small> : null}
                    </span>
                  </div>
                  <div className="brief-row">
                    <span className="brief-row-k">காற்று</span>
                    <span className="brief-row-v">{brief.windSummary}</span>
                  </div>
                  {brief.pressureNote && (
                    <div className="brief-row">
                      <span className="brief-row-k">அழுத்தம்</span>
                      <span className="brief-row-v">{brief.pressureNote}</span>
                    </div>
                  )}
                </div>

                <div className={`brief-move-banner tone-${brief.movementTone}`}>
                  {brief.movementNote}
                </div>

                <div className="brief-arrow-key">
                  {mapState.windOverlay ? (
                    <>
                      <span>
                        <i className="wind-dot wind-surface" /> 10m{' '}
                        {brief.surfaceWind
                          ? `${brief.surfaceWind.speedKmh} km/h ${brief.surfaceWind.dirEn}`
                          : '—'}
                      </span>
                      <span>
                        <i className="wind-dot wind-upper" /> 700hPa{' '}
                        {brief.steeringWind
                          ? `${brief.steeringWind.speedKmh} km/h ${brief.steeringWind.dirEn}`
                          : '—'}
                      </span>
                    </>
                  ) : (
                    <span>தரவு: {brief.dataSourceLabel}</span>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {path ? (
        <div className="cloud-path-card" aria-live="polite">
          <div className="cloud-path-card-title">
            Next clouds · {path.source === 'observed' ? 'observed' : 'model wind'}
          </div>
          {path.widthKm > 0 ? (
            <div className="cloud-path-card-row">
              Size {path.widthKm.toFixed(0)} × {path.heightKm.toFixed(0)} km
            </div>
          ) : null}
          <div className="cloud-path-card-row">
            {bearingLabel(path.bearing)} {Math.round(path.bearing)}° · {path.speedKmh.toFixed(1)}{' '}
            km/h
          </div>
          <div className="cloud-path-card-points">
            {path.points.map((p) => (
              <div key={p.timeLabel} className="cloud-path-card-point">
                <span>
                  {p.timeLabel} · {p.eta}
                </span>
                <span>{p.distanceKm} km</span>
              </div>
            ))}
          </div>
          <div className="cloud-path-card-source">
            {path.source === 'observed' ? 'Himawari-9 · NASA GIBS' : 'Open-Meteo wind · CC BY 4.0'}
          </div>
        </div>
      ) : null}

      {!isOriginal && (
        <CompassRose
          windBearing={
            (mapState.windOverlay || snapWindFlow) && forecast
              ? (getCloudWind(forecast, mapState.selectedHour)?.bearing ?? null)
              : null
          }
          positionClass={
            showForecast
              ? path
                ? 'pos-forecast-path'
                : 'pos-forecast'
              : hasPlayer
                ? 'pos-above-player'
                : 'pos-default'
          }
        />
      )}

      {hasPlayer && (
        <div
          className={`sat-player ${showForecast ? 'raised' : ''}`}
          aria-label="Satellite and radar timeline player"
        >
          <div className="sat-player-top">
            {satSet && radarData ? (
              <div className="sat-player-tabs">
                <button
                  type="button"
                  className={activeMode === 'clouds' ? 'active' : ''}
                  onClick={() => setPlayerMode('clouds')}
                >
                  Clouds
                </button>
                <button
                  type="button"
                  className={activeMode === 'radar' ? 'active' : ''}
                  onClick={() => setPlayerMode('radar')}
                >
                  Radar
                </button>
              </div>
            ) : (
              <span className="sat-player-label">
                {activeMode === 'clouds' ? 'Himawari-9 IR' : 'Rain Radar'}
              </span>
            )}

            {activeMode === 'clouds' && satSet && (
              <>
                <div className="sat-style-pills" aria-label="Satellite colour style">
                  {(['storm', 'cloud', 'ir'] as SatelliteStyle[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={mapState.satelliteStyle === st ? 'active' : ''}
                      onClick={() => void loadSatelliteLayer(st, false)}
                      disabled={satBusy}
                    >
                      {st === 'storm' ? 'Storm' : st === 'cloud' ? 'Cloud' : 'IR'}
                    </button>
                  ))}
                </div>
                <span className="sat-player-time">
                  {satFrame ? `${formatSatelliteTime(satFrame.time)} IST` : '—'}
                </span>
                <button
                  type="button"
                  className="sat-player-close"
                  onClick={() => mapState.clearSatelliteClouds()}
                  aria-label="Close satellite clouds"
                >
                  ✕
                </button>
              </>
            )}

            {activeMode === 'radar' && (
              <>
                {radarFrame && (
                  <span className={`sat-badge ${radarFrame.isNowcast ? 'nowcast' : 'past'}`}>
                    {radarFrame.isNowcast ? 'NOWCAST' : 'LIVE'}
                  </span>
                )}
                <span className="sat-player-time">
                  {radarFrame ? `${formatRadarTime(radarFrame.time)} IST` : mapState.radarStatus === 'loading' ? 'Loading…' : '—'}
                </span>
                <button
                  type="button"
                  className="sat-player-close"
                  onClick={() => mapState.clearRadar()}
                  aria-label="Close rain radar"
                >
                  ✕
                </button>
              </>
            )}
          </div>

          {satNote && activeMode === 'clouds' && <div className="sat-player-note">{satNote}</div>}
          {mapState.radarError && activeMode === 'radar' && (
            <div className="sat-player-note">{mapState.radarError}</div>
          )}

          {activeMode === 'clouds' && satSet && (
            <div className="sat-player-controls">
              <button
                type="button"
                className="sat-play-btn"
                disabled={satSet.frames.length < 2}
                onClick={() =>
                  mapState.satelliteAnimation
                    ? mapState.clearSatelliteAnimation()
                    : mapState.startSatelliteAnimation(650)
                }
                aria-label={mapState.satelliteAnimation ? 'Pause satellite' : 'Play satellite'}
              >
                {mapState.satelliteAnimation ? '❚❚' : '▶'}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, satSet.frames.length - 1)}
                value={mapState.satelliteFrame}
                onChange={(e) => {
                  mapState.clearSatelliteAnimation();
                  mapState.setSatelliteFrame(Number(e.target.value));
                }}
                aria-label="Satellite frame timeline"
              />
              <span className="sat-metric-chip" title="Cloud coverage & convective storm core">
                {satFrame ? `${Math.round(satFrame.metrics.coverage)}%` : '—'}
                {satFrame && (satFrame.metrics.stormCorePct ?? 0) >= 0.2
                  ? ` · Core ${satFrame.metrics.stormCorePct.toFixed(1)}%`
                  : ''}
              </span>
              <input
                type="range"
                className="sat-opacity-slider"
                min={20}
                max={100}
                value={mapState.satelliteOpacity}
                onChange={(e) => mapState.setSatelliteOpacity(Number(e.target.value))}
                title={`Cloud opacity ${mapState.satelliteOpacity}%`}
                aria-label="Satellite cloud opacity"
              />
            </div>
          )}

          {activeMode === 'clouds' && satSet && (
            <div className="sat-style-legend" aria-label="மேக நிற விளக்கம்">
              {mapState.satelliteStyle === 'storm' ? (
                <>
                  <div className="sat-style-legend-item">
                    <span className="sat-swatch storm-light" aria-hidden="true" />
                    <span>
                      <b>நீலம் / இளநீலம்:</b> லேசான மேகங்கள்
                    </span>
                  </div>
                  <div className="sat-style-legend-item">
                    <span className="sat-swatch storm-rain" aria-hidden="true" />
                    <span>
                      <b>பச்சை / மஞ்சள்:</b> மழைத் திறனுடைய அடர்த்தியான மேகங்கள்
                    </span>
                  </div>
                  <div className="sat-style-legend-item">
                    <span className="sat-swatch storm-core" aria-hidden="true" />
                    <span>
                      <b>ஆரஞ்சு / ஊதா (Magenta):</b> மிக தீவிரமான புயல் / இடி மேகங்கள் (Storm Core)
                    </span>
                  </div>
                </>
              ) : mapState.satelliteStyle === 'ir' ? (
                <div className="sat-style-legend-item">
                  <span className="sat-swatch ir-ramp" aria-hidden="true" />
                  <span>
                    <b>IR வெப்பம்:</b> சாம்பல் (தாழ்வான மேகம்) → வெள்ளை (குளிர்) → ஊதா/சிவப்பு (உயர் புயல் மேகம்)
                  </span>
                </div>
              ) : (
                <div className="sat-style-legend-item">
                  <span className="sat-swatch cloud-mask" aria-hidden="true" />
                  <span>
                    <b>மேக அடுக்கு:</b> அடர்த்தியான வெள்ளை = உயரமான / அடர்த்தியான மேகம் (Himawari-9 IR)
                  </span>
                </div>
              )}
            </div>
          )}

          {activeMode === 'radar' && radarData && (
            <div className="sat-player-controls">
              <button
                type="button"
                className="sat-play-btn"
                disabled={radarData.frames.length < 2}
                onClick={() =>
                  mapState.radarAnimation
                    ? mapState.clearRadarAnimation()
                    : mapState.startRadarAnimation(550)
                }
                aria-label={mapState.radarAnimation ? 'Pause radar' : 'Play radar'}
              >
                {mapState.radarAnimation ? '❚❚' : '▶'}
              </button>
              <input
                type="range"
                min={0}
                max={Math.max(0, radarData.frames.length - 1)}
                value={mapState.radarFrame}
                onChange={(e) => {
                  mapState.clearRadarAnimation();
                  mapState.setRadarFrame(Number(e.target.value));
                }}
                aria-label="Rain radar frame timeline"
              />
              <span className="sat-metric-chip">
                {mapState.radarFrame + 1}/{radarData.frames.length}
              </span>
              <input
                type="range"
                className="sat-opacity-slider"
                min={20}
                max={100}
                value={mapState.radarOpacity}
                onChange={(e) => mapState.setRadarOpacity(Number(e.target.value))}
                title={`Radar opacity ${mapState.radarOpacity}%`}
                aria-label="Rain radar opacity"
              />
            </div>
          )}
        </div>
      )}

      {!isOriginal && showForecast && (
        <section className="forecast-drawer" aria-label="Weather forecast" aria-live="polite">
          <div className="forecast-head">
            <div className="forecast-title">
              {currentInfo ? <span className="forecast-icon">{currentInfo.icon}</span> : null}
              <span>
                {mapState.locationName ??
                  `${mapState.lat.toFixed(2)}°N, ${mapState.lon.toFixed(2)}°E`}
              </span>
              {current && Number.isFinite(current.temperature_2m) ? (
                <strong className="forecast-temp">{Math.round(current.temperature_2m)}°C</strong>
              ) : null}
              {currentInfo ? <span className="forecast-cond">{currentInfo.label}</span> : null}
            </div>
            <div className="forecast-head-actions">
              <button
                type="button"
                className={`forecast-pin-btn ${isCurrentPinned ? 'pinned' : ''}`}
                onClick={() =>
                  mapState.togglePin(
                    mapState.lat,
                    mapState.lon,
                    mapState.locationName ?? `${mapState.lat.toFixed(2)}°N, ${mapState.lon.toFixed(2)}°E`,
                  )
                }
                title={isCurrentPinned ? 'Remove from pinned stations' : 'Pin station to Compare'}
                aria-label={isCurrentPinned ? 'Unpin station' : 'Pin station'}
              >
                {isCurrentPinned ? '★' : '☆'}
              </button>
              <button
                type="button"
                className="forecast-close"
                onClick={() => setShowForecast(false)}
                aria-label="Close forecast panel"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="forecast-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={forecastTab === 'today'}
              className={forecastTab === 'today' ? 'active' : ''}
              onClick={() => setForecastTab('today')}
            >
              Today
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={forecastTab === 'week'}
              className={forecastTab === 'week' ? 'active' : ''}
              onClick={() => setForecastTab('week')}
            >
              7-Day
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={forecastTab === 'compare'}
              className={forecastTab === 'compare' ? 'active' : ''}
              onClick={() => setForecastTab('compare')}
            >
              Compare ({mapState.pinnedLocations.length})
            </button>
          </div>

          {uiNote ? <div className="forecast-note">{uiNote}</div> : null}
          {forecastTab !== 'compare' && mapState.weatherStatus === 'loading' ? (
            <div className="forecast-note">Loading live weather, AQI &amp; 7-day forecast…</div>
          ) : forecastTab !== 'compare' && mapState.weatherStatus === 'error' ? (
            <div className="forecast-note error">
              {mapState.weatherError ?? 'Could not fetch forecast.'}
            </div>
          ) : null}

          {forecastTab === 'today' && (
            <>
              {alerts.length > 0 && (
                <div className="forecast-alerts">
                  {alerts.map((a) => (
                    <span key={a.kind} className={`forecast-alert ${a.kind} sev-${a.severity}`}>
                      {a.text}
                    </span>
                  ))}
                </div>
              )}
              {current && (
                <div className="forecast-grid">
                  <span>
                    Feels{' '}
                    <b>
                      {Number.isFinite(current.apparent_temperature)
                        ? `${Math.round(current.apparent_temperature)}°C`
                        : '—'}
                    </b>
                  </span>
                  <span>
                    Rain %{' '}
                    <b>{Number.isFinite(currentRainProb) ? `${Math.round(currentRainProb!)}%` : '—'}</b>
                  </span>
                  <span>
                    Humidity{' '}
                    <b>
                      {Number.isFinite(current.relative_humidity_2m)
                        ? `${Math.round(current.relative_humidity_2m)}%`
                        : '—'}
                    </b>
                  </span>
                  <span>
                    Wind <b>{Math.round(current.wind_speed_10m)} km/h</b>
                  </span>
                  <span>
                    Pressure{' '}
                    <b>
                      {Number.isFinite(current.surface_pressure)
                        ? `${Math.round(current.surface_pressure)} hPa`
                        : '—'}
                    </b>
                  </span>
                  <span>
                    Cloud <b>{Math.round(current.cloud_cover)}%</b>
                  </span>
                  {Number.isFinite(currentUv) && (
                    <span>
                      UV <b>{currentUv!.toFixed(1)}</b>
                    </span>
                  )}
                  {Number.isFinite(currentVis) && (
                    <span>
                      Vis <b>{(currentVis! / 1000).toFixed(1)} km</b>
                    </span>
                  )}
                </div>
              )}
              {(aqi || daily?.sunrise?.[0]) && (
                <div className="forecast-meta-row">
                  {aqi && aqiCat && (
                    <span
                      className="forecast-aqi-pill"
                      style={{ background: aqiCat.bg, color: aqiCat.color }}
                      title={aqiCat.advice}
                    >
                      AQI {Math.round(aqi.us_aqi)} · {aqiCat.label}
                      {Number.isFinite(aqi.pm2_5) ? ` · PM2.5 ${aqi.pm2_5.toFixed(1)}` : ''}
                    </span>
                  )}
                  {daily?.sunrise?.[0] && (
                    <span className="forecast-sun">
                      Sunrise {formatClockTime(daily.sunrise[0])} · Sunset{' '}
                      {formatClockTime(daily.sunset[0])}
                    </span>
                  )}
                </div>
              )}
              {forecast && <HourlySparkline forecast={forecast} />}
            </>
          )}

          {forecastTab === 'week' && daily && daily.time.length > 0 && (
            <div className="forecast-days">
              {daily.time.slice(0, 7).map((day, idx) => {
                const info = weatherCodeInfo(daily.weather_code[idx] ?? 0);
                const maxT = daily.temperature_2m_max[idx];
                const minT = daily.temperature_2m_min[idx];
                const prob = daily.precipitation_probability_max[idx];
                const rain = daily.precipitation_sum[idx];
                const wind = daily.wind_speed_10m_max[idx];
                const rangeMin = weekTemps?.min ?? 0;
                const rangeSpan = Math.max(1, (weekTemps?.max ?? 40) - rangeMin);
                const barLeft = Number.isFinite(minT) ? ((minT - rangeMin) / rangeSpan) * 100 : 0;
                const barWidth =
                  Number.isFinite(minT) && Number.isFinite(maxT)
                    ? Math.max(10, ((maxT - minT) / rangeSpan) * 100)
                    : 100;
                return (
                  <div key={day} className="forecast-day">
                    <div className="forecast-day-label">{formatDayLabel(day, idx)}</div>
                    <div className="forecast-day-icon" title={info.label}>
                      {info.icon}
                    </div>
                    <div className="forecast-day-temp">
                      <b>{Number.isFinite(maxT) ? Math.round(maxT) : '—'}°</b>{' '}
                      <span>{Number.isFinite(minT) ? Math.round(minT) : '—'}°</span>
                    </div>
                    <div className="forecast-temp-bar">
                      <span
                        style={{
                          left: `${Math.max(0, Math.min(90, barLeft))}%`,
                          width: `${Math.min(100, barWidth)}%`,
                        }}
                      />
                    </div>
                    <div className="forecast-day-rain">
                      {Number.isFinite(prob) ? `${Math.round(prob)}%` : '—'}
                      {Number.isFinite(rain) && rain >= 0.1 ? ` · ${rain.toFixed(1)}mm` : ''}
                    </div>
                    {Number.isFinite(wind) && (
                      <div className="forecast-day-wind">{Math.round(wind)} km/h</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {forecastTab === 'compare' && (
            <div className="forecast-compare">
              {mapState.pinnedLocations.length > 0 ? (
                <div className="pin-list">
                  {mapState.pinnedLocations.map((pin) => {
                    const summary = pinSummaries[pin.id];
                    const icon =
                      summary?.code !== undefined ? weatherCodeInfo(summary.code).icon : '📍';
                    return (
                      <div key={pin.id} className="pin-card">
                        <button
                          type="button"
                          className="pin-card-main"
                          onClick={() => void loadForecastFor(pin.lat, pin.lon, pin.label, 9)}
                        >
                          <span className="pin-icon">{icon}</span>
                          <span className="pin-name">{pin.label}</span>
                          <span className="pin-stats">
                            {summary?.loading
                              ? '…'
                              : summary?.error
                                ? 'ERR'
                                : summary?.temp !== undefined
                                  ? `${Math.round(summary.temp)}°C · ${Math.round(summary.rainProb ?? 0)}% · ${Math.round(summary.wind ?? 0)}km/h`
                                  : '—'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="pin-remove"
                          onClick={() => mapState.removePin(pin.id)}
                          aria-label={`Remove ${pin.label}`}
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="forecast-note">
                  Tap ☆ above to pin cities and compare live weather side-by-side.
                </div>
              )}
              <div className="preset-label">Quick jump · India &amp; seas</div>
              <div className="preset-chips">
                {INDIA_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="preset-chip"
                    onClick={() =>
                      void loadForecastFor(preset.lat, preset.lon, preset.name, preset.zoom)
                    }
                  >
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="forecast-foot">
            Click anywhere on the map for local forecast · {WEATHER_ATTRIBUTION}
          </div>
        </section>
      )}
    </div>
  );
}
