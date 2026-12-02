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

export function getPoseKeypoint(
  landmark: string,
  personIndex: number = 0,
): PoseKeypoint | null {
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

export function getHandKeypoint(
  finger: string,
  handIndex: number = 0,
): HandKeypoint | null {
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
    [0, 1], [0, 2], [1, 3], [2, 4], // head
    [5, 6], [5, 7], [7, 9], [6, 8], [8, 10], // arms
    [5, 11], [6, 12], [11, 12], // torso
    [11, 13], [13, 15], [12, 14], [14, 16], // legs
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
    [0, 1], [1, 2], [2, 3], [3, 4], // thumb
    [0, 5], [5, 6], [6, 7], [7, 8], // index
    [0, 9], [9, 10], [10, 11], [11, 12], // middle
    [0, 13], [13, 14], [14, 15], [15, 16], // ring
    [0, 17], [17, 18], [18, 19], [19, 20], // pinky
    [5, 9], [9, 13], [13, 17], // palm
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