// Library screen: local charts, import from file/URL, shared catalog.
import { $, toast, navigate, escapeHtml, confirmDialog } from './ui.js';
import { t } from './i18n.js';
import * as store from './store.js';
import { validate, exportChart, formatTime, playSource } from './chart.js';
import { PLATFORMS } from './media.js';

const list = $('#lib-list');

export async function importChartObject(obj, sourceUrl) {
  const chart = validate(obj);
  if (sourceUrl) chart.sourceUrl = sourceUrl;
  chart.imported = Date.now();
  await store.charts.put(chart);
  return chart;
}

export async function importFromUrl(url) {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return importChartObject(await res.json(), url);
}

function sourceBadges(c) {
  const b = [];
  const ps = playSource(c);
  if (ps) b.push(`<span class="badge online">${escapeHtml(PLATFORMS[ps.platform] ?? t('lib.badgeUrl'))}</span>`);
  if (c.media?.url) b.push(`<span class="badge">${escapeHtml(t('lib.badgeUrl'))}</span>`);
  if (c.hasLocalVideo) b.push(`<span class="badge">${escapeHtml(t('lib.badgeStored'))}</span>`);
  if (!b.length) b.push(`<span class="badge warn">${escapeHtml(t('lib.badgeFile'))}</span>`);
  return b.join('');
}

function card(c) {
  const best = store.getBest(c.id);
  const el = document.createElement('article');
  el.className = 'chart-card';
  el.innerHTML = `
    <div class="chart-main">
      <h3>${escapeHtml(c.title || t('lib.untitled'))}</h3>
      <div class="muted">${escapeHtml(c.artist || '')}${c.author ? ` · ${escapeHtml(t('lib.by'))} ${escapeHtml(c.author)}` : ''}</div>
      <div class="meta">
        <span>${formatTime(c.media?.duration)}</span>
        <span>${c.checkpoints.length} ${escapeHtml(t('lib.poses'))}</span>
        ${sourceBadges(c)}
      </div>
      ${c.credit ? `<div class="credit">${escapeHtml(c.credit)}</div>` : ''}
    </div>
    <div class="chart-best">${best ? `<div class="grade small g-${best.grade}">${best.grade}</div><div class="muted">${best.score.toLocaleString()}</div>` : ''}</div>
    <div class="chart-actions">
      <a class="btn primary" href="#play/${encodeURIComponent(c.id)}">${escapeHtml(t('menu.play'))}</a>
      <a class="btn small" href="#editor/${encodeURIComponent(c.id)}">${escapeHtml(t('lib.edit'))}</a>
      <button class="btn small" data-act="export">${escapeHtml(t('ed.export'))}</button>
      <button class="btn small danger" data-act="delete">${escapeHtml(t('lib.delete'))}</button>
    </div>`;
  el.querySelector('[data-act="export"]').onclick = () => exportChart(c);
  el.querySelector('[data-act="delete"]').onclick = async () => {
    if (!(await confirmDialog(t('lib.confirmDelete', { title: c.title })))) return;
    await store.charts.remove(c.id);
    await store.videos.remove(c.id).catch(() => {});
    store.removeBest(c.id);
    render();
  };
  return el;
}

async function render() {
  const all = (await store.charts.all()).sort((a, b) => (b.updated || b.imported || 0) - (a.updated || a.imported || 0));
  list.replaceChildren(...all.map(card));
  $('#lib-empty').hidden = all.length > 0;
}

async function renderCatalog() {
  const box = $('#lib-catalog');
  try {
    const res = await fetch('charts/index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('no catalog');
    const items = (await res.json()).charts ?? [];
    if (!items.length) { box.hidden = true; return; }
    const holder = $('#lib-catalog-list');
    const local = await store.charts.all();
    holder.replaceChildren(...items.map((it) => {
      const url = new URL(it.url, location.href).href;
      const el = document.createElement('article');
      el.className = 'chart-card';
      el.innerHTML = `<div class="chart-main"><h3>${escapeHtml(it.title)}</h3><div class="muted">${escapeHtml(it.artist || '')}</div></div>
        <div class="chart-actions"><button class="btn primary">${escapeHtml(t('menu.play'))}</button></div>`;
      el.querySelector('button').onclick = async () => {
        try {
          // one click: reuse the copy already in the library, otherwise download it first
          const chart = local.find((c) => c.sourceUrl === url) ?? await importFromUrl(url);
          navigate(`#play/${encodeURIComponent(chart.id)}`);
        } catch (e) { toast(t('lib.importFailed', { err: e.message }), 'error'); }
      };
      return el;
    }));
    box.hidden = false;
  } catch {
    box.hidden = true;
  }
}

$('#lib-import-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const chart = await importChartObject(JSON.parse(await file.text()));
    toast(t('lib.imported', { title: chart.title }));
    render();
  } catch (err) {
    toast(t('lib.importFailed', { err: err.message }), 'error');
  }
});

$('#lib-import-url').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#lib-import-url-input');
  const url = input.value.trim();
  if (!url) return;
  try {
    const chart = await importFromUrl(url);
    input.value = '';
    toast(t('lib.imported', { title: chart.title }));
    navigate(`#play/${encodeURIComponent(chart.id)}`);
  } catch (err) {
    toast(t('lib.importFailed', { err: err.message }), 'error');
  }
});

export async function enter() {
  await render();
  renderCatalog();
}
