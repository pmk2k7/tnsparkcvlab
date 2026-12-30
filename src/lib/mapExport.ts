import L from 'leaflet';
import type { CloudPathInfo, MapDrawing, MapLayer } from './mapState';
import type { SatelliteCloudSet } from './satellite';
import { formatSatelliteTime } from './satellite';
import type { LiveWeatherBrief } from './weatherBrief';
import { tamilDirection } from './weatherBrief';
import { destination, haversineDistanceKm } from './weather';
import { encodeAnimatedGifBytes } from './gifEncoder';
import type { WindGrid } from './windGrid';
import { drawStaticWindStreamlines } from './windParticles';

export type MapExportParams = {
  map: L.Map;
  hostEl: HTMLElement;
  layer: MapLayer;
  targetLat: number;
  targetLon: number;
  locationLabel: string;
  satSet: SatelliteCloudSet | null;
  satFrameIndex: number;
  satOpacity: number;
  cloudDataUrl: string | null;
  cloudBounds: [[number, number], [number, number]] | null;
  cloudOpacity: number;
  cloudPath: CloudPathInfo | null;
  windOverlay: boolean;
  windFlow: boolean;
  windGrid?: WindGrid | null;
  surfaceWind: { speedKmh: number; bearing: number } | null;
  steeringWind: { speedKmh: number; bearing: number; level: '700hPa' | '10m' } | null;
  measurePoints: Array<[number, number]>;
  drawings: MapDrawing[];
  brief: LiveWeatherBrief | null;
  showBrief: boolean;
  /** Optional dash offset for animating dotted wind flow in GIF frames. */
  windFlowDashOffset?: number;
  /** Optional label like "1/8" stamped on animated GIF frames. */
  frameLabel?: string;
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawWindArrowCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bearingDeg: number,
  color: string,
  size: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((bearingDeg * Math.PI) / 180);
  const s = size / 32;
  ctx.scale(s, s);
  ctx.translate(-16, -16);

  // Halo
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(16, 5);
  ctx.lineTo(16, 26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(16, 3.5);
  ctx.lineTo(9, 13);
  ctx.lineTo(23, 13);
  ctx.closePath();
  ctx.fill();

  // Foreground
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(16, 5.5);
  ctx.lineTo(16, 26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(16, 5);
  ctx.lineTo(11, 12.5);
  ctx.lineTo(21, 12.5);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawChevronCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bearingDeg: number,
  color: string,
  size: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((bearingDeg * Math.PI) / 180);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.translate(-12, -12);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(5.5, 14.5);
  ctx.lineTo(12, 6.5);
  ctx.lineTo(18.5, 14.5);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(5.5, 14.5);
  ctx.lineTo(12, 6.5);
  ctx.lineTo(18.5, 14.5);
  ctx.stroke();
  ctx.restore();
}

function drawChip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg = 'rgba(15, 23, 42, 0.9)',
  fg = '#f8fafc',
  border?: string,
) {
  ctx.save();
  ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 7;
  const h = 18;
  const w = metrics.width + padX * 2;
  drawRoundedRect(ctx, x - w / 2, y - h / 2, w, h, 9);
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawCompassCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  windBearing: number | null,
) {
  ctx.save();
  ctx.translate(cx, cy);
  const scale = radius / 46;
  ctx.scale(scale, scale);

  // Outer dial
  const grad = ctx.createRadialGradient(0, -10, 4, 0, 0, 46);
  grad.addColorStop(0, 'rgba(30, 41, 59, 0.94)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.9)');
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(248,250,252,0.4)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner dashed ring
  ctx.save();
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.arc(0, 0, 35, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148,163,184,0.38)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();

  // 16 ticks
  for (let i = 0; i < 16; i += 1) {
    const deg = i * 22.5;
    const major = i % 4 === 0;
    const mid = i % 2 === 0 && !major;
    ctx.save();
    ctx.rotate((deg * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, major ? -34 : mid ? -32 : -30);
    ctx.lineTo(0, -27);
    ctx.strokeStyle = major ? 'rgba(248,250,252,0.88)' : 'rgba(148,163,184,0.5)';
    ctx.lineWidth = major ? 1.6 : 0.9;
    ctx.stroke();
    ctx.restore();
  }

  // 4-point star
  const poly = (pts: Array<[number, number]>, fill: string) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  poly([[0, -30], [-4.5, 0], [0, 0]], '#ef4444');
  poly([[0, -30], [4.5, 0], [0, 0]], '#fca5a5');
  poly([[0, 30], [-4.5, 0], [0, 0]], '#64748b');
  poly([[0, 30], [4.5, 0], [0, 0]], '#e2e8f0');
  poly([[30, 0], [0, -4.5], [0, 0]], '#cbd5e1');
  poly([[30, 0], [0, 4.5], [0, 0]], '#475569');
  poly([[-30, 0], [0, -4.5], [0, 0]], '#475569');
  poly([[-30, 0], [0, 4.5], [0, 0]], '#cbd5e1');

  // Optional green wind bearing marker on outer rim
  if (windBearing !== null) {
    ctx.save();
    ctx.rotate((windBearing * Math.PI) / 180);
    poly([[0, -49.5], [-4.2, -41.5], [4.2, -41.5]], '#22c55e');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  // Center pin
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 8px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#f87171';
  ctx.fillText('N · வ', 0, -37.5);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText('S · தெ', 0, 40);
  ctx.fillText('E', 38, -2);
  ctx.fillText('W', -38, -2);
  ctx.font = '700 6.5px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('கி', 38, 6.5);
  ctx.fillText('மே', -38, 6.5);

  ctx.restore();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function drawTileImagesFromDom(
  ctx: CanvasRenderingContext2D,
  hostEl: HTMLElement,
  selector: string,
  opacity: number,
  filter?: string,
) {
  const hostRect = hostEl.getBoundingClientRect();
  const imgs = hostEl.querySelectorAll<HTMLImageElement>(selector);
  ctx.save();
  ctx.globalAlpha = opacity;
  if (filter) ctx.filter = filter;
  imgs.forEach((img) => {
    if (!img.complete || img.naturalWidth === 0) return;
    const rect = img.getBoundingClientRect();
    const dx = rect.left - hostRect.left;
    const dy = rect.top - hostRect.top;
    if (dx + rect.width < 0 || dy + rect.height < 0 || dx > hostRect.width || dy > hostRect.height) {
      return;
    }
    try {
      ctx.drawImage(img, dx, dy, rect.width, rect.height);
    } catch {
      // Skip any tile that fails to paint.
    }
  });
  ctx.restore();
}

async function renderScene(params: MapExportParams, includeExternalTiles: boolean): Promise<HTMLCanvasElement> {
  const {
    map,
    hostEl,
    layer,
    targetLat,
    targetLon,
    locationLabel,
    satSet,
    satFrameIndex,
    satOpacity,
    cloudDataUrl,
    cloudBounds,
    cloudOpacity,
    cloudPath,
    windOverlay,
    windFlow,
    windGrid = null,
    surfaceWind,
    steeringWind,
    measurePoints,
    drawings,
    brief,
    showBrief,
    windFlowDashOffset = 0,
    frameLabel,
  } = params;

  const width = Math.max(320, Math.round(hostEl.clientWidth));
  const height = Math.max(240, Math.round(hostEl.clientHeight));
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  ctx.scale(dpr, dpr);

  // 1. Base backdrop
  ctx.fillStyle = layer === 'dark' ? '#111827' : layer === 'satellite' ? '#0f172a' : '#e8eef5';
  ctx.fillRect(0, 0, width, height);

  // 2. Base map tiles (respecting Dark CSS filter on tiles only)
  if (includeExternalTiles && layer !== 'none') {
    const filter =
      layer === 'dark'
        ? 'invert(100%) hue-rotate(180deg) brightness(88%) contrast(96%) saturate(75%)'
        : undefined;
    drawTileImagesFromDom(ctx, hostEl, '.leaflet-tile-pane .leaflet-tile', 1, filter);
  }

  const projectPt = (lat: number, lon: number) => map.latLngToContainerPoint(L.latLng(lat, lon));

  // 3. Himawari-9 satellite clouds (data URL — always CORS-safe)
  const satFrame = satSet?.frames[Math.min(satSet.frames.length - 1, Math.max(0, satFrameIndex))];
  if (satSet && satFrame) {
    const img = await loadImage(satFrame.dataUrl);
    if (img) {
      const nw = projectPt(satSet.bounds[1][0], satSet.bounds[0][1]);
      const se = projectPt(satSet.bounds[0][0], satSet.bounds[1][1]);
      ctx.save();
      ctx.globalAlpha = satOpacity / 100;
      ctx.drawImage(img, nw.x, nw.y, se.x - nw.x, se.y - nw.y);
      ctx.restore();
    }
  }

  // 4. Processed stage cloud overlay (data URL)
  if (cloudDataUrl && cloudBounds) {
    const img = await loadImage(cloudDataUrl);
    if (img) {
      const nw = projectPt(cloudBounds[1][0], cloudBounds[0][1]);
      const se = projectPt(cloudBounds[0][0], cloudBounds[1][1]);
      ctx.save();
      ctx.globalAlpha = cloudOpacity / 100;
      ctx.drawImage(img, nw.x, nw.y, se.x - nw.x, se.y - nw.y);
      ctx.restore();
    }
  }

  // 5. RainViewer radar tile pane
  if (includeExternalTiles) {
    drawTileImagesFromDom(ctx, hostEl, '.leaflet-rainRadar-pane .leaflet-tile', 0.8);
  }

  // 6. Predicted cloud path
  if (cloudPath && cloudPath.points.length) {
    const color = cloudPath.source === 'observed' ? '#16a34a' : '#0284c7';
    const startPt = projectPt(targetLat, targetLon);
    const pts = [startPt, ...cloudPath.points.map((p) => projectPt(p.lat, p.lon))];
    ctx.save();
    ctx.setLineDash([8, 10]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();

    cloudPath.points.forEach((pt) => {
      const p = projectPt(pt.lat, pt.lon);
      drawWindArrowCanvas(ctx, p.x, p.y, pt.bearing, color, 22);
      drawChip(ctx, p.x, p.y - 20, `${pt.timeLabel} · ${pt.eta}`);
    });
  }

  // 7. Continuous dotted wind flow streamlines
  const primaryWind = steeringWind ?? (surfaceWind ? { ...surfaceWind, level: '10m' as const } : null);

  if (windFlow && windGrid) {
    drawStaticWindStreamlines(ctx, width, height, map, windGrid, Math.abs(windFlowDashOffset) / 28);
  } else if (windFlow && primaryWind) {
    const isUpper = primaryWind.level === '700hPa';
    const color = isUpper ? '#16a34a' : '#0284c7';
    const toDir = tamilDirection(primaryWind.bearing);
    const fromDir = tamilDirection((primaryWind.bearing + 180) % 360);
    const z = Math.max(3, Math.min(13, map.getZoom()));
    const halfSpanKm = Math.max(12, Math.min(900, 1200 / Math.pow(2, z - 4)));
    const laneStepKm = halfSpanKm * 0.28;
    const perpBearing = (primaryWind.bearing + 90) % 360;
    const anchor: [number, number] = [targetLat, targetLon];

    [-2, -1, 0, 1, 2].forEach((lane) => {
      const laneOrigin =
        lane === 0
          ? anchor
          : destination(
              anchor,
              lane > 0 ? perpBearing : (perpBearing + 180) % 360,
              Math.abs(lane) * laneStepKm,
            );
      const startLl = destination(laneOrigin, (primaryWind.bearing + 180) % 360, halfSpanKm);
      const endLl = destination(laneOrigin, primaryWind.bearing, halfSpanKm);
      const isCenter = lane === 0;
      const linePts: L.Point[] = [];
      for (let i = 0; i <= 10; i += 1) {
        const ll = destination(startLl, primaryWind.bearing, (halfSpanKm * 2 * i) / 10);
        linePts.push(projectPt(ll[0], ll[1]));
      }

      ctx.save();
      ctx.setLineDash([4, 10]);
      ctx.lineDashOffset = windFlowDashOffset;
      ctx.lineCap = 'round';
      ctx.beginPath();
      linePts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = isCenter ? 5.8 : 4.2;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.globalAlpha = isCenter ? 0.96 : 0.65;
      ctx.lineWidth = isCenter ? 3.4 : 2.1;
      ctx.stroke();
      ctx.restore();

      (isCenter ? [0.22, 0.5, 0.78] : [0.35, 0.7]).forEach((f) => {
        const cp = destination(startLl, primaryWind.bearing, halfSpanKm * 2 * f);
        const pp = projectPt(cp[0], cp[1]);
        drawChevronCanvas(ctx, pp.x, pp.y, primaryWind.bearing, color, isCenter ? 20 : 14);
      });

      const sp = projectPt(startLl[0], startLl[1]);
      const ep = projectPt(endLl[0], endLl[1]);
      if (isCenter) {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0f172a';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        drawChip(ctx, sp.x, sp.y + 18, `இங்கிருந்து: ${fromDir.ta} (${fromDir.en})`, 'rgba(15,23,42,0.9)', '#f8fafc', 'rgba(248,250,252,0.7)');
        drawWindArrowCanvas(ctx, ep.x, ep.y, primaryWind.bearing, color, 28);
        drawChip(ctx, ep.x, ep.y - 20, `நோக்கி: ${toDir.ta} (${toDir.en})`, 'rgba(15,23,42,0.9)', '#f8fafc', color);
      }
    });
  }

  // 8. Wind vector arrows (10m blue + 700hPa green)
  if (windOverlay && surfaceWind) {
    const offsets: Array<[number, number]> = [
      [0, 0],
      [0.45, 0],
      [-0.45, 0],
      [0, 0.55],
      [0, -0.55],
    ];
    offsets.forEach(([dLat, dLon], idx) => {
      const p = projectPt(targetLat + dLat, targetLon + dLon);
      drawWindArrowCanvas(ctx, p.x, p.y, surfaceWind.bearing, '#0284c7', idx === 0 ? 38 : 26);
    });
    if (steeringWind && steeringWind.level === '700hPa') {
      const p = projectPt(targetLat + 0.12, targetLon - 0.12);
      drawWindArrowCanvas(ctx, p.x, p.y, steeringWind.bearing, '#16a34a', 34);
    }
  }

  // 9. Measure line & distance chips
  if (measurePoints.length >= 2) {
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    measurePoints.forEach((pt, idx) => {
      const p = projectPt(pt[0], pt[1]);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();

    for (let i = 1; i < measurePoints.length; i += 1) {
      const a = measurePoints[i - 1];
      const b = measurePoints[i];
      const dist = haversineDistanceKm(a, b);
      const mid = projectPt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      drawChip(ctx, mid.x, mid.y, `${dist < 10 ? dist.toFixed(1) : Math.round(dist)} km`, '#1e293b', '#fef3c7');
    }
  }
  measurePoints.forEach((pt, idx) => {
    const p = projectPt(pt[0], pt[1]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = idx === 0 ? '#16a34a' : '#f59e0b';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // 10. User freehand pencil drawings
  drawings.forEach((stroke) => {
    if (stroke.points.length < 2) return;
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.weight;
    ctx.globalAlpha = 0.96;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    stroke.points.forEach((pt, idx) => {
      const p = projectPt(pt[0], pt[1]);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.restore();
  });

  // 11. Top-left compact live weather brief card (when Clouds/Wind/Flow active)
  if (showBrief && brief) {
    const boxX = 12;
    const boxY = 48;
    const boxW = Math.min(310, width - 24);
    ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
    const headLines = wrapText(ctx, brief.headline, boxW - 22, 3);
    const boxH = 44 + headLines.length * 14 + (brief.stormAlert ? 22 : 0) + 20;

    ctx.save();
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 11);
    ctx.fillStyle = 'rgba(255, 253, 249, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(`${brief.statusEmoji} ${brief.placeLabel} · ${brief.statusLabel}`, boxX + 10, boxY + 9);

    let y = boxY + 28;
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#1e293b';
    headLines.forEach((ln) => {
      ctx.fillText(ln, boxX + 10, y);
      y += 14;
    });
    if (brief.stormAlert) {
      y += 2;
      ctx.fillStyle = '#9a3412';
      ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`⚠ ${brief.stormAlert}`, boxX + 10, y);
      y += 18;
    }
    ctx.fillStyle = '#475569';
    ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
    const meta = [
      brief.cloudStrengthLabel,
      brief.pressureNote ?? '',
    ]
      .filter(Boolean)
      .join(' · ');
    ctx.fillText(meta, boxX + 10, boxY + boxH - 17);
    ctx.restore();
  }

  // 12. Header stamp bar (top-left/right metadata)
  const istNow = new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const satTime = satFrame ? ` · Himawari-9 ${formatSatelliteTime(satFrame.time)} IST` : '';
  const frameTag = frameLabel ? ` · ${frameLabel}` : '';
  const stamp = `TN SPARK CV Lab · SAT Map · ${locationLabel} · ${istNow} IST${satTime}${frameTag}`;
  ctx.save();
  ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
  const tw = Math.min(width - 24, ctx.measureText(stamp).width + 20);
  drawRoundedRect(ctx, 12, 10, tw, 26, 13);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(stamp, 22, 23, tw - 20);
  ctx.restore();

  // 13. Compass rose (bottom-right)
  drawCompassCanvas(
    ctx,
    width - 54,
    height - 54,
    40,
    (windOverlay || windFlow) && primaryWind ? primaryWind.bearing : null,
  );

  // 14. Tiny attribution footer
  ctx.save();
  ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
  const attr = 'OSM · Himawari-9 (NASA GIBS) · RainViewer · Open-Meteo';
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  const aw = ctx.measureText(attr).width + 12;
  drawRoundedRect(ctx, 10, height - 22, aw, 16, 4);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(attr, 16, height - 14);
  ctx.restore();

  // 15. Subtle repeating diagonal watermark: "TNSPARK CV Lab"
  ctx.save();
  const wmText = 'TNSPARK CV Lab';
  ctx.font = '800 18px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const stepX = 240;
  const stepY = 150;
  const angle = (-24 * Math.PI) / 180;
  for (let y = -stepY; y < height + stepY; y += stepY) {
    const offsetX = (Math.floor(y / stepY) % 2) * (stepX / 2);
    for (let x = -stepX; x < width + stepX; x += stepX) {
      ctx.save();
      ctx.translate(x + offsetX, y);
      ctx.rotate(angle);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.lineWidth = 2.5;
      ctx.strokeText(wmText, 0, 0);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillText(wmText, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();

  // 16. Crisp corner watermark badge (bottom-left, above attribution)
  ctx.save();
  ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
  const badgeText = 'TNSPARK CV Lab';
  const bw = ctx.measureText(badgeText).width + 20;
  const bx = 10;
  const by = height - 50;
  drawRoundedRect(ctx, bx, by, bw, 23, 6);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, bx + 10, by + 12);
  ctx.restore();

  return canvas;
}

/**
 * Capture the entire visible SAT map (base tiles, clouds, radar, wind arrows,
 * dotted wind flow, measure lines, user freehand drawings, compass, brief)
 * and trigger a PNG download.
 */
export async function downloadSatMapPng(params: MapExportParams): Promise<boolean> {
  const safeName = params.locationLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'map';
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const filename = `tnspark-sat-${safeName}-${stamp}.png`;

  const triggerDownload = (canvas: HTMLCanvasElement): boolean => {
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  };

  try {
    const canvas = await renderScene(params, true);
    return triggerDownload(canvas);
  } catch {
    // If an external tile server tainted the canvas without CORS headers,
    // re-render safely with all local clouds, wind, flow, drawings, and compass intact.
    const fallback = await renderScene(params, false);
    return triggerDownload(fallback);
  }
}

/**
 * Capture an 8-frame looping animated GIF (`.gif`) of the SAT map, advancing
 * through Himawari-9 cloud frames (when available) and animating dotted wind
 * flow lines. Every frame carries the `TNSPARK CV Lab` watermark.
 */
export async function downloadSatMapGif(
  params: MapExportParams,
  options: {
    frameCount?: number;
    delayMs?: number;
    maxWidth?: number;
    onProgress?: (current: number, total: number) => void;
  } = {},
): Promise<boolean> {
  const frameCount = Math.max(2, Math.min(12, Math.round(options.frameCount ?? 8)));
  const delayMs = Math.max(200, Math.round(options.delayMs ?? 550));
  const maxWidth = Math.max(360, Math.round(options.maxWidth ?? 780));

  const safeName =
    params.locationLabel
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'map';
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const filename = `tnspark-sat-${safeName}-${frameCount}frames-${stamp}.gif`;

  const satTotal = params.satSet?.frames.length ?? 0;

  const buildFrames = async (includeExternalTiles: boolean) => {
    const frames: Array<{ rgba: Uint8ClampedArray; delayMs: number }> = [];
    let gifW = 0;
    let gifH = 0;
    const scaleCanvas = document.createElement('canvas');
    const scaleCtx = scaleCanvas.getContext('2d');
    if (!scaleCtx) throw new Error('Canvas 2D context is not available.');

    for (let i = 0; i < frameCount; i += 1) {
      options.onProgress?.(i + 1, frameCount);
      const satIndex =
        satTotal >= 2
          ? Math.round((i / (frameCount - 1)) * (satTotal - 1))
          : params.satFrameIndex;
      const dashOffset = -((i * 14) / frameCount) * 2;
      const canvas = await renderScene(
        {
          ...params,
          satFrameIndex: satIndex,
          windFlowDashOffset: dashOffset,
          frameLabel: `${i + 1}/${frameCount}`,
        },
        includeExternalTiles,
      );

      if (i === 0) {
        const ratio = Math.min(1, maxWidth / canvas.width);
        gifW = Math.max(160, Math.round(canvas.width * ratio));
        gifH = Math.max(120, Math.round(canvas.height * ratio));
        scaleCanvas.width = gifW;
        scaleCanvas.height = gifH;
      }

      scaleCtx.clearRect(0, 0, gifW, gifH);
      scaleCtx.drawImage(canvas, 0, 0, gifW, gifH);
      const imgData = scaleCtx.getImageData(0, 0, gifW, gifH);
      frames.push({ rgba: imgData.data, delayMs });

      // Yield to keep the UI responsive while rendering 8 frames.
      await new Promise((r) => window.setTimeout(r, 0));
    }

    return { gifW, gifH, frames };
  };

  let built: { gifW: number; gifH: number; frames: Array<{ rgba: Uint8ClampedArray; delayMs: number }> };
  try {
    built = await buildFrames(true);
  } catch {
    built = await buildFrames(false);
  }

  const bytes = encodeAnimatedGifBytes(built.gifW, built.gifH, built.frames);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'image/gif' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
