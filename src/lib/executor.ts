import * as Blockly from 'blockly';
import { stage } from './stage';
import { mapState, type MapBounds, type MapLayer } from './mapState';
import {
  destination,
  fetchWeatherForecast,
  getCloudWind,
  getWeatherValue,
} from './weather';
import {
  bearingLabel,
  destinationPoint,
  fetchSatelliteClouds,
  formatSatelliteTime,
  measureCloudMotion,
} from './satellite';
import { modelState } from './tm';
import { detectorState, drawDetections, colourInBox, trafficSignalInBox, type ObjectKind } from './detector';
import { drawSpots, spotState } from './spots';
import {
  applyChannelGain,
  blurImage,
  chromaKey,
  detectContours,
  dilate,
  edgeDetect,
  erode,
  invertImage,
  makeTransparent,
  setAlpha,
  thresholdImage,
  toGrayscale,
  type EdgeKernel,
  type GrayscaleMethod,
  type ThresholdMethod,
} from './imageops';
import { getSample, getVideo, loadImageElement, pickRandomSample, addSnapshotSample } from './samples';
import { playAlertSound } from './sound';
import {
  analyzePose,
  analyzeHand,
  analyzeFace,
  getPoseCount,
  getPoseKeypoint,
  isPoseKeypointDetected,
  isHandDetected,
  getHandKeypoint,
  getFingerCount,
  getHandSign,
  getFaceCount,
  getFaceBox,
  getFacePoint,
  rememberFace,
  clearRememberedFace,
  isSameFace,
  getFaceMatchScore,
  drawPoseOverlay,
  drawHandOverlay,
  drawFaceOverlay,
  isModelsLoading,
} from './humanbody';

export type LogKind = 'info' | 'ok' | 'warn' | 'error';

export type RunHooks = {
  log: (text: string, kind?: LogKind) => void;
  setRunning: (running: boolean) => void;
  highlight: (block: Blockly.BlockSvg | null) => void;
  shutter: () => void;
  /**
   * Optional pre-warmed camera. The mobile player asks for permission with a
   * tap (iOS requires a gesture) and hands the stream to the runner here.
   */
  getCameraStream?: () => Promise<MediaStream | null>;
};

export class StopSignal extends Error {
  constructor(message = 'Stopped') {
    super(message);
    this.name = 'StopSignal';
  }
}

const FOREVER_CAP = 10000;

/** Block types already applied per frame by a live media stream. */
const STREAM_HANDLED = new Set([
  'image_rgb',
  'image_grayscale',
  'image_threshold',
  'image_edge',
  'image_invert',
  'image_transparent',
  'seg_chroma_key',
  'seg_blur',
  'seg_erode',
  'seg_dilate',
  'seg_contour',
  'seg_alpha',
  'hb_analyze_pose',
  'hb_analyze_hand',
  'hb_analyze_face',
  'display_value',
  'display_draw_box',
  'display_draw_line',
  'display_draw_circle',
  'display_clear_drawings',
  'hb_show_fingers',
  'model_predict',
  'model_threshold',
  'model_smooth',
  'object_detect',
  'object_draw',
  'object_crop',
  'spots_find',
  'spots_draw',
]);

export class Runner {
  private controller = new AbortController();
  private startedAt = 0;
  private highlighted: Blockly.BlockSvg | null = null;
  private cleanups: Array<() => void> = [];

  private cameraStream: MediaStream | null = null;
  private cameraInterval: number | null = null;
  private cameraLastPushed: ImageData | null = null;
  private streamOwned = new Set<string>();
  private rps = { player: '', cpu: '', result: '' };
  private variables = new Map<string, unknown>();

  constructor(
    private workspace: Blockly.WorkspaceSvg,
    private hooks: RunHooks,
  ) {}

  get signal() {
    return this.controller.signal;
  }

  stop() {
    mapState.clearCloudAnimation();
    mapState.clearSatelliteAnimation();
    this.controller.abort();
  }

  private addCleanup(fn: () => void) {
    this.cleanups.push(fn);
  }

  /** Mark downstream blocks as handled by a live stream's per-frame processing. */
  private ownDownstream(block: Blockly.Block) {
    for (const downstream of this.collectDownstreamBlocks(block)) {
      this.streamOwned.add(downstream.id);
    }
  }

  private runCleanups() {
    for (const fn of this.cleanups.splice(0)) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  }

  private setHighlight(block: Blockly.Block | null) {
    if (this.highlighted && this.highlighted !== block) {
      this.highlighted.setHighlighted(false);
    }
    this.highlighted = block instanceof Blockly.BlockSvg ? block : null;
    if (this.highlighted) this.highlighted.setHighlighted(true);
    this.hooks.highlight(this.highlighted);
  }

  private sleep(ms: number) {
    return new Promise<void>((resolve, reject) => {
      if (this.signal.aborted) {
        reject(new StopSignal());
        return;
      }
      const onAbort = () => {
        clearTimeout(timer);
        reject(new StopSignal());
      };
      const timer = setTimeout(() => {
        this.signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      this.signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  private nextFrame() {
    return new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }

  /**
   * Bounds of the visible SAT map. Waits for React/Leaflet to mount after the
   * centre/zoom blocks, then falls back to a zoom-sized box.
   */
  private async currentMapBounds(): Promise<MapBounds> {
    await this.nextFrame();
    await this.nextFrame();
    if (!mapState.bounds) {
      for (let i = 0; i < 20 && !mapState.bounds; i += 1) {
        await this.sleep(50);
      }
    }

    // Wait until the view has actually moved to the requested centre; a stale
    // box from the previous run would place the clouds in the wrong place.
    const settled = () => {
      const b = mapState.bounds;
      if (!b) return false;
      const centreLat = (b[0][0] + b[1][0]) / 2;
      const centreLon = (b[0][1] + b[1][1]) / 2;
      return (
        Math.abs(centreLat - mapState.lat) < 0.05 &&
        Math.abs(centreLon - mapState.lon) < 0.05
      );
    };
    for (let i = 0; i < 25 && !settled(); i += 1) {
      await this.sleep(60);
    }

    if (mapState.bounds) return mapState.bounds;

    const halfLon = (360 / 2 ** mapState.zoom) * 0.6;
    const halfLat = halfLon * 0.75;
    return [
      [mapState.lat - halfLat, mapState.lon - halfLon],
      [mapState.lat + halfLat, mapState.lon + halfLon],
    ];
  }

  async start() {
    const hat = this.workspace
      .getTopBlocks(true)
      .find((block) => block.type === 'event_when_start');

    if (!hat) {
      this.hooks.log('Add a “when ▶ clicked” block to start a run.', 'warn');
      return;
    }

    this.startedAt = performance.now();
    this.streamOwned.clear();
    this.variables.clear();
    detectorState.resetRun();
    spotState.resetRun();
    this.hooks.setRunning(true);
    this.hooks.log('Run started', 'info');

    try {
      await this.executeChain(hat.getNextBlock());
      this.hooks.log('Run finished', 'ok');
    } catch (error) {
      if (error instanceof StopSignal) {
        this.hooks.log(error.message || 'Stopped', 'warn');
      } else {
        this.hooks.log(
          error instanceof Error ? error.message : String(error),
          'error',
        );
      }
    } finally {
      this.setHighlight(null);
      this.hooks.setRunning(false);
      this.runCleanups();
    }
  }

  private checkAborted() {
    if (this.signal.aborted) throw new StopSignal();
  }

  private async executeChain(first: Blockly.Block | null) {
    let block: Blockly.Block | null = first;
    while (block) {
      this.checkAborted();
      if (!(this.streamOwned.has(block.id) && STREAM_HANDLED.has(block.type))) {
        await this.executeBlock(block);
      }
      block = block.getNextBlock();
    }
  }

  private numberField(block: Blockly.Block, name: string, fallback: number) {
    const raw = block.getFieldValue(name);
    const value = Number(raw);
    return Number.isFinite(value) ? value : fallback;
  }

  private async numberInput(block: Blockly.Block, name: string, fallback: number) {
    const value = Number(await this.evaluate(block.getInputTargetBlock(name)));
    return Number.isFinite(value) ? value : fallback;
  }

  private variableName(id: string) {
    return this.workspace.getVariableMap().getVariableById(id)?.getName() ?? 'variable';
  }

  private formatValue(value: unknown) {
    return typeof value === 'number' ? String(value) : String(value ?? '—');
  }

  /**
   * Compare two values for the `logic_compare` block. Numbers (including
   * numeric strings such as "42") are compared numerically; everything else is
   * compared as text, so model labels can be checked too.
   */
  private compareValues(a: unknown, b: unknown, op: string) {
    const asNumber = (value: unknown): number | null => {
      if (typeof value === 'number') return Number.isFinite(value) ? value : null;
      if (typeof value === 'boolean') return value ? 1 : 0;
      if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
      }
      return null;
    };

    const leftNumber = asNumber(a);
    const rightNumber = asNumber(b);
    if (leftNumber !== null && rightNumber !== null) {
      switch (op) {
        case 'EQ':
          return leftNumber === rightNumber;
        case 'NEQ':
          return leftNumber !== rightNumber;
        case 'GT':
          return leftNumber > rightNumber;
        case 'GTE':
          return leftNumber >= rightNumber;
        case 'LT':
          return leftNumber < rightNumber;
        case 'LTE':
          return leftNumber <= rightNumber;
        default:
          return false;
      }
    }

    const left = String(a ?? '');
    const right = String(b ?? '');
    switch (op) {
      case 'EQ':
        return left === right;
      case 'NEQ':
        return left !== right;
      case 'GT':
        return left > right;
      case 'GTE':
        return left >= right;
      case 'LT':
        return left < right;
      case 'LTE':
        return left <= right;
      default:
        return false;
    }
  }

  private condition(block: Blockly.Block) {
    const id = String(block.getFieldValue('COND') ?? 'always');
    switch (id) {
      case 'image_loaded':
        return stage.hasImage;
      case 'never':
        return false;
      case 'timer3':
        return (performance.now() - this.startedAt) / 1000 > 3;
      case 'always':
      default:
        return true;
    }
  }

  /** Evaluate a reporter / boolean block to a plain JS value. */
  private async evaluate(block: Blockly.Block | null): Promise<unknown> {
    if (!block) return null;

    // Human-body / vision reporters auto-analyse the current frame.
    // (Skipped during live video/camera where analysis is already throttled.)
    if (!this.inLiveProcessing && block.type.startsWith('hb_') && stage.hasImage) {
      if (
        block.type === 'hb_pose_count' ||
        block.type === 'hb_pose_x' ||
        block.type === 'hb_pose_y' ||
        block.type === 'hb_pose_detected'
      ) {
        await analyzePose(stage.frameCanvas);
      } else if (
        block.type === 'hb_hand_detected' ||
        block.type === 'hb_hand_x' ||
        block.type === 'hb_hand_y' ||
        block.type === 'hb_finger_count' ||
        block.type === 'hb_hand_sign'
      ) {
        await analyzeHand(stage.frameCanvas);
      } else if (
        block.type === 'hb_face_count' ||
        block.type === 'hb_face_x' ||
        block.type === 'hb_face_y' ||
        block.type === 'hb_face_w' ||
        block.type === 'hb_face_h' ||
        block.type === 'hb_face_point_x' ||
        block.type === 'hb_face_point_y' ||
        block.type === 'hb_face_is_same' ||
        block.type === 'hb_face_match'
      ) {
        await analyzeFace(stage.frameCanvas);
      }
    }

    switch (block.type) {
      case 'math_number': {
        const value = Number(block.getFieldValue('NUM'));
        return Number.isFinite(value) ? value : 0;
      }
      case 'hb_pose_count':
        return getPoseCount();
      case 'hb_pose_x': {
        const kp = getPoseKeypoint(String(block.getFieldValue('LANDMARK')));
        return kp ? Math.round(kp.x) : 0;
      }
      case 'hb_pose_y': {
        const kp = getPoseKeypoint(String(block.getFieldValue('LANDMARK')));
        return kp ? Math.round(kp.y) : 0;
      }
      case 'hb_pose_detected':
        return isPoseKeypointDetected(String(block.getFieldValue('LANDMARK')));
      case 'hb_hand_detected':
        return isHandDetected();
      case 'hb_hand_x': {
        const kp = getHandKeypoint(String(block.getFieldValue('FINGER')));
        return kp ? Math.round(kp.x) : 0;
      }
      case 'hb_hand_y': {
        const kp = getHandKeypoint(String(block.getFieldValue('FINGER')));
        return kp ? Math.round(kp.y) : 0;
      }
      case 'hb_finger_count':
        return getFingerCount();
      case 'hb_hand_sign':
        return getHandSign();
      case 'hb_face_count':
        return getFaceCount();
      case 'hb_face_x':
        return Math.round(getFaceBox(0)?.x ?? 0);
      case 'hb_face_y':
        return Math.round(getFaceBox(0)?.y ?? 0);
      case 'hb_face_w':
        return Math.round(getFaceBox(0)?.width ?? 0);
      case 'hb_face_h':
        return Math.round(getFaceBox(0)?.height ?? 0);
      case 'hb_face_point_x': {
        const point = getFacePoint(String(block.getFieldValue('POINT') ?? 'left_eye'), 0);
        return Math.round(point?.x ?? 0);
      }
      case 'hb_face_point_y': {
        const point = getFacePoint(String(block.getFieldValue('POINT') ?? 'left_eye'), 0);
        return Math.round(point?.y ?? 0);
      }
      case 'hb_face_is_same':
        return isSameFace(0);
      case 'hb_face_match':
        return getFaceMatchScore(0);
      case 'variables_get': {
        const id = String(block.getFieldValue('VAR') ?? '');
        return this.variables.get(id) ?? 0;
      }
      case 'logic_compare': {
        const a = await this.evaluate(block.getInputTargetBlock('A'));
        const b = await this.evaluate(block.getInputTargetBlock('B'));
        return this.compareValues(a, b, String(block.getFieldValue('OP') ?? 'EQ'));
      }
      case 'logic_and': {
        const a = Boolean(await this.evaluate(block.getInputTargetBlock('A')));
        const b = Boolean(await this.evaluate(block.getInputTargetBlock('B')));
        return a && b;
      }
      case 'logic_or': {
        const a = Boolean(await this.evaluate(block.getInputTargetBlock('A')));
        const b = Boolean(await this.evaluate(block.getInputTargetBlock('B')));
        return a || b;
      }
      case 'logic_not': {
        const v = Boolean(await this.evaluate(block.getInputTargetBlock('BOOL')));
        return !v;
      }
      case 'display_text':
        return String(block.getFieldValue('TEXT') ?? '');
      case 'model_label':
        return modelState.getLabel();
      case 'model_label_is': {
        const want = String(block.getFieldValue('LABEL') ?? '').trim().toLowerCase();
        const got = String(modelState.getLabel() ?? '').trim().toLowerCase();
        return want.length > 0 && got === want;
      }
      case 'model_confidence':
        return modelState.getConfidence();
      case 'model_confidence_above': {
        const value = this.numberField(block, 'VALUE', 0.7);
        return modelState.getConfidence() >= value;
      }
      case 'object_count':
        return detectorState.count(String(block.getFieldValue('LABEL') ?? 'any'));
      case 'object_summary':
        return detectorState.summary();
      case 'object_types':
        return detectorState.types();
      case 'object_x': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        return found ? Math.round(found.x) : 0;
      }
      case 'object_y': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        return found ? Math.round(found.y) : 0;
      }
      case 'object_w': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        return found ? Math.round(found.width) : 0;
      }
      case 'object_h': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        return found ? Math.round(found.height) : 0;
      }
      case 'object_confidence': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        return found ? found.confidence : 0;
      }
      case 'object_label': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        return found ? found.label : '';
      }
      case 'object_colour': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        if (!found || !stage.frame) return 'unknown';
        return colourInBox(stage.frame, found).name;
      }
      case 'object_signal': {
        const found = detectorState.best(String(block.getFieldValue('LABEL') ?? 'any'));
        if (!found || !stage.frame) return 'UNKNOWN';
        return trafficSignalInBox(stage.frame, found);
      }
      case 'object_found':
        return detectorState.found(String(block.getFieldValue('LABEL') ?? 'any'));
      case 'spots_count':
        return spotState.count();
      case 'spots_area':
        return spotState.area();
      case 'sat_weather_value':
        return getWeatherValue(
          mapState.forecast,
          String(block.getFieldValue('METRIC') ?? 'cloud_cover'),
          this.numberField(block, 'HOUR', 0),
        );
      default:
        return null;
    }
  }

  private requireFrame() {
    if (!stage.frame) {
      this.hooks.log('Load an image first — the preview is empty.', 'warn');
      return null;
    }
    return stage.frame;
  }

  private async executeBlock(block: Blockly.Block) {
    this.setHighlight(block);

    switch (block.type) {
      /* ----------------------------- events ----------------------------- */
      case 'event_when_start':
        break;

      /* ----------------------------- control ---------------------------- */
      case 'control_wait': {
        const seconds = this.numberField(block, 'SECONDS', 1);
        this.hooks.log(`Wait ${seconds}s`, 'info');
        await this.sleep(seconds * 1000);
        break;
      }
      case 'control_repeat': {
        const times = Math.max(1, Math.min(1000, Math.round(this.numberField(block, 'TIMES', 10))));
        this.hooks.log(`Repeat ×${times}`, 'info');
        for (let i = 0; i < times; i++) {
          this.checkAborted();
          await this.executeChain(block.getInputTargetBlock('DO'));
        }
        break;
      }
      case 'control_forever': {
        this.hooks.log('Forever — press Stop to end', 'info');
        for (let i = 0; ; i++) {
          this.checkAborted();
          if (i >= FOREVER_CAP) {
            this.hooks.log('Forever loop reached its safety limit.', 'warn');
            break;
          }
          await this.executeChain(block.getInputTargetBlock('DO'));
          await this.sleep(0);
        }
        break;
      }
      case 'control_if': {
        if (this.condition(block)) {
          await this.executeChain(block.getInputTargetBlock('DO'));
        }
        break;
      }
      case 'control_if_else': {
        const branch = this.condition(block) ? 'DO' : 'ELSE';
        await this.executeChain(block.getInputTargetBlock(branch));
        break;
      }
      case 'control_wait_until': {
        while (!this.condition(block)) {
          this.checkAborted();
          await this.sleep(50);
        }
        break;
      }
      case 'control_repeat_until': {
        for (let i = 0; i < FOREVER_CAP; i++) {
          this.checkAborted();
          if (this.condition(block)) break;
          await this.executeChain(block.getInputTargetBlock('DO'));
        }
        break;
      }
      case 'control_stop_all':
        throw new StopSignal('Stopped by the “stop all” block');

      /* ---------------------------- variables --------------------------- */
      case 'variables_set': {
        const id = String(block.getFieldValue('VAR') ?? '');
        const value = await this.evaluate(block.getInputTargetBlock('VALUE'));
        this.variables.set(id, value);
        this.hooks.log(`${this.variableName(id)} = ${this.formatValue(value)}`, 'info');
        break;
      }
      case 'math_change': {
        const id = String(block.getFieldValue('VAR') ?? '');
        const delta = Number(await this.evaluate(block.getInputTargetBlock('DELTA'))) || 0;
        const current = Number(this.variables.get(id) ?? 0) || 0;
        const next = current + delta;
        this.variables.set(id, next);
        this.hooks.log(`${this.variableName(id)} = ${next}`, 'info');
        break;
      }

      /* ------------------------------ media ----------------------------- */
      case 'media_camera_toggle': {
        const state = String(block.getFieldValue('STATE') ?? 'on');
        if (state === 'on') {
          // Stop any existing stream first
          this.stopCameraStream();
          const stream = await this.tryCamera();
          // Collect downstream blocks (image, vision, display)
          const processBlocks = this.collectDownstreamBlocks(block);
          this.ownDownstream(block);
          if (stream) {
            const video = document.createElement('video');
            video.srcObject = stream;
            video.muted = true;
            video.playsInline = true;
            await video.play().catch(() => undefined);
            this.cameraStream = stream;
            await this.sleep(400);
            stage.setImage(video, 'Camera on');
            this.cameraLastPushed = stage.frame;
            this.hooks.log('Camera turned on — live', 'ok');
            this.startCameraStream(video, 'Camera on', processBlocks);
          } else {
            const sample = pickRandomSample();
            const image = await loadImageElement(sample.url);
            stage.setImage(image, `Camera on · ${sample.name}`);
            this.cameraLastPushed = stage.frame;
            this.hooks.log('Camera turned on (simulated)', 'warn');
            this.startSimulatedCameraStream(processBlocks);
          }
          this.hooks.shutter();
        } else {
          this.stopCameraStream();
          stage.clear();
          this.hooks.log('Camera turned off', 'info');
        }
        break;
      }
      case 'media_load_image': {
        mapState.deactivate();
        const id = String(block.getFieldValue('SRC'));
        if (id === '__browse__') {
          this.hooks.log('Choose Browse… in the load image block, pick a picture, then run.', 'warn');
          break;
        }
        if (id === '__none__') {
          this.hooks.log('Choose a picture in the load image block (Choose image… / Browse…).', 'warn');
          break;
        }
        const sample = getSample(id);
        if (!sample) {
          this.hooks.log('That picture is not available — pick another one.', 'warn');
          break;
        }
        const image = await loadImageElement(sample.url);
        stage.setImage(image, sample.name);
        this.hooks.log(`Loaded “${sample.name}”`, 'ok');
        // Downstream blocks are executed once by executeChain().
        break;
      }
      case 'media_camera': {
        mapState.deactivate();
        this.hooks.shutter();
        await this.sleep(160);
        const stream = await this.tryCamera();
        if (stream) {
          const video = document.createElement('video');
          video.srcObject = stream;
          video.muted = true;
          await video.play().catch(() => undefined);
          await this.sleep(400);
          stage.setImage(video, 'Camera snapshot');
          stream.getTracks().forEach((track) => track.stop());
          this.hooks.log('Captured a snapshot from the camera', 'ok');
          // Store snapshot as a loadable sample
          const snapshotUrl = stage.frameCanvas.toDataURL('image/png');
          const snap = addSnapshotSample(snapshotUrl, `Snapshot ${new Date().toLocaleTimeString()}`);
          this.hooks.log(`Snapshot added to image list: ${snap.name}`, 'ok');
          // Auto-save snapshot to disk
          this.downloadStageImage('camera-snapshot');
        } else {
          const sample = pickRandomSample();
          const image = await loadImageElement(sample.url);
          stage.setImage(image, `Simulated · ${sample.name}`);
          this.hooks.log('No camera found — used a simulated capture', 'warn');
        }
        this.hooks.shutter();
        break;
      }
      case 'media_video': {
        mapState.deactivate();
        const id = String(block.getFieldValue('SRC'));
        const clip = getVideo(id);
        if (!clip) {
          this.hooks.log('Choose a video file in this block first.', 'warn');
          break;
        }
        // Collect downstream blocks that follow
        const processBlocks = this.collectDownstreamBlocks(block);
        this.ownDownstream(block);
        await this.playVideo(clip.url, clip.name, this.numberField(block, 'FPS', 24), processBlocks);
        break;
      }
      case 'media_video_camera': {
        mapState.deactivate();
        const fps = Math.max(1, Math.min(60, this.numberField(block, 'FPS', 15)));
        const mode = String(block.getFieldValue('MODE') ?? 'live');
        // Collect downstream blocks that follow in the chain
        const processBlocks = this.collectDownstreamBlocks(block);
        this.ownDownstream(block);
        if (mode === 'simulate') {
          this.hooks.log('Simulated camera stream', 'info');
          await this.simulateStream(fps, processBlocks);
        } else {
          await this.streamCamera(fps, processBlocks);
        }
        break;
      }

      /* ------------------------ image processing ------------------------ */
      case 'image_rgb': {
        const frame = this.requireFrame();
        if (!frame) break;
        const r = this.numberField(block, 'R', 100);
        const g = this.numberField(block, 'G', 100);
        const b = this.numberField(block, 'B', 100);
        stage.pushFrame(applyChannelGain(frame, r, g, b));
        this.hooks.log(`RGB → R ${r}% · G ${g}% · B ${b}%`, 'info');
        break;
      }
      case 'image_grayscale': {
        const frame = this.requireFrame();
        if (!frame) break;
        const method = String(block.getFieldValue('METHOD')) as GrayscaleMethod;
        stage.pushFrame(toGrayscale(frame, method));
        this.hooks.log(`Grayscale (${method})`, 'info');
        break;
      }
      case 'image_threshold': {
        const frame = this.requireFrame();
        if (!frame) break;
        const level = this.numberField(block, 'LEVEL', 128);
        const method = String(block.getFieldValue('METHOD')) as ThresholdMethod;
        stage.pushFrame(thresholdImage(frame, level, method));
        this.hooks.log(
          method === 'otsu' ? 'Threshold (otsu)' : `Threshold at ${level}`,
          'info',
        );
        break;
      }
      case 'image_edge': {
        const frame = this.requireFrame();
        if (!frame) break;
        const kernel = String(block.getFieldValue('KERNEL')) as EdgeKernel;
        stage.pushFrame(edgeDetect(frame, kernel));
        this.hooks.log(`Edge detect (${kernel})`, 'info');
        break;
      }
      case 'image_invert': {
        const frame = this.requireFrame();
        if (!frame) break;
        stage.pushFrame(invertImage(frame));
        this.hooks.log('Invert', 'info');
        break;
      }
      case 'seg_chroma_key': {
        const frame = this.requireFrame();
        if (!frame) break;
        const r = this.numberField(block, 'R', 0);
        const g = this.numberField(block, 'G', 255);
        const b = this.numberField(block, 'B', 0);
        const tol = this.numberField(block, 'TOL', 30);
        stage.pushFrame(chromaKey(frame, r, g, b, tol));
        this.hooks.log(`Chroma key (R${r} G${g} B${b} ±${tol})`, 'info');
        break;
      }
      case 'seg_blur': {
        const frame = this.requireFrame();
        if (!frame) break;
        const type = String(block.getFieldValue('TYPE')) as 'gaussian' | 'box';
        const size = Number(block.getFieldValue('SIZE'));
        stage.pushFrame(blurImage(frame, size, type));
        this.hooks.log(`Blur (${type}, ${size}x${size})`, 'info');
        break;
      }
      case 'seg_erode': {
        const frame = this.requireFrame();
        if (!frame) break;
        const iters = this.numberField(block, 'ITERS', 1);
        const size = Number(block.getFieldValue('SIZE'));
        stage.pushFrame(erode(frame, iters, size));
        this.hooks.log(`Erode ×${iters}`, 'info');
        break;
      }
      case 'seg_dilate': {
        const frame = this.requireFrame();
        if (!frame) break;
        const iters = this.numberField(block, 'ITERS', 1);
        const size = Number(block.getFieldValue('SIZE'));
        stage.pushFrame(dilate(frame, iters, size));
        this.hooks.log(`Dilate ×${iters}`, 'info');
        break;
      }
      case 'seg_contour': {
        const frame = this.requireFrame();
        if (!frame) break;
        const minArea = this.numberField(block, 'MINAREA', 100);
        stage.pushFrame(detectContours(frame, 'all', minArea));
        this.hooks.log(`Contour detect (min area ${minArea})`, 'info');
        break;
      }
      case 'seg_alpha': {
        const frame = this.requireFrame();
        if (!frame) break;
        const mode = String(block.getFieldValue('MODE')) as 'set' | 'clear';
        const val = this.numberField(block, 'VAL', 128);
        stage.pushFrame(setAlpha(frame, mode, val));
        this.hooks.log(`Alpha ${mode} ${val}`, 'info');
        break;
      }
      case 'image_transparent': {
        const frame = this.requireFrame();
        if (!frame) break;
        const level = this.numberField(block, 'LEVEL', 60);
        const mode = String(block.getFieldValue('MODE')) as 'below' | 'above';
        stage.pushFrame(makeTransparent(frame, level, mode));
        this.hooks.log(`Make transparent (brightness ${mode} ${level})`, 'info');
        break;
      }

      /* --------------------------- human body ---------------------------- */
      case 'hb_analyze_pose': {
        if (!stage.hasImage) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        if (isModelsLoading()) {
          this.hooks.log('Loading pose model… run again in a moment.', 'warn');
          break;
        }
        this.hooks.log('Analyzing pose…', 'info');
        if (stage.frame) stage.pushFrame(stage.frame); // clear old overlay
        const poses = await analyzePose(stage.frameCanvas);
        // Draw skeleton overlay on the visible frame
        drawPoseOverlay(stage.frameCanvas, poses);
        stage.refresh();
        this.hooks.log(`Pose: ${poses.length} person${poses.length === 1 ? '' : 's'} detected`, poses.length ? 'ok' : 'warn');
        break;
      }
      case 'hb_analyze_hand': {
        if (!stage.hasImage) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        if (isModelsLoading()) {
          this.hooks.log('Loading hand model... run again in a moment.', 'warn');
          break;
        }
        this.hooks.log('Analyzing hand...', 'info');
        if (stage.frame) stage.pushFrame(stage.frame); // clear old overlay
        const hands = await analyzeHand(stage.frameCanvas);
        drawHandOverlay(stage.frameCanvas, hands);
        stage.refresh();
        this.hooks.log(
          hands.length ? `Hand detected - ${getFingerCount()} fingers - ${getHandSign()}` : 'No hand detected',
          hands.length ? 'ok' : 'warn',
        );
        break;
      }
      case 'hb_analyze_face': {
        if (!stage.hasImage) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        this.hooks.log('Analyzing face...', 'info');
        if (stage.frame) stage.pushFrame(stage.frame);
        const faces = await analyzeFace(stage.frameCanvas);
        drawFaceOverlay(stage.frameCanvas, faces);
        stage.refresh();
        this.hooks.log(faces.length ? `Found ${faces.length} face(s)` : 'No face detected', faces.length ? 'ok' : 'warn');
        break;
      }
      case 'hb_face_remember': {
        if (!stage.hasImage) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        if (getFaceCount() === 0) await analyzeFace(stage.frameCanvas);
        const ok = rememberFace(0);
        this.hooks.log(ok ? 'Face remembered' : 'No face to remember', ok ? 'ok' : 'warn');
        break;
      }
      case 'hb_face_clear_memory': {
        clearRememberedFace();
        this.hooks.log('Remembered face cleared', 'info');
        break;
      }
      case 'control_if_value': {
        const cond = Boolean(await this.evaluate(block.getInputTargetBlock('COND')));
        if (cond) await this.executeChain(block.getInputTargetBlock('DO'));
        break;
      }
      case 'control_if_else_value': {
        const cond = Boolean(await this.evaluate(block.getInputTargetBlock('COND')));
        await this.executeChain(block.getInputTargetBlock(cond ? 'DO' : 'ELSE'));
        break;
      }
      case 'log_value': {
        const value = await this.evaluate(block.getInputTargetBlock('VALUE'));
        const text = typeof value === 'number' ? String(value) : String(value ?? '—');
        this.hooks.log(text, 'info');
        break;
      }

      /* -------------------------------- display -------------------------- */
      case 'display_value': {
        const parts: string[] = [];
        for (let i = 0; ; i++) {
          const name = 'VALUE' + (i === 0 ? '' : i);
          if (!block.getInput(name)) break;
          const value = await this.evaluate(block.getInputTargetBlock(name));
          parts.push(value === null || value === undefined ? '-' : String(value));
        }
        const text = parts.length ? parts.join(' ') : '-';
        stage.setDisplay(text);
        this.hooks.log(`Showing "${text}" on preview`, 'info');
        break;
      }
      case 'display_alert_sound': {
        const sound = String(block.getFieldValue('SOUND') ?? 'beep');
        const volume = Math.max(0, Math.min(100, this.numberField(block, 'VOLUME', 70)));
        try {
          playAlertSound(sound, volume);
          this.hooks.log(`Alert sound: ${sound}`, 'info');
        } catch {
          this.hooks.log('Alert sound is not available in this browser.', 'warn');
        }
        break;
      }
      case 'display_draw_box':
      case 'display_draw_line':
      case 'display_draw_circle': {
        await this.drawShape(block);
        break;
      }
      case 'display_clear_drawings': {
        if (stage.hasImage) stage.redraw();
        this.hooks.log('Drawings cleared from the preview', 'info');
        break;
      }
      case 'hb_show_fingers': {
        const count = getFingerCount();
        stage.setDisplay(String(count));
        this.hooks.log(`Showing finger count: ${count}`, 'info');
        break;
      }
      case 'hb_rock_paper_scissors': {
        const text = this.playRockPaperScissors();
        stage.setDisplay(text);
        if (text === 'Show your hand') {
          this.hooks.log('Rock paper scissors: show your hand to the camera', 'warn');
        }
        break;
      }

      /* --------------------------------- sat ------------------------------ */
      case 'sat_map_set_center': {
        mapState.activate();
        const lat = this.numberField(block, 'LAT', 11.0168);
        const lon = this.numberField(block, 'LON', 76.9558);
        mapState.setCenter(lat, lon);
        this.hooks.log(`Map centre ${lat.toFixed(4)}, ${lon.toFixed(4)}`, 'info');
        break;
      }
      case 'sat_map_zoom': {
        mapState.activate();
        const zoom = this.numberField(block, 'ZOOM', 12);
        mapState.setZoom(zoom);
        this.hooks.log(`Map zoom ${mapState.zoom}`, 'info');
        break;
      }
      case 'sat_map_add_marker': {
        mapState.activate();
        const label = String(block.getFieldValue('LABEL') ?? 'Home');
        mapState.addMarker(label);
        this.hooks.log(`Marker added: ${label}`, 'info');
        break;
      }
      case 'sat_map_clear_markers': {
        mapState.activate();
        mapState.clearMarkers();
        this.hooks.log('Map markers cleared', 'info');
        break;
      }
      case 'sat_map_set_layer': {
        mapState.activate();
        const layer = String(block.getFieldValue('LAYER') ?? 'street') as MapLayer;
        mapState.setLayer(layer);
        this.hooks.log(`Map layer ${layer}`, 'info');
        break;
      }
      case 'sat_map_opacity': {
        mapState.activate();
        const opacity = this.numberField(block, 'OPACITY', 65);
        mapState.setOpacity(opacity);
        this.hooks.log(`Cloud opacity ${mapState.opacity}%`, 'info');
        break;
      }
      case 'sat_map_cloud_from_stage': {
        mapState.activate();
        if (!stage.hasImage) {
          this.hooks.log('No processed image to show as clouds', 'warn');
          break;
        }
        mapState.setCloudLayer(stage.frameCanvas.toDataURL('image/png'));
        this.hooks.log('Cloud layer added to map', 'ok');
        break;
      }
      case 'sat_map_clear_clouds': {
        mapState.activate();
        mapState.clearClouds();
        this.hooks.log('Cloud layer cleared', 'info');
        break;
      }
      case 'sat_weather_fetch': {
        mapState.activate();
        mapState.setWeatherStatus('loading');
        this.hooks.log('Fetching 72-hour weather from Open-Meteo…', 'info');
        try {
          const forecast = await fetchWeatherForecast(
            mapState.lat,
            mapState.lon,
            this.signal,
          );
          mapState.setForecast(forecast);
          const hours = forecast.hourly.time.length;
          this.hooks.log(
            `Weather ready: ${hours} hourly values at ${forecast.lat.toFixed(4)}, ${forecast.lon.toFixed(4)}`,
            'ok',
          );
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') {
            throw new StopSignal();
          }
          const message = `Weather: ${
            error instanceof Error ? error.message : String(error)
          }`;
          mapState.setWeatherStatus('error', message);
          this.hooks.log(message, 'error');
        }
        break;
      }

      case 'sat_cloud_cover_show': {
        mapState.activate();
        if (!mapState.forecast) {
          this.hooks.log('Fetch the 3-day weather first.', 'warn');
          break;
        }

        const hour = Math.max(0, await this.numberInput(block, 'HOUR', 0));
        const cover = getWeatherValue(mapState.forecast, 'cloud_cover', hour);
        mapState.clearCloudAnimation();
        mapState.clearSatelliteAnimation();
        mapState.clearSatelliteClouds();
        mapState.setSelectedHour(hour);
        mapState.setCloudCover(hour, cover);
        this.hooks.log(`Cloud cover ${cover}% at hour ${Math.round(hour)}`, 'ok');
        break;
      }
      case 'sat_cloud_cover_clear': {
        mapState.activate();
        mapState.clearCloudCover();
        this.hooks.log('Cloud cover cleared', 'info');
        break;
      }
      case 'sat_cloud_anim_start': {
        mapState.activate();
        if (!mapState.forecast) {
          this.hooks.log('Fetch the 3-day weather first.', 'warn');
          break;
        }

        const available = mapState.forecast.hourly.time.length;
        const hour = Math.max(
          0,
          Math.min(
            Math.max(0, available - 3),
            await this.numberInput(block, 'HOUR', 0),
          ),
        );
        const requested = Math.max(2, Math.round(await this.numberInput(block, 'HOURS', 24)));
        const hours = Math.max(2, Math.min(requested, available - hour));

        mapState.clearCloudCover();
        mapState.clearSatelliteAnimation();
        mapState.clearSatelliteClouds();
        mapState.setCloudAnimation({ startHour: hour, hours, frameMs: 420 });
        this.hooks.log(
          `Cloud animation: ${hours} hours from hour ${Math.round(hour)}`,
          'ok',
        );
        break;
      }
      case 'sat_cloud_anim_stop': {
        mapState.activate();
        mapState.clearCloudAnimation();
        this.hooks.log('Cloud animation stopped', 'info');
        break;
      }
      case 'sat_cloud_satellite_show': {
        mapState.activate();
        // The satellite overlay is the real cloud field; hide the model patch
        // so the two do not overlap on the map.
        mapState.clearCloudCover();
        mapState.clearCloudAnimation();
        mapState.clearCloudPath();
        this.hooks.log('Fetching live satellite clouds…', 'info');
        try {
          const bounds = await this.currentMapBounds();
          const set = await fetchSatelliteClouds(
            bounds,
            { hours: 0, stepMinutes: 30 },
            this.signal,
          );
          const latest = set.frames[set.frames.length - 1];
          mapState.clearSatelliteAnimation();
          mapState.setSatelliteClouds(set);
          this.hooks.log(
            `Satellite clouds · ${formatSatelliteTime(latest.time)} IST · Himawari-9`,
            'ok',
          );
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') {
            throw new StopSignal();
          }
          this.hooks.log(
            `Satellite: ${error instanceof Error ? error.message : String(error)}`,
            'error',
          );
        }
        break;
      }
      case 'sat_cloud_satellite_animate': {
        mapState.activate();
        mapState.clearCloudCover();
        mapState.clearCloudAnimation();
        mapState.clearCloudPath();
        const hours = Math.max(
          1,
          Math.min(24, Math.round(await this.numberInput(block, 'HOURS', 6))),
        );
        const step = Math.max(
          10,
          Math.min(120, Math.round(await this.numberInput(block, 'STEP', 30))),
        );
        this.hooks.log(
          `Fetching ${hours} h of real satellite frames (every ${step} min)…`,
          'info',
        );
        try {
          const bounds = await this.currentMapBounds();
          const set = await fetchSatelliteClouds(
            bounds,
            { hours, stepMinutes: step },
            this.signal,
          );
          mapState.clearSatelliteAnimation();
          mapState.setSatelliteClouds(set, 0);
          const first = set.frames[0];
          const last = set.frames[set.frames.length - 1];
          if (set.frames.length < 2) {
            this.hooks.log('Only one satellite frame is available; showing it.', 'warn');
          } else {
            mapState.startSatelliteAnimation(650);
            this.hooks.log(
              `Satellite animation · ${set.frames.length} frames · ` +
                `${formatSatelliteTime(first.time)}–${formatSatelliteTime(last.time)} IST`,
              'ok',
            );
          }
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') {
            throw new StopSignal();
          }
          this.hooks.log(
            `Satellite: ${error instanceof Error ? error.message : String(error)}`,
            'error',
          );
        }
        break;
      }
      case 'sat_cloud_satellite_clear': {
        mapState.activate();
        mapState.clearSatelliteAnimation();
        mapState.clearSatelliteClouds();
        this.hooks.log('Satellite clouds cleared', 'info');
        break;
      }
      case 'sat_cloud_path_show': {
        mapState.activate();
        const hour = Math.max(0, Math.round(await this.numberInput(block, 'HOUR', 0)));
        const hours = Math.max(1, Math.min(6, Math.round(await this.numberInput(block, 'HOURS', 3))));
        const stepMinutes = Math.max(10, Math.min(120, Math.round(await this.numberInput(block, 'STEP', 30))));
        const steps = Math.max(1, Math.round((hours * 60) / stepMinutes));

        // Prefer observed motion from real satellite frames.
        const set = mapState.satelliteClouds;
        const motion = set ? measureCloudMotion(set) : null;
        if (motion) {
          const lastFrame = set!.frames[set!.frames.length - 1];
          const baseMs =
            lastFrame && lastFrame.time !== 'latest' ? Date.parse(lastFrame.time) : Date.now();
          const points = Array.from({ length: steps }, (_, i) => {
            const mins = stepMinutes * (i + 1);
            const dist = (motion.speedKmh * mins) / 60;
            const pos = destinationPoint(motion.to, motion.bearing, dist);
            const eta = new Date(baseMs + mins * 60000).toLocaleTimeString('en-IN', {
              timeZone: 'Asia/Kolkata',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            });
            return {
              timeLabel: `+${mins >= 60 ? `${mins / 60}h` : `${mins}m`}`,
              eta,
              lat: pos[0],
              lon: pos[1],
              distanceKm: Math.round(dist * 10) / 10,
              bearing: motion.bearing,
            };
          });
          const widthKm = lastFrame?.metrics.widthKm ?? 0;
          const heightKm = lastFrame?.metrics.heightKm ?? 0;
          mapState.setCloudPath({
            source: 'observed',
            speedKmh: Math.round(motion.speedKmh * 10) / 10,
            bearing: Math.round(motion.bearing),
            widthKm,
            heightKm,
            points,
          });
          const summary = points
            .map((p) => `${p.timeLabel}→${p.distanceKm}km`)
            .join(', ');
          this.hooks.log(
            `Cloud path · observed ${bearingLabel(motion.bearing)} ${Math.round(motion.bearing)}° · ${motion.speedKmh.toFixed(1)} km/h · ${summary}`,
            'ok',
          );
          break;
        }

        // Fallback: 700 hPa / 10 m model wind.
        if (!mapState.forecast) {
          this.hooks.log(
            'Show live satellite clouds (2+ frames) or fetch 3-day weather first.',
            'warn',
          );
          break;
        }
        mapState.setSelectedHour(hour);
        const wind = getCloudWind(mapState.forecast, hour);
        if (!wind) {
          this.hooks.log('No wind data available for cloud path.', 'warn');
          break;
        }
        const start: [number, number] = [mapState.lat, mapState.lon];
        const baseMs = Date.now();
        const points = Array.from({ length: steps }, (_, i) => {
          const mins = stepMinutes * (i + 1);
          const dist = (wind.speedKmh * mins) / 60;
          const pos = destination(start, wind.bearing, dist);
          const eta = new Date(baseMs + mins * 60000).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          });
          return {
            timeLabel: `+${mins >= 60 ? `${mins / 60}h` : `${mins}m`}`,
            eta,
            lat: pos[0],
            lon: pos[1],
            distanceKm: Math.round(dist * 10) / 10,
            bearing: wind.bearing,
          };
        });
        mapState.setCloudPath({
          source: 'model',
          speedKmh: Math.round(wind.speedKmh * 10) / 10,
          bearing: Math.round(wind.bearing),
          widthKm: 0,
          heightKm: 0,
          points,
        });
        const summary = points.map((p) => `${p.timeLabel}→${p.distanceKm}km`).join(', ');
        this.hooks.log(
          `Cloud path · ${wind.level} wind ${bearingLabel(wind.bearing)} ${Math.round(wind.bearing)}° · ${wind.speedKmh.toFixed(1)} km/h · ${summary}`,
          'ok',
        );
        break;
      }
      case 'sat_cloud_path_clear': {
        mapState.activate();
        mapState.clearCloudPath();
        this.hooks.log('Cloud path cleared', 'info');
        break;
      }

      /* -------------------------------- model ---------------------------- */
      case 'model_load': {
        const url = String(block.getFieldValue('URL') ?? '').trim();
        if (url === '__browse__') {
          this.hooks.log('Choose a model from Browse in the model load block, then run.', 'warn');
          break;
        }
        if (!url || url === '__none__') {
          this.hooks.log('Choose a model in the model load block first.', 'warn');
          break;
        }
        try {
          const labels = await modelState.load(url);
          this.hooks.log(`Model loaded · ${labels.length} class${labels.length === 1 ? '' : 'es'}`, 'ok');
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Model load failed: ${reason}`, 'error');
        }
        break;
      }
      case 'model_predict': {
        if (!modelState.isLoaded) {
          this.hooks.log('Load a model before predicting.', 'warn');
          break;
        }
        if (!stage.hasImage) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        try {
          const source = detectorState.predictCanvas() ?? stage.cleanFrameCanvas();
          const result = await modelState.predict(source);
          this.hooks.log(
            `Predicted ${result.className} · ${(result.probability * 100).toFixed(0)}%`,
            'info',
          );
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Prediction failed: ${reason}`, 'error');
        }
        break;
      }
      case 'model_threshold': {
        const value = this.numberField(block, 'VALUE', 0.7);
        modelState.setThreshold(value);
        this.hooks.log(`Model threshold ${value.toFixed(2)}`, 'info');
        break;
      }
      case 'model_smooth': {
        const frames = this.numberField(block, 'FRAMES', 5);
        modelState.setSmooth(frames);
        this.hooks.log(`Model smoothing ${Math.max(1, Math.min(20, Math.round(frames)))} frames`, 'info');
        break;
      }

      /* ------------------------------- object ---------------------------- */
      case 'object_load': {
        const kind = String(block.getFieldValue('KIND') ?? 'coco') as ObjectKind;
        const url = String(block.getFieldValue('URL') ?? '').trim();
        if (kind === 'tfjs' && !url) {
          this.hooks.log('Give a model.json or folder URL for the custom detector.', 'warn');
          break;
        }
        try {
          this.hooks.log(
            kind === 'coco' ? 'Loading COCO-SSD…' : 'Loading custom object model…',
            'info',
          );
          const labels = await detectorState.load(kind, url);
          const info = detectorState.getModelInfo();
          this.hooks.log(
            `Object model ready · ${info || `${labels.length} label${labels.length === 1 ? '' : 's'}`}`,
            'ok',
          );
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Object model load failed: ${reason}`, 'error');
        }
        break;
      }
      case 'object_detect': {
        if (!detectorState.isLoaded) {
          this.hooks.log('Load an object model before detecting.', 'warn');
          break;
        }
        if (!stage.hasImage) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        detectorState.clearCrop();
        try {
          const results = await detectorState.detect(stage.frameCanvas);
          stage.redraw();
          if (detectorState.shouldDrawBoxes) {
            drawDetections(stage.frameCanvas, results);
            stage.refresh();
          }
          this.hooks.log(
            results.length
              ? `Detected ${results.length} object${results.length === 1 ? '' : 's'}`
              : 'No objects detected',
            results.length ? 'ok' : 'warn',
          );
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Detection failed: ${reason}`, 'error');
        }
        break;
      }
      case 'object_draw': {
        const on = String(block.getFieldValue('STATE') ?? 'on') === 'on';
        detectorState.setDrawBoxes(on);
        if (stage.hasImage) {
          stage.redraw();
          if (on) {
            drawDetections(stage.frameCanvas, detectorState.getResults());
            stage.refresh();
          }
        }
        this.hooks.log(`Box overlay ${on ? 'on' : 'off'}`, 'info');
        break;
      }
      case 'object_threshold': {
        const value = this.numberField(block, 'VALUE', 0.35);
        detectorState.setScoreThreshold(value);
        this.hooks.log(`Object confidence threshold ${value.toFixed(2)}`, 'info');
        break;
      }
      case 'object_crop': {
        const label = String(block.getFieldValue('LABEL') ?? 'any');
        if (!stage.frame) {
          this.hooks.log('Detect an object before cropping.', 'warn');
          break;
        }
        const crop = detectorState.crop(stage.frame, label);
        if (!crop) {
          detectorState.clearCrop();
          this.hooks.log(`No “${label}” detection to crop.`, 'warn');
          break;
        }
        detectorState.setCrop(crop);
        stage.setImage(crop, `Crop · ${label}`);
        this.hooks.log(`Cropped “${label}” (${crop.width}×${crop.height})`, 'ok');
        break;
      }

      /* --------------------------- disease spots ------------------------- */
      case 'spots_find': {
        if (!stage.frame) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        const minArea = this.numberField(block, 'MIN', 0.3);
        // If a classifier is loaded but has not run yet, classify once so the
        // healthy / diseased decision and the box caption are available.
        if (modelState.isLoaded && modelState.getLabel() === '—' && stage.hasImage) {
          try {
            await modelState.predict(detectorState.predictCanvas() ?? stage.cleanFrameCanvas());
          } catch {
            /* keep going with the colour finder */
          }
        }
        const found = spotState.find(stage.frame, minArea);
        const label = modelState.isLoaded ? modelState.getLabel() : '';
        // The colour finder decides where the boxes go. The classifier is only
        // used for the caption, so boxes still appear when the model says
        // "Unknown" or cannot name the disease.
        stage.redraw();
        if (spotState.shouldDrawBoxes) {
          const caption = label && label !== '—' && label !== 'Unknown' ? label : 'disease';
          drawSpots(stage.frameCanvas, spotState.getSpots(), caption);
          stage.refresh();
        }
        const count = spotState.count();
        this.hooks.log(
          count
            ? `Found ${count} disease spot${count === 1 ? '' : 's'} · ${found.areaPercent}% of leaf`
            : 'No disease patches found — lower min size %, fill the frame with the leaf, or use a sharper photo',
          count ? 'ok' : 'warn',
        );
        break;
      }
      case 'spots_draw': {
        const on = String(block.getFieldValue('STATE') ?? 'on') === 'on';
        spotState.setDrawBoxes(on);
        if (stage.hasImage) {
          stage.redraw();
          if (on) {
            const raw = modelState.isLoaded ? modelState.getLabel() : '';
            drawSpots(stage.frameCanvas, spotState.getSpots(), raw && raw !== '—' ? raw : 'disease');
          }
          stage.refresh();
        }
        this.hooks.log(`Spot boxes ${on ? 'on' : 'off'}`, 'info');
        break;
      }

      default:
        this.hooks.log(`Unknown block “${block.type}”`, 'warn');
    }
  }

  private startCameraStream(video: HTMLVideoElement, label: string, processBlocks: Blockly.Block[] = []) {
    const interval = 1000 / 15;
    this.cameraInterval = window.setInterval(async () => {
      if (this.signal.aborted) {
        this.stopCameraStream();
        return;
      }
      if (stage.frame !== this.cameraLastPushed) return; // stage modified by a block, skip
      const w = stage.width;
      const h = stage.height;
      if (w === 0 || h === 0) return;
      stage.pushSourceFrame(video, label);
      this.cameraLastPushed = stage.frame;
      // Apply image processing + human-body/display blocks
      this.applyProcessingBlocks(processBlocks);
      await this.applyLiveVisionBlocks(processBlocks);
      if (processBlocks.length > 0) {
        this.cameraLastPushed = stage.frame;
      }
    }, interval);
    // Do NOT register cleanup — stream keeps running after executor finishes.
    // Stop on abort:
    this.signal.addEventListener('abort', () => this.stopCameraStream(), { once: true });
  }

  private startSimulatedCameraStream(processBlocks: Blockly.Block[] = []) {
    const samples = ['color-chart', 'shapes', 'sunset', 'fruit']
      .map((id) => getSample(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    if (!samples.length) return;

    let index = 0;
    const interval = 1000 / 2; // change image every 2s
    this.cameraInterval = window.setInterval(async () => {
      if (this.signal.aborted) {
        this.stopCameraStream();
        return;
      }
      if (stage.frame !== this.cameraLastPushed) return; // stage modified, skip
      const sample = samples[index % samples.length];
      index += 1;
      try {
        const image = await loadImageElement(sample.url);
        if (this.signal.aborted) return;
        if (stage.frame !== this.cameraLastPushed) return;
        stage.setImage(image, `Camera on · ${sample.name}`);
        this.cameraLastPushed = stage.frame;
        // Apply image processing + human-body/display blocks
        this.applyProcessingBlocks(processBlocks);
        await this.applyLiveVisionBlocks(processBlocks);
        if (processBlocks.length > 0) {
          this.cameraLastPushed = stage.frame;
        }
      } catch {
        /* ignore */
      }
    }, interval);
    // Do NOT register cleanup — stream keeps running after executor finishes.
    this.signal.addEventListener('abort', () => this.stopCameraStream(), { once: true });
  }

  private stopCameraStream() {
    if (this.cameraInterval !== null) {
      clearInterval(this.cameraInterval);
      this.cameraInterval = null;
    }
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach((track) => track.stop());
      this.cameraStream = null;
    }
  }

  private async drawShape(block: Blockly.Block, quiet = false, refresh = true) {
    if (!stage.hasImage) {
      if (!quiet) this.hooks.log('Load an image or turn on the camera first.', 'warn');
      return;
    }
    const ctx = stage.frameCanvas.getContext('2d');
    if (!ctx) return;

    const read = async (name: string) => {
      const raw = await this.evaluate(block.getInputTargetBlock(name));
      const value = Number(raw);
      return Number.isFinite(value) ? value : 0;
    };

    const colour = String(block.getFieldValue('COLOUR') ?? '#FFFFFF');
    const thickness = Math.max(1, Math.min(20, this.numberField(block, 'THICKNESS', 2)));

    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = thickness;
    ctx.lineCap = 'round';

    if (block.type === 'display_draw_box') {
      const x = await read('X');
      const y = await read('Y');
      const width = Math.max(0, await read('W'));
      const height = Math.max(0, await read('H'));
      ctx.strokeRect(x, y, width, height);
      if (!quiet) this.hooks.log(`Drew box at ${Math.round(x)}, ${Math.round(y)}`, 'info');
    } else if (block.type === 'display_draw_line') {
      const x1 = await read('X1');
      const y1 = await read('Y1');
      const x2 = await read('X2');
      const y2 = await read('Y2');
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (!quiet) this.hooks.log('Drew a line on the preview', 'info');
    } else if (block.type === 'display_draw_circle') {
      const x = await read('X');
      const y = await read('Y');
      const radius = Math.max(0, await read('R'));
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      if (!quiet) this.hooks.log('Drew a circle on the preview', 'info');
    }

    ctx.restore();
    if (refresh) stage.refresh();
  }

  private downloadStageImage(name: string) {    if (!stage.frameCanvas) return;
    const canvas = stage.frameCanvas;
    const link = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    link.download = `${name}-${timestamp}.png`;
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    this.hooks.log(`Snapshot saved as ${link.download}`, 'ok');
  }

  /** Apply a list of image-processing blocks to the current stage frame. */
  private applyProcessingBlocks(blocks: Blockly.Block[]) {
    for (const block of blocks) {
      switch (block.type) {
        case 'image_rgb': {
          const frame = stage.frame;
          if (!frame) break;
          const r = this.numberField(block, 'R', 100);
          const g = this.numberField(block, 'G', 100);
          const b = this.numberField(block, 'B', 100);
          stage.pushFrame(applyChannelGain(frame, r, g, b));
          break;
        }
        case 'image_grayscale': {
          const frame = stage.frame;
          if (!frame) break;
          const method = String(block.getFieldValue('METHOD')) as GrayscaleMethod;
          stage.pushFrame(toGrayscale(frame, method));
          break;
        }
        case 'image_threshold': {
          const frame = stage.frame;
          if (!frame) break;
          const level = this.numberField(block, 'LEVEL', 128);
          const method = String(block.getFieldValue('METHOD')) as ThresholdMethod;
          stage.pushFrame(thresholdImage(frame, level, method));
          break;
        }
        case 'image_edge': {
          const frame = stage.frame;
          if (!frame) break;
          const kernel = String(block.getFieldValue('KERNEL')) as EdgeKernel;
          stage.pushFrame(edgeDetect(frame, kernel));
          break;
        }
        case 'image_invert': {
          const frame = stage.frame;
          if (!frame) break;
          stage.pushFrame(invertImage(frame));
          break;
        }
        case 'seg_chroma_key': {
          const frame = stage.frame;
          if (!frame) break;
          const r = this.numberField(block, 'R', 0);
          const g = this.numberField(block, 'G', 255);
          const b = this.numberField(block, 'B', 0);
          const tol = this.numberField(block, 'TOL', 30);
          stage.pushFrame(chromaKey(frame, r, g, b, tol));
          break;
        }
        case 'seg_blur': {
          const frame = stage.frame;
          if (!frame) break;
          const type = String(block.getFieldValue('TYPE')) as 'gaussian' | 'box';
          const size = Number(block.getFieldValue('SIZE'));
          stage.pushFrame(blurImage(frame, size, type));
          break;
        }
        case 'seg_erode': {
          const frame = stage.frame;
          if (!frame) break;
          const iters = this.numberField(block, 'ITERS', 1);
          const size = Number(block.getFieldValue('SIZE'));
          stage.pushFrame(erode(frame, iters, size));
          break;
        }
        case 'seg_dilate': {
          const frame = stage.frame;
          if (!frame) break;
          const iters = this.numberField(block, 'ITERS', 1);
          const size = Number(block.getFieldValue('SIZE'));
          stage.pushFrame(dilate(frame, iters, size));
          break;
        }
        case 'seg_contour': {
          const frame = stage.frame;
          if (!frame) break;
          const minArea = this.numberField(block, 'MINAREA', 100);
          stage.pushFrame(detectContours(frame, 'all', minArea));
          break;
        }
        case 'seg_alpha': {
          const frame = stage.frame;
          if (!frame) break;
          const mode = String(block.getFieldValue('MODE')) as 'set' | 'clear';
          const val = this.numberField(block, 'VAL', 128);
          stage.pushFrame(setAlpha(frame, mode, val));
          break;
        }
        case 'image_transparent': {
          const frame = stage.frame;
          if (!frame) break;
          const level = this.numberField(block, 'LEVEL', 60);
          const mode = String(block.getFieldValue('MODE')) as 'below' | 'above';
          stage.pushFrame(makeTransparent(frame, level, mode));
          break;
        }
      }
    }
  }

  /** Collect every block chained after `first` (image, segmentation, vision, display). */
  private collectDownstreamBlocks(first: Blockly.Block | null): Blockly.Block[] {
    const blocks: Blockly.Block[] = [];
    let next = first?.getNextBlock() ?? null;
    while (next) {
      blocks.push(next);
      next = next.getNextBlock();
    }
    return blocks;
  }

  private lastVisionAt = 0;
  private lastModelAt = 0;
  private lastObjectAt = 0;
  private lastSpotAt = 0;

  /**
   * One round of rock-paper-scissors from the hand in front of the camera.
   * 0-1 fingers = rock, 2-3 = scissors, 4-5 = paper. The computer move is
   * rolled only when the student shows a new sign, so a held hand keeps a
   * stable result instead of flickering on every frame.
   */
  private playRockPaperScissors(): string {
    if (!isHandDetected()) {
      this.rps.player = '';
      return 'Show your hand';
    }
    const fingers = getFingerCount();
    const player = fingers <= 1 ? 'Rock' : fingers <= 3 ? 'Scissors' : 'Paper';
    if (player !== this.rps.player) {
      const moves = ['Rock', 'Paper', 'Scissors'];
      const cpu = moves[Math.floor(Math.random() * moves.length)];
      const beaten: Record<string, string> = {
        Rock: 'Scissors',
        Paper: 'Rock',
        Scissors: 'Paper',
      };
      const result = player === cpu ? 'Draw' : beaten[player] === cpu ? 'You win!' : 'CPU wins';
      this.rps = { player, cpu, result };
      this.hooks.log(`Rock paper scissors · you ${player} vs ${cpu} · ${result}`, 'ok');
    }
    return `${player} vs ${this.rps.cpu} · ${this.rps.result}`;
  }

  /** Run vision + display blocks on each video/camera frame (throttled for detection). */
  private async applyLiveVisionBlocks(blocks: Blockly.Block[]) {
    const analyzeBlocks = blocks.filter(
      (b) =>
        b.type === 'hb_analyze_pose' ||
        b.type === 'hb_analyze_hand' ||
        b.type === 'hb_analyze_face' ||
        // Rock paper scissors needs live hand landmarks too; include it so the
        // game works with just a camera + this block (no separate analyze hand).
        b.type === 'hb_rock_paper_scissors',
    );
    const displayBlocks = blocks.filter(
      (b) =>
        b.type === 'display_value' ||
        b.type === 'hb_show_fingers' ||
        b.type === 'hb_rock_paper_scissors',
    );
    const drawBlocks = blocks.filter(
      (b) =>
        b.type === 'display_draw_box' ||
        b.type === 'display_draw_line' ||
        b.type === 'display_draw_circle' ||
        b.type === 'display_clear_drawings',
    );
    const modelPredictBlocks = blocks.filter((b) => b.type === 'model_predict');
    const modelSettingBlocks = blocks.filter(
      (b) => b.type === 'model_threshold' || b.type === 'model_smooth',
    );
    const objectDetectBlocks = blocks.filter((b) => b.type === 'object_detect');
    const objectDrawBlocks = blocks.filter((b) => b.type === 'object_draw');
    const objectThresholdBlocks = blocks.filter((b) => b.type === 'object_threshold');
    const objectCropBlocks = blocks.filter((b) => b.type === 'object_crop');
    const spotFindBlocks = blocks.filter((b) => b.type === 'spots_find');
    const spotDrawBlocks = blocks.filter((b) => b.type === 'spots_draw');
    if (
      !analyzeBlocks.length &&
      !displayBlocks.length &&
      !drawBlocks.length &&
      !modelPredictBlocks.length &&
      !modelSettingBlocks.length &&
      !objectDetectBlocks.length &&
      !objectDrawBlocks.length &&
      !objectThresholdBlocks.length &&
      !objectCropBlocks.length &&
      !spotFindBlocks.length &&
      !spotDrawBlocks.length
    ) {
      return;
    }

    for (const block of modelSettingBlocks) {
      if (block.type === 'model_threshold') {
        modelState.setThreshold(this.numberField(block, 'VALUE', 0.7));
      } else {
        modelState.setSmooth(this.numberField(block, 'FRAMES', 5));
      }
    }

    for (const block of objectDrawBlocks) {
      detectorState.setDrawBoxes(String(block.getFieldValue('STATE') ?? 'on') === 'on');
    }

    for (const block of objectThresholdBlocks) {
      detectorState.setScoreThreshold(this.numberField(block, 'VALUE', 0.35));
    }

    for (const block of spotDrawBlocks) {
      spotState.setDrawBoxes(String(block.getFieldValue('STATE') ?? 'on') === 'on');
    }

    if (spotFindBlocks.length && stage.hasImage && stage.frame) {
      const now = performance.now();
      if (now - this.lastSpotAt >= 400) {
        this.lastSpotAt = now;
        spotState.find(
          stage.frame,
          this.numberField(spotFindBlocks[0], 'MIN', 0.3),
        );
      }
    }

    if (objectDetectBlocks.length && detectorState.isLoaded && stage.hasImage) {
      const now = performance.now();
      if (now - this.lastObjectAt >= 400) {
        this.lastObjectAt = now;
        detectorState.clearCrop();
        const base = stage.frame;
        if (!base) return;
        try {
          await detectorState.detect(stage.frameCanvas);
          for (const block of objectCropBlocks) {
            const label = String(block.getFieldValue('LABEL') ?? 'any');
            detectorState.setCrop(detectorState.crop(base, label));
          }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Detection failed: ${reason}`, 'error');
        }
      }
      // Redraw the cached boxes every frame so they do not flash between detections.
      if (detectorState.shouldDrawBoxes) {
        drawDetections(stage.frameCanvas, detectorState.getResults());
        stage.refresh();
      }
    } else if (objectDrawBlocks.length && detectorState.shouldDrawBoxes && stage.hasImage) {
      drawDetections(stage.frameCanvas, detectorState.getResults());
      stage.refresh();
    }

    if (
      (spotFindBlocks.length || spotDrawBlocks.length) &&
      spotState.shouldDrawBoxes &&
      stage.hasImage
    ) {
      const raw = modelState.isLoaded ? modelState.getLabel() : '';
      drawSpots(stage.frameCanvas, spotState.getSpots(), raw && raw !== '—' ? raw : 'disease');
      stage.refresh();
    }

    if (modelPredictBlocks.length && modelState.isLoaded && stage.hasImage) {
      const now = performance.now();
      if (now - this.lastModelAt >= 400) {
        this.lastModelAt = now;
        try {
          const source = detectorState.predictCanvas() ?? stage.cleanFrameCanvas();
          await modelState.predict(source);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Prediction failed: ${reason}`, 'error');
        }
      }
    }

    if (analyzeBlocks.length && stage.hasImage) {
      const now = performance.now();
      if (now - this.lastVisionAt >= 400) {
        this.lastVisionAt = now;
        // Hand landmarks are shared by `analyze hand` and the game block, so run
        // each model once per tick even if several blocks use the same output.
        const wantPose = analyzeBlocks.some((b) => b.type === 'hb_analyze_pose');
        const wantHand = analyzeBlocks.some(
          (b) => b.type === 'hb_analyze_hand' || b.type === 'hb_rock_paper_scissors',
        );
        const wantFace = analyzeBlocks.some((b) => b.type === 'hb_analyze_face');
        if (wantPose) {
          const poses = await analyzePose(stage.frameCanvas);
          drawPoseOverlay(stage.frameCanvas, poses);
        }
        if (wantHand) {
          const hands = await analyzeHand(stage.frameCanvas);
          drawHandOverlay(stage.frameCanvas, hands);
        }
        if (wantFace) {
          const faces = await analyzeFace(stage.frameCanvas);
          drawFaceOverlay(stage.frameCanvas, faces);
        }
        stage.refresh();
      }
    }

    // Suppress auto-analysis inside evaluate() — we already analysed above.
    this.inLiveProcessing = true;
    try {
      for (const block of drawBlocks) {
        if (block.type === 'display_clear_drawings') {
          stage.redraw();
        } else {
          await this.drawShape(block, true, false);
        }
      }
      if (drawBlocks.length) stage.refresh();

      for (const block of displayBlocks) {
        let text: string;
        if (block.type === 'hb_rock_paper_scissors') {
          text = this.playRockPaperScissors();
        } else if (block.type === 'hb_show_fingers') {
          text = String(getFingerCount());
        } else {
          const parts: string[] = [];
          for (let i = 0; ; i++) {
            const name = 'VALUE' + (i === 0 ? '' : i);
            if (!block.getInput(name)) break;
            const value = await this.evaluate(block.getInputTargetBlock(name));
            parts.push(value === null || value === undefined ? '-' : String(value));
          }
          text = parts.length ? parts.join(' ') : '-';
        }
        stage.setDisplay(text);
      }
    } finally {
      this.inLiveProcessing = false;
    }
  }

  private inLiveProcessing = false;

  private async tryCamera(): Promise<MediaStream | null> {
    if (!window.isSecureContext) {
      this.hooks.log('Camera requires HTTPS — open the app on a secure URL or localhost', 'error');
      return null;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.hooks.log('Camera API not available in this browser', 'error');
      return null;
    }
    if (this.hooks.getCameraStream) {
      try {
        const provided = await this.hooks.getCameraStream();
        if (provided) return provided;
      } catch {
        /* fall through to the default request */
      }
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: false,
      });
    } catch (error) {
      const reason = error instanceof Error ? error.name : String(error);
      if (reason === 'NotAllowedError') {
        this.hooks.log('Camera permission denied — allow camera access in browser settings', 'error');
      } else if (reason === 'NotFoundError') {
        this.hooks.log('No camera device found on this device', 'warn');
      } else if (reason === 'NotReadableError') {
        this.hooks.log('Camera is in use by another app', 'warn');
      } else if (reason === 'SecurityError') {
        this.hooks.log('Camera requires HTTPS — deploy to a secure URL', 'error');
      } else {
        this.hooks.log(`Camera error: ${reason}`, 'warn');
      }
      return null;
    }
  }

  private async playVideo(url: string, name: string, fps: number, processBlocks: Blockly.Block[] = []) {
    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.playsInline = true;

    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('That video could not be played.'));
    });

    this.addCleanup(() => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    });

    await video.play();
    this.hooks.log(`Playing “${name}” at ${fps} fps`, 'info');

    const interval = 1000 / Math.max(1, Math.min(60, fps));
    let last = 0;

    while (!video.ended) {
      this.checkAborted();
      await this.nextFrame();
      const now = performance.now();
      if (now - last >= interval) {
        last = now;
        stage.pushSourceFrame(video, name);
        // Apply image processing + human-body/display blocks
        this.applyProcessingBlocks(processBlocks);
        await this.applyLiveVisionBlocks(processBlocks);
      }
    }
    // Push one final frame and apply processing
    try {
      stage.pushSourceFrame(video, name);
      this.applyProcessingBlocks(processBlocks);
      await this.applyLiveVisionBlocks(processBlocks);
    } catch {
      /* ignore if video is no longer drawable */
    }
    this.hooks.log('Video finished', 'ok');
  }

  private async streamCamera(fps: number, processBlocks: Blockly.Block[] = []) {
    const stream = await this.tryCamera();
    if (!stream) {
      this.hooks.log('No camera found — showing a simulated live view', 'warn');
      await this.simulateStream(fps, processBlocks);
      return;
    }

    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    await video.play().catch(() => undefined);

    this.addCleanup(() => {
      stream.getTracks().forEach((track) => track.stop());
    });

    this.hooks.log(`Live camera at ${fps} fps`, 'ok');
    const interval = 1000 / Math.max(1, Math.min(60, fps));
    let last = 0;

    while (!this.signal.aborted) {
      await this.nextFrame();
      const now = performance.now();
      if (now - last >= interval) {
        last = now;
        stage.pushSourceFrame(video, 'Live camera');
        // Apply image processing + human-body/display blocks
        this.applyProcessingBlocks(processBlocks);
        await this.applyLiveVisionBlocks(processBlocks);
      }
    }
    throw new StopSignal();
  }

  private async simulateStream(fps: number, processBlocks: Blockly.Block[] = []) {
    const interval = 1000 / Math.max(1, Math.min(60, fps));
    let last = 0;
    let index = 0;
    const images = await Promise.all(
      ['color-chart', 'shapes', 'sunset', 'fruit']
        .map((id) => getSample(id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s))
        .map((s) => loadImageElement(s.url)),
    );
    if (!images.length) return;

    while (!this.signal.aborted) {
      await this.nextFrame();
      const now = performance.now();
      if (now - last >= interval) {
        last = now;
        stage.pushSourceFrame(images[index % images.length], 'Simulated camera');
        index += 1;
        // Apply image processing + human-body/display blocks
        this.applyProcessingBlocks(processBlocks);
        await this.applyLiveVisionBlocks(processBlocks);
      }
    }
    throw new StopSignal();
  }
}
