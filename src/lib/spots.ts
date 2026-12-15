/**
 * Region finder used by the `find regions` block.
 *
 * `coloured spots` is the leaf pipeline: it looks for brown / yellow / dark
 * patches inside a leaf and draws a box around each one. The `dark` / `bright`
 * modes are generic tonal detectors that compare every pixel with its local
 * surroundings, so they work on X-ray, MRI, microscopy, documents and ordinary
 * photos as well. Both are heuristics — a trained detector is still better
 * when one is available.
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
  /** Bounding box of the detected leaf, in preview pixels. */
  leafBox: Spot | null;
};

const ANALYSIS_EDGE = 420;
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

/** Read the picture border and return a mask of the plain background. */
function backgroundMask(
  r: Uint8Array,
  g: Uint8Array,
  b: Uint8Array,
  width: number,
  height: number,
): Uint8Array | null {
  const total = width * height;
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const depth = Math.max(1, Math.round(Math.min(width, height) * 0.02));
  for (let x = 0; x < width; x += 1) {
    for (let d = 0; d < depth; d += 1) {
      for (const y of [d, height - 1 - d]) {
        const i = y * width + x;
        const j = d * width + x;
        rs.push(r[i], r[j]);
        gs.push(g[i], g[j]);
        bs.push(b[i], b[j]);
      }
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let d = 0; d < depth; d += 1) {
      for (const x of [d, width - 1 - d]) {
        const i = y * width + x;
        rs.push(r[i]);
        gs.push(g[i]);
        bs.push(b[i]);
      }
    }
  }
  if (!rs.length) return null;

  const br = median(rs);
  const bg = median(gs);
  const bb = median(bs);
  const border = toHsv(br, bg, bb);
  // The leaf itself reaches the border: there is no background to remove.
  if (border.hue >= 55 && border.hue <= 180 && border.sat >= 0.2 && border.val >= 0.12) {
    return null;
  }

  const mask = new Uint8Array(total);
  let background = 0;
  for (let i = 0; i < total; i += 1) {
    const distance = Math.abs(r[i] - br) + Math.abs(g[i] - bg) + Math.abs(b[i] - bb);
    if (distance < 55) {
      mask[i] = 1;
      background += 1;
    }
  }
  // Reject if almost everything was called background.
  if (background > total * 0.95) return null;
  return mask;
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
    const distance = Math.abs(r[i] - br) + Math.abs(g[i] - bg) + Math.abs(b[i] - bb);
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
        // Two boxes that only touch at a corner would produce one huge box
        // covering healthy tissue in between. Join them only when they really
        // overlap, i.e. the same lesion.
        const smaller = Math.min(a.width * a.height, c.width * c.height);
        if (overlapX * overlapY < smaller * 0.35) continue;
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
  const empty: SpotResult = { spots: [], areaPercent: 0, leafPercent: 0, leafBox: null };
  if (!sourceWidth || !sourceHeight) return empty;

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

  // Green pixels give a strong healthy-tissue seed.
  const green = new Uint8Array(total);
  let greenTotal = 0;
  for (let i = 0; i < total; i += 1) {
    if (hue[i] >= 52 && hue[i] <= 190 && sat[i] >= 0.16 && val[i] >= 0.1) {
      green[i] = 1;
      greenTotal += 1;
    }
  }

  let greenSeed: Uint8Array | null = null;
  if (greenTotal >= total * 0.02) {
    const comps = labelComponents(green, width, height).sort((a, b) => b.size - a.size);
    if (comps.length && comps[0].size >= total * 0.03) {
      greenSeed = new Uint8Array(total);
      const largest = comps[0].size;
      for (const comp of comps) {
        if (comp.size < largest * 0.08) break;
        for (const p of comp.pixels) greenSeed[p] = 1;
      }
    }
  }

  // Use the picture border to find the leaf including yellow / brown spots.
  const bg = backgroundMask(r, g, b, width, height);
  let leafSeed: Uint8Array;
  if (bg) {
    const nonBg = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) nonBg[i] = bg[i] ? 0 : 1;
    const comps = labelComponents(nonBg, width, height).sort((a, b) => b.size - a.size);
    const keep = new Uint8Array(total);
    if (comps.length) {
      const largest = comps[0].size;
      for (const comp of comps) {
        if (comp.size < largest * 0.12) break;
        for (const p of comp.pixels) keep[p] = 1;
      }
    }
    if (countMask(keep) >= total * 0.02) {
      leafSeed = keep;
    } else {
      leafSeed = greenSeed ?? leafFromBackground(r, g, b, width, height);
    }
  } else {
    leafSeed = greenSeed ?? leafFromBackground(r, g, b, width, height);
  }

  let leaf: Uint8Array = fillHoles(leafSeed, width, height);
  leaf = dilateMask(leaf, width, height, bg ? 1 : 2);
  // Ignore the leaf edge (shadows and background blend there) and stay
  // strictly inside the blade, so boxes can only land on real leaf tissue.
  let leafCore = erodeMask(leaf, width, height, 2);
  // Very small leaves can vanish after erosion — keep the plain mask then.
  if (!countMask(leafCore)) leafCore = leaf;
  const leafArea = countMask(leafCore);
  if (!leafArea) return empty;

  // Healthy reference: average the greenest pixels, never the yellow ones.
  let rr = 0;
  let rg = 0;
  let rb = 0;
  const greenPixels: Array<{ i: number; score: number }> = [];
  for (let i = 0; i < total; i += 1) {
    if (!leafCore[i] || !green[i]) continue;
    greenPixels.push({ i, score: g[i] - (r[i] + b[i]) / 2 });
  }
  if (greenPixels.length >= 20) {
    greenPixels.sort((a, b) => b.score - a.score);
    const take = Math.max(10, Math.floor(greenPixels.length * 0.4));
    for (let k = 0; k < take; k += 1) {
      const i = greenPixels[k].i;
      rr += r[i];
      rg += g[i];
      rb += b[i];
    }
    rr /= take;
    rg /= take;
    rb /= take;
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
  const referenceValue = Math.max(30, toHsv(rr, rg, rb).val * 255);

  // Compare every leaf pixel with the leaf immediately around it. A lesion is
  // locally darker, locally more saturated (brown / orange) or a powdery
  // white patch — not simply "different from one global colour", which used to
  // put boxes on pale leaf areas and edges.
  const stride = width + 1;
  const integralV = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowV = 0;
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      rowV += val[p] * 255;
      integralV[(y + 1) * stride + (x + 1)] = integralV[y * stride + (x + 1)] + rowV;
    }
  }
  const radius = Math.max(3, Math.round(Math.min(width, height) * 0.03));
  const localMean = (integral: Float64Array, x: number, y: number) => {
    const x0 = Math.max(0, x - radius);
    const y0 = Math.max(0, y - radius);
    const x1 = Math.min(width - 1, x + radius);
    const y1 = Math.min(height - 1, y + radius);
    const sum =
      integral[(y1 + 1) * stride + (x1 + 1)] -
      integral[y0 * stride + (x1 + 1)] -
      integral[(y1 + 1) * stride + x0] +
      integral[y0 * stride + x0];
    return sum / ((x1 - x0 + 1) * (y1 - y0 + 1));
  };

  const spot = new Uint8Array(total);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      if (!leafCore[i]) continue;
      // Healthy green blade is evidence of "not a lesion".
      const healthy = hue[i] >= 70 && hue[i] <= 190 && sat[i] >= 0.22 && val[i] >= 0.12;
      if (healthy) continue;

      const localV = localMean(integralV, x, y);
      const v = val[i] * 255;
      const ratio = v / Math.max(1, localV);
      const distance = (Math.abs(r[i] - rr) + Math.abs(g[i] - rg) + Math.abs(b[i] - rb)) / 765;

      // Global discolouration (brown / yellow / rust) of a green leaf.
      const warmGlobal = (hue[i] <= 62 || hue[i] >= 330) && sat[i] >= 0.24 && distance >= 0.1;
      // Necrotic tissue darker than the healthy reference.
      const darkGlobal = v <= referenceValue * 0.68 && sat[i] >= 0.1 && v >= 8;
      // A patch that is darker than the leaf right around it (also works on
      // leaves that are yellow everywhere and have no green reference).
      const darkLocal = ratio <= 0.8 && sat[i] >= 0.12 && v >= 8;
      const powdery = sat[i] <= 0.1 && v >= 225 && ratio >= 1.05;
      if (warmGlobal || darkGlobal || darkLocal || powdery) spot[i] = 1;
    }
  }

  // Remove thin veins / noise, then close tiny gaps inside one lesion.
  let spotMask = erodeMask(spot, width, height, 1);
  spotMask = dilateMask(spotMask, width, height, 1);

  const minArea = Math.max(8, (leafArea * clamp(minAreaPercent, 0.05, 10)) / 100);
  const accepted: Spot[] = [];
  let spotPixels = 0;
  for (const comp of labelComponents(spotMask, width, height)) {
    if (comp.size < minArea) continue;
    const boxWidth = comp.maxX - comp.minX + 1;
    const boxHeight = comp.maxY - comp.minY + 1;
    if (boxWidth < 3 || boxHeight < 3) continue;
    const fill = comp.size / (boxWidth * boxHeight);
    if (fill < 0.2) continue;
    if (Math.max(boxWidth, boxHeight) / Math.min(boxWidth, boxHeight) > 8) continue;
    const touchesBorder =
      comp.minX <= 1 || comp.minY <= 1 || comp.maxX >= width - 2 || comp.maxY >= height - 2;
    if (touchesBorder) continue;
    const pad = 1;
    const left = Math.max(0, comp.minX - pad);
    const top = Math.max(0, comp.minY - pad);
    const right = Math.min(width, comp.maxX + 1 + pad);
    const bottom = Math.min(height, comp.maxY + 1 + pad);
    accepted.push({
      x: left / scale,
      y: top / scale,
      width: (right - left) / scale,
      height: (bottom - top) / scale,
      pixels: comp.size,
      fill,
    });
    spotPixels += comp.size;
  }

  let leafBox: Spot | null = null;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let i = 0; i < total; i += 1) {
    if (!leafCore[i]) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (maxX > minX && maxY > minY) {
    leafBox = {
      x: minX / scale,
      y: minY / scale,
      width: (maxX - minX + 1) / scale,
      height: (maxY - minY + 1) / scale,
      pixels: leafArea,
      fill: leafArea / ((maxX - minX + 1) * (maxY - minY + 1)),
    };
  }

  const spots = mergeSpots(accepted);
  const areaPercent = clamp((spotPixels / leafArea) * 100, 0, 100);
  return {
    spots,
    areaPercent: Math.round(areaPercent * 10) / 10,
    leafPercent: Math.round((leafArea / total) * 1000) / 10,
    leafBox,
  };
}

/** What kind of region a `find regions` block should look for. */
export type RegionMode = 'spots' | 'dark' | 'bright' | 'blobs';

/**
 * Generic tonal region finder for any picture — X-ray, MRI, microscopy, a
 * photo, a road sign, anything. Every pixel is compared with the average
 * brightness immediately around it, so clearly darker or brighter areas are
 * boxed without assuming a leaf, a disease or a particular colour.
 */
function findTonalRegions(
  source: ImageData,
  mode: 'dark' | 'bright',
  minAreaPercent: number,
): SpotResult {
  const { width: sourceWidth, height: sourceHeight } = source;
  const empty: SpotResult = { spots: [], areaPercent: 0, leafPercent: 0, leafBox: null };
  if (!sourceWidth || !sourceHeight) return empty;

  const scale = Math.min(1, ANALYSIS_EDGE / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const total = width * height;
  const data = source.data;

  const gray = new Float32Array(total);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(sourceHeight - 1, Math.floor((y + 0.5) / scale));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(sourceWidth - 1, Math.floor((x + 0.5) / scale));
      const i = (sy * sourceWidth + sx) * 4;
      gray[y * width + x] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    }
  }

  // Integral image of brightness, used to compare a pixel with its neighbours.
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += gray[y * width + x];
      integral[(y + 1) * stride + (x + 1)] = integral[y * stride + (x + 1)] + row;
    }
  }
  const radius = Math.max(3, Math.round(Math.min(width, height) * 0.025));
  const localMean = (x: number, y: number) => {
    const x0 = Math.max(0, x - radius);
    const y0 = Math.max(0, y - radius);
    const x1 = Math.min(width - 1, x + radius);
    const y1 = Math.min(height - 1, y + radius);
    const sum =
      integral[(y1 + 1) * stride + (x1 + 1)] -
      integral[y0 * stride + (x1 + 1)] -
      integral[(y1 + 1) * stride + x0] +
      integral[y0 * stride + x0];
    return sum / ((x1 - x0 + 1) * (y1 - y0 + 1));
  };

  const mask = new Uint8Array(total);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      const local = localMean(x, y);
      const value = gray[p];
      if (mode === 'dark') {
        if (value <= local * 0.8 && local - value >= 12) mask[p] = 1;
      } else if (value >= local * 1.22 && value - local >= 12) {
        mask[p] = 1;
      }
    }
  }

  let regionMask = erodeMask(mask, width, height, 1);
  regionMask = dilateMask(regionMask, width, height, 1);

  const minArea = Math.max(12, (total * clamp(minAreaPercent, 0.05, 10)) / 100);
  const accepted: Spot[] = [];
  let regionPixels = 0;
  for (const comp of labelComponents(regionMask, width, height)) {
    if (comp.size < minArea) continue;
    const boxWidth = comp.maxX - comp.minX + 1;
    const boxHeight = comp.maxY - comp.minY + 1;
    if (boxWidth < 3 || boxHeight < 3) continue;
    if (comp.size / (boxWidth * boxHeight) < 0.22) continue;
    if (Math.max(boxWidth, boxHeight) / Math.min(boxWidth, boxHeight) > 12) continue;
    // A region covering almost the whole picture is background, not a finding.
    if (comp.size > total * 0.8) continue;
    const pad = 1;
    const left = Math.max(0, comp.minX - pad);
    const top = Math.max(0, comp.minY - pad);
    const right = Math.min(width, comp.maxX + 1 + pad);
    const bottom = Math.min(height, comp.maxY + 1 + pad);
    accepted.push({
      x: left / scale,
      y: top / scale,
      width: (right - left) / scale,
      height: (bottom - top) / scale,
      pixels: comp.size,
      fill: comp.size / (boxWidth * boxHeight),
    });
    regionPixels += comp.size;
  }

  const regions = mergeSpots(accepted);
  const areaPercent = clamp((regionPixels / total) * 100, 0, 100);
  return {
    spots: regions,
    areaPercent: Math.round(areaPercent * 10) / 10,
    leafPercent: 0,
    leafBox: null,
  };
}

/**
 * One entry point for the `find regions` block: coloured spots keep the leaf
 * pipeline, while dark / bright regions work on any picture.
 */

/**
 * Connected-component blobs for masked/thresholded images.
 * Foreground is detected by alpha (if transparency exists) or by non-black pixels.
 * This is generic: works for color masks, thresholded images, and other solid regions.
 */
function findBlobRegions(source: ImageData, minAreaPercent: number): SpotResult {
  const { width: sourceWidth, height: sourceHeight } = source;
  const empty: SpotResult = { spots: [], areaPercent: 0, leafPercent: 0, leafBox: null };
  if (!sourceWidth || !sourceHeight) return empty;

  const scale = Math.min(1, ANALYSIS_EDGE / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const total = width * height;
  const data = source.data;
  const minPercent = Math.min(5, Math.max(0.05, minAreaPercent));

  let transparentCount = 0;
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(sourceHeight - 1, Math.floor((y + 0.5) / scale));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(sourceWidth - 1, Math.floor((x + 0.5) / scale));
      const i = (sy * sourceWidth + sx) * 4;
      if (data[i + 3] < 200) transparentCount += 1;
    }
  }
  const useAlpha = transparentCount > total * 0.01;

  const mask = new Uint8Array(total);
  let fgCount = 0;
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(sourceHeight - 1, Math.floor((y + 0.5) / scale));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(sourceWidth - 1, Math.floor((x + 0.5) / scale));
      const i = (sy * sourceWidth + sx) * 4;
      const a = data[i + 3];
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      const isFg = useAlpha ? a > 10 : (a > 10 && lum > 15);
      if (isFg) {
        mask[y * width + x] = 1;
        fgCount += 1;
      }
    }
  }

  const minPixels = Math.max(6, Math.round((total * minPercent) / 100));
  const labels = new Int32Array(total).fill(-1);
  const raw: Array<{ minX: number; minY: number; maxX: number; maxY: number; area: number }> = [];
  const stack: number[] = [];

  for (let p = 0; p < total; p += 1) {
    if (mask[p] === 0 || labels[p] !== -1) continue;
    let minX = width, minY = height, maxX = 0, maxY = 0, area = 0;
    const id = raw.length;
    labels[p] = id;
    stack.length = 0;
    stack.push(p);
    while (stack.length) {
      const cur = stack.pop() as number;
      const x = cur % width;
      const y = (cur / width) | 0;
      area += 1;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (x > 0) {
        const nb = cur - 1;
        if (mask[nb] && labels[nb] === -1) { labels[nb] = id; stack.push(nb); }
      }
      if (x + 1 < width) {
        const nb = cur + 1;
        if (mask[nb] && labels[nb] === -1) { labels[nb] = id; stack.push(nb); }
      }
      if (y > 0) {
        const nb = cur - width;
        if (mask[nb] && labels[nb] === -1) { labels[nb] = id; stack.push(nb); }
      }
      if (y + 1 < height) {
        const nb = cur + width;
        if (mask[nb] && labels[nb] === -1) { labels[nb] = id; stack.push(nb); }
      }
    }
    if (area < minPixels) continue;
    raw.push({ minX, minY, maxX, maxY, area });
  }

  raw.sort((a, b) => b.area - a.area);
  const capped = raw.slice(0, MAX_SPOTS);
  const invScale = 1 / scale;
  const spots: Spot[] = capped.map((b) => {
    const x = Math.max(0, Math.floor(b.minX * invScale));
    const y = Math.max(0, Math.floor(b.minY * invScale));
    const widthPx = Math.min(sourceWidth - x, Math.ceil((b.maxX - b.minX + 1) * invScale));
    const heightPx = Math.min(sourceHeight - y, Math.ceil((b.maxY - b.minY + 1) * invScale));
    const pixels = Math.round(b.area * invScale * invScale);
    return {
      x,
      y,
      width: Math.max(1, widthPx),
      height: Math.max(1, heightPx),
      pixels,
      fill: Math.min(1, pixels / Math.max(1, widthPx * heightPx)),
    };
  });

  const areaPercent = (fgCount / Math.max(1, total)) * 100;
  let leafBox: Spot | null = null;
  if (spots.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const b of spots) {
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.width > maxX) maxX = b.x + b.width;
      if (b.y + b.height > maxY) maxY = b.y + b.height;
    }
    const bw = Math.max(1, maxX - minX);
    const bh = Math.max(1, maxY - minY);
    leafBox = { x: minX, y: minY, width: bw, height: bh, pixels: fgCount, fill: Math.min(1, fgCount / Math.max(1, bw * bh)) };
  }

  return { spots, areaPercent, leafPercent: areaPercent, leafBox };
}

export function findRegions(source: ImageData, mode: RegionMode, minAreaPercent = 0.3): SpotResult {
  if (mode === 'dark' || mode === 'bright') {
    return findTonalRegions(source, mode, minAreaPercent);
  }
  if (mode === 'blobs') {
    return findBlobRegions(source, minAreaPercent);
  }
  return findSpots(source, minAreaPercent);
}

/** Draw the found regions on the preview overlay. */
export function drawSpots(canvas: HTMLCanvasElement, spots: Spot[], caption = 'region') {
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

    const label = spots.length > 1 ? `${caption} ${index + 1}` : caption;
    const textWidth = context.measureText(label).width;
    const boxHeight = fontSize + Math.round(6 * scale);
    const top = Math.max(0, spot.y - boxHeight);
    context.fillStyle = 'rgba(15, 23, 42, 0.78)';
    context.fillRect(spot.x, top, textWidth + Math.round(10 * scale), boxHeight);
    context.fillStyle = '#FDBA74';
    context.fillText(
      label,
      spot.x + Math.round(5 * scale),
      top + boxHeight - Math.round(3 * scale),
    );
  });

  context.restore();
}

class SpotState {
  private spots: Spot[] = [];
  private areaPercent = 0;
  private leafPercent = 0;
  private leafBox: Spot | null = null;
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
    this.leafBox = null;
  }

  find(source: ImageData, minAreaPercent = 0.3, mode: RegionMode = 'spots') {
    const result = findRegions(source, mode, minAreaPercent);
    this.spots = result.spots;
    this.areaPercent = result.areaPercent;
    this.leafPercent = result.leafPercent;
    this.leafBox = result.leafBox;
    return result;
  }

  /** Box the whole leaf when a classifier says it is diseased but no patch was isolated. */
  setFallback(box: Spot) {
    this.spots = [{ ...box }];
    this.areaPercent = 100;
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

  getLeafBox() {
    return this.leafBox ? { ...this.leafBox } : null;
  }

  getSpots() {
    return [...this.spots];
  }
}

export const spotState = new SpotState();
