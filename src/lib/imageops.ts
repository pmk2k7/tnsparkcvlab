export type GrayscaleMethod = 'luminosity' | 'average' | 'lightness';
export type ThresholdMethod = 'binary' | 'otsu';
export type EdgeKernel = 'sobel' | 'prewitt' | 'laplacian';

export function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
}

function luminance(r: number, g: number, b: number) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function applyChannelGain(src: ImageData, rGain: number, gGain: number, bGain: number): ImageData {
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
  const histogram = new Array<number>(256).fill(0);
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
    const variance =
      weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;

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
  const cut = method === 'otsu' ? otsuLevel(d) : level;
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
    const shouldClear =
      mode === 'below' ? brightness < level : brightness > level;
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
      (d[i] - targetR) ** 2 +
        (d[i + 1] - targetG) ** 2 +
        (d[i + 2] - targetB) ** 2,
    );
    if (dist <= tol) {
      d[i + 3] = 0; // transparent
    }
  }
  return out;
}

export function blurImage(
  src: ImageData,
  kernelSize: number,
  type: 'gaussian' | 'box',
): ImageData {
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
      let r = 0, g = 0, b = 0, a = 0;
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
        let minR = 255, minG = 255, minB = 255, minA = 255;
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
        let maxR = 0, maxG = 0, maxB = 0, maxA = 0;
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

export function detectContours(src: ImageData, _mode: 'all' | 'external', _minArea: number): ImageData {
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
