export type Sample = {
  id: string;
  name: string;
  url: string;
  builtin: boolean;
  /** Packaged picture that should also appear in the `load image` dropdown. */
  listed?: boolean;
  /** Folder it came from, shown as a heading in the Browse gallery. */
  group?: string;
  /** Small JPEG preview used in the Browse gallery. */
  thumb?: string;
};

export type VideoClip = {
  id: string;
  name: string;
  url: string;
};

const BUILTIN: Sample[] = [
  { id: 'color-chart', name: 'Colour chart', url: 'samples/color-chart.svg', builtin: true, group: 'Samples' },
  { id: 'shapes', name: 'Shapes', url: 'samples/shapes.svg', builtin: true, group: 'Samples' },
  { id: 'gradient', name: 'Gradient', url: 'samples/gradient.svg', builtin: true, group: 'Samples' },
  { id: 'sunset', name: 'Sunset', url: 'samples/sunset.svg', builtin: true, group: 'Samples' },
  { id: 'mountains', name: 'Mountains', url: 'samples/mountains.svg', builtin: true, group: 'Samples' },
  { id: 'text-card', name: 'Text card', url: 'samples/text-card.svg', builtin: true, group: 'Samples' },
  { id: 'checker', name: 'Checker', url: 'samples/checker.svg', builtin: true, group: 'Samples' },
  { id: 'fruit', name: 'Fruit', url: 'samples/fruit.svg', builtin: true, group: 'Samples' },
];

/**
 * Ready-to-use photos, served from `public/sample_image`.
 *
 * `index.json` is generated from the folders that exist (see
 * `scripts/gen-samples.mjs`), so a new folder of pictures appears in the
 * Browse gallery automatically. The lists below only supply friendly names and
 * the stable ids used by saved projects.
 */
type GalleryEntry = { file: string; name: string; id?: string };

const LEAF_GALLERY: GalleryEntry[] = [
  { file: '1000767738.jpg', name: 'Leaf 1 · spots', id: 'leaf-1' },
  { file: '1000767739.jpg', name: 'Leaf 2 · dark patches', id: 'leaf-2' },
  { file: '1000767740.jpg', name: 'Leaf 3 · holes', id: 'leaf-3' },
  { file: '1000767741.jpg', name: 'Leaf 4 · curled', id: 'leaf-4' },
  { file: 'apple1.jpg', name: 'Apple 1' },
  { file: 'apple2.jpeg', name: 'Apple 2' },
  { file: 'apple3.jpg', name: 'Apple 3' },
  { file: 'apple4.jpeg', name: 'Apple 4' },
  { file: 'apple5.jpeg', name: 'Apple 5' },
  { file: 'banana1.jpg', name: 'Banana 1' },
  { file: 'banana2.jpeg', name: 'Banana 2' },
  { file: 'banana3.jpeg', name: 'Banana 3' },
  { file: 'banana4.jpeg', name: 'Banana 4' },
  { file: 'blueberry1.jpeg', name: 'Blueberry 1' },
  { file: 'blueberry2.jpg', name: 'Blueberry 2' },
  { file: 'blueberry3.jpg', name: 'Blueberry 3' },
  { file: 'blueberry4.jpeg', name: 'Blueberry 4' },
  { file: 'blueberry5.webp', name: 'Blueberry 5' },
  { file: 'blueberry6.jpeg', name: 'Blueberry 6' },
  { file: 'cherry1.jpeg', name: 'Cherry 1' },
  { file: 'cherry2.jpeg', name: 'Cherry 2' },
  { file: 'cherry3.jpeg', name: 'Cherry 3' },
  { file: 'cherry4.jpeg', name: 'Cherry 4' },
  { file: 'cherry5.jpeg', name: 'Cherry 5' },
  { file: 'corn1.jpeg', name: 'Corn 1' },
  { file: 'corn2.jpg', name: 'Corn 2' },
  { file: 'corn3.jpeg', name: 'Corn 3' },
  { file: 'corn4.jpg', name: 'Corn 4' },
  { file: 'corn5.jpeg', name: 'Corn 5' },
  { file: 'grape1.jpg', name: 'Grape 1' },
  { file: 'grape2.jpeg', name: 'Grape 2' },
  { file: 'grape3.jpeg', name: 'Grape 3' },
  { file: 'grape4.jpeg', name: 'Grape 4' },
  { file: 'grape5.jpeg', name: 'Grape 5' },
  { file: 'images (2).jpeg', name: 'Leaf extra' },
  { file: 'tomato.jpeg', name: 'Tomato leaf' },
  { file: 'tomato1.jpg', name: 'Tomato 1' },
  { file: 'tomato2.jpg', name: 'Tomato 2' },
  { file: 'tomato3.jpeg', name: 'Tomato 3' },
  { file: 'turmeric1.jpeg', name: 'Turmeric 1' },
  { file: 'turmeric2.jpeg', name: 'Turmeric 2' },
];

const RICE_GALLERY: GalleryEntry[] = [
  { file: 'brown-planthopper.jpg', name: 'Rice · Brown planthopper' },
  { file: 'rice-blast-leaf.jpg', name: 'Rice · Leaf blast' },
  { file: 'rice-blast-stalks.jpg', name: 'Rice · Stem blast' },
  { file: 'rice-sample.png', name: 'Rice · Sample' },
];

const XRAY_GALLERY: GalleryEntry[] = [
  { file: 'chest1.jpg', name: 'Chest 1' },
  { file: 'chest2.jpeg', name: 'Chest 2' },
  { file: 'chest3.jpg', name: 'Chest 3' },
  { file: 'chest4.jpg', name: 'Chest 4' },
  { file: 'chest5.jpg', name: 'Chest 5' },
  { file: '23519-pelvis-x-ray.jpg', name: 'Pelvis' },
  { file: 'x-ray-skull-from-right-side.jpg', name: 'Skull · side' },
  { file: 'ddca3f92-4b8e-4672-bb6b-f3594ad4e304.jpg', name: 'X-ray extra 1' },
  { file: 'images (5).jpeg', name: 'X-ray extra 2' },
];

/** Folder name → heading shown above its pictures. */
const GROUP_TITLES: Record<string, string> = {
  leaf: 'Leaf',
  rice: 'Rice',
  xray: 'X-ray',
};

const KNOWN = new Map<string, GalleryEntry>();
for (const [folder, entries] of [
  ['Leaf', LEAF_GALLERY],
  ['Rice', RICE_GALLERY],
  ['xray', XRAY_GALLERY],
] as const) {
  for (const entry of entries) KNOWN.set(`${folder}/${entry.file}`, entry);
}

function galleryId(file: string) {
  return `gal-${file
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .toLowerCase()}`;
}

function prettify(text: string) {
  const words = text
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/([a-z])(\d)/gi, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ');
  return words.map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word)).join(' ');
}

function groupTitle(folder: string) {
  return GROUP_TITLES[folder.toLowerCase()] ?? prettify(folder);
}

function encodeFile(folder: string, file: string) {
  return `sample_image/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
}

function encodeThumb(folder: string, file: string) {
  return `sample_image/thumbs/${encodeURIComponent(folder)}/${encodeURIComponent(
    file.replace(/\.[^.]+$/, '.jpg'),
  )}`;
}

function sampleFromFile(folder: string, file: string, thumb?: string): Sample {
  const known = KNOWN.get(`${folder}/${file}`);
  return {
    id: known?.id ?? galleryId(`${folder}-${file}`),
    name: known?.name ?? prettify(file),
    url: encodeFile(folder, file),
    thumb: thumb || encodeThumb(folder, file),
    builtin: true,
    group: groupTitle(folder),
  };
}

/** Used until `index.json` arrives (and if it cannot be fetched). */
const FALLBACK_GALLERY: Sample[] = [
  ...LEAF_GALLERY.map((entry) => sampleFromFile('Leaf', entry.file)),
  ...RICE_GALLERY.map((entry) => sampleFromFile('Rice', entry.file)),
  ...XRAY_GALLERY.map((entry) => sampleFromFile('xray', entry.file)),
];

type GalleryManifest = {
  folders?: Array<{ folder?: string; files?: Array<{ file?: string; thumb?: string }> }>;
};

let gallery: Sample[] = [...FALLBACK_GALLERY];
let galleryRequest: Promise<Sample[]> | null = null;

const VIDEO_EXT_RE = /\.(mp4|webm|ogg|ogv|avi|mov|m4v)$/i;

/** True when a gallery sample is a video file rather than a picture. */
export function isVideoSample(sample: Sample) {
  return VIDEO_EXT_RE.test(sample.url);
}

/** Video files found in the `sample_image` folders. */
export function getGalleryVideos(): Sample[] {
  return gallery.filter(isVideoSample);
}

export function isVideoUrl(url: string) {
  return VIDEO_EXT_RE.test(url);
}

export function getGallerySamples(): Sample[] {
  return [...gallery];
}

/**
 * Reads `sample_image/index.json` so every folder that contains pictures is
 * listed. Safe to call more than once: the manifest is fetched only once.
 */
export function loadGallerySamples(): Promise<Sample[]> {
  if (galleryRequest) return galleryRequest;
  galleryRequest = (async () => {
    try {
      const response = await fetch('sample_image/index.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(String(response.status));
      const manifest = (await response.json()) as GalleryManifest;
      const built: Sample[] = [];
      for (const folder of manifest.folders ?? []) {
        const name = typeof folder.folder === 'string' ? folder.folder : '';
        if (!name) continue;
        for (const file of folder.files ?? []) {
          if (typeof file.file !== 'string' || !file.file) continue;
          built.push(sampleFromFile(name, file.file, file.thumb));
        }
      }
      if (built.length) {
        gallery = built;
        // Tell open workspaces that new gallery entries can now be resolved.
        emit();
      }
    } catch {
      /* offline or not built yet — the bundled list still works */
    }
    return [...gallery];
  })();
  return galleryRequest;
}

const uploaded: Sample[] = [];
const clips: VideoClip[] = [];

/** How many browsed/snapshot images the `load image` list keeps. */
const MAX_UPLOADS = 5;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function onSamplesChanged(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getSamples(): Sample[] {
  return [...BUILTIN, ...gallery, ...uploaded];
}

const RECENT_KEY = 'cvlab.recent-samples';

function readRecent(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string').slice(0, 5);
  } catch {
    return [];
  }
}

let recent: string[] = readRecent();

/** Remember a picture picked from Browse so it stays one click away. */
export function rememberRecentSample(id: string) {
  recent = [id, ...recent.filter((v) => v !== id)].slice(0, 5);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    }
  } catch {
    /* storage may be full or blocked */
  }
}

export function getRecentSamples(): Sample[] {
  return recent.map((id) => getSample(id)).filter((sample): sample is Sample => Boolean(sample));
}

export function getSample(id: string): Sample | undefined {
  return getSamples().find((s) => s.id === id);
}

export function getVideos(): VideoClip[] {
  return clips;
}

export function getVideo(id: string): VideoClip | undefined {
  const uploaded = clips.find((v) => v.id === id);
  if (uploaded) return uploaded;
  // Video files that live in a `sample_image` folder are resolved by id so a
  // saved project keeps working after a reload.
  const sample = gallery.find((s) => s.id === id && isVideoSample(s));
  if (!sample) return undefined;
  return { id: sample.id, name: sample.name, url: sample.url };
}

export function defaultSample(): Sample {
  return BUILTIN[0];
}

export function addSnapshotSample(dataUrl: string, name: string): Sample {
  const sample: Sample = {
    id: uid('snap'),
    name,
    url: dataUrl,
    builtin: false,
  };
  uploaded.push(sample);
  trimUploads();
  emit();
  return sample;
}

export function pickRandomSample(): Sample {
  return BUILTIN[Math.floor(Math.random() * BUILTIN.length)];
}

/** Keep only the newest few uploads so the `load image` list stays short. */
function trimUploads() {
  while (uploaded.length > MAX_UPLOADS) {
    const old = uploaded.shift();
    if (old && old.url.startsWith('blob:')) URL.revokeObjectURL(old.url);
  }
}

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function addImageUpload(file: File): Promise<Sample> {
  const url = URL.createObjectURL(file);
  const sample: Sample = {
    id: uid('upload'),
    name: file.name.replace(/\.[^.]+$/, '').slice(0, 26) || 'Uploaded image',
    url,
    builtin: false,
  };
  uploaded.push(sample);
  trimUploads();
  emit();
  return sample;
}

export function addVideoUpload(file: File): VideoClip {
  const url = URL.createObjectURL(file);
  const clip: VideoClip = {
    id: uid('clip'),
    name: file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Video',
    url,
  };
  clips.push(clip);
  emit();
  return clip;
}

async function decodeFitsToDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not fetch FITS file.');
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const text = (start: number, len: number) =>
    new TextDecoder().decode(bytes.slice(start, start + len));
  let offset = 0;
  const header: Record<string, string> = {};
  let foundEnd = false;
  while (offset < bytes.length) {
    const block = text(offset, 2880);
    for (let i = 0; i < 36; i++) {
      const card = block.slice(i * 80, i * 80 + 80);
      const key = card.slice(0, 8).trim();
      const val = card.slice(10, 30).trim().replace(/^'|'$/g, '').trim();
      if (key) header[key] = val;
      if (key === 'END') {
        foundEnd = true;
        break;
      }
    }
    offset += 2880;
    if (foundEnd) break;
  }
  if (!foundEnd) throw new Error('Invalid FITS header.');
  const naxis = parseInt(header['NAXIS'] || '0', 10);
  const w = parseInt(header['NAXIS1'] || '0', 10);
  const h = parseInt(header['NAXIS2'] || '1', 10);
  const bitpix = parseInt(header['BITPIX'] || '8', 10);
  if (naxis < 2 || !w || !h) throw new Error('Unsupported FITS image (need 2D image).');
  const pixelCount = w * h;
  const dataStart = offset;
  const values: number[] = [];
  const view = new DataView(buf);
  const read = (i: number) => {
    const p = dataStart + i;
    if (bitpix === 8) return view.getUint8(p);
    if (bitpix === 16) return view.getInt16(p);
    if (bitpix === 32) return view.getInt32(p);
    if (bitpix === -32) return view.getFloat32(p);
    if (bitpix === -64) return view.getFloat64(p);
    return 0;
  };
  const bpp = Math.abs(bitpix) / 8;
  for (let i = 0; i < pixelCount; i++) values.push(read(i * bpp));
  let min = Infinity,
    max = -Infinity;
  for (const v of values) {
    if (Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  const range = max - min || 1;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const srcIdx = (h - 1 - y) * w + x; // FITS often bottom-up
      const v = values[srcIdx];
      const g = Math.max(0, Math.min(255, Math.round(((v - min) / range) * 255)));
      const di = (y * w + x) * 4;
      img.data[di] = g;
      img.data[di + 1] = g;
      img.data[di + 2] = g;
      img.data[di + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function loadImageElement(url: string): Promise<HTMLImageElement> {
  try {
    const clean = url.split('?')[0].toLowerCase();
    const isFits = clean.endsWith('.fits') || clean.endsWith('.fit');
    const isTiff =
      clean.endsWith('.tif') ||
      clean.endsWith('.tiff') ||
      clean.endsWith('.geo.tif') ||
      clean.endsWith('.geotiff');
    const src = isFits ? await decodeFitsToDataUrl(url) : url;
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => {
        // Browsers cannot decode TIFF natively; ask the user to convert instead.
        reject(
          new Error(
            isTiff
              ? 'TIFF could not be decoded by this browser. Convert to PNG/JPG or use a TIFF-supported browser.'
              : 'That image could not be loaded.',
          ),
        );
      };
      img.src = src;
    });
  } catch (err) {
    throw err instanceof Error ? err : new Error('That image could not be loaded.');
  }
}
