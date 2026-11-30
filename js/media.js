// Media sources with one interface:
//   load(), play(), pause(), seek(t), getTime(), setVolume(0..1), setRate(r), duration, paused, onended, onerror, destroy()
// HTML5 <video> (file, direct link, HLS) and embedded players: YouTube, Vimeo, VK Video, Rutube, Twitch.
// TikTok and Dailymotion links are recognised but rejected: their embeds cannot be controlled from another site.

// ---------- Link detection ----------
export const PLATFORMS = {
  youtube: 'YouTube', vimeo: 'Vimeo', vk: 'VK Видео', rutube: 'Rutube', twitch: 'Twitch',
};

export function parseYouTubeId(input) {
  if (!input) return null;
  const s = input.trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
    if (host === 'youtu.be') return /^[\w-]{11}/.exec(u.pathname.slice(1))?.[0] ?? null;
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[\w-]{11}/.test(v)) return v.slice(0, 11);
      const m = /\/(shorts|embed|live|v)\/([\w-]{11})/.exec(u.pathname);
      if (m) return m[2];
    }
  } catch { /* not a URL */ }
  return null;
}

const DIRECT_EXT = /\.(mp4|m4v|webm|ogv|ogg|mov|m3u8)(\?|#|$)/i;

/**
 * Recognises a playback link. Returns { platform, id, ... } for embeddable players,
 * { platform: 'direct', url } for plain video files / HLS, or null.
 */
export function detectSource(input) {
  if (!input) return null;
  const s = input.trim();
  const yt = parseYouTubeId(s);
  if (yt) return { platform: 'youtube', id: yt };
  let u;
  try { u = new URL(s); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  const path = u.pathname;
  let m;
  if (host.endsWith('vimeo.com')) {
    m = /(?:video\/|^\/)(\d+)(?:\/([\da-f]+))?/.exec(path);
    if (m) return { platform: 'vimeo', id: m[1], hash: m[2] || u.searchParams.get('h') || null };
  }
  if (/(^|\.)(vk\.com|vk\.ru|vkvideo\.ru)$/.test(host)) {
    if (path.includes('video_ext.php')) {
      const oid = u.searchParams.get('oid'), id = u.searchParams.get('id');
      if (oid && id) return { platform: 'vk', id: `${oid}_${id}`, hash: u.searchParams.get('hash') };
    }
    m = /video(-?\d+_\d+)/.exec(path + u.search);
    if (m) return { platform: 'vk', id: m[1], hash: null };
  }
  if (host.endsWith('rutube.ru')) {
    m = /\/(?:video|play\/embed|shorts)\/([\da-f]{32})/i.exec(path);
    if (m) return { platform: 'rutube', id: m[1].toLowerCase(), key: u.searchParams.get('p') };
  }
  if (host.endsWith('twitch.tv')) {
    m = /\/videos\/(\d+)/.exec(path) || (u.searchParams.get('video') && [0, u.searchParams.get('video').replace(/^v/, '')]);
    if (m) return { platform: 'twitch', id: m[1] };
  }
  // their embeds cannot be controlled or timed from another site
  if (host.endsWith('tiktok.com')) return { platform: 'tiktok', error: 'unsupported', name: 'TikTok' };
  if (host.endsWith('dailymotion.com') || host === 'dai.ly') return { platform: 'dailymotion', error: 'unsupported', name: 'Dailymotion' };
  if (/^https?:$/.test(u.protocol) && (DIRECT_EXT.test(path) || !Object.keys(PLATFORMS).some((p) => host.includes(p)))) {
    return { platform: 'direct', url: u.href };
  }
  return null;
}

/** Creates a playback source for a detected link (embedded player or plain video) inside `host`. */
export function createPlaySource(info, host) {
  if (info.platform !== 'direct') return createEmbedSource(info, host);
  host.hidden = false;
  host.innerHTML = '';
  const v = document.createElement('video');
  v.playsInline = true;
  v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000';
  host.append(v);
  const src = new VideoSource(v);
  src.kind = 'direct';
  const destroy = src.destroy.bind(src), load = src.load.bind(src);
  src.load = () => load(info.url);
  src.destroy = () => { destroy(); host.innerHTML = ''; host.hidden = true; };
  return src;
}

/** Creates a player for an embeddable platform inside `host`. */
export function createEmbedSource(info, host) {
  const Cls = { youtube: YouTubeSource, vimeo: VimeoSource, vk: VkSource, rutube: RutubeSource, twitch: TwitchSource }[info.platform];
  if (!Cls) throw new Error('unsupported-platform');
  return new Cls(host);
}

/** i18n key for a player error. */
export function playerErrorKey(err) {
  const msg = err?.message || '';
  const code = /yt-(\d+)/.exec(msg)?.[1];
  if (code === '101' || code === '150') return 'yt.embedBlocked';
  if (code === '100') return 'yt.notFound';
  if (msg === 'unsupported-platform') return 'src.unsupported';
  if (/api|script/.test(msg)) return 'src.apiFailed';
  if (msg === 'timeout') return 'src.timeout';
  return 'src.generic';
}
export const youTubeErrorKey = playerErrorKey; // backwards-compatible name

// ---------- helpers ----------
const scripts = new Map();
function loadScript(src, ready) {
  if (ready()) return Promise.resolve(ready());
  if (!scripts.has(src)) {
    scripts.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => (ready() ? resolve(ready()) : reject(new Error('api')));
      s.onerror = () => { scripts.delete(src); reject(new Error('script')); };
      document.head.append(s);
    }));
  }
  return scripts.get(src);
}

function withTimeout(promise, ms = 30000) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}

function waitEvent(el, ok, bad = 'error', timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, timeoutMs);
    const onOk = () => { cleanup(); resolve(); };
    const onBad = () => { cleanup(); reject(el.error || new Error(bad)); };
    const cleanup = () => { clearTimeout(timer); el.removeEventListener(ok, onOk); el.removeEventListener(bad, onBad); };
    el.addEventListener(ok, onOk);
    el.addEventListener(bad, onBad);
  });
}

// ---------- HTML5 video (file, direct link, HLS) ----------
export class VideoSource {
  constructor(el) {
    this.el = el;
    this.kind = 'html5';
    this.objectUrl = null;
    this.hls = null;
    this.onended = null;
    this.onerror = null;
    this._ended = () => this.onended?.();
    el.addEventListener('ended', this._ended);
  }
  /** src: URL string or Blob/File. Links get two retries: video hosts sometimes refuse a request for a moment. */
  async load(src, attempt = 0) {
    try {
      return await this._load(src);
    } catch (err) {
      if (src instanceof Blob || attempt >= 2) throw err;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      return this.load(src, attempt + 1);
    }
  }
  async _load(src) {
    this._cleanup();
    const el = this.el;
    el.hidden = false;
    if (src instanceof Blob) {
      this.objectUrl = URL.createObjectURL(src);
      el.removeAttribute('crossorigin');
      el.src = this.objectUrl;
    } else {
      el.crossOrigin = 'anonymous'; // needed to read frames from other origins (server must allow CORS)
      if (/\.m3u8(\?|#|$)/i.test(src) && !el.canPlayType('application/vnd.apple.mpegurl')) {
        const Hls = await loadScript('https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js', () => window.Hls);
        if (!Hls.isSupported()) throw new Error('hls-unsupported');
        this.hls = new Hls();
        this.hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) this.onerror?.(new Error('hls')); });
        const p = waitEvent(el, 'loadeddata');
        this.hls.loadSource(src);
        this.hls.attachMedia(el);
        await p;
        return;
      }
      el.src = src;
    }
    const p = waitEvent(el, 'loadeddata');
    el.load();
    await p;
  }
  get duration() { return this.el.duration; }
  get aspect() { return this.el.videoWidth / this.el.videoHeight || 16 / 9; }
  get paused() { return this.el.paused; }
  get ended() { return this.el.ended; }
  getTime() { return this.el.currentTime; }
  play() { return this.el.play(); }
  pause() { this.el.pause(); }
  seek(t) { this.el.currentTime = t; }
  setRate(r) { this.el.playbackRate = r; }
  setVolume(v) { this.el.volume = v; }
  _cleanup() {
    this.hls?.destroy(); this.hls = null;
    if (this.objectUrl) { URL.revokeObjectURL(this.objectUrl); this.objectUrl = null; }
  }
  destroy() {
    const el = this.el;
    el.pause();
    el.removeEventListener('ended', this._ended);
    this._cleanup();
    el.removeAttribute('src');
    el.load();
    el.hidden = true;
  }
}

// ---------- Embedded players: shared base ----------
/**
 * Embedded players report time coarsely (every 250 ms … 1 s) or asynchronously,
 * so we keep the last report and interpolate with the wall clock while playing.
 */
class EmbedSource {
  constructor(host) {
    this.host = host;
    this.kind = 'embed';
    this.playing = false;
    this.isEnded = false;
    this.rate = 1;
    this._t = 0; this._at = 0;
    this._dur = 0;
    this.granularity = 0; // seconds; >0 when the platform reports rounded times
    this.onended = null;
    this.onerror = null;
    this._listeners = [];
  }
  _mount(src) {
    this.host.hidden = false;
    this.host.innerHTML = '';
    const f = document.createElement('iframe');
    f.src = src;
    f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    f.setAttribute('allowfullscreen', '');
    f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    this.host.append(f);
    this.iframe = f;
    return f;
  }
  _mountDiv() {
    this.host.hidden = false;
    this.host.innerHTML = '';
    const d = document.createElement('div');
    d.id = `mm-embed-${Math.random().toString(36).slice(2)}`;
    d.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    this.host.append(d);
    return d;
  }
  _onMessage(fn) {
    const h = (e) => { if (this.iframe && e.source === this.iframe.contentWindow) fn(e); };
    window.addEventListener('message', h);
    this._listeners.push(h);
  }
  /** A time report from the player. */
  _report(t) {
    if (!isFinite(t)) return;
    const now = performance.now();
    if (this.playing && this.granularity > 0) {
      const predicted = this._predict(now);
      // rounded report consistent with our prediction: keep the smoother prediction
      if (predicted >= t - 0.05 && predicted < t + this.granularity + 0.05) return;
    }
    this._t = t; this._at = now;
  }
  _predict(now = performance.now()) {
    return this.playing ? this._t + ((now - this._at) / 1000) * this.rate : this._t;
  }
  _setPlaying(p) {
    if (p === this.playing) return;
    this._t = this._predict(); this._at = performance.now();
    this.playing = p;
    if (p) this.isEnded = false;
  }
  _ended() { this._setPlaying(false); this.isEnded = true; this.onended?.(); }
  /**
   * Some embeds drop the first play command while still initialising, and some play() promises never settle
   * when autoplay is blocked. Fire the command, re-send it a few times until the player reports playing, never block.
   */
  _requestPlay(send) {
    this._wantPlay = true;
    clearTimeout(this._playRetry);
    let tries = 0;
    const attempt = () => {
      if (!this._wantPlay || this.playing || tries++ > 4) return;
      try { send(); } catch (e) { this._fail(e); }
      this._playRetry = setTimeout(attempt, 1200);
    };
    attempt();
    return Promise.resolve();
  }
  _requestPause(send) { this._wantPlay = false; clearTimeout(this._playRetry); send(); }
  _fail(err) { this.onerror?.(err); }
  getTime() { return this._predict(); }
  get duration() { return this._dur; }
  get aspect() { return 16 / 9; }
  get paused() { return !this.playing; }
  get ended() { return this.isEnded; }
  setRate(r) { this.rate = r; }
  destroy() {
    this._wantPlay = false;
    clearTimeout(this._playRetry);
    this._listeners.forEach((h) => window.removeEventListener('message', h));
    this._listeners = [];
    try { this._destroyPlayer?.(); } catch { /* gone */ }
    this.host.innerHTML = '';
    this.host.hidden = true;
    this.iframe = null;
  }
}

// ---------- YouTube ----------
let ytApiPromise = null;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  ytApiPromise ??= new Promise((resolve, reject) => {
    const fail = (msg) => { ytApiPromise = null; reject(new Error(msg)); };
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => fail('script');
    document.head.append(s);
    setTimeout(() => { if (!window.YT?.Player) fail('timeout'); }, 30000);
  });
  return ytApiPromise;
}

export class YouTubeSource extends EmbedSource {
  constructor(host) { super(host); this.kind = 'youtube'; this.state = -1; this._lastRaw = -1; }
  async load(info) {
    const videoId = typeof info === 'string' ? info : info.id;
    const YT = await loadYouTubeApi();
    const mount = this._mountDiv();
    await withTimeout(new Promise((resolve, reject) => {
      this.player = new YT.Player(mount, {
        videoId, width: '100%', height: '100%',
        playerVars: { controls: 0, disablekb: 1, rel: 0, playsinline: 1, iv_load_policy: 3, fs: 0, modestbranding: 1 },
        events: {
          onReady: () => resolve(),
          // errors may also arrive after onReady (video removed, embedding disabled)
          onError: (e) => { const err = new Error(`yt-${e.data}`); reject(err); this._fail(err); },
          onStateChange: (e) => {
            this.state = e.data;
            this._report(this.player.getCurrentTime());
            this._setPlaying(e.data === 1);
            if (e.data === 0) this._ended();
          },
        },
      });
    }));
    this._destroyPlayer = () => this.player?.destroy();
  }
  getTime() {
    if (!this.player?.getCurrentTime) return 0;
    const raw = this.player.getCurrentTime();
    if (raw !== this._lastRaw) { this._lastRaw = raw; this._t = raw; this._at = performance.now(); }
    const p = this._predict();
    return p - raw > 0.5 ? raw : p;
  }
  get duration() { return this.player?.getDuration?.() || 0; }
  get paused() { return this.state !== 1 && this.state !== 3; }
  play() { this.player?.playVideo(); return Promise.resolve(); }
  pause() { this.player?.pauseVideo(); }
  seek(t) { this.player?.seekTo(t, true); this._t = t; this._at = performance.now(); }
  setRate(r) { this.rate = r; this.player?.setPlaybackRate(r); }
  setVolume(v) { this.player?.setVolume(Math.round(v * 100)); }
}

// ---------- Vimeo (Player.js) ----------
export class VimeoSource extends EmbedSource {
  constructor(host) { super(host); this.kind = 'vimeo'; }
  async load(info) {
    const Vimeo = await loadScript('https://player.vimeo.com/api/player.js', () => window.Vimeo);
    const mount = this._mountDiv();
    const opts = info.hash ? { url: `https://vimeo.com/${info.id}/${info.hash}` } : { id: Number(info.id) };
    this.player = new Vimeo.Player(mount, { ...opts, controls: false, dnt: true });
    await withTimeout(this.player.ready());
    const f = mount.querySelector('iframe');
    if (f) f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    this._dur = await this.player.getDuration();
    this.player.on('timeupdate', (d) => this._report(d.seconds));
    this.player.on('seeked', (d) => this._report(d.seconds));
    this.player.on('play', () => this._setPlaying(true));
    this.player.on('playing', () => this._setPlaying(true));
    this.player.on('pause', () => this._setPlaying(false));
    this.player.on('bufferstart', () => this._setPlaying(false));
    this.player.on('bufferend', () => this.player.getPaused().then((p) => this._setPlaying(!p)));
    this.player.on('ended', () => this._ended());
    // Vimeo also reports recoverable problems (e.g. autoplay restrictions) as errors: only fail if nothing plays
    this.player.on('error', (e) => setTimeout(() => { if (!this.playing) this._fail(new Error(e?.name || 'vimeo')); }, 1500));
    this._destroyPlayer = () => this.player.destroy();
  }
  play() { return this._requestPlay(() => this.player.play().catch(() => {})); }
  pause() { this._requestPause(() => this.player.pause().catch(() => {})); }
  seek(t) { this._report(t); this.player.setCurrentTime(t).catch(() => {}); }
  setRate(r) { this.rate = r; this.player.setPlaybackRate(r).catch(() => {}); }
  setVolume(v) { this.player.setVolume(v).catch(() => {}); }
}

// ---------- VK Video (videoplayer.js) ----------
export class VkSource extends EmbedSource {
  constructor(host) { super(host); this.kind = 'vk'; this.granularity = 1; }
  async load(info) {
    const VK = await loadScript('https://vk.ru/js/api/videoplayer.js', () => window.VK?.VideoPlayer && window.VK);
    const [oid, id] = info.id.split('_');
    const f = this._mount(`https://vk.ru/video_ext.php?oid=${oid}&id=${id}${info.hash ? `&hash=${info.hash}` : ''}&hd=3&js_api=1`);
    await new Promise((r) => f.addEventListener('load', r, { once: true }));
    this.player = VK.VideoPlayer(f);
    const onState = (s) => {
      if (s?.duration) this._dur = s.duration;
      if (typeof s?.time === 'number') this._report(s.time);
    };
    await withTimeout(new Promise((resolve) => {
      this.player.on('inited', (s) => { onState(s); resolve(); });
      // some versions are already inited by the time we subscribe
      setTimeout(() => { try { if (this.player.getState() !== 'uninited') resolve(); } catch { /* not ready */ } }, 1500);
    }), 20000);
    this._dur = this._dur || this.player.getDuration?.() || 0;
    this.player.on('timeupdate', onState);
    this.player.on('started', (s) => { onState(s); this._setPlaying(true); });
    this.player.on('resumed', (s) => { onState(s); this._setPlaying(true); });
    this.player.on('paused', (s) => { onState(s); this._setPlaying(false); });
    this.player.on('ended', () => this._ended());
    this.player.on('error', () => this._fail(new Error('vk')));
    this._destroyPlayer = () => this.player.destroy();
  }
  play() { return this._requestPlay(() => this.player.play()); }
  pause() { this._requestPause(() => this.player.pause()); }
  seek(t) { this.player.seek(t); this._t = t; this._at = performance.now(); }
  setVolume(v) { this.player.setVolume(v); }
}

// ---------- Rutube (postMessage API) ----------
export class RutubeSource extends EmbedSource {
  constructor(host) { super(host); this.kind = 'rutube'; }
  _send(type, data = {}) { this.iframe?.contentWindow?.postMessage(JSON.stringify({ type, data }), '*'); }
  async load(info) {
    this._mount(`https://rutube.ru/play/embed/${info.id}/${info.key ? `?p=${encodeURIComponent(info.key)}` : ''}`);
    const ready = new Promise((resolve) => {
      this._onMessage((e) => {
        let m;
        try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
        const d = m?.data || {};
        switch (m?.type) {
          case 'player:ready': resolve(); break;
          case 'player:currentTime': this._report(d.time ?? d.currentTime); if (d.duration) this._dur = d.duration; break;
          case 'player:durationChange': this._dur = d.duration || this._dur; break;
          case 'player:changeState':
            if (d.state === 'playing') this._setPlaying(true);
            else if (d.state === 'completed') this._ended();
            else if (d.state === 'pause' || d.state === 'paused' || d.state === 'stopped') this._setPlaying(false);
            // seeking / seeked / buffering: keep the current state, time reports will correct us
            break;
          case 'player:playComplete': this._ended(); break;
          case 'player:error': this._fail(new Error(d.message || 'rutube')); break;
          default: break;
        }
      });
    });
    await withTimeout(ready, 30000);
  }
  play() { return this._requestPlay(() => this._send('player:play')); }
  pause() { this._requestPause(() => this._send('player:pause')); }
  seek(t) { this._send('player:setCurrentTime', { time: t }); this._t = t; this._at = performance.now(); }
  setRate(r) { this.rate = r; this._send('player:setPlaybackSpeed', { speed: r }); }
  setVolume(v) { this._send('player:setVolume', { volume: v }); }
}

// ---------- Twitch VODs (embed v1) ----------
export class TwitchSource extends EmbedSource {
  constructor(host) { super(host); this.kind = 'twitch'; }
  async load(info) {
    const Twitch = await loadScript('https://player.twitch.tv/js/embed/v1.js', () => window.Twitch?.Player && window.Twitch);
    const mount = this._mountDiv();
    this.player = new Twitch.Player(mount.id, {
      video: `v${info.id}`, width: '100%', height: '100%', autoplay: false, muted: false, controls: false,
      parent: [location.hostname],
    });
    await withTimeout(new Promise((resolve) => this.player.addEventListener(Twitch.Player.READY, resolve)));
    this.player.addEventListener(Twitch.Player.PLAYING, () => this._setPlaying(true));
    this.player.addEventListener(Twitch.Player.PLAY, () => this._setPlaying(true));
    this.player.addEventListener(Twitch.Player.PAUSE, () => this._setPlaying(false));
    this.player.addEventListener(Twitch.Player.ENDED, () => this._ended());
    this.player.pause();
  }
  getTime() {
    const raw = this.player?.getCurrentTime?.();
    if (typeof raw === 'number' && raw !== this._lastRaw) { this._lastRaw = raw; this._t = raw; this._at = performance.now(); }
    return this._predict();
  }
  get duration() { return this.player?.getDuration?.() || 0; }
  play() { return this._requestPlay(() => this.player.play()); }
  pause() { this._requestPause(() => this.player.pause()); }
  seek(t) { this.player.seek(t); this._t = t; this._at = performance.now(); }
  setVolume(v) { this.player.setVolume(v); }
}

// ---------- Camera ----------
// Virtual cameras (phone apps, streaming software) are often listed first and show nothing useful.
const VIRTUAL_CAM = /virtual|obs|droidcam|iriun|epoccam|manycam|xsplit|snap camera|nvidia broadcast|camo|ndi/i;
export const isVirtualCamera = (label) => VIRTUAL_CAM.test(label || '');

export async function openCamera(deviceId) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera-api');
  const video = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
  if (deviceId) video.deviceId = { exact: deviceId };
  else video.facingMode = 'user';
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
  } catch (err) {
    if (deviceId && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) return openCamera('');
    throw err;
  }
  // No explicit choice and the browser picked a virtual camera: switch to a real one if there is one.
  if (!deviceId && isVirtualCamera(stream.getVideoTracks()[0]?.label)) {
    const real = (await listCameras()).find((d) => d.label && !isVirtualCamera(d.label));
    if (real) {
      stream.getTracks().forEach((t) => t.stop());
      return openCamera(real.deviceId);
    }
  }
  return stream;
}

export async function listCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((d) => d.kind === 'videoinput');
}
