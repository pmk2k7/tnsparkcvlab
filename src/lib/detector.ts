import * as tf from '@tensorflow/tfjs';
import * as cocoSsd from '@tensorflow-models/coco-ssd';

export type ObjectKind = 'coco' | 'tfjs';

export type Detection = {
  /** Original detector label (e.g. person, car, apple). */
  label: string;
  confidence: number;
  /** Box position and size in preview pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Optional classifier result for this detection (e.g. student, sedan, ripe). */
  classLabel?: string;
  /** Confidence of the classifier result, 0-1. */
  classConfidence?: number;
};

type YoloLayout = 'yolov5' | 'yolov8';

type ModelMeta = {
  type?: unknown;
  labels?: unknown;
  names?: unknown;
  classes?: unknown;
  label_map?: unknown;
  inputSize?: unknown;
  imgsz?: unknown;
  confidenceThreshold?: unknown;
  iouThreshold?: unknown;
};

/** Class names returned by the built-in COCO-SSD model, in id order. */
export const COCO_LABELS = [
  'person',
  'bicycle',
  'car',
  'motorcycle',
  'airplane',
  'bus',
  'train',
  'truck',
  'boat',
  'traffic light',
  'fire hydrant',
  'stop sign',
  'parking meter',
  'bench',
  'bird',
  'cat',
  'dog',
  'horse',
  'sheep',
  'cow',
  'elephant',
  'bear',
  'zebra',
  'giraffe',
  'backpack',
  'umbrella',
  'handbag',
  'tie',
  'suitcase',
  'frisbee',
  'skis',
  'snowboard',
  'sports ball',
  'kite',
  'baseball bat',
  'baseball glove',
  'skateboard',
  'surfboard',
  'tennis racket',
  'bottle',
  'wine glass',
  'cup',
  'fork',
  'knife',
  'spoon',
  'bowl',
  'banana',
  'apple',
  'sandwich',
  'orange',
  'broccoli',
  'carrot',
  'hot dog',
  'pizza',
  'donut',
  'cake',
  'chair',
  'couch',
  'potted plant',
  'bed',
  'dining table',
  'toilet',
  'tv',
  'laptop',
  'mouse',
  'remote',
  'keyboard',
  'cell phone',
  'microwave',
  'oven',
  'toaster',
  'sink',
  'refrigerator',
  'book',
  'clock',
  'vase',
  'scissors',
  'teddy bear',
  'hair drier',
  'toothbrush',
];

const BOX_COLORS = [
  '#F97316',
  '#22C55E',
  '#3B82F6',
  '#EAB308',
  '#EC4899',
  '#06B6D4',
  '#A855F7',
  '#EF4444',
];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function readStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        const name = record.name ?? record.label ?? record.displayName ?? record.class;
        if (typeof name === 'string') return name;
      }
      return String(item);
    });
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return Object.keys(record)
      .sort((a, b) => Number(a) - Number(b))
      .map((key) => {
        const item = record[key];
        return typeof item === 'string' ? item : String(item ?? key);
      });
  }
  return [];
}

function unquote(value: string) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Read the `metadata.yaml` that Ultralytics writes next to a TFJS export.
 * Only the flat keys we use plus the `names` / `imgsz` lists are supported —
 * that is all the YOLO post-processing needs.
 */
function parseMetaYaml(text: string): ModelMeta {
  const meta: Record<string, unknown> = {};
  const names: string[] = [];
  let list: '' | 'names' | 'imgsz' = '';

  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (list === 'imgsz' && trimmed.startsWith('-')) {
      const size = Number(trimmed.replace(/^-\s*/, ''));
      if (Number.isFinite(size) && size > 0 && meta.imgsz === undefined) meta.imgsz = size;
      continue;
    }
    if (list === 'names' && /^\d+\s*:/.test(trimmed)) {
      const match = trimmed.match(/^(\d+)\s*:\s*(.+)$/);
      if (match) names[Number(match[1])] = unquote(match[2]);
      continue;
    }
    list = '';

    const pair = trimmed.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!pair) continue;
    const key = pair[1];
    const value = pair[2].trim();

    if (key === 'names') {
      if (!value) {
        list = 'names';
      } else if (value.startsWith('[')) {
        meta.names = value
          .replace(/^\[|\]$/g, '')
          .split(',')
          .map(unquote)
          .filter(Boolean);
      } else if (value.startsWith('{')) {
        const parsed: string[] = [];
        for (const part of value.replace(/^\{|\}$/g, '').split(',')) {
          const [index, label] = part.split(':');
          const at = Number(index);
          if (Number.isFinite(at) && label) parsed[at] = unquote(label);
        }
        meta.names = parsed;
      }
      continue;
    }
    if (key === 'imgsz') {
      if (!value) {
        list = 'imgsz';
      } else {
        const size = Number(value.replace(/^\[|\]$/g, '').split(',')[0]);
        if (Number.isFinite(size) && size > 0) meta.imgsz = size;
      }
      continue;
    }
    if (key === 'type' || key === 'labels' || key === 'classes') {
      meta[key] = unquote(value);
    } else if (key === 'confidenceThreshold' || key === 'iouThreshold') {
      const num = Number(value);
      if (Number.isFinite(num)) meta[key] = num;
    }
  }

  if (names.length) meta.names = names;
  return meta;
}

function splitModelUrl(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return { modelUrl: '', base: '' };
  const slash = trimmed.lastIndexOf('/');
  const last = slash >= 0 ? trimmed.slice(slash + 1) : trimmed;
  if (/\.json(?:\?.*)?$/i.test(last)) {
    return {
      modelUrl: trimmed,
      base: slash >= 0 ? trimmed.slice(0, slash + 1) : '',
    };
  }
  const base = trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  return { modelUrl: `${base}model.json`, base };
}

function iou(a: Detection, b: Detection) {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const overlap = Math.max(0, right - left) * Math.max(0, bottom - top);
  if (overlap <= 0) return 0;
  const union = a.width * a.height + b.width * b.height - overlap;
  return union > 0 ? overlap / union : 0;
}

function nonMaxSuppression(list: Detection[], threshold: number) {
  const byLabel = new Map<string, Detection[]>();
  for (const item of list) {
    const group = byLabel.get(item.label) ?? [];
    group.push(item);
    byLabel.set(item.label, group);
  }
  const kept: Detection[] = [];
  for (const group of byLabel.values()) {
    group.sort((a, b) => b.confidence - a.confidence);
    const picked: Detection[] = [];
    for (const candidate of group) {
      if (picked.every((other) => iou(candidate, other) < threshold)) {
        picked.push(candidate);
      }
    }
    kept.push(...picked);
  }
  return kept.sort((a, b) => b.confidence - a.confidence);
}

export type BoxColour = {
  /** red, orange, yellow, green, cyan, blue, purple, pink, white, grey, dark or unknown. */
  name: string;
  /** Average colour of the pixels that were used, 0–255. */
  r: number;
  g: number;
  b: number;
  /** Number of pixels that contributed to the guess (0 = nothing usable). */
  pixels: number;
};

function hueOf(r: number, g: number, b: number) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta === 0) return 0;
  let hue: number;
  if (max === r) hue = ((g - b) / delta) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  hue *= 60;
  return hue < 0 ? hue + 360 : hue;
}

function colourName(hue: number, saturation: number, value: number) {
  if (value < 30) return 'dark';
  if (saturation < 0.12) return value > 150 ? 'white' : 'grey';
  if (hue < 18 || hue >= 340) return 'red';
  if (hue < 38) return 'orange';
  if (hue < 68) return 'yellow';
  if (hue < 165) return 'green';
  if (hue < 195) return 'cyan';
  if (hue < 258) return 'blue';
  if (hue < 320) return 'purple';
  return 'pink';
}

type Region = { left: number; top: number; right: number; bottom: number };

type RegionSample = {
  weight: number;
  hue: number;
  r: number;
  g: number;
  b: number;
  saturation: number;
  value: number;
  pixels: number;
  maxValue: number;
  whiteWeight: number;
  whiteR: number;
  whiteG: number;
  whiteB: number;
  whitePixels: number;
};

function boxBounds(source: ImageData, item: Detection) {
  const left = clamp(Math.floor(item.x), 0, source.width - 1);
  const top = clamp(Math.floor(item.y), 0, source.height - 1);
  const right = clamp(Math.ceil(item.x + item.width), left + 1, source.width);
  const bottom = clamp(Math.ceil(item.y + item.height), top + 1, source.height);
  return { left, top, right, bottom };
}

function insetRegion(bounds: Region, inset: number): Region {
  const padX = Math.max(1, Math.round((bounds.right - bounds.left) * inset));
  const padY = Math.max(1, Math.round((bounds.bottom - bounds.top) * inset));
  const left = Math.min(bounds.right - 1, bounds.left + padX);
  const top = Math.min(bounds.bottom - 1, bounds.top + padY);
  const right = Math.max(left + 1, bounds.right - padX);
  const bottom = Math.max(top + 1, bounds.bottom - padY);
  return { left, top, right, bottom };
}

/**
 * Average the vivid pixels of a region (circular mean of the hue).
 * Dark housing and dull background are ignored because they have low
 * saturation, so a lit lamp dominates the result.
 */
function sampleRegion(source: ImageData, region: Region, maxSamples = 20000): RegionSample {
  const data = source.data;
  const width = source.width;
  const area = Math.max(1, (region.right - region.left) * (region.bottom - region.top));
  const step = Math.max(1, Math.round(Math.sqrt(area / maxSamples)));
  const out: RegionSample = {
    weight: 0,
    hue: 0,
    r: 0,
    g: 0,
    b: 0,
    saturation: 0,
    value: 0,
    pixels: 0,
    maxValue: 0,
    whiteWeight: 0,
    whiteR: 0,
    whiteG: 0,
    whiteB: 0,
    whitePixels: 0,
  };
  let sumCos = 0;
  let sumSin = 0;
  let sumSaturation = 0;
  let sumValue = 0;

  for (let y = region.top; y < region.bottom; y += step) {
    for (let x = region.left; x < region.right; x += step) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const saturation = max === 0 ? 0 : (max - min) / max;
      if (max > out.maxValue) out.maxValue = max;

      if (saturation < 0.2) {
        // Bright but almost colourless pixel: white lamp / over-exposed glow.
        if (max >= 200) {
          out.whiteWeight += max;
          out.whiteR += r * max;
          out.whiteG += g * max;
          out.whiteB += b * max;
          out.whitePixels += 1;
        }
        continue;
      }
      if (saturation < 0.45 || max < 70) continue;

      const w = saturation * max;
      const rad = (hueOf(r, g, b) * Math.PI) / 180;
      out.weight += w;
      sumCos += w * Math.cos(rad);
      sumSin += w * Math.sin(rad);
      out.r += r * w;
      out.g += g * w;
      out.b += b * w;
      sumSaturation += saturation * w;
      sumValue += max * w;
      out.pixels += 1;
    }
  }

  if (out.weight > 0) {
    out.hue = ((Math.atan2(sumSin, sumCos) * 180) / Math.PI + 360) % 360;
    out.r /= out.weight;
    out.g /= out.weight;
    out.b /= out.weight;
    out.saturation = sumSaturation / out.weight;
    out.value = sumValue / out.weight;
  }
  return out;
}

/**
 * Guess the colour of the lit part of a detection box.
 *
 * A traffic light housing is dark, so only the lamp that is switched on is
 * vivid and bright. The vivid pixels are averaged (circular mean of the hue)
 * and turned into a colour name.
 */
export function colourInBox(source: ImageData, item: Detection): BoxColour {
  const sample = sampleRegion(source, insetRegion(boxBounds(source, item), 0.08));

  if (sample.whiteWeight > sample.weight * 1.5 && sample.whitePixels > 2) {
    return {
      name: 'white',
      r: Math.round(sample.whiteR / sample.whiteWeight),
      g: Math.round(sample.whiteG / sample.whiteWeight),
      b: Math.round(sample.whiteB / sample.whiteWeight),
      pixels: sample.whitePixels,
    };
  }

  if (!sample.weight || sample.pixels < 3) {
    return {
      name: sample.maxValue < 30 ? 'dark' : 'unknown',
      r: 0,
      g: 0,
      b: 0,
      pixels: 0,
    };
  }

  return {
    name: colourName(sample.hue, sample.saturation, sample.value),
    r: Math.round(sample.r),
    g: Math.round(sample.g),
    b: Math.round(sample.b),
    pixels: sample.pixels,
  };
}

/**
 * Read a traffic light: red is the top (or left) lamp, amber the middle and
 * green the bottom (or right) lamp. Warm colours are resolved by finding
 * which lamp is lit, which is more reliable than hue alone for over-exposed
 * red LEDs and amber lamps.
 */
export function trafficSignalInBox(source: ImageData, item: Detection): string {
  const colour = colourInBox(source, item);
  if (colour.name === 'red') return 'RED';
  if (colour.name === 'green' || colour.name === 'cyan') return 'GREEN';
  const warm =
    colour.name === 'orange' ||
    colour.name === 'yellow' ||
    colour.name === 'pink' ||
    colour.name === 'purple';
  if (!warm) return 'UNKNOWN';

  const bounds = boxBounds(source, item);
  const vertical = item.height >= item.width;
  const bands = [0, 1, 2].map((index) => {
    if (vertical) {
      const height = (bounds.bottom - bounds.top) / 3;
      return sampleRegion(
        source,
        insetRegion(
          {
            left: bounds.left,
            top: Math.round(bounds.top + height * index),
            right: bounds.right,
            bottom: Math.round(bounds.top + height * (index + 1)),
          },
          0.05,
        ),
      );
    }
    const width = (bounds.right - bounds.left) / 3;
    return sampleRegion(
      source,
      insetRegion(
        {
          left: Math.round(bounds.left + width * index),
          top: bounds.top,
          right: Math.round(bounds.left + width * (index + 1)),
          bottom: bounds.bottom,
        },
        0.05,
      ),
    );
  });

  let best = 0;
  for (let i = 1; i < 3; i += 1) {
    if (bands[i].weight > bands[best].weight) best = i;
  }
  const total = bands[0].weight + bands[1].weight + bands[2].weight;
  if (total <= 0) return 'YELLOW';

  const bestHue = bands[best].hue;
  if (bestHue < 20 || bestHue >= 335) return 'RED';
  if (best === 0) return 'RED';
  if (best === 1) return 'YELLOW';
  return 'GREEN';
}

/** Draw detection rectangles and labels on the preview canvas. */
export function drawDetections(canvas: HTMLCanvasElement, results: Detection[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx || !results.length) return;
  const scale = Math.max(0.75, Math.min(2, canvas.width / 640));
  ctx.save();
  ctx.lineWidth = Math.max(2, 2 * scale);
  ctx.font = `${Math.round(12 * scale)}px "Segoe UI", sans-serif`;
  ctx.textBaseline = 'top';
  results.forEach((item, index) => {
    const colour = BOX_COLORS[index % BOX_COLORS.length];
    ctx.strokeStyle = colour;
    ctx.strokeRect(item.x, item.y, item.width, item.height);
    // If a classifier was run for this box, show "detected: class 96%".
    // Otherwise show the detector label and detector confidence.
    const caption = item.classLabel
      ? `${item.label}: ${item.classLabel} ${Math.round((item.classConfidence ?? 0) * 100)}%`
      : `${item.label} ${Math.round(item.confidence * 100)}%`;
    const padding = Math.round(4 * scale);
    const textWidth = ctx.measureText(caption).width;
    const textHeight = Math.round(14 * scale);
    ctx.fillStyle = colour;
    ctx.fillRect(item.x, Math.max(0, item.y - textHeight), textWidth + padding * 2, textHeight);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(caption, item.x + padding, Math.max(0, item.y - textHeight) + padding / 2);
  });
  ctx.restore();
}

class DetectorState {
  private coco: cocoSsd.ObjectDetection | null = null;
  private graph: tf.GraphModel | null = null;
  private kind: ObjectKind | null = null;
  private labels: string[] = [];
  private loadedUrl = '';
  private results: Detection[] = [];
  private labelFilter = 'any';
  private drawBoxes = true;
  private activeCrop: HTMLCanvasElement | null = null;

  private inputSize = 640;
  private scoreThreshold = 0.35;
  private iouThreshold = 0.45;
  private layout: YoloLayout = 'yolov8';

  get isLoaded() {
    return this.kind !== null;
  }

  get modelKind() {
    return this.kind;
  }

  get url() {
    return this.loadedUrl;
  }

  get shouldDrawBoxes() {
    return this.drawBoxes;
  }

  getLabels() {
    return [...this.labels];
  }

  /** Short description of the loaded model, used in the run log. */
  getModelInfo() {
    if (this.kind === 'coco') return 'COCO-SSD · 80 labels';
    if (this.kind === 'tfjs') {
      return `${this.layout} · ${this.inputSize}px · ${this.labels.length} label${
        this.labels.length === 1 ? '' : 's'
      }`;
    }
    return '';
  }

  getResults() {
    return [...this.results];
  }

  private applyLabelFilter(items: Detection[]): Detection[] {
    if (!this.labelFilter || this.labelFilter === 'any') return items;
    const want = this.labelFilter;
    return items.filter((item) => item.label.trim().toLowerCase() === want);
  }

  setDrawBoxes(value: boolean) {
    this.drawBoxes = value;
  }

  setLabelFilter(label: string) {
    this.labelFilter = (label || 'any').trim().toLowerCase();
  }

  getLabelFilter() {
    return this.labelFilter;
  }

  setScoreThreshold(value: number) {
    this.scoreThreshold = clamp(value, 0, 1);
  }

  getScoreThreshold() {
    return this.scoreThreshold;
  }

  clearCrop() {
    this.activeCrop = null;
  }

  setCrop(canvas: HTMLCanvasElement | null) {
    this.activeCrop = canvas;
  }

  /** Canvas that a following `predict from stage` block should classify. */
  predictCanvas() {
    return this.activeCrop;
  }

  resetRun() {
    this.results = [];
    this.activeCrop = null;
  }

  async load(kind: ObjectKind, input: string) {
    if (kind === 'coco') {
      if (!this.coco) {
        this.coco = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
      }
      this.kind = 'coco';
      this.loadedUrl = 'COCO-SSD';
      this.labels = [...COCO_LABELS];
      this.results = [];
      this.activeCrop = null;
      return this.getLabels();
    }

    const { modelUrl, base } = splitModelUrl(input);
    if (!modelUrl) throw new Error('Give a model.json path for a custom TFJS model.');

    const meta = await this.fetchMeta(base);
    if (this.graph) {
      this.graph.dispose();
      this.graph = null;
    }
    this.graph = await tf.loadGraphModel(modelUrl);
    this.kind = 'tfjs';
    this.loadedUrl = input.trim();

    const declared = String(meta.type ?? '').toLowerCase();
    this.layout = declared.includes('v5') || declared.includes('yolov5') ? 'yolov5' : 'yolov8';
    const declaredSize = Number(meta.inputSize) > 0 ? Number(meta.inputSize) : Number(meta.imgsz);
    this.inputSize = declaredSize > 0 ? declaredSize : 640;
    this.scoreThreshold =
      Number(meta.confidenceThreshold) > 0 ? clamp(Number(meta.confidenceThreshold), 0, 1) : 0.35;
    this.iouThreshold =
      Number(meta.iouThreshold) > 0 ? clamp(Number(meta.iouThreshold), 0, 1) : 0.45;

    const declaredLabels =
      readStringList(meta.labels).length > 0
        ? readStringList(meta.labels)
        : readStringList(meta.names).length > 0
          ? readStringList(meta.names)
          : readStringList(meta.classes).length > 0
            ? readStringList(meta.classes)
            : readStringList(meta.label_map);

    this.labels = declaredLabels;
    this.results = [];
    this.activeCrop = null;
    return this.getLabels();
  }

  private async fetchMeta(base: string): Promise<ModelMeta> {
    if (!base) return {};
    for (const name of ['metadata.json', 'metadata.yaml', 'metadata.yml']) {
      try {
        const response = await fetch(`${base}${name}`);
        if (!response.ok) continue;
        if (name.endsWith('.json')) return (await response.json()) as ModelMeta;
        return parseMetaYaml(await response.text());
      } catch {
        /* try the next metadata flavour */
      }
    }
    return {};
  }

  private ensureLabels(count: number) {
    if (!this.labels.length && count === COCO_LABELS.length) {
      // A stock YOLOv8/YOLOv5 COCO export without metadata still gets real names.
      this.labels = [...COCO_LABELS];
      return;
    }
    if (this.labels.length === count) return;
    if (this.labels.length > count) {
      this.labels = this.labels.slice(0, count);
      return;
    }
    const padded = [...this.labels];
    for (let i = padded.length; i < count; i++) padded.push(`class ${i}`);
    this.labels = padded;
  }

  async detect(source: HTMLCanvasElement): Promise<Detection[]> {
    if (this.kind === 'coco' && this.coco) {
      const raw = await this.coco.detect(source, 20, this.scoreThreshold);
      this.results = this.applyLabelFilter(
        raw.map((item) => ({
          label: item.class,
          confidence: item.score,
          x: clamp(item.bbox[0], 0, source.width),
          y: clamp(item.bbox[1], 0, source.height),
          width: clamp(item.bbox[2], 0, source.width),
          height: clamp(item.bbox[3], 0, source.height),
        })),
      );
      return this.getResults();
    }

    if (this.kind === 'tfjs' && this.graph) {
      this.results = this.applyLabelFilter(await this.detectYolo(source));
      return this.getResults();
    }

    throw new Error('Load an object model before detecting.');
  }

  private async detectYolo(source: HTMLCanvasElement): Promise<Detection[]> {
    if (!this.graph) return [];
    const size = this.inputSize;
    const width = source.width;
    const height = source.height;
    const scale = Math.min(size / Math.max(1, width), size / Math.max(1, height));
    const resizedW = Math.max(1, Math.round(width * scale));
    const resizedH = Math.max(1, Math.round(height * scale));
    const padX = Math.floor((size - resizedW) / 2);
    const padY = Math.floor((size - resizedH) / 2);
    const padRight = size - resizedW - padX;
    const padBottom = size - resizedH - padY;

    const input = tf.tidy(() => {
      const pixels = tf.browser.fromPixels(source).toFloat();
      const resized = tf.image.resizeBilinear(pixels, [resizedH, resizedW]);
      const padded = tf.pad(resized, [
        [padY, padBottom],
        [padX, padRight],
        [0, 0],
      ]);
      return padded.div(255).expandDims(0);
    });

    let output: tf.Tensor | tf.Tensor[];
    try {
      output = this.graph.execute(input);
    } catch (error) {
      input.dispose();
      throw error;
    }

    const tensors = Array.isArray(output) ? output : [output];
    const tensor = tensors[0];
    try {
      const shape = tensor.shape;
      let channels: number;
      let boxes: number;
      let channelsFirst: boolean;
      if (shape.length === 4 && shape[1] === 1) {
        [, , boxes, channels] = shape;
        channelsFirst = false;
      } else if (shape.length === 3) {
        const a = shape[1];
        const b = shape[2];
        channelsFirst = a < b;
        channels = channelsFirst ? a : b;
        boxes = channelsFirst ? b : a;
      } else {
        throw new Error('Unsupported model output shape.');
      }

      let layout = this.layout;
      if (this.labels.length) {
        if (channels === this.labels.length + 5) layout = 'yolov5';
        else if (channels === this.labels.length + 4) layout = 'yolov8';
      }
      const classOffset = layout === 'yolov5' ? 5 : 4;
      const classCount = channels - classOffset;
      if (classCount <= 0) throw new Error('Unsupported model output shape.');
      this.layout = layout;
      this.ensureLabels(classCount);

      const data = await tensor.data();
      const raw: Detection[] = [];

      const read = (box: number, channel: number) =>
        channelsFirst ? data[channel * boxes + box] : data[box * channels + channel];

      for (let box = 0; box < boxes; box++) {
        let score: number;
        let classIndex: number;
        if (layout === 'yolov5') {
          const objectness = read(box, 4);
          if (!Number.isFinite(objectness) || objectness < this.scoreThreshold) continue;
          let best = 0;
          classIndex = 0;
          for (let c = 0; c < classCount; c++) {
            const value = read(box, classOffset + c);
            if (value > best) {
              best = value;
              classIndex = c;
            }
          }
          score = objectness * best;
          if (score < this.scoreThreshold) continue;
        } else {
          let best = 0;
          classIndex = 0;
          for (let c = 0; c < classCount; c++) {
            const value = read(box, classOffset + c);
            if (value > best) {
              best = value;
              classIndex = c;
            }
          }
          score = best;
          if (score < this.scoreThreshold) continue;
        }

        let cx = read(box, 0);
        let cy = read(box, 1);
        let boxWidth = read(box, 2);
        let boxHeight = read(box, 3);
        if (cx <= 1.5 && cy <= 1.5 && boxWidth <= 1.5 && boxHeight <= 1.5) {
          cx *= size;
          cy *= size;
          boxWidth *= size;
          boxHeight *= size;
        }
        if (
          !Number.isFinite(cx) ||
          !Number.isFinite(cy) ||
          !Number.isFinite(boxWidth) ||
          !Number.isFinite(boxHeight) ||
          boxWidth <= 0 ||
          boxHeight <= 0
        ) {
          continue;
        }

        const left = (cx - boxWidth / 2 - padX) / scale;
        const top = (cy - boxHeight / 2 - padY) / scale;
        const finalWidth = boxWidth / scale;
        const finalHeight = boxHeight / scale;
        if (finalWidth < 2 || finalHeight < 2) continue;

        raw.push({
          label: this.labels[classIndex] ?? `class ${classIndex}`,
          confidence: clamp(score, 0, 1),
          x: clamp(left, 0, width),
          y: clamp(top, 0, height),
          width: clamp(finalWidth, 0, width),
          height: clamp(finalHeight, 0, height),
        });
      }

      return nonMaxSuppression(raw, this.iouThreshold);
    } finally {
      for (const item of tensors) item.dispose();
      input.dispose();
    }
  }

  count(label: string) {
    if (label === 'any') return this.results.length;
    return this.results.filter((item) => item.label === label).length;
  }

  /** Text list of how many boxes were found for each label. */
  summary() {
    if (!this.results.length) return 'No objects';
    const counts = new Map<string, number>();
    for (const item of this.results) {
      counts.set(item.label, (counts.get(item.label) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([label, total]) => `${label} x${total}`)
      .join(', ');
  }

  /** How many different labels were detected. */
  types() {
    return new Set(this.results.map((item) => item.label)).size;
  }

  best(label: string) {
    let choice: Detection | null = null;
    for (const item of this.results) {
      if (label !== 'any' && item.label !== label) continue;
      if (!choice || item.confidence > choice.confidence) choice = item;
    }
    return choice;
  }

  found(label: string) {
    return this.count(label) > 0;
  }

  /** Count detections matching detector label and (optionally) classifier class. */
  classCount(label: string, className: string) {
    const wantClass = (className || '').trim().toLowerCase();
    let total = 0;
    for (const item of this.results) {
      if (label !== 'any' && item.label !== label) continue;
      if (wantClass && wantClass !== 'any') {
        const got = (item.classLabel || '').trim().toLowerCase();
        if (got !== wantClass) continue;
      }
      total += 1;
    }
    return total;
  }

  /** Crop a single detection box out of a source image. */
  cropBox(source: ImageData, item: Detection): HTMLCanvasElement | null {
    const left = clamp(Math.floor(item.x), 0, source.width - 1);
    const top = clamp(Math.floor(item.y), 0, source.height - 1);
    const right = clamp(Math.ceil(item.x + item.width), left + 1, source.width);
    const bottom = clamp(Math.ceil(item.y + item.height), top + 1, source.height);
    const width = Math.max(1, right - left);
    const height = Math.max(1, bottom - top);

    const full = document.createElement('canvas');
    full.width = source.width;
    full.height = source.height;
    full.getContext('2d')?.putImageData(source, 0, 0);

    const crop = document.createElement('canvas');
    crop.width = width;
    crop.height = height;
    crop.getContext('2d')?.drawImage(full, left, top, width, height, 0, 0, width, height);
    return crop;
  }

  crop(source: ImageData, label: string): HTMLCanvasElement | null {
    const item = this.best(label);
    if (!item) return null;
    return this.cropBox(source, item);
  }

  /**
   * Run a classifier on every detected box that matches `label`.
   * This keeps the stage image untouched and stores the class label on each
   * detection so overlays can show e.g. "person: student 96%".
   */
  async classify(
    source: ImageData,
    label: string,
    predict: (canvas: HTMLCanvasElement) => Promise<{ className: string; probability: number }>,
  ): Promise<Array<{ detection: Detection; className: string; probability: number }>> {
    const out: Array<{ detection: Detection; className: string; probability: number }> = [];
    for (const item of this.results) {
      if (label !== 'any' && item.label !== label) continue;
      const crop = this.cropBox(source, item);
      if (!crop) continue;
      const res = await predict(crop);
      item.classLabel = res.className;
      item.classConfidence = res.probability;
      out.push({ detection: item, className: res.className, probability: res.probability });
    }
    return out;
  }
}

export const detectorState = new DetectorState();
