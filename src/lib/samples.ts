export type Sample = {
  id: string;
  name: string;
  url: string;
  builtin: boolean;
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

const uploaded: Sample[] = [];
const clips: VideoClip[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function onSamplesChanged(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getSamples(): Sample[] {
  return [...BUILTIN, ...uploaded];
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
  emit();
  return sample;
}

export function pickRandomSample(): Sample {
  return BUILTIN[Math.floor(Math.random() * BUILTIN.length)];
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
