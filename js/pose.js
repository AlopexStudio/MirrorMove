// Pose detection (MediaPipe Tasks Vision), compact pose format, comparison and drawing.
import { FilesetResolver, PoseLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/vision_bundle.mjs';

const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const MODEL_BASE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker';
export const MODELS = {
  lite: `${MODEL_BASE}/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task`,
  full: `${MODEL_BASE}/pose_landmarker_full/float16/latest/pose_landmarker_full.task`,
  heavy: `${MODEL_BASE}/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task`,
};

// We keep 13 of the 33 MediaPipe landmarks: nose, shoulders, elbows, wrists, hips, knees, ankles.
export const KP = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export const N_KP = KP.length;
// Local indices
export const NOSE = 0, LS = 1, RS = 2, LE = 3, RE = 4, LW = 5, RW = 6, LH = 7, RH = 8, LK = 9, RK = 10, LA = 11, RA = 12;
// Left/right swap for mirrored comparison
const SWAP = [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11];

// Body segments used for scoring: [from, to, weight].
// Arms carry most of a dance pose; the torso barely changes, so it gets a small weight
// (otherwise any two poses look alike). Tuned on real charts: random pose pairs ≈ 0.59, same pose + noise ≈ 0.92.
export const SEGMENTS = [
  [LS, LE, 1.5], [LE, LW, 1.5], [RS, RE, 1.5], [RE, RW, 1.5], // arms
  [LH, LK, 1], [LK, LA, 1], [RH, RK, 1], [RK, RA, 1], // legs
  [LS, RS, 0.3], [LH, RH, 0.3], [LS, LH, 0.3], [RS, RH, 0.3], // torso
];
const ANGLE_FULL = 12; // degrees of error that still score 1
const ANGLE_ZERO = 60; // degrees of error that score 0

let filesetPromise = null;
const landmarkerCache = new Map();

/**
 * Creates (or reuses) a PoseLandmarker in VIDEO mode. `key` lets callers keep independent instances;
 * numPoses > 1 lets the chart analysis follow one dancer when several are on screen.
 */
export async function getLandmarker(model = 'lite', key = 'default', numPoses = 1) {
  const cacheKey = `${model}:${key}:${numPoses}`;
  if (landmarkerCache.has(cacheKey)) return landmarkerCache.get(cacheKey);
  const promise = (async () => {
    filesetPromise ??= FilesetResolver.forVisionTasks(WASM_PATH);
    const fileset = await filesetPromise;
    const options = (delegate) => ({
      baseOptions: { modelAssetPath: MODELS[model] ?? MODELS.lite, delegate },
      runningMode: 'VIDEO',
      numPoses,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      return wrap(await PoseLandmarker.createFromOptions(fileset, options('GPU')));
    } catch (err) {
      console.warn('GPU delegate failed, falling back to CPU', err);
      return wrap(await PoseLandmarker.createFromOptions(fileset, options('CPU')));
    }
  })();
  landmarkerCache.set(cacheKey, promise);
  promise.catch(() => landmarkerCache.delete(cacheKey));
  return promise;
}

function wrap(landmarker) {
  let lastTs = 0;
  return {
    /** Detects a pose; returns compact pose (Float32Array of x,y,vis) or null. */
    detect(source) {
      return this.detectAll(source)[0] ?? null;
    },
    /** All detected people as compact poses. */
    detectAll(source) {
      let ts = Math.round(performance.now());
      if (ts <= lastTs) ts = lastTs + 1;
      lastTs = ts;
      const result = landmarker.detectForVideo(source, ts);
      return (result?.landmarks ?? []).map(toPose);
    },
    close() { landmarker.close(); },
  };
}

export function toPose(landmarks) {
  const p = new Float32Array(N_KP * 3);
  for (let i = 0; i < N_KP; i++) {
    const l = landmarks[KP[i]];
    p[i * 3] = l.x;
    p[i * 3 + 1] = l.y;
    p[i * 3 + 2] = l.visibility ?? 1;
  }
  return p;
}

export const vis = (p, i) => p[i * 3 + 2];

/** Unit direction vectors of all segments in true (aspect-corrected) space. */
function segmentDirs(p, aspect, mirror) {
  const out = new Array(SEGMENTS.length);
  for (let s = 0; s < SEGMENTS.length; s++) {
    let [a, b] = SEGMENTS[s];
    if (mirror) { a = SWAP[a]; b = SWAP[b]; }
    let dx = (p[b * 3] - p[a * 3]) * aspect;
    const dy = p[b * 3 + 1] - p[a * 3 + 1];
    if (mirror) dx = -dx;
    const len = Math.hypot(dx, dy) || 1e-6;
    out[s] = { x: dx / len, y: dy / len, v: Math.min(p[a * 3 + 2], p[b * 3 + 2]) };
  }
  return out;
}

/**
 * Compares a reference pose with a player pose.
 * Returns { score: 0..1, seg: per-segment scores (indexed like SEGMENTS, in the player's own labels) }.
 * mode: 'mirror' | 'direct' | 'any'
 */
export function comparePoses(ref, refAspect, player, playerAspect, mode = 'mirror') {
  if (!ref || !player) return { score: 0, seg: null };
  if (mode === 'any') {
    const a = comparePoses(ref, refAspect, player, playerAspect, 'mirror');
    const b = comparePoses(ref, refAspect, player, playerAspect, 'direct');
    return a.score >= b.score ? a : b;
  }
  const mirror = mode === 'mirror';
  const r = segmentDirs(ref, refAspect, false);
  const q = segmentDirs(player, playerAspect, mirror);
  let sum = 0, wsum = 0;
  const seg = new Float32Array(SEGMENTS.length).fill(-1);
  for (let s = 0; s < SEGMENTS.length; s++) {
    const w = SEGMENTS[s][2] * Math.min(1, r[s].v / 0.6);
    if (r[s].v < 0.3) continue; // dancer's limb not visible: ignore
    let sc;
    if (q[s].v < 0.3) {
      sc = 0.3; // player's limb not visible: partial credit
    } else {
      const dot = Math.max(-1, Math.min(1, r[s].x * q[s].x + r[s].y * q[s].y));
      const deg = Math.acos(dot) * 180 / Math.PI;
      sc = Math.max(0, Math.min(1, 1 - (deg - ANGLE_FULL) / (ANGLE_ZERO - ANGLE_FULL)));
    }
    sum += sc * w; wsum += w;
    // store per segment in the player's labelling, so the camera overlay can colour the right limb
    const playerSeg = mirror ? MIRROR_SEG[s] : s;
    seg[playerSeg] = sc;
  }
  return { score: wsum > 0 ? sum / wsum : 0, seg };
}
// segment index → its mirrored counterpart
const MIRROR_SEG = SEGMENTS.map(([a, b]) => {
  const ma = SWAP[a], mb = SWAP[b];
  return SEGMENTS.findIndex(([x, y]) => (x === ma && y === mb) || (x === mb && y === ma));
});

/** Hip centre and torso size of a pose (normalized coords), used to follow one person between frames. */
function bodyBox(p) {
  const x = (p[LS * 3] + p[RS * 3] + p[LH * 3] + p[RH * 3]) / 4;
  const y = (p[LS * 3 + 1] + p[RS * 3 + 1] + p[LH * 3 + 1] + p[RH * 3 + 1]) / 4;
  const size = Math.hypot((p[LS * 3] + p[RS * 3] - p[LH * 3] - p[RH * 3]) / 2, (p[LS * 3 + 1] + p[RS * 3 + 1] - p[LH * 3 + 1] - p[RH * 3 + 1]) / 2);
  return { x, y, size };
}

/**
 * Picks the person to follow: the one nearest to where the previous dancer was;
 * with no history, the biggest (closest to the camera) person.
 */
export function pickPerson(poses, prev) {
  if (!poses.length) return null;
  if (prev) {
    const b = bodyBox(prev);
    let best = null, bestD = Infinity;
    for (const p of poses) {
      const q = bodyBox(p);
      const d = Math.hypot(q.x - b.x, q.y - b.y) + Math.abs(q.size - b.size);
      if (d < bestD) { bestD = d; best = p; }
    }
    // nobody near the followed dancer: treat the frame as missing rather than jump to someone else
    return bestD <= Math.max(0.08, b.size * 0.6) ? best : null;
  }
  return poses.reduce((a, p) => (bodyBox(p).size > bodyBox(a).size ? p : a));
}

/** True when the key body parts are visible enough to play. */
export function bodyInFrame(p) {
  if (!p) return false;
  const need = [LS, RS, LH, RH];
  return need.every((i) => vis(p, i) > 0.6);
}

/** Scale reference: torso length in aspect-corrected units. */
export function torsoSize(p, aspect) {
  const sx = (p[LS * 3] + p[RS * 3]) / 2, sy = (p[LS * 3 + 1] + p[RS * 3 + 1]) / 2;
  const hx = (p[LH * 3] + p[RH * 3]) / 2, hy = (p[LH * 3 + 1] + p[RH * 3 + 1]) / 2;
  return Math.hypot((sx - hx) * aspect, sy - hy) || 0.2;
}

// ---------- Drawing ----------
export function scoreColor(s) {
  if (s < 0) return 'rgba(200,200,220,0.6)';
  const h = Math.round(Math.max(0, Math.min(1, s)) * 130); // red → green
  return `hsl(${h} 90% 55%)`;
}

/**
 * Draws a pose onto a canvas region. coords are normalized to the video frame.
 * opts: { color, segScores, lineWidth, x, y, w, h, minVis }
 */
export function drawPose(ctx, p, opts = {}) {
  if (!p) return;
  const { x = 0, y = 0, w = ctx.canvas.width, h = ctx.canvas.height, color = '#7cf', lineWidth = 4, segScores = null, minVis = 0.35 } = opts;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineWidth;
  const px = (i) => x + p[i * 3] * w, py = (i) => y + p[i * 3 + 1] * h;
  SEGMENTS.forEach(([a, b], s) => {
    if (vis(p, a) < minVis || vis(p, b) < minVis) return;
    ctx.strokeStyle = segScores && segScores[s] >= 0 ? scoreColor(segScores[s]) : color;
    ctx.beginPath(); ctx.moveTo(px(a), py(a)); ctx.lineTo(px(b), py(b)); ctx.stroke();
  });
  // head
  if (vis(p, NOSE) >= minVis) {
    const r = Math.max(4, lineWidth * 2.2);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px(NOSE), py(NOSE), r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#fff';
  for (let i = 1; i < N_KP; i++) {
    if (vis(p, i) < minVis) continue;
    ctx.beginPath(); ctx.arc(px(i), py(i), lineWidth * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Draws a pose scaled to fit a box (used for "next pose" cards). */
export function drawPoseFit(ctx, p, aspect, opts = {}) {
  if (!p) return;
  const W = ctx.canvas.width, H = ctx.canvas.height;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < N_KP; i++) {
    if (vis(p, i) < 0.35) continue;
    const X = p[i * 3] * aspect, Y = p[i * 3 + 1];
    minX = Math.min(minX, X); maxX = Math.max(maxX, X); minY = Math.min(minY, Y); maxY = Math.max(maxY, Y);
  }
  if (!isFinite(minX)) return;
  const pad = 0.14;
  const bw = Math.max(maxX - minX, 0.05), bh = Math.max(maxY - minY, 0.05);
  const scale = Math.min(W * (1 - 2 * pad) / bw, H * (1 - 2 * pad) / bh);
  const ox = (W - bw * scale) / 2 - minX * scale, oy = (H - bh * scale) / 2 - minY * scale;
  // express as drawPose region: x' = ox + px*aspect*scale
  drawPose(ctx, p, { ...opts, x: ox, y: oy, w: aspect * scale, h: scale });
}

/** Maps a pose from raw camera coords to the mirrored (selfie) view for display. */
export function mirrorX(p) {
  const out = new Float32Array(p);
  for (let i = 0; i < N_KP; i++) out[i * 3] = 1 - p[i * 3];
  return out;
}
