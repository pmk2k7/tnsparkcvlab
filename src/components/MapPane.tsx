import { useEffect, useRef, useSyncExternalStore } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { mapState } from '../lib/mapState';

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
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const cloudRef = useRef<L.ImageOverlay | null>(null);
  const markerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || mapRef.current) return;

    const map = L.map(host, {
      center: [mapState.lat, mapState.lon],
      zoom: mapState.zoom,
      zoomControl: true,
    });
    mapRef.current = map;
    markerRef.current = L.layerGroup().addTo(map);

    const syncBounds = () => {
      const b = map.getBounds();
      mapState.setBounds([[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]]);
    };
    map.on('moveend zoomend', syncBounds);
    syncBounds();

    return () => {
      map.off('moveend zoomend', syncBounds);
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      cloudRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const id = window.requestAnimationFrame(() => map.invalidateSize());
    return () => window.cancelAnimationFrame(id);
  }, [fullscreen]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const target = L.latLng(mapState.lat, mapState.lon);
    if (map.getZoom() !== mapState.zoom || map.getCenter().distanceTo(target) > 1) {
      map.setView(target, mapState.zoom, { animate: false });
    }
  }, [version]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileRef.current) {
      map.removeLayer(tileRef.current);
      tileRef.current = null;
    }

    const layer = isOriginal ? 'street' : mapState.layer;
    if (layer === 'street') {
      tileRef.current = L.tileLayer(OSM_TILES, { attribution: OSM_ATTR }).addTo(map);
    } else if (layer === 'satellite') {
      tileRef.current = L.tileLayer(ESRI_TILES, { attribution: ESRI_ATTR }).addTo(map);
    }
  }, [version]);

  useEffect(() => {
    const group = markerRef.current;
    if (!group) return;

    group.clearLayers();
    for (const marker of mapState.markers) {
      L.marker([marker.lat, marker.lon])
        .bindTooltip(marker.label, { permanent: false })
        .addTo(group);
    }
  }, [version]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (cloudRef.current) {
      map.removeLayer(cloudRef.current);
      cloudRef.current = null;
    }

    if (isOriginal) return;

    if (mapState.cloudDataUrl && mapState.cloudBounds) {
      cloudRef.current = L.imageOverlay(
        mapState.cloudDataUrl,
        mapState.cloudBounds as L.LatLngBoundsExpression,
        { opacity: mapState.opacity / 100 },
      ).addTo(map);
    }
  }, [version]);

  return (
    <div className={`map-pane ${fullscreen ? 'fullscreen' : ''} ${className}`.trim()}>
      <div className="map-head">
        <span>SAT Map</span>
        <span className="map-readout">
          {mapState.lat.toFixed(4)}, {mapState.lon.toFixed(4)} · z{mapState.zoom}
        </span>
      </div>
      <div className="map-canvas" ref={hostRef} />
    </div>
  );
}
