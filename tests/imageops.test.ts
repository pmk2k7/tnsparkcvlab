import { describe, expect, it } from 'vitest';
import {
  adjustBrightnessContrast,
  adjustHsv,
  adjustLab,
  applyChannelGain,
  blurImage,
  cannyEdge,
  chromaKey,
  cloneImageData,
  drawHistogram,
  edgeDetect,
  erode,
  dilate,
  falseColor,
  histogramEqualize,
  invertImage,
  makeTransparent,
  removeSmallRegions,
  setAlpha,
  thresholdImage,
  toGrayscale,
} from '../src/lib/imageops';

/** Build a solid-colour image; every pixel starts identical. */
function solid(width: number, height: number, rgba: [number, number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = rgba[0];
    data[i + 1] = rgba[1];
    data[i + 2] = rgba[2];
    data[i + 3] = rgba[3];
  }
  return new ImageData(data, width, height);
}

function pixel(img: ImageData, x: number, y: number): [number, number, number, number] {
  const i = (y * img.width + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]];
}

function luminances(img: ImageData): number[] {
  const out: number[] = [];
  for (let i = 0; i < img.data.length; i += 4) {
    out.push(
      Math.round(0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2]),
    );
  }
  return out;
}

describe('cloneImageData', () => {
  it('copies pixels and keeps dimensions', () => {
    const src = solid(4, 3, [10, 20, 30, 255]);
    const copy = cloneImageData(src);
    expect(copy.width).toBe(4);
    expect(copy.height).toBe(3);
    expect(Array.from(copy.data)).toEqual(Array.from(src.data));
    copy.data[0] = 99;
    expect(src.data[0]).toBe(10); // source untouched
  });
});

describe('toGrayscale', () => {
  it('uses luminosity weights for red', () => {
    const out = toGrayscale(solid(2, 2, [255, 0, 0, 255]), 'luminosity');
    const [r, g, b] = pixel(out, 0, 0);
    expect(r).toBe(Math.round(0.2126 * 255)); // ≈54
    expect(g).toBe(r);
    expect(b).toBe(r);
  });

  it('average and lightness give the textbook results', () => {
    const src = solid(1, 1, [255, 0, 0, 255]);
    expect(pixel(toGrayscale(src, 'average'), 0, 0)[0]).toBe(85);
    expect(pixel(toGrayscale(src, 'lightness'), 0, 0)[0]).toBe(128);
  });

  it('leaves neutral gray untouched', () => {
    const out = toGrayscale(solid(2, 2, [120, 120, 120, 255]), 'luminosity');
    expect(pixel(out, 1, 1)).toEqual([120, 120, 120, 255]);
  });
});

describe('applyChannelGain', () => {
  it('scales the red channel by gain/100', () => {
    const out = applyChannelGain(solid(2, 2, [100, 100, 100, 255]), 200, 100, 50);
    expect(pixel(out, 0, 0)).toEqual([200, 100, 50, 255]);
  });
});

describe('adjustBrightnessContrast', () => {
  it('is an identity at zero brightness and contrast', () => {
    const src = solid(4, 4, [30, 120, 210, 255]);
    const out = adjustBrightnessContrast(src, 0, 0);
    expect(Array.from(out.data)).toEqual(Array.from(src.data));
  });

  it('raises pixel values when brightness increases', () => {
    const out = adjustBrightnessContrast(solid(2, 2, [100, 100, 100, 255]), 40, 0);
    expect(pixel(out, 0, 0)[0]).toBeGreaterThan(100);
  });

  it('clamps instead of wrapping at the extremes', () => {
    const bright = adjustBrightnessContrast(solid(2, 2, [250, 250, 250, 255]), 100, 0);
    const dark = adjustBrightnessContrast(solid(2, 2, [5, 5, 5, 255]), -100, 0);
    expect(pixel(bright, 0, 0)[0]).toBe(255);
    expect(pixel(dark, 0, 0)[0]).toBe(0);
  });
});

describe('adjustHsv', () => {
  it('is (almost) an identity at neutral settings', () => {
    const out = adjustHsv(solid(2, 2, [255, 0, 0, 255]), 0, 100, 100);
    expect(pixel(out, 0, 0)).toEqual([255, 0, 0, 255]);
  });

  it('rotates red to green with a 120° hue shift', () => {
    const out = adjustHsv(solid(2, 2, [255, 0, 0, 255]), 120, 100, 100);
    const [r, g, b] = pixel(out, 0, 0);
    expect(g).toBeGreaterThan(250);
    expect(r).toBeLessThan(5);
    expect(b).toBeLessThan(5);
  });

  it('desaturates to gray at 0% saturation', () => {
    const out = adjustHsv(solid(2, 2, [255, 40, 40, 255]), 0, 0, 100);
    const [r, g, b] = pixel(out, 0, 0);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });
});

describe('adjustLab', () => {
  it('round-trips within a small error when no shift is applied', () => {
    const src = solid(2, 2, [80, 140, 200, 255]);
    const [r, g, b] = pixel(adjustLab(src, 0, 0, 0), 0, 0);
    expect(Math.abs(r - 80)).toBeLessThanOrEqual(3);
    expect(Math.abs(g - 140)).toBeLessThanOrEqual(3);
    expect(Math.abs(b - 200)).toBeLessThanOrEqual(3);
  });

  it('brightens when L is raised', () => {
    const before = pixel(solid(2, 2, [90, 90, 90, 255]), 0, 0)[0];
    const after = pixel(adjustLab(solid(2, 2, [90, 90, 90, 255]), 20, 0, 0), 0, 0)[0];
    expect(after).toBeGreaterThan(before);
  });
});

describe('thresholdImage', () => {
  it('binary threshold splits at the given level', () => {
    const src = solid(4, 4, [100, 100, 100, 255]);
    src.data[0] = src.data[1] = src.data[2] = 200;
    const out = thresholdImage(src, 128, 'binary');
    expect(pixel(out, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(out, 1, 0)).toEqual([0, 0, 0, 255]);
  });

  it('otsu finds a sensible cut for a bimodal image', () => {
    const data = new Uint8ClampedArray(16 * 16 * 4);
    for (let p = 0; p < 16 * 16; p++) {
      const v = p % 2 === 0 ? 30 : 220;
      data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = v;
      data[p * 4 + 3] = 255;
    }
    const out = thresholdImage(new ImageData(data, 16, 16), 0, 'otsu');
    const lum = luminances(out);
    expect(Math.min(...lum)).toBe(0);
    expect(Math.max(...lum)).toBe(255);
    // every pixel must land cleanly on one side
    expect(new Set(lum).size).toBe(2);
  });
});

describe('histogramEqualize', () => {
  it('stretches a low-contrast image across the full range', () => {
    const data = new Uint8ClampedArray(8 * 8 * 4);
    for (let p = 0; p < 64; p++) {
      const v = p % 2 === 0 ? 100 : 150;
      data[p * 4] = data[p * 4 + 1] = data[p * 4 + 2] = v;
      data[p * 4 + 3] = 255;
    }
    const src = new ImageData(data, 8, 8);
    const lum = luminances(src);
    expect(Math.min(...lum)).toBe(100);
    expect(Math.max(...lum)).toBe(150);

    const out = histogramEqualize(src);
    const stretched = luminances(out);
    expect(Math.min(...stretched)).toBe(0);
    expect(Math.max(...stretched)).toBe(255);
  });
});

describe('drawHistogram', () => {
  it('keeps the image size and paints an overlay', () => {
    const src = solid(80, 60, [70, 70, 70, 255]);
    const out = drawHistogram(src);
    expect(out.width).toBe(80);
    expect(out.height).toBe(60);
    expect(Array.from(out.data)).not.toEqual(Array.from(src.data));
  });
});

describe('edgeDetect', () => {
  it('finds nothing in a flat image', () => {
    const out = edgeDetect(solid(8, 8, [128, 128, 128, 255]), 'sobel');
    expect(Math.max(...luminances(out))).toBe(0);
  });

  it('lights up the boundary of a step edge for every kernel', () => {
    const src = solid(16, 16, [0, 0, 0, 255]);
    for (let y = 0; y < 16; y++) {
      for (let x = 8; x < 16; x++) {
        const i = (y * 16 + x) * 4;
        src.data[i] = src.data[i + 1] = src.data[i + 2] = 255;
      }
    }
    for (const kernel of ['sobel', 'prewitt', 'laplacian'] as const) {
      const lum = luminances(edgeDetect(src, kernel));
      expect(Math.max(...lum)).toBeGreaterThan(200);
      // corners stay quiet: the far-left column has no edge
      expect(lum[0]).toBe(0);
    }
  });
});

describe('cannyEdge', () => {
  it('detects a step edge and stays quiet on flat input', () => {
    const flat = luminances(cannyEdge(solid(16, 16, [90, 90, 90, 255]), 50, 150));
    expect(Math.max(...flat)).toBe(0);

    const src = solid(32, 32, [0, 0, 0, 255]);
    for (let y = 0; y < 32; y++) {
      for (let x = 16; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        src.data[i] = src.data[i + 1] = src.data[i + 2] = 255;
      }
    }
    const lum = luminances(cannyEdge(src, 50, 150));
    expect(Math.max(...lum)).toBe(255);
  });
});

describe('blur / erode / dilate', () => {
  it('box blur leaves a flat image unchanged', () => {
    const src = solid(8, 8, [60, 120, 180, 255]);
    const out = blurImage(src, 3, 'box');
    expect(pixel(out, 4, 4)).toEqual([60, 120, 180, 255]);
  });

  it('erode shrinks a white blob, dilate grows it', () => {
    const src = solid(9, 9, [0, 0, 0, 255]);
    const i = (4 * 9 + 4) * 4;
    src.data[i] = src.data[i + 1] = src.data[i + 2] = 255;

    const gone = erode(src, 1, 3);
    expect(pixel(gone, 4, 4)[0]).toBe(0); // single pixel cannot survive 3×3 min

    const grown = dilate(src, 1, 3);
    expect(pixel(grown, 3, 3)[0]).toBe(255);
    expect(pixel(grown, 5, 5)[0]).toBe(255);
    expect(pixel(grown, 2, 2)[0]).toBe(0); // only a 3×3 neighbourhood grew
  });
});

describe('removeSmallRegions', () => {
  it('drops a tiny blob and keeps a large one', () => {
    const src = solid(32, 32, [0, 0, 0, 255]); // black = background (sum 0)
    const paint = (x0: number, y0: number, size: number) => {
      for (let y = y0; y < y0 + size; y++) {
        for (let x = x0; x < x0 + size; x++) {
          const i = (y * 32 + x) * 4;
          src.data[i] = src.data[i + 1] = src.data[i + 2] = 255;
        }
      }
    };
    paint(2, 2, 16); // 256 px — survives 5% threshold (51 px)
    paint(28, 28, 2); // 4 px — removed

    const out = removeSmallRegions(src, 5);
    expect(pixel(out, 4, 4)[3]).toBe(255); // big blob kept opaque
    expect(pixel(out, 28, 28)[3]).toBe(0); // small blob cleared
  });
});

describe('transparency helpers', () => {
  it('makeTransparent clears pixels below the level', () => {
    const src = solid(4, 4, [10, 10, 10, 255]);
    src.data[0] = src.data[1] = src.data[2] = 200;
    const out = makeTransparent(src, 128, 'below');
    expect(pixel(out, 0, 0)[3]).toBe(255); // bright stays
    expect(pixel(out, 1, 0)[3]).toBe(0); // dark goes transparent
  });

  it('setAlpha sets or restores opacity', () => {
    const src = solid(2, 2, [50, 50, 50, 0]);
    expect(pixel(setAlpha(src, 'set', 128), 0, 0)[3]).toBe(128);
    expect(pixel(setAlpha(src, 'clear', 0), 0, 0)[3]).toBe(255);
  });

  it('chromaKey makes matching colour transparent', () => {
    const src = solid(4, 4, [0, 255, 0, 255]); // pure green screen
    src.data[0] = src.data[1] = src.data[2] = 255; // one white pixel
    const out = chromaKey(src, 0, 255, 0, 20);
    expect(pixel(out, 1, 0)[3]).toBe(0); // green keyed out
    expect(pixel(out, 0, 0)[3]).toBe(255); // subject kept
  });
});

describe('invertImage / falseColor', () => {
  it('inverts every channel', () => {
    const out = invertImage(solid(2, 2, [10, 20, 30, 255]));
    expect(pixel(out, 0, 0)).toEqual([245, 235, 225, 255]);
  });

  it('falseColor remaps channels as requested', () => {
    const out = falseColor(solid(2, 2, [10, 20, 30, 255]), 'b', 'g', 'r');
    expect(pixel(out, 0, 0)).toEqual([30, 20, 10, 255]);
  });

  it('never modifies the source image', () => {
    const src = solid(2, 2, [10, 20, 30, 255]);
    invertImage(src);
    adjustBrightnessContrast(src, 50, 50);
    thresholdImage(src, 100, 'binary');
    expect(pixel(src, 0, 0)).toEqual([10, 20, 30, 255]);
  });
});
