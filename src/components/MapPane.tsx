import { useEffect, useRef, useSyncExternalStore } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { mapState } from '../lib/mapState';
import { buildDriftArrow, WEATHER_ATTRIBUTION, type DriftArrow } from '../lib/weather';
import { bearingLabel, formatSatelliteTime } from '../lib/satellite';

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

/** Opacity of the cloud sprite for a given cloud-cover percentage. */
function cloudOpacity(cover: number) {
  if (cover >= 80) return 0.95;
  if (cover >= 50) return 0.85;
  if (cover >= 20) return 0.7;
  return 0.5;
}

/** Base size of the cloud sprite before scaling, in CSS pixels. */
const CLOUD_BASE = 200;

function cloudIcon(scale: number, opacity: number) {
  return L.divIcon({
    className: 'cloud-icon',
    html: `<div class="cloud-sprite" style="transform:scale(${scale.toFixed(3)});opacity:${opacity.toFixed(2)}"></div>`,
    iconSize: [CLOUD_BASE, CLOUD_BASE],
    iconAnchor: [CLOUD_BASE / 2, CLOUD_BASE / 2],
  });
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
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const cloudRef = useRef<L.ImageOverlay | null>(null);
  const markerRef = useRef<L.LayerGroup | null>(null);
  const coverRef = useRef<L.LayerGroup | null>(null);
  const animRef = useRef<L.LayerGroup | null>(null);
  const cloudPathRef = useRef<L.LayerGroup | null>(null);
  const satelliteRef = useRef<L.LayerGroup | null>(null);
  const satelliteImageRef = useRef<L.ImageOverlay | null>(null);
  const satelliteTagRef = useRef<L.Marker | null>(null);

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
    if (satellitePane) satellitePane.style.zIndex = '350';
    map.createPane('cloudPath');
    const cloudPathPane = map.getPane('cloudPath');
    if (cloudPathPane) cloudPathPane.style.zIndex = '420';
    markerRef.current = L.layerGroup().addTo(map);
    coverRef.current = L.layerGroup().addTo(map);
    animRef.current = L.layerGroup().addTo(map);
    cloudPathRef.current = L.layerGroup().addTo(map);

    const syncBounds = () => {
      const b = map.getBounds();
      mapState.setBounds([
        [b.getSouth(), b.getWest()],
        [b.getNorth(), b.getEast()],
      ]);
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
      coverRef.current = null;
      animRef.current = null;
      cloudPathRef.current = null;
      satelliteRef.current = null;
      satelliteImageRef.current = null;
      satelliteTagRef.current = null;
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

  useEffect(() => {
    const map = mapRef.current;
    const group = coverRef.current;
    if (!map || !group) return;

    group.clearLayers();
    if (map.hasLayer(group)) map.removeLayer(group);
    if (isOriginal) return;

    const patch = mapState.cloudCover;
    if (!patch) return;

    const time = mapState.forecast?.hourly.time[patch.hour] ?? `hour ${patch.hour}`;
    const size = map.getSize();
    const radius = Math.min(Math.max(24, Math.min(size.x, size.y) * 0.24), 24 + patch.cover * 0.5);
    L.marker(L.latLng(mapState.lat, mapState.lon), {
      icon: cloudIcon(radius / (CLOUD_BASE * 0.4), cloudOpacity(patch.cover)),
    })
      .bindTooltip(
        [
          `<b>${time}</b>`,
          `Cloud cover ${Math.round(patch.cover)}%`,
          'Modelled value, not a satellite image.',
          `<span style="opacity:.7">${WEATHER_ATTRIBUTION}</span>`,
        ].join('<br>'),
        { sticky: true },
      )
      .addTo(group);

    group.addTo(map);
  }, [version, isOriginal]);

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
      cum.push({
        x: prev.x + Math.sin(rad) * step,
        y: prev.y - Math.cos(rad) * step,
      });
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
      icon: L.divIcon({
        className: 'cloud-tag',
        html: '<span></span>',
        iconSize: [0, 0],
      }),
    }).addTo(group);

    // Render the sprite by scaling the fixed-size icon element, not by
    // replacing icons every frame.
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
      for (let i = 1; i <= Math.floor(hourValue); i += 1) {
        trailPoints.push(at(base, cum[i]));
      }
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
  }, [version, isOriginal]);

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

      // Direction arrowhead at each forecast point.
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
  }, [version, isOriginal]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const set = isOriginal ? null : mapState.satelliteClouds;
    if (!set || !set.frames.length) {
      if (satelliteRef.current) {
        map.removeLayer(satelliteRef.current);
        satelliteRef.current = null;
        satelliteImageRef.current = null;
        satelliteTagRef.current = null;
      }
      return;
    }

    const index = Math.min(set.frames.length - 1, Math.max(0, mapState.satelliteFrame));
    const frame = set.frames[index];
    if (!frame) return;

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
          opacity: 0.95,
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
        `<span style="opacity:.75">${set.attribution}</span>`,
      ].join('<br>'),
      { sticky: true },
    );
  }, [version, isOriginal]);

  useEffect(() => {
    const anim = mapState.satelliteAnimation;
    const set = mapState.satelliteClouds;
    if (!anim || !set || set.frames.length < 2 || isOriginal) return;

    let index = mapState.satelliteFrame;
    const timer = window.setInterval(() => {
      index += 1;
      if (index >= set.frames.length) {
        window.clearInterval(timer);
        mapState.clearSatelliteAnimation();
        return;
      }
      mapState.setSatelliteFrame(index);
    }, anim.frameMs);

    return () => window.clearInterval(timer);
  }, [mapState.satelliteAnimation?.runId, isOriginal]);

  const path = !isOriginal ? mapState.cloudPath : null;

  return (
    <div className={`map-pane ${fullscreen ? 'fullscreen' : ''} ${className}`.trim()}>
      <div className="map-head">
        <span>SAT Map</span>
        <span className="map-readout" title={mapState.weatherError ?? WEATHER_ATTRIBUTION}>
          {mapState.lat.toFixed(4)}, {mapState.lon.toFixed(4)} · z{mapState.zoom}
          {!isOriginal && mapState.weatherStatus === 'loading' ? ' · weather…' : ''}
          {!isOriginal && mapState.weatherStatus === 'ready' ? ' · Open-Meteo' : ''}
          {!isOriginal && mapState.satelliteClouds ? ' · Himawari-9' : ''}
          {!isOriginal && mapState.cloudAnimation ? ' · clouds' : ''}
        </span>
      </div>
      <div className="map-canvas" ref={hostRef} />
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
    </div>
  );
}
