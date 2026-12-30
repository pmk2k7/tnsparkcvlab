import L from 'leaflet';
import { sampleWindGrid, windSpeedColor, type WindGrid } from './windGrid';

/**
 * Draw crisp static curved wind streamlines across a Canvas 2D surface.
 * Used by PNG & 8-frame GIF snapshot export so exported images match the live map.
 */
export function drawStaticWindStreamlines(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  map: L.Map,
  grid: WindGrid,
  phase = 0,
) {
  const cols = Math.max(8, Math.min(18, Math.round(width / 82)));
  const rows = Math.max(6, Math.min(12, Math.round(height / 76)));
  const steps = 10;
  const maxAge = steps;
  const stepPx = Math.max(3.5, Math.min(7.5, Math.min(width, height) / 100));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      let x = ((c + 0.5) / cols) * width;
      let y = ((r + 0.5) / rows) * height;
      const startLl = map.containerPointToLatLng(L.point(x, y));
      const initial = sampleWindGrid(grid, startLl.lat, startLl.lng);
      if (!initial || initial.speedKmh < 1) continue;

      const shift = (phase % 1) * stepPx * 2.2;
      const norm = Math.max(1, initial.speedKmh);
      x += (initial.u / norm) * shift;
      y -= (initial.v / norm) * shift;

      const pts: Array<[number, number]> = [[x, y]];
      let lastU = initial.u;
      let lastV = initial.v;
      let totalSpeed = initial.speedKmh;
      let count = 1;

      for (let s = 0; s < maxAge; s += 1) {
        const ll = map.containerPointToLatLng(L.point(x, y));
        const vec = sampleWindGrid(grid, ll.lat, ll.lng);
        if (!vec || vec.speedKmh < 0.8) break;
        const mag = Math.max(1, vec.speedKmh);
        const advance = stepPx * (0.65 + Math.min(1.4, vec.speedKmh / 35));
        x += (vec.u / mag) * advance;
        y -= (vec.v / mag) * advance;
        if (x < -10 || y < -10 || x > width + 10 || y > height + 10) break;
        pts.push([x, y]);
        lastU = vec.u;
        lastV = vec.v;
        totalSpeed += vec.speedKmh;
        count += 1;
      }

      if (pts.length < 2) continue;
      const avgSpeed = totalSpeed / count;
      const color = windSpeedColor(avgSpeed);

      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = 1.9;
      ctx.stroke();
      ctx.setLineDash([]);

      const tip = pts[pts.length - 1];
      const ang = Math.atan2(lastU, lastV);
      ctx.save();
      ctx.translate(tip[0], tip[1]);
      ctx.rotate(ang);
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(0, -4.5);
      ctx.lineTo(-3.2, 2.5);
      ctx.lineTo(3.2, 2.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}
