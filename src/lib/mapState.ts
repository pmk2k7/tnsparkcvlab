import type { WeatherForecast } from './weather';
import type { SatelliteCloudSet } from './satellite';

export type MapLayer = 'street' | 'satellite' | 'none';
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

  forecast: WeatherForecast | null = null;
  weatherStatus: WeatherStatus = 'idle';
  weatherError: string | null = null;
  selectedHour = 0;
  cloudCover: { hour: number; cover: number } | null = null;
  cloudAnimation: CloudAnimation | null = null;

  satelliteClouds: SatelliteCloudSet | null = null;
  satelliteFrame = 0;
  satelliteAnimation: { runId: number; frameMs: number } | null = null;
  private satelliteRun = 0;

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

  setCenter(lat: number, lon: number) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const nextLat = Math.max(-90, Math.min(90, lat));
    const nextLon = Math.max(-180, Math.min(180, lon));
    const moved = nextLat !== this.lat || nextLon !== this.lon;
    this.lat = nextLat;
    this.lon = nextLon;
    if (moved) {
      // Weather values belong to the previous forecast location.
      this.locationName = null;
      this.cloudCover = null;
      this.cloudAnimation = null;
      this.forecast = null;
      this.weatherStatus = 'idle';
      this.weatherError = null;
      this.satelliteClouds = null;
      this.satelliteFrame = 0;
      this.satelliteAnimation = null;
      this.cloudPath = null;
    }
    this.emit();
  }

  /** Set the forecast target location (from search, GPS or map click). */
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
    if (moved) {
      this.cloudCover = null;
      this.cloudAnimation = null;
      this.forecast = null;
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
