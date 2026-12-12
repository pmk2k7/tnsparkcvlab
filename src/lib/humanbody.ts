import * as tf from '@tensorflow/tfjs';
import * as posenet from '@tensorflow-models/posenet';
import * as handpose from '@tensorflow-models/handpose';

// ---- Types ----

export type PoseKeypoint = {
  name: string;
  x: number;
  y: number;
  score: number;
};

export type PoseResult = {
  keypoints: PoseKeypoint[];
  score: number;
};

export type HandKeypoint = {
  name: string;
  x: number;
  y: number;
  z: number;
};

export type HandResult = {
  landmarks: HandKeypoint[];
  annotations: {
    thumb: HandKeypoint[];
    indexFinger: HandKeypoint[];
    middleFinger: HandKeypoint[];
    ringFinger: HandKeypoint[];
    pinky: HandKeypoint[];
    palmBase: HandKeypoint[];
  };
  handedness: string;
};

// ---- Pose landmark names (PoseNet 17 keypoints) ----

export const POSE_LANDMARKS = [
  'nose',
  'leftEye',
  'rightEye',
  'leftEar',
  'rightEar',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
  'leftHip',
  'rightHip',
  'leftKnee',
  'rightKnee',
  'leftAnkle',
  'rightAnkle',
];

export const POSE_LANDMARK_LABELS: Record<string, string> = {
  nose: 'Nose',
  leftEye: 'Left Eye',
  rightEye: 'Right Eye',
  leftEar: 'Left Ear',
  rightEar: 'Right Ear',
  leftShoulder: 'Left Shoulder',
  rightShoulder: 'Right Shoulder',
  leftElbow: 'Left Elbow',
  rightElbow: 'Right Elbow',
  leftWrist: 'Left Wrist',
  rightWrist: 'Right Wrist',
  leftHip: 'Left Hip',
  rightHip: 'Right Hip',
  leftKnee: 'Left Knee',
  rightKnee: 'Right Knee',
  leftAnkle: 'Left Ankle',
  rightAnkle: 'Right Ankle',
};

// ---- Hand finger landmark names (MediaPipe 21 keypoints) ----

export const HAND_FINGERS = [
  'wrist',
  'thumb_cmc',
  'thumb_mcp',
  'thumb_ip',
  'thumb_tip',
  'index_mcp',
  'index_pip',
  'index_dip',
  'index_tip',
  'middle_mcp',
  'middle_pip',
  'middle_dip',
  'middle_tip',
  'ring_mcp',
  'ring_pip',
  'ring_dip',
  'ring_tip',
  'pinky_mcp',
  'pinky_pip',
  'pinky_dip',
  'pinky_tip',
];

export const HAND_FINGER_LABELS: Record<string, string> = {
  wrist: 'Wrist',
  thumb_cmc: 'Thumb CMC',
  thumb_mcp: 'Thumb MCP',
  thumb_ip: 'Thumb IP',
  thumb_tip: 'Thumb Tip',
  index_mcp: 'Index MCP',
  index_pip: 'Index PIP',
  index_dip: 'Index DIP',
  index_tip: 'Index Tip',
  middle_mcp: 'Middle MCP',
  middle_pip: 'Middle PIP',
  middle_dip: 'Middle DIP',
  middle_tip: 'Middle Tip',
  ring_mcp: 'Ring MCP',
  ring_pip: 'Ring PIP',
  ring_dip: 'Ring DIP',
  ring_tip: 'Ring Tip',
  pinky_mcp: 'Pinky MCP',
  pinky_pip: 'Pinky PIP',
  pinky_dip: 'Pinky DIP',
  pinky_tip: 'Pinky Tip',
};

// ---- State ----

let poseModel: posenet.PoseNet | null = null;
let handModel: Awaited<ReturnType<typeof handpose.load>> | null = null;
let poseResults: PoseResult[] = [];
let handResults: HandResult[] = [];
let modelsLoading = false;
let modelsLoaded = false;

// ---- Model loading ----

export async function loadModels(): Promise<void> {
  if (modelsLoaded) return;
  if (modelsLoading) {
    // Wait for loading to complete
    while (modelsLoading) {
      await new Promise((r) => setTimeout(r, 100));
    }
    return;
  }
  modelsLoading = true;
  try {
    await tf.ready();
    poseModel = await posenet.load({
      architecture: 'MobileNetV1',
      outputStride: 16,
      inputResolution: { width: 257, height: 257 },
      multiplier: 0.5,
    });
    handModel = await handpose.load();
    modelsLoaded = true;
  } catch (e) {
    console.error('Failed to load human body models:', e);
  } finally {
    modelsLoading = false;
  }
}

export function areModelsLoaded(): boolean {
  return modelsLoaded;
}

export function isModelsLoading(): boolean {
  return modelsLoading;
}

// ---- Pose detection ----

export async function analyzePose(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
): Promise<PoseResult[]> {
  if (!poseModel) {
    await loadModels();
  }
  if (!poseModel) return [];

  const poses = await poseModel.estimatePoses(source, {
    flipHorizontal: false,
    decodingMethod: 'multi-person',
  });

  poseResults = poses.map((p) => ({
    keypoints: p.keypoints.map((kp) => ({
      name: kp.part,
      x: kp.position.x,
      y: kp.position.y,
      score: kp.score,
    })),
    score: p.score,
  }));

  return poseResults;
}

export function getPoseCount(): number {
  return poseResults.length;
}

export function getPoseKeypoint(landmark: string, personIndex: number = 0): PoseKeypoint | null {
  const pose = poseResults[personIndex];
  if (!pose) return null;
  return pose.keypoints.find((kp) => kp.name === landmark) || null;
}

export function isPoseKeypointDetected(
  landmark: string,
  personIndex: number = 0,
  threshold: number = 0.5,
): boolean {
  const kp = getPoseKeypoint(landmark, personIndex);
  return kp !== null && kp.score >= threshold;
}

/**
 * Fall-detection heuristic: a person is "lying down" when the shoulder-to-hip
 * line is closer to horizontal than vertical.
 *
 * The test is `|Δy| <= |Δx|`, i.e. the torso is within 45° of the floor. That is
 * true for somebody who has fallen and stays false for a person standing or
 * sitting upright, and it does not depend on how far the person is from the
 * camera. Both visible sides of the body must agree.
 */
export function isPoseLying(personIndex: number = 0, threshold: number = 0.4): boolean {
  const pose = poseResults[personIndex];
  if (!pose) return false;

  const sideIsFlat = (shoulder: string, hip: string): boolean | null => {
    const a = pose.keypoints.find((kp) => kp.name === shoulder && kp.score >= threshold);
    const b = pose.keypoints.find((kp) => kp.name === hip && kp.score >= threshold);
    if (!a || !b) return null;
    return Math.abs(a.y - b.y) <= Math.abs(a.x - b.x);
  };

  const sides = [
    sideIsFlat('leftShoulder', 'leftHip'),
    sideIsFlat('rightShoulder', 'rightHip'),
  ].filter((value): value is boolean => value !== null);

  return sides.length > 0 && sides.every(Boolean);
}

// ---- Hand detection ----

export async function analyzeHand(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
): Promise<HandResult[]> {
  if (!handModel) {
    await loadModels();
  }
  if (!handModel) return [];

  const predictions = await handModel.estimateHands(source);

  handResults = predictions.map((pred) => {
    const landmarks = pred.landmarks.map((lm, i) => ({
      name: HAND_FINGERS[i] || `point_${i}`,
      x: lm[0],
      y: lm[1],
      z: lm[2],
    }));

    const annotations = {
      thumb: [landmarks[1], landmarks[2], landmarks[3], landmarks[4]],
      indexFinger: [landmarks[5], landmarks[6], landmarks[7], landmarks[8]],
      middleFinger: [landmarks[9], landmarks[10], landmarks[11], landmarks[12]],
      ringFinger: [landmarks[13], landmarks[14], landmarks[15], landmarks[16]],
      pinky: [landmarks[17], landmarks[18], landmarks[19], landmarks[20]],
      palmBase: [landmarks[0]],
    };

    return {
      landmarks,
      annotations,
      handedness: (pred as any).handedness || 'unknown',
    };
  });

  return handResults;
}

export function isHandDetected(): boolean {
  return handResults.length > 0;
}

export function getHandKeypoint(finger: string, handIndex: number = 0): HandKeypoint | null {
  const hand = handResults[handIndex];
  if (!hand) return null;
  return hand.landmarks.find((lm) => lm.name === finger) || null;
}

export function getFingerCount(handIndex: number = 0): number {
  const hand = handResults[handIndex];
  if (!hand) return 0;

  const lm = hand.landmarks;
  let count = 0;

  // Thumb: tip (4) is to the right/left of IP (3) depending on hand
  // Simple heuristic: if tip y < pip y, finger is up
  const fingers = [
    { tip: 4, pip: 3 }, // thumb
    { tip: 8, pip: 6 }, // index
    { tip: 12, pip: 10 }, // middle
    { tip: 16, pip: 14 }, // ring
    { tip: 20, pip: 18 }, // pinky
  ];

  for (const f of fingers) {
    if (f.tip === 4) {
      // Thumb: check x position
      if (lm[f.tip].x > lm[f.pip].x) count++;
    } else {
      if (lm[f.tip].y < lm[f.pip].y) count++;
    }
  }

  return count;
}

export function getHandSign(handIndex: number = 0): string {
  const count = getFingerCount(handIndex);
  const hand = handResults[handIndex];
  if (!hand) return 'none';

  // Simple gesture recognition based on finger count
  if (count === 0) return 'fist';
  if (count === 1) return 'one';
  if (count === 2) return 'peace';
  if (count === 3) return 'three';
  if (count === 4) return 'four';
  if (count === 5) return 'open';

  return 'unknown';
}

// ---- Face (MediaPipe Face Landmarker via CDN) ----

export type FaceBox = { x: number; y: number; width: number; height: number };
export type FacePoint = { name: string; x: number; y: number; z: number };
export type FaceResult = {
  landmarks: FacePoint[];
  box: FaceBox;
  score: number;
};

export const FACE_POINTS = [
  'face_center',
  'left_eye',
  'right_eye',
  'nose_tip',
  'mouth_left',
  'mouth_right',
  'left_ear',
  'right_ear',
  'chin',
  'forehead',
] as const;

const FACE_POINT_INDEX: Record<string, number> = {
  face_center: 1,
  left_eye: 468, // iris center if available else fallback below
  right_eye: 473,
  nose_tip: 4,
  mouth_left: 61,
  mouth_right: 291,
  left_ear: 234,
  right_ear: 454,
  chin: 152,
  forehead: 10,
};
const FACE_POINT_FALLBACK: Record<string, number> = {
  left_eye: 33,
  right_eye: 263,
};

let faceLandmarker: any = null;
let faceLoading = false;
let faceLoaded = false;
let faceResults: FaceResult[] = [];
let rememberedFace: number[] | null = null;

async function loadFaceModel(): Promise<void> {
  if (faceLoaded) return;
  if (faceLoading) {
    while (faceLoading) await new Promise((r) => setTimeout(r, 100));
    return;
  }
  faceLoading = true;
  try {
    // Loaded from CDN at runtime — kept in a variable so tsc doesn't try to
    // resolve the https specifier (it has no type declarations).
    const visionCdn = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const vision = await import(/* @vite-ignore */ visionCdn);
    const fileset = await vision.FilesetResolver.forVisionTasks(`${visionCdn}/wasm`);
    faceLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      },
      runningMode: 'IMAGE',
      numFaces: 4,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    });
    faceLoaded = true;
  } catch (e) {
    console.error('Failed to load face model:', e);
  } finally {
    faceLoading = false;
  }
}

function faceBoxFromLandmarks(landmarks: any[], width: number, height: number): FaceBox {
  let minX = 1,
    minY = 1,
    maxX = 0,
    maxY = 0;
  for (const lm of landmarks) {
    const x = lm.x;
    const y = lm.y;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  minX = Math.max(0, minX) * width;
  minY = Math.max(0, minY) * height;
  maxX = Math.min(1, maxX) * width;
  maxY = Math.min(1, maxY) * height;
  return { x: minX, y: minY, width: Math.max(0, maxX - minX), height: Math.max(0, maxY - minY) };
}

function pickFacePoint(landmarks: any[], name: string, width: number, height: number): FacePoint {
  const idx = FACE_POINT_INDEX[name] ?? FACE_POINT_FALLBACK[name] ?? 1;
  const lm = landmarks[idx] ||
    landmarks[FACE_POINT_FALLBACK[name] ?? 1] ||
    landmarks[1] || { x: 0, y: 0, z: 0 };
  return { name, x: lm.x * width, y: lm.y * height, z: lm.z ?? 0 };
}

function faceDescriptor(landmarks: any[]): number[] {
  // Simple normalized landmark descriptor for basic same-face matching.
  const keys = [1, 33, 263, 61, 291, 199, 10, 152, 234, 454, 94, 324, 2, 168];
  const base = landmarks[1] || { x: 0, y: 0, z: 0 };
  const left = landmarks[234] || base;
  const right = landmarks[454] || base;
  const scale = Math.max(0.0001, Math.hypot(right.x - left.x, right.y - left.y));
  const out: number[] = [];
  for (const i of keys) {
    const lm = landmarks[i] || base;
    out.push((lm.x - base.x) / scale, (lm.y - base.y) / scale, (lm.z ?? 0) / scale);
  }
  return out;
}

function descriptorDistance(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  if (!n) return 999;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum / n);
}

export async function analyzeFace(
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
): Promise<FaceResult[]> {
  if (!faceLandmarker) await loadFaceModel();
  if (!faceLandmarker) return [];
  const width =
    (source as any).videoWidth || (source as any).naturalWidth || (source as any).width || 0;
  const height =
    (source as any).videoHeight || (source as any).naturalHeight || (source as any).height || 0;
  if (!width || !height) return [];
  const result = faceLandmarker.detect(source);
  const faces = result.faceLandmarks || [];
  faceResults = faces.map((landmarks: any[]) => {
    const named = FACE_POINTS.map((name) => pickFacePoint(landmarks, name, width, height));
    // include all landmarks too for anatomy/generic access
    const all = landmarks.map((lm: any, i: number) => ({
      name: `p${i}`,
      x: lm.x * width,
      y: lm.y * height,
      z: lm.z ?? 0,
    }));
    return {
      landmarks: [...named, ...all],
      box: faceBoxFromLandmarks(landmarks, width, height),
      score: 1,
    };
  });
  return faceResults;
}

export function getFaceCount(): number {
  return faceResults.length;
}

export function getFaceBox(index = 0): FaceBox | null {
  return faceResults[index]?.box ?? null;
}

export function getFacePoint(name: string, index = 0): FacePoint | null {
  const face = faceResults[index];
  if (!face) return null;
  return face.landmarks.find((p) => p.name === name) ?? null;
}

export function rememberFace(index = 0): boolean {
  const face = faceResults[index];
  if (!face) return false;
  // Recompute descriptor from raw landmark list if possible by using stored pN points
  const raw = face.landmarks
    .filter((p) => p.name.startsWith('p'))
    .map((p) => ({ x: p.x, y: p.y, z: p.z }));
  if (raw.length < 100) return false;
  // normalize to 0..1-ish using box
  const b = face.box;
  const scale = Math.max(1, b.width);
  const norm = raw.map((p) => ({ x: (p.x - b.x) / scale, y: (p.y - b.y) / scale, z: p.z / scale }));
  rememberedFace = faceDescriptor(norm as any);
  return true;
}

export function clearRememberedFace(): void {
  rememberedFace = null;
}

export function hasRememberedFace(): boolean {
  return rememberedFace !== null;
}

export function getFaceMatchScore(index = 0): number {
  const face = faceResults[index];
  if (!face || !rememberedFace) return 0;
  const raw = face.landmarks
    .filter((p) => p.name.startsWith('p'))
    .map((p) => ({ x: p.x, y: p.y, z: p.z }));
  if (raw.length < 100) return 0;
  const b = face.box;
  const scale = Math.max(1, b.width);
  const norm = raw.map((p) => ({ x: (p.x - b.x) / scale, y: (p.y - b.y) / scale, z: p.z / scale }));
  const dist = descriptorDistance(faceDescriptor(norm as any), rememberedFace);
  // Convert distance to 0..1 score (lower distance = better).
  const score = Math.max(0, Math.min(1, 1 - dist / 0.35));
  return Math.round(score * 100) / 100;
}

export function isSameFace(index = 0, threshold = 0.75): boolean {
  if (!rememberedFace) return false;
  return getFaceMatchScore(index) >= threshold;
}

export function drawFaceOverlay(
  canvas: HTMLCanvasElement,
  faces: FaceResult[] = faceResults,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.save();
  ctx.strokeStyle = '#00FF88';
  ctx.lineWidth = 2;
  ctx.fillStyle = '#00FF88';
  ctx.font = '12px sans-serif';
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    ctx.strokeRect(f.box.x, f.box.y, f.box.width, f.box.height);
    ctx.fillText(`Face ${i + 1}`, f.box.x + 4, Math.max(12, f.box.y - 4));
    const eyes = ['left_eye', 'right_eye', 'nose_tip', 'mouth_left', 'mouth_right'];
    for (const name of eyes) {
      const p = f.landmarks.find((x) => x.name === name);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function clearVisionResults(): void {
  poseResults = [];
  handResults = [];
  faceResults = [];
}

// ---- Drawing helpers (for preview overlay) ----

export function drawPoseOverlay(
  canvas: HTMLCanvasElement,
  poses: PoseResult[],
  scaleX: number = 1,
  scaleY: number = 1,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Draw skeleton connections
  const connections = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 4], // head
    [5, 6],
    [5, 7],
    [7, 9],
    [6, 8],
    [8, 10], // arms
    [5, 11],
    [6, 12],
    [11, 12], // torso
    [11, 13],
    [13, 15],
    [12, 14],
    [14, 16], // legs
  ];

  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = 2;
  for (const pose of poses) {
    for (const [a, b] of connections) {
      const pa = pose.keypoints[a];
      const pb = pose.keypoints[b];
      if (pa && pb && pa.score > 0.3 && pb.score > 0.3) {
        ctx.beginPath();
        ctx.moveTo(pa.x * scaleX, pa.y * scaleY);
        ctx.lineTo(pb.x * scaleX, pb.y * scaleY);
        ctx.stroke();
      }
    }
    // Draw keypoints
    for (const kp of pose.keypoints) {
      if (kp.score > 0.3) {
        ctx.fillStyle = '#FF0000';
        ctx.beginPath();
        ctx.arc(kp.x * scaleX, kp.y * scaleY, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

export function drawHandOverlay(
  canvas: HTMLCanvasElement,
  hands: HandResult[],
  scaleX: number = 1,
  scaleY: number = 1,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const connections = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4], // thumb
    [0, 5],
    [5, 6],
    [6, 7],
    [7, 8], // index
    [0, 9],
    [9, 10],
    [10, 11],
    [11, 12], // middle
    [0, 13],
    [13, 14],
    [14, 15],
    [15, 16], // ring
    [0, 17],
    [17, 18],
    [18, 19],
    [19, 20], // pinky
    [5, 9],
    [9, 13],
    [13, 17], // palm
  ];

  ctx.strokeStyle = '#00FFFF';
  ctx.lineWidth = 2;
  for (const hand of hands) {
    for (const [a, b] of connections) {
      const pa = hand.landmarks[a];
      const pb = hand.landmarks[b];
      if (pa && pb) {
        ctx.beginPath();
        ctx.moveTo(pa.x * scaleX, pa.y * scaleY);
        ctx.lineTo(pb.x * scaleX, pb.y * scaleY);
        ctx.stroke();
      }
    }
    // Draw landmarks
    for (const lm of hand.landmarks) {
      ctx.fillStyle = '#FFFF00';
      ctx.beginPath();
      ctx.arc(lm.x * scaleX, lm.y * scaleY, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
