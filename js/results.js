// Results screen: grade, stats and a gallery of the player's key poses.
import { $, navigate } from './ui.js';
import { t } from './i18n.js';
import { drawPoseFit } from './pose.js';

let last = null;

$('#rs-retry').addEventListener('click', () => {
  if (last) navigate(`#play/${encodeURIComponent(last.chart.id)}`);
});

export function enter(data) {
  if (!data?.chart) { navigate('#library'); return; }
  last = data;
  const g = $('#rs-grade');
  g.textContent = data.grade;
  g.className = `grade g-${data.grade}`;
  $('#rs-title').textContent = data.chart.title;
  $('#rs-score').textContent = data.score.toLocaleString();
  $('#rs-acc').textContent = `${Math.round(data.accuracy * 100)}%`;
  $('#rs-combo').textContent = data.maxCombo;
  for (const k of ['perfect', 'great', 'good', 'miss']) $(`#rs-${k}`).textContent = data.counts[k];
  $('#rs-best').textContent = data.newRecord
    ? t('rs.newRecord')
    : data.prevBest ? t('rs.best', { score: data.prevBest.score.toLocaleString(), grade: data.prevBest.grade }) : '';

  const gallery = $('#rs-gallery');
  gallery.replaceChildren(...data.cps.map((cp, i) => {
    const fig = document.createElement('figure');
    fig.className = `shot j-${cp.judgement ?? 'miss'}`;
    const ref = document.createElement('canvas');
    ref.width = 140; ref.height = 140;
    ref.className = 'shot-ref';
    drawPoseFit(ref.getContext('2d'), cp.pose, data.refAspect, { color: '#ff4fd8', lineWidth: 5 });
    if (cp.snap) {
      cp.snap.className = 'shot-img';
      fig.append(cp.snap);
    } else {
      const ph = document.createElement('div');
      ph.className = 'shot-img placeholder';
      fig.append(ph);
    }
    fig.append(ref);
    const cap = document.createElement('figcaption');
    const label = (cp.judgement ?? 'miss');
    cap.innerHTML = `<b>${label[0].toUpperCase() + label.slice(1)}</b><span>#${i + 1} · ${cp.t.toFixed(1)}s · ${Math.round(cp.best * 100)}%</span>`;
    fig.append(cap);
    if (cp.snap) {
      const a = document.createElement('a');
      a.className = 'shot-dl';
      a.textContent = '⤓';
      a.title = t('rs.download');
      a.download = `mirrormove-${i + 1}.png`;
      a.href = cp.snap.toDataURL('image/png');
      fig.append(a);
    }
    return fig;
  }));
}
