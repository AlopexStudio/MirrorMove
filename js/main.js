// Entry point: wires screens, language switch and deep links (?chart=URL).
import { registerScreen, route, navigate, toast } from './ui.js';
import { applyI18n, getLang, setLang, t } from './i18n.js';
import * as library from './library.js';
import * as editor from './editor.js';
import * as game from './game.js';
import * as results from './results.js';
import * as settingsScreen from './settings.js';

registerScreen('library', library);
registerScreen('editor', editor);
registerScreen('play', game);
registerScreen('results', results);
registerScreen('settings', settingsScreen);

const langBtn = document.getElementById('lang-toggle');
function refreshLangButton() { langBtn.textContent = getLang() === 'ru' ? 'EN' : 'RU'; }
langBtn.addEventListener('click', () => {
  setLang(getLang() === 'ru' ? 'en' : 'ru');
  refreshLangButton();
  // re-render screens whose content is built in JS (the editor keeps its state)
  if (['library', 'settings'].includes(document.body.dataset.screen)) route();
});

applyI18n();
refreshLangButton();

if (!window.isSecureContext) toast(t('msg.https'), 'error', 8000);

window.addEventListener('hashchange', route);

// Deep link: https://…/?chart=<url-to-chart.json> opens the chart directly
const params = new URLSearchParams(location.search);
const chartUrl = params.get('chart');
if (chartUrl) {
  library.importFromUrl(chartUrl)
    .then((chart) => {
      params.delete('chart');
      const qs = params.toString();
      history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}`);
      navigate(`#play/${encodeURIComponent(chart.id)}`);
    })
    .catch((err) => { toast(t('lib.importFailed', { err: err.message }), 'error', 8000); route(); });
} else {
  route();
}
