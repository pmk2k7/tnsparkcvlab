/**
 * Node has no canvas/DOM, but the image pipeline only needs the ImageData
 * container (width/height/data). Provide a minimal stand-in so unit tests can
 * exercise the real pixel code without a browser.
 */
class TestImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(dataOrWidth: Uint8ClampedArray | number, widthOrHeight?: number, height?: number) {
    if (typeof dataOrWidth === 'number') {
      this.width = dataOrWidth;
      this.height = widthOrHeight ?? 0;
      this.data = new Uint8ClampedArray(this.width * this.height * 4);
    } else {
      this.data = dataOrWidth;
      this.width = widthOrHeight ?? 0;
      this.height = height ?? 0;
    }
  }
}

Object.defineProperty(globalThis, 'ImageData', {
  value: TestImageData,
  writable: true,
  configurable: true,
});

// A tiny `window` stand-in: the store's toast timer uses window.setTimeout.
const scope = globalThis as typeof globalThis & { window?: unknown };
if (!scope.window) {
  scope.window = {
    setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  };
}
