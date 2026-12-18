import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { stage, type DisplaySize } from '../lib/stage';
import { displayFontSize } from '../lib/displayText';
import { mapState } from '../lib/mapState';
import { useLab } from '../lib/store';
import { Runner } from '../lib/executor';
import { RunControls } from './RunControls';
import { MapPane } from './MapPane';
import { PixelInspector, type HoverInfo } from './PixelInspector';
import { RunLog } from './RunLog';
import { PairDialog } from './PairDialog';
import { trackerState } from '../lib/tracker';
import { detectorState } from '../lib/detector';
import { roiState, drawRoiOverlay } from '../lib/roiTracker';
import { videoControl } from '../lib/videoControl';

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
    const n = (name: string, field: string, min = 0, max = 100, step = 1) =>
      params.push({
        blockId: b.id,
        blockType: b.type,
        label: name,
        kind: 'number',
        field,
        value: Number(b.getFieldValue(field)),
        min,
        max,
        step,
      });
    const s = (name: string, field: string, options: [string, string][]) =>
      params.push({
        blockId: b.id,
        blockType: b.type,
        label: name,
        kind: 'select',
        field,
        value: String(b.getFieldValue(field)),
        options,
      });
    if (b.type === 'image_rgb') {
      n('RGB Red', 'R', 0, 200, 1);
      n('RGB Green', 'G', 0, 200, 1);
      n('RGB Blue', 'B', 0, 200, 1);
    } else if (b.type === 'image_brightness_contrast') {
      n('Brightness', 'BRIGHTNESS', -100, 100, 1);
      n('Contrast', 'CONTRAST', -100, 100, 1);
    } else if (b.type === 'image_grayscale') {
      s('Grayscale method', 'METHOD', [
        ['luminosity', 'luminosity'],
        ['average', 'average'],
        ['lightness', 'lightness'],
      ]);
    } else if (b.type === 'image_hsv') {
      n('HSV Hue', 'H', -180, 180, 1);
      n('HSV Saturation %', 'S', 0, 200, 1);
      n('HSV Value %', 'V', 0, 200, 1);
    } else if (b.type === 'image_lab') {
      n('LAB L', 'L', -100, 100, 1);
      n('LAB A', 'A', -128, 128, 1);
      n('LAB B', 'B', -128, 128, 1);
    } else if (b.type === 'image_histogram') {
      s('Histogram', 'MODE', [
        ['equalize', 'equalize'],
        ['show', 'show'],
      ]);
    } else if (b.type === 'image_threshold') {
      n('Threshold level', 'LEVEL', 0, 255, 1);
      s('Threshold method', 'METHOD', [
        ['binary', 'binary'],
        ['otsu', 'otsu'],
      ]);
    } else if (b.type === 'image_edge') {
      s('Edge kernel', 'KERNEL', [
        ['sobel', 'sobel'],
        ['prewitt', 'prewitt'],
        ['laplacian', 'laplacian'],
        ['canny', 'canny'],
      ]);
      n('Canny T1', 'T1', 0, 255, 1);
      n('Canny T2', 'T2', 0, 255, 1);
    } else if (b.type === 'image_transparent') {
      n('Transparent level', 'LEVEL', 0, 255, 1);
      s('Transparent mode', 'MODE', [
        ['below', 'below'],
        ['above', 'above'],
      ]);
    } else if (b.type === 'image_false_color') {
      s('False R<-', 'R', [
        ['R', 'r'],
        ['G', 'g'],
        ['B', 'b'],
      ]);
      s('False G<-', 'G', [
        ['R', 'r'],
        ['G', 'g'],
        ['B', 'b'],
      ]);
      s('False B<-', 'B', [
        ['R', 'r'],
        ['G', 'g'],
        ['B', 'b'],
      ]);
    } else if (b.type === 'image_compare') {
      n('Compare split %', 'SPLIT', 0, 100, 1);
    } else if (b.type === 'image_profile') {
      n('Profile x1', 'X1', 0, 5000, 1);
      n('Profile y1', 'Y1', 0, 5000, 1);
      n('Profile x2', 'X2', 0, 5000, 1);
      n('Profile y2', 'Y2', 0, 5000, 1);
    } else if (b.type === 'seg_chroma_key') {
      n('Chroma R', 'R', 0, 255, 1);
      n('Chroma G', 'G', 0, 255, 1);
      n('Chroma B', 'B', 0, 255, 1);
      n('Chroma tol', 'TOL', 0, 100, 1);
    } else if (b.type === 'seg_color_mask') {
      s('Color mask', 'COLOR', [
        ['green', 'green'],
        ['red', 'red'],
        ['blue', 'blue'],
        ['yellow', 'yellow'],
      ]);
      n('Color tol', 'TOL', 1, 120, 1);
    } else if (b.type === 'seg_blur') {
      s('Blur type', 'TYPE', [
        ['gaussian', 'gaussian'],
        ['box', 'box'],
      ]);
      s('Blur size', 'SIZE', [
        ['3', '3'],
        ['5', '5'],
        ['7', '7'],
      ]);
    } else if (b.type === 'seg_erode') {
      n('Erode iters', 'ITERS', 1, 5, 1);
      s('Erode size', 'SIZE', [
        ['3', '3'],
        ['5', '5'],
      ]);
    } else if (b.type === 'seg_dilate') {
      n('Dilate iters', 'ITERS', 1, 5, 1);
      s('Dilate size', 'SIZE', [
        ['3', '3'],
        ['5', '5'],
      ]);
    } else if (b.type === 'seg_morphology') {
      s('Morphology', 'OP', [
        ['open', 'open'],
        ['close', 'close'],
      ]);
      n('Morph iters', 'ITERS', 1, 5, 1);
      s('Morph size', 'SIZE', [
        ['3', '3'],
        ['5', '5'],
      ]);
    } else if (b.type === 'seg_remove_small') {
      n('Min area %', 'MIN', 0, 20, 0.05);
    } else if (b.type === 'seg_alpha') {
      s('Alpha mode', 'MODE', [
        ['set', 'set'],
        ['clear', 'clear'],
      ]);
      n('Alpha value', 'VAL', 0, 255, 1);
    } else if (b.type === 'display_measure') {
      s('Measure', 'MODE', [
        ['distance', 'distance'],
        ['angle', 'angle'],
        ['circle', 'circle'],
      ]);
      n('x1', 'X1', 0, 10000, 1);
      n('y1', 'Y1', 0, 10000, 1);
      n('x2', 'X2', 0, 10000, 1);
      n('y2', 'Y2', 0, 10000, 1);
      n('x3', 'X3', 0, 10000, 1);
      n('y3', 'Y3', 0, 10000, 1);
      n('px/km', 'SCALE', 0.0001, 100000, 0.1);
    } else if (b.type === 'display_measure_objects') {
      s('Track A', 'A', [
        ['picked point 1', '__picked1__'],
        ['picked point 2', '__picked2__'],
        ['any detected', 'any'],
        ['person', 'person'],
        ['car', 'car'],
      ]);
      s('Track B', 'B', [
        ['picked point 1', '__picked1__'],
        ['picked point 2', '__picked2__'],
        ['any detected', 'any'],
        ['person', 'person'],
        ['car', 'car'],
      ]);
      n('px/km', 'SCALE', 0.0001, 100000, 0.1);
    } else if (b.type === 'sat_coords') {
      n('North', 'N', -90, 90, 0.0001);
      n('South', 'S', -90, 90, 0.0001);
      n('West', 'W', -180, 180, 0.0001);
      n('East', 'E', -180, 180, 0.0001);
    }
  }
  return params;
}

export function PreviewPane() {
  const version = useSyncExternalStore(stage.subscribe, stage.getVersion);
  useSyncExternalStore(mapState.subscribe, mapState.getVersion);
  const roiVersion = useSyncExternalStore(roiState.subscribe, roiState.getVersion);
  useSyncExternalStore(videoControl.subscribe, () => (videoControl.hasVideo ? 1 : 0) + (videoControl.paused ? 2 : 0) + (videoControl.stopRequested ? 4 : 0));
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fitRef = useRef<{ dx: number; dy: number; dw: number; dh: number }>({
    dx: 0,
    dy: 0,
    dw: 0,
    dh: 0,
  });
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [pairOpen, setPairOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fsDrawRef = useRef<{ dx: number; dy: number; dw: number; dh: number } | null>(null);
  const [params, setParams] = useState<Param[]>([]);
  const [pickTarget, setPickTarget] = useState<string>('none');
  const [roiDrawMode, setRoiDrawMode] = useState(false);
  const [roiNameInput, setRoiNameInput] = useState('');
  const [roiColorInput, setRoiColorInput] = useState('');
  const [showRoiDistance, setShowRoiDistance] = useState(false);
  const [dragRect, setDragRect] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);
  const roiDragStart = useRef<{ x: number; y: number } | null>(null);
  const flash = useLab((s) => s.flash);
  const [flashing, setFlashing] = useState(false);
  const workspace = useLab((s) => s.workspace);
  const runnerRef = useRef<Runner | null>(null);
  const debounceRef = useRef<number | null>(null);

  // Full-window layout: two equal canvases, leaving room for the live slider panel.
  const videoOnlyFs = !mapState.active && stage.sourceKind === 'video';
  const fsSideW = !videoOnlyFs && params.length ? 320 : 0;
  const fsBodyW = Math.max(360, Math.min(window.innerWidth - 60, window.innerWidth * 0.95));
  const fsGapW = !videoOnlyFs && params.length ? 32 : 16;
  const fsW = videoOnlyFs
    ? Math.max(320, Math.floor(window.innerWidth - 24))
    : Math.max(180, Math.floor((fsBodyW - fsSideW - fsGapW - 48) / 2));
  const fsH = videoOnlyFs
    ? Math.max(240, Math.floor(window.innerHeight - 110))
    : Math.max(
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
    if (withText) {
      fsDrawRef.current = { dx, dy, dw, dh };
      drawRoiOverlay(
        ctx,
        roiState.getRois(),
        stage.width,
        stage.height,
        dx,
        dy,
        dw,
        dh,
        roiState.showLabels,
      );
      if (dragRect) {
        const rx = Math.min(dragRect.x0, dragRect.x1);
        const ry = Math.min(dragRect.y0, dragRect.y1);
        const rw = Math.abs(dragRect.x1 - dragRect.x0);
        const rh = Math.abs(dragRect.y1 - dragRect.y0);
        ctx.save();
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.restore();
      }
      if (showRoiDistance) {
        const rois = roiState.getRois();
        if (rois.length >= 2) {
          const a = rois[0].rect; const b = rois[1].rect;
          const ax = a.x + a.width / 2, ay = a.y + a.height / 2;
          const bx = b.x + b.width / 2, by = b.y + b.height / 2;
          const sx1 = dx + (ax / stage.width) * dw;
          const sy1 = dy + (ay / stage.height) * dh;
          const sx2 = dx + (bx / stage.width) * dw;
          const sy2 = dy + (by / stage.height) * dh;
          const dist = Math.round(Math.hypot(ax - bx, ay - by));
          ctx.save();
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath(); ctx.moveTo(sx1, sy1); ctx.lineTo(sx2, sy2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#FDE047';
          ctx.beginPath(); ctx.arc(sx1, sy1, 4, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(sx2, sy2, 4, 0, Math.PI * 2); ctx.fill();
          const mx = (sx1 + sx2) / 2, my = (sy1 + sy2) / 2;
          const label = `${dist}px`;
          ctx.font = '700 14px sans-serif';
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(15,23,42,0.8)';
          ctx.fillRect(mx - tw / 2 - 6, my - 20, tw + 12, 20);
          ctx.fillStyle = '#FDE047';
          ctx.fillText(label, mx - tw / 2, my - 5);
          ctx.restore();
        }
      }
    }
    if (withText && stage.displayText) {
      drawDisplayText(ctx, stage.displayText, dx, dy, dw, dh, stage.displaySize);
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
    if (!workspace) return;
    const refresh = () => setParams(collectParams(workspace));
    refresh();
    workspace.addChangeListener(refresh);
    return () => workspace.removeChangeListener(refresh);
  }, [workspace]);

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
    // A saved project may have been drawn on a differently sized picture.
    roiState.fitToFrame(stage.width, stage.height);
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
    drawRoiOverlay(
      ctx,
      roiState.getRois(),
      stage.width,
      stage.height,
      dx,
      dy,
      dw,
      dh,
      roiState.showLabels,
    );
    if (dragRect) {
      const rx = Math.min(dragRect.x0, dragRect.x1);
      const ry = Math.min(dragRect.y0, dragRect.y1);
      const rw = Math.abs(dragRect.x1 - dragRect.x0);
      const rh = Math.abs(dragRect.y1 - dragRect.y0);
      ctx.save();
      ctx.fillStyle = 'rgba(15, 118, 110, 0.14)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#0F766E';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
    if (showRoiDistance) {
      const rois = roiState.getRois();
      if (rois.length >= 2) {
        const a = rois[0].rect; const b = rois[1].rect;
        const ax = a.x + a.width / 2, ay = a.y + a.height / 2;
        const bx = b.x + b.width / 2, by = b.y + b.height / 2;
        const sx1 = dx + (ax / stage.width) * dw;
        const sy1 = dy + (ay / stage.height) * dh;
        const sx2 = dx + (bx / stage.width) * dw;
        const sy2 = dy + (by / stage.height) * dh;
        const dist = Math.round(Math.hypot(ax - bx, ay - by));
        ctx.save();
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(sx1, sy1); ctx.lineTo(sx2, sy2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#FDE047';
        ctx.beginPath(); ctx.arc(sx1, sy1, 4, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(sx2, sy2, 4, 0, Math.PI * 2); ctx.fill();
        const mx = (sx1 + sx2) / 2, my = (sy1 + sy2) / 2;
        const label = `${dist}px`;
        ctx.font = '700 14px sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(15,23,42,0.8)';
        ctx.fillRect(mx - tw / 2 - 6, my - 20, tw + 12, 20);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(label, mx - tw / 2, my - 5);
        ctx.restore();
      }
    }
    if (stage.displayText) {
      drawDisplayText(ctx, stage.displayText, dx, dy, dw, dh, stage.displaySize);
    }
  }, [version, size, roiVersion, dragRect, showRoiDistance]);

  const canvasPoint = (event: { clientX: number; clientY: number; currentTarget?: EventTarget | null }) => {
    const canvas = (event.currentTarget instanceof HTMLCanvasElement ? event.currentTarget : canvasRef.current);
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const getStagePoint = (event: { clientX: number; clientY: number }) => {
    if (!stage.hasImage) return null;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const { dx, dy, dw, dh } = fitRef.current;
    if (dw <= 0 || x < dx || x > dx + dw || y < dy || y > dy + dh) return null;
    const sx = Math.min(stage.width - 1, Math.max(0, Math.floor(((x - dx) / dw) * stage.width)));
    const sy = Math.min(stage.height - 1, Math.max(0, Math.floor(((y - dy) / dh) * stage.height)));
    return { sx, sy, cx: x, cy: y };
  };

  const handlePointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (roiDragStart.current) {
      const point = canvasPoint(event);
      if (point) {
        setDragRect({
          x0: roiDragStart.current.x,
          y0: roiDragStart.current.y,
          x1: point.x,
          y1: point.y,
        });
      }
    }
    const p = getStagePoint(event);
    if (!p) {
      setHover(null);
      return;
    }
    const pixel = stage.getPixel(p.sx, p.sy);
    if (!pixel) {
      setHover(null);
      return;
    }
    setHover({
      x: p.sx,
      y: p.sy,
      r: pixel.r,
      g: pixel.g,
      b: pixel.b,
      a: pixel.a,
      cx: p.cx,
      cy: p.cy,
    });
  };

  const fitForCanvas = (canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    const cw = rect.width;
    const ch = rect.height;
    const scale = Math.min(cw / Math.max(1, stage.width), ch / Math.max(1, stage.height));
    const dw = stage.width * scale;
    const dh = stage.height * scale;
    return { dx: (cw - dw) / 2, dy: (ch - dh) / 2, dw, dh };
  };

  const handleRoiPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!roiDrawMode || !stage.hasImage) return;
    const point = canvasPoint(event);
    if (!point) return;
    const { dx, dy, dw, dh } = fitForCanvas(event.currentTarget);
    if (dw <= 0 || dh <= 0) return;
    if (point.x < dx || point.x > dx + dw || point.y < dy || point.y > dy + dh) return;
    event.preventDefault();
    roiDragStart.current = point;
    setDragRect({ x0: point.x, y0: point.y, x1: point.x, y1: point.y });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleRoiPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!roiDragStart.current) return;
    const point = canvasPoint(event);
    if (!point) return;
    setDragRect((prev) => prev ? { ...prev, x1: point.x, y1: point.y } : prev);
  };

  const handleRoiPointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const startPt = roiDragStart.current;
    if (!startPt) return;
    roiDragStart.current = null;
    const endPt = canvasPoint(event) ?? startPt;
    setDragRect(null);
    if (!stage.hasImage) return;
    const { dx, dy, dw, dh } = fitForCanvas(event.currentTarget);
    if (dw <= 0 || dh <= 0) return;
    const toStageX = (value: number) =>
      Math.max(0, Math.min(stage.width, ((value - dx) / dw) * stage.width));
    const toStageY = (value: number) =>
      Math.max(0, Math.min(stage.height, ((value - dy) / dh) * stage.height));
    const sx0 = toStageX(Math.min(startPt.x, endPt.x));
    const sx1 = toStageX(Math.max(startPt.x, endPt.x));
    const sy0 = toStageY(Math.min(startPt.y, endPt.y));
    const sy1 = toStageY(Math.max(startPt.y, endPt.y));
    const width = sx1 - sx0;
    const height = sy1 - sy0;
    if (width < 8 || height < 8) {
      useLab
        .getState()
        .addLog('That box is too small - drag a bigger rectangle around the object.', 'warn');
      return;
    }
    const roi = roiState.add({ x: sx0, y: sy0, width, height }, stage.frame);
    if (roiNameInput.trim()) roiState.rename(roi.id, roiNameInput.trim());
    if (roiColorInput) roiState.setColor(roi.id, roiColorInput);
    const finalName = roiNameInput.trim() || roi.name;
    useLab
      .getState()
      .addLog(
        `Added drawn region "${finalName}" #${roi.trackId} - drag again to add another, edit its name or colour below.`,
        'ok',
      );
    setRoiNameInput('');
  };

  const handlePick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (roiDrawMode) return;
    if (pickTarget === 'none' || !workspace) return;
    const p = getStagePoint(event);
    if (!p) return;
    const blocks = workspace.getAllBlocks(false);
    const measure = [...blocks].reverse().find((b: any) => b.type === 'display_measure');
    const profile = [...blocks].reverse().find((b: any) => b.type === 'image_profile');
    const setPair = (block: any, xField: string, yField: string) => {
      if (!block) return;
      block.setFieldValue(p.sx, xField);
      block.setFieldValue(p.sy, yField);
      setParams(collectParams(workspace));
      rerun();
    };
    if (pickTarget === 'x1y1' && measure) setPair(measure, 'X1', 'Y1');
    if (pickTarget === 'x2y2' && measure) setPair(measure, 'X2', 'Y2');
    if (pickTarget === 'x3y3' && measure) setPair(measure, 'X3', 'Y3');
    if (pickTarget === 'px1y1' && profile) setPair(profile, 'X1', 'Y1');
    if (pickTarget === 'px2y2' && profile) setPair(profile, 'X2', 'Y2');

    if (pickTarget === 'track1' || pickTarget === 'track2') {
      const which = pickTarget === 'track1' ? 1 : 2;
      // snap to nearest detected object center if available
      const dets = detectorState.getResults();
      let best: any = null;
      for (const d of dets) {
        const cx = d.x + d.width / 2,
          cy = d.y + d.height / 2;
        const dist = Math.hypot(cx - p.sx, cy - p.sy);
        if (!best || dist < best.dist) best = { x: cx, y: cy, label: d.label, dist };
      }
      const frame = stage.frame;
      const color = frame
        ? (() => {
            const i = (Math.round(p.sy) * frame.width + Math.round(p.sx)) * 4;
            const dd = frame.data;
            return { r: dd[i], g: dd[i + 1], b: dd[i + 2] };
          })()
        : undefined;
      const pt =
        best && best.dist < 80
          ? { x: best.x, y: best.y, label: best.label, color }
          : { x: p.sx, y: p.sy, label: 'point', color };
      trackerState.setPoint(which as 1 | 2, pt);
      // also sync into measure block if present (so manual measure follows picked start)
      if (measure) {
        if (which === 1) {
          measure.setFieldValue(Math.round(pt.x), 'X1');
          measure.setFieldValue(Math.round(pt.y), 'Y1');
        }
        if (which === 2) {
          measure.setFieldValue(Math.round(pt.x), 'X2');
          measure.setFieldValue(Math.round(pt.y), 'Y2');
        }
        setParams(collectParams(workspace));
      }
      // Don't rerun: live video/camera loop will pick up trackerState; static image can be rerun manually.
      useLab
        .getState()
        .addLog(
          `Picked track point ${which}: (${Math.round(pt.x)}, ${Math.round(pt.y)})${pt.label ? ` ${pt.label}` : ''}`,
          'info',
        );
      return;
    }
  };

  const openFullscreen = () => {
    setParams(collectParams(workspace));
    setFullscreen(true);
  };

  const closeFullscreen = () => {
    setFullscreen(false);
    setContextMenu(null);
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

  // Close the right-click menu on outside click / Escape while fullscreen is open.
  // (Closing fullscreen resets the menu in closeFullscreen instead — setState in
  // an effect just to clear state on prop change causes an extra render pass.)
  useEffect(() => {
    if (!fullscreen) return;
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
      setContextMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [fullscreen, contextMenu]);

  const mapActive = mapState.active;
  const rois = roiState.getRois();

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
              onPointerDown={handleRoiPointerDown}
              onPointerMove={handlePointer}
              onPointerUp={handleRoiPointerUp}
              onPointerCancel={() => {
                roiDragStart.current = null;
                setDragRect(null);
              }}
              onPointerLeave={() => setHover(null)}
              onClick={handlePick}
              style={{
                cursor: roiDrawMode || pickTarget !== 'none' ? 'crosshair' : 'default',
              }}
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
      <div
        style={{
          margin: '8px 0',
          padding: '8px 10px',
          border: '1px solid #ddd',
          borderRadius: 10,
          background: '#fff',
          display: 'flex',
          gap: 8,
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 12 }}>Pick on image:</span>
        <select
          aria-label="Pick on image mode"
          value={pickTarget}
          onChange={(e) => setPickTarget(e.target.value)}
          style={{ fontSize: 12 }}
        >
          <option value="none">Off</option>
          <option value="track1">Track point/object 1 (video follows)</option>
          <option value="track2">Track point/object 2 (video follows)</option>
          <option value="x1y1">Measure x1,y1 (fixed)</option>
          <option value="x2y2">Measure x2,y2 (fixed)</option>
          <option value="x3y3">Measure x3,y3 (angle point)</option>
          <option value="px1y1">Profile x1,y1</option>
          <option value="px2y2">Profile x2,y2</option>
        </select>
        <span style={{ fontSize: 11, color: '#666' }}>
          Select mode then click image/video. Track mode follows moving object in video.
        </span>
      </div>
      <div
        style={{
          margin: '8px 0',
          padding: '8px 10px',
          border: '1px solid #ddd',
          borderRadius: 10,
          background: '#fff',
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: 12 }}>Drawn object tracker:</span>
          <button
            type="button"
            onClick={() => setRoiDrawMode((value) => !value)}
            aria-pressed={roiDrawMode}
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              border: '1px solid',
              borderColor: roiDrawMode ? '#0F766E' : '#C9C2B2',
              background: roiDrawMode ? '#0F766E' : '#fff',
              color: roiDrawMode ? '#fff' : '#374151',
              font: '600 12px "Segoe UI", Inter, system-ui, sans-serif',
              cursor: 'pointer',
            }}
          >
            {roiDrawMode ? 'Draw on image: ON' : 'Draw on image: OFF'}
          </button>
          {rois.length > 0 && (
            <button
              type="button"
              onClick={() => roiState.clear()}
              style={{
                padding: '3px 8px',
                borderRadius: 6,
                border: '1px solid #D6CFC0',
                background: '#fff',
                color: '#B91C1C',
                font: '600 11px "Segoe UI", Inter, system-ui, sans-serif',
                cursor: 'pointer',
              }}
            >
              Clear all
            </button>
          )}
        </div>
        <div style={{ fontSize: 11, color: '#666', marginTop: 4 }}>
          {roiDrawMode
            ? 'Drag a box around the object on the picture. Drag again to add more regions.'
            : 'Turn on “Draw on image”, then drag around the object you want to track. No model needed.'}
        </div>
        {rois.length > 0 && (
          <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
            {rois.map((roi) => (
              <div
                key={roi.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '34px 1fr auto auto',
                  gap: 6,
                  alignItems: 'center',
                }}
              >
                <input
                  type="color"
                  value={roi.color}
                  onChange={(event) => roiState.setColor(roi.id, event.target.value)}
                  aria-label={`Box colour for ${roi.name}`}
                  title="Box colour"
                  style={{
                    width: 30,
                    height: 24,
                    padding: 0,
                    border: '1px solid #ccc',
                    borderRadius: 4,
                    background: '#fff',
                    cursor: 'pointer',
                  }}
                />
                <input
                  value={roi.name}
                  onChange={(event) => roiState.rename(roi.id, event.target.value)}
                  aria-label={`Name for region ${roi.trackId}`}
                  maxLength={40}
                  style={{ fontSize: 12, padding: '3px 6px', minWidth: 0 }}
                />
                <span style={{ fontSize: 11, color: '#555', fontWeight: 600 }}>#{roi.trackId}</span>
                <button
                  type="button"
                  onClick={() => roiState.remove(roi.id)}
                  aria-label={`Delete ${roi.name}`}
                  title="Delete this region"
                  style={{
                    fontSize: 12,
                    padding: '2px 8px',
                    border: '1px solid #D6CFC0',
                    borderRadius: 6,
                    background: '#fff',
                    cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {params.length > 0 && (
        <div
          style={{
            margin: '8px 0',
            padding: '8px 10px',
            border: '1px solid #ddd',
            borderRadius: 10,
            background: '#fff',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6 }}>
            Block options (change to see effect)
          </div>
          <div style={{ maxHeight: 180, overflow: 'auto', display: 'grid', gap: 6 }}>
            {params.map((p, i) => (
              <label
                key={i}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '140px 1fr auto',
                  gap: 8,
                  alignItems: 'center',
                  fontSize: 12,
                }}
              >
                <span>{p.label}</span>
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
                {p.kind === 'number' && (
                  <span style={{ minWidth: 36, textAlign: 'right' }}>{p.value}</span>
                )}
              </label>
            ))}
          </div>
        </div>
      )}
      <RunLog />
      <PairDialog open={pairOpen} onClose={() => setPairOpen(false)} />

      {fullscreen && (
        // Backdrop click just dismisses fullscreen; keyboard users have Escape and the
        // Close button, so no key handler is attached to the backdrop itself.
        <div
          role="presentation"
          className="fullscreen-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeFullscreen();
          }}
        >
          {contextMenu && !mapActive && (
            <div
              ref={menuRef}
              role="menu"
              tabIndex={-1}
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
          <div style={{ position: 'fixed', top: 14, right: 18, zIndex: 10001, display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', maxWidth: 'calc(100vw - 36px)' }}>
            {!mapActive && stage.sourceKind === 'video' && (
              <>
                <button type="button" className="fullscreen-close" style={{ position: 'static' }} onClick={() => videoControl.play()}>Start</button>
                <button type="button" className="fullscreen-close" style={{ position: 'static' }} onClick={() => videoControl.pause()}>Pause</button>
                <button type="button" className="fullscreen-close" style={{ position: 'static' }} onClick={() => videoControl.requestStop()}>Stop</button>
              </>
            )}
            {!mapActive && (
              <>
                <input
                  type="text"
                  value={roiNameInput}
                  onChange={(e) => setRoiNameInput(e.target.value)}
                  placeholder="Box name (optional)"
                  style={{ height: 34, borderRadius: 8, border: '1px solid #D8CEBB', padding: '0 10px', font: '600 12px sans-serif', background: '#FFFDF9', minWidth: 140 }}
                />
                <input
                  type="color"
                  value={roiColorInput || '#22D3EE'}
                  onChange={(e) => setRoiColorInput(e.target.value)}
                  title="Box color (optional)"
                  style={{ width: 38, height: 34, borderRadius: 8, border: '1px solid #D8CEBB', background: '#FFFDF9', padding: 2, cursor: 'pointer' }}
                />
                <button
                  type="button"
                  className="fullscreen-close"
                  style={{ position: 'static' }}
                  onClick={() => { setRoiNameInput(''); setRoiColorInput(''); }}
                >
                  Auto
                </button>
                <button
                  type="button"
                  className="fullscreen-close"
                  style={{ position: 'static' }}
                  onClick={() => setRoiDrawMode((v) => !v)}
                >
                  {roiDrawMode ? 'Draw on image: ON' : 'Draw on image: OFF'}
                </button>
                <button
                  type="button"
                  className="fullscreen-close"
                  style={{ position: 'static' }}
                  onClick={() => setShowRoiDistance((v) => !v)}
                >
                  {showRoiDistance ? 'Distance: ON' : 'Distance: OFF'}
                </button>
              </>
            )}
            <button
              type="button"
              className={`fullscreen-close ${mapActive ? 'map-active' : ''}`}
              style={{ position: 'static' }}
              onClick={closeFullscreen}
            >
              Close
            </button>
          </div>
          <div className={`fullscreen-body ${mapActive ? 'map-mode' : ''} ${!mapActive && stage.sourceKind === 'video' ? 'video-only' : ''}`}>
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
            ) : stage.sourceKind === 'video' ? (
              <div className="fullscreen-canvas-wrap fullscreen-canvas-wrap-video">
                <canvas
                  className="fullscreen-canvas"
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setContextMenu({ x: event.clientX, y: event.clientY });
                  }}
                  onPointerDown={handleRoiPointerDown}
                  onPointerMove={handleRoiPointerMove}
                  onPointerUp={handleRoiPointerUp}
                  onPointerLeave={() => { roiDragStart.current = null; setDragRect(null); }}
                  style={{ cursor: roiDrawMode ? 'crosshair' : 'default', touchAction: 'none' }}
                  ref={(c) => drawFullscreen(c, stage.frameCanvas, true)}
                />
              </div>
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
                    onPointerDown={handleRoiPointerDown}
                      onPointerUp={handleRoiPointerUp}
                    onPointerLeave={() => { roiDragStart.current = null; setDragRect(null); }}
                    style={{ cursor: roiDrawMode || pickTarget !== 'none' ? 'crosshair' : 'default', touchAction: 'none' }}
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
  size: DisplaySize = 'small',
) {
  if (!text) return;
  // Size follows the dropdown on the `show` block. The small default keeps the
  // readout from covering the picture.
  const fontSize = displayFontSize(size, w, h);
  const padX = Math.max(7, Math.round(fontSize * 0.45));
  const padY = Math.max(4, Math.round(fontSize * 0.28));
  ctx.save();
  ctx.font = `700 ${fontSize}px ${UI_FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const textW = ctx.measureText(text).width;
  const boxX = x + 10;
  const boxY = y + 10;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  roundRect(
    ctx,
    boxX,
    boxY,
    textW + padX * 2,
    fontSize + padY * 2,
    Math.round(fontSize * 0.35),
  );
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(text, boxX + padX, boxY + padY);
  ctx.restore();
}
