import type { AirQualityData, WeatherForecast } from './weather';
import type { SatelliteCloudSet, SatelliteStyle } from './satellite';
import type { RadarData } from './radar';

export type MapLayer = 'street' | 'satellite' | 'topo' | 'dark' | 'none';
export type MapBounds = [[number, number], [number, number]];
export type MapMarker = { id: number; lat: number; lon: number; label: string };
export type WeatherStatus = 'idle' | 'loading' | 'ready' | 'error';
export type CloudAnimation = { startHour: number; hours: number; frameMs: number };

export type CloudPathPoint = {
  timeLabel: string;
  eta: string;
  lat: number;
  lon: number;
  distanceKm: number;
  bearing: number;
};

export type CloudPathInfo = {
  source: 'observed' | 'model';
  speedKmh: number;
  bearing: number;
  widthKm: number;
  heightKm: number;
  points: CloudPathPoint[];
};

export type PinnedLocation = {
  id: string;
  label: string;
  lat: number;
  lon: number;
};

export type MapDrawing = {
  id: number;
  color: string;
  weight: number;
  points: Array<[number, number]>;
};

const PINS_KEY = 'tnspark_sat_pins_v1';
const MAX_PINS = 6;

function loadPinnedLocations(): PinnedLocation[] {
  try {
    const raw = window.localStorage.getItem(PINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (p) =>
          p &&
          typeof p.id === 'string' &&
          typeof p.label === 'string' &&
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lon),
      )
      .slice(0, MAX_PINS);
  } catch {
    return [];
  }
}

function savePinnedLocations(pins: PinnedLocation[]) {
  try {
    window.localStorage.setItem(PINS_KEY, JSON.stringify(pins));
  } catch {
    // Ignore storage quota or sandbox failures.
  }
}

class MapState {
  lat = 11.0168;
  lon = 76.9558;
  zoom = 12;
  layer: MapLayer = 'street';
  opacity = 65;
  bounds: MapBounds | null = null;
  cloudDataUrl: string | null = null;
  cloudBounds: MapBounds | null = null;
  markers: MapMarker[] = [];
  active = false;
  locationName: string | null = null;
  fitBoundsRequest: { id: number; bounds: MapBounds } | null = null;
  private fitSeq = 0;

  /**
   * Incremented only when code explicitly moves the map camera so manual
   * pan/zoom is never snapped back by unrelated weather/layer updates.
   */
  viewSeq = 0;

  forecast: WeatherForecast | null = null;
  weatherStatus: WeatherStatus = 'idle';
  weatherError: string | null = null;
  airQuality: AirQualityData | null = null;
  aqiStatus: WeatherStatus = 'idle';
  selectedHour = 0;
  cloudCover: { hour: number; cover: number } | null = null;
  cloudAnimation: CloudAnimation | null = null;

  satelliteClouds: SatelliteCloudSet | null = null;
  satelliteFrame = 0;
  satelliteStyle: SatelliteStyle = 'storm';
  satelliteOpacity = 88;
  satelliteAnimation: { runId: number; frameMs: number } | null = null;
  private satelliteRun = 0;

  radarData: RadarData | null = null;
  radarFrame = 0;
  radarOpacity = 78;
  radarStatus: WeatherStatus = 'idle';
  radarError: string | null = null;
  radarAnimation: { runId: number; frameMs: number } | null = null;
  private radarRun = 0;

  windOverlay = false;
  windFlow = false;
  paused = false;
  measureMode = false;
  measurePoints: Array<[number, number]> = [];
  drawMode = false;
  drawColor = '#ef4444';
  drawings: MapDrawing[] = [];
  private nextDrawingId = 1;
  pinnedLocations: PinnedLocation[] = typeof window !== 'undefined' ? loadPinnedLocations() : [];

  cloudPath: CloudPathInfo | null = null;

  private version = 0;
  private listeners = new Set<() => void>();
  private nextMarkerId = 1;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getVersion = () => this.version;

  /** Switch the shared preview stage over to the SAT map view. */
  activate() {
    if (this.active) return;
    this.active = true;
    this.emit();
  }

  /** Return preview to the image/camera stage. */
  deactivate() {
    if (!this.active) return;
    this.active = false;
    this.emit();
  }

  private emit() {
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }

  /** Update internal readout when the user manually pans/zooms Leaflet. */
  syncViewport(lat: number, lon: number, zoom: number, bounds: MapBounds) {
    this.bounds = bounds;
    if (Number.isFinite(zoom)) {
      this.zoom = Math.max(1, Math.min(19, Math.round(zoom)));
    }
    void lat;
    void lon;
    // Intentionally do not overwrite lat/lon of the active forecast target
    // and do not bump viewSeq so the camera never snaps.
  }

  setCenter(lat: number, lon: number) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const nextLat = Math.max(-90, Math.min(90, lat));
    const nextLon = Math.max(-180, Math.min(180, lon));
    const moved = nextLat !== this.lat || nextLon !== this.lon;
    this.lat = nextLat;
    this.lon = nextLon;
    this.viewSeq += 1;
    if (moved) {
      // Weather values belong to the previous forecast location.
      this.locationName = null;
      this.cloudCover = null;
      this.cloudAnimation = null;
      this.forecast = null;
      this.airQuality = null;
      this.aqiStatus = 'idle';
      this.weatherStatus = 'idle';
      this.weatherError = null;
      this.satelliteClouds = null;
      this.satelliteFrame = 0;
      this.satelliteAnimation = null;
      this.cloudPath = null;
    }
    this.emit();
  }

  /** Set the forecast target location (from search, GPS, preset or map click). */
  setLocation(lat: number, lon: number, label: string | null, zoom?: number) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const nextLat = Math.max(-90, Math.min(90, lat));
    const nextLon = Math.max(-180, Math.min(180, lon));
    const moved = Math.abs(nextLat - this.lat) > 0.0001 || Math.abs(nextLon - this.lon) > 0.0001;
    this.lat = nextLat;
    this.lon = nextLon;
    this.locationName = label;
    if (zoom !== undefined && Number.isFinite(zoom)) {
      this.zoom = Math.max(1, Math.min(19, Math.round(zoom)));
    }
    this.viewSeq += 1;
    if (moved) {
      this.cloudCover = null;
      this.cloudAnimation = null;
      this.forecast = null;
      this.airQuality = null;
      this.aqiStatus = 'idle';
      this.weatherStatus = 'idle';
      this.weatherError = null;
      this.satelliteClouds = null;
      this.satelliteFrame = 0;
      this.satelliteAnimation = null;
      this.cloudPath = null;
    }
    this.emit();
  }

  /** Fit the Leaflet map view to a geographic bounding box (e.g. all of India). */
  requestFitBounds(bounds: MapBounds) {
    this.fitSeq += 1;
    this.fitBoundsRequest = { id: this.fitSeq, bounds };
    this.emit();
  }

  setZoom(zoom: number) {
    if (!Number.isFinite(zoom)) return;
    this.zoom = Math.max(1, Math.min(19, Math.round(zoom)));
    this.viewSeq += 1;
    this.emit();
  }

  setBounds(bounds: MapBounds) {
    this.bounds = bounds;
  }

  addMarker(label: string) {
    this.markers = [
      ...this.markers,
      { id: this.nextMarkerId++, lat: this.lat, lon: this.lon, label: label || 'Marker' },
    ];
    this.emit();
  }

  clearMarkers() {
    this.markers = [];
    this.emit();
  }

  setLayer(layer: MapLayer) {
    if (this.layer === layer) return;
    this.layer = layer;
    this.emit();
  }

  setOpacity(opacity: number) {
    if (!Number.isFinite(opacity)) return;
    this.opacity = Math.max(0, Math.min(100, opacity));
    this.emit();
  }

  setCloudLayer(dataUrl: string, bounds: MapBounds | null = this.bounds) {
    this.cloudDataUrl = dataUrl;
    this.cloudBounds = bounds;
    this.emit();
  }

  clearClouds() {
    this.cloudDataUrl = null;
    this.cloudBounds = null;
    this.emit();
  }

  setWeatherStatus(status: WeatherStatus, error: string | null = null) {
    this.weatherStatus = status;
    this.weatherError = error;
    this.emit();
  }

  setForecast(forecast: WeatherForecast) {
    this.forecast = forecast;
    this.weatherStatus = 'ready';
    this.weatherError = null;
    this.selectedHour = 0;
    this.cloudCover = null;
    this.cloudAnimation = null;
    this.emit();
  }

  setAqiStatus(status: WeatherStatus) {
    this.aqiStatus = status;
    this.emit();
  }

  setAirQuality(data: AirQualityData | null) {
    this.airQuality = data;
    this.aqiStatus = data ? 'ready' : 'idle';
    this.emit();
  }

  setSelectedHour(hour: number) {
    if (!Number.isFinite(hour)) return;
    this.selectedHour = Math.max(0, Math.round(hour));
    this.emit();
  }

  setCloudCover(hour: number, cover: number) {
    if (!Number.isFinite(hour) || !Number.isFinite(cover)) return;
    this.cloudCover = {
      hour: Math.max(0, Math.round(hour)),
      cover: Math.max(0, Math.min(100, cover)),
    };
    this.emit();
  }

  clearCloudCover() {
    if (!this.cloudCover) return;
    this.cloudCover = null;
    this.emit();
  }

  setCloudAnimation(config: CloudAnimation) {
    this.cloudAnimation = {
      startHour: Math.max(0, Math.round(config.startHour)),
      hours: Math.max(2, Math.round(config.hours)),
      frameMs: Math.max(120, Math.round(config.frameMs)),
    };
    this.emit();
  }

  clearCloudAnimation() {
    if (!this.cloudAnimation) return;
    this.cloudAnimation = null;
    this.emit();
  }

  setSatelliteClouds(set: SatelliteCloudSet, startFrame = set.frames.length - 1) {
    this.satelliteClouds = set;
    this.satelliteFrame = Math.max(0, Math.min(set.frames.length - 1, Math.round(startFrame)));
    this.emit();
  }

  setSatelliteFrame(index: number) {
    if (!this.satelliteClouds) return;
    const next = Math.max(0, Math.min(this.satelliteClouds.frames.length - 1, Math.round(index)));
    if (next === this.satelliteFrame) return;
    this.satelliteFrame = next;
    this.emit();
  }

  setSatelliteStyle(style: SatelliteStyle) {
    if (this.satelliteStyle === style) return;
    this.satelliteStyle = style;
    this.emit();
  }

  setSatelliteOpacity(opacity: number) {
    if (!Number.isFinite(opacity)) return;
    this.satelliteOpacity = Math.max(10, Math.min(100, Math.round(opacity)));
    this.emit();
  }

  startSatelliteAnimation(frameMs: number) {
    this.satelliteRun += 1;
    this.satelliteAnimation = {
      runId: this.satelliteRun,
      frameMs: Math.max(150, Math.round(frameMs)),
    };
    this.emit();
  }

  clearSatelliteAnimation() {
    if (!this.satelliteAnimation) return;
    this.satelliteAnimation = null;
    this.emit();
  }

  clearSatelliteClouds() {
    if (!this.satelliteClouds && !this.satelliteAnimation && this.satelliteFrame === 0) return;
    this.satelliteClouds = null;
    this.satelliteFrame = 0;
    this.satelliteAnimation = null;
    this.cloudPath = null;
    this.emit();
  }

  setRadarStatus(status: WeatherStatus, error: string | null = null) {
    this.radarStatus = status;
    this.radarError = error;
    this.emit();
  }

  setRadarData(data: RadarData, startFrame?: number) {
    this.radarData = data;
    this.radarStatus = 'ready';
    this.radarError = null;
    const fallback = Math.max(0, data.frames.length - 1);
    const chosen = startFrame === undefined ? fallback : startFrame;
    this.radarFrame = Math.max(0, Math.min(fallback, Math.round(chosen)));
    this.emit();
  }

  setRadarFrame(index: number) {
    if (!this.radarData) return;
    const next = Math.max(0, Math.min(this.radarData.frames.length - 1, Math.round(index)));
    if (next === this.radarFrame) return;
    this.radarFrame = next;
    this.emit();
  }

  setRadarOpacity(opacity: number) {
    if (!Number.isFinite(opacity)) return;
    this.radarOpacity = Math.max(10, Math.min(100, Math.round(opacity)));
    this.emit();
  }

  startRadarAnimation(frameMs = 550) {
    this.radarRun += 1;
    this.radarAnimation = {
      runId: this.radarRun,
      frameMs: Math.max(150, Math.round(frameMs)),
    };
    this.emit();
  }

  clearRadarAnimation() {
    if (!this.radarAnimation) return;
    this.radarAnimation = null;
    this.emit();
  }

  clearRadar() {
    if (!this.radarData && !this.radarAnimation && this.radarStatus === 'idle') return;
    this.radarData = null;
    this.radarFrame = 0;
    this.radarAnimation = null;
    this.radarStatus = 'idle';
    this.radarError = null;
    this.emit();
  }

  setWindOverlay(enabled: boolean) {
    if (this.windOverlay === enabled) return;
    this.windOverlay = enabled;
    this.emit();
  }

  setWindFlow(enabled: boolean) {
    if (this.windFlow === enabled) return;
    this.windFlow = enabled;
    this.emit();
  }

  setPaused(enabled: boolean) {
    if (this.paused === enabled) return;
    this.paused = enabled;
    if (enabled) {
      this.satelliteAnimation = null;
      this.radarAnimation = null;
    }
    this.emit();
  }

  setMeasureMode(enabled: boolean) {
    if (this.measureMode === enabled) return;
    this.measureMode = enabled;
    if (enabled) this.drawMode = false;
    if (!enabled) this.measurePoints = [];
    this.emit();
  }

  setDrawMode(enabled: boolean) {
    if (this.drawMode === enabled) return;
    this.drawMode = enabled;
    if (enabled) this.measureMode = false;
    this.emit();
  }

  setDrawColor(color: string) {
    if (!color || this.drawColor === color) return;
    this.drawColor = color;
    this.emit();
  }

  addDrawing(points: Array<[number, number]>, color = this.drawColor, weight = 3) {
    if (points.length < 2) return;
    this.drawings = [
      ...this.drawings,
      { id: this.nextDrawingId++, color, weight, points },
    ];
    this.emit();
  }

  undoDrawing() {
    if (!this.drawings.length) return;
    this.drawings = this.drawings.slice(0, -1);
    this.emit();
  }

  clearDrawings() {
    if (!this.drawings.length) return;
    this.drawings = [];
    this.emit();
  }

  addMeasurePoint(lat: number, lon: number) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    this.measurePoints = [...this.measurePoints, [lat, lon]];
    this.emit();
  }

  clearMeasurePoints() {
    if (!this.measurePoints.length) return;
    this.measurePoints = [];
    this.emit();
  }

  isPinned(lat: number, lon: number): boolean {
    return this.pinnedLocations.some(
      (p) => Math.abs(p.lat - lat) < 0.01 && Math.abs(p.lon - lon) < 0.01,
    );
  }

  togglePin(lat: number, lon: number, label: string) {
    const existing = this.pinnedLocations.findIndex(
      (p) => Math.abs(p.lat - lat) < 0.01 && Math.abs(p.lon - lon) < 0.01,
    );
    if (existing >= 0) {
      this.pinnedLocations = this.pinnedLocations.filter((_, idx) => idx !== existing);
    } else {
      const id = `${lat.toFixed(2)},${lon.toFixed(2)}`;
      const entry: PinnedLocation = { id, label: label || id, lat, lon };
      this.pinnedLocations = [entry, ...this.pinnedLocations].slice(0, MAX_PINS);
    }
    savePinnedLocations(this.pinnedLocations);
    this.emit();
  }

  removePin(id: string) {
    this.pinnedLocations = this.pinnedLocations.filter((p) => p.id !== id);
    savePinnedLocations(this.pinnedLocations);
    this.emit();
  }

  setCloudPath(path: CloudPathInfo) {
    this.cloudPath = path;
    this.emit();
  }

  clearCloudPath() {
    if (!this.cloudPath) return;
    this.cloudPath = null;
    this.emit();
  }
}

export const mapState = new MapState();
