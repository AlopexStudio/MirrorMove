// Gameplay: reference video + webcam pose tracking + key-pose judging.
import { $, toast, fitCanvas, containRect, navigate, showScreen, replaceHash } from './ui.js';
import { t } from './i18n.js';
import * as store from './store.js';
import { getLandmarker, comparePoses, drawPose, drawPoseFit, bodyInFrame, scoreColor } from './pose.js';
import { poseAt, playSource, playOffset } from './chart.js';
import { VideoSource, createPlaySource, openCamera, playerErrorKey } from './media.js';

const el = {
  stage: $('#pl-stage'), video: $('#pl-video'), ytHost: $('#pl-yt-host'), overlay: $('#pl-overlay'),
  judge: $('#pl-judge'), countdown: $('#pl-countdown'),
  progressFill: $('#pl-progress-fill'), progressMarks: $('#pl-progress-marks'),
  score: $('#pl-score'), combo: $('#pl-combo'), groove: $('#pl-groove-fill'),
  nextCard: $('#pl-next-card'), next: $('#pl-next'), next2: $('#pl-next2'), nextBar: $('#pl-next-bar'),
  cam: $('#pl-cam'), camOverlay: $('#pl-cam-overlay'), camMsg: $('#pl-cam-msg'),
  pause: $('#pl-pause'), quit: $('#pl-quit'),
  ready: $('#pl-ready'), readyTitle: $('#pl-ready-title'), readyCredit: $('#pl-ready-credit'), readyFile: $('#pl-ready-file'), file: $('#pl-file'),
  readyError: $('#pl-ready-error'), start: $('#pl-start'), readyBack: $('#pl-ready-back'),
  chkCam: $('#pl-chk-cam'), chkModel: $('#pl-chk-model'), chkVideo: $('#pl-chk-video'), chkBody: $('#pl-chk-body'),
  paused: $('#pl-paused'), pausedMsg: $('#pl-paused-msg'), resume: $('#pl-resume'), restart: $('#pl-restart'), quit2: $('#pl-quit2'),
};

const WINDOW = 0.45; // max seconds around a key pose in which the best match counts
const MIN_WINDOW = 0.22;
const THRESHOLDS = {
  relaxed: { perfect: 0.8, great: 0.66, good: 0.52 },
  normal: { perfect: 0.85, great: 0.72, good: 0.6 },
  strict: { perfect: 0.9, great: 0.8, good: 0.68 },
};
const POINTS = { perfect: 1000, great: 700, good: 400, miss: 0 };
const ACCURACY = { perfect: 1, great: 0.75, good: 0.45, miss: 0 };
const fakeCamUrl = new URLSearchParams(location.search).get('fakecam');

const G = {
  active: false, chart: null, src: null, stream: null, landmarker: null,
  ok: { cam: false, model: false, video: false },
  refAspect: 16 / 9, camAspect: 4 / 3,
  cps: [], next: 0,
  score: 0, combo: 0, maxCombo: 0, counts: null, groove: 0,
  samples: [], playerPose: null, live: null, lastCamTime: -1, bodyOkSince: 0,
  camLost: false, lastCamFrameAt: 0,
  running: false, paused: false, finished: false, counting: false,
  raf: 0, session: 0,
};

// ---------- helpers ----------
function setCheck(li, state) { li.dataset.state = state; } // 'ok' | 'wait' | 'fail'

function chartNow() {
  if (!G.src) return 0;
  const raw = G.src.getTime();
  return G.srcIsPlayLink ? raw + playOffset(G.chart) : raw;
}

function duration() {
  const d = G.src?.duration;
  return isFinite(d) && d > 0 ? d : G.chart?.media?.duration || 0;
}

function mode() { return fakeCamUrl ? 'direct' : store.settings.get('mirror'); }

function showJudge(kind) {
  el.judge.textContent = kind === 'miss' ? 'Miss' : kind[0].toUpperCase() + kind.slice(1) + '!';
  el.judge.className = `judge j-${kind}`;
  void el.judge.offsetWidth; // restart CSS animation
  el.judge.classList.add('show');
}

function updateHud() {
  el.score.textContent = G.score.toLocaleString();
  el.combo.textContent = G.combo;
  el.combo.classList.toggle('hot', G.combo >= 5);
}

// ---------- setup ----------
async function setupCamera(session) {
  setCheck(el.chkCam, 'wait');
  try {
    if (fakeCamUrl) {
      el.cam.srcObject = null;
      el.cam.crossOrigin = 'anonymous';
      el.cam.src = fakeCamUrl;
      el.cam.loop = true;
      // Chrome may interrupt play() of a muted, video-only element to save power; frames still arrive
      await el.cam.play().catch((e) => { if (e.name !== 'AbortError') throw e; });
    } else {
      const stream = await openCamera(store.settings.get('cameraId'));
      if (session !== G.session) { stream.getTracks().forEach((tr) => tr.stop()); return; }
      G.stream?.getTracks().forEach((tr) => tr.stop());
      G.stream = stream;
      // unplugged cable / device removed
      stream.getVideoTracks()[0]?.addEventListener('ended', () => cameraLost(session));
      el.cam.srcObject = stream;
      await el.cam.play();
    }
    G.ok.cam = true;
    G.camLost = false;
    G.lastCamFrameAt = performance.now();
    setCheck(el.chkCam, 'ok');
    el.camMsg.textContent = '';
    if (el.readyError.dataset.src === 'cam') { el.readyError.textContent = ''; el.readyError.dataset.src = ''; }
    return true;
  } catch (err) {
    console.error(err);
    setCheck(el.chkCam, 'fail');
    const key = err.name === 'NotAllowedError' ? 'pl.camDenied' : err.name === 'NotFoundError' ? 'pl.camNone' : 'pl.camError';
    if (!G.camLost) { el.readyError.textContent = t(key); el.readyError.dataset.src = 'cam'; }
    el.camMsg.textContent = t(key);
    return false;
  }
}

/** Camera stopped delivering frames (cable, driver, another app): pause and keep trying to reconnect. */
async function cameraLost(session) {
  if (G.camLost || session !== G.session || fakeCamUrl) return;
  G.camLost = true;
  G.ok.cam = false;
  setCheck(el.chkCam, 'fail');
  el.camMsg.textContent = t('pl.camLost');
  el.pausedMsg.textContent = t('pl.camLost');
  el.resume.disabled = true;
  if (G.running && !G.finished) pause();
  toast(t('pl.camLost'), 'error', 6000);
  while (G.active && session === G.session && G.camLost) {
    await Promise.race([
      new Promise((r) => setTimeout(r, 2000)),
      new Promise((r) => navigator.mediaDevices?.addEventListener('devicechange', r, { once: true })),
    ]);
    if (!G.active || session !== G.session) return;
    el.camMsg.textContent = t('pl.camReconnecting');
    if (await setupCamera(session)) {
      el.pausedMsg.textContent = '';
      el.resume.disabled = false;
      toast(t('pl.camBack'));
    } else {
      el.camMsg.textContent = t('pl.camLost');
    }
  }
}

async function setupModel(session) {
  setCheck(el.chkModel, 'wait');
  try {
    const lm = await getLandmarker(store.settings.get('liveModel'), 'live');
    if (session !== G.session) return;
    G.landmarker = lm;
    G.ok.model = true;
    setCheck(el.chkModel, 'ok');
  } catch (err) {
    console.error(err);
    setCheck(el.chkModel, 'fail');
    el.readyError.textContent = t('pl.modelError');
  }
}

async function setupMedia(session, file) {
  const c = G.chart;
  setCheck(el.chkVideo, 'wait');
  el.readyFile.hidden = true;
  G.src?.destroy();
  G.src = null;
  G.srcIsPlayLink = false;
  try {
    let blob = file ?? null;
    if (!blob && c.hasLocalVideo) blob = await store.videos.get(c.id).catch(() => null);
    // try sources in order of timing precision; fall back to the next one if a source fails to load
    const candidates = [];
    if (blob) candidates.push({ make: () => new VideoSource(el.video), arg: blob });
    if (c.media?.url) candidates.push({ make: () => new VideoSource(el.video), arg: c.media.url });
    if (playSource(c)) {
      candidates.push({
        make: () => {
          const s = createPlaySource(playSource(c), el.ytHost);
          s.onerror = (err) => { el.readyError.textContent = t(playerErrorKey(err)); toast(t(playerErrorKey(err)), 'error', 8000); pause(); };
          return s;
        },
        arg: playSource(c),
        isPlayLink: true,
      });
    }
    if (!candidates.length) {
      setCheck(el.chkVideo, 'fail');
      el.readyFile.hidden = false;
      return;
    }
    let src = null, lastErr = null;
    for (const cand of candidates) {
      const s = cand.make();
      try {
        await s.load(cand.arg);
        src = s;
        G.srcIsPlayLink = !!cand.isPlayLink;
        break;
      } catch (err) {
        console.warn('video source failed, trying the next one', err);
        lastErr = err;
        s.destroy();
      }
    }
    if (!src) throw lastErr;
    if (session !== G.session) { src.destroy(); return; }
    G.src = src;
    G.src.onended = () => finish();
    G.src.setVolume(store.settings.get('volume'));
    G.refAspect = c.media?.aspect || G.src.aspect;
    G.ok.video = true;
    setCheck(el.chkVideo, 'ok');
  } catch (err) {
    console.error(err);
    setCheck(el.chkVideo, 'fail');
    el.readyError.textContent = playSource(c) && !c.media?.url ? t(playerErrorKey(err)) : t('pl.videoError');
    if (!playSource(c) && !c.media?.url) el.readyFile.hidden = false;
  }
}

el.file.addEventListener('change', async () => {
  const file = el.file.files[0];
  el.file.value = '';
  if (!file || !G.chart) return;
  const expected = G.chart.media?.fileSize;
  if (expected && expected !== file.size) toast(t('pl.fileMismatch'), 'error', 6000);
  el.readyError.textContent = '';
  await setupMedia(G.session, file);
});

function resetRun() {
  const times = G.chart.checkpoints;
  G.cps = times.map((time, i) => {
    // closely spaced poses get narrower windows so one movement isn't counted for two poses
    const near = Math.min(i > 0 ? time - times[i - 1] : Infinity, i < times.length - 1 ? times[i + 1] - time : Infinity);
    const win = Math.max(MIN_WINDOW, Math.min(WINDOW, near * 0.55));
    return { t: time, win, pose: poseAt(G.chart, time), best: 0, judgement: null, snap: null };
  });
  G.next = 0; G.score = 0; G.combo = 0; G.maxCombo = 0; G.groove = 0;
  G.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
  G.samples = [];
  G.finished = false; G.paused = false; G.running = false;
  updateHud();
  el.judge.className = 'judge';
  // progress markers
  const dur = G.chart.media?.duration || 1;
  el.progressMarks.replaceChildren(...G.cps.map((cp) => {
    const m = document.createElement('i');
    m.style.left = `${(cp.t / dur) * 100}%`;
    return m;
  }));
}

// ---------- run control ----------
async function countdown() {
  G.counting = true;
  for (const n of ['3', '2', '1']) {
    if (!G.active) break;
    el.countdown.textContent = n;
    el.countdown.classList.remove('show'); void el.countdown.offsetWidth; el.countdown.classList.add('show');
    await new Promise((r) => setTimeout(r, 850));
  }
  el.countdown.textContent = '';
  el.countdown.classList.remove('show');
  G.counting = false;
}

async function start() {
  if (!G.ok.video || !G.ok.model) return;
  el.ready.hidden = true;
  resetRun();
  G.src.pause();
  G.src.seek(0);
  G.src.setRate(Number(store.settings.get('speed')) || 1);
  await countdown();
  if (!G.active) return;
  G.running = true;
  await G.src.play();
  if (fakeCamUrl) { el.cam.currentTime = 0; el.cam.play(); }
}

function pause() {
  if (!G.running || G.paused || G.finished) return;
  G.paused = true;
  G.src.pause();
  if (fakeCamUrl) el.cam.pause();
  el.paused.hidden = false;
}
function resume() {
  if (!G.paused) return;
  el.paused.hidden = true;
  G.paused = false;
  G.src.play();
  if (fakeCamUrl) el.cam.play();
}
async function restart() {
  el.paused.hidden = true;
  G.running = false;
  G.src.pause();
  await start();
}

el.start.addEventListener('click', start);
el.readyBack.addEventListener('click', () => navigate('#library'));
el.pause.addEventListener('click', () => (G.paused ? resume() : pause()));
el.resume.addEventListener('click', resume);
el.restart.addEventListener('click', restart);
el.quit.addEventListener('click', () => navigate('#library'));
el.quit2.addEventListener('click', () => navigate('#library'));

function onKey(e) {
  if (!G.active) return;
  if (e.key === 'Escape' || e.key === ' ') {
    if (G.running && !G.finished) { e.preventDefault(); G.paused ? resume() : pause(); }
    else if (e.key === ' ' && !el.ready.hidden && !el.start.disabled) { e.preventDefault(); start(); }
  }
}
// pause when the tab is really left, not on a momentary blur (pop-ups, overlays)
let hiddenTimer = 0;
function onVisibility() {
  clearTimeout(hiddenTimer);
  if (document.hidden) hiddenTimer = setTimeout(() => { if (document.hidden) pause(); }, 500);
}

// ---------- judging ----------
function judge(cp) {
  const th = THRESHOLDS[store.settings.get('strict')] ?? THRESHOLDS.normal;
  let best = 0, bestPose = null;
  for (const s of G.samples) {
    if (Math.abs(s.t - cp.t) > cp.win) continue;
    const sc = comparePoses(cp.pose, G.refAspect, s.pose, G.camAspect, mode()).score;
    if (sc > best) { best = sc; bestPose = s.pose; }
  }
  const j = best >= th.perfect ? 'perfect' : best >= th.great ? 'great' : best >= th.good ? 'good' : 'miss';
  cp.best = best; cp.judgement = j; cp.playerPose = bestPose;
  G.counts[j]++;
  if (j === 'miss') G.combo = 0;
  else { G.combo++; G.maxCombo = Math.max(G.maxCombo, G.combo); }
  G.score += Math.round(POINTS[j] * (1 + Math.min(G.combo, 20) * 0.05));
  showJudge(j);
  updateHud();
  const mark = el.progressMarks.children[G.cps.indexOf(cp)];
  if (mark) mark.className = `j-${j}`;
}

/** Captures the (mirrored) camera frame with the player's skeleton for the results gallery. */
function snapshot(cp) {
  const v = el.cam;
  if (!v.videoWidth) return;
  const w = 320, h = Math.round(w / (v.videoWidth / v.videoHeight));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.translate(w, 0); ctx.scale(-1, 1);
  ctx.drawImage(v, 0, 0, w, h);
  if (G.playerPose) {
    const seg = comparePoses(cp.pose, G.refAspect, G.playerPose, G.camAspect, mode()).seg;
    drawPose(ctx, G.playerPose, { w, h, lineWidth: 4, color: '#fff', segScores: seg });
  }
  ctx.restore();
  cp.snap = c;
}

function finish() {
  if (G.finished || !G.chart) return;
  G.finished = true;
  G.running = false;
  while (G.next < G.cps.length) judge(G.cps[G.next++]);
  const n = G.cps.length || 1;
  const accuracy = G.cps.reduce((a, cp) => a + ACCURACY[cp.judgement ?? 'miss'], 0) / n;
  const grade = accuracy >= 0.9 ? 'S' : accuracy >= 0.8 ? 'A' : accuracy >= 0.65 ? 'B' : accuracy >= 0.5 ? 'C' : 'D';
  const prevBest = store.getBest(G.chart.id);
  const result = { score: G.score, grade, accuracy, maxCombo: G.maxCombo, date: Date.now() };
  const newRecord = store.saveBest(G.chart.id, result);
  const data = { chart: G.chart, ...result, counts: { ...G.counts }, cps: G.cps, newRecord, prevBest, refAspect: G.refAspect };
  showScreen('results', data);
  replaceHash('#results');
}

// ---------- main loop ----------
function drawStageOverlay(now) {
  const c = el.overlay;
  fitCanvas(c);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  if (!store.settings.get('refSkeleton') || !G.src) return;
  const dpr = c.width / (c.clientWidth || 1);
  // every player letterboxes the video into the stage, so the chart's own aspect is enough
  const box = containRect(c.clientWidth, c.clientHeight, G.refAspect);
  drawPose(ctx, poseAt(G.chart, now), { x: box.x * dpr, y: box.y * dpr, w: box.w * dpr, h: box.h * dpr, color: 'rgba(77,243,255,0.85)', lineWidth: 3 * dpr });
}

function drawCam() {
  const c = el.camOverlay;
  fitCanvas(c);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  if (!G.playerPose || !el.cam.videoWidth) return;
  const r = containRect(c.width, c.height, G.camAspect);
  drawPose(ctx, G.playerPose, { ...r, lineWidth: Math.max(3, c.width / 110), color: '#fff', segScores: G.live?.seg ?? null });
}

function drawNext(now) {
  const cp = G.cps[G.next];
  const ctx = el.next.getContext('2d');
  ctx.clearRect(0, 0, el.next.width, el.next.height);
  if (!cp || !G.running) { el.nextBar.style.width = '0%'; el.nextCard.classList.remove('now'); return; }
  const prevT = G.next > 0 ? G.cps[G.next - 1].t : Math.max(0, cp.t - 3);
  const span = Math.max(0.5, cp.t - prevT);
  const p = Math.max(0, Math.min(1, 1 - (cp.t - now) / span));
  el.nextBar.style.width = `${p * 100}%`;
  el.nextCard.classList.toggle('now', Math.abs(cp.t - now) <= cp.win);
  drawPoseFit(ctx, cp.pose, G.refAspect, { color: '#ff4fd8', lineWidth: 7 });
  // the pose after next, small and dim, so quick sequences can be read ahead
  const ctx2 = el.next2.getContext('2d');
  ctx2.clearRect(0, 0, el.next2.width, el.next2.height);
  const after = G.cps[G.next + 1];
  if (after && after.t - now < 4) drawPoseFit(ctx2, after.pose, G.refAspect, { color: 'rgba(255,79,216,0.55)', lineWidth: 5 });
}

function loop() {
  if (!G.active) return;
  G.raf = requestAnimationFrame(loop);
  const cam = el.cam;
  const now = G.src ? chartNow() : 0;

  // keep the fake camera (test mode) in sync with the reference video
  if (fakeCamUrl && G.running && !G.paused && Math.abs(cam.currentTime - G.src.getTime()) > 0.3) cam.currentTime = G.src.getTime();

  // pose tracking on each new camera frame
  if (G.landmarker && cam.readyState >= 2 && cam.currentTime !== G.lastCamTime) {
    G.lastCamTime = cam.currentTime;
    G.lastCamFrameAt = performance.now();
    G.camAspect = cam.videoWidth / cam.videoHeight;
    try { G.playerPose = G.landmarker.detect(cam); } catch (err) { console.error(err); }
    if (G.running && !G.paused && G.playerPose) {
      G.samples.push({ t: now - (Number(store.settings.get('latencyMs')) || 0) / 1000, pose: G.playerPose });
    }
  }

  // camera watchdog: no new frames for a while → treat as disconnected
  if (G.ok.cam && !fakeCamUrl && !G.camLost && !document.hidden && performance.now() - G.lastCamFrameAt > 2500) cameraLost(G.session);

  // ready screen: body check
  if (!el.ready.hidden) {
    const inFrame = bodyInFrame(G.playerPose);
    if (inFrame) G.bodyOkSince ||= performance.now(); else G.bodyOkSince = 0;
    setCheck(el.chkBody, inFrame && performance.now() - G.bodyOkSince > 600 ? 'ok' : 'wait');
    el.start.disabled = !(G.ok.video && G.ok.model);
  }

  if (G.running && !G.paused && !G.finished) {
    const ref = poseAt(G.chart, now);
    G.live = ref && G.playerPose ? comparePoses(ref, G.refAspect, G.playerPose, G.camAspect, mode()) : null;
    G.groove = G.groove * 0.93 + (G.live?.score ?? 0) * 0.07;
    el.groove.style.width = `${Math.round(G.groove * 100)}%`;
    el.groove.style.backgroundColor = scoreColor(G.groove);

    for (const cp of G.cps) if (!cp.snap && now >= cp.t && now - cp.t < 0.5) snapshot(cp);
    while (G.next < G.cps.length && now > G.cps[G.next].t + G.cps[G.next].win) judge(G.cps[G.next++]);
    G.samples = G.samples.filter((s) => s.t > now - 2);

    const dur = duration();
    el.progressFill.style.width = `${dur ? Math.min(100, (now / dur) * 100) : 0}%`;
    if (G.src.kind !== 'html5' && G.src.duration > 0 && G.src.getTime() >= G.src.duration - 0.15) finish();
  } else {
    G.live = null;
  }

  drawStageOverlay(now);
  drawCam();
  drawNext(now);
}

// ---------- lifecycle ----------
export async function enter({ id }) {
  G.active = true;
  G.session++;
  const session = G.session;
  G.chart = await store.charts.get(id);
  if (!G.chart) { toast(t('ed.notFound'), 'error'); navigate('#library'); return; }
  G.ok = { cam: false, model: false, video: false };
  G.playerPose = null; G.lastCamTime = -1; G.bodyOkSince = 0; G.camLost = false;
  el.pausedMsg.textContent = ''; el.resume.disabled = false;
  el.readyTitle.textContent = G.chart.title;
  el.readyCredit.textContent = G.chart.credit || '';
  el.readyError.textContent = '';
  el.ready.hidden = false; el.paused.hidden = true;
  el.start.disabled = true;
  setCheck(el.chkBody, 'wait');
  el.camMsg.textContent = t('pl.camStarting');
  resetRun();
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  loop();
  await Promise.all([setupCamera(session), setupModel(session), setupMedia(session)]);
}

export async function leave() {
  G.active = false;
  G.running = false;
  G.session++;
  cancelAnimationFrame(G.raf);
  document.removeEventListener('keydown', onKey);
  document.removeEventListener('visibilitychange', onVisibility);
  G.src?.destroy(); G.src = null;
  G.stream?.getTracks().forEach((tr) => tr.stop()); G.stream = null;
  el.cam.pause(); el.cam.srcObject = null; el.cam.removeAttribute('src');
  el.ready.hidden = true; el.paused.hidden = true;
}
