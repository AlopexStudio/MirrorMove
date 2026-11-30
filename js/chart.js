// Chart format: pre-computed dancer poses + key-pose checkpoints + media references.
import { N_KP, comparePoses, torsoSize, vis, LS, RS, LH, RH, LE, RE, LW, RW, LK, RK, LA, RA } from './pose.js';

export const FORMAT = 'mirrormove-chart';
export const VERSION = 1;
const BYTES_PER_POINT = 5; // uint16 x, uint16 y, uint8 visibility

// minimum gap between key poses, seconds
export const DENSITY = { easy: 1.5, normal: 1.0, hard: 0.65 };

// ---------- Encoding ----------
const quant = (v) => Math.round(Math.min(1, Math.max(0, (v + 0.5) / 2)) * 65535); // range -0.5..1.5
const dequant = (u) => (u / 65535) * 2 - 0.5;

export function encodeFrames(frames) {
  const bytes = new Uint8Array(frames.length * N_KP * BYTES_PER_POINT);
  const dv = new DataView(bytes.buffer);
  frames.forEach((f, i) => {
    if (!f) return; // zeros = missing frame (visibility 0)
    for (let k = 0; k < N_KP; k++) {
      const o = (i * N_KP + k) * BYTES_PER_POINT;
      dv.setUint16(o, quant(f[k * 3]), true);
      dv.setUint16(o + 2, quant(f[k * 3 + 1]), true);
      bytes[o + 4] = Math.round(Math.min(1, Math.max(0, f[k * 3 + 2])) * 255);
    }
  });
  return bytesToBase64(bytes);
}

export function decodeFrames(b64, count) {
  const bytes = base64ToBytes(b64);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = Math.min(count, Math.floor(bytes.length / (N_KP * BYTES_PER_POINT)));
  const frames = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = new Float32Array(N_KP * 3);
    let any = false;
    for (let k = 0; k < N_KP; k++) {
      const o = (i * N_KP + k) * BYTES_PER_POINT;
      const v = bytes[o + 4] / 255;
      p[k * 3] = dequant(dv.getUint16(o, true));
      p[k * 3 + 1] = dequant(dv.getUint16(o + 2, true));
      p[k * 3 + 2] = v;
      if (v > 0) any = true;
    }
    frames[i] = any ? p : null;
  }
  return frames;
}

function bytesToBase64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
function base64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// ---------- Access ----------
/** Returns decoded frames (cached on the chart object, not persisted). */
export function framesOf(chart) {
  if (!chart._frames) chart._frames = decodeFrames(chart.frames, chart.frameCount);
  return chart._frames;
}

/** Pose at chart time t (seconds), searching a few neighbouring samples if the exact one is missing. */
export function poseAt(chart, t) {
  const frames = framesOf(chart);
  const i = Math.round(t * chart.fps);
  for (let d = 0; d <= 3; d++) {
    const a = frames[i - d];
    if (a && i - d >= 0) return a;
    const b = frames[i + d];
    if (b) return b;
  }
  return null;
}

// ---------- Analysis helpers ----------
/** Per-frame motion: mean keypoint displacement relative to torso size. Missing frames → Infinity. */
export function computeMotion(frames, aspect) {
  const motion = new Float32Array(frames.length).fill(Infinity);
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (!a || !b) continue;
    const scale = torsoSize(b, aspect);
    let sum = 0, n = 0;
    for (let k = 1; k < N_KP; k++) {
      if (vis(a, k) < 0.4 || vis(b, k) < 0.4) continue;
      sum += Math.hypot((b[k * 3] - a[k * 3]) * aspect, b[k * 3 + 1] - a[k * 3 + 1]);
      n++;
    }
    if (n >= 4) motion[i] = sum / n / scale;
  }
  if (frames[0] && frames[1]) motion[0] = motion[1];
  return motion;
}

function usable(p) {
  return p && [LS, RS, LH, RH].every((k) => vis(p, k) > 0.5);
}

// Limbs whose extreme positions define a dance move: [landmark, weight]
const EFFECTORS = [[LW, 1], [RW, 1], [LA, 0.8], [RA, 0.8], [LE, 0.55], [RE, 0.55], [LK, 0.55], [RK, 0.55]];

/** Effector positions relative to the torso centre, in torso units (so camera distance doesn't matter). */
function bodyRelative(p, aspect) {
  if (!usable(p)) return null;
  const cx = (p[LS * 3] + p[RS * 3] + p[LH * 3] + p[RH * 3]) / 4;
  const cy = (p[LS * 3 + 1] + p[RS * 3 + 1] + p[LH * 3 + 1] + p[RH * 3 + 1]) / 4;
  const s = torsoSize(p, aspect);
  const out = new Float32Array(EFFECTORS.length * 3);
  EFFECTORS.forEach(([k], e) => {
    out[e * 3] = ((p[k * 3] - cx) * aspect) / s;
    out[e * 3 + 1] = (p[k * 3 + 1] - cy) / s;
    out[e * 3 + 2] = vis(p, k);
  });
  return out;
}

/**
 * "Extremeness" of each frame: how far any limb is from its own average position over ±0.6 s.
 * A quick wave out and back peaks exactly at the far point; steady or linear motion stays low.
 */
export function peakSignal(frames, fps, aspect) {
  const n = frames.length;
  const rel = frames.map((p) => bodyRelative(p, aspect));
  const W = Math.max(2, Math.round(fps * 0.6));
  const signal = new Float32Array(n);
  const E = EFFECTORS.length;
  for (let i = 0; i < n; i++) {
    const r = rel[i];
    if (!r) continue;
    const sum = new Float32Array(E * 2), cnt = new Float32Array(E);
    for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) {
      const q = rel[j];
      if (!q) continue;
      for (let e = 0; e < E; e++) {
        if (q[e * 3 + 2] < 0.4) continue;
        sum[e * 2] += q[e * 3]; sum[e * 2 + 1] += q[e * 3 + 1]; cnt[e]++;
      }
    }
    let best = 0;
    for (let e = 0; e < E; e++) {
      if (r[e * 3 + 2] < 0.4 || cnt[e] < W) continue;
      const dev = Math.hypot(r[e * 3] - sum[e * 2] / cnt[e], r[e * 3 + 1] - sum[e * 2 + 1] / cnt[e]);
      best = Math.max(best, dev * EFFECTORS[e][1]);
    }
    signal[i] = best;
  }
  return signal;
}

/**
 * Picks key poses automatically:
 *  1) motion peaks — the far point of a swing/wave/kick (local maxima of peakSignal);
 *  2) holds — moments where the dancer freezes in a pose while otherwise dancing.
 * Candidates are taken by strength, at least `minGap` seconds apart.
 */
export function autoCheckpoints(frames, fps, aspect, minGap = DENSITY.normal) {
  const n = frames.length;
  const signal = peakSignal(frames, fps, aspect);
  const speed = computeMotion(frames, aspect).map((m) => (isFinite(m) ? m * fps : Infinity)); // torso units / s

  // activity around each frame (±1.5 s), to ignore intros/outros where nobody dances
  const ar = Math.round(fps * 1.5);
  const activity = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - ar); j <= Math.min(n - 1, i + ar); j++) if (isFinite(speed[j])) { s += speed[j]; c++; }
    activity[i] = c ? s / c : 0;
  }

  const lead = 2.0; // the first pose is not earlier than 2 s so the preview has time to show
  const inRange = (i) => i / fps >= lead && i / fps <= n / fps - 0.5 && usable(frames[i]);
  const candidates = [];

  // 1) peaks
  const P = Math.max(1, Math.round(fps * 0.2));
  const PR = Math.max(2, Math.round(fps * 0.5));
  for (let i = 0; i < n; i++) {
    const v = signal[i];
    if (v < 0.3 || !inRange(i)) continue;
    let isMax = true, lo = v;
    for (let j = Math.max(0, i - PR); j <= Math.min(n - 1, i + PR); j++) {
      if (Math.abs(j - i) <= P && signal[j] > v) { isMax = false; break; }
      lo = Math.min(lo, signal[j]);
    }
    if (isMax && v - lo > 0.08) candidates.push({ i, prio: v, kind: 'peak' });
  }

  // 2) holds: speed stays low for ≥0.35 s while the dancer is otherwise active
  const minHold = Math.round(fps * 0.35);
  for (let i = 0; i < n;) {
    if (!(speed[i] < 0.35)) { i++; continue; }
    let j = i;
    while (j + 1 < n && speed[j + 1] < 0.35) j++;
    const mid = Math.round((i + j) / 2);
    if (j - i + 1 >= minHold && inRange(mid) && activity[mid] > 0.5) {
      candidates.push({ i: mid, prio: 0.45 + Math.min(1, (j - i + 1) / fps) * 0.3, kind: 'hold' });
    }
    i = j + 1;
  }

  candidates.sort((a, b) => b.prio - a.prio);
  const gap = Math.round(minGap * fps);
  const taken = new Uint8Array(n);
  const picked = [];
  for (const c of candidates) {
    // strong swings may come in quick succession (left-right-left): allow them closer together
    const g = c.prio > 0.8 ? Math.max(Math.round(fps * 0.45), Math.round(gap * 0.5)) : gap;
    let ok = true;
    for (let j = Math.max(0, c.i - g + 1); j < Math.min(n, c.i + g); j++) if (taken[j]) { ok = false; break; }
    if (!ok) continue;
    taken[c.i] = 1;
    picked.push(c.i);
  }
  picked.sort((a, b) => a - b);

  // drop a pose that just repeats the previous one a moment later
  const result = [];
  for (const i of picked) {
    const prev = result[result.length - 1];
    if (prev !== undefined && (i - prev) / fps < minGap) {
      if (comparePoses(frames[prev], aspect, frames[i], aspect, 'direct').score > 0.96) continue;
    }
    result.push(i);
  }
  return { checkpoints: result.map((i) => +(i / fps).toFixed(3)), motion: signal };
}

// ---------- Chart object ----------
export function newId() {
  return (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
}

/** Strips runtime-only fields (prefixed with _) for saving/export. */
export function serialize(chart) {
  const out = {};
  for (const [k, v] of Object.entries(chart)) if (!k.startsWith('_')) out[k] = v;
  return out;
}

export function validate(obj) {
  if (!obj || obj.format !== FORMAT) throw new Error('bad-format');
  if (obj.version > VERSION) throw new Error('newer-version');
  if (typeof obj.frames !== 'string' || !(obj.fps > 0) || !(obj.frameCount > 0)) throw new Error('bad-format');
  if (!Array.isArray(obj.checkpoints)) throw new Error('bad-format');
  obj.checkpoints = obj.checkpoints.filter((t) => typeof t === 'number' && isFinite(t)).sort((a, b) => a - b);
  obj.media ??= {};
  obj.media.play = playSource(obj);
  obj.media.playOffset = playOffset(obj);
  obj.title = String(obj.title ?? 'Untitled').slice(0, 120);
  obj.artist = String(obj.artist ?? '').slice(0, 120);
  obj.author = String(obj.author ?? '').slice(0, 80);
  obj.credit = String(obj.credit ?? '').slice(0, 300);
  obj.id ??= newId();
  return obj;
}

export function exportChart(chart) {
  const json = JSON.stringify(serialize(chart));
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const slug = (chart.title || 'chart').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'chart';
  a.download = `${slug}.mirrormove.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Online playback source of a chart ({ platform, id | url, link }), migrating old YouTube-only charts. */
export function playSource(chart) {
  const m = chart.media || {};
  if (m.play) return m.play;
  if (m.youtube) return { platform: 'youtube', id: m.youtube, link: `https://youtu.be/${m.youtube}` };
  return null;
}
/** Seconds added to the online player's time to get chart time. */
export function playOffset(chart) {
  const m = chart.media || {};
  return Number(m.playOffset ?? m.ytOffset) || 0;
}

export function formatTime(sec) {
  if (!isFinite(sec)) return '--:--';
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
