export type GrayscaleMethod = 'luminosity' | 'average' | 'lightness';
export type ThresholdMethod = 'binary' | 'otsu';
export type EdgeKernel = 'sobel' | 'prewitt' | 'laplacian';

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}

function luminance(r: number, g: number, b: number) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function applyChannelGain(
  src: ImageData,
  rGain: number,
  gGain: number,
  bGain: number,
): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  const fr = rGain / 100;
  const fg = gGain / 100;
  const fb = bGain / 100;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i] * fr;
    d[i + 1] = d[i + 1] * fg;
    d[i + 2] = d[i + 2] * fb;
  }
  return out;
}

export function toGrayscale(src: ImageData, method: GrayscaleMethod): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    let v: number;
    if (method === 'average') v = (r + g + b) / 3;
    else if (method === 'lightness') v = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
    else v = luminance(r, g, b);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  return out;
}

function otsuLevel(data: Uint8ClampedArray) {
  const histogram = Array.from({ length: 256 }, () => 0);
  const pixels = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    histogram[Math.round(luminance(data[i], data[i + 1], data[i + 2]))] += 1;
  }
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * histogram[i];

  let sumBackground = 0;
  let weightBackground = 0;
  let best = 0;
  let bestVariance = -1;

  for (let t = 0; t < 256; t++) {
    weightBackground += histogram[t];
    if (weightBackground === 0) continue;
    const weightForeground = pixels - weightBackground;
    if (weightForeground === 0) break;

    sumBackground += t * histogram[t];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (total - sumBackground) / weightForeground;
    const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;

    if (variance > bestVariance) {
      bestVariance = variance;
      best = t;
    }
  }
  return best;
}

export function thresholdImage(src: ImageData, level: number, method: ThresholdMethod): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  // Otsu returns the last bin of the dark class, so the bright class starts
  // one level higher — without the +1 a bimodal image would turn fully white.
  const cut = method === 'otsu' ? otsuLevel(d) + 1 : level;
  for (let i = 0; i < d.length; i += 4) {
    const v = luminance(d[i], d[i + 1], d[i + 2]) >= cut ? 255 : 0;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  return out;
}

function toLuminancePlane(src: ImageData) {
  const plane = new Float32Array(src.width * src.height);
  const d = src.data;
  for (let p = 0, i = 0; i < d.length; i += 4, p++) {
    plane[p] = luminance(d[i], d[i + 1], d[i + 2]);
  }
  return plane;
}

function convolve(plane: Float32Array, w: number, h: number, kernel: number[]) {
  const out = new Float32Array(plane.length);
  const side = Math.round(Math.sqrt(kernel.length));
  const half = side >> 1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let ky = 0; ky < side; ky++) {
        const sy = Math.min(h - 1, Math.max(0, y + ky - half));
        for (let kx = 0; kx < side; kx++) {
          const sx = Math.min(w - 1, Math.max(0, x + kx - half));
          sum += plane[sy * w + sx] * kernel[ky * side + kx];
        }
      }
      out[y * w + x] = sum;
    }
  }
  return out;
}

const SOBEL_X = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
const SOBEL_Y = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
const PREWITT_X = [-1, 0, 1, -1, 0, 1, -1, 0, 1];
const PREWITT_Y = [-1, -1, -1, 0, 0, 0, 1, 1, 1];
const LAPLACIAN = [0, 1, 0, 1, -4, 1, 0, 1, 0];

export function makeTransparent(src: ImageData, level: number, mode: 'below' | 'above'): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const brightness = luminance(d[i], d[i + 1], d[i + 2]);
    const shouldClear = mode === 'below' ? brightness < level : brightness > level;
    if (shouldClear) {
      d[i + 3] = 0; // alpha = 0 (transparent)
    }
  }
  return out;
}

// ---- Segmentation operations ----

export function chromaKey(
  src: ImageData,
  targetR: number,
  targetG: number,
  targetB: number,
  tolerance: number,
): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  const tol = (tolerance / 100) * 441.67; // max RGB distance ~441.67
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.sqrt(
      (d[i] - targetR) ** 2 + (d[i + 1] - targetG) ** 2 + (d[i + 2] - targetB) ** 2,
    );
    if (dist <= tol) {
      d[i + 3] = 0; // transparent
    }
  }
  return out;
}

export function blurImage(src: ImageData, kernelSize: number, type: 'gaussian' | 'box'): ImageData {
  const { width: w, height: h } = src;
  const out = cloneImageData(src);
  const d = out.data;
  const srcData = src.data;
  const half = Math.floor(kernelSize / 2);

  // Build kernel
  const kernel: number[] = [];
  let kernelSum = 0;
  for (let ky = 0; ky < kernelSize; ky++) {
    for (let kx = 0; kx < kernelSize; kx++) {
      let val: number;
      if (type === 'box') {
        val = 1;
      } else {
        // Gaussian
        const gx = kx - half;
        const gy = ky - half;
        const sigma = kernelSize / 6;
        val = Math.exp(-(gx * gx + gy * gy) / (2 * sigma * sigma));
      }
      kernel.push(val);
      kernelSum += val;
    }
  }
  // Normalize
  for (let i = 0; i < kernel.length; i++) kernel[i] /= kernelSum;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let ky = 0; ky < kernelSize; ky++) {
        for (let kx = 0; kx < kernelSize; kx++) {
          const sy = Math.min(h - 1, Math.max(0, y + ky - half));
          const sx = Math.min(w - 1, Math.max(0, x + kx - half));
          const idx = (sy * w + sx) * 4;
          const k = kernel[ky * kernelSize + kx];
          r += srcData[idx] * k;
          g += srcData[idx + 1] * k;
          b += srcData[idx + 2] * k;
          a += srcData[idx + 3] * k;
        }
      }
      const idx = (y * w + x) * 4;
      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
      d[idx + 3] = a;
    }
  }
  return out;
}

export function erode(src: ImageData, iterations: number, kernelSize: number): ImageData {
  const { width: w, height: h } = src;
  let current = cloneImageData(src);
  const half = Math.floor(kernelSize / 2);

  for (let iter = 0; iter < iterations; iter++) {
    const next = cloneImageData(current);
    const cd = current.data;
    const nd = next.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let minR = 255,
          minG = 255,
          minB = 255,
          minA = 255;
        for (let ky = 0; ky < kernelSize; ky++) {
          for (let kx = 0; kx < kernelSize; kx++) {
            const sy = Math.min(h - 1, Math.max(0, y + ky - half));
            const sx = Math.min(w - 1, Math.max(0, x + kx - half));
            const idx = (sy * w + sx) * 4;
            minR = Math.min(minR, cd[idx]);
            minG = Math.min(minG, cd[idx + 1]);
            minB = Math.min(minB, cd[idx + 2]);
            minA = Math.min(minA, cd[idx + 3]);
          }
        }
        const idx = (y * w + x) * 4;
        nd[idx] = minR;
        nd[idx + 1] = minG;
        nd[idx + 2] = minB;
        nd[idx + 3] = minA;
      }
    }
    current = next;
  }
  return current;
}

export function dilate(src: ImageData, iterations: number, kernelSize: number): ImageData {
  const { width: w, height: h } = src;
  let current = cloneImageData(src);
  const half = Math.floor(kernelSize / 2);

  for (let iter = 0; iter < iterations; iter++) {
    const next = cloneImageData(current);
    const cd = current.data;
    const nd = next.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let maxR = 0,
          maxG = 0,
          maxB = 0,
          maxA = 0;
        for (let ky = 0; ky < kernelSize; ky++) {
          for (let kx = 0; kx < kernelSize; kx++) {
            const sy = Math.min(h - 1, Math.max(0, y + ky - half));
            const sx = Math.min(w - 1, Math.max(0, x + kx - half));
            const idx = (sy * w + sx) * 4;
            maxR = Math.max(maxR, cd[idx]);
            maxG = Math.max(maxG, cd[idx + 1]);
            maxB = Math.max(maxB, cd[idx + 2]);
            maxA = Math.max(maxA, cd[idx + 3]);
          }
        }
        const idx = (y * w + x) * 4;
        nd[idx] = maxR;
        nd[idx + 1] = maxG;
        nd[idx + 2] = maxB;
        nd[idx + 3] = maxA;
      }
    }
    current = next;
  }
  return current;
}

export function detectContours(
  src: ImageData,
  _mode: 'all' | 'external',
  _minArea: number,
): ImageData {
  // Simple contour detection: find edges and highlight them
  const { width: w, height: h } = src;
  const out = cloneImageData(src);
  const gray = toLuminancePlane(src);
  // Sobel edge detection
  const gx = convolve(gray, w, h, [-1, 0, 1, -2, 0, 2, -1, 0, 1]);
  const gy = convolve(gray, w, h, [-1, -2, -1, 0, 0, 0, 1, 2, 1]);
  const d = out.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const mag = Math.hypot(gx[i], gy[i]);
      const idx = i * 4;
      if (mag > 50) {
        d[idx] = 255;
        d[idx + 1] = 0;
        d[idx + 2] = 0;
      } else {
        d[idx] = src.data[idx];
        d[idx + 1] = src.data[idx + 1];
        d[idx + 2] = src.data[idx + 2];
      }
    }
  }
  return out;
}

export function setAlpha(src: ImageData, mode: 'set' | 'clear', value: number): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    if (mode === 'set') {
      d[i + 3] = value;
    } else {
      d[i + 3] = 255; // clear = fully opaque
    }
  }
  return out;
}

export function invertImage(src: ImageData): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 255 - d[i];
    d[i + 1] = 255 - d[i + 1];
    d[i + 2] = 255 - d[i + 2];
  }
  return out;
}

export function edgeDetect(src: ImageData, kernel: EdgeKernel): ImageData {
  const { width: w, height: h } = src;
  const plane = toLuminancePlane(src);
  let magnitudes: Float32Array;

  if (kernel === 'laplacian') {
    magnitudes = convolve(plane, w, h, LAPLACIAN).map(Math.abs) as Float32Array;
  } else {
    const kx = kernel === 'prewitt' ? PREWITT_X : SOBEL_X;
    const ky = kernel === 'prewitt' ? PREWITT_Y : SOBEL_Y;
    const gx = convolve(plane, w, h, kx);
    const gy = convolve(plane, w, h, ky);
    magnitudes = new Float32Array(plane.length);
    for (let i = 0; i < magnitudes.length; i++) {
      magnitudes[i] = Math.hypot(gx[i], gy[i]);
    }
  }

  let peak = 1;
  for (let i = 0; i < magnitudes.length; i++) {
    if (magnitudes[i] > peak) peak = magnitudes[i];
  }

  const out = cloneImageData(src);
  const d = out.data;
  const scale = 255 / peak;
  for (let p = 0, i = 0; i < d.length; i += 4, p++) {
    const v = Math.min(255, magnitudes[p] * scale);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  return out;
}

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255,
    gn = g / 255,
    bn = b / 255;
  const max = Math.max(rn, gn, bn),
    min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s * 100, max * 100];
}

export function colorRangeMask(
  src: ImageData,
  target: 'green' | 'red' | 'blue' | 'yellow' | 'custom',
  tolerance: number,
  customHue = 120,
): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  const tol = Math.max(0, Math.min(180, tolerance));
  const hueTarget =
    target === 'green'
      ? 120
      : target === 'red'
        ? 0
        : target === 'blue'
          ? 240
          : target === 'yellow'
            ? 60
            : ((customHue % 360) + 360) % 360;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) continue;
    const [h, s, v] = rgbToHsv(d[i], d[i + 1], d[i + 2]);
    let dh = Math.abs(h - hueTarget);
    dh = Math.min(dh, 360 - dh);
    // red wraps around 0
    const match =
      target === 'red'
        ? (h <= tol || h >= 360 - tol) && s >= 20 && v >= 15
        : dh <= tol && s >= 20 && v >= 15;
    if (!match) {
      d[i + 3] = 0; // hide non-matching pixels
    }
  }
  return out;
}

export function morphology(
  src: ImageData,
  op: 'open' | 'close',
  iterations: number,
  kernelSize: number,
): ImageData {
  const it = Math.max(1, Math.min(10, Math.round(iterations)));
  const k = kernelSize === 5 ? 5 : 3;
  let out = src;
  if (op === 'open') {
    out = erode(out, it, k);
    out = dilate(out, it, k);
  } else {
    out = dilate(out, it, k);
    out = erode(out, it, k);
  }
  return out;
}

export function removeSmallRegions(src: ImageData, minAreaPercent: number): ImageData {
  const out = cloneImageData(src);
  const w = out.width,
    h = out.height;
  const d = out.data;
  const total = w * h;
  const minArea = Math.max(1, Math.round((Math.max(0, minAreaPercent) / 100) * total));
  const visited = new Uint8Array(total);
  const idx = (x: number, y: number) => y * w + x;
  const isFg = (p: number) => d[p * 4 + 3] > 10 && d[p * 4] + d[p * 4 + 1] + d[p * 4 + 2] > 30;
  const stack: number[] = [];
  const comp: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = idx(x, y);
      if (visited[p] || !isFg(p)) continue;
      stack.length = 0;
      comp.length = 0;
      stack.push(p);
      visited[p] = 1;
      while (stack.length) {
        const cur = stack.pop() as number;
        comp.push(cur);
        const cx = cur % w,
          cy = (cur / w) | 0;
        const nbs = [cur - 1, cur + 1, cur - w, cur + w];
        for (const nb of nbs) {
          if (nb < 0 || nb >= total) continue;
          const nx = nb % w,
            ny = (nb / w) | 0;
          if (Math.abs(nx - cx) + Math.abs(ny - cy) !== 1) continue;
          if (visited[nb] || !isFg(nb)) continue;
          visited[nb] = 1;
          stack.push(nb);
        }
      }
      if (comp.length < minArea) {
        for (const cp of comp) {
          const i = cp * 4;
          d[i + 3] = 0;
        }
      }
    }
  }
  return out;
}

export function cannyEdge(src: ImageData, threshold1: number, threshold2: number): ImageData {
  // 1) grayscale + light blur
  const gray = toGrayscale(src, 'luminosity');
  const blurred = blurImage(gray, 3, 'gaussian');
  const w = blurred.width,
    h = blurred.height;
  const d = blurred.data;
  const lum = new Float32Array(w * h);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) lum[p] = d[i];

  // 2) Sobel gradients
  const mag = new Float32Array(w * h);
  const ang = new Float32Array(w * h);
  const kx = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
  const ky = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let gx = 0,
        gy = 0,
        k = 0;
      for (let ky2 = -1; ky2 <= 1; ky2++) {
        for (let kx2 = -1; kx2 <= 1; kx2++) {
          const v = lum[(y + ky2) * w + (x + kx2)];
          gx += v * kx[k];
          gy += v * ky[k];
          k++;
        }
      }
      const idx = y * w + x;
      mag[idx] = Math.sqrt(gx * gx + gy * gy);
      ang[idx] = Math.atan2(gy, gx);
    }
  }

  // 3) Non-maximum suppression
  const nms = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      let a = (ang[idx] * 180) / Math.PI;
      if (a < 0) a += 180;
      let q = 0,
        r = 0;
      if ((a >= 0 && a < 22.5) || (a >= 157.5 && a <= 180)) {
        q = mag[idx + 1];
        r = mag[idx - 1];
      } else if (a >= 22.5 && a < 67.5) {
        q = mag[idx - w + 1];
        r = mag[idx + w - 1];
      } else if (a >= 67.5 && a < 112.5) {
        q = mag[idx - w];
        r = mag[idx + w];
      } else {
        q = mag[idx - w - 1];
        r = mag[idx + w + 1];
      }
      nms[idx] = mag[idx] >= q && mag[idx] >= r ? mag[idx] : 0;
    }
  }

  // 4) Double threshold + hysteresis
  const low = Math.max(0, Math.min(255, Math.min(threshold1, threshold2)));
  const high = Math.max(0, Math.min(255, Math.max(threshold1, threshold2)));
  const strong = 255,
    weak = 75;
  const edge = new Uint8ClampedArray(w * h);
  for (let i = 0; i < nms.length; i++) {
    if (nms[i] >= high) edge[i] = strong;
    else if (nms[i] >= low) edge[i] = weak;
  }
  // hysteresis: promote weak connected to strong
  let changed = true;
  while (changed) {
    changed = false;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (edge[idx] !== weak) continue;
        const hasStrong =
          edge[idx - 1] === strong ||
          edge[idx + 1] === strong ||
          edge[idx - w] === strong ||
          edge[idx + w] === strong ||
          edge[idx - w - 1] === strong ||
          edge[idx - w + 1] === strong ||
          edge[idx + w - 1] === strong ||
          edge[idx + w + 1] === strong;
        if (hasStrong) {
          edge[idx] = strong;
          changed = true;
        }
      }
    }
  }
  for (let i = 0; i < edge.length; i++) if (edge[i] !== strong) edge[i] = 0;

  const out = cloneImageData(src);
  const od = out.data;
  for (let i = 0, p = 0; i < od.length; i += 4, p++) {
    const v = edge[p];
    od[i] = v;
    od[i + 1] = v;
    od[i + 2] = v;
    od[i + 3] = 255;
  }
  return out;
}

export function adjustBrightnessContrast(
  src: ImageData,
  brightness: number,
  contrast: number,
): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  const b = Math.max(-100, Math.min(100, brightness)) * 2.55;
  const c = Math.max(-100, Math.min(100, contrast));
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  for (let i = 0; i < d.length; i += 4) {
    d[i] = clamp(factor * (d[i] + b - 128) + 128, 0, 255);
    d[i + 1] = clamp(factor * (d[i + 1] + b - 128) + 128, 0, 255);
    d[i + 2] = clamp(factor * (d[i + 2] + b - 128) + 128, 0, 255);
  }
  return out;
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r1 = 0,
    g1 = 0,
    b1 = 0;
  if (hh >= 0 && hh < 1) {
    r1 = c;
    g1 = x;
  } else if (hh < 2) {
    r1 = x;
    g1 = c;
  } else if (hh < 3) {
    g1 = c;
    b1 = x;
  } else if (hh < 4) {
    g1 = x;
    b1 = c;
  } else if (hh < 5) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }
  const m = v - c;
  return [(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255];
}

export function adjustHsv(
  src: ImageData,
  hueShift: number,
  satPercent: number,
  valPercent: number,
): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  const sMul = Math.max(0, satPercent) / 100;
  const vMul = Math.max(0, valPercent) / 100;
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, v] = rgbToHsv(d[i], d[i + 1], d[i + 2]);
    let nh = (h + hueShift) % 360;
    if (nh < 0) nh += 360;
    const ns = Math.max(0, Math.min(100, s * sMul));
    const nv = Math.max(0, Math.min(100, v * vMul));
    const [r, g, b] = hsvToRgb(nh, ns / 100, nv / 100);
    d[i] = clamp(r, 0, 255);
    d[i + 1] = clamp(g, 0, 255);
    d[i + 2] = clamp(b, 0, 255);
  }
  return out;
}

function srgbToLinear(c: number) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function linearToSrgb(c: number) {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return clamp(v * 255, 0, 255);
}
function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const rl = srgbToLinear(r),
    gl = srgbToLinear(g),
    bl = srgbToLinear(b);
  let x = rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375;
  let y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  let z = rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041;
  x /= 0.95047;
  y /= 1.0;
  z /= 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x),
    fy = f(y),
    fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
function labToRgb(L: number, a: number, bb: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - bb / 200;
  const finv = (t: number) => {
    const t3 = t * t * t;
    return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787;
  };
  const x = 0.95047 * finv(fx);
  const y = 1.0 * finv(fy);
  const z = 1.08883 * finv(fz);
  const rl = x * 3.2404542 + y * -1.5371385 + z * -0.4985314;
  const gl = x * -0.969266 + y * 1.8760108 + z * 0.041556;
  const bl = x * 0.0556434 + y * -0.2040259 + z * 1.0572252;
  return [linearToSrgb(rl), linearToSrgb(gl), linearToSrgb(bl)];
}

export function adjustLab(
  src: ImageData,
  lShift: number,
  aShift: number,
  bShift: number,
): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  for (let i = 0; i < d.length; i += 4) {
    let [L, A, B] = rgbToLab(d[i], d[i + 1], d[i + 2]);
    L = Math.max(0, Math.min(100, L + lShift));
    A = Math.max(-128, Math.min(127, A + aShift));
    B = Math.max(-128, Math.min(127, B + bShift));
    const [r, g, b] = labToRgb(L, A, B);
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
  return out;
}

export function histogramEqualize(src: ImageData): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  const hist = Array.from({ length: 256 }, () => 0);
  const total = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.round(luminance(d[i], d[i + 1], d[i + 2]));
    hist[Math.max(0, Math.min(255, y))]++;
  }
  const cdf = Array.from({ length: 256 }, () => 0);
  cdf[0] = hist[0];
  for (let i = 1; i < 256; i++) cdf[i] = cdf[i - 1] + hist[i];
  const cdfMin = cdf.find((v) => v > 0) ?? 0;
  const denom = Math.max(1, total - cdfMin);
  const map = cdf.map((v) => Math.round(((v - cdfMin) / denom) * 255));
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.max(0, Math.min(255, Math.round(luminance(d[i], d[i + 1], d[i + 2]))));
    const ny = map[y];
    const ratio = y === 0 ? 0 : ny / y;
    // preserve color roughly by scaling channels
    d[i] = clamp(d[i] * (y === 0 ? ny / 1 : ratio), 0, 255);
    d[i + 1] = clamp(d[i + 1] * (y === 0 ? ny / 1 : ratio), 0, 255);
    d[i + 2] = clamp(d[i + 2] * (y === 0 ? ny / 1 : ratio), 0, 255);
  }
  return out;
}

export function drawHistogram(src: ImageData): ImageData {
  // Draw histogram overlay on a copy of image (simple luminance histogram)
  const out = cloneImageData(src);
  const d = out.data;
  const hist = Array.from({ length: 256 }, () => 0);
  for (let i = 0; i < d.length; i += 4) {
    const y = Math.max(0, Math.min(255, Math.round(luminance(d[i], d[i + 1], d[i + 2]))));
    hist[y]++;
  }
  const max = Math.max(1, ...hist);
  const w = out.width,
    h = out.height;
  const plotH = Math.max(40, Math.floor(h * 0.35));
  const plotW = Math.max(64, Math.floor(w * 0.6));
  const originX = 10,
    originY = h - 10;
  // background panel
  for (let y = originY - plotH; y <= originY; y++) {
    for (let x = originX; x <= originX + plotW; x++) {
      if (x < 0 || x >= w || y < 0 || y >= h) continue;
      const i = (y * w + x) * 4;
      d[i] = d[i] * 0.25;
      d[i + 1] = d[i + 1] * 0.25;
      d[i + 2] = d[i + 2] * 0.25;
      d[i + 3] = 220;
    }
  }
  for (let x = 0; x < 256; x++) {
    const barH = Math.round((hist[x] / max) * (plotH - 2));
    const px = originX + Math.floor((x / 255) * (plotW - 1));
    for (let y = 0; y < barH; y++) {
      const yy = originY - y;
      if (yy < 0 || yy >= h || px < 0 || px >= w) continue;
      const i = (yy * w + px) * 4;
      d[i] = 220;
      d[i + 1] = 240;
      d[i + 2] = 255;
      d[i + 3] = 255;
    }
  }
  return out;
}

export function falseColor(
  src: ImageData,
  rFrom: 'r' | 'g' | 'b',
  gFrom: 'r' | 'g' | 'b',
  bFrom: 'r' | 'g' | 'b',
): ImageData {
  const out = cloneImageData(src);
  const d = out.data;
  const get = (i: number, ch: 'r' | 'g' | 'b') => d[i + (ch === 'r' ? 0 : ch === 'g' ? 1 : 2)];
  for (let i = 0; i < d.length; i += 4) {
    const rr = get(i, rFrom),
      gg = get(i, gFrom),
      bb = get(i, bFrom);
    d[i] = rr;
    d[i + 1] = gg;
    d[i + 2] = bb;
  }
  return out;
}
