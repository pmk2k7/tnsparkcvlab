import * as Blockly from 'blockly';
import { stage } from './stage';
import { mapState, type MapLayer } from './mapState';
import { modelState } from './tm';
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
import {
  analyzePose,
  analyzeHand,
  getPoseCount,
  getPoseKeypoint,
  isPoseKeypointDetected,
  isHandDetected,
  getHandKeypoint,
  getFingerCount,
  getHandSign,
  drawPoseOverlay,
  drawHandOverlay,
  isModelsLoading,
} from './humanbody';

export type LogKind = 'info' | 'ok' | 'warn' | 'error';

export type RunHooks = {
  log: (text: string, kind?: LogKind) => void;
  setRunning: (running: boolean) => void;
  highlight: (block: Blockly.BlockSvg | null) => void;
  shutter: () => void;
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
  'display_value',
  'hb_show_fingers',
  'model_predict',
  'model_threshold',
  'model_smooth',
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

  constructor(
    private workspace: Blockly.WorkspaceSvg,
    private hooks: RunHooks,
  ) {}

  get signal() {
    return this.controller.signal;
  }

  stop() {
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

    // Human-body reporters auto-analyse the current frame so they work
    // even without an explicit `analyze pose` / `analyze hand` block.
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
      }
    }

    switch (block.type) {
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
      case 'model_label':
        return modelState.getLabel();
      case 'model_confidence':
        return modelState.getConfidence();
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
        const id = String(block.getFieldValue('SRC'));
        if (id === '__browse__') {
          this.hooks.log('Browse for an image in the block first, then run.', 'warn');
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
          this.hooks.log('Loading hand model… run again in a moment.', 'warn');
          break;
        }
        this.hooks.log('Analyzing hand…', 'info');
        if (stage.frame) stage.pushFrame(stage.frame); // clear old overlay
        const hands = await analyzeHand(stage.frameCanvas);
        drawHandOverlay(stage.frameCanvas, hands);
        stage.refresh();
        this.hooks.log(
          hands.length ? `Hand detected · ${getFingerCount()} fingers · ${getHandSign()}` : 'No hand detected',
          hands.length ? 'ok' : 'warn',
        );
        break;
      }

      /* ------------------------ value-based control ---------------------- */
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
        const value = await this.evaluate(block.getInputTargetBlock('VALUE'));
        const text = value === null || value === undefined ? '—' : String(value);
        stage.setDisplay(text);
        this.hooks.log(`Showing “${text}” on preview`, 'info');
        break;
      }
      case 'hb_show_fingers': {
        const count = getFingerCount();
        stage.setDisplay(String(count));
        this.hooks.log(`Showing finger count: ${count}`, 'info');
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

      /* -------------------------------- model ---------------------------- */
      case 'model_load': {
        const url = String(block.getFieldValue('URL') ?? '').trim();
        if (!url) {
          this.hooks.log('Paste a Teachable Machine model link into the block first.', 'warn');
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
          const result = await modelState.predict(stage.frameCanvas);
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

  private downloadStageImage(name: string) {
    if (!stage.frameCanvas) return;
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

  /** Run vision + display blocks on each video/camera frame (throttled for detection). */
  private async applyLiveVisionBlocks(blocks: Blockly.Block[]) {
    const analyzeBlocks = blocks.filter(
      (b) => b.type === 'hb_analyze_pose' || b.type === 'hb_analyze_hand',
    );
    const displayBlocks = blocks.filter(
      (b) => b.type === 'display_value' || b.type === 'hb_show_fingers',
    );
    const modelPredictBlocks = blocks.filter((b) => b.type === 'model_predict');
    const modelSettingBlocks = blocks.filter(
      (b) => b.type === 'model_threshold' || b.type === 'model_smooth',
    );
    if (
      !analyzeBlocks.length &&
      !displayBlocks.length &&
      !modelPredictBlocks.length &&
      !modelSettingBlocks.length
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

    if (modelPredictBlocks.length && modelState.isLoaded && stage.hasImage) {
      const now = performance.now();
      if (now - this.lastModelAt >= 400) {
        this.lastModelAt = now;
        try {
          await modelState.predict(stage.frameCanvas);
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
        for (const block of analyzeBlocks) {
          if (block.type === 'hb_analyze_pose') {
            const poses = await analyzePose(stage.frameCanvas);
            drawPoseOverlay(stage.frameCanvas, poses);
          } else {
            const hands = await analyzeHand(stage.frameCanvas);
            drawHandOverlay(stage.frameCanvas, hands);
          }
        }
        stage.refresh();
      }
    }

    // Suppress auto-analysis inside evaluate() — we already analysed above.
    this.inLiveProcessing = true;
    try {
      for (const block of displayBlocks) {
        let text: string;
        if (block.type === 'hb_show_fingers') {
          text = String(getFingerCount());
        } else {
          const value = await this.evaluate(block.getInputTargetBlock('VALUE'));
          text = value === null || value === undefined ? '—' : String(value);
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
