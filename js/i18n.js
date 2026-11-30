// Minimal i18n: Russian and English.
const dict = {
  en: {
    'nav.library': 'Library', 'nav.create': 'Create', 'nav.settings': 'Settings', 'nav.about': 'About',
    'menu.tagline': 'Dance in front of your webcam and match the poses.',
    'menu.play': 'Play', 'menu.create': 'Create a chart',
    'menu.s1.t': 'Pick a song', 'menu.s1.d': 'Open a chart from the library or by link. The video plays from YouTube, VK Video, Rutube, Vimeo, Twitch, a direct link or your own file.',
    'menu.s2.t': 'Step back', 'menu.s2.d': 'Stand 2–3 metres from the camera so your shoulders, hips and knees are in frame.',
    'menu.s3.t': 'Hit the poses', 'menu.s3.d': 'The next pose is shown in advance. Match it on time — Perfect, combo, rank S.',
    'menu.privacy': 'Everything runs in your browser. The camera image never leaves your device.',

    'lib.title': 'Library', 'lib.new': 'New chart', 'lib.importFile': 'Import file', 'lib.urlPh': 'Chart link: https://…/chart.mirrormove.json',
    'lib.openUrl': 'Open by link', 'lib.empty': 'No charts yet. Create one from any dance video or open one by link.',
    'lib.catalog': 'Built-in songs', 'lib.mine': 'My charts', 'lib.badgeUrl': 'Link', 'lib.badgeStored': 'Saved video', 'lib.badgeFile': 'Needs file',
    'lib.untitled': 'Untitled', 'lib.by': 'chart by', 'lib.poses': 'poses', 'lib.edit': 'Edit', 'lib.delete': 'Delete',
    'lib.confirmDelete': 'Delete “{title}”? This cannot be undone.', 'lib.add': 'Add',
    'lib.imported': 'Added: {title}', 'lib.importFailed': 'Could not import the chart: {err}',

    'ed.title': 'New chart', 'ed.editing': 'Editing: {title}', 'ed.video': '1. Video for analysis', 'ed.pickFile': 'Choose a video file',
    'ed.or': 'or a direct link', 'ed.load': 'Load',
    'ed.urlHint': 'A direct link must point to an .mp4/.webm/.m3u8 file on a server that allows CORS. Videos on YouTube, VK, Rutube and other sites cannot be analysed directly: analyse a local copy and add the site link below for playback.',
    'ed.info': '2. Info', 'ed.songTitle': 'Title', 'ed.artist': 'Artist / dancer', 'ed.author': 'Chart author', 'ed.credit': 'Video credit / licence', 'ed.creditPh': 'e.g. Video: Author, CC BY 4.0, link',
    'ed.yt': 'Playback link (optional): YouTube, VK Video, Rutube, Vimeo, Twitch or a direct link', 'ed.analyze': '3. Pose analysis', 'ed.model': 'Model', 'ed.fps': 'Samples / sec',
    'ed.run': 'Analyse', 'ed.abort': 'Stop', 'ed.cps': '4. Key poses', 'ed.density': 'Density', 'ed.auto': 'Auto-place',
    'ed.add': '+ At playhead', 'ed.del': '− Selected',
    'ed.cpHint': 'Click the timeline to seek, click a marker to select it. Keys: A — add, Delete — remove.',
    'ed.sync': '5. Online player sync', 'ed.syncHint': 'Open the “Online” tab, play it and move the slider until the skeleton matches the dancer.',
    'ed.saveLegend': '6. Save', 'ed.keep': 'Keep the video file in this browser (to play without a link)',
    'ed.save': 'Save to library', 'ed.export': 'Export .json', 'ed.tabVideo': 'Video', 'ed.tabYt': 'Online', 'ed.skel': 'Skeleton',
    'ed.noVideo': 'Choose a video to start',
    'ed.loadFailed': 'Could not load the video. For links, the server must allow cross-origin (CORS) access.',
    'ed.embedNotAnalysable': 'This is a {platform} link — it was moved to the playback field. To analyse, choose a local copy of the same video.',
    'ed.reanalyse': 'New video loaded — run the analysis again to update the poses.',
    'ed.loadingModel': 'Loading the pose model…', 'ed.corsError': 'The browser is not allowed to read this video (CORS). Download it and choose the file instead.',
    'ed.progress': 'Analysing: {pct}% · about {eta} left', 'ed.aborted': 'Analysis stopped.',
    'ed.fewPoses': 'A person was found in very few frames. The video may not suit the game.',
    'ed.analysed': 'Done: a pose in {n} of {total} frames, took {time}.', 'ed.count': '{n} poses',
    'ed.tooClose': 'There is already a key pose here.', 'ed.selectFirst': 'Select a marker on the timeline first.',
    'ed.needAnalysis': 'Analyse the video first.', 'ed.needCheckpoints': 'Add at least one key pose.',
    'ed.keepFailed': 'Could not store the video in the browser (not enough space?). The chart is saved without it.',
    'ed.saved': 'Chart saved.', 'ed.savedNoSource': 'Saved. There is no link and no stored video — you will need to choose the file before each game.',
    'ed.exportNoLink': 'The exported chart has no video link — others will need their own copy of the video.',
    'ed.noSelection': 'Select a key pose on the timeline to preview it.', 'ed.selected': 'Pose #{n} at {time} s', 'ed.notFound': 'Chart not found.',

    'opt.full': 'Full (recommended)', 'opt.heavy': 'Heavy (most accurate, slow)', 'opt.lite': 'Lite (fast)',
    'opt.easy': 'Easy (fewer poses)', 'opt.normal': 'Normal', 'opt.hard': 'Hard (every move)',
    'opt.mirror': 'Like a mirror (recommended)', 'opt.direct': 'Same hand as the dancer', 'opt.any': 'Either way',
    'opt.relaxed': 'Relaxed', 'opt.normalJ': 'Normal', 'opt.strict': 'Strict',

    'pl.score': 'Score', 'pl.combo': 'Combo', 'pl.next': 'Next pose', 'pl.pause': 'Pause', 'pl.quit': 'Quit',
    'pl.readyText': 'Step back until your shoulders, hips and knees are visible.',
    'pl.chkCam': 'Camera is on', 'pl.chkModel': 'Pose model loaded', 'pl.chkVideo': 'Video loaded', 'pl.chkBody': 'Body is in frame',
    'pl.needFile': 'This chart uses a local video file. Choose the same file:', 'pl.start': 'Start', 'pl.back': 'Back',
    'pl.paused': 'Pause', 'pl.resume': 'Resume', 'pl.restart': 'Restart', 'pl.camStarting': 'Starting the camera…',
    'pl.camDenied': 'Camera access was denied. Allow it in the browser address bar and reload the page.',
    'pl.camNone': 'No camera found.', 'pl.camError': 'Could not start the camera. Is another app using it?',
    'pl.modelError': 'Could not load the pose model. Check your internet connection.',
    'yt.embedBlocked': 'This YouTube video is unavailable or its owner does not allow playing it on other sites.',
    'yt.notFound': 'This YouTube video was not found (removed or private).',
    'yt.generic': 'The YouTube player failed to play this video.',
    'src.detected': '✓ {platform}',
    'src.direct': '✓ Direct video link',
    'src.unknown': 'Link not recognised',
    'src.unsupported': '{platform} does not let other sites control its player, so it cannot be synced with the game. Use another site or a direct link.',
    'src.apiFailed': 'Could not load the video player of this site. Check your connection or try another link.',
    'src.timeout': 'The video player did not respond in time.',
    'src.generic': 'The video player failed to play this video.',
    'pl.camLost': 'The camera stopped sending video (cable?). Reconnecting…',
    'pl.camReconnecting': 'Reconnecting the camera…',
    'pl.camBack': 'Camera is back. Press “Resume” to continue.',
    'st.virtual': 'virtual',
    'pl.videoError': 'Could not load the video.', 'pl.fileMismatch': 'This file differs from the one the chart was made from — timing may be off.',

    'rs.accuracy': 'Accuracy', 'rs.maxCombo': 'Max combo', 'rs.retry': 'Again', 'rs.library': 'Library', 'rs.gallery': 'Your poses',
    'rs.newRecord': 'New personal best!', 'rs.best': 'Personal best: {score} ({grade})', 'rs.download': 'Download',

    'st.camera': 'Camera', 'st.cameraDefault': 'Default camera', 'st.mirror': 'How to repeat the moves', 'st.strict': 'Judging',
    'st.model': 'Live model', 'st.speed': 'Playback speed (practice)', 'st.volume': 'Volume',
    'st.latency': 'Camera latency compensation, ms', 'st.refskel': "Draw the dancer's skeleton over the video",

    'ab.p1': 'Mirror Move is a free browser dance game. Charts store pre-computed poses of the dancer, so the game only has to track you — it runs smoothly even on modest PCs.',
    'ab.credits': 'Credits', 'ab.inspired': 'Inspired by', 'ab.by': 'by', 'ab.thanks': 'Thanks for the original idea!',
    'ab.mp': 'Pose tracking:', 'ab.privacy': 'Privacy', 'ab.rights': 'Videos and music',
    'ab.rightsText': 'Mirror Move does not host any videos. Charts only contain pose data and a link; the video is played from its original source. Share charts only for videos you are allowed to use.',
    'msg.https': 'The camera only works over HTTPS or on localhost.',
  },
  ru: {
    'nav.library': 'Библиотека', 'nav.create': 'Создать', 'nav.settings': 'Настройки', 'nav.about': 'Об игре',
    'menu.tagline': 'Танцуй перед веб-камерой и попадай в позы.',
    'menu.play': 'Играть', 'menu.create': 'Создать разметку',
    'menu.s1.t': 'Выбери песню', 'menu.s1.d': 'Открой разметку из библиотеки или по ссылке. Видео играет с YouTube, VK Видео, Rutube, Vimeo, Twitch, по прямой ссылке или из твоего файла.',
    'menu.s2.t': 'Отойди от камеры', 'menu.s2.d': 'Встань в 2–3 метрах, чтобы в кадре были плечи, бёдра и колени.',
    'menu.s3.t': 'Лови позы', 'menu.s3.d': 'Следующая поза показывается заранее. Повтори её вовремя — Perfect, комбо, ранг S.',
    'menu.privacy': 'Всё работает в браузере. Изображение с камеры никуда не отправляется.',

    'lib.title': 'Библиотека', 'lib.new': 'Новая разметка', 'lib.importFile': 'Импорт файла', 'lib.urlPh': 'Ссылка на разметку: https://…/chart.mirrormove.json',
    'lib.openUrl': 'Открыть по ссылке', 'lib.empty': 'Разметок пока нет. Создай свою из любого танцевального видео или открой по ссылке.',
    'lib.catalog': 'Встроенные песни', 'lib.mine': 'Мои разметки', 'lib.badgeUrl': 'Ссылка', 'lib.badgeStored': 'Видео сохранено', 'lib.badgeFile': 'Нужен файл',
    'lib.untitled': 'Без названия', 'lib.by': 'разметка:', 'lib.poses': 'поз', 'lib.edit': 'Изменить', 'lib.delete': 'Удалить',
    'lib.confirmDelete': 'Удалить «{title}»? Это нельзя отменить.', 'lib.add': 'Добавить',
    'lib.imported': 'Добавлено: {title}', 'lib.importFailed': 'Не удалось импортировать разметку: {err}',

    'ed.title': 'Новая разметка', 'ed.editing': 'Редактирование: {title}', 'ed.video': '1. Видео для анализа', 'ed.pickFile': 'Выбрать видеофайл',
    'ed.or': 'или прямая ссылка', 'ed.load': 'Загрузить',
    'ed.urlHint': 'Прямая ссылка должна вести на файл .mp4/.webm/.m3u8 на сервере, который разрешает CORS. Видео с YouTube, VK, Rutube и других сайтов анализировать напрямую нельзя: проанализируй локальную копию, а ссылку на сайт укажи ниже — для игры.',
    'ed.info': '2. Информация', 'ed.songTitle': 'Название', 'ed.artist': 'Исполнитель / танцор', 'ed.author': 'Автор разметки', 'ed.credit': 'Авторство видео / лицензия', 'ed.creditPh': 'например: Видео: Автор, CC BY 4.0, ссылка',
    'ed.yt': 'Ссылка для игры (необязательно): YouTube, VK Видео, Rutube, Vimeo, Twitch или прямая ссылка', 'ed.analyze': '3. Анализ поз', 'ed.model': 'Модель', 'ed.fps': 'Кадров в секунду',
    'ed.run': 'Анализировать', 'ed.abort': 'Остановить', 'ed.cps': '4. Ключевые позы', 'ed.density': 'Частота', 'ed.auto': 'Расставить',
    'ed.add': '+ В текущий момент', 'ed.del': '− Выбранную',
    'ed.cpHint': 'Клик по таймлайну — перемотка, клик по метке — выбор. Клавиши: A — добавить, Delete — удалить.',
    'ed.sync': '5. Синхронизация с онлайн-плеером', 'ed.syncHint': 'Открой вкладку «Онлайн», запусти видео и двигай ползунок, пока скелет не совпадёт с танцором.',
    'ed.saveLegend': '6. Сохранение', 'ed.keep': 'Сохранить видеофайл в браузере (чтобы играть без ссылки)',
    'ed.save': 'Сохранить в библиотеку', 'ed.export': 'Экспорт .json', 'ed.tabVideo': 'Видео', 'ed.tabYt': 'Онлайн', 'ed.skel': 'Скелет',
    'ed.noVideo': 'Выбери видео, чтобы начать',
    'ed.loadFailed': 'Не удалось загрузить видео. Для ссылок сервер должен разрешать кросс-доменный доступ (CORS).',
    'ed.embedNotAnalysable': 'Это ссылка {platform} — она перенесена в поле для игры. Для анализа выбери локальную копию того же видео.',
    'ed.reanalyse': 'Загружено новое видео — запусти анализ заново, чтобы обновить позы.',
    'ed.loadingModel': 'Загружаю модель поз…', 'ed.corsError': 'Браузеру запрещено читать это видео (CORS). Скачай его и выбери файл.',
    'ed.progress': 'Анализ: {pct}% · осталось около {eta}', 'ed.aborted': 'Анализ остановлен.',
    'ed.fewPoses': 'Человек найден в очень малой части кадров. Возможно, видео не подходит для игры.',
    'ed.analysed': 'Готово: поза найдена в {n} из {total} кадров, заняло {time}.', 'ed.count': 'Поз: {n}',
    'ed.tooClose': 'Здесь уже есть ключевая поза.', 'ed.selectFirst': 'Сначала выбери метку на таймлайне.',
    'ed.needAnalysis': 'Сначала проанализируй видео.', 'ed.needCheckpoints': 'Добавь хотя бы одну ключевую позу.',
    'ed.keepFailed': 'Не удалось сохранить видео в браузере (мало места?). Разметка сохранена без него.',
    'ed.saved': 'Разметка сохранена.', 'ed.savedNoSource': 'Сохранено. Нет ни ссылки, ни сохранённого видео — перед каждой игрой придётся выбирать файл.',
    'ed.exportNoLink': 'В экспортированной разметке нет ссылки на видео — другим игрокам понадобится своя копия видео.',
    'ed.noSelection': 'Выбери ключевую позу на таймлайне, чтобы увидеть её.', 'ed.selected': 'Поза №{n} на {time} с', 'ed.notFound': 'Разметка не найдена.',

    'opt.full': 'Full (рекомендуется)', 'opt.heavy': 'Heavy (точнее всего, медленно)', 'opt.lite': 'Lite (быстро)',
    'opt.easy': 'Легко (меньше поз)', 'opt.normal': 'Нормально', 'opt.hard': 'Сложно (каждое движение)',
    'opt.mirror': 'Как в зеркале (рекомендуется)', 'opt.direct': 'Той же рукой, что танцор', 'opt.any': 'Любым способом',
    'opt.relaxed': 'Мягко', 'opt.normalJ': 'Обычно', 'opt.strict': 'Строго',

    'pl.score': 'Очки', 'pl.combo': 'Комбо', 'pl.next': 'Следующая поза', 'pl.pause': 'Пауза', 'pl.quit': 'Выйти',
    'pl.readyText': 'Отойди от камеры, чтобы были видны плечи, бёдра и колени.',
    'pl.chkCam': 'Камера включена', 'pl.chkModel': 'Модель поз загружена', 'pl.chkVideo': 'Видео загружено', 'pl.chkBody': 'Ты в кадре',
    'pl.needFile': 'Эта разметка использует локальный видеофайл. Выбери тот же файл:', 'pl.start': 'Старт', 'pl.back': 'Назад',
    'pl.paused': 'Пауза', 'pl.resume': 'Продолжить', 'pl.restart': 'Заново', 'pl.camStarting': 'Включаю камеру…',
    'pl.camDenied': 'Доступ к камере запрещён. Разреши его в адресной строке браузера и обнови страницу.',
    'pl.camNone': 'Камера не найдена.', 'pl.camError': 'Не удалось включить камеру. Может, её занимает другая программа?',
    'pl.modelError': 'Не удалось загрузить модель поз. Проверь интернет.',
    'yt.embedBlocked': 'Видео на YouTube недоступно или владелец запретил показывать его на других сайтах.',
    'yt.notFound': 'Видео на YouTube не найдено (удалено или скрыто).',
    'yt.generic': 'Плеер YouTube не смог воспроизвести видео.',
    'src.detected': '✓ {platform}',
    'src.direct': '✓ Прямая ссылка на видео',
    'src.unknown': 'Ссылка не распознана',
    'src.unsupported': '{platform} не даёт другим сайтам управлять своим плеером, поэтому синхронизировать его с игрой нельзя. Используй другой сайт или прямую ссылку.',
    'src.apiFailed': 'Не удалось загрузить плеер этого сайта. Проверь интернет или попробуй другую ссылку.',
    'src.timeout': 'Плеер не ответил вовремя.',
    'src.generic': 'Плеер не смог воспроизвести видео.',
    'pl.camLost': 'Камера перестала передавать видео (провод?). Переподключаю…',
    'pl.camReconnecting': 'Переподключаю камеру…',
    'pl.camBack': 'Камера снова работает. Нажми «Продолжить».',
    'st.virtual': 'виртуальная',
    'pl.videoError': 'Не удалось загрузить видео.', 'pl.fileMismatch': 'Файл отличается от того, по которому делали разметку, — тайминг может не совпасть.',

    'rs.accuracy': 'Точность', 'rs.maxCombo': 'Макс. комбо', 'rs.retry': 'Ещё раз', 'rs.library': 'Библиотека', 'rs.gallery': 'Твои позы',
    'rs.newRecord': 'Новый личный рекорд!', 'rs.best': 'Личный рекорд: {score} ({grade})', 'rs.download': 'Скачать',

    'st.camera': 'Камера', 'st.cameraDefault': 'Камера по умолчанию', 'st.mirror': 'Как повторять движения', 'st.strict': 'Оценка',
    'st.model': 'Модель для игры', 'st.speed': 'Скорость видео (тренировка)', 'st.volume': 'Громкость',
    'st.latency': 'Компенсация задержки камеры, мс', 'st.refskel': 'Рисовать скелет танцора поверх видео',

    'ab.p1': 'Mirror Move — бесплатная танцевальная игра в браузере. Разметка хранит заранее посчитанные позы танцора, поэтому игре нужно отслеживать только тебя — она плавно работает даже на слабых ПК.',
    'ab.credits': 'Авторы', 'ab.inspired': 'Вдохновлено игрой', 'ab.by': 'от', 'ab.thanks': 'Спасибо за идею оригинала!',
    'ab.mp': 'Распознавание поз:', 'ab.privacy': 'Приватность', 'ab.rights': 'Видео и музыка',
    'ab.rightsText': 'Mirror Move не хранит видео. Разметка содержит только данные поз и ссылку, а видео воспроизводится из оригинального источника. Делись разметками только для тех видео, которые можно использовать.',
    'msg.https': 'Камера работает только по HTTPS или на localhost.',
  },
};

let lang = localStorage.getItem('mm.lang') || ((navigator.language || 'en').toLowerCase().startsWith('ru') ? 'ru' : 'en');

export function t(key, vars = {}) {
  let s = dict[lang]?.[key] ?? dict.en[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}

export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.documentElement.lang = lang;
}

export const getLang = () => lang;
export function setLang(l) {
  lang = dict[l] ? l : 'en';
  localStorage.setItem('mm.lang', lang);
  applyI18n();
}
