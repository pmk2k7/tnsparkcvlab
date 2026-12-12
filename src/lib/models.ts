/**
 * Model gallery shared by `model load` (classifiers) and `object load`
 * (detectors).
 *
 * `scripts/gen-samples.mjs` scans every folder under `public/models/` and writes
 * `public/models/index.json` on every dev start / build. This module reads
 * that manifest, so any model folder the teacher drops in appears in Browse
 * without touching the code.
 */

export type ModelKind = 'classifier' | 'detector';

export type ModelEntry = {
  /** Folder name inside `public/models/`, also the stable id. */
  id: string;
  /** Friendly title shown on the block and in the gallery. */
  name: string;
  /** Relative folder URL, e.g. `models/plant/`. */
  url: string;
  kind: ModelKind;
  labels: string[];
  labelCount: number;
};

type ModelManifestEntry = {
  folder?: unknown;
  url?: unknown;
  kind?: unknown;
  type?: unknown;
  labels?: unknown;
  labelCount?: unknown;
};

type ModelManifest = {
  models?: ModelManifestEntry[];
};

/** Used until `models/index.json` arrives (and if it cannot be fetched). */
const FALLBACK_MODELS: ModelEntry[] = [
  {
    id: 'plant',
    name: 'Plant leaf',
    url: 'models/plant/',
    kind: 'classifier',
    labels: [],
    labelCount: 38,
  },
  {
    id: 'xray',
    name: 'X-ray',
    url: 'models/xray/',
    kind: 'classifier',
    labels: ['Normal', 'Pneumonia'],
    labelCount: 2,
  },
  {
    id: 'weather',
    name: 'Weather',
    url: 'models/weather/',
    kind: 'classifier',
    labels: ['cloudy', 'rain', 'shine', 'sunrise'],
    labelCount: 4,
  },
  {
    id: 'rice',
    name: 'Rice detector',
    url: 'models/rice/',
    kind: 'detector',
    labels: [],
    labelCount: 8,
  },
];

const NICE_NAMES: Record<string, string> = {
  plant: 'Plant leaf',
  xray: 'X-ray',
  x_ray: 'X-ray',
  weather: 'Weather',
  rice: 'Rice detector',
};

/** Turns a folder name into something readable on a card. */
export function prettifyFolder(folder: string) {
  const nice = NICE_NAMES[folder.toLowerCase()];
  if (nice) return nice;
  const clean = folder.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return folder;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Short name for a pasted URL that is not in the manifest. */
export function friendlyModelName(url: string) {
  const clean = url.replace(/[?#].*$/, '').replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  let name = parts[parts.length - 1] ?? url;
  if (/^model\.json$/i.test(name) || /^metadata\.(json|ya?ml)$/i.test(name)) {
    name = parts[parts.length - 2] ?? name;
  }
  try {
    name = decodeURIComponent(name);
  } catch {
    /* keep the raw segment */
  }
  return name || url;
}

/**
 * Key that treats `…/model/` and `…/model/model.json` as the same model, so a
 * pasted URL is listed once even if both forms are saved in projects.
 */
export function modelFamily(url: string) {
  return url
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .replace(/\/model\.json$/i, '');
}

let models: ModelEntry[] = [...FALLBACK_MODELS];
let request: Promise<ModelEntry[]> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

/** Cached models, safe to read synchronously while building dropdowns. */
export function getModelGallery(): ModelEntry[] {
  return [...models];
}

export function onModelsChanged(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function toEntry(entry: ModelManifestEntry): ModelEntry | null {
  const folder = typeof entry.folder === 'string' ? entry.folder.trim() : '';
  if (!folder) return null;

  const declared = String(entry.kind ?? entry.type ?? '').toLowerCase();
  const kind: ModelKind =
    declared === 'detector' || declared === 'object' ? 'detector' : 'classifier';

  const labels = Array.isArray(entry.labels)
    ? entry.labels.filter((label): label is string => typeof label === 'string')
    : [];
  const declaredCount = Number(entry.labelCount);
  const labelCount =
    labels.length || (Number.isFinite(declaredCount) && declaredCount > 0 ? declaredCount : 0);

  const url =
    typeof entry.url === 'string' && entry.url.trim()
      ? entry.url.trim()
      : `models/${encodeURIComponent(folder)}/`;

  return {
    id: folder,
    name: prettifyFolder(folder),
    url,
    kind,
    labels,
    labelCount,
  };
}

/**
 * Reads `models/index.json` so every packaged model is listed.
 * Safe to call more than once: the manifest is fetched only once.
 */
export function loadModelGallery(): Promise<ModelEntry[]> {
  if (request) return request;
  request = (async () => {
    try {
      const response = await fetch('models/index.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(String(response.status));
      const manifest = (await response.json()) as ModelManifest;
      const built: ModelEntry[] = [];
      for (const raw of manifest.models ?? []) {
        const entry = toEntry(raw);
        if (entry) built.push(entry);
      }
      if (built.length) {
        models = built;
        // Tell open workspaces that the model list can be refreshed.
        emit();
      }
    } catch {
      /* offline or not built yet — the bundled list still works */
    }
    return [...models];
  })();
  return request;
}
