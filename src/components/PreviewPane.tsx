import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { stage } from '../lib/stage';
import { mapState } from '../lib/mapState';
import { useLab } from '../lib/store';
import { Runner } from '../lib/executor';
import { RunControls } from './RunControls';
import { MapPane } from './MapPane';
import { PixelInspector, type HoverInfo } from './PixelInspector';
import { RunLog } from './RunLog';
import { PairDialog } from './PairDialog';

const UI_FONT = '"Segoe UI", Inter, system-ui, sans-serif';

type Param = {
  blockId: string;
  blockType: string;
  label: string;
  kind: 'number' | 'select';
  field: string;
  value: number | string;
  min?: number;
  max?: number;
  step?: number;
  options?: [string, string][];
};

function collectParams(workspace: any): Param[] {
  if (!workspace) return [];
  const params: Param[] = [];
  const blocks = workspace.getAllBlocks(false);
  for (const b of blocks) {
    if (b.type === 'image_rgb') {
      params.push({ blockId: b.id, blockType: b.type, label: 'RGB · Red', kind: 'number', field: 'R', value: Number(b.getFieldValue('R')), min: 0, max: 200, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'RGB · Green', kind: 'number', field: 'G', value: Number(b.getFieldValue('G')), min: 0, max: 200, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'RGB · Blue', kind: 'number', field: 'B', value: Number(b.getFieldValue('B')), min: 0, max: 200, step: 1 });
    } else if (b.type === 'image_grayscale') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Grayscale · method', kind: 'select', field: 'METHOD', value: String(b.getFieldValue('METHOD')), options: [['luminosity', 'luminosity'], ['average', 'average'], ['lightness', 'lightness']] });
    } else if (b.type === 'image_threshold') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Threshold · level', kind: 'number', field: 'LEVEL', value: Number(b.getFieldValue('LEVEL')), min: 0, max: 255, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'Threshold · method', kind: 'select', field: 'METHOD', value: String(b.getFieldValue('METHOD')), options: [['binary', 'binary'], ['otsu', 'otsu']] });
    } else if (b.type === 'image_edge') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Edge · kernel', kind: 'select', field: 'KERNEL', value: String(b.getFieldValue('KERNEL')), options: [['sobel', 'sobel'], ['prewitt', 'prewitt'], ['laplacian', 'laplacian']] });
    } else if (b.type === 'image_transparent') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Transparent · level', kind: 'number', field: 'LEVEL', value: Number(b.getFieldValue('LEVEL')), min: 0, max: 255, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'Transparent · mode', kind: 'select', field: 'MODE', value: String(b.getFieldValue('MODE')), options: [['below', 'below'], ['above', 'above']] });
    } else if (b.type === 'seg_chroma_key') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Chroma · R', kind: 'number', field: 'R', value: Number(b.getFieldValue('R')), min: 0, max: 255, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'Chroma · G', kind: 'number', field: 'G', value: Number(b.getFieldValue('G')), min: 0, max: 255, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'Chroma · B', kind: 'number', field: 'B', value: Number(b.getFieldValue('B')), min: 0, max: 255, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'Chroma · tolerance', kind: 'number', field: 'TOL', value: Number(b.getFieldValue('TOL')), min: 0, max: 100, step: 1 });
    } else if (b.type === 'seg_blur') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Blur · type', kind: 'select', field: 'TYPE', value: String(b.getFieldValue('TYPE')), options: [['gaussian', 'gaussian'], ['box', 'box']] });
      params.push({ blockId: b.id, blockType: b.type, label: 'Blur · size', kind: 'select', field: 'SIZE', value: String(b.getFieldValue('SIZE')), options: [['3', '3'], ['5', '5'], ['7', '7']] });
    } else if (b.type === 'seg_erode') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Erode · iters', kind: 'number', field: 'ITERS', value: Number(b.getFieldValue('ITERS')), min: 1, max: 5, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'Erode · size', kind: 'select', field: 'SIZE', value: String(b.getFieldValue('SIZE')), options: [['3', '3'], ['5', '5']] });
    } else if (b.type === 'seg_dilate') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Dilate · iters', kind: 'number', field: 'ITERS', value: Number(b.getFieldValue('ITERS')), min: 1, max: 5, step: 1 });
      params.push({ blockId: b.id, blockType: b.type, label: 'Dilate · size', kind: 'select', field: 'SIZE', value: String(b.getFieldValue('SIZE')), options: [['3', '3'], ['5', '5']] });
    } else if (b.type === 'seg_alpha') {
      params.push({ blockId: b.id, blockType: b.type, label: 'Alpha · mode', kind: 'select', field: 'MODE', value: String(b.getFieldValue('MODE')), options: [['set', 'set'], ['clear', 'clear']] });
      params.push({ blockId: b.id, blockType: b.type, label: 'Alpha · value', kind: 'number', field: 'VAL', value: Number(b.getFieldValue('VAL')), min: 0, max: 255, step: 1 });
    }
  }
  return params;
}

export function PreviewPane() {
  const version = useSyncExternalStore(stage.subscribe, stage.getVersion);
  useSyncExternalStore(mapState.subscribe, mapState.getVersion);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fitRef = useRef<{ dx: number; dy: number; dw: number; dh: number }>({ dx: 0, dy: 0, dw: 0, dh: 0 });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [params, setParams] = useState<Param[]>([]);
  const flash = useLab((s) => s.flash);
  const [flashing, setFlashing] = useState(false);
  const workspace = useLab((s) => s.workspace);
  const runnerRef = useRef<Runner | null>(null);
  const debounceRef = useRef<number | null>(null);

  // Full-window layout: two equal canvases, leaving room for the live slider panel.
  const fsSideW = params.length ? 320 : 0;
  const fsBodyW = Math.max(360, Math.min(window.innerWidth - 60, window.innerWidth * 0.95));
  const fsGapW = params.length ? 32 : 16;
  const fsW = Math.max(180, Math.floor((fsBodyW - fsSideW - fsGapW - 48) / 2));
  const fsH = Math.max(
    180,
    Math.floor(Math.min(window.innerHeight - 150, window.innerHeight * 0.9 - 48)),
  );

  const drawFullscreen = (
    canvas: HTMLCanvasElement | null,
    source: HTMLCanvasElement,
    withText: boolean,
  ) => {
    if (!canvas || !stage.hasImage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(fsW * dpr);
    canvas.height = Math.round(fsH * dpr);
    canvas.style.width = `${fsW}px`;
    canvas.style.height = `${fsH}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, fsW, fsH);
    ctx.fillStyle = '#F2EDE2';
    roundRect(ctx, 0, 0, fsW, fsH, 12);
    ctx.fill();

    const scale = Math.min(fsW / stage.width, fsH / stage.height);
    const dw = stage.width * scale;
    const dh = stage.height * scale;
    const dx = (fsW - dw) / 2;
    const dy = (fsH - dh) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, dx, dy, dw, dh);
    if (withText && stage.displayText) {
      drawDisplayText(ctx, stage.displayText, dx, dy, dw, dh);
    }
  };

  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setSize({ w: element.clientWidth, h: element.clientHeight });
    });
    observer.observe(element);
    setSize({ w: element.clientWidth, h: element.clientHeight });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!flash) return;
    setFlashing(true);
    const timer = window.setTimeout(() => setFlashing(false), 220);
    return () => window.clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const width = Math.max(1, size.w);
    const height = Math.max(1, size.h);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const pad = 14;

    if (width < pad * 2 + 8 || height < pad * 2 + 8) return;

    if (!stage.hasImage) {
      fitRef.current = { dx: pad, dy: pad, dw: width - pad * 2, dh: height - pad * 2 };
      ctx.fillStyle = '#F2EDE2';
      roundRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 12);
      ctx.fill();
      ctx.fillStyle = '#8A8577';
      ctx.font = `600 13px ${UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Press Run to load a picture', width / 2, height / 2);
      return;
    }

    const availableW = width - pad * 2;
    const availableH = height - pad * 2;
    const scale = Math.min(availableW / stage.width, availableH / stage.height);
    const dw = stage.width * scale;
    const dh = stage.height * scale;
    const dx = (width - dw) / 2;
    const dy = (height - dh) / 2;
    fitRef.current = { dx, dy, dw, dh };

    ctx.fillStyle = '#F2EDE2';
    roundRect(ctx, dx - 2, dy - 2, dw + 4, dh + 4, 10);
    ctx.fill();

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(stage.frameCanvas, dx, dy, dw, dh);
    if (stage.displayText) drawDisplayText(ctx, stage.displayText, dx, dy, dw, dh);
  }, [version, size]);

  const handlePointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!stage.hasImage) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const { dx, dy, dw, dh } = fitRef.current;
    if (dw <= 0 || x < dx || x > dx + dw || y < dy || y > dy + dh) {
      setHover(null);
      return;
    }
    const sx = Math.min(stage.width - 1, Math.max(0, Math.floor(((x - dx) / dw) * stage.width)));
    const sy = Math.min(stage.height - 1, Math.max(0, Math.floor(((y - dy) / dh) * stage.height)));
    const pixel = stage.getPixel(sx, sy);
    if (!pixel) {
      setHover(null);
      return;
    }
    setHover({ x: sx, y: sy, r: pixel.r, g: pixel.g, b: pixel.b, a: pixel.a, cx: x, cy: y });
  };

  const openFullscreen = () => {
    setParams(collectParams(workspace));
    setFullscreen(true);
  };

  const rerun = () => {
    if (!workspace) return;
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      const runner = new Runner(workspace, {
        log: (text, kind) => useLab.getState().addLog(text, kind),
        setRunning: (value) => useLab.getState().setRunning(value),
        highlight: () => undefined,
        shutter: () => useLab.getState().triggerFlash(),
      });
      runnerRef.current = runner;
      void runner.start();
    }, 80);
  };

  const updateParam = (p: Param, newValue: number | string) => {
    const block = workspace?.getBlockById(p.blockId);
    if (block) block.setFieldValue(newValue, p.field);
    setParams((prev) => prev.map((x) => (x === p ? { ...x, value: newValue } : x)));
    rerun();
  };

  // Close the right-click menu on outside click / Escape, and reset it when fullscreen closes.
  useEffect(() => {
    if (!fullscreen) {
      setContextMenu(null);
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      setContextMenu(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (contextMenu) {
        setContextMenu(null);
        return;
      }
      setFullscreen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [fullscreen, contextMenu]);

  const mapActive = mapState.active;

  return (
    <aside className="preview-pane">
      <div className="preview-head">
        <h2>Preview</h2>
        <span className="preview-tag">
          {stage.hasImage ? `${stage.label} · ${stage.width}×${stage.height}` : 'No image'}
        </span>
      </div>

      <div className="stage-wrap" ref={wrapRef}>
        {mapActive ? (
          !fullscreen && <MapPane className="stage-map" />
        ) : (
          <>
            <canvas
              ref={canvasRef}
              className="stage-canvas"
              onPointerMove={handlePointer}
              onPointerLeave={() => setHover(null)}
            />
            {hover && (
              <span
                className="crosshair"
                style={{ left: hover.cx, top: hover.cy }}
                aria-hidden="true"
              />
            )}
            <div className={`shutter ${flashing ? 'on' : ''}`} aria-hidden="true" />
          </>
        )}
      </div>

      <RunControls onFullW={openFullscreen} onPairM={() => setPairOpen(true)} />
      <PixelInspector hover={hover} />
      <RunLog />
      <PairDialog open={pairOpen} onClose={() => setPairOpen(false)} />

      {fullscreen && (
        <div className="fullscreen-overlay" onClick={() => setFullscreen(false)}>
          {contextMenu && !mapActive && (
            <div
              ref={menuRef}
              role="menu"
              onClick={(event) => event.stopPropagation()}
              style={{
                position: 'fixed',
                left: contextMenu.x,
                top: contextMenu.y,
                zIndex: 10000,
                minWidth: 148,
                padding: 4,
                borderRadius: 8,
                border: '1px solid #D8CEBB',
                background: '#FFFDF9',
                boxShadow: '0 8px 24px rgba(30, 41, 59, 0.18)',
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  stage.savePng();
                  setContextMenu(null);
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  padding: '8px 10px',
                  border: 0,
                  borderRadius: 6,
                  background: 'transparent',
                  color: '#1E293B',
                  font: '600 13px "Segoe UI", Inter, system-ui, sans-serif',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                Save PNG
              </button>
            </div>
          )}
          <button
            type="button"
            className={`fullscreen-close ${mapActive ? 'map-active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setFullscreen(false);
            }}
          >
            ✕ Close
          </button>
          <div
            className={`fullscreen-body ${mapActive ? 'map-mode' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            {mapActive ? (
              <>
                <div className="fullscreen-map-wrap">
                  <span
                    style={{
                      display: 'block',
                      marginBottom: 6,
                      font: `700 10px ${UI_FONT}`,
                      letterSpacing: '.12em',
                      color: '#8A8577',
                    }}
                  >
                    ORIGINAL
                  </span>
                  <MapPane fullscreen variant="original" className="fullscreen-map" />
                </div>
                <div className="fullscreen-map-wrap">
                  <span
                    style={{
                      display: 'block',
                      marginBottom: 6,
                      font: `700 10px ${UI_FONT}`,
                      letterSpacing: '.12em',
                      color: '#8A8577',
                    }}
                  >
                    PROCESSING MAP
                  </span>
                  <MapPane fullscreen className="fullscreen-map" />
                </div>
              </>
            ) : (
              <>
            <div className="fullscreen-canvas-wrap">
              <span
                style={{
                  display: 'block',
                  marginBottom: 6,
                  font: `700 10px ${UI_FONT}`,
                  letterSpacing: '.12em',
                  color: '#8A8577',
                }}
              >
                ORIGINAL
              </span>
              <canvas
                className="fullscreen-canvas"
                ref={(c) => drawFullscreen(c, stage.sourceCanvas, false)}
              />
            </div>
            <div className="fullscreen-canvas-wrap">
              <span
                style={{
                  display: 'block',
                  marginBottom: 6,
                  font: `700 10px ${UI_FONT}`,
                  letterSpacing: '.12em',
                  color: '#8A8577',
                }}
              >
                PROCESSED
              </span>
              <canvas
                className="fullscreen-canvas"
                onContextMenu={(event) => {
                  event.preventDefault();
                  setContextMenu({ x: event.clientX, y: event.clientY });
                }}
                ref={(c) => drawFullscreen(c, stage.frameCanvas, true)}
              />
            </div>
            {params.length > 0 && (
              <div className="fullscreen-side">
                <h3>Adjust &amp; preview live</h3>
                {params.map((p, i) => (
                  <div className="fs-param" key={i}>
                    <label>{p.label}</label>
                    {p.kind === 'number' ? (
                      <input
                        type="range"
                        min={p.min}
                        max={p.max}
                        step={p.step}
                        value={p.value as number}
                        onChange={(e) => updateParam(p, Number(e.target.value))}
                      />
                    ) : (
                      <select
                        value={p.value as string}
                        onChange={(e) => updateParam(p, e.target.value)}
                      >
                        {p.options?.map(([label, val]) => (
                          <option key={val} value={val}>
                            {label}
                          </option>
                        ))}
                      </select>
                    )}
                    {p.kind === 'number' && <span className="fs-val">{p.value}</span>}
                  </div>
                ))}
              </div>
            )}
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  if (w <= 0 || h <= 0) return;
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** Draw the `show` block text on top of the preview canvas. */
function drawDisplayText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!text) return;
  const size = Math.max(20, Math.min(64, Math.round(Math.min(w, h) * 0.12)));
  const pad = Math.max(8, size * 0.25);
  ctx.save();
  ctx.font = `700 ${size}px ${UI_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  // Pin the result to the top-left corner of the frame.
  const tx = x + pad;
  const ty = y + pad;
  // Dark outline so the text stays readable on any picture.
  ctx.lineWidth = Math.max(3, size * 0.12);
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.lineJoin = 'round';
  ctx.strokeText(text, tx, ty);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(text, tx, ty);
  ctx.restore();
}
