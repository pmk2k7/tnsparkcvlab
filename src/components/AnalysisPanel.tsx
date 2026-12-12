import React, { useEffect, useRef, useState } from 'react';
import { stage } from '../lib/stage';

type Pt = { x: number; y: number };
type Tool = 'none' | 'ruler' | 'angle' | 'circle' | 'profile';

export function AnalysisPanel() {
  const [open, setOpen] = useState(false);
  const [tool, setTool] = useState<Tool>('none');
  const [pts, setPts] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [pxPerKm, setPxPerKm] = useState(1);
  const [bounds, setBounds] = useState({ north: 0, south: 0, west: 0, east: 0 });
  const [hist, setHist] = useState<{ r: number[]; g: number[]; b: number[]; l: number[] } | null>(
    null,
  );
  const [profile, setProfile] = useState<number[] | null>(null);
  const [compare, setCompare] = useState(50);
  const [showCompare, setShowCompare] = useState(false);
  const [zoom, setZoom] = useState(1);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (open) drawOverlay();
    }, 400);
    return () => window.clearInterval(id);
  }, [open, tool, pts, cursor, compare, showCompare, zoom]);

  function getFrame() {
    return stage.frame;
  }
  function toFramePt(e: React.MouseEvent<HTMLCanvasElement>): Pt | null {
    const c = canvasRef.current;
    const f = getFrame();
    if (!c || !f) return null;
    const r = c.getBoundingClientRect();
    const x = (e.clientX - r.left) * (f.width / r.width);
    const y = (e.clientY - r.top) * (f.height / r.height);
    return { x: Math.max(0, Math.min(f.width - 1, x)), y: Math.max(0, Math.min(f.height - 1, y)) };
  }

  function computeHistogram() {
    const f = getFrame();
    if (!f) return;
    const d = f.data;
    const r = Array(256).fill(0),
      g = Array(256).fill(0),
      b = Array(256).fill(0),
      l = Array(256).fill(0);
    for (let i = 0; i < d.length; i += 4) {
      r[d[i]]++;
      g[d[i + 1]]++;
      b[d[i + 2]]++;
      const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      l[Math.max(0, Math.min(255, lum))]++;
    }
    setHist({ r, g, b, l });
  }

  function sampleProfile(a: Pt, b: Pt) {
    const f = getFrame();
    if (!f) return;
    const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
    const vals: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = Math.round(a.x + (b.x - a.x) * t);
      const y = Math.round(a.y + (b.y - a.y) * t);
      const idx = (y * f.width + x) * 4;
      const d = f.data;
      vals.push(Math.round(0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2]));
    }
    setProfile(vals);
  }

  function drawOverlay() {
    const c = canvasRef.current;
    const f = getFrame();
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    if (!f) {
      c.width = 480;
      c.height = 270;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#aaa';
      ctx.fillText('Load an image to analyze', 20, 30);
      return;
    }
    c.width = f.width;
    c.height = f.height;
    if (showCompare) {
      const orig = stage.sourceCanvas;
      ctx.drawImage(orig, 0, 0, f.width, f.height);
      const split = Math.round((compare / 100) * f.width);
      ctx.save();
      ctx.beginPath();
      ctx.rect(split, 0, f.width - split, f.height);
      ctx.clip();
      ctx.putImageData(f, 0, 0);
      ctx.restore();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(split, 0);
      ctx.lineTo(split, f.height);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(split - 24, 10, 48, 18);
      ctx.fillStyle = '#111';
      ctx.fillText('before|after', split - 22, 23);
    } else {
      ctx.putImageData(f, 0, 0);
    }
    ctx.strokeStyle = '#00e5ff';
    ctx.fillStyle = '#00e5ff';
    ctx.lineWidth = 2;
    const drawPt = (p: Pt, label?: string) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
      if (label) {
        ctx.fillText(label, p.x + 6, p.y - 6);
      }
    };
    if (tool === 'ruler' && pts[0] && (pts[1] || cursor)) {
      const b = pts[1] || cursor!;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      drawPt(pts[0], 'A');
      drawPt(b, 'B');
    }
    if (tool === 'angle' && pts[0]) {
      const b = pts[1] || cursor;
      const cpt = pts[2] || (pts[1] && cursor ? cursor : null);
      if (b) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        drawPt(pts[0], 'A');
        drawPt(b, 'B');
      }
      if (b && cpt) {
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(cpt.x, cpt.y);
        ctx.stroke();
        drawPt(cpt, 'C');
      }
    }
    if (tool === 'circle' && pts[0] && (pts[1] || cursor)) {
      const b = pts[1] || cursor!;
      const rad = Math.hypot(b.x - pts[0].x, b.y - pts[0].y);
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, rad, 0, Math.PI * 2);
      ctx.stroke();
      drawPt(pts[0], 'O');
      drawPt(b, 'R');
    }
    if (tool === 'profile' && pts[0] && (pts[1] || cursor)) {
      const b = pts[1] || cursor!;
      ctx.strokeStyle = '#ffeb3b';
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      drawPt(pts[0], 'P1');
      drawPt(b, 'P2');
    }
  }

  function onClick(e: React.MouseEvent<HTMLCanvasElement>) {
    const p = toFramePt(e);
    if (!p) return;
    if (tool === 'ruler' || tool === 'profile' || tool === 'circle') {
      if (pts.length === 0) setPts([p]);
      else {
        const next = [pts[0], p];
        setPts(next);
        if (tool === 'profile') sampleProfile(next[0], next[1]);
      }
    } else if (tool === 'angle') {
      if (pts.length < 2) setPts([...pts, p]);
      else setPts([...pts.slice(0, 2), p]);
    }
  }

  function measureText() {
    if (pts.length < 2) return 'Pick points on the image.';
    const a = pts[0],
      b = pts[1];
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    const km = pxPerKm > 0 ? dist / pxPerKm : null;
    if (tool === 'ruler' || tool === 'profile')
      return `Distance: ${dist.toFixed(2)} px${km !== null ? ` | ${km.toFixed(4)} km` : ''}`;
    if (tool === 'circle') {
      const area = Math.PI * dist * dist;
      const areaKm = km !== null ? Math.PI * (dist / pxPerKm) * (dist / pxPerKm) : null;
      return `Radius: ${dist.toFixed(2)} px${km !== null ? ` | ${km.toFixed(4)} km` : ''}  Area: ${area.toFixed(2)} px²${areaKm !== null ? ` | ${areaKm.toFixed(6)} km²` : ''}`;
    }
    if (tool === 'angle' && pts.length >= 3) {
      const c = pts[2];
      const v1 = { x: a.x - b.x, y: a.y - b.y };
      const v2 = { x: c.x - b.x, y: c.y - b.y };
      const ang =
        (Math.acos(
          Math.max(
            -1,
            Math.min(
              1,
              (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1),
            ),
          ),
        ) *
          180) /
        Math.PI;
      return `Angle: ${ang.toFixed(2)}°`;
    }
    return '';
  }

  function latLonText() {
    if (!cursor) return 'x: -, y: -';
    const f = getFrame();
    if (!f) return `x: ${cursor.x.toFixed(0)}, y: ${cursor.y.toFixed(0)}`;
    const { north, south, west, east } = bounds;
    let ll = '';
    if ((north || south || west || east) && (north !== south || east !== west)) {
      const lat = north + (cursor.y / Math.max(1, f.height - 1)) * (south - north);
      const lon = west + (cursor.x / Math.max(1, f.width - 1)) * (east - west);
      ll = ` | lat: ${lat.toFixed(6)}, lon: ${lon.toFixed(6)}`;
    }
    return `x: ${cursor.x.toFixed(1)}, y: ${cursor.y.toFixed(1)}${ll}`;
  }

  const maxHist = hist ? Math.max(1, ...hist.r, ...hist.g, ...hist.b, ...hist.l) : 1;

  return (
    <div style={{ marginTop: 10, border: '1px solid #ddd', borderRadius: 10, background: '#fff' }}>
      <button
        style={{
          width: '100%',
          textAlign: 'left',
          padding: '10px 12px',
          fontWeight: 700,
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
        }}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? '▾' : '▸'} Analysis Tools (measure / histogram / profile / compare)
      </button>
      {open && (
        <div style={{ padding: '0 12px 12px' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            {(['none', 'ruler', 'angle', 'circle', 'profile'] as Tool[]).map((t) => (
              <button
                key={t}
                onClick={() => {
                  setTool(t);
                  setPts([]);
                  setProfile(null);
                }}
                style={{
                  padding: '6px 10px',
                  borderRadius: 8,
                  border: '1px solid #ccc',
                  background: tool === t ? '#0f766e' : '#fff',
                  color: tool === t ? '#fff' : '#222',
                }}
              >
                {t}
              </button>
            ))}
            <button
              onClick={computeHistogram}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #ccc' }}
            >
              Histogram
            </button>
            <button
              onClick={() => setShowCompare((s) => !s)}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid #ccc',
                background: showCompare ? '#0f766e' : '#fff',
                color: showCompare ? '#fff' : '#222',
              }}
            >
              Compare
            </button>
            <button
              onClick={() => {
                setPts([]);
                setProfile(null);
              }}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #ccc' }}
            >
              Clear
            </button>
          </div>
          <div
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              alignItems: 'center',
              marginBottom: 8,
              fontSize: 12,
            }}
          >
            <label>
              px/km{' '}
              <input
                type="number"
                value={pxPerKm}
                onChange={(e) => setPxPerKm(Number(e.target.value) || 1)}
                style={{ width: 80 }}
              />
            </label>
            <label>
              North{' '}
              <input
                type="number"
                value={bounds.north}
                onChange={(e) => setBounds({ ...bounds, north: Number(e.target.value) })}
                style={{ width: 80 }}
              />
            </label>
            <label>
              South{' '}
              <input
                type="number"
                value={bounds.south}
                onChange={(e) => setBounds({ ...bounds, south: Number(e.target.value) })}
                style={{ width: 80 }}
              />
            </label>
            <label>
              West{' '}
              <input
                type="number"
                value={bounds.west}
                onChange={(e) => setBounds({ ...bounds, west: Number(e.target.value) })}
                style={{ width: 80 }}
              />
            </label>
            <label>
              East{' '}
              <input
                type="number"
                value={bounds.east}
                onChange={(e) => setBounds({ ...bounds, east: Number(e.target.value) })}
                style={{ width: 80 }}
              />
            </label>
            {showCompare && (
              <label>
                Compare {compare}%{' '}
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={compare}
                  onChange={(e) => setCompare(Number(e.target.value))}
                />
              </label>
            )}
            <label>
              Zoom {Math.round(zoom * 100)}%{' '}
              <input
                type="range"
                min={25}
                max={300}
                value={Math.round(zoom * 100)}
                onChange={(e) => setZoom(Number(e.target.value) / 100)}
              />
            </label>
          </div>
          <div style={{ fontSize: 12, marginBottom: 6, color: '#333' }}>
            {latLonText()} {tool !== 'none' && <> | {measureText()}</>}
          </div>
          <div
            style={{
              overflow: 'auto',
              maxHeight: 320,
              border: '1px solid #eee',
              borderRadius: 8,
              background: '#111',
            }}
          >
            <canvas
              ref={canvasRef}
              onClick={onClick}
              onMouseMove={(e) => {
                const p = toFramePt(e);
                if (p) setCursor(p);
                drawOverlay();
              }}
              style={{
                display: 'block',
                width: `${zoom * 100}%`,
                maxWidth: zoom === 1 ? '100%' : 'none',
                cursor: 'crosshair',
              }}
            />
          </div>
          {hist && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                Histogram (RGB + Luma)
              </div>
              <svg
                viewBox="0 0 256 100"
                style={{
                  width: '100%',
                  height: 120,
                  background: '#fafafa',
                  border: '1px solid #eee',
                  borderRadius: 8,
                }}
              >
                {hist.l.map((v, i) => (
                  <line
                    key={'l' + i}
                    x1={i}
                    y1={100}
                    x2={i}
                    y2={100 - (v / maxHist) * 100}
                    stroke="#888"
                    strokeWidth="1"
                  />
                ))}
                {hist.r.map((v, i) => (
                  <line
                    key={'r' + i}
                    x1={i}
                    y1={100}
                    x2={i}
                    y2={100 - (v / maxHist) * 100}
                    stroke="rgba(255,0,0,0.5)"
                    strokeWidth="1"
                  />
                ))}
                {hist.g.map((v, i) => (
                  <line
                    key={'g' + i}
                    x1={i}
                    y1={100}
                    x2={i}
                    y2={100 - (v / maxHist) * 100}
                    stroke="rgba(0,160,0,0.5)"
                    strokeWidth="1"
                  />
                ))}
                {hist.b.map((v, i) => (
                  <line
                    key={'b' + i}
                    x1={i}
                    y1={100}
                    x2={i}
                    y2={100 - (v / maxHist) * 100}
                    stroke="rgba(0,80,255,0.5)"
                    strokeWidth="1"
                  />
                ))}
              </svg>
            </div>
          )}
          {profile && (
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                Profile plot (luminance along line)
              </div>
              <svg
                viewBox={`0 0 ${Math.max(2, profile.length - 1)} 255`}
                preserveAspectRatio="none"
                style={{
                  width: '100%',
                  height: 120,
                  background: '#fafafa',
                  border: '1px solid #eee',
                  borderRadius: 8,
                }}
              >
                <polyline
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="2"
                  points={profile.map((v, i) => `${i},${255 - v}`).join(' ')}
                />
              </svg>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
