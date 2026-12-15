import React, { useEffect, useRef, useState } from 'react';
import { useLab } from '../lib/store';

type Box = { x: number; y: number; w: number; h: number; label: string; color: string };
type ImgItem = {
  id: string;
  name: string;
  url: string;
  w: number;
  h: number;
  boxes: Box[];
  kind: 'image' | 'video';
  poster?: string;
};

const uid = () => Math.random().toString(36).slice(2, 9);

function crc32(buf: Uint8Array) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function makeZip(files: Array<{ name: string; data: Uint8Array }>) {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name);
    const data = f.data;
    const crc = crc32(data);
    const lh = new Uint8Array(30 + name.length);
    const v = new DataView(lh.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0, true);
    v.setUint16(8, 0, true);
    v.setUint16(10, 0, true);
    v.setUint16(12, 0, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, data.length, true);
    v.setUint32(22, data.length, true);
    v.setUint16(26, name.length, true);
    v.setUint16(28, 0, true);
    lh.set(name, 30);
    local.push(lh, data);
    const ch = new Uint8Array(46 + name.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(name, 46);
    central.push(ch);
    offset += lh.length + data.length;
  }
  const csize = central.reduce((n, a) => n + a.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, csize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);
  return new Blob([...local, ...central, end] as BlobPart[], { type: 'application/zip' });
}

async function fileToDataUrl(file: File): Promise<string> {
  return await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  return await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
}

export function YoloTrainer() {
  const show = useLab((s) => s.showTrainer);
  const setShow = useLab((s) => s.setShowTrainer);
  const notify = useLab((s) => s.notify);
  const [images, setImages] = useState<ImgItem[]>([]);
  const [current, setCurrent] = useState(0);
  const [labels, setLabels] = useState<string[]>([]);
  const [label, setLabel] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [trainNotice, setTrainNotice] = useState('');
  const [trainBusy, setTrainBusy] = useState(false);
  const [trainProgress, setTrainProgress] = useState(0);
  const [trainMsg, setTrainMsg] = useState('');
  const [trainLogs, setTrainLogs] = useState<string[]>([]);
  const [boxColor, setBoxColor] = useState('#22c55e');
  const [lineWidth, setLineWidth] = useState(3);
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<{
    sx: number;
    sy: number;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [baseSize, setBaseSize] = useState({ w: 0, h: 0 });
  const [playing, setPlaying] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const item = images[current];

  useEffect(() => {
    if (!show) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      const v = videoRef.current;
      if (v) {
        v.pause();
        v.src = '';
        videoRef.current = null;
      }
      setPlaying(false);
    }
  }, [show]);

  useEffect(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.src = '';
      videoRef.current = null;
    }
    setPlaying(false);
    if (!item) return;
    if (item.kind === 'video') {
      const vid = document.createElement('video');
      vid.src = item.url;
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      videoRef.current = vid;
      vid.onloadedmetadata = () => {
        drawVideoFrame();
      };
      vid.onseeked = () => {
        drawVideoFrame();
      };
      vid.onended = () => {
        setPlaying(false);
      };
      return;
    }
    void drawImageItem();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, item?.id]);

  useEffect(() => {
    if (!item) return;
    if (item.kind === 'video') drawVideoFrame();
    else void drawImageItem();
  }, [drag, images, boxColor, lineWidth]);

  function drawBoxes(g: CanvasRenderingContext2D, c: HTMLCanvasElement) {
    if (!item) return;
    g.lineWidth = lineWidth;
    g.font = '14px sans-serif';
    for (const b of item.boxes) {
      const x = b.x * c.width,
        y = b.y * c.height,
        w = b.w * c.width,
        h = b.h * c.height;
      const color = b.color || boxColor;
      g.strokeStyle = color;
      g.strokeRect(x, y, w, h);
      g.fillStyle = color;
      const tw = g.measureText(b.label).width;
      g.fillRect(x, Math.max(0, y - 20), tw + 10, 20);
      g.fillStyle = '#fff';
      g.fillText(b.label, x + 5, Math.max(14, y - 5));
    }
    if (drag) {
      g.strokeStyle = boxColor;
      g.globalAlpha = 0.8;
      g.setLineDash([6, 4]);
      g.strokeRect(drag.x, drag.y, drag.w, drag.h);
      g.setLineDash([]);
      g.globalAlpha = 1;
    }
  }

  async function drawImageItem() {
    const c = canvasRef.current;
    if (!c || !item || item.kind !== 'image') return;
    const img = await loadImage(item.url);
    const maxW = 1200,
      maxH = 700;
    const scale = Math.min(1, maxW / img.width, maxH / img.height);
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    setBaseSize({ w: c.width, h: c.height });
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    drawBoxes(g, c);
  }

  function drawVideoFrame() {
    const c = canvasRef.current;
    const v = videoRef.current;
    if (!c || !v || !item || item.kind !== 'video') return;
    const vw = v.videoWidth || item.w || 640;
    const vh = v.videoHeight || item.h || 360;
    const maxW = 1200,
      maxH = 700;
    const scale = Math.min(1, maxW / vw, maxH / vh);
    c.width = Math.round(vw * scale);
    c.height = Math.round(vh * scale);
    setBaseSize({ w: c.width, h: c.height });
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(v, 0, 0, c.width, c.height);
    drawBoxes(g, c);
  }

  function stopVideoLoop() {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }
  function startVideoLoop() {
    stopVideoLoop();
    const tick = () => {
      const v = videoRef.current;
      if (!v || v.paused || v.ended) {
        setPlaying(false);
        stopVideoLoop();
        return;
      }
      drawVideoFrame();
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }

  function pos(e: React.MouseEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    const x = Math.min(c.width, Math.max(0, (e.clientX - r.left) * (c.width / r.width)));
    const y = Math.min(c.height, Math.max(0, (e.clientY - r.top) * (c.height / r.height)));
    return { x, y };
  }
  function onDown(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!item) return;
    if (!label.trim()) { notify('Add a label name first, then draw boxes.'); return; }
    const p = pos(e);
    setDrag({ sx: p.x, sy: p.y, x: p.x, y: p.y, w: 0, h: 0 });
  }
  function onMove(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!drag) return;
    const p = pos(e);
    const x = Math.min(drag.sx, p.x),
      y = Math.min(drag.sy, p.y);
    setDrag({ ...drag, x, y, w: Math.abs(p.x - drag.sx), h: Math.abs(p.y - drag.sy) });
  }
  function onUp() {
    if (!drag || !item || !canvasRef.current) {
      setDrag(null);
      return;
    }
    const c = canvasRef.current;
    const { x, y, w, h } = drag;
    setDrag(null);
    if (w < 6 || h < 6) return;
    const box: Box = {
      x: x / c.width,
      y: y / c.height,
      w: w / c.width,
      h: h / c.height,
      label,
      color: boxColor,
    };
    setImages((prev) =>
      prev.map((it, i) => (i === current ? { ...it, boxes: [...it.boxes, box] } : it)),
    );
  }

  async function addFiles(files: FileList | null) {
    const arr = Array.from(files || []);
    if (!arr.length) return;
    const next: ImgItem[] = [];
    for (const f of arr) {
      if (f.type.startsWith('video/')) {
        const url = URL.createObjectURL(f);
        next.push({ id: uid(), name: f.name, url, w: 0, h: 0, boxes: [], kind: 'video' });
      } else if (f.type.startsWith('image/')) {
        const url = await fileToDataUrl(f);
        const img = await loadImage(url);
        next.push({
          id: uid(),
          name: f.name,
          url,
          w: img.width,
          h: img.height,
          boxes: [],
          kind: 'image',
        });
      }
    }
    setImages((prev) => {
      const merged = [...prev, ...next];
      if (prev.length === 0 && next.length > 0) setCurrent(0);
      return merged;
    });
    notify(`Added ${next.length} item(s)`);
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
      setPlaying(true);
      startVideoLoop();
    } else {
      v.pause();
      setPlaying(false);
      stopVideoLoop();
      drawVideoFrame();
    }
  }
  function stopVideo() {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = 0;
    setPlaying(false);
    stopVideoLoop();
    drawVideoFrame();
  }
  function captureFrame() {
    const c = canvasRef.current;
    const v = videoRef.current;
    if (!c || !v || !item || item.kind !== 'video') return;
    // snapshot current frame (without boxes overlay) then keep boxes
    const snap = document.createElement('canvas');
    snap.width = c.width;
    snap.height = c.height;
    const g = snap.getContext('2d')!;
    g.drawImage(v, 0, 0, snap.width, snap.height);
    const dataUrl = snap.toDataURL('image/jpeg', 0.92);
    const frameName =
      item.name.replace(/\.[^.]+$/, '') +
      '_frame_' +
      Math.floor((v.currentTime || 0) * 1000) +
      'ms.jpg';
    const frame: ImgItem = {
      id: uid(),
      name: frameName,
      url: dataUrl,
      w: snap.width,
      h: snap.height,
      boxes: [...item.boxes],
      kind: 'image',
    };
    setImages((prev) => {
      const idx = prev.findIndex((p) => p.id === item.id);
      const copy = [...prev];
      copy.splice(idx + 1, 0, frame);
      return copy;
    });
    setCurrent((i) => i + 1);
    notify('Frame captured as training image');
  }

  function addLabel() {
    const v = newLabel.trim();
    if (!v || labels.includes(v)) return;
    setLabels((prev) => [...prev, v]);
    setLabel(v);
    setNewLabel('');
  }

  async function createLocalModel() {
    if (trainBusy) return;
    if (!images.length) { notify('Add images and draw boxes first'); return; }
    const totalBoxes = images.reduce((n, img) => n + img.boxes.length, 0);
    if (totalBoxes === 0) { notify('Draw at least one box on an image before creating model.'); return; }

    setTrainNotice('Needs Python 3.10+ installed. First run may download packages (ultralytics/TFJS) and can take time. Internet recommended. Output: model.json + .bin');
    setTrainBusy(true);
    setTrainProgress(2);
    setTrainMsg('Checking local Python...');

    try {
      const pyRes = await fetch('/__cvlab/train/python').then((r) => r.json()).catch(() => ({ ok: false }));
      if (!pyRes?.ok) {
        setTrainBusy(false);
        setTrainProgress(0);
        setTrainMsg('');
        setTrainNotice('');
        notify('Python 3.10+ is not installed. Please install Python, then try again.', 8000);
        return;
      }

      setTrainProgress(8);
      setTrainMsg('Preparing dataset...');
      const classes = labels.map((c) => String(c || '').trim()).filter(Boolean);
      if (!classes.length) { throw new Error('Add at least one label name.'); }
      const classIndex = new Map(classes.map((c, idx) => [c.toLowerCase(), idx]));
      const files: Array<{ name: string; data: Uint8Array }> = [];
      files.push({ name: 'classes.txt', data: new TextEncoder().encode(classes.join('\n')) });

      type ValidItem = { split: 'train' | 'val'; base: string; ext: string; labelText: string; imgData: Uint8Array };
      const validItems: ValidItem[] = [];
      const usedBases = new Set<string>();
      for (let idx = 0; idx < images.length; idx++) {
        const img = images[idx];
        const split: 'train' | 'val' = images.length > 1 && idx >= Math.max(1, Math.floor(images.length * 0.8)) ? 'val' : 'train';
        const lines: string[] = [];
        for (const b of img.boxes) {
          const labelName = String(b.label || '').trim().toLowerCase();
          const ci = classIndex.has(labelName) ? (classIndex.get(labelName) as number) : -1;
          if (ci < 0) continue;
          const w = Math.min(1, Math.max(0, b.w));
          const h = Math.min(1, Math.max(0, b.h));
          const cx = Math.min(1, Math.max(0, b.x + w / 2));
          const cy = Math.min(1, Math.max(0, b.y + h / 2));
          if (w <= 0 || h <= 0) continue;
          lines.push(ci + ' ' + cx.toFixed(6) + ' ' + cy.toFixed(6) + ' ' + w.toFixed(6) + ' ' + h.toFixed(6));
        }
        if (!lines.length) continue;
        const safeName = String(img.name || 'image').replace(/[^a-zA-Z0-9._-]+/g, '_');
        const dot = safeName.lastIndexOf('.');
        let base = dot > 0 ? safeName.slice(0, dot) : safeName;
        const ext = dot > 0 ? safeName.slice(dot).toLowerCase() : '.jpg';
        if (!base) base = 'image';
        let unique = base; let n = 1;
        while (usedBases.has(split + '/' + unique)) { unique = base + '_' + n++; }
        usedBases.add(split + '/' + unique);
        try {
          const blob = await fetch(img.url).then((r) => r.blob());
          validItems.push({ split, base: unique, ext, labelText: lines.join('\n'), imgData: new Uint8Array(await blob.arrayBuffer()) });
        } catch {}
      }
      if (!validItems.length) throw new Error('No valid labeled images found. Check labels and boxes.');

      const hasTrain = validItems.some((v) => v.split === 'train');
      const hasVal = validItems.some((v) => v.split === 'val');
      const finalItems = [...validItems];
      if (!hasVal && hasTrain) for (const v of validItems.filter((x) => x.split === 'train')) finalItems.push({ ...v, split: 'val' });
      else if (!hasTrain && hasVal) for (const v of validItems.filter((x) => x.split === 'val')) finalItems.push({ ...v, split: 'train' });
      for (const it of finalItems) {
        files.push({ name: `labels/${it.split}/${it.base}.txt`, data: new TextEncoder().encode(it.labelText) });
        files.push({ name: `images/${it.split}/${it.base}${it.ext}`, data: it.imgData });
      }

      const zipBlob = makeZip(files);
      const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < zipBytes.length; i += chunk) binary += String.fromCharCode(...zipBytes.subarray(i, i + chunk));
      const zipBase64 = btoa(binary);

      setTrainProgress(12);
      setTrainMsg('Starting local training...');
      const modelName = (labels[0] || 'my-yolo-model').toString().trim().replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'my-yolo-model';
      const startRes = await fetch('/__cvlab/train/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipBase64, modelName, epochs: 30, imgsz: 640 }),
      }).then((r) => r.json());
      if (!startRes?.ok) {
        const msg = startRes?.message || startRes?.error || 'Could not start local training.';
        if (startRes?.error === 'PYTHON_NOT_FOUND') {
          notify('Python 3.10+ is not installed. Please install Python, then try again.', 8000);
          setTrainBusy(false); setTrainProgress(0); setTrainMsg('');
          return;
        }
        throw new Error(msg);
      }

      const jobId = startRes.jobId;
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        const stRes = await fetch(`/__cvlab/train/status?job=${encodeURIComponent(jobId)}`).then((r) => r.json()).catch(() => null);
        const st = stRes?.status;
        if (!st) continue;
        setTrainProgress(Math.max(12, Math.min(100, Number(st.progress) || 0)));
        setTrainMsg(String(st.message || 'Working...'));
        if (Array.isArray(st.logTail)) {
          setTrainLogs(st.logTail);
        }
        if (st.stage === 'done') {
          setTrainProgress(100);
          setTrainMsg(String(st.message || 'Model ready.'));
          notify(String(st.message || 'Model ready. model.json + .bin saved.'), 7000);
          break;
        }
        if (st.stage === 'error') {
          throw new Error(String(st.message || 'Training failed.'));
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTrainMsg(msg);
      notify(msg, 8000);
    } finally {
      setTrainBusy(false);
    }
  }

  if (!show) return null;

  const btn: React.CSSProperties = {
    padding: '9px 12px',
    border: '1px solid #d6d3d1',
    borderRadius: 10,
    background: '#fff',
    cursor: 'pointer',
    fontWeight: 600,
  };
  const primary: React.CSSProperties = {
    ...btn,
    background: '#0f766e',
    color: '#fff',
    borderColor: '#0f766e',
  };
  const small: React.CSSProperties = { ...btn, padding: '8px 10px' };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15,23,42,.55)',
        zIndex: 50000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 12,
      }}
    >
      <div
        style={{
          background: '#faf8f3',
          width: 'min(1400px,98vw)',
          height: 'min(94vh,980px)',
          overflow: 'hidden',
          borderRadius: 16,
          padding: 16,
          fontFamily: 'system-ui',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(0,0,0,.28)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            alignItems: 'center',
            marginBottom: 10,
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: 22 }}>Train YOLO</h3>
            <div style={{ color: '#57534e', fontSize: 13 }}>
              Draw boxes, label objects, export dataset, then train in Colab.
            </div>
          </div>
          <button style={small} onClick={() => setShow(false)}>
            Close
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <label style={primary}>
            Add image(s)
            <input
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <label style={btn}>
            Add video
            <input
              type="file"
              accept="video/*"
              hidden
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <button
            style={primary}
            disabled={trainBusy}
            onClick={() => {
              void createLocalModel();
            }}
          >
            {trainBusy ? 'Creating model...' : 'Create model (model.json + .bin)'}
          </button>
        </div>

        <div style={{ marginTop: -2, marginBottom: 10, fontSize: 12, color: '#78716c', lineHeight: 1.45 }}>
          Needs: Python 3.10+ installed. First run may download packages (ultralytics/TFJS) and take time; internet recommended. Output: <code>model.json + .bin</code>.
        </div>

        {trainNotice && (trainBusy || trainMsg) && (
          <div style={{ marginBottom: 8, background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 10, padding: '9px 12px', fontSize: 12, lineHeight: 1.45 }}>
            {trainNotice}
          </div>
        )}
        {(trainBusy || trainMsg) && (
          <div style={{ marginBottom: 10, background: '#fff', border: '1px solid #e7e5e4', borderRadius: 10, padding: '10px 12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 6, fontSize: 13, color: '#44403c' }}>
              <span>{trainMsg || 'Working...'}</span>
              <span style={{ fontWeight: 700 }}>{Math.round(trainProgress)}%</span>
            </div>
            <div style={{ height: 10, background: '#e7e5e4', borderRadius: 999, overflow: 'hidden', marginBottom: 8 }}>
              <div style={{ width: `${Math.max(0, Math.min(100, trainProgress))}%`, height: '100%', background: '#0f766e', transition: 'width .3s ease' }} />
            </div>
            {trainLogs.length > 0 && (
              <div
                style={{
                  background: '#1e293b',
                  color: '#38bdf8',
                  fontFamily: 'monospace',
                  fontSize: 11,
                  padding: '8px 10px',
                  borderRadius: 6,
                  maxHeight: 110,
                  overflowY: 'auto',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                }}
              >
                {trainLogs.join('\n')}
              </div>
            )}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            marginBottom: 10,
            background: '#fff',
            padding: 10,
            borderRadius: 12,
            border: '1px solid #e7e5e4',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            Label
            <select
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                border: '1px solid #d6d3d1',
                minWidth: 140,
              }}
            >
              {labels.length === 0 && <option value="">Add label first...</option>}
              {labels.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="New label name"
            style={{
              padding: '9px 10px',
              borderRadius: 8,
              border: '1px solid #d6d3d1',
              minWidth: 180,
            }}
          />
          <button style={small} onClick={addLabel}>
            Add label
          </button>
          <div style={{ width: 1, height: 28, background: '#e7e5e4' }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            Box color
            <input
              type="color"
              value={boxColor}
              onChange={(e) => setBoxColor(e.target.value)}
              style={{
                width: 42,
                height: 36,
                border: '1px solid #d6d3d1',
                borderRadius: 8,
                padding: 2,
                background: '#fff',
              }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            Line width
            <input
              type="range"
              min={1}
              max={8}
              value={lineWidth}
              onChange={(e) => setLineWidth(Number(e.target.value))}
            />
            <span style={{ minWidth: 20 }}>{lineWidth}</span>
          </label>
          <div style={{ width: 1, height: 28, background: '#e7e5e4' }} />
          <span style={{ fontWeight: 700, color: '#444' }}>
            Image {images.length ? current + 1 : 0}/{images.length}
          </span>
          <button style={small} disabled={current <= 0} onClick={() => setCurrent((c) => c - 1)}>
            Prev
          </button>
          <button
            style={small}
            disabled={current >= images.length - 1}
            onClick={() => setCurrent((c) => c + 1)}
          >
            Next
          </button>
          <button
            style={small}
            disabled={!item}
            onClick={() =>
              setImages((prev) =>
                prev.map((it, i) => (i === current ? { ...it, boxes: it.boxes.slice(0, -1) } : it)),
              )
            }
          >
            Undo box
          </button>
          <button
            style={small}
            disabled={!item}
            onClick={() =>
              setImages((prev) => prev.map((it, i) => (i === current ? { ...it, boxes: [] } : it)))
            }
          >
            Clear boxes
          </button>
          <div style={{ width: 1, height: 28, background: '#e7e5e4' }} />
          <button
            style={small}
            onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
          >
            Zoom -
          </button>
          <span style={{ minWidth: 52, textAlign: 'center', fontWeight: 700 }}>
            {Math.round(zoom * 100)}%
          </span>
          <button style={small} onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}>
            Zoom +
          </button>
          <button style={small} onClick={() => setZoom(1)}>
            Reset
          </button>
          {item?.kind === 'video' && (
            <>
              <div style={{ width: 1, height: 28, background: '#e7e5e4' }} />
              <button style={primary} onClick={togglePlay}>
                {playing ? 'Pause' : 'Play'}
              </button>
              <button style={small} onClick={stopVideo}>
                Stop
              </button>
              <button style={small} onClick={captureFrame}>
                Capture frame
              </button>
            </>
          )}
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 320,
            border: '1px solid #d6d3d1',
            borderRadius: 12,
            overflow: 'auto',
            background: '#e7e5e4',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'flex-start',
            padding: 8,
          }}
        >
          {item ? (
            <canvas
              ref={canvasRef}
              style={{
                display: 'block',
                width: baseSize.w ? baseSize.w * zoom : undefined,
                height: baseSize.h ? baseSize.h * zoom : undefined,
                maxWidth: 'none',
                maxHeight: 'none',
                cursor: 'crosshair',
                background: '#fff',
                borderRadius: 6,
                boxShadow: '0 2px 10px rgba(0,0,0,.08)',
              }}
              onMouseDown={onDown}
              onMouseMove={onMove}
              onMouseUp={onUp}
              onMouseLeave={onUp}
            />
          ) : (
            <div style={{ padding: 60, color: '#57534e', textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>
                Add an image to start drawing boxes
              </div>
              <div>Use Add image(s) or Add video, then choose a label and drag to draw.</div>
            </div>
          )}
        </div>

        <div
          style={{
            marginTop: 10,
            display: 'flex',
            gap: 16,
            flexWrap: 'wrap',
            color: '#444',
            fontSize: 13,
          }}
        >
          <div>
            <strong>Boxes:</strong> {item?.boxes.length ?? 0}
          </div>
          <div>
            <strong>Labels:</strong> {labels.join(', ')}
          </div>
          <div style={{ color: '#666' }}>
            Tip: pick label, then drag on the image to draw a box.
          </div>
        </div>
      </div>
    </div>
  );
}



