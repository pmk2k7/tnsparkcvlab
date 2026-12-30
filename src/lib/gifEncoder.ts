/**
 * Dependency-free GIF89a animated encoder (Median-Cut 256-colour palette + LZW).
 * Produces universally shareable looping `.gif` animations directly in the browser.
 */

type RGB = [number, number, number];

class ByteBuffer {
  private chunks: number[] = [];

  writeByte(b: number) {
    this.chunks.push(b & 0xff);
  }

  writeShort(v: number) {
    this.chunks.push(v & 0xff, (v >> 8) & 0xff);
  }

  writeBytes(bytes: number[] | Uint8Array) {
    for (let i = 0; i < bytes.length; i += 1) {
      this.chunks.push(bytes[i] & 0xff);
    }
  }

  writeString(str: string) {
    for (let i = 0; i < str.length; i += 1) {
      this.chunks.push(str.charCodeAt(i) & 0xff);
    }
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.chunks);
  }
}

/** Build a compact 256-colour palette via Median-Cut on sampled RGBA pixels. */
function buildPalette(frames: Uint8ClampedArray[], maxColors = 256): RGB[] {
  const samples: RGB[] = [];
  const totalPixels = frames.reduce((acc, f) => acc + f.length / 4, 0);
  const targetSamples = 20000;
  const stride = Math.max(1, Math.floor(totalPixels / targetSamples));

  for (const data of frames) {
    const pxCount = data.length / 4;
    for (let i = 0; i < pxCount; i += stride) {
      const o = i * 4;
      samples.push([data[o], data[o + 1], data[o + 2]]);
    }
  }

  if (!samples.length) return [[0, 0, 0]];

  const boxes: RGB[][] = [samples];

  while (boxes.length < maxColors) {
    let bestIdx = -1;
    let bestRange = -1;
    let bestChannel = 0;

    for (let i = 0; i < boxes.length; i += 1) {
      const box = boxes[i];
      if (box.length < 2) continue;
      let rMin = 255;
      let rMax = 0;
      let gMin = 255;
      let gMax = 0;
      let bMin = 255;
      let bMax = 0;
      for (const [r, g, b] of box) {
        if (r < rMin) rMin = r;
        if (r > rMax) rMax = r;
        if (g < gMin) gMin = g;
        if (g > gMax) gMax = g;
        if (b < bMin) bMin = b;
        if (b > bMax) bMax = b;
      }
      const rRange = rMax - rMin;
      const gRange = gMax - gMin;
      const bRange = bMax - bMin;
      const range = Math.max(rRange, gRange, bRange);
      if (range > bestRange) {
        bestRange = range;
        bestIdx = i;
        bestChannel = range === rRange ? 0 : range === gRange ? 1 : 2;
      }
    }

    if (bestIdx === -1 || bestRange === 0) break;

    const target = boxes.splice(bestIdx, 1)[0];
    target.sort((a, b) => a[bestChannel] - b[bestChannel]);
    const mid = Math.max(1, target.length >> 1);
    boxes.push(target.slice(0, mid), target.slice(mid));
  }

  const palette: RGB[] = boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const px of box) {
      r += px[0];
      g += px[1];
      b += px[2];
    }
    const len = box.length || 1;
    return [Math.round(r / len), Math.round(g / len), Math.round(b / len)];
  });

  // Pad to 256 entries so colour table size is always a valid power of two.
  while (palette.length < maxColors) palette.push([0, 0, 0]);
  return palette;
}

/** Map RGBA pixels to palette indices with a fast 15-bit RGB lookup cache. */
function mapPixelsToPalette(rgba: Uint8ClampedArray, palette: RGB[]): Uint8Array {
  const pxCount = rgba.length / 4;
  const indices = new Uint8Array(pxCount);
  const cache = new Int16Array(32768);
  cache.fill(-1);

  for (let i = 0; i < pxCount; i += 1) {
    const o = i * 4;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let idx = cache[key];
    if (idx === -1) {
      let bestDist = Infinity;
      let bestIdx = 0;
      for (let p = 0; p < palette.length; p += 1) {
        const dr = r - palette[p][0];
        const dg = g - palette[p][1];
        const db = b - palette[p][2];
        const dist = dr * dr + dg * dg + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = p;
          if (dist === 0) break;
        }
      }
      idx = bestIdx;
      cache[key] = idx;
    }
    indices[i] = idx;
  }

  return indices;
}

/** Standard GIF LZW compressor (min code size = 8 bits for 256 colours). */
function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;

  const out = new ByteBuffer();
  const block: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const flushBlock = () => {
    if (block.length > 0) {
      out.writeByte(block.length);
      out.writeBytes(block);
      block.length = 0;
    }
  };

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      block.push(bitBuf & 0xff);
      if (block.length >= 255) flushBlock();
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  // Flat hash table: 4096 entries max, using open-addressed Map-free arrays for speed.
  const dict = new Map<number, number>();
  const resetDict = () => {
    dict.clear();
    codeSize = minCodeSize + 1;
    nextCode = endCode + 1;
  };

  emitCode(clearCode);
  let prefix = indices[0] ?? 0;

  for (let i = 1; i < indices.length; i += 1) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
    } else {
      emitCode(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        nextCode += 1;
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize += 1;
        }
      } else {
        emitCode(clearCode);
        resetDict();
      }
      prefix = k;
    }
  }

  emitCode(prefix);
  emitCode(endCode);
  if (bitCount > 0) {
    block.push(bitBuf & 0xff);
  }
  flushBlock();
  out.writeByte(0); // Block terminator
  return out.toUint8Array();
}

export type GifFrameInput = {
  rgba: Uint8ClampedArray;
  /** Delay in milliseconds for this frame. */
  delayMs: number;
};

/**
 * Encode an array of same-sized RGBA frames into a looping animated GIF89a Blob.
 */
export function encodeAnimatedGifBytes(
  width: number,
  height: number,
  frames: GifFrameInput[],
): Uint8Array {
  if (!frames.length) throw new Error('No frames provided for GIF encoding.');
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));

  const palette = buildPalette(
    frames.map((f) => f.rgba),
    256,
  );

  const out = new ByteBuffer();

  // Header
  out.writeString('GIF89a');

  // Logical Screen Descriptor (Global Colour Table flag = 1, 256 colours -> 7)
  out.writeShort(w);
  out.writeShort(h);
  out.writeByte(0xf7); // GCT flag(1) | color res(111) | sort(0) | size(111)
  out.writeByte(0); // Background color index
  out.writeByte(0); // Pixel aspect ratio

  // Global Colour Table (256 * 3 bytes)
  for (const [r, g, b] of palette) {
    out.writeByte(r);
    out.writeByte(g);
    out.writeByte(b);
  }

  // NETSCAPE 2.0 Application Extension for infinite looping
  out.writeByte(0x21); // Extension introducer
  out.writeByte(0xff); // Application extension label
  out.writeByte(11); // Block size
  out.writeString('NETSCAPE2.0');
  out.writeByte(3); // Sub-block size
  out.writeByte(1); // Loop sub-block ID
  out.writeShort(0); // 0 = infinite loop
  out.writeByte(0); // Terminator

  // Frames
  for (const frame of frames) {
    const delayCs = Math.max(10, Math.round(frame.delayMs / 10)); // centiseconds
    // Graphic Control Extension
    out.writeByte(0x21);
    out.writeByte(0xf9);
    out.writeByte(4); // Block size
    out.writeByte(0x04); // Disposal method: do not dispose
    out.writeShort(delayCs);
    out.writeByte(0); // Transparent color index (unused)
    out.writeByte(0); // Terminator

    // Image Descriptor
    out.writeByte(0x2c);
    out.writeShort(0); // Left
    out.writeShort(0); // Top
    out.writeShort(w);
    out.writeShort(h);
    out.writeByte(0); // No local color table

    // LZW Image Data
    const indexed = mapPixelsToPalette(frame.rgba, palette);
    out.writeByte(8); // LZW minimum code size
    out.writeBytes(lzwEncode(indexed, 8));
  }

  // GIF Trailer
  out.writeByte(0x3b);
  return out.toUint8Array();
}
