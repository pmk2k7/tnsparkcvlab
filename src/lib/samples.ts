export type Sample = {
  id: string;
  name: string;
  url: string;
  builtin: boolean;
  /** Packaged picture that should also appear in the `load image` dropdown. */
  listed?: boolean;
};

export type VideoClip = {
  id: string;
  name: string;
  url: string;
};

const BUILTIN: Sample[] = [
  { id: 'color-chart', name: 'Colour chart', url: 'samples/color-chart.svg', builtin: true },
  { id: 'shapes', name: 'Shapes', url: 'samples/shapes.svg', builtin: true },
  { id: 'gradient', name: 'Gradient', url: 'samples/gradient.svg', builtin: true },
  { id: 'sunset', name: 'Sunset', url: 'samples/sunset.svg', builtin: true },
  { id: 'mountains', name: 'Mountains', url: 'samples/mountains.svg', builtin: true },
  { id: 'text-card', name: 'Text card', url: 'samples/text-card.svg', builtin: true },
  { id: 'checker', name: 'Checker', url: 'samples/checker.svg', builtin: true },
  { id: 'fruit', name: 'Fruit', url: 'samples/fruit.svg', builtin: true },
];

/** Ready-to-use leaf photos for the object-detection lessons. */
const LEAF_SAMPLES: Sample[] = [
  {
    id: 'leaf-1',
    name: 'Leaf 1 · spots',
    url: 'sample_image/Leaf/1000767738.jpg',
    builtin: true,
    listed: true,
  },
  {
    id: 'leaf-2',
    name: 'Leaf 2 · dark patches',
    url: 'sample_image/Leaf/1000767739.jpg',
    builtin: true,
    listed: true,
  },
  {
    id: 'leaf-3',
    name: 'Leaf 3 · holes',
    url: 'sample_image/Leaf/1000767740.jpg',
    builtin: true,
    listed: true,
  },
  {
    id: 'leaf-4',
    name: 'Leaf 4 · curled',
    url: 'sample_image/Leaf/1000767741.jpg',
    builtin: true,
    listed: true,
  },
];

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
  return [...BUILTIN, ...LEAF_SAMPLES, ...uploaded];
}

export function getSample(id: string): Sample | undefined {
  return getSamples().find((s) => s.id === id);
}

export function getVideos(): VideoClip[] {
  return clips;
}

export function getVideo(id: string): VideoClip | undefined {
  return clips.find((v) => v.id === id);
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

export function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('That image could not be loaded.'));
    img.src = url;
  });
}
