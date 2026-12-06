/**
 * Colour-based disease-spot finder.
 *
 * This is not a trained detector: it looks for brown / yellow / dark patches
 * inside the leaf and draws a box around each patch. It works on any leaf
 * photo with a reasonably clean background, but it is a heuristic, so a real
 * YOLO model is still better when one is available.
 */

export type Spot = {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Number of analysis pixels inside the patch. */
  pixels: number;
  /** How solid the patch is (pixels / box area), 0–1. */
  fill: number;
};

export type SpotResult = {
  spots: Spot[];
  /** Affected pixels as a percentage of the leaf. */
  areaPercent: number;
  /** Leaf pixels as a percentage of the whole picture. */
  leafPercent: number;
};

const ANALYSIS_EDGE = 360;
const MAX_SPOTS = 40;

type Hsv = { hue: number; sat: number; val: number };

function toHsv(r: number, g: number, b: number): Hsv {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return {
    hue,
    sat: max === 0 ? 0 : delta / max,
    val: max / 255,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function countMask(mask: Uint8Array) {
  let total = 0;
  for (let i = 0; i < mask.length; i += 1) total += mask[i];
  return total;
}

function erodeMask(mask: Uint8Array, width: number, height: number, iterations = 1) {
  let current = mask;
  for (let iter = 0; iter < iterations; iter += 1) {
    const next = new Uint8Array(current.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        if (!current[p]) continue;
        let keep = true;
        for (let dy = -1; dy <= 1 && keep; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height || !current[ny * width + nx]) {
              keep = false;
              break;
            }
          }
        }
        if (keep) next[p] = 1;
      }
    }
    current = next;
  }
  return current;
}

function dilateMask(mask: Uint8Array, width: number, height: number, iterations = 1) {
  let current = mask;
  for (let iter = 0; iter < iterations; iter += 1) {
    const next = new Uint8Array(current.length);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const p = y * width + x;
        if (!current[p]) continue;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            next[ny * width + nx] = 1;
          }
        }
      }
    }
    current = next;
  }
  return current;
}

/** Fill enclosed background holes so the leaf mask covers its own spots. */
function fillHoles(mask: Uint8Array, width: number, height: number) {
  const outside = new Uint8Array(mask.length);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    const p = y * width + x;
    if (mask[p] || outside[p]) return;
    outside[p] = 1;
    stack.push(p);
  };

  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }

  while (stack.length) {
    const p = stack.pop()!;
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) push(x - 1, y);
    if (x + 1 < width) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y + 1 < height) push(x, y + 1);
  }

  const filled = new Uint8Array(mask);
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i] && !outside[i]) filled[i] = 1;
  }
  return filled;
}

type Component = {
  size: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  pixels: number[];
};

function labelComponents(mask: Uint8Array, width: number, height: number) {
  const labels = new Int32Array(mask.length);
  labels.fill(-1);
  const comps: Component[] = [];
  const stack: number[] = [];

  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || labels[start] !== -1) continue;
    const id = comps.length;
    const comp: Component = {
      size: 0,
      minX: width,
      minY: height,
      maxX: 0,
      maxY: 0,
      pixels: [],
    };
    labels[start] = id;
    stack.push(start);

    while (stack.length) {
      const p = stack.pop()!;
      const x = p % width;
      const y = (p - x) / width;
      comp.size += 1;
      comp.pixels.push(p);
      if (x < comp.minX) comp.minX = x;
      if (y < comp.minY) comp.minY = y;
      if (x > comp.maxX) comp.maxX = x;
      if (y > comp.maxY) comp.maxY = y;

      if (x > 0) {
        const q = p - 1;
        if (mask[q] && labels[q] === -1) {
          labels[q] = id;
          stack.push(q);
        }
      }
      if (x + 1 < width) {
        const q = p + 1;
        if (mask[q] && labels[q] === -1) {
          labels[q] = id;
          stack.push(q);
        }
      }
      if (y > 0) {
        const q = p - width;
        if (mask[q] && labels[q] === -1) {
          labels[q] = id;
          stack.push(q);
        }
      }
      if (y + 1 < height) {
        const q = p + width;
        if (mask[q] && labels[q] === -1) {
          labels[q] = id;
          stack.push(q);
        }
      }
    }

    comps.push(comp);
  }

  return comps;
}

function median(values: number[]) {
  values.sort((a, b) => a - b);
  return values[values.length >> 1] ?? 0;
}

/** Fallback leaf mask for pictures with no large green area. */
function leafFromBackground(
  r: Uint8Array,
  g: Uint8Array,
  b: Uint8Array,
  width: number,
  height: number,
) {
  const total = width * height;
  const patch = Math.max(2, Math.round(Math.min(width, height) * 0.07));
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const corners: Array<[number, number]> = [
    [0, 0],
    [Math.max(0, width - patch), 0],
    [0, Math.max(0, height - patch)],
    [Math.max(0, width - patch), Math.max(0, height - patch)],
  ];

  for (const [cx, cy] of corners) {
    for (let y = cy; y < Math.min(height, cy + patch); y += 1) {
      for (let x = cx; x < Math.min(width, cx + patch); x += 1) {
        const i = y * width + x;
        rs.push(r[i]);
        gs.push(g[i]);
        bs.push(b[i]);
      }
    }
  }

  const br = median(rs);
  const bg = median(gs);
  const bb = median(bs);
  const corner = toHsv(br, bg, bb);

  // The leaf itself reaches the corners: keep the whole picture.
  if (corner.hue >= 55 && corner.hue <= 180 && corner.sat >= 0.18) {
    return new Uint8Array(total).fill(1);
  }

  const background = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const distance =
      Math.abs(r[i] - br) + Math.abs(g[i] - bg) + Math.abs(b[i] - bb);
    if (distance < 70) background[i] = 1;
  }

  const leaf = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) leaf[i] = background[i] ? 0 : 1;

  const comps = labelComponents(leaf, width, height).sort((a, b) => b.size - a.size);
  const keep = new Uint8Array(total);
  if (!comps.length) return keep;
  const largest = comps[0].size;
  for (const comp of comps) {
    if (comp.size < largest * 0.05) break;
    for (const p of comp.pixels) keep[p] = 1;
  }
  return keep;
}

function mergeSpots(spots: Spot[]) {
  const merged = [...spots];
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < merged.length; i += 1) {
      for (let j = i + 1; j < merged.length; j += 1) {
        const a = merged[i];
        const c = merged[j];
        const overlapX = Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x);
        const overlapY = Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y);
        if (overlapX <= 0 || overlapY <= 0) continue;
        const left = Math.min(a.x, c.x);
        const top = Math.min(a.y, c.y);
        const right = Math.max(a.x + a.width, c.x + c.width);
        const bottom = Math.max(a.y + a.height, c.y + c.height);
        merged[i] = {
          x: left,
          y: top,
          width: right - left,
          height: bottom - top,
          pixels: a.pixels + c.pixels,
          fill: Math.max(a.fill, c.fill),
        };
        merged.splice(j, 1);
        changed = true;
        break outer;
      }
    }
  }
  return merged.sort((a, b) => b.pixels - a.pixels).slice(0, MAX_SPOTS);
}

export function findSpots(source: ImageData, minAreaPercent = 0.3): SpotResult {
  const { width: sourceWidth, height: sourceHeight } = source;
  if (!sourceWidth || !sourceHeight) {
    return { spots: [], areaPercent: 0, leafPercent: 0 };
  }

  const scale = Math.min(1, ANALYSIS_EDGE / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const total = width * height;
  const data = source.data;

  const r = new Uint8Array(total);
  const g = new Uint8Array(total);
  const b = new Uint8Array(total);
  const hue = new Float32Array(total);
  const sat = new Float32Array(total);
  const val = new Float32Array(total);

  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(sourceHeight - 1, Math.floor((y + 0.5) / scale));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(sourceWidth - 1, Math.floor((x + 0.5) / scale));
      const i = (sy * sourceWidth + sx) * 4;
      const p = y * width + x;
      r[p] = data[i];
      g[p] = data[i + 1];
      b[p] = data[i + 2];
      const hsv = toHsv(r[p], g[p], b[p]);
      hue[p] = hsv.hue;
      sat[p] = hsv.sat;
      val[p] = hsv.val;
    }
  }

  // Green pixels give a strong leaf seed for most healthy / partly diseased leaves.
  const green = new Uint8Array(total);
  let greenTotal = 0;
  for (let i = 0; i < total; i += 1) {
    if (hue[i] >= 55 && hue[i] <= 180 && sat[i] >= 0.18 && val[i] >= 0.1) {
      green[i] = 1;
      greenTotal += 1;
    }
  }

  let leafSeed: Uint8Array | null = null;
  if (greenTotal >= total * 0.04) {
    const comps = labelComponents(green, width, height).sort((a, b) => b.size - a.size);
    if (comps.length && comps[0].size >= total * 0.06) {
      leafSeed = new Uint8Array(total);
      const largest = comps[0].size;
      for (const comp of comps) {
        if (comp.size < largest * 0.08) break;
        for (const p of comp.pixels) leafSeed[p] = 1;
      }
    }
  }
  if (!leafSeed) leafSeed = leafFromBackground(r, g, b, width, height);

  let leaf: Uint8Array = fillHoles(leafSeed, width, height);
  leaf = dilateMask(leaf, width, height, 1);
  // Ignore the very edge of the leaf where background colours blend in.
  const leafCore = erodeMask(leaf, width, height, 1);
  const leafArea = countMask(leafCore) || countMask(leaf);
  if (!leafArea) {
    return { spots: [], areaPercent: 0, leafPercent: 0 };
  }

  // Reference colour: green tissue when it exists, otherwise the dominant
  // leaf colour (so a yellow leaf is not treated as one large spot).
  let rr = 0;
  let rg = 0;
  let rb = 0;
  let greenCount = 0;
  for (let i = 0; i < total; i += 1) {
    if (!leafCore[i] || !green[i]) continue;
    rr += r[i];
    rg += g[i];
    rb += b[i];
    greenCount += 1;
  }

  if (greenCount >= leafArea * 0.15) {
    rr /= greenCount;
    rg /= greenCount;
    rb /= greenCount;
  } else {
    const bins = new Int32Array(4096);
    const sumsR = new Float64Array(4096);
    const sumsG = new Float64Array(4096);
    const sumsB = new Float64Array(4096);
    for (let i = 0; i < total; i += 1) {
      if (!leafCore[i]) continue;
      const bin = ((r[i] >> 4) << 8) | ((g[i] >> 4) << 4) | (b[i] >> 4);
      bins[bin] += 1;
      sumsR[bin] += r[i];
      sumsG[bin] += g[i];
      sumsB[bin] += b[i];
    }
    let best = 0;
    for (let i = 1; i < bins.length; i += 1) {
      if (bins[i] > bins[best]) best = i;
    }
    const n = bins[best] || 1;
    rr = sumsR[best] / n;
    rg = sumsG[best] / n;
    rb = sumsB[best] / n;
  }

  const referenceValue = Math.max(35, toHsv(rr, rg, rb).val * 255);
  const spot = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    if (!leafCore[i] || green[i]) continue;
    const distance =
      (Math.abs(r[i] - rr) + Math.abs(g[i] - rg) + Math.abs(b[i] - rb)) / 765;
    const dark = val[i] * 255 <= referenceValue * 0.62 && sat[i] >= 0.06;
    const warm =
      sat[i] >= 0.24 &&
      (hue[i] < 55 || hue[i] > 185) &&
      distance >= 0.16;
    const pale = sat[i] <= 0.22 && val[i] * 255 >= 190 && distance >= 0.18;
    if (dark || warm || pale) spot[i] = 1;
  }

  // Remove single-pixel noise, then join pixels of the same lesion.
  let spotMask = erodeMask(spot, width, height, 1);
  spotMask = dilateMask(spotMask, width, height, 2);

  const minArea = Math.max(5, (total * clamp(minAreaPercent, 0.02, 10)) / 100);
  const accepted: Spot[] = [];
  let spotPixels = 0;
  for (const comp of labelComponents(spotMask, width, height)) {
    if (comp.size < minArea) continue;
    const boxWidth = comp.maxX - comp.minX + 1;
    const boxHeight = comp.maxY - comp.minY + 1;
    if (boxWidth < 2 || boxHeight < 2) continue;
    const fill = comp.size / (boxWidth * boxHeight);
    if (fill < 0.16) continue;
    if (Math.max(boxWidth, boxHeight) / Math.min(boxWidth, boxHeight) > 10) continue;
    const touchesBorder =
      comp.minX <= 1 ||
      comp.minY <= 1 ||
      comp.maxX >= width - 2 ||
      comp.maxY >= height - 2;
    if (touchesBorder && fill < 0.35) continue;
    accepted.push({
      x: comp.minX / scale,
      y: comp.minY / scale,
      width: boxWidth / scale,
      height: boxHeight / scale,
      pixels: comp.size,
      fill,
    });
    spotPixels += comp.size;
  }

  const spots = mergeSpots(accepted);
  const areaPercent = clamp((spotPixels / leafArea) * 100, 0, 100);
  return {
    spots,
    areaPercent: Math.round(areaPercent * 10) / 10,
    leafPercent: Math.round((leafArea / total) * 1000) / 10,
  };
}

/** Draw the spotted patches on the preview overlay. */
export function drawSpots(canvas: HTMLCanvasElement, spots: Spot[]) {
  const context = canvas.getContext('2d');
  if (!context || !spots.length) return;

  const scale = Math.max(1, canvas.width / 640);
  const fontSize = Math.max(12, Math.round(14 * scale));
  context.save();
  context.lineWidth = Math.max(2, Math.round(2 * scale));
  context.font = `700 ${fontSize}px "Segoe UI", Inter, system-ui, sans-serif`;
  context.textBaseline = 'bottom';
  context.textAlign = 'left';

  spots.forEach((spot, index) => {
    context.fillStyle = 'rgba(249, 115, 22, 0.16)';
    context.fillRect(spot.x, spot.y, spot.width, spot.height);
    context.strokeStyle = '#F97316';
    context.strokeRect(spot.x, spot.y, spot.width, spot.height);

    const label = `disease ${index + 1}`;
    const textWidth = context.measureText(label).width;
    const boxHeight = fontSize + Math.round(6 * scale);
    const top = Math.max(0, spot.y - boxHeight);
    context.fillStyle = 'rgba(15, 23, 42, 0.78)';
    context.fillRect(spot.x, top, textWidth + Math.round(10 * scale), boxHeight);
    context.fillStyle = '#FDBA74';
    context.fillText(label, spot.x + Math.round(5 * scale), top + boxHeight - Math.round(3 * scale));
  });

  context.restore();
}

class SpotState {
  private spots: Spot[] = [];
  private areaPercent = 0;
  private leafPercent = 0;
  private drawBoxes = true;

  get shouldDrawBoxes() {
    return this.drawBoxes;
  }

  setDrawBoxes(value: boolean) {
    this.drawBoxes = value;
  }

  resetRun() {
    this.spots = [];
    this.areaPercent = 0;
    this.leafPercent = 0;
  }

  find(source: ImageData, minAreaPercent = 0.3) {
    const result = findSpots(source, minAreaPercent);
    this.spots = result.spots;
    this.areaPercent = result.areaPercent;
    this.leafPercent = result.leafPercent;
    return result;
  }

  count() {
    return this.spots.length;
  }

  area() {
    return this.areaPercent;
  }

  leaf() {
    return this.leafPercent;
  }

  getSpots() {
    return [...this.spots];
  }
}

export const spotState = new SpotState();
