/**
 * Builds two manifests from the folders that actually exist:
 *
 *   public/sample_image/index.json  → pictures / videos for the media Browse dialogs
 *   public/models/index.json        → classifiers / detectors for the model Browse dialogs
 *
 * Both run automatically on `predev` / `prebuild`, so anything the teacher
 * drops into `public/sample_image/<folder>/` or `public/models/<folder>/`
 * shows up in Browse without touching the code.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';

const IMAGE_ROOT = join(process.cwd(), 'public', 'sample_image');
const MODEL_ROOT = join(process.cwd(), 'public', 'models');
const THUMBS = join(IMAGE_ROOT, 'thumbs');
const IMAGE_RE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_RE = /\.(mp4|webm|ogg|ogv|avi|mov|m4v)$/i;

function encodePath(parts) {
  return parts.map((part) => encodeURIComponent(part)).join('/');
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Writes a manifest only when its contents actually changed, so repeated
 * `dev` / `build` / test runs do not churn the `generated` timestamp and
 * dirty the git working tree.
 */
function writeIfChanged(file, manifest) {
  const existing = readJson(file);
  if (existing) {
    const { generated: _kept, ...oldBody } = existing;
    const { generated: _fresh, ...newBody } = manifest;
    if (JSON.stringify(oldBody) === JSON.stringify(newBody)) return false;
  }
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
  return true;
}

/* --------------------------------- images --------------------------------- */

function buildImages() {
  if (!existsSync(IMAGE_ROOT)) {
    console.warn(`[samples] ${IMAGE_ROOT} not found — skipping image manifest`);
    return;
  }

  const folders = [];
  for (const name of readdirSync(IMAGE_ROOT).sort()) {
    if (name === 'thumbs') continue;
    const dir = join(IMAGE_ROOT, name);
    if (!statSync(dir).isDirectory()) continue;

    const seen = new Set();
    const files = readdirSync(dir)
      .filter(
        (file) =>
          (IMAGE_RE.test(file) || VIDEO_RE.test(file)) && statSync(join(dir, file)).isFile(),
      )
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
      // `tomato3.jpeg` and `tomato3.webp` are the same picture: keep one.
      .filter((file) => {
        const key = basename(file, extname(file)).toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

    if (!files.length) continue;

    folders.push({
      folder: name,
      files: files.map((file) => {
        const thumbFile = `${basename(file, extname(file))}.jpg`;
        const hasThumb = existsSync(join(THUMBS, name, thumbFile));
        return {
          file,
          // Videos have no preview thumbnail — the file itself is the preview.
          thumb: hasThumb
            ? encodePath(['sample_image', 'thumbs', name, thumbFile])
            : encodePath(['sample_image', name, file]),
        };
      }),
    });
  }

  const manifest = { generated: new Date().toISOString(), folders };
  const changed = writeIfChanged(join(IMAGE_ROOT, 'index.json'), manifest);

  const total = folders.reduce((sum, folder) => sum + folder.files.length, 0);
  console.log(
    changed
      ? `[samples] ${folders.length} folder(s), ${total} file(s) → public/sample_image/index.json`
      : `[samples] ${folders.length} folder(s), ${total} file(s) — unchanged`,
  );
}

/* --------------------------------- models --------------------------------- */

/** Reads `labels` / `names` / `classes` from metadata.json, or YAML. */
function readModelLabels(dir) {
  const meta = readJson(join(dir, 'metadata.json'));
  if (meta) {
    for (const key of ['labels', 'names', 'classes']) {
      const value = meta[key];
      if (Array.isArray(value)) {
        const labels = value.filter((label) => typeof label === 'string');
        if (labels.length) return labels;
      }
      if (value && typeof value === 'object') {
        const labels = Object.keys(value)
          .sort((a, b) => Number(a) - Number(b))
          .map((name) => value[name])
          .filter((label) => typeof label === 'string');
        if (labels.length) return labels;
      }
    }
  }

  for (const file of ['metadata.yaml', 'metadata.yml']) {
    const path = join(dir, file);
    if (!existsSync(path)) continue;
    const labels = readYamlNames(readFileSync(path, 'utf8'));
    if (labels.length) return labels;
  }

  return [];
}

/** Minimal `names:` reader for Ultralytics metadata.yaml files. */
function readYamlNames(text) {
  const labels = [];
  let inNames = false;
  for (const raw of text.split(/\r?\n/)) {
    if (!inNames) {
      if (/^names\s*:\s*$/.test(raw)) inNames = true;
      continue;
    }
    if (!raw.trim()) continue;
    // A new top-level key ends the names block.
    if (!/^\s/.test(raw)) break;

    const item = raw.trim();
    const numbered = item.match(/^\d+\s*:\s*(.+)$/);
    if (numbered) {
      labels.push(numbered[1].trim());
      continue;
    }
    const dashed = item.match(/^-\s*(.+)$/);
    if (dashed) labels.push(dashed[1].trim());
  }
  return labels.filter(Boolean);
}

/** `layers-model` = Teachable Machine classifier, `graph-model` = YOLO detector. */
function readModelKind(dir) {
  const model = readJson(join(dir, 'model.json'));
  if (!model) return '';
  const format = String(model.format ?? '').toLowerCase();
  if (format === 'graph-model' || model.signature) return 'detector';
  if (format === 'layers-model' || model.modelTopology) return 'classifier';
  return '';
}

function buildModels() {
  if (!existsSync(MODEL_ROOT)) {
    console.warn(`[models] ${MODEL_ROOT} not found — skipping model manifest`);
    return;
  }

  const models = [];
  for (const name of readdirSync(MODEL_ROOT).sort()) {
    if (name === 'index.json') continue;
    const dir = join(MODEL_ROOT, name);
    if (!statSync(dir).isDirectory()) continue;
    if (!existsSync(join(dir, 'model.json'))) continue;

    const kind = readModelKind(dir);
    if (!kind) continue;

    const labels = readModelLabels(dir);
    models.push({
      folder: name,
      url: `${encodePath(['models', name])}/`,
      kind,
      labels,
      labelCount: labels.length,
    });
  }

  const manifest = { generated: new Date().toISOString(), models };
  const changed = writeIfChanged(join(MODEL_ROOT, 'index.json'), manifest);
  console.log(
    changed
      ? `[models] ${models.length} model(s) → public/models/index.json`
      : `[models] ${models.length} model(s) — unchanged`,
  );
}

buildImages();
buildModels();
