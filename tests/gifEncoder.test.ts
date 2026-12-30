import { describe, expect, it } from 'vitest';
import { encodeAnimatedGifBytes } from '../src/lib/gifEncoder';

function solidFrame(width: number, height: number, r: number, g: number, b: number) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4;
    rgba[o] = r;
    rgba[o + 1] = g;
    rgba[o + 2] = b;
    rgba[o + 3] = 255;
  }
  return rgba;
}

describe('animated GIF89a encoder', () => {
  it('encodes 8 frames into a valid looping GIF89a binary', () => {
    const frames = Array.from({ length: 8 }, (_, idx) => ({
      rgba: solidFrame(8, 6, idx * 30, 120, 220 - idx * 20),
      delayMs: 500,
    }));

    const bytes = encodeAnimatedGifBytes(8, 6, frames);
    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe('GIF89a');

    // Logical screen descriptor dimensions (little endian)
    expect(bytes[6] | (bytes[7] << 8)).toBe(8);
    expect(bytes[8] | (bytes[9] << 8)).toBe(6);

    // Trailer byte must be 0x3B
    expect(bytes[bytes.length - 1]).toBe(0x3b);

    // Must contain NETSCAPE2.0 looping extension
    const asText = Array.from(bytes)
      .map((b) => String.fromCharCode(b))
      .join('');
    expect(asText).toContain('NETSCAPE2.0');
  });
});
