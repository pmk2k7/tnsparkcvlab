export type MapLayer = 'street' | 'satellite' | 'none';
export type MapBounds = [[number, number], [number, number]];
export type MapMarker = { id: number; lat: number; lon: number; label: string };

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

  private emit() {
    this.version += 1;
    this.listeners.forEach((fn) => fn());
  }

  setCenter(lat: number, lon: number) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    this.lat = Math.max(-90, Math.min(90, lat));
    this.lon = Math.max(-180, Math.min(180, lon));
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
}

export const mapState = new MapState();
