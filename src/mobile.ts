import * as Blockly from 'blockly';
import './lib/blocks';
import './styles/mobile.css';
import { Runner } from './lib/executor';
import { stage } from './lib/stage';
import { applyProject, type ProjectFile } from './lib/project';
import { roiState, drawRoiOverlay } from './lib/roiTracker';
import {
  createPhoneLink,
  phoneDeviceName,
  readPairFromLocation,
  readRememberedPhoneCode,
  rememberPhoneCode,
  type PairLogKind,
  type PhoneLink,
  type PhoneState,
} from './lib/pairing';

const statusEl = document.getElementById('m-status') as HTMLSpanElement;
const titleEl = document.getElementById('m-title') as HTMLElement;
const stageEl = document.getElementById('m-stage') as HTMLElement;
const canvas = document.getElementById('m-canvas') as HTMLCanvasElement;
const displayEl = document.getElementById('m-display') as HTMLElement;
const connectEl = document.getElementById('m-connect') as HTMLElement;
const formEl = document.getElementById('m-form') as HTMLFormElement;
const codeInput = document.getElementById('m-code') as HTMLInputElement;
const hintEl = document.getElementById('m-hint') as HTMLElement;
const idleEl = document.getElementById('m-idle') as HTMLElement;
const logEl = document.getElementById('m-log') as HTMLElement;
const cameraButton = document.getElementById('m-camera') as HTMLButtonElement;
const runButton = document.getElementById('m-run') as HTMLButtonElement;
const stopButton = document.getElementById('m-stop') as HTMLButtonElement;
const fullButton = document.getElementById('m-full') as HTMLButtonElement;
const unpairButton = document.getElementById('m-unpair') as HTMLButtonElement;

const SECRET_KEY = 'cvlab.phone-secret';

/** Headless workspace: the program is executed, never edited, on the phone. */
const workspace = new Blockly.Workspace();

let project: ProjectFile | null = null;
let runner: Runner | null = null;
let link: PhoneLink | null = null;
let running = false;
let prewarmed: MediaStream | null = null;
let lastDisplay: string | null = null;
let logTimer = 0;
let statusTimer = 0;

/* ------------------------------------------------------------------ */
/* Status + log helpers                                                */
/* ------------------------------------------------------------------ */

function setStatus(state: PhoneState | 'idle', text: string) {
  statusEl.textContent = text;
  statusEl.dataset.state = state;
}

function showState(state: PhoneState, message?: string) {
  const labels: Record<PhoneState, string> = {
    connecting: message ?? 'இணைக்கிறது…',
    connected: 'Desktop-ல் அனுமதிக்கவும்…',
    paired: '✓ இணைக்கப்பட்டது',
    rejected: message ?? 'Desktop நிராகரித்தது',
    error: message ?? 'இணைப்பு தோல்வி',
    closed: 'இணைப்பு விலக்கப்பட்டது',
  };
  setStatus(state, labels[state]);
  const paired = state === 'paired';
  connectEl.hidden = paired;
  idleEl.hidden = !paired || stage.hasImage || Boolean(project);
  hintEl.textContent =
    state === 'rejected' || state === 'error'
      ? (message ?? 'மீண்டும் முயற்சிக்கவும்')
      : 'Desktop-ல் FullW வரிசையில் PairM பொத்தான் உள்ளது.';
}

function showLog(text: string, kind: PairLogKind = 'info') {
  logEl.hidden = false;
  logEl.textContent = text;
  logEl.dataset.kind = kind;
  window.clearTimeout(logTimer);
  logTimer = window.setTimeout(() => {
    logEl.hidden = true;
  }, 3200);
}

function queueStatus() {
  if (!link) return;
  if (statusTimer) return;
  statusTimer = window.setTimeout(() => {
    statusTimer = 0;
    link?.send({
      t: 'status',
      running,
      width: stage.width,
      height: stage.height,
      label: stage.label,
    });
  }, 700);
}

function sendLog(text: string, kind: PairLogKind = 'info') {
  link?.send({ t: 'log', text, kind });
}

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */

async function requestCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: 'environment' },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  });
}

async function prewarmCamera() {
  if (prewarmed && prewarmed.getVideoTracks().some((track) => track.readyState === 'live')) {
    cameraButton.textContent = '✓ கேமரா தயார்';
    return;
  }
  try {
    cameraButton.disabled = true;
    cameraButton.textContent = 'அனுமதி கேட்கிறது…';
    prewarmed = await requestCamera();
    cameraButton.textContent = '✓ கேமரா தயார்';
    cameraButton.dataset.ready = 'true';
    showLog('கேமரா தயார்', 'ok');
  } catch {
    cameraButton.disabled = false;
    cameraButton.textContent = 'கேமராவை அனுமதி';
    showLog('கேமரா அனுமதி மறுக்கப்பட்டது — browser settings-ல் allow செய்யவும்', 'error');
  }
}

function cameraStreamForRunner(): Promise<MediaStream | null> {
  if (prewarmed && prewarmed.getVideoTracks().some((track) => track.readyState === 'live')) {
    const stream = prewarmed;
    prewarmed = null;
    return Promise.resolve(stream);
  }
  return requestCamera().catch(() => null);
}

/* ------------------------------------------------------------------ */
/* Running the program                                                 */
/* ------------------------------------------------------------------ */

function updateRunUi() {
  runButton.disabled = !project || running;
  stopButton.disabled = !running;
  idleEl.hidden = !project || running || stage.hasImage;
  queueStatus();
}

function startProject() {
  if (!project || running) return;
  if (!link) {
    showLog('முதலில் Desktop-உடன் இணைக்கவும்', 'warn');
    return;
  }
  runner?.stop();
  const next = new Runner(workspace as unknown as Blockly.WorkspaceSvg, {
    log: (text, kind) => {
      showLog(text, kind);
      sendLog(text, kind);
    },
    setRunning: (value) => {
      running = value;
      updateRunUi();
    },
    highlight: () => undefined,
    shutter: () => undefined,
    getCameraStream: cameraStreamForRunner,
  });
  runner = next;
  void next.start().catch(() => undefined);
  void keepAwake();
  updateRunUi();
}

function stopProject() {
  runner?.stop();
  running = false;
  updateRunUi();
}

/* ------------------------------------------------------------------ */
/* Connection                                                          */
/* ------------------------------------------------------------------ */

function connect(code: string, secret: string) {
  const normalized = code.trim().toUpperCase();
  if (normalized.length < 4) {
    hintEl.textContent = 'குறியீடு சரியில்லை';
    return;
  }
  rememberPhoneCode(normalized);
  try {
    if (secret) localStorage.setItem(SECRET_KEY, secret);
  } catch {
    /* ignore */
  }
  link?.close();
  project = null;
  workspace.clear();
  stage.clear();
  updateRunUi();
  showState('connecting', 'Desktop-ஐத் தேடுகிறது…');

  link = createPhoneLink({
    code: normalized,
    secret,
    device: phoneDeviceName(),
    handlers: {
      onState: (state, message) => {
        showState(state, message);
        if (state === 'paired') {
          idleEl.hidden = stage.hasImage;
          runButton.disabled = !project;
        }
        if (state === 'rejected' || state === 'closed') {
          project = null;
          updateRunUi();
        }
      },
      onProject: (next) => {
        project = next;
        workspace.clear();
        try {
          applyProject(workspace, next);
        } catch {
          showLog('நிரலைப் படிக்க முடியவில்லை', 'error');
          return;
        }
        titleEl.textContent = next.title || 'My vision pipeline';
        connectEl.hidden = true;
        idleEl.hidden = stage.hasImage;
        updateRunUi();
        showLog(`நிரல் பெறப்பட்டது · ${next.title || 'My vision pipeline'}`, 'ok');
      },
      onRun: () => startProject(),
      onStop: () => stopProject(),
    },
  });
}

/* ------------------------------------------------------------------ */
/* Render loop                                                         */
/* ------------------------------------------------------------------ */

const context = canvas.getContext('2d');

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, stageEl.clientWidth);
  const height = Math.max(1, stageEl.clientHeight);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  context?.setTransform(dpr, 0, 0, dpr, 0, 0);
}

new ResizeObserver(resizeCanvas).observe(stageEl);
resizeCanvas();

function draw() {
  requestAnimationFrame(draw);
  if (!context) return;
  const width = stageEl.clientWidth;
  const height = stageEl.clientHeight;
  context.fillStyle = '#0b1220';
  context.fillRect(0, 0, width, height);
  if (!stage.hasImage || width < 2 || height < 2) return;

  const scale = Math.min(width / stage.width, height / stage.height);
  const dw = stage.width * scale;
  const dh = stage.height * scale;
  const dx = (width - dw) / 2;
  const dy = (height - dh) / 2;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(stage.frameCanvas, dx, dy, dw, dh);
  drawRoiOverlay(
    context,
    roiState.getRois(),
    stage.width,
    stage.height,
    dx,
    dy,
    dw,
    dh,
    roiState.showLabels,
  );

  if (stage.displayText !== lastDisplay) {
    lastDisplay = stage.displayText;
    displayEl.textContent = lastDisplay ?? '';
    displayEl.dataset.size = stage.displaySize;
    displayEl.hidden = !lastDisplay;
  }
}

requestAnimationFrame(draw);

stage.subscribe(() => {
  if (stage.hasImage) {
    idleEl.hidden = true;
    cameraButton.dataset.ready = 'true';
  }
  queueStatus();
});

/* ------------------------------------------------------------------ */
/* Buttons + wake lock                                                 */
/* ------------------------------------------------------------------ */

let wakeLock: { release: () => Promise<void> } | null = null;

async function keepAwake() {
  const api = (navigator as unknown as { wakeLock?: { request: (kind: string) => Promise<never> } })
    .wakeLock;
  if (!api) return;
  try {
    wakeLock = (await api.request('screen')) as unknown as { release: () => Promise<void> };
  } catch {
    /* the phone may refuse; the screen timeout still applies */
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && running) void keepAwake();
});

cameraButton.addEventListener('click', () => void prewarmCamera());
runButton.addEventListener('click', startProject);
stopButton.addEventListener('click', stopProject);
fullButton.addEventListener('click', () => {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
    return;
  }
  const request = document.documentElement.requestFullscreen?.();
  if (request) void request.catch(() => undefined);
});
unpairButton.addEventListener('click', () => {
  link?.close();
  link = null;
  project = null;
  workspace.clear();
  stage.clear();
  connectEl.hidden = false;
  idleEl.hidden = true;
  titleEl.textContent = 'இணைக்கப்படவில்லை';
  setStatus('idle', 'இணைக்கப்படவில்லை');
  runButton.disabled = true;
  stopButton.disabled = true;
});

formEl.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = codeInput.value.trim().toUpperCase();
  const secret = (() => {
    try {
      return localStorage.getItem(SECRET_KEY) ?? '';
    } catch {
      return '';
    }
  })();
  connect(code, secret);
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

const fromUrl = readPairFromLocation();
const savedCode = readRememberedPhoneCode();
if (fromUrl.code) {
  codeInput.value = fromUrl.code;
  connect(fromUrl.code, fromUrl.secret);
} else if (savedCode) {
  codeInput.value = savedCode;
  hintEl.textContent = 'குறியீடு நினைவில் உள்ளது — “இணை” தட்டவும்.';
} else {
  showState('connecting', 'இணைக்கப்படவில்லை');
}

updateRunUi();

window.addEventListener('pagehide', () => {
  if (prewarmed) prewarmed.getTracks().forEach((track) => track.stop());
  wakeLock?.release().catch(() => undefined);
});
