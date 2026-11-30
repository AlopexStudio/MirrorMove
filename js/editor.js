// Chart editor: analyse a video once, place key poses, sync with YouTube, save/export.
import { $, toast, fitCanvas, containRect } from './ui.js';
import { t } from './i18n.js';
import * as store from './store.js';
import { getLandmarker, drawPose, drawPoseFit, pickPerson } from './pose.js';
import {
  FORMAT, VERSION, DENSITY, encodeFrames, framesOf, peakSignal, autoCheckpoints,
  newId, serialize, exportChart, formatTime, playSource, playOffset,
} from './chart.js';
import { VideoSource, detectSource, createPlaySource, playerErrorKey, PLATFORMS } from './media.js';

const el = {
  file: $('#ed-file'), url: $('#ed-url'), urlLoad: $('#ed-url-load'), info: $('#ed-source-info'),
  title: $('#ed-title'), artist: $('#ed-artist'), author: $('#ed-author'), credit: $('#ed-credit'), yt: $('#ed-yt'),
  model: $('#ed-model'), fps: $('#ed-fps'), analyze: $('#ed-analyze'), abort: $('#ed-abort'),
  progress: $('#ed-progress'), progressText: $('#ed-progress-text'),
  cpSet: $('#ed-cp-fieldset'), density: $('#ed-density'), auto: $('#ed-auto'), add: $('#ed-add'), del: $('#ed-del'), count: $('#ed-cp-count'),
  syncSet: $('#ed-sync-fieldset'), offset: $('#ed-offset'), offsetNum: $('#ed-offset-num'),
  saveSet: $('#ed-save-fieldset'), keep: $('#ed-keep-video'), save: $('#ed-save'), export: $('#ed-export'),
  tabVideo: $('#ed-tab-video'), tabYt: $('#ed-tab-yt'), showSkel: $('#ed-show-skel'),
  stage: $('#ed-stage'), video: $('#ed-video'), ytHost: $('#ed-yt-host'), overlay: $('#ed-overlay'), empty: $('#ed-stage-empty'),
  ytControls: $('#ed-yt-controls'), ytDetected: $('#ed-yt-detected'), ytPlay: $('#ed-yt-play'), ytBack: $('#ed-yt-back'), ytFwd: $('#ed-yt-fwd'), ytTime: $('#ed-yt-time'),
  timeline: $('#ed-timeline'), cpPose: $('#ed-cp-pose'), cpInfo: $('#ed-cp-info'), heading: $('#ed-heading'),
};

const S = {
  active: false,
  chart: null,           // chart being edited (null for a new one)
  video: new VideoSource(el.video),
  videoLoaded: false,
  yt: null, ytId: null,
  tab: 'video',
  file: null,            // File/Blob used for analysis (or stored copy)
  url: null,             // direct URL used for analysis
  frames: null, fps: 15, aspect: 16 / 9, duration: 0,
  motion: null,
  checkpoints: [],
  selected: -1,
  analyzing: false, abort: false, livePose: null,
  raf: 0,
};

// ---------- Source loading ----------
async function loadVideo(src, label) {
  el.empty.hidden = true;
  try {
    await S.video.load(src);
    S.videoLoaded = true;
    S.aspect = S.video.aspect;
    S.duration = S.video.duration;
    el.info.textContent = `${label} · ${formatTime(S.duration)} · ${el.video.videoWidth}×${el.video.videoHeight}`;
    el.analyze.disabled = false;
    setTab('video');
    return true;
  } catch (err) {
    console.error(err);
    S.videoLoaded = false;
    el.empty.hidden = false;
    el.analyze.disabled = true;
    toast(t('ed.loadFailed'), 'error', 6000);
    return false;
  }
}

el.file.addEventListener('change', async () => {
  const file = el.file.files[0];
  el.file.value = '';
  if (!file) return;
  S.file = file; S.url = null;
  if (!el.title.value) el.title.value = file.name.replace(/\.[^.]+$/, '').slice(0, 120);
  if (await loadVideo(file, `${file.name} · ${(file.size / 1048576).toFixed(1)} MB`)) markNeedsAnalysis();
});

el.urlLoad.addEventListener('click', async () => {
  const url = el.url.value.trim();
  if (!url) return;
  const info = detectSource(url);
  if (info && info.platform !== 'direct') {
    el.yt.value = url;
    el.url.value = '';
    updateYtTab();
    toast(t('ed.embedNotAnalysable', { platform: PLATFORMS[info.platform] }), 'info', 8000);
    return;
  }
  S.url = url; S.file = null;
  if (await loadVideo(url, url.split('/').pop().split('?')[0] || url)) markNeedsAnalysis();
});

function markNeedsAnalysis() {
  if (S.frames && S.chart) toast(t('ed.reanalyse'), 'info', 5000);
}

// ---------- Analysis ----------
function seekVideo(v, time) {
  return new Promise((resolve, reject) => {
    if (Math.abs(v.currentTime - time) < 1e-4 && v.readyState >= 2) return resolve();
    const timer = setTimeout(() => { cleanup(); reject(new Error('seek-timeout')); }, 15000);
    const done = () => { cleanup(); resolve(); };
    const fail = () => { cleanup(); reject(v.error || new Error('seek-error')); };
    const cleanup = () => { clearTimeout(timer); v.removeEventListener('seeked', done); v.removeEventListener('error', fail); };
    v.addEventListener('seeked', done);
    v.addEventListener('error', fail);
    v.currentTime = time;
  });
}

async function analyze() {
  if (!S.videoLoaded || S.analyzing) return;
  const fps = Number(el.fps.value) || 15;
  const v = el.video;
  S.analyzing = true; S.abort = false;
  setTab('video');
  el.analyze.hidden = true; el.abort.hidden = false;
  el.progress.hidden = false; el.progress.value = 0;
  el.progressText.textContent = t('ed.loadingModel');
  v.pause(); v.controls = false;
  try {
    const lm = await getLandmarker(el.model.value, 'editor', 3);
    let followed = null; // the dancer we follow through the whole video
    let lostFrames = 0;
    const duration = v.duration;
    const count = Math.floor(duration * fps) + 1;
    const frames = new Array(count).fill(null);
    const started = performance.now();
    let found = 0;
    for (let i = 0; i < count; i++) {
      if (S.abort) break;
      await seekVideo(v, Math.min(i / fps, duration - 0.01));
      let pose;
      try {
        pose = pickPerson(lm.detectAll(v), followed);
        if (pose) { followed = pose; lostFrames = 0; }
        else if (++lostFrames > fps) followed = null; // dancer gone for over a second: pick again

      } catch (err) {
        if (err?.name === 'SecurityError') throw new Error(t('ed.corsError'));
        throw err;
      }
      frames[i] = pose;
      S.livePose = pose;
      if (pose) found++;
      if (i % 4 === 0 || i === count - 1) {
        const done = (i + 1) / count;
        const elapsed = (performance.now() - started) / 1000;
        const eta = elapsed / done - elapsed;
        el.progress.value = done;
        el.progressText.textContent = t('ed.progress', { pct: Math.round(done * 100), eta: formatTime(eta) });
        // let the UI update (setTimeout, not rAF: rAF stalls when the tab is in the background)
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (S.abort) {
      el.progressText.textContent = t('ed.aborted');
      return;
    }
    if (found < count * 0.2) toast(t('ed.fewPoses'), 'error', 7000);
    S.frames = frames; S.fps = fps; S.aspect = S.video.aspect; S.duration = duration;
    runAuto();
    el.progressText.textContent = t('ed.analysed', { n: found, total: count, time: formatTime((performance.now() - started) / 1000) });
    enableEditing();
  } catch (err) {
    console.error(err);
    el.progressText.textContent = '';
    toast(err.message || String(err), 'error', 8000);
  } finally {
    S.analyzing = false; S.livePose = null;
    el.analyze.hidden = false; el.abort.hidden = true; el.progress.hidden = true;
    v.controls = true;
  }
}

el.analyze.addEventListener('click', analyze);
el.abort.addEventListener('click', () => { S.abort = true; });

function runAuto() {
  if (!S.frames) return;
  const { checkpoints, motion } = autoCheckpoints(S.frames, S.fps, S.aspect, DENSITY[el.density.value] ?? DENSITY.normal);
  S.checkpoints = checkpoints;
  S.motion = motion;
  S.selected = -1;
  updateCount();
}

function enableEditing() {
  el.cpSet.disabled = false;
  el.saveSet.disabled = false;
  updateYtTab();
  updateCount();
}

// ---------- Checkpoint editing ----------
function updateCount() {
  el.count.textContent = t('ed.count', { n: S.checkpoints.length });
}

function chartTime() {
  if (S.tab === 'yt' && S.yt) return S.yt.getTime() + offset();
  return el.video.currentTime || 0;
}
function seekChart(time) {
  if (S.tab === 'yt' && S.yt) S.yt.seek(Math.max(0, time - offset()));
  else if (S.videoLoaded) el.video.currentTime = Math.max(0, Math.min(time, S.duration));
}

function addCheckpoint() {
  if (!S.frames) return;
  const time = Math.round(chartTime() * S.fps) / S.fps;
  if (S.checkpoints.some((c) => Math.abs(c - time) < 0.3)) { toast(t('ed.tooClose')); return; }
  S.checkpoints.push(+time.toFixed(3));
  S.checkpoints.sort((a, b) => a - b);
  S.selected = S.checkpoints.indexOf(+time.toFixed(3));
  updateCount();
}
function deleteCheckpoint() {
  if (S.selected < 0) { toast(t('ed.selectFirst')); return; }
  S.checkpoints.splice(S.selected, 1);
  S.selected = Math.min(S.selected, S.checkpoints.length - 1);
  updateCount();
}
el.auto.addEventListener('click', runAuto);
el.add.addEventListener('click', addCheckpoint);
el.del.addEventListener('click', deleteCheckpoint);

function onKey(e) {
  if (!S.active || !S.frames) return;
  if (e.target.closest('input, select, textarea')) return;
  if (e.key === 'a' || e.key === 'ф') { addCheckpoint(); e.preventDefault(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { deleteCheckpoint(); e.preventDefault(); }
  else if (e.key === ' ' && S.tab === 'yt' && S.yt) { toggleYt(); e.preventDefault(); }
}

// Timeline interaction
el.timeline.addEventListener('pointerdown', (e) => {
  const dur = S.duration || 0;
  if (!dur) return;
  const rect = el.timeline.getBoundingClientRect();
  const x = e.clientX - rect.left;
  const time = (x / rect.width) * dur;
  // marker hit test
  let best = -1, bestDist = 8;
  S.checkpoints.forEach((c, i) => {
    const d = Math.abs((c / dur) * rect.width - x);
    if (d < bestDist) { bestDist = d; best = i; }
  });
  if (best >= 0) { S.selected = best; seekChart(S.checkpoints[best]); }
  else { S.selected = -1; seekChart(time); }
});

// ---------- YouTube preview / sync ----------
function offset() { return Number(el.offsetNum.value) || 0; }
el.offset.addEventListener('input', () => { el.offsetNum.value = el.offset.value; });
el.offsetNum.addEventListener('input', () => { el.offset.value = Math.max(-10, Math.min(10, offset())); });

/** The playback link typed by the user, if it is recognised. */
function playInfo() {
  const info = detectSource(el.yt.value);
  return info && !info.error ? { ...info, link: el.yt.value.trim() } : null;
}
function updateYtTab() {
  const info = detectSource(el.yt.value);
  el.ytDetected.textContent = !el.yt.value.trim() ? ''
    : !info ? t('src.unknown')
    : info.error ? t('src.unsupported', { platform: info.name })
    : info.platform === 'direct' ? t('src.direct') : t('src.detected', { platform: PLATFORMS[info.platform] });
  el.ytDetected.dataset.ok = info && !info.error ? '1' : '';
  el.tabYt.disabled = !playInfo();
  el.syncSet.disabled = !playInfo() || !S.frames;
}
el.yt.addEventListener('input', updateYtTab);

async function setTab(tab) {
  if (tab === 'yt') {
    const info = playInfo();
    if (!info) return;
    const id = JSON.stringify([info.platform, info.id, info.url, info.hash, info.key]);
    el.video.pause();
    el.video.hidden = true;
    S.tab = 'yt';
    el.tabYt.classList.add('active'); el.tabVideo.classList.remove('active');
    el.ytControls.hidden = false;
    el.empty.hidden = true;
    if (!S.yt || S.ytId !== id) {
      S.yt?.destroy();
      S.yt = createPlaySource(info, el.ytHost);
      S.yt.onerror = (err) => toast(t(playerErrorKey(err)), 'error', 8000);
      S.ytId = id;
      try {
        await S.yt.load(info);
        S.yt.setVolume(store.settings.get('volume'));
      } catch (err) {
        console.error(err);
        toast(t(playerErrorKey(err)), 'error', 8000);
        S.yt.destroy(); S.yt = null; S.ytId = null;
        return setTab('video');
      }
    } else {
      el.ytHost.hidden = false;
    }
  } else {
    S.tab = 'video';
    S.yt?.pause();
    el.ytHost.hidden = true;
    el.ytControls.hidden = true;
    el.video.hidden = !S.videoLoaded;
    el.empty.hidden = S.videoLoaded;
    el.tabVideo.classList.add('active'); el.tabYt.classList.remove('active');
  }
}
el.tabVideo.addEventListener('click', () => setTab('video'));
el.tabYt.addEventListener('click', () => setTab('yt'));
function toggleYt() { if (!S.yt) return; if (S.yt.paused) S.yt.play(); else S.yt.pause(); }
el.ytPlay.addEventListener('click', toggleYt);
el.ytBack.addEventListener('click', () => S.yt?.seek(Math.max(0, S.yt.getTime() - 5)));
el.ytFwd.addEventListener('click', () => S.yt?.seek(S.yt.getTime() + 5));

// ---------- Save / export ----------
function buildChart() {
  if (!S.frames) throw new Error(t('ed.needAnalysis'));
  if (!S.checkpoints.length) throw new Error(t('ed.needCheckpoints'));
  const play = playInfo();
  const prev = S.chart;
  const now = Date.now();
  return {
    format: FORMAT,
    version: VERSION,
    id: prev?.id ?? newId(),
    title: el.title.value.trim() || t('lib.untitled'),
    artist: el.artist.value.trim(),
    author: el.author.value.trim(),
    credit: el.credit.value.trim(),
    created: prev?.created ?? now,
    updated: now,
    fps: S.fps,
    frameCount: S.frames.length,
    frames: encodeFrames(S.frames),
    checkpoints: [...S.checkpoints],
    density: el.density.value,
    model: el.model.value,
    media: {
      play,
      playOffset: play ? offset() : 0,
      url: S.url ?? (S.file ? null : prev?.media?.url ?? null),
      fileName: S.file?.name ?? prev?.media?.fileName ?? null,
      fileSize: S.file?.size ?? prev?.media?.fileSize ?? null,
      duration: S.duration,
      aspect: S.aspect,
    },
    hasLocalVideo: prev?.hasLocalVideo ?? false,
    sourceUrl: prev?.sourceUrl,
  };
}

el.save.addEventListener('click', async () => {
  try {
    const chart = buildChart();
    if (el.keep.checked && S.file) {
      try {
        await store.videos.put(chart.id, S.file);
        chart.hasLocalVideo = true;
      } catch (err) {
        console.warn(err);
        toast(t('ed.keepFailed'), 'error', 6000);
      }
    } else if (!el.keep.checked && chart.hasLocalVideo) {
      await store.videos.remove(chart.id);
      chart.hasLocalVideo = false;
    }
    await store.charts.put(serialize(chart));
    store.settings.set('author', chart.author);
    S.chart = chart;
    chart._frames = S.frames;
    el.heading.textContent = t('ed.editing', { title: chart.title });
    history.replaceState(null, '', `#editor/${encodeURIComponent(chart.id)}`);
    const playable = chart.media.play || chart.media.url || chart.hasLocalVideo;
    toast(playable ? t('ed.saved') : t('ed.savedNoSource'), playable ? 'info' : 'error', 6000);
  } catch (err) {
    toast(err.message, 'error');
  }
});

el.export.addEventListener('click', () => {
  try {
    const chart = buildChart();
    exportChart(chart);
    if (!chart.media.play && !chart.media.url) toast(t('ed.exportNoLink'), 'info', 7000);
  } catch (err) {
    toast(err.message, 'error');
  }
});

// ---------- Drawing loop ----------
function drawTimeline() {
  const c = el.timeline;
  fitCanvas(c);
  const ctx = c.getContext('2d');
  const W = c.width, H = c.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#151a2e';
  ctx.fillRect(0, 0, W, H);
  const dur = S.duration;
  if (!dur) return;
  if (S.frames) {
    const n = S.frames.length;
    const motion = S.motion ?? peakSignal(S.frames, S.fps, S.aspect);
    S.motion = motion;
    const finite = Array.from(motion).filter(isFinite).sort((a, b) => a - b);
    const max = finite[Math.floor(finite.length * 0.95)] || 1;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < n; i++) {
      const x = (i / S.fps / dur) * W;
      const m = isFinite(motion[i]) ? Math.min(1, motion[i] / max) : 0;
      ctx.lineTo(x, H - m * (H - 14));
    }
    ctx.lineTo(W, H);
    ctx.fillStyle = 'rgba(120, 160, 255, 0.35)';
    ctx.fill();
    // missing poses
    ctx.fillStyle = 'rgba(255, 80, 100, 0.35)';
    for (let i = 0; i < n; i++) if (!S.frames[i]) ctx.fillRect((i / S.fps / dur) * W, H - 6, Math.max(1, W / n), 6);
  }
  // checkpoints
  S.checkpoints.forEach((cp, i) => {
    const x = (cp / dur) * W;
    ctx.fillStyle = i === S.selected ? '#ffd84d' : 'rgba(255, 79, 216, 0.55)';
    ctx.fillRect(x - devicePixelRatio, 0, 2 * devicePixelRatio, H);
    ctx.fillStyle = i === S.selected ? '#ffd84d' : '#ff4fd8';
    ctx.beginPath(); ctx.arc(x, 8 * devicePixelRatio, 4.5 * devicePixelRatio, 0, Math.PI * 2); ctx.fill();
  });
  // playhead
  const x = (chartTime() / dur) * W;
  ctx.fillStyle = '#fff';
  ctx.fillRect(x - devicePixelRatio, 0, 2 * devicePixelRatio, H);
}

function drawOverlay() {
  const c = el.overlay;
  fitCanvas(c);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);
  if (!el.showSkel.checked) return;
  const dpr = c.width / (c.clientWidth || 1);
  // every player letterboxes the video into the stage, so the chart's own aspect is enough
  const box = containRect(c.clientWidth, c.clientHeight, S.aspect);
  let pose = S.livePose;
  if (!pose && S.frames) {
    const i = Math.round(chartTime() * S.fps);
    pose = S.frames[Math.max(0, Math.min(S.frames.length - 1, i))];
  }
  drawPose(ctx, pose, { x: box.x * dpr, y: box.y * dpr, w: box.w * dpr, h: box.h * dpr, color: '#4df3ff', lineWidth: 4 * dpr });
}

function drawSelected() {
  const ctx = el.cpPose.getContext('2d');
  ctx.clearRect(0, 0, el.cpPose.width, el.cpPose.height);
  if (S.selected < 0 || !S.frames) { el.cpInfo.textContent = S.frames ? t('ed.noSelection') : ''; return; }
  const time = S.checkpoints[S.selected];
  const pose = S.frames[Math.round(time * S.fps)];
  drawPoseFit(ctx, pose, S.aspect, { color: '#ff4fd8', lineWidth: 5 });
  el.cpInfo.textContent = t('ed.selected', { n: S.selected + 1, time: time.toFixed(2) });
}

function loop() {
  if (!S.active) return;
  drawTimeline();
  drawOverlay();
  drawSelected();
  if (S.yt && S.tab === 'yt') el.ytTime.textContent = `${formatTime(S.yt.getTime())} / ${formatTime(S.yt.duration)}`;
  S.raf = requestAnimationFrame(loop);
}

function beforeUnload(e) { if (S.analyzing) { e.preventDefault(); e.returnValue = ''; } }

// ---------- Screen lifecycle ----------
function resetForm() {
  S.chart = null; S.file = null; S.url = null; S.frames = null; S.motion = null;
  S.checkpoints = []; S.selected = -1; S.videoLoaded = false; S.duration = 0;
  el.title.value = ''; el.artist.value = ''; el.author.value = store.settings.get('author') || ''; el.credit.value = '';
  el.yt.value = ''; el.url.value = ''; el.info.textContent = '';
  el.offset.value = 0; el.offsetNum.value = 0;
  el.analyze.disabled = true; el.cpSet.disabled = true; el.syncSet.disabled = true; el.saveSet.disabled = true;
  el.progressText.textContent = ''; el.keep.checked = true;
  el.heading.textContent = t('ed.title');
  el.empty.hidden = false; el.video.hidden = true;
  updateCount();
}

export async function enter({ id } = {}) {
  S.active = true;
  resetForm();
  document.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', beforeUnload);
  if (id) {
    const chart = await store.charts.get(id);
    if (!chart) { toast(t('ed.notFound'), 'error'); }
    else {
      S.chart = chart;
      el.heading.textContent = t('ed.editing', { title: chart.title });
      el.title.value = chart.title; el.artist.value = chart.artist || ''; el.author.value = chart.author || ''; el.credit.value = chart.credit || '';
      const ps = playSource(chart);
      el.yt.value = ps ? ps.link || ps.url || '' : '';
      el.offset.value = playOffset(chart); el.offsetNum.value = playOffset(chart);
      el.density.value = chart.density || 'normal';
      el.fps.value = String(chart.fps);
      if (chart.model) el.model.value = chart.model;
      S.frames = framesOf(chart); S.fps = chart.fps; S.aspect = chart.media?.aspect || 16 / 9;
      S.duration = chart.media?.duration || S.frames.length / S.fps;
      S.checkpoints = [...chart.checkpoints];
      S.url = chart.media?.url ?? null;
      el.keep.checked = !!chart.hasLocalVideo;
      enableEditing();
      // preview source: stored file → direct URL → YouTube
      let blob = null;
      if (chart.hasLocalVideo) blob = await store.videos.get(chart.id).catch(() => null);
      if (blob) { S.file = blob; await loadVideo(blob, chart.media?.fileName || 'video'); }
      else if (S.url) await loadVideo(S.url, S.url);
      else if (playSource(chart)) { updateYtTab(); await setTab('yt'); }
      S.duration = chart.media?.duration || S.duration;
    }
  }
  loop();
}

export async function leave() {
  S.active = false;
  S.abort = true;
  cancelAnimationFrame(S.raf);
  document.removeEventListener('keydown', onKey);
  window.removeEventListener('beforeunload', beforeUnload);
  S.yt?.destroy(); S.yt = null; S.ytId = null;
  S.video.destroy();
  S.videoLoaded = false;
  S.tab = 'video';
  // wait for a running analysis to notice the abort
  while (S.analyzing) await new Promise((r) => setTimeout(r, 30));
}
