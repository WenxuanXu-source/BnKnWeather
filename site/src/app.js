import { PROVIDERS, OPEN_METEO_MODELS, appliesTo } from './providers.js';
import {
  agreementLabel, analyseCurrent, analyseDay, celsiusToDisplay, descriptionForCode,
  displayTemperature, formatLocalTime, localDate, localHour,
  precipitationDisplay, windDisplay
} from './core.js';
import { bestHourlySource, getForecastSources } from './weather.js';
import { loadGlobalCalibration, rememberForecasts, verifyStoredForecasts } from './calibration.js';
import { browserLocation, locationFromUrl, reversePlace, savedLocation, saveLocation, searchPlaces, updateLocationUrl } from './geocoding.js';
import { ensurePlaces, displayName, displayRegion, displayCountry, enrichLocation } from './places.js';
import { setGlobalHooks, renderGlobal, suspendGlobal, resizeGlobal } from './global.js?v=1.5.0';
import { escapeHtml, uiIcon, weatherIcon, brandLogoSvg } from './icons.js?v=1.5.0';
import {
  buildModelSeries, buildWidgetSnapshot, chipName, fmtMD,
  monotonePath, polyBand, polyPath, shortDesc, specialDayTag, tableName
} from './ensemble.js?v=1.5.0';
import {
  t, loc, isZh, getLang, setLang, applyLangAttr,
  weekdayShort, weekdayLong, monthDay, localTimeLabel, clockLabel
} from './i18n.js?v=1.5.0';
import { renderPoster, posterBlob, posterFilename } from './share.js?v=1.5.0';

const DEFAULT_LOCATION = {
  id: 'london', name: 'London', region: 'England, United Kingdom', country: 'United Kingdom', countryCode: 'GB',
  nameEn: 'London', nameZh: '伦敦', nameTw: '倫敦',
  regionEn: 'England, United Kingdom', regionZh: '英格兰, 英国', regionTw: '英格蘭, 英國',
  countryEn: 'United Kingdom', countryZh: '英国', countryTw: '英國',
  latitude: 51.5072, longitude: -0.1276, timeZone: 'Europe/London'
};
const WEB_FAV_KEY = 'wx-web-fav-v1';
const PLACE_CACHE_KEY = 'wx-place-cache-v1';

const state = {
  location: null,
  sources: [],
  analyses: [],
  current: null,
  calibration: null,
  unit: readSetting('wx-unit', 'C'),
  tab: 'now',
  cached: false,
  loadToken: 0,
  hourMode: '24h',
  hourSource: null,
  hourFocus: null,
  fcSeg: 0,
  selectedDay: 4,
  modelsMode: 'forecast',
  ensField: 'high',
  ensDays: 10,
  ensDay: 4,
  ensFocus: null,
  webFavs: readWebFavs(),
  placeCache: readPlaceCache(),
  shareKind: 'today',
  posterToken: 0,
  lastWidgetPush: ''
};

const el = (id) => document.getElementById(id);
const views = {
  now: el('view-now'), hourly: el('view-hourly'), forecast: el('view-forecast'),
  ensemble: el('view-ensemble'), models: el('view-models'), global: el('view-global')
};

function readSetting(key, fallback) {
  try { return globalThis.localStorage?.getItem(key) || fallback; } catch { return fallback; }
}
function writeSetting(key, value) {
  try { globalThis.localStorage?.setItem(key, value); } catch { /* optional */ }
}
function readWebFavs() {
  try { return JSON.parse(globalThis.localStorage?.getItem(WEB_FAV_KEY) || '[]'); } catch { return []; }
}
function writeWebFavs() {
  try { globalThis.localStorage?.setItem(WEB_FAV_KEY, JSON.stringify(state.webFavs)); } catch { /* optional */ }
}
function readPlaceCache() {
  try { return JSON.parse(globalThis.localStorage?.getItem(PLACE_CACHE_KEY) || '{}'); } catch { return {}; }
}
function writePlaceCache() {
  try { globalThis.localStorage?.setItem(PLACE_CACHE_KEY, JSON.stringify(state.placeCache)); } catch { /* optional */ }
}
const cacheKey = (loc) => `${Number(loc.latitude).toFixed(2)},${Number(loc.longitude).toFixed(2)}`;
function updatePlaceCache() {
  if (!state.location || !state.analyses[0]) return;
  const today = state.analyses[0];
  state.placeCache[cacheKey(state.location)] = {
    temp: state.current?.temperature ?? (today.high + today.low) / 2,
    code: state.current?.weatherCode ?? today.weatherCode ?? 3,
    hi: today.high, lo: today.low, at: Date.now()
  };
  const keys = Object.keys(state.placeCache);
  if (keys.length > 40) keys.slice(0, keys.length - 40).forEach((k) => delete state.placeCache[k]);
  writePlaceCache();
}
const native = () => globalThis.WeatherNative || null;
const tDisp = (value) => (Number.isFinite(value) ? `${Math.round(celsiusToDisplay(value, state.unit))}°` : '—');
const tNum = (value) => (Number.isFinite(value) ? Math.round(celsiusToDisplay(value, state.unit)) : null);

/* ---------------- language ---------------- */

function applyStaticI18n() {
  document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => { node.placeholder = t(node.dataset.i18nPlaceholder); });
  document.querySelectorAll('[data-i18n-aria]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nAria)); });
  document.querySelectorAll('[data-i18n-title]').forEach((node) => { node.title = t(node.dataset.i18nTitle); });
  document.querySelectorAll('[data-setlang]').forEach((b) => {
    const on = b.dataset.setlang === getLang();
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  document.title = getLang() === 'tw' ? '天氣 — 更清晰的預報'
    : isZh() ? '天气 — 更清晰的预报' : 'Wenxuan Xu Weather — A clearer forecast';
}

function switchLang(lang) {
  if (lang === getLang()) return;
  setLang(lang);
  applyStaticI18n();
  seedChrome();
  renderProviderList();
  renderCalibrationText();
  localizeLocation(state.location);
  renderAll();
  syncStarState();
  if (sidebarOpen()) renderSidebar();
  if (!el('share-sheet').hidden) renderPosterPreview();
  pushWidgetSnapshot();
}

/* ---------------- theme, toast, notice ---------------- */

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#0a0a0c' : '#f4f1eb';
  writeSetting('wx-theme', theme);
  el('theme-toggle').innerHTML = uiIcon(theme === 'dark' ? 'sun' : 'moon');
  el('theme-toggle').setAttribute('aria-label', theme === 'dark' ? t('theme.toLight') : t('theme.toDark'));
  if (state.tab === 'global') renderGlobal();
  else if (state.sources.length) renderActive();
  if (state.sources.length) pushWidgetSnapshot();
}

let toastTimer = null;
function showToast(message) {
  if (!message) return;
  const toast = el('toast');
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
}

let noticeTimer = null;
function showNotice(message, type = 'info') {
  const notice = el('notice');
  clearTimeout(noticeTimer);
  notice.hidden = false;
  notice.dataset.type = type;
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 7000);
}

function setLoading(visible, title = t('loading.reading'), detail = t('loading.consulting'), retry = null) {
  const loading = el('loading');
  loading.hidden = !visible;
  el('loading-text').textContent = title;
  el('loading-detail').textContent = detail;
  const btn = el('retry-button');
  btn.hidden = !retry;
  btn.textContent = t('loading.retry');
  btn.onclick = retry || null;
}

/* ---------------- location loading ---------------- */

// Idempotent chrome seeding — re-run on every language switch so icon-button
// labels and text buttons stay in the active language.
function seedChrome() {
  el('brand-logo').innerHTML = brandLogoSvg(29);
  el('brand-chev').innerHTML = uiIcon('chevron');
  el('loading-logo').innerHTML = brandLogoSvg(64);
  el('refresh-button').innerHTML = uiIcon('refresh');
  el('share-button').innerHTML = uiIcon('share');
  el('widget-button').innerHTML = uiIcon('widget');
  const theme = document.documentElement.dataset.theme || 'dark';
  el('theme-toggle').innerHTML = uiIcon(theme === 'dark' ? 'sun' : 'moon');
  el('theme-toggle').setAttribute('aria-label', theme === 'dark' ? t('theme.toLight') : t('theme.toDark'));
  el('locate-button').innerHTML = `${uiIcon('pin')} ${t('loc.locate')}`;
  el('sheet-locate').innerHTML = `${uiIcon('pin')} ${t('sheet.locate')}`;
  el('sheet-favorites').innerHTML = `${uiIcon('star')} ${t('sheet.favorites')}`;
  el('sidebar-close').innerHTML = uiIcon('close');
  el('sidebar-locate').innerHTML = `${uiIcon('pin')} ${t('sheet.locate')}`;
  el('sidebar-search').innerHTML = `${uiIcon('search')} ${t('sidebar.search')}`;
  document.querySelectorAll('[data-close]').forEach((b) => { b.innerHTML = uiIcon('close'); });
  document.querySelectorAll('[data-nicon]').forEach((span) => { span.innerHTML = uiIcon(span.dataset.nicon); });
  syncStarState();
}

async function initialise() {
  applyLangAttr();
  seedChrome();
  applyStaticI18n();
  renderProviderList();
  bindEvents();
  setTheme(document.documentElement.dataset.theme || 'dark');
  renderUnitButtons();
  setTab('now', true);

  const calibrationPromise = loadGlobalCalibration();
  const urlLocation = locationFromUrl();
  if (urlLocation) { await loadLocation(urlLocation, calibrationPromise); return; }
  setLoading(true, t('loading.finding'), t('loading.permission'));
  let location;
  try {
    const coordinates = await browserLocation();
    try { location = await reversePlace(coordinates.latitude, coordinates.longitude, getLang()); }
    catch { location = { ...coordinates, id: 'current', name: t('loading.your'), region: '', country: '', countryCode: '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }; }
  } catch {
    location = savedLocation() || DEFAULT_LOCATION;
    showNotice(t('notice.noLocation'));
  }
  await loadLocation(location, calibrationPromise);
}

async function loadLocation(location, calibrationPromise) {
  const token = ++state.loadToken;
  state.location = location;
  localizeLocation(location);
  state.selectedDay = Math.min(state.selectedDay, 15);
  state.ensDay = Math.min(state.ensDay, state.ensDays - 1);
  saveLocation(location);
  updateLocationUrl(location);
  renderLocationBar();
  setLoading(true, t('loading.for', { name: displayName(location, getLang()) || location.name }), t('loading.comparing'));
  el('notice').hidden = true;
  try {
    const [forecast, globalCalibration] = await Promise.all([
      getForecastSources(location),
      calibrationPromise || loadGlobalCalibration()
    ]);
    if (token !== state.loadToken) return;
    state.sources = forecast.sources;
    state.cached = forecast.cached;
    state.calibration = globalCalibration;
    state.hourSource = state.hourSource && forecast.sources.some((s) => s.providerId === state.hourSource && s.hourly?.length)
      ? state.hourSource
      : (bestHourlySource(forecast.sources)?.providerId || null);
    rememberForecasts(location, state.sources);
    computeAnalyses();
    updatePlaceCache();
    setLoading(false);
    renderAll();
    syncStarState();
    if (sidebarOpen()) renderSidebar();
    pushWidgetSnapshot();
    verifyStoredForecasts(location, globalCalibration).then((calibration) => {
      if (token !== state.loadToken) return;
      state.calibration = calibration;
      computeAnalyses();
      renderActive();
      renderCalibrationText();
    });
  } catch (error) {
    if (token !== state.loadToken) return;
    setLoading(true, t('loading.failed'), error.message, () => loadLocation(location, loadGlobalCalibration()));
  }
}

function computeAnalyses() {
  state.analyses = Array.from({ length: 16 }, (_, index) => analyseDay(index, state.sources, PROVIDERS, state.calibration));
  state.current = analyseCurrent(state.sources, PROVIDERS);
}

async function refresh() {
  if (!state.location) return;
  state.loadToken += 1;
  el('refresh-button').disabled = true;
  el('location-meta').textContent = t('loc.refreshing');
  try {
    const forecast = await getForecastSources(state.location, { allowCache: false });
    state.sources = forecast.sources;
    state.cached = false;
    rememberForecasts(state.location, state.sources);
    computeAnalyses();
    updatePlaceCache();
    renderAll();
    syncStarState();
    pushWidgetSnapshot();
    showToast(t('refresh.done'));
  } catch (error) {
    showNotice(error.message, 'error');
  } finally {
    el('refresh-button').disabled = false;
    renderLocationBar();
  }
}

/* ---------------- location bar, tabs ---------------- */

// Re-localize a location's display fields for the active language. Reads the flat
// en/zh/tw variants synchronously; legacy places saved before v1.5 are enriched
// from the gazetteer in the background (Chinese modes) and the bar re-rendered.
function localizeLocation(locn) {
  if (!locn) return;
  const lang = getLang();
  locn.name = displayName(locn, lang) || locn.name || '';
  locn.region = displayRegion(locn, lang) || locn.region || '';
  locn.country = displayCountry(locn, lang) || locn.country || '';
  if (isZh() && !locn.nameZh && !locn.nameTw) {
    enrichLocation(locn, lang).then(() => {
      if (state.location === locn) {
        renderLocationBar();
        if (sidebarOpen()) renderSidebar();
        pushWidgetSnapshot();
      }
    }).catch(() => { /* gazetteer optional */ });
  }
}

function renderLocationBar() {
  const loc = state.location;
  if (!loc) return;
  const lang = getLang();
  el('location-name').textContent = displayName(loc, lang) || t('loc.selected');
  const newest = state.sources.length
    ? Math.max(...state.sources.map((s) => new Date(s.fetchedAt).getTime()).filter(Number.isFinite))
    : null;
  const updated = newest ? clockLabel(loc.timeZone, new Date(newest)) : null;
  const parts = [displayCountry(loc, lang) || displayRegion(loc, lang), t('loc.local', { time: clockLabel(loc.timeZone) })];
  if (updated) parts.push(t('loc.updated', { time: updated }) + (state.cached ? t('loc.cached') : ''));
  el('location-meta').textContent = parts.filter(Boolean).join(' · ');
}

function setTab(tab, initial = false) {
  const prev = state.tab;
  state.tab = tab;
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  Object.entries(views).forEach(([key, view]) => { view.hidden = key !== tab; });
  if (prev === 'global' && tab !== 'global') suspendGlobal();
  if (!initial) renderActive();
}

function renderActive() {
  if (state.tab === 'global') { renderGlobal(); return; }
  if (!state.sources.length) return;
  const renderers = { now: renderNow, hourly: renderHourly, forecast: renderForecast, ensemble: renderEnsemble, models: renderModels };
  renderers[state.tab]?.();
}

function renderAll() {
  renderLocationBar();
  renderActive();
}

function renderUnitButtons() {
  document.querySelectorAll('[data-unit]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.unit === state.unit)));
}

/* ---------------- Tab 1: Now ---------------- */

function upcomingHours(count = 24) {
  const source = state.sources.find((s) => s.providerId === state.hourSource) || bestHourlySource(state.sources);
  const hourly = source?.hourly || [];
  if (!hourly.length) return { points: [], source: null };
  const tz = source.timeZone || state.location.timeZone;
  const nowKey = `${localDate(new Date().toISOString(), tz)}-${String(localHour(new Date().toISOString(), tz)).padStart(2, '0')}`;
  const points = hourly.filter((p) => `${p.date}-${String(p.hour).padStart(2, '0')}` >= nowKey).slice(0, count);
  return { points, source, tz };
}

function renderNow() {
  const view = views.now;
  const current = state.current;
  const today = state.analyses[0];
  const liveCount = state.sources.filter((s) => s.current?.temperature != null).length;
  const tz = state.location.timeZone;
  const hourNow = localHour(new Date().toISOString(), tz);
  const isNight = hourNow < 6 || hourNow >= 19;
  const code = current?.weatherCode ?? today?.weatherCode ?? 3;

  let heroHtml;
  if (current) {
    heroHtml = `
      <div class="hero-left">
        <div class="now-kicker"><span>${t('now.kicker')}</span><span class="badge">${t(liveCount === 1 ? 'now.liveOne' : 'now.live', { n: liveCount })}</span></div>
        <div class="big-temp">${tDisp(current.temperature)}</div>
        <div class="cond-row"><b>${escapeHtml(loc(shortDesc(code)))}</b><span>${isNight ? t('now.overnight') : t('now.daytime')} · ${t(current.familyCount === 1 ? 'now.familyOne' : 'now.families', { n: current.familyCount })}</span></div>
        <div class="hero-sub">${t('now.feels')} <b>${tDisp(current.apparentTemperature ?? current.temperature)}</b>${today ? ` · ${t('now.today')} <b>${tDisp(today.low)} / ${tDisp(today.high)}</b>` : ''}</div>
      </div>
      <div class="hero-art">${weatherIcon(code)}<div class="art-ring"></div></div>`;
  } else {
    heroHtml = `
      <div class="hero-left">
        <div class="now-kicker"><span>${t('now.kicker')}</span><span class="badge">${t('now.noLive')}</span></div>
        <div class="big-temp">—</div>
        <div class="cond-row"><b>${today ? escapeHtml(loc(today.description)) : t('now.unavailable')}</b><span>${t('now.dailyBelow')}</span></div>
        <div class="hero-sub">${today ? `${t('now.today')} <b>${tDisp(today.low)} / ${tDisp(today.high)}</b>` : t('now.noObs')}</div>
      </div>
      <div class="hero-art">${weatherIcon(today?.weatherCode ?? 3)}<div class="art-ring"></div></div>`;
  }

  const omSource = state.sources.find((s) => s.providerId === 'ecmwf_ifs025' && s.status === 'ok');
  const sunrise = omSource?.days?.[0]?.sunrise || null;
  const sunset = omSource?.days?.[0]?.sunset || null;
  const hhmm = (iso) => (iso ? String(iso).slice(11, 16) : '—');
  const metrics = [
    ['wind', t('metric.wind'), current?.windSpeed == null ? '—' : String(Math.round(state.unit === 'F' ? current.windSpeed * 0.621371 : current.windSpeed)), state.unit === 'F' ? 'mph' : 'km/h'],
    ['drop', t('metric.humidity'), current?.humidity == null ? '—' : String(Math.round(current.humidity)), '%'],
    ['rain', t('metric.rain'), today?.precipitation == null ? '—' : precipitationDisplay(today.precipitation, state.unit).split(' ')[0], state.unit === 'F' ? 'in' : 'mm'],
    ['eye', t('metric.visibility'), current?.visibility == null ? '—' : String(Math.max(1, Math.round(current.visibility / 1000))), 'km'],
    ['sunrise', t('metric.sunrise'), hhmm(sunrise), t('metric.local')],
    ['sunset', t('metric.sunset'), hhmm(sunset), t('metric.local')]
  ];
  const metricsHtml = metrics.map(([icon, label, value, unit]) =>
    `<div class="mcell"><div class="mlabel">${uiIcon(icon)} ${label}</div><div class="mval">${value} <small>${unit}</small></div></div>`).join('');

  let consensusHtml = '';
  if (today) {
    const highs = today.entries.map((e) => e.day.high).filter(Number.isFinite);
    const hMin = Math.min(...highs);
    const hMax = Math.max(...highs);
    const span = Math.max(0.5, hMax - hMin);
    const pos = (v) => Math.max(0, Math.min(100, ((v - hMin) / span) * 96 + 2));
    const dots = highs.map((v) => `<i class="pt" style="left:${pos(v).toFixed(1)}%"></i>`).join('');
    const medLeft = Math.max(18, Math.min(72, pos(today.high)));
    consensusHtml = `
      <div class="card-head"><span class="title">${t('now.agreement')}</span><button class="badge gold" id="consensus-method" type="button">${t('now.families', { n: today.familyCount })}</button></div>
      <div class="conf-row"><div><strong>${today.confidence}%</strong><em>${loc(agreementLabel(today.confidence))}</em></div><span class="conf-note">${t('now.sources', { n: today.sourceCount })} · ${t('now.delta', { d: Math.round(celsiusToDisplay(today.spread, state.unit) - celsiusToDisplay(0, state.unit)) })}</span></div>
      <div class="bar"><i style="width:${today.confidence}%"></i></div>
      <div class="spread-title"><span>${t('now.highEst')}</span><span><b>${tDisp(hMin)} – ${tDisp(hMax)}</b></span></div>
      <div class="range-plot">
        <div class="track"></div>${dots}
        <i class="pt med" style="left:${pos(today.high).toFixed(1)}%"></i>
        <span class="lo-tag">${tDisp(hMin)}</span>
        <span class="med-tag" style="left:${medLeft.toFixed(1)}%">${t('now.median', { t: tDisp(today.high) })}</span>
        <span class="hi-tag">${tDisp(hMax)}</span>
      </div>`;
  }

  const { points } = upcomingHours(15);
  const next12 = points.slice(0, 13);
  let nextHtml = `<p class="next-sum">${t('now.noHourly')}</p><div class="mh-row"></div>`;
  let rainPill = t('now.maxRainNone');
  if (next12.length) {
    const slice = next12.slice(0, 12);
    const rainMax = Math.max(...slice.map((p) => p.precipitationProbability || 0));
    rainPill = t('now.maxRain', { p: Math.round(rainMax) });
    const low = slice.reduce((a, b) => (b.temperature < a.temperature ? b : a));
    const high = slice.reduce((a, b) => (b.temperature > a.temperature ? b : a));
    const wet = slice.some((p) => (p.precipitation || 0) >= 0.1 || (p.precipitationProbability || 0) >= 40);
    const summary = t('now.summary', {
      low: tDisp(low.temperature), lowH: String(low.hour).padStart(2, '0'),
      high: tDisp(high.temperature), highH: String(high.hour).padStart(2, '0'),
      tail: wet ? t('now.wet', { p: Math.round(rainMax) }) : t('now.dry')
    });
    const cells = [0, 2, 4, 6, 8, 10, 12, 14].map((idx) => {
      const p = points[idx];
      if (!p) return '';
      const label = idx === 0 ? t('now.now') : `${String(p.hour).padStart(2, '0')}:00`;
      return `<div class="mhcell ${idx === 0 ? 'now' : ''}"><span>${label}</span>${weatherIcon(p.weatherCode ?? 3)}<b>${tDisp(p.temperature)}</b></div>`;
    }).join('');
    nextHtml = `<p class="next-sum">${summary}</p><div class="mh-row">${cells}</div>`;
  }

  view.innerHTML = `
    <div class="card hero">${heroHtml}</div>
    <div class="metrics-grid">${metricsHtml}</div>
    <div class="card consensus-card">${consensusHtml}</div>
    <div class="card next-card">
      <div class="card-head"><span class="title">${t('now.next12')}</span><span class="rain-pill">${rainPill}</span></div>
      ${nextHtml}
    </div>`;
  el('consensus-method')?.addEventListener('click', () => openSheet('method-sheet'));
}

/* ---------------- Tab 2: Hourly ---------------- */

function hourlyPoints() {
  const source = state.sources.find((s) => s.providerId === state.hourSource && s.hourly?.length)
    || bestHourlySource(state.sources);
  if (!source) return { points: [], source: null };
  const tz = source.timeZone || state.location.timeZone;
  const today = localDate(new Date().toISOString(), tz);
  let points;
  if (state.hourMode === 'today') {
    points = source.hourly.filter((p) => p.date === today).slice(0, 24);
  } else {
    const nowKey = `${today}-${String(localHour(new Date().toISOString(), tz)).padStart(2, '0')}`;
    points = source.hourly.filter((p) => `${p.date}-${String(p.hour).padStart(2, '0')}` >= nowKey).slice(0, 24);
  }
  return { points, source, tz, today };
}

function renderHourly() {
  const view = views.hourly;
  const options = state.sources
    .filter((s) => s.status === 'ok' && s.hourly?.length)
    .map((s) => {
      const provider = PROVIDERS.find((p) => p.id === s.providerId);
      return `<option value="${s.providerId}" ${s.providerId === state.hourSource ? 'selected' : ''}>${escapeHtml(tableName(provider))}</option>`;
    }).join('');
  view.innerHTML = `
    <div class="hour-toolbar">
      <div class="seg hour-seg">
        <button type="button" data-hmode="24h" class="${state.hourMode === '24h' ? 'on' : ''}">${t('hourly.next24')}</button>
        <button type="button" data-hmode="today" class="${state.hourMode === 'today' ? 'on' : ''}">${t('hourly.today')}</button>
      </div>
      <label class="src-select"><select id="hourly-source-select" aria-label="${t('hourly.sourceLabel')}">${options}</select><span>▾</span></label>
    </div>
    <div class="card chart-card">
      <div class="legend-row">
        <span><i class="lg-line"></i>${t('hourly.temp')}</span>
        <span><i class="lg-bar"></i>${t('hourly.rainChance')}</span>
        <span class="legend-right" id="hourly-hl">—</span>
      </div>
      <div class="chart-holder" id="hourly-chart-holder"></div>
    </div>
    <div class="grid-caption"><span>${t('hourly.caption')}</span><span id="hourly-caption-right">${t('hourly.tap')}</span></div>
    <div class="hours-grid" id="hours-grid"></div>`;
  view.querySelectorAll('[data-hmode]').forEach((b) => b.addEventListener('click', () => {
    state.hourMode = b.dataset.hmode;
    state.hourFocus = null;
    renderHourly();
  }));
  el('hourly-source-select').addEventListener('change', (e) => {
    state.hourSource = e.target.value;
    state.hourFocus = null;
    renderHourly();
  });
  drawHourlyChart();
  drawHourGrid();
}

function drawHourlyChart() {
  const holder = el('hourly-chart-holder');
  const { points, source } = hourlyPoints();
  if (!points.length) {
    holder.innerHTML = `<p style="padding:20px;color:var(--muted);font-size:13px">${t('hourly.noData')}</p>`;
    el('hourly-hl').textContent = '—';
    return;
  }
  const temps = points.map((p) => p.temperature);
  const tmin = Math.floor(Math.min(...temps) - 1);
  const tmax = Math.ceil(Math.max(...temps) + 1);
  el('hourly-hl').textContent = t('hourly.hl', { hi: tDisp(Math.max(...temps)), lo: tDisp(Math.min(...temps)) });
  const W = 720, H = 360, L = 46, R = 16, T = 34, B = 282;
  const n = points.length;
  const xs = points.map((_, i) => L + i * (W - L - R) / Math.max(1, n - 1));
  const yy = (temp) => B - (celsiusToDisplay(temp, state.unit) - celsiusToDisplay(tmin, state.unit)) / Math.max(1, celsiusToDisplay(tmax, state.unit) - celsiusToDisplay(tmin, state.unit)) * (B - T);
  const pts = points.map((p, i) => [xs[i], yy(p.temperature)]);
  const line = monotonePath(pts);
  const area = `${line} L${xs[n - 1].toFixed(1)},${B} L${xs[0].toFixed(1)},${B} Z`;
  const maxRain = Math.max(20, ...points.map((p) => p.precipitationProbability || 0));
  const gold = document.documentElement.dataset.theme === 'light' ? '#b57a10' : '#e9c46a';
  const purple = document.documentElement.dataset.theme === 'light' ? '#7541d8' : '#9a6bff';
  const gridCol = document.documentElement.dataset.theme === 'light' ? '#e4ded3' : '#272333';
  const axisCol = document.documentElement.dataset.theme === 'light' ? '#7a7282' : '#8b8497';
  let grid = '';
  const stepVals = [tmin, Math.round((tmin + tmax) / 2), tmax];
  for (const tv of stepVals) {
    const y = yy(tv);
    grid += `<line x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${gridCol}" stroke-width="1"/>`;
    grid += `<text x="6" y="${(y + 5).toFixed(1)}" fill="${axisCol}" font-size="14">${tNum(tv)}°</text>`;
  }
  let bars = '';
  points.forEach((p, i) => {
    const chance = p.precipitationProbability || 0;
    const bh = chance / maxRain * 40;
    if (bh > 0.6) bars += `<rect x="${(xs[i] - 5).toFixed(1)}" y="${(B - bh).toFixed(1)}" width="10" height="${bh.toFixed(1)}" rx="2" fill="${purple}" opacity=".7"/>`;
  });
  let labels = '';
  const every = n > 18 ? 3 : 2;
  points.forEach((p, i) => {
    if (i % every !== 0 && i !== n - 1 && i !== state.hourFocus) return;
    const isFirst = i === 0;
    const anchor = i === n - 1 ? 'end' : (isFirst ? 'start' : 'middle');
    const lx = i === n - 1 ? W - R : (isFirst ? L : xs[i]);
    const txt = state.hourMode === '24h' && isFirst ? t('now.now') : `${String(p.hour).padStart(2, '0')}:00`;
    const col = (state.hourMode === '24h' && isFirst) || i === state.hourFocus ? gold : axisCol;
    labels += `<text x="${lx.toFixed(1)}" y="${H - 12}" text-anchor="${anchor}" fill="${col}" font-size="15" font-weight="${col === gold ? 700 : 400}">${txt}</text>`;
  });
  let vals = '';
  points.forEach((p, i) => {
    if (i % 6 !== 0 && i !== state.hourFocus) return;
    const y = Math.max(20, yy(p.temperature) - 12);
    const col = i === state.hourFocus ? gold : (document.documentElement.dataset.theme === 'light' ? '#6334c4' : '#c3a8ff');
    vals += `<text x="${xs[i].toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" fill="${col}" font-size="15" font-weight="700" style="paint-order:stroke;stroke:var(--chart-card-bg);stroke-width:4px">${tNum(p.temperature)}°</text>`;
  });
  let focusMark = '';
  if (state.hourFocus != null && points[state.hourFocus]) {
    const i = state.hourFocus;
    focusMark = `<line x1="${xs[i].toFixed(1)}" x2="${xs[i].toFixed(1)}" y1="${T - 8}" y2="${B}" stroke="${gold}" stroke-width="1.4" opacity=".55"/>`
      + `<circle cx="${xs[i].toFixed(1)}" cy="${yy(points[i].temperature).toFixed(1)}" r="6" fill="none" stroke="${gold}" stroke-width="2.4"/>`;
  }
  const dots = points.map((p, i) => (i % 2 === 0 || i === state.hourFocus)
    ? `<circle cx="${xs[i].toFixed(1)}" cy="${yy(p.temperature).toFixed(1)}" r="${i === 0 || i === state.hourFocus ? 4 : 2.4}" fill="${i === 0 ? gold : purple}"/>` : '').join('');
  const srcName = tableName(PROVIDERS.find((p) => p.id === source.providerId));
  holder.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block;font-family:var(--serif)" role="img" aria-label="${escapeHtml(t('hourly.aria', { src: srcName }))}">
    <defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${purple}" stop-opacity=".3"/><stop offset="100%" stop-color="${purple}" stop-opacity=".02"/></linearGradient></defs>
    ${grid}${bars}<path d="${area}" fill="url(#hg)"/><path d="${line}" fill="none" stroke="${purple}" stroke-width="3.2" stroke-linecap="round"/>${dots}${focusMark}${vals}${labels}</svg>`;
}

function drawHourGrid() {
  const grid = el('hours-grid');
  const { points, tz, today } = hourlyPoints();
  if (!points.length) {
    grid.innerHTML = `<p style="grid-column:1/-1;color:var(--muted);font-size:12.5px;padding:8px">${t('hourly.noSource')}</p>`;
    return;
  }
  grid.innerHTML = points.slice(0, 24).map((p, i) => {
    const isNow = state.hourMode === '24h' && i === 0;
    const isNextDay = state.hourMode === '24h' && p.date !== today;
    const hColor = isNow ? 'var(--gold-label)' : (isNextDay ? 'var(--lav)' : 'var(--text)');
    const rain = p.precipitationProbability || 0;
    const rainHtml = rain >= 10
      ? `<span class="hr-rain" style="color:var(--lav)">${Math.round(rain)}%</span>`
      : `<span class="hr-rain" style="color:var(--faint)">${rain > 0 ? `${Math.round(rain)}%` : '·'}</span>`;
    return `<button type="button" class="hcell ${isNow ? 'now' : ''} ${isNextDay ? 'nextday' : ''} ${state.hourFocus === i ? 'sel' : ''}" data-hidx="${i}">
      <span class="hr-h" style="color:${hColor};font-weight:${isNow || isNextDay ? 700 : 400}">${isNow ? t('now.now') : `${String(p.hour).padStart(2, '0')}:00`}</span>
      ${weatherIcon(p.weatherCode ?? 3)}
      <b>${tDisp(p.temperature)}</b>
      ${rainHtml}
    </button>`;
  }).join('');
  grid.querySelectorAll('[data-hidx]').forEach((b) => b.addEventListener('click', () => {
    const idx = Number(b.dataset.hidx);
    state.hourFocus = state.hourFocus === idx ? null : idx;
    drawHourlyChart();
    drawHourGrid();
  }));
  el('hourly-caption-right').textContent = state.hourMode === '24h' ? t('hourly.nextDay') : t('hourly.localTime');
}

/* ---------------- Tab 3: Forecast ---------------- */

function renderForecast() {
  const view = views.forecast;
  const seg = state.fcSeg;
  const days = state.analyses.slice(seg, seg + 8);
  const tmin = Math.min(...days.filter(Boolean).map((a) => a.low)) - 1;
  const tmax = Math.max(...days.filter(Boolean).map((a) => a.high)) + 1;
  const today = localDate(new Date().toISOString(), state.location.timeZone);
  const rows = days.map((a, idx) => {
    const dayIndex = seg + idx;
    if (!a) return `<div class="d-row"><div class="d-name"><b>—</b></div></div>`;
    const name = a.date === today ? t('now.today') : weekdayShort(a.date);
    const star = specialDayTag(a, state.analyses[dayIndex - 1]) ? '<span class="d-star">✦</span>' : '';
    const left = Math.max(0, ((a.low - tmin) / (tmax - tmin)) * 100);
    const width = Math.max(6, ((a.high - a.low) / (tmax - tmin)) * 100);
    const rainCol = a.precipitationChance >= 30 ? 'var(--lav)' : 'var(--muted)';
    return `<button type="button" class="d-row ${dayIndex === state.selectedDay ? 'on' : ''}" data-day="${dayIndex}">
      <span class="d-name"><b>${name}</b><span>${fmtMD(a.date)}</span>${star}</span>
      <span class="d-ic">${weatherIcon(a.weatherCode)}</span>
      <span class="d-rainwrap" style="color:${rainCol}">${uiIcon('drop')} ${Math.round(a.precipitationChance)}%</span>
      <span class="d-tempbar"><span class="lo-t">${tDisp(a.low)}</span><span class="tr-track"><i style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%"></i></span><span class="hi-t">${tDisp(a.high)}</span></span>
      <span class="d-conf">${a.confidence}%<small>${t('fc.conf')}</small></span>
    </button>`;
  }).join('');

  const sel = state.selectedDay;
  const a = state.analyses[sel];
  const prev = state.analyses[sel - 1] || null;
  const tag = loc(specialDayTag(a, prev));
  const picks = ['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless', 'jma_seamless']
    .map((id) => a?.entries.find((e) => e.provider.id === id)).filter(Boolean);
  const src4 = picks.slice(0, 4).map((e) => `<div class="sc4"><span>${escapeHtml(chipName(e.provider))}</span><b>${tDisp(e.day.high)}<small>/${tDisp(e.day.low)}</small></b><em>${t('fc.rain', { p: Math.round(e.day.precipitationProbability ?? 0) })}</em></div>`).join('');
  const detail = a ? `
    <div class="dd-head"><span class="dd-title">${monthDay(a.date)} · ${weekdayLong(a.date)}${tag ? `<span class="dd-tag">${tag}</span>` : ''}</span><span class="badge">${t('fc.confidence', { p: a.confidence })}</span></div>
    <div class="dd-main">
      <div class="dd-l">${weatherIcon(a.weatherCode)}<div><b class="dd-desc">${escapeHtml(loc(a.description))}</b><span class="dd-c80">${t('fc.range80', { a: tDisp(a.highRange[0]), b: tDisp(a.highRange[1]) })}</span></div></div>
      <div class="dd-hl">${tDisp(a.high)} <small>/ ${tDisp(a.low)}</small></div>
    </div>
    <div class="prob-grid">
      <div class="pcell"><span>${t('fc.rainChance')}</span><strong>${Math.round(a.precipitationChance)}%</strong></div>
      <div class="pcell"><span>${t('fc.heavyRain')}</span><strong>${Math.round(a.heavyRainChance)}%</strong></div>
      <div class="pcell"><span>${t('fc.snow')}</span><strong>${Math.round(a.snowChance)}%</strong></div>
    </div>
    <div class="src4">${src4}</div>
    <div class="dd-bottom"><div class="mini-bar"><i style="width:${a.confidence}%"></i></div><div class="dd-stats"><span>${t('fc.spread', { d: tDisp(a.spread).replace('°', '') })}</span><span>${t('fc.coverage', { p: a.coverage })}</span><span>${t('fc.families', { n: a.familyCount })}</span></div></div>`
    : `<div class="dd-head"><span class="dd-title">${t('fc.noDay')}</span></div>`;

  view.innerHTML = `
    <div class="fc-toolbar">
      <div class="seg fc-seg">
        <button type="button" data-fseg="0" class="${seg === 0 ? 'on' : ''}">${t('fc.days1')}</button>
        <button type="button" data-fseg="8" class="${seg === 8 ? 'on' : ''}">${t('fc.days2')}</button>
      </div>
      <button class="mode-tag" id="fc-mode-tag" type="button">${t('fc.consensus')}</button>
    </div>
    <div class="d-list">${rows}</div>
    <div class="card day-detail">${detail}</div>`;
  view.querySelectorAll('[data-fseg]').forEach((b) => b.addEventListener('click', () => {
    state.fcSeg = Number(b.dataset.fseg);
    state.selectedDay = state.fcSeg + (state.selectedDay - state.fcSeg >= 0 && state.selectedDay - state.fcSeg < 8 ? state.selectedDay - state.fcSeg : 0);
    renderForecast();
  }));
  view.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => {
    state.selectedDay = Number(b.dataset.day);
    renderForecast();
    showToast(t('fc.selected', { n: state.selectedDay + 1 }));
  }));
  el('fc-mode-tag').addEventListener('click', () => openSheet('method-sheet'));
}

/* ---------------- Tab 4: Ensemble (Variant A — Tributary Fit) ---------------- */

function renderEnsemble() {
  const view = views.ensemble;
  const ndays = state.ensDays;
  if (state.ensDay >= ndays) state.ensDay = ndays - 1;
  const series = buildModelSeries(OPEN_METEO_MODELS, state.sources, state.analyses, ndays, state.ensField);
  const sel = state.ensDay;
  const selAnalysis = state.analyses[sel];
  const options = [7, 10, 16].map((d) => `<option value="${d}" ${d === ndays ? 'selected' : ''}>${t('ens.nextDays', { n: d })}</option>`).join('');
  const chips = series.rows.map((row) => {
    const v = row.values[sel];
    const src = state.sources.find((s) => s.providerId === row.provider.id);
    const day = src?.days?.find((d) => d.date === series.dates[sel]);
    const rain = day?.precipitationProbability != null ? `${Math.round(day.precipitationProbability)}%` : '—';
    return `<button type="button" class="mchip ${state.ensFocus === row.provider.id ? 'on' : ''}" data-model="${row.provider.id}">
      <span class="mc-n">${escapeHtml(chipName(row.provider))}</span>
      <span class="mc-v">${v == null ? '—' : tDisp(v)} <small>· ${rain}</small></span>
    </button>`;
  }).join('');

  view.innerHTML = `
    <div class="ens-toolbar">
      <div class="seg ens-seg">
        <button type="button" data-efield="high" class="${state.ensField === 'high' ? 'on' : ''}">${t('ens.high')}</button>
        <button type="button" data-efield="low" class="${state.ensField === 'low' ? 'on' : ''}">${t('ens.low')}</button>
      </div>
      <label class="range-pill"><select id="ens-days-select" aria-label="${t('ens.rangeLabel')}">${options}</select><span>▾</span></label>
    </div>
    <div class="card ens-chart-card">
      <div class="ens-legend">
        <span class="gl"><i class="lg-gold"></i>${t('ens.consensus')}</span>
        <span><i class="lg-mod"></i>${t('ens.models', { n: series.rows.filter((r) => r.values.some(Number.isFinite)).length })}</span>
        <span><i class="lg-band"></i>${t('ens.band')}</span>
        <button class="ens-reset" id="ens-reset" type="button" ${state.ensFocus ? '' : 'hidden'}>${t('ens.all')}</button>
      </div>
      <div class="ens-chart" id="ens-chart-holder"></div>
    </div>
    <div class="card fit-card" id="ens-fit-card"></div>
    <div class="model-chips">${chips}</div>`;

  view.querySelectorAll('[data-efield]').forEach((b) => b.addEventListener('click', () => {
    state.ensField = b.dataset.efield;
    renderEnsemble();
  }));
  el('ens-days-select').addEventListener('change', (e) => {
    state.ensDays = Number(e.target.value);
    state.ensDay = Math.min(state.ensDay, state.ensDays - 1);
    renderEnsemble();
  });
  el('ens-reset').addEventListener('click', () => { state.ensFocus = null; renderEnsemble(); });
  view.querySelectorAll('[data-model]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.model;
    state.ensFocus = state.ensFocus === id ? null : id;
    renderEnsemble();
  }));
  drawEnsembleChart(series, sel);
  drawFitCard(series, sel, selAnalysis);
}

function drawFitCard(series, sel, analysis) {
  const card = el('ens-fit-card');
  if (!analysis) {
    card.innerHTML = `<div class="fit-head"><b>${t('ens.noConsensus')}</b></div>`;
    return;
  }
  const field = state.ensField;
  const vals = series.rows.map((r) => r.values[sel]).filter(Number.isFinite);
  const cons = analysis[field];
  const within = vals.filter((v) => Math.abs(v - cons) <= 2).length;
  const mean = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  const tag = loc(specialDayTag(analysis, state.analyses[sel - 1] || null));
  card.innerHTML = `
    <div class="fit-head"><b>${monthDay(analysis.date)} · ${weekdayLong(analysis.date)}${tag ? ` <span class="dd-tag">${tag}</span>` : ''}</b><span class="badge gold">${t('fc.confidence', { p: analysis.confidence })}</span></div>
    <div class="fit-stats">
      <div class="fs"><small>${t(field === 'high' ? 'ens.consHigh' : 'ens.consLow')}</small><strong class="f-gold">${tDisp(cons)}</strong></div>
      <div class="fs"><small>${t('ens.modelRange')}</small><strong>${vals.length ? `${tDisp(Math.min(...vals))}–${tDisp(Math.max(...vals))}` : '—'}</strong></div>
      <div class="fs"><small>${t('ens.within')}</small><strong class="f-lav">${within}/${vals.length || 12}</strong></div>
    </div>
    <div class="fit-note">${t('ens.fitNote')}${mean != null ? t('ens.mean', { t: tDisp(mean).replace('°', ''), n: vals.length }) : ''}</div>`;
}

function drawEnsembleChart(series, sel) {
  const holder = el('ens-chart-holder');
  const ndays = series.dates.length;
  const light = document.documentElement.dataset.theme === 'light';
  const gold = light ? '#b57a10' : '#e9c46a';
  const goldLabel = light ? '#9c670c' : '#e9c46a';
  const goldHalo = light ? '#faf8f4' : '#14141c';
  const gridCol = light ? '#e4ded3' : '#272333';
  const axisCol = light ? '#7a7282' : '#8b8497';
  const dateCol = light ? '#4a4252' : '#c8c2d4';
  const tints = light ? ['#7541d8', '#8a5cf0', '#6334c4'] : ['#8d6de0', '#9a6bff', '#6f5bb8'];
  const bandFill = light ? 'rgba(117,65,216,0.10)' : 'rgba(154,107,255,0.08)';

  const allVals = [];
  series.rows.forEach((r) => r.values.forEach((v) => { if (Number.isFinite(v)) allVals.push(v); }));
  series.consensus.forEach((v) => { if (Number.isFinite(v)) allVals.push(v); });
  if (!allVals.length) {
    holder.innerHTML = `<p style="padding:20px;color:var(--muted);font-size:13px">${t('ens.noModels')}</p>`;
    return;
  }
  const disp = (v) => celsiusToDisplay(v, state.unit);
  let vmin = Math.floor(disp(Math.min(...allVals)) - 1.5);
  let vmax = Math.ceil(disp(Math.max(...allVals)) + 1.5);
  if (vmax - vmin < 4) { vmin -= 1; vmax += 1; }

  const W = 760, H = 740, L = 54, R = 22, T = 78, B = 600;
  const xs = series.dates.map((_, i) => L + i * (W - L - R) / Math.max(1, ndays - 1));
  const yy = (v) => B - (disp(v) - vmin) / Math.max(1, vmax - vmin) * (B - T);
  const parts = [];

  const step = (vmax - vmin) > 14 ? 5 : ((vmax - vmin) > 8 ? 4 : 2);
  for (let tv = Math.ceil(vmin / step) * step; tv <= vmax; tv += step) {
    const yPx = B - (tv - vmin) / Math.max(1, vmax - vmin) * (B - T);
    parts.push(`<line x1="${L}" x2="${W - R}" y1="${yPx.toFixed(1)}" y2="${yPx.toFixed(1)}" stroke="${gridCol}" stroke-width="1.2"/>`);
    parts.push(`<text x="${L - 10}" y="${(yPx + 5).toFixed(1)}" text-anchor="end" fill="${axisCol}" font-size="17">${tv}°</text>`);
  }

  // min–max band over contiguous finite range
  const up = [], dn = [];
  for (let i = 0; i < ndays; i++) {
    if (!Number.isFinite(series.minBand[i]) || !Number.isFinite(series.maxBand[i])) break;
    up.push([xs[i], yy(series.maxBand[i])]);
    dn.push([xs[i], yy(series.minBand[i])]);
  }
  if (up.length >= 2) parts.push(`<path d="${polyBand(up, dn)}" fill="${bandFill}"/>`);

  // selected-day highlight column
  const sx = xs[sel];
  parts.push(`<rect x="${(sx - 11).toFixed(1)}" y="${T - 14}" width="22" height="${B - T + 14}" rx="11" fill="${light ? 'rgba(181,122,16,0.07)' : 'rgba(233,196,106,0.06)'}"/>`);

  // 12 model curves (straight segments — never overshoot true model values)
  const focus = state.ensFocus;
  series.rows.forEach((row, mi) => {
    const pts = [];
    row.values.forEach((v, i) => { if (Number.isFinite(v)) pts.push([xs[i], yy(v)]); });
    if (pts.length < 2) return;
    const d = polyPath(pts);
    const isFocus = focus && row.provider.id === focus;
    const dim = focus && !isFocus;
    parts.push(`<path d="${d}" fill="none" stroke="${isFocus ? (light ? '#4a2591' : '#d8c6ff') : tints[mi % 3]}" stroke-width="${isFocus ? 3 : 1.9}" opacity="${dim ? 0.1 : (isFocus ? 0.95 : 0.4)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  });

  // Variant A tributaries: model dots on selected day merge tangentially into the gold curve
  const last = sel === ndays - 1;
  const dir = last ? -1 : 1;
  const mergeX = Math.max(L + 16, Math.min(W - R - 10, sx + dir * 44));
  const consPts = [];
  series.consensus.forEach((v, i) => { if (Number.isFinite(v)) consPts.push([xs[i], yy(v), i]); });
  let goldYAtMerge = null;
  if (consPts.length >= 2) {
    const ci = consPts.findIndex((p) => p[2] === sel);
    if (ci >= 0 && ci < consPts.length - 1) {
      const p1 = consPts[ci], p2 = consPts[ci + 1];
      const fraction = (mergeX - p1[0]) / Math.max(1e-6, p2[0] - p1[0]);
      goldYAtMerge = p1[1] + (p2[1] - p1[1]) * Math.max(0, Math.min(1, fraction));
    } else if (ci >= 1) {
      const p0 = consPts[ci - 1], p1 = consPts[ci];
      const fraction = (mergeX - p1[0]) / Math.max(1e-6, p0[0] - p1[0]);
      goldYAtMerge = p1[1] + (p0[1] - p1[1]) * Math.max(0, Math.min(1, fraction));
    } else {
      goldYAtMerge = consPts[0][1];
    }
  }
  if (goldYAtMerge != null) {
    const pulls = [], dots = [];
    series.rows.forEach((row) => {
      const v = row.values[sel];
      if (!Number.isFinite(v)) return;
      const my = yy(v);
      const isFocus = focus && row.provider.id === focus;
      const dim = focus && !isFocus;
      const c1x = sx + dir * 34;
      pulls.push(`<path d="M${sx.toFixed(1)},${my.toFixed(1)} C${c1x.toFixed(1)},${my.toFixed(1)} ${(mergeX - dir * 28).toFixed(1)},${goldYAtMerge.toFixed(1)} ${mergeX.toFixed(1)},${goldYAtMerge.toFixed(1)}" fill="none" stroke="${isFocus ? gold : (light ? '#9a7ad8' : '#d8c6ff')}" stroke-width="${isFocus ? 2.4 : 1.5}" opacity="${dim ? 0.12 : (isFocus ? 0.9 : (light ? 0.5 : 0.55))}"/>`);
      dots.push(`<circle cx="${sx.toFixed(1)}" cy="${my.toFixed(1)}" r="${isFocus ? 6 : 4.8}" fill="${isFocus ? gold : (light ? '#7b5cd6' : '#b49cf5')}" stroke="${goldHalo}" stroke-width="1.6" opacity="${dim ? 0.25 : 1}"/>`);
    });
    parts.push(pulls.join('') + dots.join(''));
    parts.push(`<circle cx="${mergeX.toFixed(1)}" cy="${goldYAtMerge.toFixed(1)}" r="6" fill="${gold}"/>`);
  }

  // gold consensus curve (monotone — zero overshoot)
  const goldPts = consPts.map((p) => [p[0], p[1]]);
  if (goldPts.length >= 2) {
    const cd = monotonePath(goldPts);
    parts.push(`<path d="${cd}" fill="none" stroke="${gold}" stroke-width="14" opacity="${light ? 0.2 : 0.16}" stroke-linecap="round"/>`);
    parts.push(`<path d="${cd}" fill="none" stroke="${gold}" stroke-width="5.2" stroke-linecap="round"/>`);
  }
  const labelSize = ndays > 12 ? 17 : 21;
  consPts.forEach((p) => {
    const i = p[2];
    const r = i === sel ? 8.5 : 6.5;
    if (i === sel) parts.push(`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="15" fill="none" stroke="${gold}" stroke-width="1.6" opacity=".55"/>`);
    parts.push(`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${r}" fill="${gold}" stroke="${goldHalo}" stroke-width="2.5"/>`);
    parts.push(`<text x="${p[0].toFixed(1)}" y="${(p[1] - 18).toFixed(1)}" text-anchor="middle" fill="${goldLabel}" font-size="${labelSize}" font-weight="700" style="paint-order:stroke;stroke:${goldHalo};stroke-width:5px">${tNum(series.consensus[i])}°</text>`);
  });

  // header annotation
  const selAnalysis = state.analyses[sel];
  const tag = selAnalysis ? loc(specialDayTag(selAnalysis, state.analyses[sel - 1] || null)) : '';
  parts.push(`<text x="${sx.toFixed(1)}" y="30" text-anchor="middle" fill="${goldLabel}" font-size="21" font-weight="700">${monthDay(series.dates[sel])}${tag ? ` · ${tag}` : ''}</text>`);
  parts.push(`<text x="${sx.toFixed(1)}" y="54" text-anchor="middle" fill="${axisCol}" font-size="15" font-style="italic">${t('ens.tapDate')}</text>`);

  // x labels
  const skip = ndays > 12 ? 2 : 1;
  const today = localDate(new Date().toISOString(), state.location.timeZone);
  series.dates.forEach((date, i) => {
    if (i !== sel && i % skip !== 0 && i !== ndays - 1) return;
    const x = xs[i];
    const col = i === sel ? goldLabel : dateCol;
    const star = specialDayTag(state.analyses[i], state.analyses[i - 1] || null) ? ' ✦' : '';
    const label = date === today ? t('now.today') : fmtMD(date);
    parts.push(`<text x="${x.toFixed(1)}" y="${(B + 38).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="${ndays > 12 ? 16 : 18}" font-weight="${i === sel || date === today ? 700 : 400}">${label}${star}</text>`);
    parts.push(`<text x="${x.toFixed(1)}" y="${(B + 62).toFixed(1)}" text-anchor="middle" fill="${axisCol}" font-size="15">${weekdayShort(date)}</text>`);
  });

  const svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block;font-family:var(--serif)" role="img" aria-label="${escapeHtml(t('ens.aria', { n: series.rows.length }))}">${parts.join('')}</svg>`;
  holder.innerHTML = svg;
  const svgEl = holder.querySelector('svg');
  const pick = (event) => {
    const rect = svgEl.getBoundingClientRect();
    const cx = ((event.clientX - rect.left) / rect.width) * W;
    let best = 0, bestD = Infinity;
    xs.forEach((x, i) => { const d = Math.abs(x - cx); if (d < bestD) { bestD = d; best = i; } });
    if (best !== state.ensDay) {
      state.ensDay = best;
      renderEnsemble();
    }
  };
  svgEl.addEventListener('click', pick);
}

/* ---------------- Tab 5: Models ---------------- */

function renderModels() {
  const view = views.models;
  const live = state.modelsMode === 'live';
  const dayIndex = Math.min(state.selectedDay, 15);
  const analysis = state.analyses[dayIndex];
  let rowsHtml = '';
  let headHtml = '';
  let summary = '';
  let stepperMid = '';

  if (!live && analysis) {
    headHtml = `<span class="h-ag">${t('models.agency')}</span><span class="h-t">${t('models.hl')}</span><span class="h-r">${t('models.rain')}</span><span class="h-w">${t('models.weight')}</span>`;
    const total = analysis.entries.reduce((s, e) => s + e.adjustedWeight, 0) || 1;
    const sorted = [...analysis.entries].sort((a, b) => b.adjustedWeight - a.adjustedWeight);
    rowsHtml = sorted.map((e) => {
      const share = Math.round((e.adjustedWeight / total) * 100);
      const hiCol = e.day.high - analysis.high >= 3 ? 'var(--gold-label)' : 'var(--text)';
      return `<button type="button" class="s-row" data-src="${e.provider.id}">
        <span class="cc-tag">${escapeHtml(e.provider.countryCode || '—')}</span>
        <span class="s-name">${escapeHtml(tableName(e.provider))}</span>
        <span class="s-ic">${weatherIcon(e.day.weatherCode)}</span>
        <span class="s-temp" style="color:${hiCol}"><b>${tDisp(e.day.high)}</b><small>/${tDisp(e.day.low)}</small></span>
        <span class="s-rain">${e.day.precipitationProbability == null ? '—' : `${Math.round(e.day.precipitationProbability)}%`}</span>
        <span class="s-share"><i><em style="width:${Math.min(100, share * 3)}%"></em></i>${share}%</span>
      </button>`;
    }).join('');
    const highs = analysis.entries.map((e) => e.day.high);
    summary = `<span>${t('models.consensus')} <b>${tDisp(analysis.high)} / ${tDisp(analysis.low)}</b></span><span>${t('models.highRange')} <b>${tDisp(Math.min(...highs))}–${tDisp(Math.max(...highs))}</b></span><span class="ss-conf">${t('models.conf', { p: analysis.confidence })}</span>`;
    const tag = loc(specialDayTag(analysis, state.analyses[dayIndex - 1] || null));
    stepperMid = `<b>${monthDay(analysis.date)} · ${weekdayLong(analysis.date)}</b><span>${tag ? `${tag} · ` : ''}${t('models.dayOf', { n: dayIndex + 1 })}</span>`;
  } else {
    headHtml = `<span class="h-ag">${t('models.agency')}</span><span class="h-t">${t('models.temp')}</span><span class="h-r">${t('models.hum')}</span><span class="h-w">${t('models.wind')}</span>`;
    const obs = state.sources.filter((s) => s.current?.temperature != null);
    rowsHtml = obs.map((s) => {
      const provider = PROVIDERS.find((p) => p.id === s.providerId);
      const c = s.current;
      return `<button type="button" class="s-row" data-src="${s.providerId}">
        <span class="cc-tag">${escapeHtml(provider?.countryCode || '—')}</span>
        <span class="s-name">${escapeHtml(tableName(provider))}</span>
        <span class="s-ic">${weatherIcon(c.weatherCode)}</span>
        <span class="s-temp"><b>${tDisp(c.temperature)}</b><small>/${tDisp(c.apparentTemperature ?? c.temperature)}</small></span>
        <span class="s-rain">${c.humidity == null ? '—' : `${Math.round(c.humidity)}%`}</span>
        <span class="s-share">${c.windSpeed == null ? '—' : windDisplay(c.windSpeed, state.unit)}</span>
      </button>`;
    }).join('') || `<div class="s-row" style="color:var(--muted);font-size:12px">${t('models.noLive')}</div>`;
    const c = state.current;
    summary = c
      ? `<span>${t('models.consNow')} <b>${tDisp(c.temperature)}</b></span><span>${t('models.range')} <b>${tDisp(c.low)}–${tDisp(c.high)}</b></span><span class="ss-conf">${t('now.sources', { n: c.sourceCount })}</span>`
      : `<span>${t('models.noCons')}</span>`;
    stepperMid = `<b>${t('models.now', { time: escapeHtml(localTimeLabel(state.location.timeZone)) })}</b><span>${t('models.unblended')}</span>`;
  }

  view.innerHTML = `
    <div class="seg src-mode">
      <button type="button" data-mmode="forecast" class="${live ? '' : 'on'}">${t('models.forecast')}</button>
      <button type="button" data-mmode="live" class="${live ? 'on' : ''}">${t('models.live')}</button>
    </div>
    <div class="card date-stepper">
      <button class="step-arrow" id="models-prev" type="button" aria-label="${t('models.prev')}" ${live || dayIndex === 0 ? 'disabled' : ''}>‹</button>
      <div class="ds-mid">${stepperMid}</div>
      <button class="step-arrow" id="models-next" type="button" aria-label="${t('models.next')}" ${live || dayIndex >= 15 ? 'disabled' : ''}>›</button>
    </div>
    <div class="card sources-card">
      <div class="s-head">${headHtml}</div>
      <div class="s-rows">${rowsHtml}</div>
      <div class="s-summary">${summary}</div>
    </div>`;

  view.querySelectorAll('[data-mmode]').forEach((b) => b.addEventListener('click', () => {
    state.modelsMode = b.dataset.mmode;
    renderModels();
  }));
  el('models-prev').addEventListener('click', () => {
    state.selectedDay = Math.max(0, state.selectedDay - 1);
    state.fcSeg = state.selectedDay >= 8 ? 8 : 0;
    renderModels();
  });
  el('models-next').addEventListener('click', () => {
    state.selectedDay = Math.min(15, state.selectedDay + 1);
    state.fcSeg = state.selectedDay >= 8 ? 8 : 0;
    renderModels();
  });
  view.querySelectorAll('[data-src]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.src;
    if (!live && state.sources.find((s) => s.providerId === id && s.hourly?.length)) {
      state.hourSource = id;
      state.hourFocus = null;
      setTab('hourly');
      showToast(t('models.hourlyView', { src: tableName(PROVIDERS.find((p) => p.id === id)) }));
    } else {
      const provider = PROVIDERS.find((p) => p.id === id);
      if (provider?.docs) window.open(provider.docs, '_blank', 'noopener');
    }
  }));
}

/* ---------------- sheets, sidebar, search, favorites, widget ---------------- */

const SHEETS = ['location-sheet', 'method-sheet', 'share-sheet'];

function openSheet(id) {
  closeSidebar();
  closeSheets();
  el(id).hidden = false;
  if (id === 'location-sheet') {
    setTimeout(() => el('place-search')?.focus(), 60);
  }
  if (id === 'share-sheet') renderPosterPreview();
}
function closeSheets() {
  SHEETS.forEach((id) => { el(id).hidden = true; });
}
function anySheetOpen() {
  return SHEETS.some((id) => !el(id).hidden);
}

function sidebarOpen() { return !el('sidebar').hidden; }
function openSidebar() {
  const bridge = native();
  // Older app builds keep their native saved-places panel; newer ones feed the web sidebar.
  if (bridge && !bridge.getFavorites) { bridge.toggleFavorites(); return; }
  closeSheets();
  el('sidebar').hidden = false;
  renderSidebar();
}
function closeSidebar() { el('sidebar').hidden = true; }

function favoriteList() {
  const bridge = native();
  if (bridge?.getFavorites) {
    try {
      const list = JSON.parse(bridge.getFavorites() || '[]');
      if (Array.isArray(list)) return list;
    } catch { /* fall through to web list */ }
  }
  return state.webFavs;
}

function isCurrentSaved() { return isSavedPlace(state.location); }

function renderSidebar() {
  const saveBtn = el('sidebar-save');
  const saved = isCurrentSaved();
  saveBtn.classList.toggle('is-saved', saved);
  saveBtn.innerHTML = `${uiIcon(saved ? 'star_filled' : 'star')} ${saved ? t('sidebar.unsave') : t('sidebar.save')}`;
  saveBtn.disabled = !state.location;
  const list = el('sidebar-list');
  const favs = favoriteList();
  if (!favs.length) {
    list.innerHTML = `<p class="sb-empty">${t('sidebar.empty')}</p>`;
    return;
  }
  const cur = state.location;
  const lang = getLang();
  list.innerHTML = favs.map((f, i) => {
    const cached = state.placeCache[cacheKey(f)];
    const isCur = cur && Math.abs(f.latitude - cur.latitude) < 0.02 && Math.abs(f.longitude - cur.longitude) < 0.02;
    const fname = displayName(f, lang) || t('loc.selected');
    const sub = displayRegion(f, lang) || displayCountry(f, lang);
    const temp = cached && Number.isFinite(cached.temp) ? tDisp(cached.temp) : '';
    return `<div class="sb-item ${isCur ? 'on' : ''}">
      <button class="sb-open" type="button" data-sbopen="${i}">
        <span class="sb-ic">${cached ? weatherIcon(cached.code) : uiIcon('pin')}</span>
        <span class="sb-txt"><b>${escapeHtml(fname)}</b><small>${escapeHtml(sub || `${Number(f.latitude).toFixed(2)}, ${Number(f.longitude).toFixed(2)}`)}</small></span>
        ${temp ? `<span class="sb-temp">${temp}</span>` : ''}
        ${isCur ? `<span class="sb-tag">${t('sidebar.current')}</span>` : ''}
      </button>
      <button class="sb-del" type="button" data-sbdel="${i}" aria-label="${escapeHtml(t('sidebar.removeAria', { name: fname }))}">✕</button>
    </div>`;
  }).join('');
  // Legacy favourites saved before v1.5 carry no Chinese variants — enrich them
  // from the gazetteer in Chinese modes, then re-render once (idempotent).
  if (isZh()) {
    const missing = favs.filter((f) => !f.nameZh && !f.nameTw);
    if (missing.length) {
      Promise.all(missing.map((f) => enrichLocation(f, lang).catch(() => {}))).then(() => {
        if (!native()?.getFavorites) writeWebFavs();
        if (sidebarOpen()) renderSidebar();
      });
    }
  }
  list.querySelectorAll('[data-sbopen]').forEach((b) => b.addEventListener('click', () => {
    const place = favs[Number(b.dataset.sbopen)];
    closeSidebar();
    loadLocation(place);
  }));
  list.querySelectorAll('[data-sbdel]').forEach((b) => b.addEventListener('click', () => {
    const place = favs[Number(b.dataset.sbdel)];
    removeFavorite(place);
    renderSidebar();
    syncStarState();
  }));
}

function removeFavorite(place) {
  const bridge = native();
  if (bridge?.removeFavorite) {
    try { bridge.removeFavorite(place.latitude, place.longitude); } catch { /* optional */ }
  } else {
    const idx = state.webFavs.findIndex((f) => Math.abs(f.latitude - place.latitude) < 0.02 && Math.abs(f.longitude - place.longitude) < 0.02);
    if (idx >= 0) { state.webFavs.splice(idx, 1); writeWebFavs(); }
  }
  showToast(t('sidebar.removed', { name: displayName(place, getLang()) || t('loc.selected') }));
}

function isSavedPlace(loc) {
  if (!loc) return false;
  const bridge = native();
  if (bridge?.isFavorite) {
    try { return !!bridge.isFavorite(loc.latitude, loc.longitude); } catch { return false; }
  }
  return state.webFavs.some((f) => Math.abs(f.latitude - loc.latitude) < 0.02 && Math.abs(f.longitude - loc.longitude) < 0.02);
}

// Generic save/un-save used by both the top-bar star (current place) and the
// Global-view point card. Stores every language variant so favourites stay
// bilingual across language switches and on the native bridge.
function toggleSavePlace(loc) {
  if (!loc) { showToast(t('fav.notReady')); return; }
  const bridge = native();
  const lang = getLang();
  const name = displayName(loc, lang) || t('loc.selected');
  const region = displayRegion(loc, lang) || '';
  const country = displayCountry(loc, lang) || '';
  if (isSavedPlace(loc)) {
    removeFavorite(loc);
  } else if (bridge?.addFavorite) {
    try {
      bridge.addFavorite(JSON.stringify({
        id: loc.id || `${loc.latitude.toFixed(3)},${loc.longitude.toFixed(3)}`,
        name, region, country,
        nameEn: loc.nameEn || '', nameZh: loc.nameZh || '', nameTw: loc.nameTw || '',
        regionEn: loc.regionEn || '', regionZh: loc.regionZh || '', regionTw: loc.regionTw || '',
        countryEn: loc.countryEn || '', countryZh: loc.countryZh || '', countryTw: loc.countryTw || '',
        countryCode: loc.countryCode || '', latitude: loc.latitude, longitude: loc.longitude,
        timeZone: loc.timeZone || ''
      }));
      showToast(t('sidebar.saved', { name }));
    } catch { showToast(t('fav.notReady')); }
  } else {
    state.webFavs.unshift({ ...loc, name, region, country });
    writeWebFavs();
    showToast(t('sidebar.saved', { name }));
  }
  renderSidebar();
  syncStarState();
}

function toggleSaveCurrent() { toggleSavePlace(state.location); }

function syncStarState() {
  const btn = el('fav-toggle');
  const saved = isCurrentSaved();
  // v1.4: the star saves/un-saves the current place; the brand icon opens the sidebar.
  btn.classList.toggle('starred', saved);
  btn.innerHTML = uiIcon(saved ? 'star_filled' : 'star');
  const label = saved ? t('sidebar.unsave') : t('sidebar.save');
  btn.setAttribute('aria-label', label);
  btn.title = label;
}

function pinWidget() {
  const bridge = native();
  if (bridge?.requestPinWidget) {
    bridge.requestPinWidget();
    showToast(t('widget.confirm'));
    closeSheets();
    return;
  }
  el('widget-help-text').textContent = t('widget.helpWeb');
  showToast(t('widget.openApp'));
}

function pushWidgetSnapshot() {
  const bridge = native();
  if (!bridge?.onWidgetData || !state.location || !state.analyses.length) return;
  try {
    const snapshot = buildWidgetSnapshot({
      location: state.location,
      current: state.current,
      analyses: state.analyses,
      sources: state.sources,
      openMeteoProviders: OPEN_METEO_MODELS,
      unit: state.unit,
      dark: document.documentElement.dataset.theme !== 'light'
    });
    if (!snapshot) return;
    const wlang = getLang();
    snapshot.name = displayName(state.location, wlang) || snapshot.name;
    snapshot.region = displayRegion(state.location, wlang) || '';
    snapshot.country = displayCountry(state.location, wlang) || '';
    snapshot.countryCode = state.location.countryCode || '';
    snapshot.latitude = state.location.latitude;
    snapshot.longitude = state.location.longitude;
    snapshot.timeZone = state.location.timeZone || 'UTC';
    snapshot.lang = wlang;
    if (isZh()) {
      snapshot.cond = loc(snapshot.cond);
      snapshot.agree = loc(snapshot.agree);
      snapshot.days = snapshot.days.map((d, i) => ({ ...d, label: i === 0 ? t('now.today') : weekdayShort(state.analyses[i].date) }));
    }
    const json = JSON.stringify(snapshot);
    if (json === state.lastWidgetPush) return;
    state.lastWidgetPush = json;
    bridge.onWidgetData(json);
    bridge.onLocationChanged?.(JSON.stringify({
      name: displayName(state.location, wlang), region: displayRegion(state.location, wlang) || '',
      country: displayCountry(state.location, wlang) || '',
      latitude: state.location.latitude, longitude: state.location.longitude,
      timeZone: state.location.timeZone || 'UTC', unit: state.unit,
      lang: wlang,
      dark: document.documentElement.dataset.theme !== 'light'
    }));
  } catch { /* widget sync is best-effort */ }
}

function renderProviderList() {
  el('provider-list').innerHTML = PROVIDERS
    .filter((p) => p.kind === 'open-meteo' || appliesTo(p, state.location || DEFAULT_LOCATION))
    .map((p) => `<div class="provider-item"><a href="${escapeHtml(p.docs)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.name)} ↗</a><span>${escapeHtml(t('method.horizon', { cc: p.countryCode, d: p.horizonDays }))}</span></div>`)
    .join('');
}

function renderCalibrationText() {
  const c = state.calibration;
  el('calibration-explanation').textContent = c?.verified
    ? t('method.p3verified', { n: c.sampleCount })
    : t('method.p3idle');
}

/* ---------------- share posters ---------------- */

function posterData() {
  const kind = state.shareKind;
  const { points, source } = hourlyPoints();
  const series = kind === 'forecast'
    ? buildModelSeries(OPEN_METEO_MODELS, state.sources, state.analyses, 7, 'high')
    : null;
  return {
    kind,
    location: state.location,
    unit: state.unit,
    current: state.current,
    today: state.analyses[0],
    analyses: state.analyses,
    sources: state.sources,
    hourlyPoints: points,
    hourlySourceName: source ? tableName(PROVIDERS.find((p) => p.id === source.providerId)) : '',
    series
  };
}

async function renderPosterPreview() {
  if (!state.sources.length || !state.location) { showToast(t('share.noData')); return; }
  const token = ++state.posterToken;
  const loading = el('poster-loading');
  loading.hidden = false;
  el('share-desc').textContent = t(state.shareKind === 'forecast' ? 'share.forecastDesc' : 'share.todayDesc');
  document.querySelectorAll('[data-share]').forEach((b) => b.classList.toggle('on', b.dataset.share === state.shareKind));
  try {
    const canvas = el('poster-canvas');
    await renderPoster(canvas, posterData());
    if (token !== state.posterToken) return;
    loading.hidden = true;
  } catch (error) {
    if (token !== state.posterToken) return;
    loading.hidden = true;
    showToast(t('share.failed'));
  }
}

async function posterFile() {
  const canvas = el('poster-canvas');
  const data = posterData();
  const blob = await posterBlob(canvas);
  return { blob, filename: posterFilename(data), data };
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function sharePoster() {
  if (!state.sources.length) { showToast(t('share.noData')); return; }
  try {
    const { blob, filename } = await posterFile();
    const bridge = native();
    if (bridge?.sharePoster) {
      const dataUrl = await blobToDataUrl(blob);
      bridge.sharePoster(dataUrl, filename);
      return;
    }
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: t('poster.brand'), text: t('poster.site') });
      showToast(t('share.shared'));
      return;
    }
    downloadBlob(blob, filename);
    showToast(t('share.downloaded'));
  } catch (error) {
    if (error?.name === 'AbortError') return;
    showToast(t('share.failed'));
  }
}

async function savePoster() {
  if (!state.sources.length) { showToast(t('share.noData')); return; }
  try {
    const { blob, filename } = await posterFile();
    const bridge = native();
    if (bridge?.savePoster) {
      const dataUrl = await blobToDataUrl(blob);
      bridge.savePoster(dataUrl, filename);
      return;
    }
    downloadBlob(blob, filename);
    showToast(t('share.downloaded'));
  } catch {
    showToast(t('share.failed'));
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

/* ---------------- events ---------------- */

function bindEvents() {
  document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  el('theme-toggle').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
  el('refresh-button').addEventListener('click', refresh);
  el('fav-toggle').addEventListener('click', toggleSaveCurrent);
  el('share-button').addEventListener('click', () => openSheet('share-sheet'));
  el('widget-button').addEventListener('click', () => {
    openSheet('location-sheet');
    el('widget-card').scrollIntoView({ block: 'nearest' });
  });
  el('widget-pin-btn').addEventListener('click', pinWidget);
  el('city-open').addEventListener('click', () => openSheet('location-sheet'));
  // v1.4: the brand icon (top-left) is the sidebar trigger.
  el('brand-home').addEventListener('click', () => { sidebarOpen() ? closeSidebar() : openSidebar(); });
  el('locate-button').addEventListener('click', locateMe);
  el('sheet-locate').addEventListener('click', async () => { closeSheets(); await locateMe(); });
  el('sheet-favorites').addEventListener('click', () => openSidebar());
  el('method-open').addEventListener('click', () => openSheet('method-sheet'));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeSheets));
  document.querySelectorAll('.sheet-backdrop').forEach((bd) => bd.addEventListener('click', (e) => {
    if (e.target === bd) closeSheets();
  }));
  document.querySelectorAll('[data-unit]').forEach((b) => b.addEventListener('click', () => {
    state.unit = b.dataset.unit;
    writeSetting('wx-unit', state.unit);
    renderUnitButtons();
    renderActive();
    if (sidebarOpen()) renderSidebar();
    if (!el('share-sheet').hidden) renderPosterPreview();
    pushWidgetSnapshot();
  }));
  document.querySelectorAll('[data-setlang]').forEach((b) => b.addEventListener('click', () => switchLang(b.dataset.setlang)));

  // Sidebar
  el('sidebar-close').addEventListener('click', () => { closeSidebar(); syncStarState(); });
  el('sidebar').addEventListener('click', (e) => { if (e.target === el('sidebar')) { closeSidebar(); syncStarState(); } });
  el('sidebar-save').addEventListener('click', toggleSaveCurrent);
  el('sidebar-locate').addEventListener('click', async () => { closeSidebar(); syncStarState(); await locateMe(); });
  el('sidebar-search').addEventListener('click', () => { closeSidebar(); syncStarState(); openSheet('location-sheet'); });

  // Share sheet
  document.querySelectorAll('[data-share]').forEach((b) => b.addEventListener('click', () => {
    state.shareKind = b.dataset.share;
    renderPosterPreview();
  }));
  el('poster-share-btn').addEventListener('click', sharePoster);
  el('poster-save-btn').addEventListener('click', savePoster);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (sidebarOpen()) { closeSidebar(); syncStarState(); }
      else if (anySheetOpen()) closeSheets();
    }
  });

  let searchTimer = null;
  let searchController = null;
  let results = [];
  const input = el('place-search');
  const box = el('search-results');
  input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchController?.abort();
    const q = input.value.trim();
    if (q.length < 2) { box.hidden = true; return; }
    searchTimer = setTimeout(async () => {
      searchController = new AbortController();
      box.hidden = false;
      box.innerHTML = `<p class="search-empty">${t('search.searching')}</p>`;
      try {
        results = await searchPlaces(q, searchController.signal, getLang());
        box.innerHTML = results.length
          ? results.map((p, i) => `<button class="search-result" type="button" data-r="${i}">${uiIcon('pin')}<span><strong>${escapeHtml(displayName(p, getLang()))}</strong><small>${escapeHtml(displayRegion(p, getLang()) || displayCountry(p, getLang()))}</small></span><em>${escapeHtml(p.countryCode)}</em></button>`).join('')
          : `<p class="search-empty">${t('search.none')}</p>`;
        box.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
          const place = results[Number(b.dataset.r)];
          closeSheets();
          input.value = '';
          box.hidden = true;
          loadLocation(place);
        }));
      } catch (e) {
        if (e.name !== 'AbortError') box.innerHTML = `<p class="search-empty">${t('search.unavailable')}</p>`;
      }
    }, 260);
  });
  el('search-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    try {
      const r = await searchPlaces(q, null, getLang());
      if (r[0]) { closeSheets(); input.value = ''; box.hidden = true; loadLocation(r[0]); }
      else showNotice(t('search.noMatch', { q }), 'error');
    } catch { showNotice(t('search.unavailableShort'), 'error'); }
  });

  // Native saved-places changes re-tint the web star button and refresh the sidebar.
  globalThis.__wxSyncStar = () => { syncStarState(); if (sidebarOpen()) renderSidebar(); };

  // Native back handling (Android). Returning true keeps the app open.
  globalThis.__wxHandleBack = () => {
    if (sidebarOpen()) { closeSidebar(); syncStarState(); return true; }
    if (anySheetOpen()) { closeSheets(); return true; }
    if (state.tab !== 'now') { setTab('now'); return true; }
    return false;
  };

  // v1.5 Global view: wire the point card to the app's location + favourites flow.
  setGlobalHooks({
    onSelectLocation: (locn) => { setTab('now'); loadLocation(locn); },
    onToggleSave: (locn) => toggleSavePlace(locn),
    isSaved: (locn) => isSavedPlace(locn)
  });
  globalThis.addEventListener('resize', () => { if (state.tab === 'global') resizeGlobal(); });
  globalThis.addEventListener('orientationchange', () => { if (state.tab === 'global') setTimeout(resizeGlobal, 220); });
}

async function locateMe() {
  const btn = el('locate-button');
  btn.disabled = true;
  try {
    const coordinates = await browserLocation();
    let location;
    try { location = await reversePlace(coordinates.latitude, coordinates.longitude, getLang()); }
    catch { location = { ...coordinates, id: 'current', name: t('loading.your'), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }; }
    await loadLocation(location);
  } catch (error) {
    showNotice(error.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

initialise().catch((error) => {
  setLoading(true, t('loading.wrong'), error.message, () => location.reload());
});