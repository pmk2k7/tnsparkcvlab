import { describe, expect, it, beforeEach, vi, afterEach } from 'vitest';
import {
  analyzeSpaceImage,
  buildDiscoveryJson,
  buildSpaceReportCsv,
  buildStarCatalogCsv,
  compareSpaceFrames,
  computeCraterDistribution,
  computeLineSlice,
  computeRadialProfile,
  enhanceSpaceImage,
  fetchSpaceImageCandidates,
  findSpaceFeatures,
  findSpaceTrails,
  measureAperturePhotometry,
  removeSkyGradient,
  spaceState,
  stackSpaceFrames,
} from '../src/lib/space';

function makeImageData(
  width: number,
  height: number,
  fill: (x: number, y: number) => [number, number, number, number],
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fill(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

describe('SPC space analysis helpers', () => {
  beforeEach(() => {
    spaceState.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects bright stars on a dark sky background', () => {
    const img = makeImageData(60, 60, (x, y) => {
      const star1 = (x - 15) ** 2 + (y - 15) ** 2 <= 2;
      const star2 = (x - 42) ** 2 + (y - 38) ** 2 <= 2;
      return star1 || star2 ? [255, 255, 255, 255] : [8, 10, 14, 255];
    });
    const stars = findSpaceFeatures(img, 'stars', 'medium');
    expect(stars.length).toBe(2);
    expect(stars[0].brightness).toBeGreaterThan(200);
  });

  it('detects dark craters on a bright lunar surface', () => {
    const img = makeImageData(60, 60, (x, y) => {
      const crater = (x - 30) ** 2 + (y - 30) ** 2 <= 16;
      return crater ? [20, 20, 20, 255] : [180, 180, 180, 255];
    });
    const craters = findSpaceFeatures(img, 'craters', 'medium');
    expect(craters.length).toBe(1);
    expect(craters[0].x).toBeCloseTo(30, 0);
    expect(craters[0].y).toBeCloseTo(30, 0);
  });

  it('computes brightness, noise, SNR, and star color class', () => {
    const img = makeImageData(40, 40, (x, y) => {
      const hotStar = (x - 20) ** 2 + (y - 20) ** 2 <= 9;
      return hotStar ? [140, 180, 255, 255] : [10, 10, 12, 255];
    });
    const stats = analyzeSpaceImage(img);
    expect(stats.maxBrightness).toBeGreaterThan(150);
    expect(stats.backgroundNoise).toBeLessThan(20);
    expect(stats.snr).toBeGreaterThan(1);
    expect(stats.bluePct).toBeGreaterThan(stats.redPct);
    expect(stats.starClass).toBe('Blue-hot (O/B)');
  });

  it('enhances space images across modes and preserves original on clear', () => {
    const img = makeImageData(16, 16, (x, y) => [x * 10, y * 10, 80, 255]);
    const cleared = enhanceSpaceImage(img, 'clear');
    expect(Array.from(cleared.data)).toEqual(Array.from(img.data));

    const stretched = enhanceSpaceImage(img, 'stretch');
    expect(stretched.data[4 * 20]).toBeGreaterThanOrEqual(img.data[4 * 20]);

    const solar = enhanceSpaceImage(img, 'solar');
    expect(solar.data.length).toBe(img.data.length);
  });

  it('returns stored spaceState metadata and live data values', () => {
    spaceState.setImageMeta({
      title: 'Chandrayaan-3 Vikram Lander',
      date: '2023-08-23',
      source: 'ISRO / NASA Archive',
      description: 'Landing site view',
      imageUrl: 'https://example.com/ch3.jpg',
      width: 800,
      height: 600,
    });
    expect(spaceState.getImageInfo('title')).toBe('Chandrayaan-3 Vikram Lander');
    expect(spaceState.getImageInfo('width')).toBe(800);

    spaceState.liveData.asteroidCount = 12;
    spaceState.liveData.isroSpacecraftCount = 15;
    expect(spaceState.getDataValue('asteroid_count')).toBe(12);
    expect(spaceState.getDataValue('isro_spacecraft_count')).toBe(15);
  });

  it('computes crater size distribution and area percent', () => {
    const dist = computeCraterDistribution(
      [
        { x: 10, y: 10, radius: 6, area: 113, brightness: 20 },
        { x: 30, y: 30, radius: 15, area: 706, brightness: 18 },
        { x: 70, y: 70, radius: 28, area: 2463, brightness: 15 },
      ],
      100,
      100,
    );
    expect(dist.small).toBe(1);
    expect(dist.medium).toBe(1);
    expect(dist.large).toBe(1);
    expect(dist.areaPct).toBeCloseTo(32.82, 1);
  });

  it('computes radial brightness profile decreasing from center to edge', () => {
    const img = makeImageData(40, 40, (x, y) => {
      const d = Math.hypot(x - 20, y - 20);
      const v = Math.max(0, Math.round(255 - d * 9));
      return [v, v, v, 255];
    });
    const profile = computeRadialProfile(img, 10);
    expect(profile.length).toBe(10);
    expect(profile[0]).toBeGreaterThan(profile[8]);
  });

  it('compares two space frames and reports changed pixels', () => {
    const frameA = makeImageData(20, 20, () => [10, 10, 10, 255]);
    const frameB = makeImageData(20, 20, (x, y) =>
      x >= 5 && x < 10 && y >= 5 && y < 10 ? [255, 255, 255, 255] : [10, 10, 10, 255],
    );
    const { changePct } = compareSpaceFrames(frameA, frameB);
    expect(changePct).toBeCloseTo(6.25, 1);
  });

  it('builds a valid CSV space report and persists API key', () => {
    spaceState.setApiKey('TEST_KEY_123');
    expect(spaceState.getApiKey()).toBe('TEST_KEY_123');
    spaceState.stats.starCount = 9;
    spaceState.stats.estTempK = 5800;
    const csv = buildSpaceReportCsv();
    expect(csv).toContain('Metric,Value');
    expect(csv).toContain('"Stars detected","9"');
    expect(csv).toContain('"Est. temp (K)","5800"');
  });

  it('fetches real NASA candidates for preset moon ignoring default query text and upgrades http to https', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('images-api.nasa.gov')) {
        expect(url).toContain('lunar');
        expect(url).not.toContain('Chandrayaan');
        return new Response(
          JSON.stringify({
            collection: {
              items: [
                {
                  data: [{ title: 'Tycho Crater', date_created: '2024-01-02T00:00:00Z', center: 'GSFC' }],
                  links: [{ render: 'image', href: 'http://images-assets.nasa.gov/image/tycho.jpg' }],
                },
              ],
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 });
    });

    const candidates = await fetchSpaceImageCandidates('moon', 'Chandrayaan-3');
    expect(fetchMock).toHaveBeenCalled();
    expect(candidates.length).toBeGreaterThanOrEqual(1);
    expect(candidates[0].title).toBe('Tycho Crater');
    expect(candidates[0].imageUrl).toBe('https://images-assets.nasa.gov/image/tycho.jpg');
  });

  it('fetches real ISRO candidates from Wikimedia Commons with origin=* CORS', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('commons.wikimedia.org')) {
        expect(url).toContain('origin=*');
        expect(url).toContain('Chandrayaan-3');
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  title: 'File:Chandrayaan-3 Vikram Lander.jpg',
                  imageinfo: [
                    {
                      mime: 'image/jpeg',
                      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/vikram.jpg',
                      extmetadata: {
                        ImageDescription: { value: '<p>ISRO Vikram lander</p>' },
                        DateTimeOriginal: { value: '2023-08-23' },
                      },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ collection: { items: [] } }), { status: 200 });
    });

    const candidates = await fetchSpaceImageCandidates('isro_mission', 'Chandrayaan-3');
    expect(fetchMock).toHaveBeenCalled();
    expect(candidates[0].title).toBe('Chandrayaan-3 Vikram Lander');
    expect(candidates[0].source).toContain('ISRO / Wikimedia Commons');
    expect(candidates[0].imageUrl).toContain('upload.wikimedia.org');
  });

  it('detects elongated moving trails (asteroids / satellites)', () => {
    const img = makeImageData(60, 60, (x, y) => {
      const trail = x >= 10 && x <= 46 && y >= 28 && y <= 30;
      return trail ? [255, 255, 255, 255] : [8, 8, 12, 255];
    });
    const trails = findSpaceTrails(img);
    expect(trails.length).toBe(1);
    expect(trails[0].length).toBeGreaterThan(25);
  });

  it('measures star aperture photometry and B-V color index', () => {
    const img = makeImageData(60, 60, (x, y) => {
      const inStar = (x - 30) ** 2 + (y - 30) ** 2 <= 25;
      return inStar ? [140, 200, 255, 255] : [10, 10, 12, 255];
    });
    const res = measureAperturePhotometry(img, 30, 30, 7);
    expect(res.netFlux).toBeGreaterThan(1000);
    expect(res.mag).toBeLessThan(25);
    expect(res.bv).toBeLessThan(0);
    expect(res.estTempK).toBeGreaterThan(8000);
  });

  it('computes line slice intensity, stacking, and sky gradient removal', () => {
    const img1 = makeImageData(40, 20, (x) => [x * 5, x * 5, x * 5, 255]);
    const slice = computeLineSlice(img1, 0, 10, 39, 10, 10);
    expect(slice.length).toBe(10);
    expect(slice[9]).toBeGreaterThan(slice[0]);

    const dark = makeImageData(20, 20, () => [20, 20, 20, 255]);
    const bright = makeImageData(20, 20, () => [60, 60, 60, 255]);
    const avg = stackSpaceFrames([dark, bright], 'average');
    expect(avg.data[0]).toBe(40);

    const med = stackSpaceFrames([dark, dark, bright], 'median');
    expect(med.data[0]).toBe(20);

    const cleaned = removeSkyGradient(img1);
    expect(cleaned.data.length).toBe(img1.data.length);
  });

  it('exports star catalog CSV and discovery JSON with pins', () => {
    spaceState.lastFeatures = [{ x: 12.5, y: 24.3, radius: 5, area: 78, brightness: 230 }];
    spaceState.pins = [{ x: 12, y: 24, label: 'Possible nova' }];
    const catalog = buildStarCatalogCsv();
    expect(catalog).toContain('ID,X_px,Y_px,Radius_px,Area_px2,MeanBrightness');
    expect(catalog).toContain('1,12.5,24.3,5,78,230');

    const json = JSON.parse(buildDiscoveryJson());
    expect(json.pins[0].label).toBe('Possible nova');
    expect(json.featuresCount).toBe(1);
  });
});
