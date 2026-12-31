import * as Blockly from 'blockly';
import { stage } from './stage';
import { roiState } from './roiTracker';
import {
  POSE_LANDMARK_LABELS,
  POSE_LANDMARKS,
  HAND_FINGER_LABELS,
  HAND_FINGERS,
  FACE_POINTS,
} from './humanbody';

const FACE_POINT_LABELS: Record<string, string> = {
  face_center: 'Face Center',
  left_eye: 'Left Eye',
  right_eye: 'Right Eye',
  nose_tip: 'Nose Tip',
  mouth_left: 'Mouth Left',
  mouth_right: 'Mouth Right',
  left_ear: 'Left Ear',
  right_ear: 'Right Ear',
  chin: 'Chin',
  forehead: 'Forehead',
};

/**
 * Every pose / hand / face point in one dropdown for the common `point` block.
 * The value keeps the group (`pose:nose`, `hand:index_tip`, `face:left_eye`) so
 * the executor knows which detector to read.
 */
const POINT_TARGETS: [string, string][] = [
  ...POSE_LANDMARKS.map((name): [string, string] => [
    `Pose · ${POSE_LANDMARK_LABELS[name] ?? name}`,
    `pose:${name}`,
  ]),
  ...HAND_FINGERS.map((name): [string, string] => [
    `Hand · ${HAND_FINGER_LABELS[name] ?? name}`,
    `hand:${name}`,
  ]),
  ...FACE_POINTS.map((name): [string, string] => [
    `Face · ${FACE_POINT_LABELS[name] ?? name}`,
    `face:${name}`,
  ]),
];
import {
  addImageUpload,
  addVideoUpload,
  getGalleryVideos,
  getRecentSamples,
  getSamples,
  getVideos,
  isVideoUrl,
  loadGallerySamples,
  loadImageElement,
  rememberRecentSample,
} from './samples';
import { detectorState, COCO_LABELS } from './detector';
import {
  friendlyModelName,
  getModelGallery,
  loadModelGallery,
  modelFamily,
  type ModelKind,
} from './models';
import { WEATHER_METRICS } from './weather';

export const CONDITIONS: [string, string][] = [
  ['image is loaded', 'image_loaded'],
  ['always', 'always'],
  ['never', 'never'],
  ['timer > 3 s', 'timer3'],
];

const DRAW_COLOURS: [string, string][] = [
  ['white', '#FFFFFF'],
  ['red', '#EF4444'],
  ['green', '#22C55E'],
  ['blue', '#3B82F6'],
  ['yellow', '#EAB308'],
  ['orange', '#F97316'],
  ['pink', '#EC4899'],
  ['cyan', '#06B6D4'],
];

function shadowNumber(block: Blockly.Block, input: string, value: number) {
  block.getInput(input)?.connection?.setShadowState({
    type: 'math_number',
    fields: { NUM: value },
  });
}

/** Give an if / wait / repeat condition socket a ready-made preset. */
function shadowCondition(block: Blockly.Block, input: string) {
  block.getInput(input)?.connection?.setShadowState({ type: 'logic_condition' });
}

function imageOptions(): [string, string][] {
  const opts: [string, string][] = [['Choose image…', '__none__']];
  const seen = new Set<string>();
  const push = (sample: { id: string; name: string; url: string }) => {
    if (isVideoUrl(sample.url)) return; // videos belong to the video block
    if (seen.has(sample.id)) return;
    seen.add(sample.id);
    opts.push([sample.name, sample.id]);
  };
  // Recently picked samples (from Browse) stay one click away…
  getRecentSamples().forEach(push);
  // …followed by the last uploads from this computer.
  getSamples()
    .filter((s) => !s.builtin)
    .forEach(push);
  opts.push(['Browse…', '__browse__']);
  return opts;
}

function videoOptions(): [string, string][] {
  const opts: [string, string][] = [['Choose video…', '__none__']];
  const seen = new Set<string>();
  const push = (clip: { id: string; name: string }) => {
    if (seen.has(clip.id)) return;
    seen.add(clip.id);
    opts.push([clip.name, clip.id]);
  };
  // Videos packaged in `sample_image` folders…
  getGalleryVideos().forEach(push);
  // …followed by the video files uploaded from this computer.
  getVideos().forEach(push);
  opts.push(['Browse…', '__browse__']);
  return opts;
}

const customModelUrls = new Map<string, ModelKind>();

/** Pasted URLs that are not in `public/models/index.json`. */
function rememberCustomModel(url: string, kind: ModelKind) {
  if (!url || url === '__none__' || url === '__browse__') return;
  customModelUrls.set(url, kind);
}

/** Dropdown entries: packaged models + pasted URLs + Browse. */
function modelOptionsFor(kind: ModelKind, keep: string | null = null): [string, string][] {
  const isClassifier = kind === 'classifier';
  const seen = new Set<string>(['__none__', '__browse__']);
  // `…/model/` and `…/model/model.json` are the same model: list it once.
  // `keep` is the value the field must still accept (a saved project URL), so
  // it wins over the other form of that model.
  const families = new Map<string, [string, string]>();

  const add = (label: string, value: string) => {
    if (seen.has(value)) return;
    seen.add(value);
    const family = modelFamily(value);
    const existing = families.get(family);
    if (!existing) {
      families.set(family, [label, value]);
      return;
    }
    if (existing[1] === keep) return;
    if (value === keep) families.set(family, [existing[0], value]);
  };

  for (const model of getModelGallery()) {
    if (model.kind !== kind) continue;
    const classes = model.labelCount
      ? ` · ${model.labelCount} class${model.labelCount === 1 ? '' : 'es'}`
      : '';
    add(`${model.name}${classes}`, model.url);
  }

  for (const [url, customKind] of customModelUrls) {
    if (customKind !== kind) continue;
    add(`${friendlyModelName(url)} (custom)`, url);
  }

  return [
    [isClassifier ? 'Choose model…' : 'Choose detector…', '__none__'],
    ...families.values(),
    [isClassifier ? 'Browse models…' : 'Browse detectors…', '__browse__'],
  ];
}

/** Menu generator bound to a model kind, so each dropdown filters by type. */
function modelMenuFor(kind: ModelKind) {
  return function (this: Blockly.FieldDropdown): [string, string][] {
    // While a project loads, the saved URL is not the field value yet.
    const current =
      this instanceof ModelUrlDropdown ? (this.pendingUrl ?? this.getValue()) : this.getValue();
    const options = modelOptionsFor(kind, current || null);
    if (current && current !== '__none__' && current !== '__browse__') {
      if (!options.some(([, value]) => value === current)) {
        // Last resort for a URL that was never registered: keep it usable.
        options.splice(options.length - 1, 0, [`${friendlyModelName(current)} (custom)`, current]);
      }
    }
    return options;
  };
}

/**
 * Dropdown whose value is a model URL. Saving a project with a pasted URL
 * must keep working even when that URL is not in `models/index.json`.
 */
class ModelUrlDropdown extends Blockly.FieldDropdown {
  private readonly modelKind: ModelKind;
  /** URL being restored; the menu must keep this exact value selectable. */
  pendingUrl: string | null = null;

  constructor(kind: ModelKind) {
    super(modelMenuFor(kind));
    this.modelKind = kind;
  }

  override loadState(state: string) {
    // Remember the saved URL *before* the base class validates it against the
    // option list, otherwise a pasted URL would be rejected on reload.
    rememberCustomModel(state, this.modelKind);
    this.pendingUrl = typeof state === 'string' && state.trim() ? state.trim() : null;
    this.getOptions(false);
    super.loadState(state);
    this.pendingUrl = null;
  }

  /** Re-select a URL after the menu options were rebuilt. */
  restore(url: string) {
    if (url) this.loadState(url);
  }
}

/** Select a URL on a model dropdown, keeping pasted URLs as valid options. */
function applyModelUrl(field: Blockly.FieldDropdown, kind: ModelKind, url: string) {
  const trimmed = url.trim();
  if (!trimmed) return;
  if (field instanceof ModelUrlDropdown) {
    field.restore(trimmed);
    return;
  }
  rememberCustomModel(trimmed, kind);
  // Refresh the cache so the chosen URL is an available option before setValue.
  field.getOptions(false);
  field.setValue(trimmed);
}

function objectLabelOptions(): [string, string][] {
  const labels = detectorState.getLabels();
  const options: [string, string][] = [['any', 'any']];
  // Before a model is loaded, offer the built-in COCO names so common labels
  // (traffic light, person, car…) can be picked straight away.
  for (const label of labels.length ? labels : COCO_LABELS) {
    if (label === 'any') continue;
    options.push([label, label]);
  }
  return options;
}

/** Dropdown that reads the labels of whichever object model is loaded. */
function objectLabelMenu(this: Blockly.FieldDropdown): [string, string][] {
  const options = objectLabelOptions();
  const current = this.getValue();
  if (current && !options.some(([, value]) => value === current)) {
    options.push([current, current]);
  }
  return options;
}

/** Dropdown of regions the student has drawn with the mouse. */
function drawnRoiMenu(this: Blockly.FieldDropdown): [string, string][] {
  const options: [string, string][] = [['any / first', 'any']];
  for (const roi of roiState.getRois()) {
    options.push([`${roi.name} · #${roi.trackId}`, roi.name]);
  }
  const current = this.getValue();
  if (current && !options.some(([, value]) => value === current)) {
    options.push([String(current), String(current)]);
  }
  return options;
}

const GALLERY_STYLE_ID = 'cvlab-gallery-style';

function ensureGalleryStyles() {
  if (document.getElementById(GALLERY_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = GALLERY_STYLE_ID;
  style.textContent = `
.cvlab-gallery{position:fixed;inset:0;z-index:40000;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(15,23,42,.55);}
.cvlab-gallery-card{display:flex;flex-direction:column;width:min(880px,96vw);max-height:88vh;overflow:hidden;border-radius:16px;background:#FAF8F3;color:#1F2937;box-shadow:0 24px 60px rgba(15,23,42,.35);font-family:"Segoe UI",Inter,system-ui,sans-serif;}
.cvlab-gallery-head{padding:16px 20px 8px;}
.cvlab-gallery-head h3{margin:0 0 4px;font-size:18px;}
.cvlab-gallery-head p{margin:0;font-size:13px;color:#6B7280;}
.cvlab-gallery-body{overflow:auto;padding:4px 20px 14px;}
.cvlab-gallery-group{margin:14px 0 6px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6B7280;}
.cvlab-gallery-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:10px;}
.cvlab-gallery-item{display:flex;flex-direction:column;gap:6px;padding:6px;border:1px solid #E5E0D4;border-radius:10px;background:#fff;color:inherit;font:inherit;text-align:left;cursor:pointer;}
.cvlab-gallery-item:hover{border-color:#0F766E;box-shadow:0 0 0 2px rgba(15,118,110,.16);}
.cvlab-gallery-item img{display:block;width:100%;height:86px;object-fit:cover;border-radius:6px;background:#EEEAE0;}
.cvlab-gallery-item video{display:block;width:100%;height:86px;object-fit:cover;border-radius:6px;background:#111827;}
.cvlab-gallery-item span{font-size:12px;font-weight:600;line-height:1.2;}
.cvlab-gallery-foot{display:flex;gap:10px;justify-content:flex-end;padding:12px 20px;border-top:1px solid #E8E2D4;background:#F3EFE6;}
.cvlab-gallery-btn{border:0;border-radius:999px;padding:9px 16px;font:600 13px "Segoe UI",Inter,system-ui,sans-serif;cursor:pointer;}
.cvlab-gallery-btn.primary{background:#0F766E;color:#fff;}
.cvlab-gallery-btn.primary:hover{background:#0B5F58;}
.cvlab-gallery-btn.ghost{border:1px solid #D6CFC0;background:#fff;color:#374151;}
.cvlab-gallery-model{display:flex;flex-direction:column;gap:4px;padding:12px;border:1px solid #E5E0D4;border-radius:10px;background:#fff;color:inherit;font:inherit;text-align:left;cursor:pointer;}
.cvlab-gallery-model:hover{border-color:#0F766E;box-shadow:0 0 0 2px rgba(15,118,110,.16);}
.cvlab-gallery-model strong{font-size:14px;line-height:1.2;}
.cvlab-gallery-model small{font-size:11px;line-height:1.35;color:#6B7280;}
.cvlab-gallery-badge{align-self:flex-start;margin-top:auto;border-radius:999px;padding:2px 8px;font-size:10px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;background:#E6F4F1;color:#0F766E;}
.cvlab-gallery-badge.detector{background:#FEF3C7;color:#92400E;}
.cvlab-gallery-foot input{flex:1;min-width:0;border:1px solid #D6CFC0;border-radius:8px;padding:8px 10px;background:#fff;color:#1F2937;font:13px "Segoe UI",Inter,system-ui,sans-serif;}
`;
  document.head.appendChild(style);
}

/**
 * Browse dialog for images: shows every folder of pictures packaged in
 * `public/sample_image` (Leaf, Rice, X-ray, …) *and* lets the student upload a
 * photo from their own computer.
 */
function openImageGallery(field: Blockly.FieldDropdown) {
  if (document.querySelector('.cvlab-gallery')) return;
  ensureGalleryStyles();

  const backdrop = document.createElement('div');
  backdrop.className = 'cvlab-gallery';
  const card = document.createElement('div');
  card.className = 'cvlab-gallery-card';

  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
  };

  const pick = async (sample: { id: string; name: string; url: string }) => {
    rememberRecentSample(sample.id);
    field.setOptions(imageOptions());
    field.setValue(sample.id);
    close();
    try {
      const image = await loadImageElement(sample.url);
      stage.setImage(image, sample.name);
    } catch {
      /* the picture will still load on Run */
    }
  };

  const head = document.createElement('div');
  head.className = 'cvlab-gallery-head';
  const title = document.createElement('h3');
  title.textContent = 'Choose an image';
  const hint = document.createElement('p');
  hint.textContent = 'Your sample images, or a photo from this computer.';
  head.append(title, hint);

  const body = document.createElement('div');
  body.className = 'cvlab-gallery-body';
  const loading = document.createElement('div');
  loading.className = 'cvlab-gallery-group';
  loading.textContent = 'Loading images…';
  body.appendChild(loading);

  const foot = document.createElement('div');
  foot.className = 'cvlab-gallery-foot';
  const browseBtn = document.createElement('button');
  browseBtn.type = 'button';
  browseBtn.className = 'cvlab-gallery-btn primary';
  browseBtn.textContent = 'Browse from computer';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'cvlab-gallery-btn ghost';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', close);
  browseBtn.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,.tif,.tiff,.fits,.fit,.geo.tif,.geotiff';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      void (async () => {
        const sample = await Promise.resolve(addImageUpload(file) as any);
        field.setOptions(imageOptions());
        field.setValue(sample.id);
        void pick(sample);
      })();
    };
    input.click();
  });
  foot.append(browseBtn, cancel);
  card.append(head, body, foot);
  backdrop.appendChild(card);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(backdrop);

  void loadGallerySamples().then((gallery) => {
    loading.remove();
    if (!backdrop.isConnected) return;
    const groups = new Map();
    for (const sample of gallery) {
      if (isVideoUrl(sample.url)) continue;
      const group = sample.group || 'Images';
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(sample);
    }
    for (const [group, samples] of groups) {
      const heading = document.createElement('div');
      heading.className = 'cvlab-gallery-group';
      heading.textContent = group;
      const grid = document.createElement('div');
      grid.className = 'cvlab-gallery-grid';
      for (const sample of samples) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cvlab-gallery-item';
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.alt = sample.name;
        img.src = encodeURI(sample.url);
        const label = document.createElement('span');
        label.textContent = sample.name;
        button.append(img, label);
        button.addEventListener('click', () => {
          void pick(sample);
        });
        grid.appendChild(button);
      }
      body.append(heading, grid);
    }
  });
}

function openModelGallery(kind: ModelKind, apply: (url: string) => void) {
  if (document.querySelector('.cvlab-gallery')) return;
  ensureGalleryStyles();

  const backdrop = document.createElement('div');
  backdrop.className = 'cvlab-gallery';
  const card = document.createElement('div');
  card.className = 'cvlab-gallery-card';

  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
  };

  const pick = (url: string) => {
    apply(url);
    close();
  };

  const head = document.createElement('div');
  head.className = 'cvlab-gallery-head';
  const title = document.createElement('h3');
  title.textContent =
    kind === 'classifier' ? 'Choose a classifier model' : 'Choose a detector model';
  const hint = document.createElement('p');
  hint.textContent =
    'Packaged models in public/models. You can also paste a Teachable Machine link or upload downloaded model files.';
  head.append(title, hint);

  const body = document.createElement('div');
  body.className = 'cvlab-gallery-body';
  const loading = document.createElement('div');
  loading.className = 'cvlab-gallery-group';
  loading.textContent = 'Loading models...';
  body.appendChild(loading);

  const foot = document.createElement('div');
  foot.className = 'cvlab-gallery-foot';
  const input = document.createElement('input');
  input.type = 'url';
  input.spellcheck = false;
  input.placeholder = 'Paste a model.json or Teachable Machine link...';
  const useUrl = document.createElement('button');
  useUrl.type = 'button';
  useUrl.className = 'cvlab-gallery-btn primary';
  useUrl.textContent = 'Use this URL';
  const saveLocal = document.createElement('button');
  saveLocal.type = 'button';
  saveLocal.className = 'cvlab-gallery-btn';
  saveLocal.textContent = 'Save to public/models';
  const uploadFiles = document.createElement('button');
  uploadFiles.type = 'button';
  uploadFiles.className = 'cvlab-gallery-btn ghost';
  uploadFiles.textContent = 'Upload model files';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'cvlab-gallery-btn ghost';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', close);
  const status = document.createElement('div');
  status.className = 'cvlab-gallery-group';
  status.style.margin = '8px 0 0';
  status.style.textTransform = 'none';
  status.style.letterSpacing = 'normal';

  const setStatus = (msg: string, isError = false) => {
    status.textContent = msg;
    status.style.color = isError ? '#b91c1c' : '#6B7280';
  };

  const refresh = async () => {
    body.innerHTML = '';
    const loading2 = document.createElement('div');
    loading2.className = 'cvlab-gallery-group';
    loading2.textContent = 'Loading models...';
    body.appendChild(loading2);
    const gallery = await loadModelGallery();
    loading2.remove();
    if (!backdrop.isConnected) return;
    const items = gallery.filter((model) => model.kind === kind);
    const heading = document.createElement('div');
    heading.className = 'cvlab-gallery-group';
    heading.textContent =
      (kind === 'classifier' ? 'Classifiers' : 'Detectors') + ' � ' + items.length;
    if (!items.length) {
      const empty = document.createElement('p');
      empty.textContent =
        'No local models in public/models yet. Paste a URL, save a TM link, or upload model files.';
      body.append(heading, empty);
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'cvlab-gallery-grid';
    for (const model of items) {
      const row = document.createElement('div');
      row.className = 'cvlab-gallery-model';
      row.style.position = 'relative';
      const button = document.createElement('button');
      button.type = 'button';
      button.style.all = 'unset';
      button.style.cursor = 'pointer';
      button.style.display = 'flex';
      button.style.flexDirection = 'column';
      button.style.gap = '4px';
      button.title = model.url;
      const name = document.createElement('strong');
      name.textContent = model.name;
      const classes = document.createElement('small');
      classes.textContent = model.labelCount ? model.labelCount + ' classes' : 'Model';
      const badge = document.createElement('span');
      badge.className = 'cvlab-gallery-badge' + (kind === 'detector' ? ' detector' : '');
      badge.textContent = kind === 'classifier' ? 'Classifier' : 'Detector';
      button.append(name, classes);
      if (model.labels.length) {
        const preview = document.createElement('small');
        preview.textContent =
          model.labels.slice(0, 3).join(' � ') + (model.labels.length > 3 ? ' ...' : '');
        button.appendChild(preview);
      }
      button.appendChild(badge);
      button.addEventListener('click', () => pick(model.url));
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Delete';
      del.className = 'cvlab-gallery-btn ghost';
      del.style.marginTop = '8px';
      del.style.padding = '4px 8px';
      del.style.fontSize = '11px';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm('Delete local model "' + model.name + '" from public/models?')) return;
        setStatus('Deleting ' + model.name + '...');
        try {
          const res = await fetch('/__cvlab/models/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ folder: model.id }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Delete failed');
          setStatus('Deleted ' + model.name + '.');
          await refresh();
        } catch (err) {
          setStatus(
            (err instanceof Error ? err.message : 'Delete failed') + ' (run with npm run dev).',
            true,
          );
        }
      });
      row.append(button, del);
      grid.appendChild(row);
    }
    body.append(heading, grid);
  };

  const normalizeBase = (url: string) => {
    let base = url.trim();
    if (base.endsWith('model.json')) base = base.slice(0, -'model.json'.length);
    if (!base.endsWith('/')) base += '/';
    return base;
  };

  const fetchAsBase64 = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Could not download ' + url);
    const buf = await res.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buf);
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk)
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    return btoa(binary);
  };

  const importFromUrl = async (url: string) => {
    const base = normalizeBase(url);
    setStatus('Downloading model files from link...');
    const modelRes = await fetch(base + 'model.json');
    if (!modelRes.ok) throw new Error('Could not fetch model.json from that link.');
    const modelJson = await modelRes.json();
    let metadata: any = {};
    try {
      const m = await fetch(base + 'metadata.json');
      if (m.ok) metadata = await m.json();
    } catch {
      /* metadata optional */
    }
    const names = new Set<string>(['model.json', 'metadata.json']);
    const manifest = Array.isArray(modelJson && modelJson.weightsManifest)
      ? modelJson.weightsManifest
      : [];
    for (const group of manifest as any[]) {
      for (const p of (group && group.paths) || []) names.add(String(p));
    }
    if (![...names].some((n) => n.endsWith('.bin'))) names.add('weights.bin');
    const files: Array<{ name: string; data: string }> = [];
    files.push({
      name: 'model.json',
      data: btoa(unescape(encodeURIComponent(JSON.stringify(modelJson)))),
    });
    if (Object.keys(metadata).length) {
      files.push({
        name: 'metadata.json',
        data: btoa(unescape(encodeURIComponent(JSON.stringify(metadata)))),
      });
    }
    for (const name of names) {
      if (name === 'model.json' || name === 'metadata.json') continue;
      try {
        files.push({ name, data: await fetchAsBase64(base + name) });
      } catch {
        /* skip */
      }
    }
    if (!files.some((f) => f.name.endsWith('.bin')))
      throw new Error('Could not download model weights (.bin). Check the link.');
    const suggested =
      (
        (metadata && metadata.modelName) ||
        base.split('/').filter(Boolean).slice(-2, -1)[0] ||
        'teachable-model'
      )
        .toString()
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'teachable-model';
    const folder = (prompt('Folder name to save inside public/models:', suggested) || '').trim();
    if (!folder) {
      setStatus('Save cancelled.');
      return;
    }
    setStatus('Saving ' + folder + ' to public/models...');
    const res = await fetch('/__cvlab/models/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, kind, files }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Save failed');
    setStatus('Saved to public/models/' + data.entry.folder + '. You can select it now.');
    await refresh();
  };

  const importFromFiles = async (fileList: FileList | null) => {
    const filesArr = Array.from(fileList || []);
    if (!filesArr.length) return;
    const suggested =
      (filesArr[0].webkitRelativePath && filesArr[0].webkitRelativePath.split('/')[0]) ||
      'my-model';
    const folder = (prompt('Folder name to save inside public/models:', suggested) || '').trim();
    if (!folder) {
      setStatus('Save cancelled.');
      return;
    }
    setStatus('Uploading ' + filesArr.length + ' file(s)...');
    const files: Array<{ name: string; data: string }> = [];
    for (const file of filesArr) {
      const buf = await file.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buf);
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk)
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      files.push({ name: file.name, data: btoa(binary) });
    }
    const res = await fetch('/__cvlab/models/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder, kind, files }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'Upload failed');
    setStatus('Saved to public/models/' + data.entry.folder + '.');
    await refresh();
  };

  const submit = () => {
    const url = input.value.trim();
    if (!url) {
      input.focus();
      return;
    }
    pick(url);
  };
  useUrl.addEventListener('click', submit);
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    submit();
  });
  saveLocal.addEventListener('click', () => {
    const url = input.value.trim();
    if (!url) {
      setStatus('Paste a Teachable Machine model link first.', true);
      input.focus();
      return;
    }
    void importFromUrl(url).catch((err) =>
      setStatus(
        (err instanceof Error ? err.message : 'Save failed') + ' (run with npm run dev).',
        true,
      ),
    );
  });
  uploadFiles.addEventListener('click', () => {
    const picker = document.createElement('input');
    picker.type = 'file';
    picker.multiple = true;
    picker.accept = '.json,.bin';
    picker.onchange = () => {
      void importFromFiles(picker.files).catch((err) =>
        setStatus(
          (err instanceof Error ? err.message : 'Upload failed') + ' (run with npm run dev).',
          true,
        ),
      );
    };
    picker.click();
  });

  foot.append(input, useUrl, saveLocal, uploadFiles, cancel);
  card.append(head, body, status, foot);
  backdrop.appendChild(card);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(backdrop);

  void refresh();
}
/** `model load` Browse: only classifiers. */
function attachModelPicker(field: Blockly.FieldDropdown) {
  field.setValidator((newValue) => {
    if (newValue !== '__browse__') return newValue;

    // Never open a dialog while a block is being created or a project is
    // loading: wait until the student actually picks "Browse…".
    const activation = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
    if (activation && !activation.isActive) return field.getValue();

    openModelGallery('classifier', (url) => applyModelUrl(field, 'classifier', url));
    return field.getValue();
  });
}

/** `object load` Browse: only detectors; fills the URL and switches KIND. */
function attachDetectorPicker(browse: Blockly.FieldDropdown, urlField: Blockly.FieldTextInput) {
  browse.setValidator((newValue) => {
    if (newValue === '__none__') return newValue;

    if (newValue !== '__browse__') {
      // A detector picked straight from the menu.
      rememberCustomModel(newValue, 'detector');
      browse.getSourceBlock()?.getField('KIND')?.setValue('tfjs');
      urlField.setValue(newValue);
      return '__none__';
    }

    const activation = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
    if (activation && !activation.isActive) return browse.getValue();

    openModelGallery('detector', (url) => {
      browse.getSourceBlock()?.getField('KIND')?.setValue('tfjs');
      urlField.setValue(url);
      browse.setValue('__none__');
    });
    return browse.getValue();
  });
}

function openVideoGallery(field: Blockly.FieldDropdown) {
  if (document.querySelector('.cvlab-gallery')) return;
  ensureGalleryStyles();
  const backdrop = document.createElement('div');
  backdrop.className = 'cvlab-gallery';
  const card = document.createElement('div');
  card.className = 'cvlab-gallery-card';
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
  };
  const pick = (sample: { id: string; name: string; url: string }) => {
    field.setOptions(videoOptions());
    field.setValue(sample.id);
    close();
  };
  const head = document.createElement('div');
  head.className = 'cvlab-gallery-head';
  const title = document.createElement('h3');
  title.textContent = 'Choose a video';
  const hint = document.createElement('p');
  hint.textContent = 'Packaged videos or a video from this computer.';
  head.append(title, hint);
  const body = document.createElement('div');
  body.className = 'cvlab-gallery-body';
  const loading = document.createElement('div');
  loading.className = 'cvlab-gallery-group';
  loading.textContent = 'Loading videos...';
  body.appendChild(loading);
  const foot = document.createElement('div');
  foot.className = 'cvlab-gallery-foot';
  const browseBtn = document.createElement('button');
  browseBtn.type = 'button';
  browseBtn.className = 'cvlab-gallery-btn primary';
  browseBtn.textContent = 'Browse from computer';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'cvlab-gallery-btn ghost';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', close);
  browseBtn.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const clip = addVideoUpload(file);
      field.setOptions(videoOptions());
      field.setValue(clip.id);
      close();
    };
    input.click();
  });
  foot.append(browseBtn, cancel);
  card.append(head, body, foot);
  backdrop.appendChild(card);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(backdrop);
  void loadGallerySamples().then((gallery) => {
    loading.remove();
    if (!backdrop.isConnected) return;
    const videos = gallery.filter((s) => isVideoUrl(s.url));
    const heading = document.createElement('div');
    heading.className = 'cvlab-gallery-group';
    heading.textContent = 'Videos � ' + videos.length;
    const grid = document.createElement('div');
    grid.className = 'cvlab-gallery-grid';
    for (const sample of videos) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cvlab-gallery-item';
      const label = document.createElement('span');
      label.textContent = sample.name;
      button.appendChild(label);
      button.addEventListener('click', () => pick(sample));
      grid.appendChild(button);
    }
    body.append(heading, grid);
  });
}

function attachFilePicker(field: Blockly.FieldDropdown, kind: 'image' | 'video') {
  field.setValidator((newValue) => {
    if (newValue !== '__browse__') return newValue;

    // Never open a dialog while a block is being created or a project is
    // loading: wait until the student actually picks "Browse…".
    const activation = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
    if (activation && !activation.isActive) return field.getValue();

    if (kind === 'image') {
      openImageGallery(field);
      return field.getValue();
    }

    if (kind === 'video') {
      openVideoGallery(field);
      return field.getValue();
    }

    // Fallback: open computer file picker for video
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const clip = addVideoUpload(file);
      field.setOptions(videoOptions());
      field.setValue(clip.id);
    };
    input.click();
    return field.getValue();
  });
}

/* ------------------------------------------------------------------ */
/* Static blocks                                                       */
/* ------------------------------------------------------------------ */

const staticBlocks: object[] = [
  {
    type: 'event_when_start',
    message0: 'when ▶ clicked',
    nextStatement: null,
    hat: 'cap',
    style: 'events_style',
    tooltip: 'Runs the blocks underneath when you press Run.',
  },
  {
    type: 'control_wait',
    message0: 'wait %1 seconds',
    args0: [{ type: 'field_number', name: 'SECONDS', value: 1, min: 0.1, max: 60, precision: 0.1 }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Pause the pipeline for a moment.',
  },
  {
    type: 'control_repeat',
    message0: 'repeat %1',
    args0: [{ type: 'field_number', name: 'TIMES', value: 10, min: 1, max: 1000, precision: 1 }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Run the blocks inside this loop a fixed number of times.',
  },
  {
    type: 'control_forever',
    message0: 'forever',
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Keep running the blocks inside until you press Stop.',
  },
  {
    type: 'control_if',
    message0: 'if %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Run the blocks inside only when the test is true.',
  },
  {
    type: 'control_if_else',
    message0: 'if %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    message2: 'else',
    message3: '%1',
    args3: [{ type: 'input_statement', name: 'ELSE' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Choose between two sets of blocks.',
  },
  {
    type: 'control_wait_until',
    message0: 'wait until %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Hold the pipeline until the test becomes true.',
  },
  {
    type: 'control_repeat_until',
    message0: 'repeat until %1',
    args0: [{ type: 'field_dropdown', name: 'COND', options: CONDITIONS }],
    message1: '%1',
    args1: [{ type: 'input_statement', name: 'DO' }],
    previousStatement: null,
    nextStatement: null,
    style: 'control_style',
    tooltip: 'Keep looping until the test becomes true.',
  },
  {
    type: 'control_stop_all',
    message0: 'stop all',
    previousStatement: null,
    style: 'control_style',
    tooltip: 'Stop the whole pipeline right here.',
  },
  {
    type: 'image_rgb',
    message0: 'set RGB  R %1  G %2  B %3',
    args0: [
      { type: 'field_number', name: 'R', value: 100, min: 0, max: 200, precision: 1 },
      { type: 'field_number', name: 'G', value: 100, min: 0, max: 200, precision: 1 },
      { type: 'field_number', name: 'B', value: 100, min: 0, max: 200, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Scale the red, green and blue channels. 100% leaves the colour unchanged.',
  },
  {
    type: 'image_grayscale',
    message0: 'grayscale %1',
    args0: [
      {
        type: 'field_dropdown',
        name: 'METHOD',
        options: [
          ['luminosity', 'luminosity'],
          ['average', 'average'],
          ['lightness', 'lightness'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Convert the picture to shades of grey.',
  },
  {
    type: 'image_brightness_contrast',
    message0: 'brightness %1 contrast %2',
    args0: [
      { type: 'field_number', name: 'BRIGHTNESS', value: 0, min: -100, max: 100, precision: 1 },
      { type: 'field_number', name: 'CONTRAST', value: 0, min: -100, max: 100, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Adjust brightness and contrast of the image.',
  },
  {
    type: 'image_hsv',
    message0: 'HSV adjust  H %1  S %2 %  V %3 %',
    args0: [
      { type: 'field_number', name: 'H', value: 0, min: -180, max: 180, precision: 1 },
      { type: 'field_number', name: 'S', value: 100, min: 0, max: 200, precision: 1 },
      { type: 'field_number', name: 'V', value: 100, min: 0, max: 200, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Adjust Hue (shift), Saturation %, and Value/Brightness % in HSV color space.',
  },
  {
    type: 'image_lab',
    message0: 'LAB adjust  L %1  A %2  B %3',
    args0: [
      { type: 'field_number', name: 'L', value: 0, min: -100, max: 100, precision: 1 },
      { type: 'field_number', name: 'A', value: 0, min: -128, max: 128, precision: 1 },
      { type: 'field_number', name: 'B', value: 0, min: -128, max: 128, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Adjust Lightness (L) and color axes (A,B) in LAB color space.',
  },
  {
    type: 'image_false_color',
    message0: 'false color  R<- %1  G<- %2  B<- %3',
    args0: [
      {
        type: 'field_dropdown',
        name: 'R',
        options: [
          ['R', 'r'],
          ['G', 'g'],
          ['B', 'b'],
        ],
      },
      {
        type: 'field_dropdown',
        name: 'G',
        options: [
          ['R', 'r'],
          ['G', 'g'],
          ['B', 'b'],
        ],
      },
      {
        type: 'field_dropdown',
        name: 'B',
        options: [
          ['R', 'r'],
          ['G', 'g'],
          ['B', 'b'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Map source channels to RGB for false-color/band-combine visualization.',
  },
  {
    type: 'image_compare',
    message0: 'compare before/after split %1 %',
    args0: [{ type: 'field_number', name: 'SPLIT', value: 50, min: 0, max: 100, precision: 1 }],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Show original on left and processed image on right at split percentage.',
  },
  {
    type: 'image_profile',
    message0: 'profile line x1 %1 y1 %2 x2 %3 y2 %4',
    args0: [
      { type: 'field_number', name: 'X1', value: 0, min: 0, max: 10000, precision: 1 },
      { type: 'field_number', name: 'Y1', value: 0, min: 0, max: 10000, precision: 1 },
      { type: 'field_number', name: 'X2', value: 100, min: 0, max: 10000, precision: 1 },
      { type: 'field_number', name: 'Y2', value: 100, min: 0, max: 10000, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Draw a profile line and overlay luminance intensity plot.',
  },
  {
    type: 'image_threshold',
    message0: 'threshold at %1 %2',
    args0: [
      { type: 'field_number', name: 'LEVEL', value: 128, min: 0, max: 255, precision: 1 },
      {
        type: 'field_dropdown',
        name: 'METHOD',
        options: [
          ['binary', 'binary'],
          ['otsu', 'otsu'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Turn the picture black and white at a brightness level.',
  },
  {
    type: 'image_histogram',
    message0: 'histogram %1',
    args0: [
      {
        type: 'field_dropdown',
        name: 'MODE',
        options: [
          ['equalize', 'equalize'],
          ['show', 'show'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Equalize luminance histogram to improve contrast, or show histogram overlay.',
  },
  {
    type: 'image_hist_equalize',
    message0: 'histogram equalization',
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Improve contrast by equalizing the image luminance histogram.',
  },
  {
    type: 'image_histogram_view',
    message0: 'show histogram',
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Draw a luminance histogram overlay on the image.',
  },
  {
    type: 'image_edge',
    message0: 'edge detect %1 threshold1 %2 threshold2 %3',
    args0: [
      {
        type: 'field_dropdown',
        name: 'KERNEL',
        options: [
          ['sobel', 'sobel'],
          ['prewitt', 'prewitt'],
          ['laplacian', 'laplacian'],
          ['canny', 'canny'],
        ],
      },
      { type: 'field_number', name: 'T1', value: 50, min: 0, max: 255, precision: 1 },
      { type: 'field_number', name: 'T2', value: 150, min: 0, max: 255, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip:
      'Highlight edges. Sobel/Prewitt/Laplacian use gradient kernels; Canny uses threshold1/threshold2 for edge linking.',
  },
  {
    type: 'image_invert',
    message0: 'Invert',
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Flip every colour to its opposite (negative).',
  },
  {
    type: 'image_transparent',
    message0: 'make transparent %1 %2',
    args0: [
      { type: 'field_number', name: 'LEVEL', value: 60, min: 0, max: 255, precision: 1 },
      {
        type: 'field_dropdown',
        name: 'MODE',
        options: [
          ['below', 'below'],
          ['above', 'above'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'image_style',
    tooltip: 'Make pixels below (or above) a brightness level transparent.',
  },
  {
    type: 'seg_chroma_key',
    message0: 'chroma key  R %1  G %2  B %3  tol %4',
    args0: [
      { type: 'field_number', name: 'R', value: 0, min: 0, max: 255, precision: 1 },
      { type: 'field_number', name: 'G', value: 255, min: 0, max: 255, precision: 1 },
      { type: 'field_number', name: 'B', value: 0, min: 0, max: 255, precision: 1 },
      { type: 'field_number', name: 'TOL', value: 30, min: 0, max: 100, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Remove pixels matching a colour within tolerance (green screen).',
  },
  {
    type: 'seg_blur',
    message0: 'blur %1 size %2',
    args0: [
      {
        type: 'field_dropdown',
        name: 'TYPE',
        options: [
          ['gaussian', 'gaussian'],
          ['box', 'box'],
        ],
      },
      {
        type: 'field_dropdown',
        name: 'SIZE',
        options: [
          ['3', '3'],
          ['5', '5'],
          ['7', '7'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Soften the image with a blur kernel.',
  },
  {
    type: 'seg_erode',
    message0: 'erode  iters %1  size %2',
    args0: [
      { type: 'field_number', name: 'ITERS', value: 1, min: 1, max: 5, precision: 1 },
      {
        type: 'field_dropdown',
        name: 'SIZE',
        options: [
          ['3', '3'],
          ['5', '5'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Shrink foreground regions — remove small background noise.',
  },
  {
    type: 'seg_dilate',
    message0: 'dilate  iters %1  size %2',
    args0: [
      { type: 'field_number', name: 'ITERS', value: 1, min: 1, max: 5, precision: 1 },
      {
        type: 'field_dropdown',
        name: 'SIZE',
        options: [
          ['3', '3'],
          ['5', '5'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Expand foreground regions — fill gaps in the mask.',
  },
  {
    type: 'seg_contour',
    message0: 'contour detect  min area %1',
    args0: [
      { type: 'field_number', name: 'MINAREA', value: 100, min: 0, max: 10000, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Highlight the outlines of foreground objects.',
  },
  {
    type: 'seg_alpha',
    message0: 'alpha %1  value %2',
    args0: [
      {
        type: 'field_dropdown',
        name: 'MODE',
        options: [
          ['set', 'set'],
          ['clear', 'clear'],
        ],
      },
      { type: 'field_number', name: 'VAL', value: 128, min: 0, max: 255, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Set or clear the alpha (transparency) channel.',
  },
  {
    type: 'seg_color_mask',
    message0: 'color mask %1  tolerance %2',
    args0: [
      {
        type: 'field_dropdown',
        name: 'COLOR',
        options: [
          ['green', 'green'],
          ['red', 'red'],
          ['blue', 'blue'],
          ['yellow', 'yellow'],
        ],
      },
      { type: 'field_number', name: 'TOL', value: 35, min: 1, max: 120, precision: 1 },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Keep only pixels matching the selected color (HSV). Others become transparent.',
  },
  {
    type: 'seg_morphology',
    message0: 'morphology %1  iters %2  size %3',
    args0: [
      {
        type: 'field_dropdown',
        name: 'OP',
        options: [
          ['open (remove noise)', 'open'],
          ['close (fill gaps)', 'close'],
        ],
      },
      { type: 'field_number', name: 'ITERS', value: 1, min: 1, max: 5, precision: 1 },
      {
        type: 'field_dropdown',
        name: 'SIZE',
        options: [
          ['3', '3'],
          ['5', '5'],
        ],
      },
    ],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Open = erode then dilate (remove noise). Close = dilate then erode (fill gaps).',
  },
  {
    type: 'seg_remove_small',
    message0: 'remove small regions  min area % %1',
    args0: [{ type: 'field_number', name: 'MIN', value: 0.2, min: 0, max: 20, precision: 0.05 }],
    previousStatement: null,
    nextStatement: null,
    style: 'segmentation_style',
    tooltip: 'Remove small foreground regions/blobs smaller than this percent of the image.',
  },
];

Blockly.common.defineBlocksWithJsonArray(staticBlocks);

/* ------------------------------------------------------------------ */
/* Human Body blocks                                                   */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  hb_analyze_pose: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('analyze pose');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Analyze the current image for human pose detection.');
    },
  },
  hb_pose_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('# people');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Number of people detected in the image.');
    },
  },
  hb_pose_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('pose x of')
        .appendField(
          new Blockly.FieldDropdown(
            POSE_LANDMARKS.map((name) => [POSE_LANDMARK_LABELS[name], name]),
          ),
          'LANDMARK',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of a body landmark.');
    },
  },
  hb_pose_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('pose y of')
        .appendField(
          new Blockly.FieldDropdown(
            POSE_LANDMARKS.map((name) => [POSE_LANDMARK_LABELS[name], name]),
          ),
          'LANDMARK',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of a body landmark.');
    },
  },
  hb_pose_detected: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('is')
        .appendField(
          new Blockly.FieldDropdown(
            POSE_LANDMARKS.map((name) => [POSE_LANDMARK_LABELS[name], name]),
          ),
          'LANDMARK',
        )
        .appendField('detected?');
      this.setOutput(true, 'Boolean');
      this.setStyle('humanbody_style');
      this.setTooltip('Whether a body landmark is detected.');
    },
  },
  hb_pose_lying: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('lying down?');
      this.setOutput(true, 'Boolean');
      this.setStyle('humanbody_style');
      this.setTooltip(
        'True when the body is horizontal — shoulders and hips on the same level. Useful for fall alarms.',
      );
    },
  },
  hb_analyze_hand: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('analyze hand');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Analyze the current image for hand detection.');
    },
  },
  hb_hand_detected: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('is hand detected?');
      this.setOutput(true, 'Boolean');
      this.setStyle('humanbody_style');
      this.setTooltip('Whether a hand is detected in the image.');
    },
  },
  hb_hand_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('hand x of')
        .appendField(
          new Blockly.FieldDropdown(HAND_FINGERS.map((name) => [HAND_FINGER_LABELS[name], name])),
          'FINGER',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of a hand landmark.');
    },
  },
  hb_hand_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('hand y of')
        .appendField(
          new Blockly.FieldDropdown(HAND_FINGERS.map((name) => [HAND_FINGER_LABELS[name], name])),
          'FINGER',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of a hand landmark.');
    },
  },
  hb_finger_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('finger count');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Number of fingers held up.');
    },
  },
  hb_hand_sign: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('hand sign');
      this.setOutput(true, 'String');
      this.setStyle('humanbody_style');
      this.setTooltip('Detected hand gesture (fist, peace, open, etc.).');
    },
  },

  hb_analyze_face: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('analyze face');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip(
        'Detect faces and face points (eyes, nose, mouth) from the current image/camera frame.',
      );
    },
  },
  hb_face_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('# faces');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Number of faces detected.');
    },
  },
  hb_face_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face x');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of the first detected face box.');
    },
  },
  hb_face_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face y');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of the first detected face box.');
    },
  },
  hb_face_w: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face width');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Width of the first detected face box.');
    },
  },
  hb_face_h: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face height');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Height of the first detected face box.');
    },
  },
  hb_face_point_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('face point x of')
        .appendField(
          new Blockly.FieldDropdown(
            FACE_POINTS.map((name) => [FACE_POINT_LABELS[name] || name, name]),
          ),
          'POINT',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('X position of a face point (eye, nose, mouth, etc.).');
    },
  },
  hb_face_point_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('face point y of')
        .appendField(
          new Blockly.FieldDropdown(
            FACE_POINTS.map((name) => [FACE_POINT_LABELS[name] || name, name]),
          ),
          'POINT',
        );
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('Y position of a face point (eye, nose, mouth, etc.).');
    },
  },
  hb_face_remember: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('remember face');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Remember the first detected face for later comparison.');
    },
  },
  hb_face_clear_memory: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear remembered face');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Forget the remembered face.');
    },
  },
  hb_face_is_same: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('is same face?');
      this.setOutput(true, 'Boolean');
      this.setStyle('humanbody_style');
      this.setTooltip('True when the detected face matches the remembered face.');
    },
  },
  hb_face_match: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('face match score');
      this.setOutput(true, 'Number');
      this.setStyle('humanbody_style');
      this.setTooltip('How similar the detected face is to the remembered face (0 to 1).');
    },
  },

  /* Common human / vision blocks: one analyze, one value reader, one point. */
  hb_analyze: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('analyze')
        .appendField(
          new Blockly.FieldDropdown([
            ['pose', 'pose'],
            ['hand', 'hand'],
            ['face', 'face'],
          ]),
          'MODE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Detect a pose, a hand or faces in the current picture or camera frame.');
    },
  },
  hb_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('human')
        .appendField(
          new Blockly.FieldDropdown([
            ['# people', 'people'],
            ['lying down?', 'lying'],
            ['hand found?', 'hand_found'],
            ['finger count', 'fingers'],
            ['hand sign', 'sign'],
            ['face count', 'faces'],
            ['face x', 'face_x'],
            ['face y', 'face_y'],
            ['face width', 'face_w'],
            ['face height', 'face_h'],
            ['same face?', 'same_face'],
            ['face match', 'face_match'],
          ]),
          'PROP',
        );
      this.setOutput(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip(
        'Read a human result: people / face counts, lying-down check, hand sign, finger count or face box values.',
      );
    },
  },
  hb_point: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('point')
        .appendField(
          new Blockly.FieldDropdown([
            ['x', 'x'],
            ['y', 'y'],
            ['detected?', 'detected'],
          ]),
          'PROP',
        )
        .appendField('of')
        .appendField(new Blockly.FieldDropdown(POINT_TARGETS), 'TARGET');
      this.setOutput(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip(
        'Position of a pose, hand or face point — or whether that point was detected.',
      );
    },
  },

  /* Value-input control blocks — let reporter / boolean blocks plug in */
  control_if_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('COND').setCheck('Boolean').appendField('if');
      this.appendStatementInput('DO').appendField('do');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Run the blocks inside only when the connected value is true.');
    },
  },
  control_if_else_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('COND').setCheck('Boolean').appendField('if');
      this.appendStatementInput('DO').appendField('do');
      this.appendStatementInput('ELSE').appendField('else');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Choose between two sets of blocks using a connected value.');
      shadowCondition(this, 'COND');
    },
  },
  control_wait_until_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('COND').setCheck('Boolean').appendField('wait until');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Pause here until the connected condition becomes true.');
      shadowCondition(this, 'COND');
    },
  },
  control_repeat_until_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('COND').setCheck('Boolean').appendField('repeat until');
      this.appendStatementInput('DO').appendField('do');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Keep running the blocks inside until the connected condition is true.');
      shadowCondition(this, 'COND');
    },
  },
  log_value: {
    init(this: Blockly.Block) {
      this.appendValueInput('VALUE').appendField('log value');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('control_style');
      this.setTooltip('Write the connected value to the Run log.');
    },
  },

  logic_and: {
    init(this: Blockly.Block) {
      this.appendValueInput('A').setCheck('Boolean');
      this.appendValueInput('B').setCheck('Boolean').appendField('and');
      this.setOutput(true, 'Boolean');
      this.setInputsInline(true);
      this.setStyle('control_style');
      this.setTooltip('True when both conditions are true. Nest to check 3 or more conditions.');
    },
  },
  logic_or: {
    init(this: Blockly.Block) {
      this.appendValueInput('A').setCheck('Boolean');
      this.appendValueInput('B').setCheck('Boolean').appendField('or');
      this.setOutput(true, 'Boolean');
      this.setInputsInline(true);
      this.setStyle('control_style');
      this.setTooltip('True when any one condition is true. Nest to check 3 or more conditions.');
    },
  },
  logic_not: {
    init(this: Blockly.Block) {
      this.appendValueInput('BOOL').setCheck('Boolean').appendField('not');
      this.setOutput(true, 'Boolean');
      this.setInputsInline(true);
      this.setStyle('control_style');
      this.setTooltip('True when the condition is false.');
    },
  },
  logic_condition: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('condition')
        .appendField(
          new Blockly.FieldDropdown([
            ['image is loaded', 'image_loaded'],
            ['timer > 3 s', 'timer3'],
            ['always', 'always'],
            ['never', 'never'],
          ]),
          'COND',
        );
      this.setOutput(true, 'Boolean');
      this.setStyle('control_style');
      this.setTooltip(
        'A ready-made condition for the unified if / wait until blocks. Plug a comparison block over it for custom tests.',
      );
    },
  },
  logic_compare: {
    init(this: Blockly.Block) {
      this.appendValueInput('A');
      this.appendValueInput('B').appendField(
        new Blockly.FieldDropdown([
          ['=', 'EQ'],
          ['≠', 'NEQ'],
          ['>', 'GT'],
          ['>=', 'GTE'],
          ['<', 'LT'],
          ['<=', 'LTE'],
        ]),
        'OP',
      );
      this.setInputsInline(true);
      this.setOutput(true, 'Boolean');
      this.setStyle('control_style');
      this.setTooltip(
        'Compare two values (numbers or text). Connect the result to an if / if-else block.',
      );
      shadowNumber(this, 'A', 0);
      shadowNumber(this, 'B', 0);
    },
  },

  /* Display blocks - draw results onto the preview stage */
  display_text: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('"')
        .appendField(new Blockly.FieldTextInput(''), 'TEXT')
        .appendField('"');
      this.setOutput(true, 'String');
      this.setStyle('display_style');
      this.setTooltip('Type any text to show or join with values.');
    },
  },
  display_measure: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('measure')
        .appendField(
          new Blockly.FieldDropdown([
            ['distance', 'distance'],
            ['angle', 'angle'],
            ['circle area', 'circle'],
          ]),
          'MODE',
        )
        .appendField('x1')
        .appendField(new Blockly.FieldNumber(0, 0, 100000, 1), 'X1')
        .appendField('y1')
        .appendField(new Blockly.FieldNumber(0, 0, 100000, 1), 'Y1')
        .appendField('x2')
        .appendField(new Blockly.FieldNumber(100, 0, 100000, 1), 'X2')
        .appendField('y2')
        .appendField(new Blockly.FieldNumber(0, 0, 100000, 1), 'Y2')
        .appendField('x3')
        .appendField(new Blockly.FieldNumber(100, 0, 100000, 1), 'X3')
        .appendField('y3')
        .appendField(new Blockly.FieldNumber(100, 0, 100000, 1), 'Y3')
        .appendField('px/km')
        .appendField(new Blockly.FieldNumber(1, 0.0001, 100000, 0.1), 'SCALE');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip(
        'Measure distance/angle/circle area in pixels and km (using px/km). Change values to see results.',
      );
    },
  },
  display_measure_objects: {
    init(this: Blockly.Block) {
      const menu = function (this: Blockly.FieldDropdown): [string, string][] {
        const base: [string, string][] = [
          ['picked point 1', '__picked1__'],
          ['picked point 2', '__picked2__'],
          ['any detected', 'any'],
        ];
        const labels = objectLabelOptions().filter(([, v]) => v !== 'any');
        for (const [name, val] of labels)
          if (!base.some((b) => b[1] === val)) base.push([name, val]);
        const current = this.getValue?.();
        if (current && !base.some(([, v]) => v === current)) base.push([current, current]);
        return base;
      };
      this.appendDummyInput()
        .appendField('track distance')
        .appendField(new Blockly.FieldDropdown(menu), 'A')
        .appendField('to')
        .appendField(new Blockly.FieldDropdown(menu), 'B')
        .appendField('px/km')
        .appendField(new Blockly.FieldNumber(1, 0.0001, 100000, 0.1), 'SCALE');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip(
        'Track distance between two picked/detected objects every frame (video/live). Click preview to set picked points.',
      );
    },
  },
  display_value: {
    init(this: any) {
      this.itemCount_ = 1;
      this.sizeValue_ = 'small';
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip(
        'Show value(s) or text on the preview screen. Pick size small / medium / large, and click + to add more values.',
      );
      this.updateShape_();
    },
    mutationToDom(this: any) {
      const container = Blockly.utils.xml.createElement('mutation');
      container.setAttribute('items', String(this.itemCount_ ?? 1));
      container.setAttribute('size', String(this.sizeValue_ ?? 'small'));
      return container;
    },
    domToMutation(this: any, xml: Element) {
      this.itemCount_ = Math.max(1, parseInt(xml.getAttribute('items') || '1', 10) || 1);
      this.updateShape_();
      this.sizeValue_ = xml.getAttribute('size') || 'small';
      this.getField('SIZE')?.setValue(this.sizeValue_);
    },
    saveExtraState(this: any) {
      const size = this.getField('SIZE')?.getValue?.() ?? this.sizeValue_ ?? 'small';
      this.sizeValue_ = size;
      return { itemCount: this.itemCount_ ?? 1, size };
    },
    loadExtraState(this: any, state: any) {
      this.itemCount_ = Math.max(1, Number(state?.itemCount) || 1);
      this.updateShape_();
      this.sizeValue_ = state?.size ?? 'small';
      this.getField('SIZE')?.setValue(this.sizeValue_);
    },
    addItem_(this: any) {
      if ((this.itemCount_ ?? 1) >= 6) return;
      this.itemCount_ = (this.itemCount_ ?? 1) + 1;
      this.updateShape_();
    },
    removeItem_(this: any) {
      if ((this.itemCount_ ?? 1) <= 1) return;
      this.itemCount_ = (this.itemCount_ ?? 1) - 1;
      this.updateShape_();
    },
    updateShape_(this: any) {
      const count = Math.max(1, this.itemCount_ ?? 1);
      // Add missing inputs.
      for (let j = 0; j < count; j++) {
        const name = 'VALUE' + (j === 0 ? '' : j);
        if (!this.getInput(name)) {
          const input = this.appendValueInput(name);
          if (j === 0) input.appendField('show');
        }
      }
      // Remove extra inputs from the end.
      for (let j = count; ; j++) {
        const name = 'VALUE' + (j === 0 ? '' : j);
        if (!this.getInput(name)) break;
        this.removeInput(name);
      }

      // Keep the chosen size when the +/- buttons rebuild this row.
      const currentSize = this.getField('SIZE')?.getValue?.() ?? this.sizeValue_ ?? 'small';
      this.sizeValue_ = currentSize;

      if (this.getInput('ADD_ROW')) this.removeInput('ADD_ROW');
      const add = this.appendDummyInput('ADD_ROW');
      // Text size lives on the same short row as the + / - buttons.
      const sizeField = new Blockly.FieldDropdown(
        [
          ['small', 'small'],
          ['medium', 'medium'],
          ['large', 'large'],
        ],
        (value) => {
          this.sizeValue_ = String(value);
          return String(value);
        },
      );
      sizeField.setValue(currentSize);
      add.appendField('text size').appendField(sizeField, 'SIZE');
      add.appendField(
        new Blockly.FieldImage(
          'data:image/svg+xml;utf8,' +
            encodeURIComponent(
              '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#0f766e"/><path d="M8 4v8M4 8h8" stroke="white" stroke-width="1.8" stroke-linecap="round"/></svg>',
            ),
          16,
          16,
          '+',
          () => this.addItem_(),
        ),
      );
      if (count > 1) {
        add.appendField(
          new Blockly.FieldImage(
            'data:image/svg+xml;utf8,' +
              encodeURIComponent(
                '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#64748b"/><path d="M4 8h8" stroke="white" stroke-width="1.8" stroke-linecap="round"/></svg>',
              ),
            16,
            16,
            '-',
            () => this.removeItem_(),
          ),
        );
      }

      // Keep ADD_ROW at the end.
      if (this.getInput('ADD_ROW')) this.moveInputBefore('ADD_ROW', null);
    },
  },
  hb_show_fingers: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show finger count');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip('Show the number of raised fingers on the preview screen.');
    },
  },
  hb_rock_paper_scissors: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('play rock paper scissors');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('humanbody_style');
      this.setTooltip(
        'Read the hand in front of the camera: fist = rock, two fingers = scissors, open palm = paper. The computer picks a move and the result appears on the preview.',
      );
    },
  },
});

/* ------------------------------------------------------------------ */
/* Media blocks with live file lists                                   */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  media_camera_toggle: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('camera')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip('Turn the camera on (take a photo) or off (clear the preview).');
    },
  },
  media_load_image: {
    init(this: Blockly.Block) {
      const field = new Blockly.FieldDropdown(imageOptions);
      attachFilePicker(field, 'image');
      this.appendDummyInput().appendField('load image').appendField(field, 'SRC');
      // Start on the harmless placeholder: dragging the block in must never
      // open a file dialog or silently pick an old picture.
      field.setValue('__none__');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip(
        'Pick a picture from the dropdown, or choose Browse… to add one from your computer.',
      );
    },
  },
  media_camera: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('camera')
        .appendField(
          new Blockly.FieldDropdown([
            ['snapshot', 'snapshot'],
            ['auto', 'auto'],
          ]),
          'MODE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip(
        'Take one photo from the webcam. Without a webcam a simulated capture is used.',
      );
    },
  },
  media_video: {
    init(this: Blockly.Block) {
      const field = new Blockly.FieldDropdown(videoOptions);
      attachFilePicker(field, 'video');
      this.appendDummyInput()
        .appendField('video')
        .appendField(field, 'SRC')
        .appendField('at')
        .appendField(new Blockly.FieldNumber(24, 1, 60, 1), 'FPS')
        .appendField('fps');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip('Play a video file and send each frame to the preview.');
    },
  },
  media_video_camera: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('video camera')
        .appendField(
          new Blockly.FieldDropdown([
            ['live', 'live'],
            ['simulate', 'simulate'],
          ]),
          'MODE',
        )
        .appendField('at')
        .appendField(new Blockly.FieldNumber(15, 1, 60, 1), 'FPS')
        .appendField('fps');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('media_style');
      this.setTooltip('Stream live frames from the webcam. Falls back to a simulation.');
    },
  },
});

Blockly.common.defineBlocks({
  sat_map_set_center: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('set map center lat')
        .appendField(new Blockly.FieldNumber(11.0168, -90, 90, 0.0001), 'LAT')
        .appendField('lon')
        .appendField(new Blockly.FieldNumber(76.9558, -180, 180, 0.0001), 'LON');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Move the SAT map centre to the given latitude and longitude.');
    },
  },
  sat_map_zoom: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('map zoom')
        .appendField(new Blockly.FieldNumber(12, 1, 19, 1), 'ZOOM');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Set the SAT map zoom level (1 = world, 19 = street).');
    },
  },
  sat_map_add_marker: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('add marker')
        .appendField(new Blockly.FieldTextInput('Home'), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Add a marker at the current SAT map centre.');
    },
  },
  sat_map_clear_markers: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear markers');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove all markers from the SAT map.');
    },
  },
  sat_map_set_layer: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('map layer')
        .appendField(
          new Blockly.FieldDropdown([
            ['street', 'street'],
            ['satellite', 'satellite'],
            ['topo', 'topo'],
            ['dark', 'dark'],
            ['none', 'none'],
          ]),
          'LAYER',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Choose the SAT map tile layer.');
    },
  },
  sat_map_opacity: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('map opacity')
        .appendField(new Blockly.FieldNumber(65, 0, 100, 1), 'OPACITY');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Set the cloud overlay opacity on the SAT map, in percent.');
    },
  },
  sat_map_cloud_from_stage: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show clouds from stage');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Place the processed preview image as a cloud layer on the SAT map.');
    },
  },
  sat_map_clear_clouds: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear clouds');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove the cloud overlay from the SAT map.');
    },
  },
  sat_weather_fetch: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('fetch 7-day weather & AQI at map centre');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Download 168 hours (7 days) of weather, wind, UV, rain and Air Quality (AQI/PM2.5) from Open-Meteo for the current map centre.',
      );
    },
  },
  sat_weather_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('weather')
        .appendField(new Blockly.FieldDropdown(WEATHER_METRICS), 'METRIC')
        .appendField('at hour')
        .appendField(new Blockly.FieldNumber(0, 0, 167, 1), 'HOUR');
      this.setOutput(true, 'Number');
      this.setStyle('sat_style');
      this.setTooltip(
        'Read one hourly value from the fetched 7-day forecast (0–167) or current AQI / PM2.5.',
      );
    },
  },
  sat_cloud_cover_show: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOUR').setCheck('Number').appendField('show clouds at hour');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Show the Open-Meteo cloud-cover value for one hour as a shaded patch at the map centre. This is a modelled value, not a satellite image.',
      );
      shadowNumber(this, 'HOUR', 0);
    },
  },
  sat_cloud_cover_clear: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear cloud cover');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Remove the cloud-cover patch. The stage cloud overlay (show clouds from stage) is not affected.',
      );
    },
  },
  sat_cloud_anim_start: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOUR').setCheck('Number').appendField('animate clouds from hour');
      this.appendValueInput('HOURS').setCheck('Number').appendField('for hours');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Play the 3-day forecast: clouds move downwind hour by hour, with shade and size from the hourly cloud cover.',
      );
      shadowNumber(this, 'HOUR', 0);
      shadowNumber(this, 'HOURS', 24);
    },
  },
  sat_cloud_anim_stop: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('stop cloud animation');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Stop the cloud animation and remove its trail.');
    },
  },
  sat_cloud_satellite_show: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show live satellite clouds');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Fetch the latest real Himawari-9 infrared image from NASA GIBS and show only the cloud area. Zoom 8–9 shows the whole cloud cluster.',
      );
    },
  },
  sat_cloud_satellite_animate: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOURS')
        .setCheck('Number')
        .appendField('animate satellite clouds for last hours');
      this.appendValueInput('STEP').setCheck('Number').appendField('every minutes');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Play real Himawari-9 satellite frames from the last hours. Long windows are sampled to at most 12 frames. Clouds move exactly where the satellite observed them, not by a forecast model.',
      );
      shadowNumber(this, 'HOURS', 6);
      shadowNumber(this, 'STEP', 30);
    },
  },
  sat_cloud_satellite_clear: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear satellite clouds');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove the real satellite cloud overlay from the SAT map.');
    },
  },
  sat_cloud_path_show: {
    init(this: Blockly.Block) {
      this.appendValueInput('HOUR')
        .setCheck('Number')
        .appendField('show where clouds go next from hour');
      this.appendValueInput('HOURS').setCheck('Number').appendField('for hours');
      this.appendValueInput('STEP').setCheck('Number').appendField('every minutes');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Predict where the cloud cluster will move next. Uses real satellite frame motion when available; falls back to 700 hPa forecast wind. Shows path, time chips, and a details card.',
      );
      shadowNumber(this, 'HOUR', 0);
      shadowNumber(this, 'HOURS', 3);
      shadowNumber(this, 'STEP', 30);
    },
  },
  sat_cloud_path_clear: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear cloud path');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Remove the predicted cloud path and details card from the SAT map.');
    },
  },

  /* Common SAT blocks: one map view, marker, stage picture and three cloud
     layers (forecast, live satellite, predicted path) with an action menu. */
  sat_map_view: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('map zoom')
        .appendField(new Blockly.FieldNumber(12, 1, 19, 1), 'ZOOM')
        .appendField('layer')
        .appendField(
          new Blockly.FieldDropdown([
            ['street', 'street'],
            ['satellite', 'satellite'],
            ['topo', 'topo'],
            ['dark', 'dark'],
            ['none', 'none'],
          ]),
          'LAYER',
        )
        .appendField('opacity')
        .appendField(new Blockly.FieldNumber(65, 0, 100, 1), 'OPACITY');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Set the map zoom (1 = world, 19 = street), tile layer, and cloud overlay opacity in one block.',
      );
    },
  },
  sat_map_fit_india: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('zoom map to India');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Fit the SAT map to show India, the Arabian Sea and the Bay of Bengal.');
    },
  },
  sat_radar: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('rain radar')
        .appendField(
          new Blockly.FieldDropdown([
            ['show live', 'show'],
            ['animate', 'animate'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Show or animate live RainViewer precipitation radar + nowcast tiles on the SAT map.',
      );
    },
  },
  sat_wind_overlay: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('wind arrows')
        .appendField(
          new Blockly.FieldDropdown([
            ['show', 'show'],
            ['hide', 'hide'],
          ]),
          'ACTION',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Show or hide 10m surface and 700 hPa steering wind vector arrows on the SAT map.',
      );
    },
  },
  sat_marker: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('marker')
        .appendField(
          new Blockly.FieldDropdown([
            ['add', 'add'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        )
        .appendField('label')
        .appendField(new Blockly.FieldTextInput('Home'), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Add a marker at the map centre, or clear every marker.');
    },
  },
  sat_stage_clouds: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('picture on map')
        .appendField(
          new Blockly.FieldDropdown([
            ['show', 'show'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Show the processed preview image as a cloud layer on the SAT map, or clear it.',
      );
    },
  },
  sat_clouds: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('forecast clouds')
        .appendField(
          new Blockly.FieldDropdown([
            ['show', 'show'],
            ['animate', 'animate'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        );
      this.appendValueInput('HOUR').setCheck('Number').appendField('hour');
      this.appendValueInput('HOURS').setCheck('Number').appendField('for hours');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Show the modelled cloud cover for one hour, animate it downwind for a span of hours, or clear it.',
      );
      shadowNumber(this, 'HOUR', 0);
      shadowNumber(this, 'HOURS', 24);
    },
  },
  sat_satellite: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('satellite clouds')
        .appendField(
          new Blockly.FieldDropdown([
            ['show latest', 'show'],
            ['animate', 'animate'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        );
      this.appendValueInput('HOURS').setCheck('Number').appendField('for hours');
      this.appendValueInput('STEP').setCheck('Number').appendField('every minutes');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Show the latest real Himawari-9 cloud image, animate the last hours of satellite frames, or clear them.',
      );
      shadowNumber(this, 'HOURS', 6);
      shadowNumber(this, 'STEP', 30);
    },
  },
  sat_cloud_path: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('cloud path')
        .appendField(
          new Blockly.FieldDropdown([
            ['show', 'show'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        );
      this.appendValueInput('HOUR').setCheck('Number').appendField('from hour');
      this.appendValueInput('HOURS').setCheck('Number').appendField('for hours');
      this.appendValueInput('STEP').setCheck('Number').appendField('every minutes');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip(
        'Predict where the cloud cluster moves next — from real satellite motion when available, otherwise forecast wind — or clear the path.',
      );
      shadowNumber(this, 'HOUR', 0);
      shadowNumber(this, 'HOURS', 3);
      shadowNumber(this, 'STEP', 30);
    },
  },
});

/* ------------------------------------------------------------------ */
/* SPC (Space & Astronomy) blocks                                     */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  spc_load_image: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('load space image')
        .appendField(
          new Blockly.FieldDropdown([
            ['NASA APOD (today)', 'apod'],
            ['ISRO Mission (Chandrayaan / Aditya)', 'isro_mission'],
            ['NASA Search', 'nasa_search'],
            ['Moon (craters)', 'moon'],
            ['Mars (surface)', 'mars'],
            ['Sun (solar)', 'sun'],
            ['Galaxy', 'galaxy'],
            ['Nebula', 'nebula'],
            ['ISS (Earth view)', 'iss'],
            ['Offline Demo (no internet)', 'demo_offline'],
          ]),
          'SOURCE',
        )
        .appendField('query')
        .appendField(new Blockly.FieldTextInput('Chandrayaan-3'), 'QUERY');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Load a real NASA or ISRO space image directly onto the stage. The query box is used for "NASA Search" and "ISRO Mission". Choose "Offline Demo" only when you have no internet.',
      );
    },
  },
  spc_image_info: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('space image')
        .appendField(
          new Blockly.FieldDropdown([
            ['title', 'title'],
            ['date', 'date'],
            ['source', 'source'],
            ['description', 'description'],
            ['width', 'width'],
            ['height', 'height'],
          ]),
          'FIELD',
        );
      this.setOutput(true, null);
      this.setStyle('spc_style');
      this.setTooltip('Read details (title, date, source, description, size) of the loaded space image.');
    },
  },
  spc_find_stars: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('find')
        .appendField(
          new Blockly.FieldDropdown([
            ['stars', 'stars'],
            ['craters', 'craters'],
            ['bright spots', 'bright'],
          ]),
          'MODE',
        )
        .appendField('sensitivity')
        .appendField(
          new Blockly.FieldDropdown([
            ['low', 'low'],
            ['medium', 'medium'],
            ['high', 'high'],
          ]),
          'SENSITIVITY',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Detect stars, lunar/Mars craters, or bright deep-space regions in the current image and mark them on the stage.',
      );
    },
  },
  spc_enhance: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('space view')
        .appendField(
          new Blockly.FieldDropdown([
            ['auto stretch (faint stars)', 'stretch'],
            ['nebula glow (false color)', 'nebula'],
            ['solar amber (Sun / SDO)', 'solar'],
            ['lunar craters (contrast)', 'lunar'],
            ['infrared heat', 'infrared'],
            ['clear (original)', 'clear'],
          ]),
          'MODE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Enhance the space image to reveal faint galaxies, nebulae, solar flares, or Moon/Mars craters.',
      );
    },
  },
  spc_analysis_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('space')
        .appendField(
          new Blockly.FieldDropdown([
            ['star count', 'star_count'],
            ['crater count', 'crater_count'],
            ['small craters', 'small_craters'],
            ['medium craters', 'medium_craters'],
            ['large craters', 'large_craters'],
            ['crater area %', 'crater_area_pct'],
            ['bright spots', 'bright_count'],
            ['trail count', 'trail_count'],
            ['avg brightness', 'avg_brightness'],
            ['max brightness', 'max_brightness'],
            ['background noise', 'background_noise'],
            ['SNR (signal/noise)', 'snr'],
            ['aperture flux', 'aperture_flux'],
            ['aperture mag', 'aperture_mag'],
            ['aperture SNR', 'aperture_snr'],
            ['color index (B-V)', 'color_index_bv'],
            ['est temp (K)', 'est_temp_k'],
            ['frame change %', 'frame_change_pct'],
            ['measured km', 'measured_km'],
            ['km per pixel', 'km_per_px'],
            ['pin count', 'pin_count'],
            ['stacked frames', 'stacked_frames'],
            ['light curve points', 'light_curve_points'],
            ['red %', 'red_pct'],
            ['green %', 'green_pct'],
            ['blue %', 'blue_pct'],
          ]),
          'METRIC',
        );
      this.setOutput(true, 'Number');
      this.setStyle('spc_style');
      this.setTooltip('Read astronomy image analysis measurements from the last run.');
    },
  },
  spc_fetch_data: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('fetch space data')
        .appendField(
          new Blockly.FieldDropdown([
            ['NASA asteroids (NEO)', 'neo'],
            ['ISS live position', 'iss'],
            ['ISRO spacecrafts', 'isro'],
          ]),
          'KIND',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Download live space data from NASA (near-Earth asteroids), ISS live tracker, or ISRO spacecraft records.',
      );
    },
  },
  spc_data_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('space data')
        .appendField(
          new Blockly.FieldDropdown([
            ['asteroid count', 'asteroid_count'],
            ['closest asteroid (km)', 'closest_asteroid_km'],
            ['fastest asteroid (km/s)', 'fastest_asteroid_kms'],
            ['largest asteroid (m)', 'largest_asteroid_m'],
            ['ISS latitude', 'iss_lat'],
            ['ISS longitude', 'iss_lon'],
            ['ISS altitude (km)', 'iss_altitude_km'],
            ['ISS speed (km/h)', 'iss_speed_kmh'],
            ['ISRO spacecraft count', 'isro_spacecraft_count'],
          ]),
          'METRIC',
        );
      this.setOutput(true, 'Number');
      this.setStyle('spc_style');
      this.setTooltip('Read a number from the fetched NASA, ISS, or ISRO space data.');
    },
  },
  spc_radial_profile: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show brightness profile (center → edge)');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Draw a mini radial brightness graph from the center of the space image outward.',
      );
    },
  },
  spc_compare_frames: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('compare space frames')
        .appendField(
          new Blockly.FieldDropdown([
            ['save frame A', 'save'],
            ['align & diff with A', 'align_diff'],
            ['diff with frame A', 'diff'],
            ['blink A ↔ B (3s)', 'blink'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Save a reference frame (A), auto-align & diff against frame B, or blink A ↔ B to spot moving asteroids and new supernovae.',
      );
    },
  },
  spc_temp_card: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('show star temperature guide');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Overlay a simple H-R star color/temperature card (O/B/A/F/G/K/M) with this image’s estimated temperature.',
      );
    },
  },
  spc_export_report: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('export space report')
        .appendField(
          new Blockly.FieldDropdown([
            ['PNG image', 'png'],
            ['CSV data', 'csv'],
            ['JSON discovery log', 'json'],
            ['Star catalog CSV (Astrometry)', 'catalog'],
          ]),
          'FORMAT',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Download a complete astronomy analysis report as PNG, CSV, JSON discovery log, or Astrometry star catalog CSV.',
      );
    },
  },
  spc_upload_file: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('load my space file (.fits / .png / .jpg)');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Pick a downloaded telescope .fits file or any .png / .jpg space image from your computer for offline analysis.',
      );
    },
  },
  spc_find_trails: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('find moving trails (asteroids / satellites)');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Detect elongated bright streaks left by moving asteroids, meteors, or satellites and mark them on the stage.',
      );
    },
  },
  spc_aperture_photometry: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('measure star at x')
        .appendField(new Blockly.FieldNumber(320, 0, 4000, 1), 'X')
        .appendField('y')
        .appendField(new Blockly.FieldNumber(210, 0, 4000, 1), 'Y')
        .appendField('radius')
        .appendField(new Blockly.FieldNumber(16, 2, 80, 1), 'RADIUS');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Run aperture photometry on a star: subtracts sky background and computes net flux, SNR, magnitude, and B-V temperature.',
      );
    },
  },
  spc_light_curve: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('light curve')
        .appendField(
          new Blockly.FieldDropdown([
            ['record frame brightness', 'record'],
            ['show curve', 'show'],
            ['clear', 'clear'],
          ]),
          'ACTION',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Record brightness across multiple frames and plot an exoplanet transit / variable star light curve.',
      );
    },
  },
  spc_line_slice: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('line intensity from x1')
        .appendField(new Blockly.FieldNumber(80, 0, 4000, 1), 'X1')
        .appendField('y1')
        .appendField(new Blockly.FieldNumber(210, 0, 4000, 1), 'Y1')
        .appendField('to x2')
        .appendField(new Blockly.FieldNumber(560, 0, 4000, 1), 'X2')
        .appendField('y2')
        .appendField(new Blockly.FieldNumber(210, 0, 4000, 1), 'Y2');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Plot brightness along a custom line across a crater, comet tail, or planetary ring.',
      );
    },
  },
  spc_stack_images: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('stack images')
        .appendField(
          new Blockly.FieldDropdown([
            ['add current frame', 'add'],
            ['stack average', 'average'],
            ['stack median', 'median'],
            ['clear stack', 'clear'],
          ]),
          'ACTION',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Combine multiple faint frames using average or median stacking to reduce noise and reveal faint galaxies.',
      );
    },
  },
  spc_remove_background: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('remove sky glow / light pollution');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Estimate and subtract uneven sky background gradient so faint stars and nebulae stand out.',
      );
    },
  },
  spc_scale_distance: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('scale')
        .appendField(new Blockly.FieldNumber(100, 1, 4000, 1), 'REF_PX')
        .appendField('px =')
        .appendField(new Blockly.FieldNumber(50, 0.01, 1000000, 1), 'REF_KM')
        .appendField('km · measure x1')
        .appendField(new Blockly.FieldNumber(150, 0, 4000, 1), 'X1')
        .appendField('y1')
        .appendField(new Blockly.FieldNumber(200, 0, 4000, 1), 'Y1')
        .appendField('x2')
        .appendField(new Blockly.FieldNumber(350, 0, 4000, 1), 'X2')
        .appendField('y2')
        .appendField(new Blockly.FieldNumber(200, 0, 4000, 1), 'Y2');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Draw a km scale bar and measure real distance (e.g. crater diameter) between two points.',
      );
    },
  },
  spc_annotate: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('discovery pin')
        .appendField(
          new Blockly.FieldDropdown([
            ['add pin', 'add'],
            ['clear pins', 'clear'],
          ]),
          'ACTION',
        )
        .appendField('x')
        .appendField(new Blockly.FieldNumber(320, 0, 4000, 1), 'X')
        .appendField('y')
        .appendField(new Blockly.FieldNumber(210, 0, 4000, 1), 'Y')
        .appendField('note')
        .appendField(new Blockly.FieldTextInput('New object?'), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Place a numbered discovery pin and note on the space image. Pins are saved inside exported reports.',
      );
    },
  },
  spc_set_api_key: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('set NASA API key')
        .appendField(new Blockly.FieldTextInput('DEMO_KEY'), 'KEY');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('spc_style');
      this.setTooltip(
        'Optional: set your own free NASA API key from api.nasa.gov to avoid DEMO_KEY rate limits. Leave as DEMO_KEY if unsure.',
      );
    },
  },
});

/* ------------------------------------------------------------------ */
/* Model blocks                                                         */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  model_load: {
    init(this: Blockly.Block) {
      const field = new ModelUrlDropdown('classifier');
      attachModelPicker(field);
      this.appendDummyInput().appendField('load classifier').appendField(field, 'URL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip(
        'Pick a packaged classifier from Browse, or paste any Teachable Machine link. Press Run to load it.',
      );
    },
  },
  model_predict: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('classify image')
        .appendField('threshold')
        .appendField(new Blockly.FieldNumber(0.7, 0, 1, 0.01), 'VALUE')
        .appendField('smooth')
        .appendField(new Blockly.FieldNumber(5, 1, 20, 1), 'FRAMES');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip(
        'Classify the current preview frame. Confidence below the threshold is reported as Unknown; smoothing votes across the last N frames.',
      );
    },
  },
  model_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('class')
        .appendField(
          new Blockly.FieldDropdown([
            ['label', 'label'],
            ['confidence', 'confidence'],
          ]),
          'PROP',
        );
      this.setOutput(true, null);
      this.setStyle('model_style');
      this.setTooltip(
        'Read the last classification: the winning class name or its confidence (0–1). Use the compare block to test either value.',
      );
    },
  },
  model_label: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('model label');
      this.setOutput(true, 'String');
      this.setStyle('model_style');
      this.setTooltip('The predicted class name from the last prediction.');
    },
  },
  model_confidence: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('model confidence');
      this.setOutput(true, 'Number');
      this.setStyle('model_style');
      this.setTooltip('Confidence of the last prediction, from 0 to 1.');
    },
  },
  model_label_is: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model label is')
        .appendField(new Blockly.FieldTextInput('Class 1'), 'LABEL');
      this.setOutput(true, 'Boolean');
      this.setStyle('model_style');
      this.setTooltip('True when the last predicted label matches this name (any model/class).');
    },
  },
  model_confidence_above: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model confidence >')
        .appendField(new Blockly.FieldNumber(0.7, 0, 1, 0.01), 'VALUE');
      this.setOutput(true, 'Boolean');
      this.setStyle('model_style');
      this.setTooltip('True when the last prediction confidence is above this value.');
    },
  },
  model_threshold: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model threshold')
        .appendField(new Blockly.FieldNumber(0.7, 0, 1, 0.01), 'VALUE');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip('Ignore predictions below this confidence and show Unknown.');
    },
  },
  model_smooth: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('model smooth')
        .appendField(new Blockly.FieldNumber(5, 1, 20, 1), 'FRAMES');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('model_style');
      this.setTooltip('Vote across the last N frames so the label stays steady.');
    },
  },
});

/* ------------------------------------------------------------------ */
/* Object detection blocks                                             */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  object_load: {
    init(this: Blockly.Block) {
      const urlField = new Blockly.FieldTextInput('');
      const browse = new Blockly.FieldDropdown(modelMenuFor('detector'));
      attachDetectorPicker(browse, urlField);
      this.appendDummyInput()
        .appendField('object load')
        .appendField(
          new Blockly.FieldDropdown([
            ['COCO-SSD', 'coco'],
            ['Custom TFJS', 'tfjs'],
          ]),
          'KIND',
        )
        .appendField(urlField, 'URL');
      this.appendDummyInput().appendField('browse').appendField(browse, 'BROWSE');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Load the built-in COCO-SSD model, or pick a custom TFJS detector from Browse (or paste its model.json / folder URL).',
      );
    },
  },
  object_detect: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('detect objects')
        .appendField('confidence')
        .appendField(new Blockly.FieldNumber(0.35, 0.05, 0.95, 0.05), 'VALUE')
        .appendField('boxes')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        )
        .appendField('only')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Find objects in the current preview frame. Set "only" to a label (like traffic light) to detect that object only, or keep "any" for all objects.',
      );
    },
  },
  object_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object')
        .appendField(
          new Blockly.FieldDropdown([
            ['count', 'count'],
            ['list', 'summary'],
            ['types', 'types'],
            ['label', 'label'],
            ['class', 'class'],
            ['class confidence', 'class_confidence'],
            ['x', 'x'],
            ['y', 'y'],
            ['width', 'w'],
            ['height', 'h'],
            ['confidence', 'confidence'],
            ['colour', 'colour'],
            ['signal', 'signal'],
            ['found?', 'found'],
          ]),
          'PROP',
        )
        .appendField('of')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Read a detection: count, summary list, number of labels, box label / position / size / confidence, classifier class, box colour, traffic signal or whether the label was found.',
      );
    },
  },
  object_draw: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('draw boxes')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip('Show or hide the detection rectangles on the preview.');
    },
  },
  object_threshold: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object confidence above')
        .appendField(new Blockly.FieldNumber(0.35, 0.05, 0.95, 0.05), 'VALUE');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Only keep object detections at or above this confidence (0–1). Lower it if a real model shows no boxes.',
      );
    },
  },
  object_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object count')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('How many objects of this label were detected (any = all objects).');
    },
  },
  object_class_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('count')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL')
        .appendField('with class')
        .appendField(new Blockly.FieldTextInput('student'), 'CLASS');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip(
        'Count detected objects whose detector label matches (e.g. person) and whose classifier class matches (e.g. student). Use after "detect objects" + "classify detected".',
      );
    },
  },
  object_summary: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('counts of each object');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip(
        'A text list of how many boxes were found for each label, e.g. "Leaf Blast x2, Tungro x1".',
      );
    },
  },
  object_types: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('number of object types');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('How many different labels were detected (e.g. 2 diseases).');
    },
  },
  object_x: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object x')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Left edge of the best matching box, in preview pixels.');
    },
  },
  object_y: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object y')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Top edge of the best matching box, in preview pixels.');
    },
  },
  object_w: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object width')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Width of the best matching box, in preview pixels.');
    },
  },
  object_h: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object height')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Height of the best matching box, in preview pixels.');
    },
  },
  object_confidence: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object confidence')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Confidence of the best matching box, from 0 to 1.');
    },
  },
  object_label: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object label')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip('Name of the best matching detection (e.g. the disease name).');
    },
  },
  object_colour: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('colour of object')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip(
        'Reads the brightest coloured pixels inside the best matching box: red, orange, yellow, green, cyan, blue, purple, pink, white, grey, dark or unknown.',
      );
    },
  },
  object_signal: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('traffic signal of object')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setOutput(true, 'String');
      this.setStyle('object_style');
      this.setTooltip(
        'Turns the colour inside the best matching box into RED, YELLOW, GREEN or UNKNOWN.',
      );
    },
  },
  object_found: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('object found')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL')
        .appendField('?');
      this.setOutput(true, 'Boolean');
      this.setStyle('object_style');
      this.setTooltip('True when at least one object with this label was detected.');
    },
  },
  object_classify: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('classify detected')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Run the loaded classifier on every detected box that matches this label. The preview stays the same and each box label becomes e.g. "person: student 96%". Load a detector, detect objects, then load a classifier before this block.',
      );
    },
  },
  object_crop: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('crop object')
        .appendField(new Blockly.FieldDropdown(objectLabelMenu), 'LABEL');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Cut out the best matching detection so later model / image blocks work on just that object. For many boxes at once, use "classify detected" instead.',
      );
    },
  },
});

/* ------------------------------------------------------------------ */
/* Region finder (generic: leaf spots, X-ray / MRI, any picture)        */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  spots_find: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('find regions')
        .appendField(
          new Blockly.FieldDropdown([
            ['coloured spots', 'spots'],
            ['masked blobs', 'blobs'],
            ['dark areas', 'dark'],
            ['bright areas', 'bright'],
          ]),
          'MODE',
        )
        .appendField('min size %')
        .appendField(new Blockly.FieldNumber(0.3, 0.05, 5, 0.05), 'MIN')
        .appendField('boxes')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Find regions in any picture. Coloured spots looks for brown / yellow / dark patches on a leaf; dark or bright areas compare each pixel with its surroundings — use those for X-ray, MRI, microscopy, documents or any photo.',
      );
    },
  },
  spots_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('region')
        .appendField(
          new Blockly.FieldDropdown([
            ['count', 'count'],
            ['area %', 'area'],
            ['x', 'x'],
            ['y', 'y'],
            ['width', 'width'],
            ['height', 'height'],
            ['x2', 'x2'],
            ['y2', 'y2'],
          ]),
          'PROP',
        );
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip(
        'Value from the largest detected region (run find regions first): count, area %, or box x/y/width/height/x2/y2.',
      );
    },
  },
  spots_draw: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('draw spot boxes')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'STATE',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip('Show or hide the disease-spot rectangles on the preview.');
    },
  },
  spots_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('number of disease spots');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip(
        'How many diseased patches were found by the last "find disease spots" block.',
      );
    },
  },
  spots_area: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('diseased area %');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Percentage of the leaf covered by the detected diseased patches.');
    },
  },
});

/* ------------------------------------------------------------------ */
/* User-drawn region tracking (no model needed)                         */
/* ------------------------------------------------------------------ */

Blockly.common.defineBlocks({
  roi_track: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('track drawn regions')
        .appendField('labels')
        .appendField(
          new Blockly.FieldDropdown([
            ['on', 'on'],
            ['off', 'off'],
          ]),
          'LABELS',
        );
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Follow the regions you drew on the preview with the mouse. No model is needed: each region keeps its own name, colour and #id. Draw regions in the "Drawn object tracker" panel under the preview.',
      );
    },
  },
  roi_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('drawn region')
        .appendField(
          new Blockly.FieldDropdown([
            ['count', 'count'],
            ['list', 'list'],
            ['name', 'name'],
            ['id', 'id'],
            ['x', 'x'],
            ['y', 'y'],
            ['width', 'w'],
            ['height', 'h'],
            ['colour', 'color'],
            ['match %', 'score'],
            ['found?', 'found'],
          ]),
          'PROP',
        )
        .appendField('of')
        .appendField(new Blockly.FieldDropdown(drawnRoiMenu), 'ROI');
      this.setOutput(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Read a drawn region: how many are tracked, the list, name, #id, box position / size, colour, match score or whether it was found this frame.',
      );
    },
  },
  box_manual: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('my box')
        .appendField(
          new Blockly.FieldDropdown([
            ['manual', 'manual'],
            ['fit to region', 'region'],
          ]),
          'MODE',
        )
        .appendField('x1')
        .appendField(new Blockly.FieldNumber(80, 0, 9999, 1), 'X1')
        .appendField('y1')
        .appendField(new Blockly.FieldNumber(60, 0, 9999, 1), 'Y1')
        .appendField('x2')
        .appendField(new Blockly.FieldNumber(320, 0, 9999, 1), 'X2')
        .appendField('y2')
        .appendField(new Blockly.FieldNumber(260, 0, 9999, 1), 'Y2');
      addColourAndThickness(this);
      // A blue dashed box stands out on most pictures; students can still
      // change it with the colour dropdown.
      this.getField('COLOUR')?.setValue('#3B82F6');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Draw your own box. Manual: use x1,y1,x2,y2. Fit to region: auto-use the largest detected region/blob box (run find regions first).',
      );
    },
  },
  counter_zone: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('count zone')
        .appendField('x1')
        .appendField(new Blockly.FieldNumber(100, 0, 9999, 1), 'X1')
        .appendField('y1')
        .appendField(new Blockly.FieldNumber(100, 0, 9999, 1), 'Y1')
        .appendField('x2')
        .appendField(new Blockly.FieldNumber(500, 0, 9999, 1), 'X2')
        .appendField('y2')
        .appendField(new Blockly.FieldNumber(400, 0, 9999, 1), 'Y2');
      addColourAndThickness(this);
      this.getField('COLOUR')?.setValue('#22C55E');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip('Set a counting zone. Objects entering this zone are counted once (use with detect objects / find regions).');
    },
  },
  counter_reset: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('reset object count');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip('Reset the crossing/object entry count to 0.');
    },
  },
  counter_count: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('crossing count');
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip('Total number of objects that entered the count zone (counted once per entry).');
    },
  },
  smart_tracking: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('smart tracking')
        .appendField(
          new Blockly.FieldDropdown([
            ['ON', 'on'],
            ['OFF', 'off'],
          ]),
          'STATE',
        )
        .appendField('fps')
        .appendField(new Blockly.FieldNumber(8, 1, 30, 1), 'FPS')
        .appendField('iou')
        .appendField(new Blockly.FieldNumber(0.3, 0.05, 0.95, 0.05), 'IOU');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Optional IoU + Kalman tracking for faster moving objects in count zone. Leave out to keep classic counting unchanged.',
      );
    },
  },
  box_overlap_value: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('overlap')
        .appendField(
          new Blockly.FieldDropdown([
            ['IoU %', 'iou'],
            ['intersection', 'intersection'],
            ['union', 'union'],
          ]),
          'PROP',
        );
      this.setOutput(true, 'Number');
      this.setStyle('object_style');
      this.setTooltip(
        'Compare your manual box with the best matching region from find regions: intersection area (px²), union area (px²) or IoU % (100 = perfect match).',
      );
    },
  },
  box_overlap_show: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('check overlap');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('object_style');
      this.setTooltip(
        'Draw the detected region, your manual box and the shared area on the preview, then show intersection, union and IoU % in the preview window.',
      );
    },
  },
});

/* ------------------------------------------------------------------ */
/* Drawing blocks (Display)                                            */
/* ------------------------------------------------------------------ */

function addColourAndThickness(block: Blockly.Block) {
  block
    .appendDummyInput()
    .appendField('colour')
    .appendField(new Blockly.FieldDropdown(DRAW_COLOURS), 'COLOUR')
    .appendField('thickness')
    .appendField(new Blockly.FieldNumber(2, 1, 20, 1), 'THICKNESS');
}

Blockly.common.defineBlocks({
  display_alert_sound: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('play alert sound')
        .appendField(
          new Blockly.FieldDropdown([
            ['beep', 'beep'],
            ['alarm', 'alarm'],
            ['success', 'success'],
            ['error', 'error'],
          ]),
          'SOUND',
        )
        .appendField('volume')
        .appendField(new Blockly.FieldNumber(70, 0, 100, 1), 'VOLUME')
        .appendField('%');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip(
        'Play a short alert sound. Use alarm for warnings, success for a positive result.',
      );
    },
  },
  display_draw_box: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('draw box');
      this.appendValueInput('X').setCheck('Number').appendField('x');
      this.appendValueInput('Y').setCheck('Number').appendField('y');
      this.appendValueInput('W').setCheck('Number').appendField('width');
      this.appendValueInput('H').setCheck('Number').appendField('height');
      addColourAndThickness(this);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip(
        'Draw a rectangle on the preview. Plug object x / y / width / height into it.',
      );
      shadowNumber(this, 'X', 10);
      shadowNumber(this, 'Y', 10);
      shadowNumber(this, 'W', 100);
      shadowNumber(this, 'H', 100);
    },
  },
  display_draw_line: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('draw line');
      this.appendValueInput('X1').setCheck('Number').appendField('x1');
      this.appendValueInput('Y1').setCheck('Number').appendField('y1');
      this.appendValueInput('X2').setCheck('Number').appendField('x2');
      this.appendValueInput('Y2').setCheck('Number').appendField('y2');
      addColourAndThickness(this);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Draw a straight line between two points on the preview.');
      shadowNumber(this, 'X1', 10);
      shadowNumber(this, 'Y1', 10);
      shadowNumber(this, 'X2', 200);
      shadowNumber(this, 'Y2', 200);
    },
  },
  display_draw_circle: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('draw circle');
      this.appendValueInput('X').setCheck('Number').appendField('x');
      this.appendValueInput('Y').setCheck('Number').appendField('y');
      this.appendValueInput('R').setCheck('Number').appendField('radius');
      addColourAndThickness(this);
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Draw a circle on the preview. Plug object x / y into it.');
      shadowNumber(this, 'X', 100);
      shadowNumber(this, 'Y', 100);
      shadowNumber(this, 'R', 40);
    },
  },
  display_clear_drawings: {
    init(this: Blockly.Block) {
      this.appendDummyInput().appendField('clear drawings');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('display_style');
      this.setTooltip('Remove boxes, lines and circles drawn on the preview.');
    },
  },
});

/** Re-read uploaded images / videos into every open media block. */
export function refreshMediaFields(workspace: Blockly.Workspace) {
  for (const block of workspace.getAllBlocks(false)) {
    const src = block.getField('SRC');
    if (src instanceof Blockly.FieldDropdown) {
      const isVideo = block.type === 'media_video';
      const current = src.getValue();
      src.setOptions(isVideo ? videoOptions() : imageOptions());
      const stillValid = (isVideo ? videoOptions() : imageOptions()).some(
        ([, value]) => value === current,
      );
      if (stillValid) src.setValue(current);
    }
  }
}

/** Re-read the packaged model list into every open model / detector block. */
export function refreshModelFields(workspace: Blockly.Workspace) {
  for (const block of workspace.getAllBlocks(false)) {
    if (block.type === 'model_load') {
      const field = block.getField('URL');
      if (!(field instanceof ModelUrlDropdown)) continue;
      const current = field.getValue();
      field.setOptions(modelMenuFor('classifier'));
      // `setOptions` resets the selection, so put the saved model back.
      if (current) field.restore(current);
      continue;
    }

    if (block.type === 'object_load') {
      const browse = block.getField('BROWSE');
      if (!(browse instanceof Blockly.FieldDropdown)) continue;
      const current = browse.getValue();
      if (current && current !== '__none__' && current !== '__browse__') {
        rememberCustomModel(current, 'detector');
      }
      browse.setOptions(modelMenuFor('detector'));
      browse.setValue(current && current !== '__browse__' ? current : '__none__');
    }
  }
}

Blockly.common.defineBlocks({
  sat_coords: {
    init(this: Blockly.Block) {
      this.appendDummyInput()
        .appendField('set coords  N')
        .appendField(new Blockly.FieldNumber(0, -90, 90, 0.0001), 'N')
        .appendField('S')
        .appendField(new Blockly.FieldNumber(0, -90, 90, 0.0001), 'S')
        .appendField('W')
        .appendField(new Blockly.FieldNumber(0, -180, 180, 0.0001), 'W')
        .appendField('E')
        .appendField(new Blockly.FieldNumber(0, -180, 180, 0.0001), 'E');
      this.setPreviousStatement(true, null);
      this.setNextStatement(true, null);
      this.setStyle('sat_style');
      this.setTooltip('Set lat/lon bounds for pixel-to-coordinate mapping.');
    },
  },
});
