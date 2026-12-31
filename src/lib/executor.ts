import * as Blockly from 'blockly';
import { stage } from './stage';
import { mapState, type MapBounds, type MapLayer } from './mapState';
import {
  destination,
  fetchAirQuality,
  fetchWeatherForecast,
  getCloudWind,
  getWeatherValue,
  INDIA_BOUNDS,
} from './weather';
import { fetchRainRadar } from './radar';
import {
  bearingLabel,
  destinationPoint,
  fetchSatelliteClouds,
  formatSatelliteTime,
  measureCloudMotion,
} from './satellite';
import {
  alignImageToReference,
  analyzeSpaceImage,
  compareSpaceFrames,
  computeCraterDistribution,
  computeLineSlice,
  computeRadialProfile,
  drawApertureOverlay,
  drawLightCurveOverlay,
  drawLineSliceOverlay,
  drawRadialProfileOverlay,
  drawScaleAndMeasurement,
  drawSpaceFeatures,
  drawSpacePins,
  drawSpaceTrails,
  drawStarTempCard,
  enhanceSpaceImage,
  exportSpaceReport,
  fetchSpaceData,
  fetchSpaceImageCandidates,
  findSpaceFeatures,
  findSpaceTrails,
  generateFallbackSpaceCanvas,
  loadSpaceImageElement,
  measureAperturePhotometry,
  parseSimpleFits,
  removeSkyGradient,
  spaceState,
  stackSpaceFrames,
  type SpaceDataKind,
  type SpaceEnhanceMode,
  type SpaceFeatureMode,
  type SpaceImageSource,
  type SpaceReportFormat,
  type SpaceSensitivity,
} from './space';
import { modelState } from './tm';
import {
  detectorState,
  drawDetections,
  colourInBox,
  trafficSignalInBox,
  type ObjectKind,
} from './detector';
import { trackerState, updateTrackedPoint, drawTrackMarkers } from './tracker';
import { roiState } from './roiTracker';
import { drawSpots, spotState, type RegionMode } from './spots';
import {
  formatArea,
  intersectionBox,
  manualBoxState,
  normaliseBox,
  overlapReport,
  type PixelBox,
} from './boxes';
import { counterState } from './counter';
import { smartTrackerState, type TrackBox } from './smartTracker';
import { videoControl } from './videoControl';
import {
  applyChannelGain,
  adjustBrightnessContrast,
  adjustHsv,
  adjustLab,
  blurImage,
  chromaKey,
  colorRangeMask,
  detectContours,
  dilate,
  cannyEdge,
  edgeDetect,
  falseColor,
  erode,
  drawHistogram,
  histogramEqualize,
  invertImage,
  makeTransparent,
  morphology,
  removeSmallRegions,
  setAlpha,
  thresholdImage,
  toGrayscale,
  type EdgeKernel,
  type GrayscaleMethod,
  type ThresholdMethod,
} from './imageops';
import {
  getSample,
  getVideo,
  loadImageElement,
  pickRandomSample,
  addSnapshotSample,
} from './samples';
import { playAlertSound } from './sound';
import {
  analyzePose,
  analyzeHand,
  analyzeFace,
  getPoseCount,
  getPoseKeypoint,
  isPoseKeypointDetected,
  isPoseLying,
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

/** `human` properties that need the pose, hand or face model. */
const HUMAN_POSE_PROPS = new Set(['people', 'lying']);
const HUMAN_HAND_PROPS = new Set(['hand_found', 'fingers', 'sign']);
const HUMAN_FACE_PROPS = new Set([
  'faces',
  'face_x',
  'face_y',
  'face_w',
  'face_h',
  'same_face',
  'face_match',
]);

/** Block types already applied per frame by a live media stream. */
const STREAM_HANDLED = new Set([
  'image_rgb',
  'image_brightness_contrast',
  'image_grayscale',
  'image_hsv',
  'image_lab',
  'image_false_color',
  'image_compare',
  'image_profile',
  'image_histogram',
  'image_hist_equalize',
  'image_histogram_view',
  'image_threshold',
  'image_edge',
  'image_canny',
  'image_invert',
  'image_transparent',
  'seg_chroma_key',
  'seg_color_mask',
  'seg_blur',
  'seg_erode',
  'seg_dilate',
  'seg_morphology',
  'seg_remove_small',
  'seg_contour',
  'seg_alpha',
  'hb_analyze',
  'hb_analyze_pose',
  'hb_analyze_hand',
  'hb_analyze_face',
  'display_value',
  'display_measure',
  'display_measure_objects',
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
  'object_classify',
  'spots_find',
  'spots_draw',
  'box_manual',
  'box_overlap_show',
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
  private soundAt = new Map<string, number>();
  private objectDetectBusy = false;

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
      return Math.abs(centreLat - mapState.lat) < 0.05 && Math.abs(centreLon - mapState.lon) < 0.05;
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

  /* ----------------------------- human body ---------------------------- */

  private async runPoseAnalysis() {
    if (!stage.hasImage) {
      this.hooks.log('Load an image or turn on the camera first.', 'warn');
      return;
    }
    if (isModelsLoading()) {
      this.hooks.log('Loading pose model… run again in a moment.', 'warn');
      return;
    }
    this.hooks.log('Analyzing pose…', 'info');
    if (stage.frame) stage.pushFrame(stage.frame); // clear old overlay
    const poses = await analyzePose(stage.frameCanvas);
    drawPoseOverlay(stage.frameCanvas, poses);
    stage.refresh();
    this.hooks.log(
      `Pose: ${poses.length} person${poses.length === 1 ? '' : 's'} detected`,
      poses.length ? 'ok' : 'warn',
    );
  }

  private async runHandAnalysis() {
    if (!stage.hasImage) {
      this.hooks.log('Load an image or turn on the camera first.', 'warn');
      return;
    }
    if (isModelsLoading()) {
      this.hooks.log('Loading hand model… run again in a moment.', 'warn');
      return;
    }
    this.hooks.log('Analyzing hand…', 'info');
    if (stage.frame) stage.pushFrame(stage.frame); // clear old overlay
    const hands = await analyzeHand(stage.frameCanvas);
    drawHandOverlay(stage.frameCanvas, hands);
    stage.refresh();
    this.hooks.log(
      hands.length
        ? `Hand detected · ${getFingerCount()} fingers · ${getHandSign()}`
        : 'No hand detected',
      hands.length ? 'ok' : 'warn',
    );
  }

  private async runFaceAnalysis() {
    if (!stage.hasImage) {
      this.hooks.log('Load an image or turn on the camera first.', 'warn');
      return;
    }
    this.hooks.log('Analyzing face…', 'info');
    if (stage.frame) stage.pushFrame(stage.frame);
    const faces = await analyzeFace(stage.frameCanvas);
    drawFaceOverlay(stage.frameCanvas, faces);
    stage.refresh();
    this.hooks.log(
      faces.length ? `Found ${faces.length} face(s)` : 'No face detected',
      faces.length ? 'ok' : 'warn',
    );
  }

  /* --------------------------------- sat ------------------------------ */

  private async showForecastCloudCover(hourInput: number) {
    mapState.activate();
    if (!mapState.forecast) {
      this.hooks.log('Fetch the 3-day weather first.', 'warn');
      return;
    }
    const hour = Math.max(0, hourInput);
    const cover = getWeatherValue(mapState.forecast, 'cloud_cover', hour);
    mapState.clearCloudAnimation();
    mapState.clearSatelliteAnimation();
    mapState.clearSatelliteClouds();
    mapState.setSelectedHour(hour);
    mapState.setCloudCover(hour, cover);
    this.hooks.log(`Cloud cover ${cover}% at hour ${Math.round(hour)}`, 'ok');
  }

  private async startForecastCloudAnimation(hourInput: number, hoursInput: number) {
    mapState.activate();
    if (!mapState.forecast) {
      this.hooks.log('Fetch the 3-day weather first.', 'warn');
      return;
    }
    const available = mapState.forecast.hourly.time.length;
    const hour = Math.max(0, Math.min(Math.max(0, available - 3), hourInput));
    const requested = Math.max(2, Math.round(hoursInput));
    const hours = Math.max(2, Math.min(requested, available - hour));

    mapState.clearCloudCover();
    mapState.clearSatelliteAnimation();
    mapState.clearSatelliteClouds();
    mapState.setCloudAnimation({ startHour: hour, hours, frameMs: 420 });
    this.hooks.log(`Cloud animation: ${hours} hours from hour ${Math.round(hour)}`, 'ok');
  }

  private async stopForecastCloudAnimation() {
    mapState.activate();
    mapState.clearCloudAnimation();
    this.hooks.log('Cloud animation stopped', 'info');
  }

  /**
   * Show real Himawari-9 clouds. `hours` 0 shows the latest frame only; a
   * larger span fetches a few frames and animates them.
   */
  private async showSatelliteClouds(hoursInput: number, stepInput: number) {
    mapState.activate();
    // The satellite overlay is the real cloud field; hide the model patch
    // so the two do not overlap on the map.
    mapState.clearCloudCover();
    mapState.clearCloudAnimation();
    mapState.clearCloudPath();

    if (hoursInput <= 0) {
      this.hooks.log('Fetching live satellite clouds…', 'info');
      try {
        const bounds = await this.currentMapBounds();
        const set = await fetchSatelliteClouds(
          bounds,
          { hours: 0, stepMinutes: 30, style: mapState.satelliteStyle },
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
      return;
    }

    const hours = Math.max(1, Math.min(24, Math.round(hoursInput)));
    const step = Math.max(10, Math.min(120, Math.round(stepInput)));
    this.hooks.log(`Fetching ${hours} h of real satellite frames (every ${step} min)…`, 'info');
    try {
      const bounds = await this.currentMapBounds();
      const set = await fetchSatelliteClouds(
        bounds,
        { hours, stepMinutes: step, style: mapState.satelliteStyle },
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
  }

  private async clearSatelliteClouds() {
    mapState.activate();
    mapState.clearSatelliteAnimation();
    mapState.clearSatelliteClouds();
    this.hooks.log('Satellite clouds cleared', 'info');
  }

  private async showCloudPath(hourInput: number, hoursInput: number, stepInput: number) {
    mapState.activate();
    const hour = Math.max(0, Math.round(hourInput));
    const hours = Math.max(1, Math.min(6, Math.round(hoursInput)));
    const stepMinutes = Math.max(10, Math.min(120, Math.round(stepInput)));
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
      const summary = points.map((p) => `${p.timeLabel}→${p.distanceKm}km`).join(', ');
      this.hooks.log(
        `Cloud path · observed ${bearingLabel(motion.bearing)} ${Math.round(motion.bearing)}° · ${motion.speedKmh.toFixed(1)} km/h · ${summary}`,
        'ok',
      );
      return;
    }

    // Fallback: 700 hPa / 10 m model wind.
    if (!mapState.forecast) {
      this.hooks.log(
        'Show live satellite clouds (2+ frames) or fetch 3-day weather first.',
        'warn',
      );
      return;
    }
    mapState.setSelectedHour(hour);
    const wind = getCloudWind(mapState.forecast, hour);
    if (!wind) {
      this.hooks.log('No wind data available for cloud path.', 'warn');
      return;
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
    this.soundAt.clear();
    detectorState.resetRun();
    spotState.resetRun();
    manualBoxState.resetRun();
    roiState.resetForRun();
    counterState.reset();
    smartTrackerState.resetRun();
    this.objectDetectBusy = false;
    this.hooks.setRunning(true);
    this.hooks.log('Run started', 'info');

    try {
      await this.executeChain(hat.getNextBlock());
      this.hooks.log('Run finished', 'ok');
    } catch (error) {
      if (error instanceof StopSignal) {
        this.hooks.log(error.message || 'Stopped', 'warn');
      } else {
        this.hooks.log(error instanceof Error ? error.message : String(error), 'error');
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

  /**
   * Read one property of an object detection for the unified `object value`
   * block. `label` selects the class to look at (`any` = best of all boxes).
   */
  private objectValue(prop: string, label: string) {
    const found = detectorState.best(label);
    switch (prop) {
      case 'count':
        return detectorState.count(label);
      case 'summary':
        return detectorState.summary();
      case 'types':
        return detectorState.types();
      case 'label':
        return found ? found.label : '';
      case 'class':
        return found?.classLabel ?? '';
      case 'class_confidence':
        return found?.classConfidence ?? 0;
      case 'x':
        return found ? Math.round(found.x) : 0;
      case 'y':
        return found ? Math.round(found.y) : 0;
      case 'w':
        return found ? Math.round(found.width) : 0;
      case 'h':
        return found ? Math.round(found.height) : 0;
      case 'confidence':
        return found ? found.confidence : 0;
      case 'colour':
        return found && stage.frame ? colourInBox(stage.frame, found).name : 'unknown';
      case 'signal':
        return found && stage.frame ? trafficSignalInBox(stage.frame, found) : 'UNKNOWN';
      case 'found':
        return detectorState.found(label);
      default:
        return 0;
    }
  }

  /** Evaluate a reporter / boolean block to a plain JS value. */
  private async evaluate(block: Blockly.Block | null): Promise<unknown> {
    if (!block) return null;

    // Human-body / vision reporters auto-analyse the current frame.
    // (Skipped during live video/camera where analysis is already throttled.)
    if (!this.inLiveProcessing && block.type.startsWith('hb_') && stage.hasImage) {
      const prop = String(block.getFieldValue('PROP') ?? '');
      const target = String(block.getFieldValue('TARGET') ?? '');
      if (block.type === 'hb_value') {
        if (HUMAN_POSE_PROPS.has(prop)) await analyzePose(stage.frameCanvas);
        else if (HUMAN_HAND_PROPS.has(prop)) await analyzeHand(stage.frameCanvas);
        else if (HUMAN_FACE_PROPS.has(prop)) await analyzeFace(stage.frameCanvas);
      } else if (block.type === 'hb_point') {
        if (target.startsWith('pose:')) await analyzePose(stage.frameCanvas);
        else if (target.startsWith('hand:')) await analyzeHand(stage.frameCanvas);
        else if (target.startsWith('face:')) await analyzeFace(stage.frameCanvas);
      } else if (
        block.type === 'hb_pose_count' ||
        block.type === 'hb_pose_x' ||
        block.type === 'hb_pose_y' ||
        block.type === 'hb_pose_detected' ||
        block.type === 'hb_pose_lying'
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
      case 'hb_pose_lying':
        return isPoseLying();
      case 'hb_value': {
        const prop = String(block.getFieldValue('PROP') ?? 'people');
        switch (prop) {
          case 'people':
            return getPoseCount();
          case 'lying':
            return isPoseLying();
          case 'hand_found':
            return isHandDetected();
          case 'fingers':
            return getFingerCount();
          case 'sign':
            return getHandSign();
          case 'faces':
            return getFaceCount();
          case 'face_x':
            return Math.round(getFaceBox(0)?.x ?? 0);
          case 'face_y':
            return Math.round(getFaceBox(0)?.y ?? 0);
          case 'face_w':
            return Math.round(getFaceBox(0)?.width ?? 0);
          case 'face_h':
            return Math.round(getFaceBox(0)?.height ?? 0);
          case 'same_face':
            return isSameFace(0);
          case 'face_match':
            return getFaceMatchScore(0);
          default:
            return 0;
        }
      }
      case 'hb_point': {
        const prop = String(block.getFieldValue('PROP') ?? 'x');
        const target = String(block.getFieldValue('TARGET') ?? 'pose:nose');
        const [group, name = ''] = target.split(':');
        if (group === 'hand') {
          if (prop === 'detected') return isHandDetected();
          const kp = getHandKeypoint(name);
          return kp ? Math.round(prop === 'y' ? kp.y : kp.x) : 0;
        }
        if (group === 'face') {
          const point = getFacePoint(name, 0);
          if (prop === 'detected') return Boolean(point);
          return Math.round(prop === 'y' ? (point?.y ?? 0) : (point?.x ?? 0));
        }
        if (prop === 'detected') return isPoseKeypointDetected(name);
        const kp = getPoseKeypoint(name);
        return kp ? Math.round(prop === 'y' ? kp.y : kp.x) : 0;
      }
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
      case 'logic_condition':
        return this.condition(block);
      case 'display_text':
        return String(block.getFieldValue('TEXT') ?? '');
      case 'model_label':
        return modelState.getLabel();
      case 'model_label_is': {
        const want = String(block.getFieldValue('LABEL') ?? '')
          .trim()
          .toLowerCase();
        const got = String(modelState.getLabel() ?? '')
          .trim()
          .toLowerCase();
        return want.length > 0 && got === want;
      }
      case 'model_confidence':
        return modelState.getConfidence();
      case 'model_value': {
        return String(block.getFieldValue('PROP') ?? 'label') === 'confidence'
          ? modelState.getConfidence()
          : modelState.getLabel();
      }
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
      case 'object_class_count':
        return detectorState.classCount(
          String(block.getFieldValue('LABEL') ?? 'any'),
          String(block.getFieldValue('CLASS') ?? ''),
        );
      case 'object_value':
        return this.objectValue(
          String(block.getFieldValue('PROP') ?? 'count'),
          String(block.getFieldValue('LABEL') ?? 'any'),
        );
      case 'spots_value': {
        const prop = String(block.getFieldValue('PROP') ?? 'count');
        if (prop === 'area') return spotState.area();
        if (prop === 'count') return spotState.count();
        const spots = spotState.getSpots();
        if (!spots.length) return 0;
        const best = spots.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
        if (prop === 'x') return Math.round(best.x);
        if (prop === 'y') return Math.round(best.y);
        if (prop === 'width') return Math.round(best.width);
        if (prop === 'height') return Math.round(best.height);
        if (prop === 'x2') return Math.round(best.x + best.width);
        if (prop === 'y2') return Math.round(best.y + best.height);
        return 0;
      }
      case 'box_overlap_value':
        return this.overlapValue(String(block.getFieldValue('PROP') ?? 'iou'));
      case 'roi_value':
        return roiState.value(
          String(block.getFieldValue('PROP') ?? 'count'),
          String(block.getFieldValue('ROI') ?? 'any'),
        );
      case 'spots_count':
        return spotState.count();
      case 'counter_count':
        return this.getCrossingCount();
      case 'spots_area':
        return spotState.area();
      case 'sat_weather_value':
        return getWeatherValue(
          mapState.forecast,
          String(block.getFieldValue('METRIC') ?? 'cloud_cover'),
          this.numberField(block, 'HOUR', 0),
          mapState.airQuality,
        );
      case 'spc_image_info':
        return spaceState.getImageInfo(String(block.getFieldValue('FIELD') ?? 'title'));
      case 'spc_analysis_value':
        return spaceState.getAnalysisValue(String(block.getFieldValue('METRIC') ?? 'star_count'));
      case 'spc_data_value':
        return spaceState.getDataValue(String(block.getFieldValue('METRIC') ?? 'asteroid_count'));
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
      case 'control_wait_until_value': {
        while (!(await this.evaluate(block.getInputTargetBlock('COND')))) {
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
      case 'control_repeat_until_value': {
        for (let i = 0; i < FOREVER_CAP; i++) {
          this.checkAborted();
          if (await this.evaluate(block.getInputTargetBlock('COND'))) break;
          await this.executeChain(block.getInputTargetBlock('DO'));
          await this.sleep(0);
        }
        break;
      }
      case 'control_stop_all':
        throw new StopSignal('Stopped by the “stop all” block');

      /* ---------------------------- variables --------------------------- */
      case 'variables_set': {
        const id = String(block.getFieldValue('VAR') ?? '');
        const value = await this.evaluate(block.getInputTargetBlock('VALUE'));
        const previous = this.variables.get(id);
        this.variables.set(id, value);
        if (!this.inLiveProcessing || previous !== value) {
          this.hooks.log(`${this.variableName(id)} = ${this.formatValue(value)}`, 'info');
        }
        break;
      }
      case 'math_change': {
        const id = String(block.getFieldValue('VAR') ?? '');
        const delta = Number(await this.evaluate(block.getInputTargetBlock('DELTA'))) || 0;
        const current = Number(this.variables.get(id) ?? 0) || 0;
        const next = current + delta;
        this.variables.set(id, next);
        if (!this.inLiveProcessing) this.hooks.log(`${this.variableName(id)} = ${next}`, 'info');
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
          this.hooks.log(
            'Choose Browse… in the load image block, pick a picture, then run.',
            'warn',
          );
          break;
        }
        if (id === '__none__') {
          this.hooks.log(
            'Choose a picture in the load image block (Choose image… / Browse…).',
            'warn',
          );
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
          const snap = addSnapshotSample(
            snapshotUrl,
            `Snapshot ${new Date().toLocaleTimeString()}`,
          );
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
        await this.playVideo(
          clip.url,
          clip.name,
          this.numberField(block, 'FPS', 24),
          processBlocks,
        );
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
        this.hooks.log(`RGB R ${r}% G ${g}% B ${b}%`, 'info');
        break;
      }
      case 'image_brightness_contrast': {
        const frame = this.requireFrame();
        if (!frame) break;
        const brightness = this.numberField(block, 'BRIGHTNESS', 0);
        const contrast = this.numberField(block, 'CONTRAST', 0);
        stage.pushFrame(adjustBrightnessContrast(frame, brightness, contrast));
        this.hooks.log(`Brightness ${brightness}, Contrast ${contrast}`, 'info');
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
      case 'image_hsv': {
        const frame = this.requireFrame();
        if (!frame) break;
        const h = this.numberField(block, 'H', 0);
        const s = this.numberField(block, 'S', 100);
        const v = this.numberField(block, 'V', 100);
        stage.pushFrame(adjustHsv(frame, h, s, v));
        this.hooks.log(`HSV adjust H${h} S${s}% V${v}%`, 'info');
        break;
      }
      case 'image_lab': {
        const frame = this.requireFrame();
        if (!frame) break;
        const l = this.numberField(block, 'L', 0);
        const a = this.numberField(block, 'A', 0);
        const bv = this.numberField(block, 'B', 0);
        stage.pushFrame(adjustLab(frame, l, a, bv));
        this.hooks.log(`LAB adjust L${l} A${a} B${bv}`, 'info');
        break;
      }
      case 'image_false_color': {
        const frame = this.requireFrame();
        if (!frame) break;
        const r = String(block.getFieldValue('R') ?? 'r') as 'r' | 'g' | 'b';
        const g = String(block.getFieldValue('G') ?? 'g') as 'r' | 'g' | 'b';
        const b = String(block.getFieldValue('B') ?? 'b') as 'r' | 'g' | 'b';
        stage.pushFrame(falseColor(frame, r, g, b));
        this.hooks.log(
          `False color R<-${r.toUpperCase()} G<-${g.toUpperCase()} B<-${b.toUpperCase()}`,
          'info',
        );
        break;
      }
      case 'image_compare': {
        const frame = this.requireFrame();
        if (!frame) break;
        const split = Math.max(0, Math.min(100, this.numberField(block, 'SPLIT', 50))) / 100;
        const out = new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
        const src = stage.sourceCanvas;
        const tmp = document.createElement('canvas');
        tmp.width = out.width;
        tmp.height = out.height;
        const tctx = tmp.getContext('2d')!;
        tctx.drawImage(src, 0, 0, out.width, out.height);
        const orig = tctx.getImageData(0, 0, out.width, out.height).data;
        const d = out.data;
        const cut = Math.round(out.width * split);
        for (let y = 0; y < out.height; y++) {
          for (let x = 0; x < cut; x++) {
            const i = (y * out.width + x) * 4;
            d[i] = orig[i];
            d[i + 1] = orig[i + 1];
            d[i + 2] = orig[i + 2];
            d[i + 3] = orig[i + 3];
          }
        }
        stage.pushFrame(out);
        this.hooks.log(`Compare split ${Math.round(split * 100)}%`, 'info');
        break;
      }
      case 'image_profile': {
        const frame = this.requireFrame();
        if (!frame) break;
        const x1 = this.numberField(block, 'X1', 0),
          y1 = this.numberField(block, 'Y1', 0),
          x2 = this.numberField(block, 'X2', 100),
          y2 = this.numberField(block, 'Y2', 100);
        const out = new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
        const ctx = ((): CanvasRenderingContext2D | null => {
          const c = document.createElement('canvas');
          c.width = out.width;
          c.height = out.height;
          const cx = c.getContext('2d');
          if (!cx) return null;
          cx.putImageData(out, 0, 0);
          return cx;
        })();
        if (ctx) {
          ctx.strokeStyle = '#ffeb3b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
          // profile plot
          const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
          const vals: number[] = [];
          for (let i = 0; i < n; i++) {
            const t = i / (n - 1);
            const x = Math.round(x1 + (x2 - x1) * t);
            const y = Math.round(y1 + (y2 - y1) * t);
            const idx =
              (Math.max(0, Math.min(out.height - 1, y)) * out.width +
                Math.max(0, Math.min(out.width - 1, x))) *
              4;
            vals.push(
              Math.round(
                0.299 * out.data[idx] + 0.587 * out.data[idx + 1] + 0.114 * out.data[idx + 2],
              ),
            );
          }
          const pw = Math.min(260, out.width - 20),
            ph = 100,
            ox = 10,
            oy = out.height - 10;
          ctx.fillStyle = 'rgba(0,0,0,0.55)';
          ctx.fillRect(ox - 4, oy - ph - 10, pw + 8, ph + 14);
          ctx.strokeStyle = '#00e676';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          vals.forEach((v, i) => {
            const px = ox + (i / (vals.length - 1)) * pw;
            const py = oy - (v / 255) * ph;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          stage.pushFrame(ctx.getImageData(0, 0, out.width, out.height));
        }
        this.hooks.log(`Profile line (${x1},${y1})-(${x2},${y2})`, 'info');
        break;
      }
      case 'image_histogram': {
        const frame = this.requireFrame();
        if (!frame) break;
        const mode = String(block.getFieldValue('MODE') ?? 'equalize');
        if (mode === 'show') {
          stage.pushFrame(drawHistogram(frame));
          this.hooks.log('Histogram view', 'info');
        } else {
          stage.pushFrame(histogramEqualize(frame));
          this.hooks.log('Histogram equalization', 'info');
        }
        break;
      }
      case 'image_hist_equalize': {
        const frame = this.requireFrame();
        if (!frame) break;
        stage.pushFrame(histogramEqualize(frame));
        this.hooks.log('Histogram equalization', 'info');
        break;
      }
      case 'image_histogram_view': {
        const frame = this.requireFrame();
        if (!frame) break;
        stage.pushFrame(drawHistogram(frame));
        this.hooks.log('Histogram view', 'info');
        break;
      }
      case 'image_threshold': {
        const frame = this.requireFrame();
        if (!frame) break;
        const level = this.numberField(block, 'LEVEL', 128);
        const method = String(block.getFieldValue('METHOD')) as ThresholdMethod;
        stage.pushFrame(thresholdImage(frame, level, method));
        this.hooks.log(method === 'otsu' ? 'Threshold (otsu)' : `Threshold at ${level}`, 'info');
        break;
      }
      case 'image_edge': {
        const frame = this.requireFrame();
        if (!frame) break;
        const kernel = String(block.getFieldValue('KERNEL')) as EdgeKernel | 'canny';
        if (kernel === 'canny') {
          const t1 = this.numberField(block, 'T1', 50);
          const t2 = this.numberField(block, 'T2', 150);
          stage.pushFrame(cannyEdge(frame, t1, t2));
          this.hooks.log(`Canny edge (t1=${t1}, t2=${t2})`, 'info');
        } else {
          stage.pushFrame(edgeDetect(frame, kernel));
          this.hooks.log(`Edge detect (${kernel})`, 'info');
        }
        break;
      }
      case 'image_canny': {
        const frame = this.requireFrame();
        if (!frame) break;
        const t1 = this.numberField(block, 'T1', 50);
        const t2 = this.numberField(block, 'T2', 150);
        stage.pushFrame(cannyEdge(frame, t1, t2));
        this.hooks.log(`Canny edge (t1=${t1}, t2=${t2})`, 'info');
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
        this.hooks.log(`Chroma key (R${r} G${g} B${b} tol ${tol})`, 'info');
        break;
      }
      case 'seg_color_mask': {
        const frame = this.requireFrame();
        if (!frame) break;
        const color = String(block.getFieldValue('COLOR') ?? 'green') as
          'green' | 'red' | 'blue' | 'yellow';
        const tol = this.numberField(block, 'TOL', 35);
        stage.pushFrame(colorRangeMask(frame, color, tol));
        this.hooks.log(`Color mask (${color}, tol ${tol})`, 'info');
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
        this.hooks.log(`Dilate x${iters}`, 'info');
        break;
      }
      case 'seg_morphology': {
        const frame = this.requireFrame();
        if (!frame) break;
        const op = String(block.getFieldValue('OP') ?? 'open') as 'open' | 'close';
        const iters = this.numberField(block, 'ITERS', 1);
        const size = Number(block.getFieldValue('SIZE'));
        stage.pushFrame(morphology(frame, op, iters, size));
        this.hooks.log(`Morphology ${op} x${iters}`, 'info');
        break;
      }
      case 'seg_remove_small': {
        const frame = this.requireFrame();
        if (!frame) break;
        const min = this.numberField(block, 'MIN', 0.2);
        stage.pushFrame(removeSmallRegions(frame, min));
        this.hooks.log(`Remove small regions (< ${min}%)`, 'info');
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
      case 'hb_analyze': {
        const mode = String(block.getFieldValue('MODE') ?? 'pose');
        if (mode === 'hand') await this.runHandAnalysis();
        else if (mode === 'face') await this.runFaceAnalysis();
        else await this.runPoseAnalysis();
        break;
      }
      case 'hb_analyze_pose': {
        await this.runPoseAnalysis();
        break;
      }
      case 'hb_analyze_hand': {
        await this.runHandAnalysis();
        break;
      }
      case 'hb_analyze_face': {
        await this.runFaceAnalysis();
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
        const size = String(block.getFieldValue('SIZE') ?? 'small');
        stage.setDisplay(
          text,
          size === 'large' ? 'large' : size === 'medium' ? 'medium' : 'small',
        );
        this.hooks.log(`Showing "${text}" on preview`, 'info');
        break;
      }
      case 'display_alert_sound': {
        const sound = String(block.getFieldValue('SOUND') ?? 'beep');
        const volume = Math.max(0, Math.min(100, this.numberField(block, 'VOLUME', 70)));
        // While a video/camera is playing this block runs on every frame. Keep
        // the alarm from machine-gunning: the same block can sound again after
        // a short pause, so a patient who stays down keeps alerting the nurse.
        const now = performance.now();
        if (this.inLiveProcessing) {
          const last = this.soundAt.get(block.id) ?? 0;
          if (now - last < 1500) break;
        }
        this.soundAt.set(block.id, now);
        try {
          playAlertSound(sound, volume);
          this.hooks.log(`Alert sound: ${sound}`, 'info');
        } catch {
          this.hooks.log('Alert sound is not available in this browser.', 'warn');
        }
        break;
      }
      case 'display_measure': {
        const mode = String(block.getFieldValue('MODE') ?? 'distance');
        const x1 = this.numberField(block, 'X1', 0),
          y1 = this.numberField(block, 'Y1', 0),
          x2 = this.numberField(block, 'X2', 0),
          y2 = this.numberField(block, 'Y2', 0),
          x3 = this.numberField(block, 'X3', 0),
          y3 = this.numberField(block, 'Y3', 0);
        const scale = this.numberField(block, 'SCALE', 1) || 1;
        let msg = '';
        if (mode === 'distance') {
          const d = Math.hypot(x2 - x1, y2 - y1);
          msg = `Distance: ${d.toFixed(2)} px | ${(d / scale).toFixed(4)} km`;
        } else if (mode === 'angle') {
          const v1 = { x: x1 - x2, y: y1 - y2 };
          const v2 = { x: x3 - x2, y: y3 - y2 };
          const ang =
            (Math.acos(
              Math.max(
                -1,
                Math.min(
                  1,
                  (v1.x * v2.x + v1.y * v2.y) /
                    (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1),
                ),
              ),
            ) *
              180) /
            Math.PI;
          msg = `Angle: ${ang.toFixed(2)} deg`;
        } else {
          const r = Math.hypot(x2 - x1, y2 - y1);
          msg = `Radius: ${r.toFixed(2)} px | ${(r / scale).toFixed(4)} km | Area: ${(Math.PI * r * r).toFixed(2)} px^2 | ${((Math.PI * r * r) / (scale * scale)).toFixed(6)} km^2`;
        }
        stage.setDisplay(msg);
        this.hooks.log(msg, 'ok');
        break;
      }
      case 'display_measure_objects': {
        const a = String(block.getFieldValue('A') ?? 'any');
        const b = String(block.getFieldValue('B') ?? 'any');
        const scale = this.numberField(block, 'SCALE', 1) || 1;
        const resolve = (key: string) => {
          if (key === '__picked1__' || key === '__picked2__') {
            const pt = trackerState.get(key === '__picked1__' ? 1 : 2);
            return pt
              ? {
                  x: pt.x,
                  y: pt.y,
                  label: pt.label || (key === '__picked1__' ? 'point 1' : 'point 2'),
                }
              : null;
          }
          const results = detectorState.getResults();
          const r = key === 'any' ? results[0] : results.find((r) => r.label === key);
          if (!r) return null;
          return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: r.label };
        };
        let ra = resolve(a);
        let rb = resolve(b);
        if (a === 'any' && b === 'any') {
          const res = detectorState.getResults();
          if (res[0] && res[1]) {
            ra = {
              x: res[0].x + res[0].width / 2,
              y: res[0].y + res[0].height / 2,
              label: res[0].label,
            };
            rb = {
              x: res[1].x + res[1].width / 2,
              y: res[1].y + res[1].height / 2,
              label: res[1].label,
            };
          }
        } else if (b === 'any') {
          const res = detectorState.getResults().filter((r) => !(a !== 'any' && r.label === a));
          if (res[0])
            rb = {
              x: res[0].x + res[0].width / 2,
              y: res[0].y + res[0].height / 2,
              label: res[0].label,
            };
        }
        if (!ra || !rb) {
          const msg = 'Need 2 points/objects (pick points or detect objects)';
          stage.setDisplay(msg);
          this.hooks.log(msg, 'warn');
          break;
        }
        const d = Math.hypot(rb.x - ra.x, rb.y - ra.y);
        // draw markers/line for visual feedback
        const frame = stage.frame;
        if (frame) {
          const c = document.createElement('canvas');
          c.width = frame.width;
          c.height = frame.height;
          const ctx = c.getContext('2d')!;
          ctx.putImageData(frame, 0, 0);
          ctx.strokeStyle = '#ffeb3b';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ra.x, ra.y);
          ctx.lineTo(rb.x, rb.y);
          ctx.stroke();
          const dot = (p: any, col: string) => {
            ctx.fillStyle = col;
            ctx.strokeStyle = col;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
            ctx.fill();
          };
          dot(ra, '#00e5ff');
          dot(rb, '#ff9800');
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          const mx = (ra.x + rb.x) / 2,
            my = (ra.y + rb.y) / 2;
          ctx.fillRect(mx + 6, my - 18, 160, 20);
          ctx.fillStyle = '#fff';
          ctx.font = '12px sans-serif';
          ctx.fillText(`${d.toFixed(1)} px`, mx + 10, my - 4);
          stage.pushFrame(ctx.getImageData(0, 0, frame.width, frame.height));
        }
        const msg = `${ra.label} <-> ${rb.label}: ${d.toFixed(2)} px | ${(d / scale).toFixed(4)} km`;
        stage.setDisplay(msg);
        // avoid spamming run log every frame; show on preview. Log occasionally.
        if ((this as any)._lastTrackLog !== msg) {
          (this as any)._lastTrackLog = msg;
          this.hooks.log(msg, 'ok');
        }
        break;
      }
      case 'display_draw_box':
      case 'display_draw_line':
      case 'display_draw_circle': {
        await this.drawShape(block);
        break;
      }
      case 'box_manual': {
        await this.drawShape(block);
        break;
      }
      case 'box_overlap_show': {
        await this.checkOverlap();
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
      case 'sat_coords': {
        const n = this.numberField(block, 'N', 0),
          s = this.numberField(block, 'S', 0),
          w = this.numberField(block, 'W', 0),
          e = this.numberField(block, 'E', 0);
        (stage as any).coordBounds = { north: n, south: s, west: w, east: e };
        this.hooks.log(`Coords set N${n} S${s} W${w} E${e}`, 'info');
        break;
      }
      case 'sat_map_view': {
        mapState.activate();
        mapState.setZoom(this.numberField(block, 'ZOOM', 12));
        const layer = String(block.getFieldValue('LAYER') ?? 'street') as MapLayer;
        mapState.setLayer(layer);
        mapState.setOpacity(this.numberField(block, 'OPACITY', 65));
        this.hooks.log(
          `Map zoom ${mapState.zoom} · ${layer} · cloud opacity ${mapState.opacity}%`,
          'info',
        );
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
      case 'sat_marker': {
        mapState.activate();
        if (String(block.getFieldValue('ACTION') ?? 'add') === 'clear') {
          mapState.clearMarkers();
          this.hooks.log('Map markers cleared', 'info');
          break;
        }
        const label = String(block.getFieldValue('LABEL') ?? 'Home');
        mapState.addMarker(label);
        this.hooks.log(`Marker added: ${label}`, 'info');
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
      case 'sat_stage_clouds': {
        mapState.activate();
        if (String(block.getFieldValue('ACTION') ?? 'show') === 'clear') {
          mapState.clearClouds();
          this.hooks.log('Cloud layer cleared', 'info');
          break;
        }
        if (!stage.hasImage) {
          this.hooks.log('No processed image to show as clouds', 'warn');
          break;
        }
        mapState.setCloudLayer(stage.frameCanvas.toDataURL('image/png'));
        this.hooks.log('Cloud layer added to map', 'ok');
        break;
      }
      case 'sat_map_fit_india': {
        mapState.activate();
        mapState.requestFitBounds(INDIA_BOUNDS);
        this.hooks.log('Map zoomed to India', 'info');
        break;
      }
      case 'sat_radar': {
        mapState.activate();
        const action = String(block.getFieldValue('ACTION') ?? 'show');
        if (action === 'clear') {
          mapState.clearRadar();
          this.hooks.log('Rain radar cleared', 'info');
          break;
        }
        mapState.setRadarStatus('loading');
        this.hooks.log('Fetching live rain radar…', 'info');
        try {
          const data = await fetchRainRadar(this.signal);
          mapState.setRadarData(data, action === 'animate' ? 0 : data.frames.length - 1);
          if (action === 'animate' && data.frames.length >= 2) {
            mapState.startRadarAnimation(550);
          } else {
            mapState.clearRadarAnimation();
          }
          this.hooks.log(`Rain radar ready: ${data.frames.length} frames`, 'ok');
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') throw new StopSignal();
          const message = `Radar: ${error instanceof Error ? error.message : String(error)}`;
          mapState.setRadarStatus('error', message);
          this.hooks.log(message, 'error');
        }
        break;
      }
      case 'sat_wind_overlay': {
        mapState.activate();
        const show = String(block.getFieldValue('ACTION') ?? 'show') === 'show';
        mapState.setWindOverlay(show);
        this.hooks.log(show ? 'Wind arrows shown' : 'Wind arrows hidden', 'info');
        break;
      }
      case 'sat_weather_fetch': {
        mapState.activate();
        mapState.setWeatherStatus('loading');
        mapState.setAqiStatus('loading');
        this.hooks.log('Fetching 7-day weather & AQI from Open-Meteo…', 'info');
        try {
          const aqiPromise = fetchAirQuality(mapState.lat, mapState.lon, this.signal).catch(
            () => null,
          );
          const forecast = await fetchWeatherForecast(mapState.lat, mapState.lon, this.signal);
          mapState.setForecast(forecast);
          const aqi = await aqiPromise;
          mapState.setAirQuality(aqi);
          const hours = forecast.hourly.time.length;
          const aqiNote = aqi && Number.isFinite(aqi.us_aqi) ? ` · AQI ${Math.round(aqi.us_aqi)}` : '';
          this.hooks.log(
            `Weather ready: ${hours} hourly values${aqiNote} at ${forecast.lat.toFixed(4)}, ${forecast.lon.toFixed(4)}`,
            'ok',
          );
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') {
            throw new StopSignal();
          }
          const message = `Weather: ${error instanceof Error ? error.message : String(error)}`;
          mapState.setWeatherStatus('error', message);
          mapState.setAqiStatus('error');
          this.hooks.log(message, 'error');
        }
        break;
      }

      case 'sat_clouds': {
        mapState.activate();
        const action = String(block.getFieldValue('ACTION') ?? 'show');
        if (action === 'clear') {
          mapState.clearCloudCover();
          this.hooks.log('Cloud cover cleared', 'info');
          break;
        }
        const hour = await this.numberInput(block, 'HOUR', 0);
        if (action === 'animate') {
          await this.startForecastCloudAnimation(hour, await this.numberInput(block, 'HOURS', 24));
        } else {
          await this.showForecastCloudCover(hour);
        }
        break;
      }
      case 'sat_cloud_cover_show': {
        await this.showForecastCloudCover(await this.numberInput(block, 'HOUR', 0));
        break;
      }
      case 'sat_cloud_cover_clear': {
        mapState.activate();
        mapState.clearCloudCover();
        this.hooks.log('Cloud cover cleared', 'info');
        break;
      }
      case 'sat_cloud_anim_start': {
        await this.startForecastCloudAnimation(
          await this.numberInput(block, 'HOUR', 0),
          await this.numberInput(block, 'HOURS', 24),
        );
        break;
      }
      case 'sat_cloud_anim_stop': {
        await this.stopForecastCloudAnimation();
        break;
      }
      case 'sat_satellite': {
        const action = String(block.getFieldValue('ACTION') ?? 'show');
        if (action === 'clear') {
          await this.clearSatelliteClouds();
        } else if (action === 'animate') {
          await this.showSatelliteClouds(
            await this.numberInput(block, 'HOURS', 6),
            await this.numberInput(block, 'STEP', 30),
          );
        } else {
          await this.showSatelliteClouds(0, 30);
        }
        break;
      }
      case 'sat_cloud_satellite_show': {
        await this.showSatelliteClouds(0, 30);
        break;
      }
      case 'sat_cloud_satellite_animate': {
        await this.showSatelliteClouds(
          await this.numberInput(block, 'HOURS', 6),
          await this.numberInput(block, 'STEP', 30),
        );
        break;
      }
      case 'sat_cloud_satellite_clear': {
        await this.clearSatelliteClouds();
        break;
      }
      case 'sat_cloud_path': {
        if (String(block.getFieldValue('ACTION') ?? 'show') === 'clear') {
          mapState.activate();
          mapState.clearCloudPath();
          this.hooks.log('Cloud path cleared', 'info');
          break;
        }
        await this.showCloudPath(
          await this.numberInput(block, 'HOUR', 0),
          await this.numberInput(block, 'HOURS', 3),
          await this.numberInput(block, 'STEP', 30),
        );
        break;
      }
      case 'sat_cloud_path_show': {
        await this.showCloudPath(
          await this.numberInput(block, 'HOUR', 0),
          await this.numberInput(block, 'HOURS', 3),
          await this.numberInput(block, 'STEP', 30),
        );
        break;
      }
      case 'sat_cloud_path_clear': {
        mapState.activate();
        mapState.clearCloudPath();
        this.hooks.log('Cloud path cleared', 'info');
        break;
      }

      /* --------------------------------- spc ----------------------------- */
      case 'spc_load_image': {
        const source = String(block.getFieldValue('SOURCE') ?? 'apod') as SpaceImageSource;
        const query = String(block.getFieldValue('QUERY') ?? '');
        mapState.deactivate();

        // Explicit offline demo mode only when the user selects it.
        if (source === 'demo_offline') {
          const { canvas, meta } = generateFallbackSpaceCanvas('nebula');
          stage.setImage(canvas, meta.title);
          spaceState.setImageMeta({
            ...meta,
            width: stage.width,
            height: stage.height,
          });
          if (stage.frame) {
            const stats = analyzeSpaceImage(stage.frame);
            spaceState.stats = { ...stats, starCount: 0, craterCount: 0, brightCount: 0 };
          }
          this.hooks.log(`Loaded offline demo: ${meta.title}`, 'info');
          break;
        }

        this.hooks.log('Fetching real space image from NASA / ISRO archive…', 'info');
        try {
          const candidates = await fetchSpaceImageCandidates(source, query, this.signal);
          let loadedImg: HTMLImageElement | null = null;
          let loadedMeta: (typeof candidates)[number] | null = null;
          let lastError = '';

          // Try every real candidate until one loads cleanly with CORS.
          for (const candidate of candidates) {
            this.checkAborted();
            try {
              const img = await loadSpaceImageElement(candidate.imageUrl, this.signal);
              loadedImg = img;
              loadedMeta = candidate;
              break;
            } catch (err) {
              if (err instanceof StopSignal) throw err;
              if (err instanceof Error && err.name === 'AbortError') throw new StopSignal();
              lastError = err instanceof Error ? err.message : String(err);
            }
          }

          if (!loadedImg || !loadedMeta) {
            throw new Error(
              lastError || `Tried ${candidates.length} real image(s), none could be loaded (CORS/network).`,
            );
          }

          stage.setImage(loadedImg, loadedMeta.title);
          spaceState.setImageMeta({
            ...loadedMeta,
            width: stage.width,
            height: stage.height,
          });
          if (stage.frame) {
            const stats = analyzeSpaceImage(stage.frame);
            spaceState.stats = { ...stats, starCount: 0, craterCount: 0, brightCount: 0 };
          }
          this.hooks.log(`Loaded real image: ${loadedMeta.title} (${loadedMeta.source})`, 'ok');
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') throw new StopSignal();
          const msg = error instanceof Error ? error.message : String(error);
          this.hooks.log(
            `Could not load real NASA/ISRO image: ${msg}. Check internet connection or try another query.`,
            'error',
          );
        }
        break;
      }
      case 'spc_find_stars': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const mode = String(block.getFieldValue('MODE') ?? 'stars') as SpaceFeatureMode;
        const sensitivity = String(
          block.getFieldValue('SENSITIVITY') ?? 'medium',
        ) as SpaceSensitivity;
        const features = findSpaceFeatures(frame, mode, sensitivity);
        const stats = analyzeSpaceImage(frame);
        const craterDist =
          mode === 'craters'
            ? computeCraterDistribution(features, frame.width, frame.height)
            : null;
        spaceState.stats = {
          ...stats,
          starCount: mode === 'stars' ? features.length : stats.starCount,
          craterCount: mode === 'craters' ? features.length : stats.craterCount,
          brightCount: mode === 'bright' ? features.length : stats.brightCount,
          smallCraters: craterDist ? craterDist.small : stats.smallCraters,
          mediumCraters: craterDist ? craterDist.medium : stats.mediumCraters,
          largeCraters: craterDist ? craterDist.large : stats.largeCraters,
          craterAreaPct: craterDist ? craterDist.areaPct : stats.craterAreaPct,
        };
        spaceState.lastFeatures = features;
        spaceState.lastFeatureMode = mode;
        stage.redraw();
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) {
          drawSpaceFeatures(ctx, features, mode);
        }
        stage.refresh();
        const extra = craterDist
          ? ` (S:${craterDist.small} M:${craterDist.medium} L:${craterDist.large}, ${craterDist.areaPct.toFixed(1)}%)`
          : ` · SNR ${stats.snr.toFixed(1)} · ${stats.starClass}`;
        this.hooks.log(`Found ${features.length} ${mode}${extra}`, 'ok');
        break;
      }
      case 'spc_enhance': {
        if (!stage.original) {
          this.hooks.log('Load an image first — the preview is empty.', 'warn');
          break;
        }
        mapState.deactivate();
        const mode = String(block.getFieldValue('MODE') ?? 'stretch') as SpaceEnhanceMode;
        const enhanced = enhanceSpaceImage(stage.original, mode);
        stage.pushFrame(enhanced);
        const stats = analyzeSpaceImage(enhanced);
        spaceState.stats = {
          ...stats,
          starCount: spaceState.stats.starCount,
          craterCount: spaceState.stats.craterCount,
          brightCount: spaceState.stats.brightCount,
        };
        this.hooks.log(
          mode === 'clear' ? 'Space view reset to original' : `Space view: ${mode}`,
          'ok',
        );
        break;
      }
      case 'spc_fetch_data': {
        const kind = String(block.getFieldValue('KIND') ?? 'neo') as SpaceDataKind;
        this.hooks.log(`Fetching live ${kind.toUpperCase()} space data…`, 'info');
        try {
          const result = await fetchSpaceData(kind, this.signal);
          this.hooks.log(result.summary, 'ok');
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') throw new StopSignal();
          const msg = `Space data: ${error instanceof Error ? error.message : String(error)}`;
          this.hooks.log(msg, 'error');
        }
        break;
      }
      case 'spc_radial_profile': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const profile = computeRadialProfile(frame);
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) {
          drawRadialProfileOverlay(ctx, stage.frameCanvas.width, stage.frameCanvas.height, profile);
        }
        stage.refresh();
        this.hooks.log('Brightness profile drawn (center → edge)', 'ok');
        break;
      }
      case 'spc_temp_card': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const stats = analyzeSpaceImage(frame);
        spaceState.stats = stats;
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) {
          drawStarTempCard(ctx, stage.frameCanvas.width, stats);
        }
        stage.refresh();
        this.hooks.log(
          `Star guide shown: ${stats.starClass}${stats.estTempK ? ` (~${stats.estTempK} K)` : ''}`,
          'ok',
        );
        break;
      }
      case 'spc_compare_frames': {
        const action = String(block.getFieldValue('ACTION') ?? 'save');
        mapState.deactivate();
        if (action === 'clear') {
          spaceState.referenceFrame = null;
          spaceState.stats.frameChangePct = 0;
          if (stage.original) stage.pushFrame(stage.original);
          this.hooks.log('Reference space frame cleared', 'info');
          break;
        }
        const frame = this.requireFrame();
        if (!frame) break;
        if (action === 'save') {
          spaceState.referenceFrame = new ImageData(
            new Uint8ClampedArray(frame.data),
            frame.width,
            frame.height,
          );
          this.hooks.log('Saved current image as Frame A for comparison', 'ok');
          break;
        }
        if (!spaceState.referenceFrame) {
          this.hooks.log('Save Frame A first before comparing.', 'warn');
          break;
        }
        if (action === 'blink') {
          this.hooks.log('Blinking Frame A ↔ Frame B for 3 seconds…', 'info');
          const ref = spaceState.referenceFrame;
          const cur = new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
          for (let i = 0; i < 6; i++) {
            this.checkAborted();
            stage.pushFrame(i % 2 === 0 ? ref : cur);
            await this.sleep(500);
          }
          stage.pushFrame(cur);
          this.hooks.log('Blink complete', 'ok');
          break;
        }
        if (action === 'align_diff') {
          const { aligned, dx, dy } = alignImageToReference(spaceState.referenceFrame, frame);
          const { diffImage, changePct } = compareSpaceFrames(spaceState.referenceFrame, aligned);
          spaceState.stats.frameChangePct = changePct;
          stage.pushFrame(diffImage);
          this.hooks.log(
            `Aligned (dx:${dx}, dy:${dy}) & diff complete: ${changePct.toFixed(1)}% changed`,
            'ok',
          );
          break;
        }
        const { diffImage, changePct } = compareSpaceFrames(spaceState.referenceFrame, frame);
        spaceState.stats.frameChangePct = changePct;
        stage.pushFrame(diffImage);
        this.hooks.log(`Frame diff complete: ${changePct.toFixed(1)}% changed`, 'ok');
        break;
      }
      case 'spc_upload_file': {
        mapState.deactivate();
        const file = await new Promise<File | null>((resolve) => {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = '.fits,.fit,.fts,image/*';
          input.onchange = () => resolve(input.files?.[0] ?? null);
          input.oncancel = () => resolve(null);
          input.click();
        });
        if (!file) {
          this.hooks.log('No space file selected', 'info');
          break;
        }
        try {
          if (/\.(fits|fit|fts)$/i.test(file.name)) {
            const buffer = await file.arrayBuffer();
            const imgData = parseSimpleFits(buffer);
            const canvas = document.createElement('canvas');
            canvas.width = imgData.width;
            canvas.height = imgData.height;
            canvas.getContext('2d')!.putImageData(imgData, 0, 0);
            stage.setImage(canvas, file.name);
            spaceState.setImageMeta({
              title: file.name,
              date: new Date().toISOString().slice(0, 10),
              source: 'Local FITS Telescope File',
              description: `${imgData.width}x${imgData.height} FITS loaded offline`,
              imageUrl: '',
              width: stage.width,
              height: stage.height,
            });
          } else {
            const objUrl = URL.createObjectURL(file);
            try {
              const img = await loadSpaceImageElement(objUrl, this.signal);
              stage.setImage(img, file.name);
            } finally {
              URL.revokeObjectURL(objUrl);
            }
            spaceState.setImageMeta({
              title: file.name,
              date: new Date().toISOString().slice(0, 10),
              source: 'Local Uploaded Image',
              description: `${stage.width}x${stage.height} image loaded offline`,
              imageUrl: '',
              width: stage.width,
              height: stage.height,
            });
          }
          if (stage.frame) {
            spaceState.stats = {
              ...analyzeSpaceImage(stage.frame),
              starCount: 0,
              craterCount: 0,
              brightCount: 0,
            };
          }
          this.hooks.log(`Loaded space file: ${file.name}`, 'ok');
        } catch (error) {
          if (error instanceof StopSignal) throw error;
          if (error instanceof Error && error.name === 'AbortError') throw new StopSignal();
          this.hooks.log(
            `Space file error: ${error instanceof Error ? error.message : String(error)}`,
            'error',
          );
        }
        break;
      }
      case 'spc_find_trails': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const trails = findSpaceTrails(frame);
        spaceState.lastTrails = trails;
        spaceState.stats.trailCount = trails.length;
        stage.redraw();
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) drawSpaceTrails(ctx, trails);
        stage.refresh();
        this.hooks.log(`Found ${trails.length} moving trail(s)`, 'ok');
        break;
      }
      case 'spc_aperture_photometry': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const x = this.numberField(block, 'X', Math.round(frame.width / 2));
        const y = this.numberField(block, 'Y', Math.round(frame.height / 2));
        const r = this.numberField(block, 'RADIUS', 16);
        const res = measureAperturePhotometry(frame, x, y, r);
        spaceState.stats.apertureFlux = res.netFlux;
        spaceState.stats.apertureMag = res.mag;
        spaceState.stats.apertureSnr = res.snr;
        spaceState.stats.colorIndexBv = res.bv;
        spaceState.stats.estTempK = res.estTempK;
        stage.redraw();
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) drawApertureOverlay(ctx, res);
        stage.refresh();
        this.hooks.log(
          `Photometry: Mag ${res.mag.toFixed(2)} · SNR ${res.snr.toFixed(1)} · B-V ${res.bv.toFixed(2)} (~${res.estTempK} K)`,
          'ok',
        );
        break;
      }
      case 'spc_light_curve': {
        const action = String(block.getFieldValue('ACTION') ?? 'record');
        mapState.deactivate();
        if (action === 'clear') {
          spaceState.lightCurve = [];
          spaceState.stats.lightCurvePoints = 0;
          this.hooks.log('Light curve cleared', 'info');
          break;
        }
        if (action === 'record') {
          const frame = this.requireFrame();
          if (!frame) break;
          const stats = analyzeSpaceImage(frame);
          const idx = spaceState.lightCurve.length + 1;
          const flux = stats.avgBrightness;
          const mag = flux > 0.1 ? -2.5 * Math.log10(flux) + 15 : 15;
          spaceState.lightCurve.push({ index: idx, label: `F${idx}`, flux, mag });
          spaceState.stats.lightCurvePoints = spaceState.lightCurve.length;
          this.hooks.log(
            `Recorded light curve point #${idx}: flux ${flux.toFixed(2)} (mag ${mag.toFixed(2)})`,
            'ok',
          );
          break;
        }
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx && spaceState.lightCurve.length > 0) {
          drawLightCurveOverlay(
            ctx,
            stage.frameCanvas.width,
            stage.frameCanvas.height,
            spaceState.lightCurve,
          );
          stage.refresh();
          this.hooks.log(`Showing light curve (${spaceState.lightCurve.length} points)`, 'ok');
        } else {
          this.hooks.log('No light curve points recorded yet.', 'warn');
        }
        break;
      }
      case 'spc_line_slice': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const x1 = this.numberField(block, 'X1', 80);
        const y1 = this.numberField(block, 'Y1', Math.round(frame.height / 2));
        const x2 = this.numberField(block, 'X2', Math.max(100, frame.width - 80));
        const y2 = this.numberField(block, 'Y2', Math.round(frame.height / 2));
        const values = computeLineSlice(frame, x1, y1, x2, y2);
        stage.redraw();
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) {
          drawLineSliceOverlay(
            ctx,
            stage.frameCanvas.width,
            stage.frameCanvas.height,
            x1,
            y1,
            x2,
            y2,
            values,
          );
        }
        stage.refresh();
        this.hooks.log(`Line intensity slice plotted (${x1},${y1} → ${x2},${y2})`, 'ok');
        break;
      }
      case 'spc_stack_images': {
        const action = String(block.getFieldValue('ACTION') ?? 'add');
        mapState.deactivate();
        if (action === 'clear') {
          spaceState.stackFrames = [];
          spaceState.stats.stackedFrames = 0;
          this.hooks.log('Image stack cleared', 'info');
          break;
        }
        if (action === 'add') {
          const frame = this.requireFrame();
          if (!frame) break;
          spaceState.stackFrames.push(
            new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height),
          );
          spaceState.stats.stackedFrames = spaceState.stackFrames.length;
          this.hooks.log(`Added frame to stack (total: ${spaceState.stackFrames.length})`, 'ok');
          break;
        }
        if (spaceState.stackFrames.length < 2) {
          this.hooks.log('Add at least 2 frames to stack.', 'warn');
          break;
        }
        const stacked = stackSpaceFrames(
          spaceState.stackFrames,
          action === 'median' ? 'median' : 'average',
        );
        stage.pushFrame(stacked);
        spaceState.stats = analyzeSpaceImage(stacked);
        this.hooks.log(
          `Stacked ${spaceState.stackFrames.length} frames (${action}) · SNR ${spaceState.stats.snr.toFixed(1)}`,
          'ok',
        );
        break;
      }
      case 'spc_remove_background': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const cleaned = removeSkyGradient(frame);
        stage.pushFrame(cleaned);
        spaceState.stats = analyzeSpaceImage(cleaned);
        this.hooks.log('Sky glow / light pollution removed', 'ok');
        break;
      }
      case 'spc_scale_distance': {
        const frame = this.requireFrame();
        if (!frame) break;
        mapState.deactivate();
        const refPx = Math.max(1, this.numberField(block, 'REF_PX', 100));
        const refKm = Math.max(0.001, this.numberField(block, 'REF_KM', 50));
        const x1 = this.numberField(block, 'X1', 150);
        const y1 = this.numberField(block, 'Y1', 200);
        const x2 = this.numberField(block, 'X2', 350);
        const y2 = this.numberField(block, 'Y2', 200);
        const kmPerPx = refKm / refPx;
        const distPx = Math.hypot(x2 - x1, y2 - y1);
        const distKm = distPx * kmPerPx;
        spaceState.stats.kmPerPx = kmPerPx;
        spaceState.stats.measuredKm = distKm;
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) {
          drawScaleAndMeasurement(
            ctx,
            stage.frameCanvas.width,
            stage.frameCanvas.height,
            x1,
            y1,
            x2,
            y2,
            distKm,
            kmPerPx,
          );
        }
        stage.refresh();
        this.hooks.log(`Measured: ${distKm.toFixed(2)} km (${kmPerPx.toFixed(3)} km/px)`, 'ok');
        break;
      }
      case 'spc_annotate': {
        const action = String(block.getFieldValue('ACTION') ?? 'add');
        mapState.deactivate();
        if (action === 'clear') {
          spaceState.pins = [];
          spaceState.stats.pinCount = 0;
          stage.redraw();
          stage.refresh();
          this.hooks.log('Discovery pins cleared', 'info');
          break;
        }
        const x = this.numberField(block, 'X', 320);
        const y = this.numberField(block, 'Y', 210);
        const label = String(block.getFieldValue('LABEL') ?? 'New object?').trim();
        spaceState.pins.push({ x, y, label });
        spaceState.stats.pinCount = spaceState.pins.length;
        const ctx = stage.frameCanvas.getContext('2d');
        if (ctx) drawSpacePins(ctx, spaceState.pins);
        stage.refresh();
        this.hooks.log(`Added discovery pin #${spaceState.pins.length}: "${label}"`, 'ok');
        break;
      }
      case 'spc_export_report': {
        const format = String(block.getFieldValue('FORMAT') ?? 'png') as SpaceReportFormat;
        const message = exportSpaceReport(format, stage.frameCanvas);
        this.hooks.log(message, 'ok');
        break;
      }
      case 'spc_set_api_key': {
        const key = String(block.getFieldValue('KEY') ?? 'DEMO_KEY').trim();
        spaceState.setApiKey(key);
        this.hooks.log(
          key && key !== 'DEMO_KEY'
            ? 'Custom NASA API key saved'
            : 'NASA API key set to DEMO_KEY',
          'ok',
        );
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
          this.hooks.log(
            `Model loaded · ${labels.length} class${labels.length === 1 ? '' : 'es'}`,
            'ok',
          );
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
        modelState.setThreshold(this.numberField(block, 'VALUE', 0.7));
        modelState.setSmooth(this.numberField(block, 'FRAMES', 5));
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
        this.hooks.log(
          `Model smoothing ${Math.max(1, Math.min(20, Math.round(frames)))} frames`,
          'info',
        );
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
        const onlyLabel = String(block.getFieldValue('LABEL') ?? 'any');
        detectorState.setLabelFilter(onlyLabel);
        detectorState.setScoreThreshold(this.numberField(block, 'VALUE', 0.35));
        detectorState.setDrawBoxes(String(block.getFieldValue('STATE') ?? 'on') === 'on');
        detectorState.clearCrop();
        try {
          const results = await detectorState.detect(stage.frameCanvas);
          if (counterState.getZone()) this.updateCrossingCounter(results);
          stage.redraw();
          if (detectorState.shouldDrawBoxes) {
            drawDetections(stage.frameCanvas, results);
          }
          this.drawCountZone();
          stage.refresh();
          const labelNote = onlyLabel && onlyLabel !== 'any' ? ` (${onlyLabel} only)` : '';
          const countNote = counterState.getZone() ? `, total crossed: ${this.getCrossingCount()}` : '';
          this.hooks.log(
            results.length
              ? `Detected ${results.length} object${results.length === 1 ? '' : 's'}${labelNote}${countNote}`
              : `No objects detected${labelNote}${countNote}`,
            results.length ? 'ok' : 'warn',
          );
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Detection failed: ${reason}`, 'error');
        }
        break;
      }
      case 'counter_zone': {
        const x1 = this.numberField(block, 'X1', 0);
        const y1 = this.numberField(block, 'Y1', 0);
        const x2 = this.numberField(block, 'X2', 0);
        const y2 = this.numberField(block, 'Y2', 0);
        const zone = { x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2) };
        counterState.setZone(zone);
        this.drawCountZone();
        stage.refresh();
        this.hooks.log(`Count zone set (${zone.x1},${zone.y1})-(${zone.x2},${zone.y2})`, 'info');
        break;
      }
      case 'counter_reset': {
        counterState.reset();
        smartTrackerState.reset();
        this.hooks.log('Object crossing count reset to 0', 'info');
        break;
      }
      case 'smart_tracking': {
        this.applySmartTrackingBlock(block, true);
        if (stage.hasImage && counterState.getZone()) {
          this.drawCountZone();
          stage.refresh();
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
          }
          this.drawCountZone();
          stage.refresh();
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
      case 'object_classify': {
        if (!modelState.isLoaded) {
          this.hooks.log('Load a classifier before classifying detections.', 'warn');
          break;
        }
        if (!stage.frame) {
          this.hooks.log('Detect objects first — the preview is empty.', 'warn');
          break;
        }
        const label = String(block.getFieldValue('LABEL') ?? 'any');
        const results = detectorState.getResults().filter((item) => label === 'any' || item.label === label);
        if (!results.length) {
          this.hooks.log(`No “${label}” detections to classify. Run detect objects first.`, 'warn');
          break;
        }
        try {
          const classified = await detectorState.classify(stage.frame, label, (canvas) =>
            modelState.predict(canvas),
          );
          stage.redraw();
          if (detectorState.shouldDrawBoxes) {
            drawDetections(stage.frameCanvas, detectorState.getResults());
          }
          stage.refresh();
          if (classified.length) {
            const summary = classified
              .slice(0, 4)
              .map((r) => `${r.detection.label}→${r.className} ${Math.round(r.probability * 100)}%`)
              .join(', ');
            this.hooks.log(
              `Classified ${classified.length} object${classified.length === 1 ? '' : 's'}: ${summary}${classified.length > 4 ? '…' : ''}`,
              'ok',
            );
          } else {
            this.hooks.log('No matching detections were classified.', 'warn');
          }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Classification failed: ${reason}`, 'error');
        }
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
        const mode = String(block.getFieldValue('MODE') ?? 'spots') as RegionMode;
        spotState.setDrawBoxes(String(block.getFieldValue('STATE') ?? 'on') === 'on');
        // If a classifier is loaded but has not run yet, classify once so the
        // healthy / diseased decision and the box caption are available.
        if (
          mode === 'spots' &&
          modelState.isLoaded &&
          modelState.getLabel() === '—' &&
          stage.hasImage
        ) {
          try {
            await modelState.predict(detectorState.predictCanvas() ?? stage.cleanFrameCanvas());
          } catch {
            /* keep going with the colour finder */
          }
        }
        const found = spotState.find(stage.frame, minArea, mode);
        if (counterState.getZone()) this.updateCrossingCounter(spotState.getSpots());
        const label = mode === 'spots' && modelState.isLoaded ? modelState.getLabel() : '';
        // The finder decides where the boxes go. The classifier is only used
        // for the caption, so boxes still appear when the model says
        // "Unknown" or cannot name the finding.
        stage.redraw();
        if (spotState.shouldDrawBoxes) {
          const caption =
            label && label !== '?' && label !== 'Unknown'
              ? label
              : mode === 'spots'
                ? 'spot'
                : 'region';
          drawSpots(stage.frameCanvas, spotState.getSpots(), caption);
        }
        this.drawCountZone();
        stage.refresh();
        const count = spotState.count();
        const unit = mode === 'spots' ? 'leaf' : 'picture';
        const suggestion =
          mode === 'spots'
            ? 'lower min size %, or try dark / bright / masked blobs'
            : mode === 'blobs'
              ? 'lower min size %, or check the mask/threshold'
              : 'lower min size %, or try coloured spots / masked blobs';
        this.hooks.log(
          count
            ? `Found ${count} region${count === 1 ? '' : 's'} - ${found.areaPercent.toFixed(1)}% of ${unit}`
            : `No matching regions found - ${suggestion}`,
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
            drawSpots(
              stage.frameCanvas,
              spotState.getSpots(),
              raw && raw !== '—' ? raw : 'disease',
            );
          }
          stage.refresh();
        }
        this.hooks.log(`Spot boxes ${on ? 'on' : 'off'}`, 'info');
        break;
      }

      /* ------------------------ drawn (mouse) regions -------------------- */
      case 'roi_track': {
        if (!stage.frame) {
          this.hooks.log('Load an image or turn on the camera first.', 'warn');
          break;
        }
        roiState.setShowLabels(String(block.getFieldValue('LABELS') ?? 'on') === 'on');
        const total = roiState.roisCount;
        if (!total) {
          this.hooks.log(
            'Draw a region first — use “Draw on image” under the preview, then drag around the object.',
            'warn',
          );
          break;
        }
        roiState.ensureTemplates(stage.frame);
        const foundCount = roiState.track(stage.frame);
        stage.refresh();
        this.hooks.log(
          foundCount
            ? `Tracking ${foundCount} of ${total} drawn region${total === 1 ? '' : 's'}`
            : `Tracking ${total} drawn region${total === 1 ? '' : 's'} — object not matched on this frame`,
          foundCount ? 'ok' : 'warn',
        );
        break;
      }

      default:
        this.hooks.log(`Unknown block “${block.type}”`, 'warn');
    }
  }

  private startCameraStream(
    video: HTMLVideoElement,
    label: string,
    processBlocks: Blockly.Block[] = [],
  ) {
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
      if (counterState.getZone()) { this.drawCountZone(); stage.refresh(); }
      if (processBlocks.length > 0 || counterState.getZone()) {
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
        if (counterState.getZone()) { this.drawCountZone(); stage.refresh(); }
        if (processBlocks.length > 0 || counterState.getZone()) {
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

    if (block.type === 'box_manual') {
      const mode = String(block.getFieldValue('MODE') ?? 'manual');
      let box: PixelBox;
      let fitted = false;
      if (mode === 'region') {
        const spots = spotState.getSpots();
        if (spots.length > 0) {
          // largest detected region/blob
          const best = spots.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
          box = normaliseBox(best.x, best.y, best.x + best.width, best.y + best.height);
          fitted = true;
          // show fitted values on the block for clarity
          block.setFieldValue(Math.round(box.x1), 'X1');
          block.setFieldValue(Math.round(box.y1), 'Y1');
          block.setFieldValue(Math.round(box.x2), 'X2');
          block.setFieldValue(Math.round(box.y2), 'Y2');
        } else {
          if (!quiet) this.hooks.log('No detected region to fit. Run find regions first, or use manual mode.', 'warn');
          box = normaliseBox(
            this.numberField(block, 'X1', 0),
            this.numberField(block, 'Y1', 0),
            this.numberField(block, 'X2', 0),
            this.numberField(block, 'Y2', 0),
          );
        }
      } else {
        box = normaliseBox(
          this.numberField(block, 'X1', 0),
          this.numberField(block, 'Y1', 0),
          this.numberField(block, 'X2', 0),
          this.numberField(block, 'Y2', 0),
        );
      }
      manualBoxState.set(box, colour, thickness);
      ctx.setLineDash([10, 7]);
      ctx.strokeRect(box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1);
      ctx.setLineDash([]);
      this.drawBoxLabel(ctx, box, fitted ? 'my box (fit)' : 'my box', colour);
      if (!quiet) {
        this.hooks.log(
          `${fitted ? 'Manual box (fit to region)' : 'Manual box'} x1 ${Math.round(box.x1)}, y1 ${Math.round(box.y1)}, x2 ${Math.round(box.x2)}, y2 ${Math.round(box.y2)}`,
          'info',
        );
      }
    } else if (block.type === 'box_overlap_show') {
      ctx.restore();
      await this.checkOverlap(quiet, refresh);
      return;
    } else if (block.type === 'display_draw_box') {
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

  private getCrossingCount(): number {
    return smartTrackerState.isEnabled()
      ? smartTrackerState.getCount()
      : counterState.getCount();
  }

  private updateCrossingCounter(boxes: TrackBox[]) {
    if (smartTrackerState.isEnabled()) {
      smartTrackerState.update(counterState.getZone(), boxes);
    } else {
      counterState.update(boxes);
    }
  }

  private applySmartTrackingBlock(block: Blockly.Block, logChange = false) {
    const enabled = String(block.getFieldValue('STATE') ?? 'on') === 'on';
    const fps = this.numberField(block, 'FPS', 8);
    const iouThreshold = this.numberField(block, 'IOU', 0.3);
    smartTrackerState.configure({ enabled, fps, iouThreshold });
    if (logChange) {
      const cfg = smartTrackerState.getConfig();
      this.hooks.log(
        cfg.enabled
          ? `Smart tracking ON (IoU ≥ ${cfg.iouThreshold.toFixed(2)}, ${cfg.fps} fps, Kalman)`
          : 'Smart tracking OFF (classic nearest-centroid counter)',
        'info',
      );
    }
  }

  private drawCountZone() {
    const zone = counterState.getZone();
    if (!zone) return;
    const ctx = stage.frameCanvas.getContext('2d');
    if (!ctx) return;
    const smart = smartTrackerState.isEnabled();
    ctx.save();
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(zone.x1, zone.y1, zone.x2 - zone.x1, zone.y2 - zone.y1);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(34,197,94,0.08)';
    ctx.fillRect(zone.x1, zone.y1, zone.x2 - zone.x1, zone.y2 - zone.y1);
    if (smart) {
      ctx.font = 'bold 11px sans-serif';
      for (const tr of smartTrackerState.getTracks()) {
        const predicted = tr.missed > 0;
        ctx.fillStyle = predicted ? 'rgba(56,189,248,0.65)' : '#22C55E';
        ctx.beginPath();
        ctx.arc(tr.cx, tr.cy, predicted ? 4 : 5, 0, Math.PI * 2);
        ctx.fill();
        const tag = `#${tr.id}`;
        const tw = ctx.measureText(tag).width;
        ctx.fillStyle = predicted ? 'rgba(56,189,248,0.85)' : 'rgba(34,197,94,0.9)';
        ctx.fillRect(tr.cx + 6, tr.cy - 9, tw + 6, 13);
        ctx.fillStyle = '#052e16';
        ctx.fillText(tag, tr.cx + 9, tr.cy + 1);
      }
    }
    ctx.font = 'bold 12px sans-serif';
    const label = smart
      ? `count zone (smart)  total: ${this.getCrossingCount()}`
      : `count zone  total: ${this.getCrossingCount()}`;
    const m = ctx.measureText(label);
    const tx = zone.x1;
    const ty = Math.max(14, zone.y1 - 4);
    ctx.fillStyle = '#22C55E';
    ctx.fillRect(tx, ty - 12, m.width + 8, 16);
    ctx.fillStyle = '#052e16';
    ctx.fillText(label, tx + 4, ty);
    ctx.restore();
  }

  /** Small caption above a box, matching the style used by drawSpots. */
  private drawBoxLabel(
    ctx: CanvasRenderingContext2D,
    box: PixelBox,
    text: string,
    colour: string,
  ) {
    const scale = Math.max(1, stage.frameCanvas.width / 640);
    const fontSize = Math.max(12, Math.round(14 * scale));
    ctx.save();
    ctx.font = `700 ${fontSize}px "Segoe UI", Inter, system-ui, sans-serif`;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    const width = ctx.measureText(text).width;
    const height = fontSize + Math.round(6 * scale);
    const top = Math.max(0, box.y1 - height);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(box.x1, top, width + Math.round(10 * scale), height);
    ctx.fillStyle = colour;
    ctx.fillText(text, box.x1 + Math.round(5 * scale), top + height - Math.round(3 * scale));
    ctx.restore();
  }

  /** The detected region that overlaps the manual box the most. */
  private bestDetectedBox(): PixelBox | null {
    const manual = manualBoxState.current;
    if (!manual) return null;
    let best: PixelBox | null = null;
    let bestIou = -1;
    for (const spot of spotState.getSpots()) {
      const box: PixelBox = {
        x1: spot.x,
        y1: spot.y,
        x2: spot.x + spot.width,
        y2: spot.y + spot.height,
      };
      const { iou } = overlapReport(manual, box);
      if (iou > bestIou) {
        bestIou = iou;
        best = box;
      }
    }
    return best;
  }

  /** `overlap` value block: intersection / union area or IoU % with the best region. */
  private overlapValue(prop: string): number {
    const manual = manualBoxState.current;
    const detected = this.bestDetectedBox();
    if (!manual || !detected) return 0;
    const report = overlapReport(manual, detected);
    if (prop === 'intersection') return report.intersection;
    if (prop === 'union') return report.union;
    return report.iou;
  }

  /**
   * `check overlap` block: draw the detected region, the manual box and the
   * shared area, then show IoU / intersection / union on the preview.
   */
  private async checkOverlap(quiet = false, refresh = true) {
    const manual = manualBoxState.current;
    if (!manual) {
      if (!quiet) this.hooks.log('Add a “my box” block before “check overlap”.', 'warn');
      return;
    }
    const ctx = stage.frameCanvas.getContext('2d');
    if (!ctx) return;
    const detected = this.bestDetectedBox();
    if (!detected) {
      if (!quiet) {
        this.hooks.log(
          'No regions to compare — add “find regions” above this block and run again.',
          'warn',
        );
      }
      return;
    }

    const report = overlapReport(manual, detected);
    const shared = intersectionBox(manual, detected);

    ctx.save();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#F97316';
    ctx.strokeRect(detected.x1, detected.y1, detected.x2 - detected.x1, detected.y2 - detected.y1);
    this.drawBoxLabel(ctx, detected, 'detected', '#FDBA74');

    ctx.strokeStyle = manualBoxState.drawColour;
    ctx.lineWidth = manualBoxState.drawThickness;
    ctx.setLineDash([10, 7]);
    ctx.strokeRect(manual.x1, manual.y1, manual.x2 - manual.x1, manual.y2 - manual.y1);
    ctx.setLineDash([]);
    this.drawBoxLabel(ctx, manual, 'my box', manualBoxState.drawColour);

    if (shared) {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.35)';
      ctx.fillRect(shared.x1, shared.y1, shared.x2 - shared.x1, shared.y2 - shared.y1);
      ctx.strokeStyle = '#EAB308';
      ctx.lineWidth = 2;
      ctx.strokeRect(shared.x1, shared.y1, shared.x2 - shared.x1, shared.y2 - shared.y1);
    }
    ctx.restore();

    this.drawInfoCard(ctx, [
      `IoU ${report.iou.toFixed(1)}%`,
      `intersection ${formatArea(report.intersection)}`,
      `union ${formatArea(report.union)}`,
    ]);

    const msg = `IoU ${report.iou.toFixed(1)}% · intersection ${formatArea(report.intersection)} · union ${formatArea(report.union)}`;
    stage.setDisplay(`IoU ${report.iou.toFixed(1)}%`);
    if (!quiet) this.hooks.log(msg, 'ok');
    if (refresh) stage.refresh();
  }

  /** Small results card in the bottom-left corner of the preview. */
  private drawInfoCard(ctx: CanvasRenderingContext2D, lines: string[]) {
    if (!lines.length) return;
    const scale = Math.max(1, stage.frameCanvas.width / 640);
    const fontSize = Math.max(12, Math.round(14 * scale));
    const pad = Math.round(8 * scale);
    const gap = Math.round(4 * scale);
    const lineHeight = fontSize + gap;
    ctx.save();
    ctx.font = `700 ${fontSize}px "Segoe UI", Inter, system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const width = Math.max(...lines.map((line) => ctx.measureText(line).width));
    const height = lines.length * lineHeight + pad * 2 - gap;
    const x = pad;
    const y = Math.max(pad, stage.frameCanvas.height - height - pad);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.fillRect(x, y, width + pad * 2, height);
    ctx.fillStyle = '#FFFFFF';
    lines.forEach((line, index) => ctx.fillText(line, x + pad, y + pad + index * lineHeight));
    ctx.restore();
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
        case 'image_brightness_contrast': {
          const frame = stage.frame;
          if (!frame) break;
          const brightness = this.numberField(block, 'BRIGHTNESS', 0);
          const contrast = this.numberField(block, 'CONTRAST', 0);
          stage.pushFrame(adjustBrightnessContrast(frame, brightness, contrast));
          break;
        }
        case 'image_grayscale': {
          const frame = stage.frame;
          if (!frame) break;
          const method = String(block.getFieldValue('METHOD')) as GrayscaleMethod;
          stage.pushFrame(toGrayscale(frame, method));
          break;
        }
        case 'image_hsv': {
          const frame = stage.frame;
          if (!frame) break;
          const h = this.numberField(block, 'H', 0);
          const s = this.numberField(block, 'S', 100);
          const v = this.numberField(block, 'V', 100);
          stage.pushFrame(adjustHsv(frame, h, s, v));
          break;
        }
        case 'image_lab': {
          const frame = stage.frame;
          if (!frame) break;
          const l = this.numberField(block, 'L', 0);
          const a = this.numberField(block, 'A', 0);
          const bv = this.numberField(block, 'B', 0);
          stage.pushFrame(adjustLab(frame, l, a, bv));
          break;
        }
        case 'image_false_color': {
          const frame = stage.frame;
          if (!frame) break;
          const r = String(block.getFieldValue('R') ?? 'r') as 'r' | 'g' | 'b';
          const g = String(block.getFieldValue('G') ?? 'g') as 'r' | 'g' | 'b';
          const b = String(block.getFieldValue('B') ?? 'b') as 'r' | 'g' | 'b';
          stage.pushFrame(falseColor(frame, r, g, b));
          break;
        }
        case 'image_compare': {
          const frame = stage.frame;
          if (!frame) break;
          const split = Math.max(0, Math.min(100, this.numberField(block, 'SPLIT', 50))) / 100;
          const out = new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
          const src = stage.sourceCanvas;
          const tmp = document.createElement('canvas');
          tmp.width = out.width;
          tmp.height = out.height;
          const tctx = tmp.getContext('2d')!;
          tctx.drawImage(src, 0, 0, out.width, out.height);
          const orig = tctx.getImageData(0, 0, out.width, out.height).data;
          const d = out.data;
          const cut = Math.round(out.width * split);
          for (let y = 0; y < out.height; y++) {
            for (let x = 0; x < cut; x++) {
              const i = (y * out.width + x) * 4;
              d[i] = orig[i];
              d[i + 1] = orig[i + 1];
              d[i + 2] = orig[i + 2];
              d[i + 3] = orig[i + 3];
            }
          }
          stage.pushFrame(out);
          break;
        }
        case 'image_profile': {
          const frame = stage.frame;
          if (!frame) break;
          const x1 = this.numberField(block, 'X1', 0),
            y1 = this.numberField(block, 'Y1', 0),
            x2 = this.numberField(block, 'X2', 100),
            y2 = this.numberField(block, 'Y2', 100);
          const out = new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height);
          const c = document.createElement('canvas');
          c.width = out.width;
          c.height = out.height;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.putImageData(out, 0, 0);
            ctx.strokeStyle = '#ffeb3b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
            const vals: number[] = [];
            for (let i = 0; i < n; i++) {
              const t2 = i / (n - 1);
              const x = Math.round(x1 + (x2 - x1) * t2);
              const y = Math.round(y1 + (y2 - y1) * t2);
              const idx =
                (Math.max(0, Math.min(out.height - 1, y)) * out.width +
                  Math.max(0, Math.min(out.width - 1, x))) *
                4;
              vals.push(
                Math.round(
                  0.299 * out.data[idx] + 0.587 * out.data[idx + 1] + 0.114 * out.data[idx + 2],
                ),
              );
            }
            const pw = Math.min(260, out.width - 20),
              ph = 100,
              ox = 10,
              oy = out.height - 10;
            ctx.fillStyle = 'rgba(0,0,0,0.55)';
            ctx.fillRect(ox - 4, oy - ph - 10, pw + 8, ph + 14);
            ctx.strokeStyle = '#00e676';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            vals.forEach((v, i) => {
              const px = ox + (i / (vals.length - 1)) * pw;
              const py = oy - (v / 255) * ph;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
            stage.pushFrame(ctx.getImageData(0, 0, out.width, out.height));
          }
          break;
        }
        case 'image_histogram': {
          const frame = stage.frame;
          if (!frame) break;
          const mode = String(block.getFieldValue('MODE') ?? 'equalize');
          stage.pushFrame(mode === 'show' ? drawHistogram(frame) : histogramEqualize(frame));
          break;
        }
        case 'image_hist_equalize': {
          const frame = stage.frame;
          if (!frame) break;
          stage.pushFrame(histogramEqualize(frame));
          break;
        }
        case 'image_histogram_view': {
          const frame = stage.frame;
          if (!frame) break;
          stage.pushFrame(drawHistogram(frame));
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
          const kernel = String(block.getFieldValue('KERNEL')) as EdgeKernel | 'canny';
          if (kernel === 'canny') {
            const t1 = this.numberField(block, 'T1', 50);
            const t2 = this.numberField(block, 'T2', 150);
            stage.pushFrame(cannyEdge(frame, t1, t2));
          } else {
            stage.pushFrame(edgeDetect(frame, kernel));
          }
          break;
        }
        case 'image_canny': {
          const frame = stage.frame;
          if (!frame) break;
          const t1 = this.numberField(block, 'T1', 50);
          const t2 = this.numberField(block, 'T2', 150);
          stage.pushFrame(cannyEdge(frame, t1, t2));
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
        case 'seg_color_mask': {
          const frame = stage.frame;
          if (!frame) break;
          const color = String(block.getFieldValue('COLOR') ?? 'green') as
            'green' | 'red' | 'blue' | 'yellow';
          const tol = this.numberField(block, 'TOL', 35);
          stage.pushFrame(colorRangeMask(frame, color, tol));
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
        case 'seg_morphology': {
          const frame = stage.frame;
          if (!frame) break;
          const op = String(block.getFieldValue('OP') ?? 'open') as 'open' | 'close';
          const iters = this.numberField(block, 'ITERS', 1);
          const size = Number(block.getFieldValue('SIZE'));
          stage.pushFrame(morphology(frame, op, iters, size));
          break;
        }
        case 'seg_remove_small': {
          const frame = stage.frame;
          if (!frame) break;
          const min = this.numberField(block, 'MIN', 0.2);
          stage.pushFrame(removeSmallRegions(frame, min));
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

  /**
   * True when any block in the chain (including blocks nested inside if /
   * loop sockets) reads pose, hand or face data. Live video only runs a model
   * when this is true, so a fall check inside an `if` still gets fresh
   * landmarks.
   */
  private chainUsesModel(blocks: Blockly.Block[], group: 'pose' | 'hand' | 'face'): boolean {
    const seen = new Set<string>();
    const uses = (block: Blockly.Block): boolean => {
      const prop = String(block.getFieldValue('PROP') ?? '');
      const target = String(block.getFieldValue('TARGET') ?? '');
      if (group === 'hand') {
        if (block.type === 'hb_rock_paper_scissors') return true;
        if (block.type === 'hb_show_fingers') return true;
      }
      if (block.type === 'hb_point') return target.startsWith(`${group}:`);
      if (block.type === 'hb_value') {
        if (group === 'pose') return HUMAN_POSE_PROPS.has(prop);
        if (group === 'hand') return HUMAN_HAND_PROPS.has(prop);
        return HUMAN_FACE_PROPS.has(prop);
      }
      if (block.type === 'hb_analyze') {
        return String(block.getFieldValue('MODE') ?? 'pose') === group;
      }
      if (block.type === `hb_analyze_${group}`) return true;
      return block.type.startsWith(`hb_${group}`);
    };
    const walk = (block: Blockly.Block | null): boolean => {
      if (!block || seen.has(block.id)) return false;
      seen.add(block.id);
      if (uses(block)) return true;
      return block.getChildren(false).some(walk);
    };
    return blocks.some(walk);
  }

  private lastVisionAt = 0;
  private lastModelAt = 0;
  private lastObjectAt = 0;
  private lastSpotAt = 0;
  private lastRoiAt = 0;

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
        b.type === 'hb_analyze' ||
        b.type === 'hb_analyze_pose' ||
        b.type === 'hb_analyze_hand' ||
        b.type === 'hb_analyze_face' ||
        b.type === 'hb_value' ||
        b.type === 'hb_point' ||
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
        b.type === 'display_clear_drawings' ||
        b.type === 'box_manual' ||
        b.type === 'box_overlap_show',
    );
    const modelPredictBlocks = blocks.filter((b) => b.type === 'model_predict');
    const actionBlocks = blocks.filter(
      (b) =>
        b.type === 'control_if_value' ||
        b.type === 'control_if_else_value' ||
        b.type === 'control_if' ||
        b.type === 'control_if_else' ||
        b.type === 'variables_set' ||
        b.type === 'math_change' ||
        b.type === 'display_alert_sound' ||
        b.type === 'display_measure' ||
        b.type === 'display_measure_objects',
    );
    const modelSettingBlocks = blocks.filter(
      (b) => b.type === 'model_threshold' || b.type === 'model_smooth',
    );
    const objectDetectBlocks = blocks.filter((b) => b.type === 'object_detect');
    const objectClassifyBlocks = blocks.filter((b) => b.type === 'object_classify');
    const objectDrawBlocks = blocks.filter((b) => b.type === 'object_draw');
    const objectThresholdBlocks = blocks.filter((b) => b.type === 'object_threshold');
    const objectCropBlocks = blocks.filter((b) => b.type === 'object_crop');
    const spotFindBlocks = blocks.filter((b) => b.type === 'spots_find');
    const spotDrawBlocks = blocks.filter((b) => b.type === 'spots_draw');
    const roiTrackBlocks = blocks.filter((b) => b.type === 'roi_track');
    const smartTrackBlocks = blocks.filter((b) => b.type === 'smart_tracking');
    if (smartTrackBlocks.length) {
      this.applySmartTrackingBlock(smartTrackBlocks[smartTrackBlocks.length - 1], false);
    }
    const liveDetectInterval = smartTrackerState.isEnabled()
      ? smartTrackerState.getIntervalMs()
      : 250;
    if (
      !analyzeBlocks.length &&
      !displayBlocks.length &&
      !drawBlocks.length &&
      !modelPredictBlocks.length &&
      !modelSettingBlocks.length &&
      !objectDetectBlocks.length &&
      !objectClassifyBlocks.length &&
      !objectDrawBlocks.length &&
      !objectThresholdBlocks.length &&
      !objectCropBlocks.length &&
      !spotFindBlocks.length &&
      !spotDrawBlocks.length &&
      !roiTrackBlocks.length &&
      !smartTrackBlocks.length &&
      !actionBlocks.length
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
      if (now - this.lastSpotAt >= liveDetectInterval) {
        this.lastSpotAt = now;
        spotState.setDrawBoxes(String(spotFindBlocks[0].getFieldValue('STATE') ?? 'on') === 'on');
        spotState.find(
          stage.frame,
          this.numberField(spotFindBlocks[0], 'MIN', 0.3),
          String(spotFindBlocks[0].getFieldValue('MODE') ?? 'spots') as RegionMode,
        );
        if (counterState.getZone()) this.updateCrossingCounter(spotState.getSpots());
      } else if (smartTrackerState.isEnabled() && counterState.getZone()) {
        smartTrackerState.predict(now);
      }
    }

    if (objectDetectBlocks.length && detectorState.isLoaded && stage.hasImage) {
      detectorState.setLabelFilter(String(objectDetectBlocks[0].getFieldValue('LABEL') ?? 'any'));
      detectorState.setScoreThreshold(this.numberField(objectDetectBlocks[0], 'VALUE', 0.35));
      detectorState.setDrawBoxes(
        String(objectDetectBlocks[0].getFieldValue('STATE') ?? 'on') === 'on',
      );
      const now = performance.now();
      if (now - this.lastObjectAt >= liveDetectInterval && !this.objectDetectBusy) {
        this.lastObjectAt = now;
        this.objectDetectBusy = true;
        detectorState.clearCrop();
        const base = stage.frame;
        if (!base) {
          this.objectDetectBusy = false;
          return;
        }
        try {
          await detectorState.detect(stage.frameCanvas);
          if (counterState.getZone()) this.updateCrossingCounter(detectorState.getResults());
          for (const block of objectCropBlocks) {
            const label = String(block.getFieldValue('LABEL') ?? 'any');
            detectorState.setCrop(detectorState.crop(base, label));
          }
          // Multi-model pipeline: classify each detected box without replacing the stage.
          if (objectClassifyBlocks.length && modelState.isLoaded) {
            for (const block of objectClassifyBlocks) {
              const label = String(block.getFieldValue('LABEL') ?? 'any');
              try {
                await detectorState.classify(base, label, (canvas) => modelState.predict(canvas));
              } catch {
                /* keep detector boxes even if classification fails for one frame */
              }
            }
          }
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          this.hooks.log(`Detection failed: ${reason}`, 'error');
        } finally {
          this.objectDetectBusy = false;
        }
      } else if (smartTrackerState.isEnabled() && counterState.getZone()) {
        smartTrackerState.predict(now);
      }
      // Redraw the cached boxes every frame so they do not flash between detections.
      if (detectorState.shouldDrawBoxes) {
        drawDetections(stage.frameCanvas, detectorState.getResults());
      }
      if (counterState.getZone()) { this.drawCountZone(); }
      if (detectorState.shouldDrawBoxes || counterState.getZone()) {
        stage.refresh();
      }
    } else if (objectClassifyBlocks.length && modelState.isLoaded && stage.hasImage && stage.frame) {
      // Classify existing detections even when no detect block is in this live chain.
      const base = stage.frame;
      for (const block of objectClassifyBlocks) {
        const label = String(block.getFieldValue('LABEL') ?? 'any');
        try {
          await detectorState.classify(base, label, (canvas) => modelState.predict(canvas));
        } catch {
          /* ignore transient classification errors */
        }
      }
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
      const mode = String(spotFindBlocks[0]?.getFieldValue('MODE') ?? 'spots');
      const raw = mode === 'spots' && modelState.isLoaded ? modelState.getLabel() : '';
      const caption = raw && raw !== '—' ? raw : mode === 'spots' ? 'spot' : 'region';
      drawSpots(stage.frameCanvas, spotState.getSpots(), caption);
      stage.refresh();
    }
    if (counterState.getZone() && stage.hasImage && !(spotFindBlocks.length || spotDrawBlocks.length) && !(objectDetectBlocks.length && detectorState.isLoaded)) {
      this.drawCountZone();
      stage.refresh();
    }

    // User-drawn regions follow the moving object on every frame — no model.
    if (roiTrackBlocks.length && stage.hasImage && stage.frame) {
      roiState.setShowLabels(String(roiTrackBlocks[0].getFieldValue('LABELS') ?? 'on') === 'on');
      const now = performance.now();
      if (now - this.lastRoiAt >= 90) {
        this.lastRoiAt = now;
        roiState.ensureTemplates(stage.frame);
        roiState.track(stage.frame);
        stage.refresh();
      }
    }

    if (modelPredictBlocks.length && modelState.isLoaded && stage.hasImage) {
      modelState.setThreshold(this.numberField(modelPredictBlocks[0], 'VALUE', 0.7));
      modelState.setSmooth(this.numberField(modelPredictBlocks[0], 'FRAMES', 5));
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

    const wantsPose = this.chainUsesModel(blocks, 'pose');
    const wantHand = this.chainUsesModel(blocks, 'hand');
    const wantFace = this.chainUsesModel(blocks, 'face');
    if ((analyzeBlocks.length || wantsPose || wantHand || wantFace) && stage.hasImage) {
      const now = performance.now();
      if (now - this.lastVisionAt >= 400) {
        this.lastVisionAt = now;
        // Hand landmarks are shared by `analyze hand` and the game block, so run
        // each model once per tick even if several blocks use the same output.
        if (wantsPose) {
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
    // Update click-picked trackers for video/live frames.
    if ((trackerState.p1 || trackerState.p2) && stage.hasImage && stage.frame) {
      const dets = detectorState
        .getResults()
        .map((r) => ({ label: r.label, x: r.x, y: r.y, width: r.width, height: r.height }));
      if (trackerState.p1) updateTrackedPoint(1, stage.frame, dets);
      if (trackerState.p2) updateTrackedPoint(2, stage.frame, dets);
      const hasMeasureObj = actionBlocks.some((b) => b.type === 'display_measure_objects');
      if (!hasMeasureObj) {
        stage.pushFrame(drawTrackMarkers(stage.frame));
        stage.refresh();
      }
    }

    this.inLiveProcessing = true;
    try {
      for (const block of actionBlocks) {
        await this.executeBlock(block);
      }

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
        this.hooks.log(
          'Camera permission denied — allow camera access in browser settings',
          'error',
        );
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

  private async playVideo(
    url: string,
    name: string,
    fps: number,
    processBlocks: Blockly.Block[] = [],
  ) {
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

    videoControl.begin();
    await video.play();
    this.hooks.log(`Playing "${name}" at ${fps} fps`, 'info');

    const interval = 1000 / Math.max(1, Math.min(60, fps));
    let last = 0;

    try {
      while (!video.ended) {
        this.checkAborted();
        if (videoControl.stopRequested) break;
        if (videoControl.paused) {
          video.pause();
          await this.nextFrame();
          continue;
        }
        if (video.paused) await video.play().catch(() => undefined);
        await this.nextFrame();
        const now = performance.now();
        if (now - last >= interval) {
          last = now;
          stage.pushSourceFrame(video, name);
          if (counterState.getZone()) { this.drawCountZone(); stage.refresh(); }
          // Apply image processing + human-body/display blocks
          this.applyProcessingBlocks(processBlocks);
          await this.applyLiveVisionBlocks(processBlocks);
          if (counterState.getZone()) { this.drawCountZone(); stage.refresh(); }
        }
      }
      // Push one final frame and apply processing
      try {
        stage.pushSourceFrame(video, name);
        this.applyProcessingBlocks(processBlocks);
        await this.applyLiveVisionBlocks(processBlocks);
        if (counterState.getZone()) { this.drawCountZone(); stage.refresh(); }
      } catch {
        /* ignore if video is no longer drawable */
      }
      this.hooks.log(videoControl.stopRequested ? 'Video stopped' : 'Video finished', 'ok');
    } finally {
      videoControl.end();
    }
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
        if (counterState.getZone()) { this.drawCountZone(); stage.refresh(); }
        // Apply image processing + human-body/display blocks
        this.applyProcessingBlocks(processBlocks);
        await this.applyLiveVisionBlocks(processBlocks);
        if (counterState.getZone()) { this.drawCountZone(); stage.refresh(); }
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
