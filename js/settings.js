// Settings screen.
import { $ } from './ui.js';
import { t } from './i18n.js';
import { settings } from './store.js';
import { listCameras, isVirtualCamera } from './media.js';

const bind = [
  ['#st-mirror', 'mirror', String],
  ['#st-strict', 'strict', String],
  ['#st-model', 'liveModel', String],
  ['#st-speed', 'speed', Number],
  ['#st-volume', 'volume', Number],
  ['#st-latency', 'latencyMs', Number],
];

for (const [sel, key, cast] of bind) {
  $(sel).addEventListener('change', (e) => settings.set(key, cast(e.target.value)));
}
$('#st-refskel').addEventListener('change', (e) => settings.set('refSkeleton', e.target.checked));
$('#st-camera').addEventListener('change', (e) => settings.set('cameraId', e.target.value));

export async function enter() {
  for (const [sel, key] of bind) $(sel).value = String(settings.get(key));
  $('#st-refskel').checked = !!settings.get('refSkeleton');
  const select = $('#st-camera');
  const cams = await listCameras().catch(() => []);
  const opts = [new Option(t('st.cameraDefault'), '')];
  cams.forEach((c, i) => {
    const name = c.label || `${t('st.camera')} ${i + 1}`;
    opts.push(new Option(isVirtualCamera(c.label) ? `${name} (${t('st.virtual')})` : name, c.deviceId));
  });
  select.replaceChildren(...opts);
  select.value = settings.get('cameraId') || '';
  if (select.value !== (settings.get('cameraId') || '')) select.value = '';
}
