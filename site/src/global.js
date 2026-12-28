// global.js — v1.5 Global view (6th tab). An interactive Leaflet world map with
// NASA GIBS true-colour cloud imagery, animated RainViewer precipitation radar,
// live Open-Meteo city temperatures, theme-following Esri basemaps and tap-to-
// inspect point selection. Works on the website and inside the Android WebView.
//
// Leaflet is injected lazily so the default Now tab never pays for it. Every
// remote layer degrades gracefully: if clouds/radar/temps fail, the basemap and
// point selection still work. Chrome 91-safe (no Array.at / structuredClone).
import { t, loc, getLang, isZh } from './i18n.js?v=1.5.0';
import { descriptionForCode, celsiusToDisplay } from './core.js';
import { weatherIcon, uiIcon } from './icons.js?v=1.5.0';
import { ensurePlaces, majorCities, displayName, displayRegion, makePlace, gazetteerByCoords } from './places.js';
import { reversePlace, browserLocation } from './geocoding.js';

const STORE_KEY = 'wx-global-v1';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const CLOUD_LAYER = 'VIIRS_NOAA21_CorrectedReflectance_TrueColor';
const RAINVIEWER_API = 'https://api.rainviewer.com/public/weather-maps.json';
const TEMP_TTL = 30 * 60 * 1000;

let hooks = { onSelectLocation: () => {}, onToggleSave: () => {}, isSaved: () => false };
let L = null;
let leafletPromise = null;
let map = null;
let container = null;
let initialized = false;
let initFailed = false;

let baseLayer = null;
let labelLayer = null;
let cloudLayer = null;
let cloudDate = null;
let cloudProbePromise = null;
let radarLayers = [];
let radarFrames = [];
let radarHost = '';
let radarIndex = 0;
let radarTimer = null;
let radarPlaying = false;
let radarSpeed = 1;
let radarAvailable = false;
let tempMarkers = [];
let tempData = null;       // { savedAt, points:[{lat,lon,temp,code,feels,humidity,wind}] }
let tempPromise = null;
let selected = null;       // { loc, current }
let lastLang = null;
let lastUnit = null;
let lastTheme = null;
let cloudOpacity = 0.85;
let layers = { cloud: true, rain: false, temp: true, sat: false, labels: true };
let viewState = { center: [22, 8], zoom: 2 };

export function setGlobalHooks(h) { hooks = { ...hooks, ...h }; }

function readStore() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(STORE_KEY) || 'null');
    if (raw) {
      if (Array.isArray(raw.center)) viewState.center = raw.center;
      if (Number.isFinite(raw.zoom)) viewState.zoom = raw.zoom;
      if (raw.layers) layers = { ...layers, ...raw.layers };
      if (Number.isFinite(raw.cloudOpacity)) cloudOpacity = raw.cloudOpacity;
    }
  } catch { /* defaults */ }
}
function writeStore() {
  try {
    if (map) { const c = map.getCenter(); viewState = { center: [c.lat, c.lng], zoom: map.getZoom() }; }
    globalThis.localStorage?.setItem(STORE_KEY, JSON.stringify({ ...viewState, layers, cloudOpacity }));
  } catch { /* optional */ }
}

function ensureLeaflet() {
  if (L) return Promise.resolve(L);
  if (leafletPromise) return leafletPromise;
  leafletPromise = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'vendor/leaflet/dist/leaflet.css?v=1.5.0';
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.src = 'vendor/leaflet/dist/leaflet.js?v=1.5.0';
    script.onload = () => { L = globalThis.L; resolve(L); };
    script.onerror = () => { leafletPromise = null; reject(new Error('leaflet')); };
    document.head.appendChild(script);
  });
  return leafletPromise;
}

function theme() { return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'; }
function unit() { return globalThis.localStorage?.getItem('wx-unit') || 'C'; }
function dispTemp(c) { return Number.isFinite(c) ? `${Math.round(celsiusToDisplay(c, unit()))}°` : '—'; }

/* ---------------- basemaps ---------------- */

function baseUrl(kind) {
  if (kind === 'sat') return `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`;
  return `${ESRI}/Canvas/World_${kind === 'light' ? 'Light' : 'Dark'}_Gray_Base/MapServer/tile/{z}/{y}/{x}`;
}
function labelUrl(kind) {
  if (kind === 'sat') return `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`;
  return `${ESRI}/Canvas/World_${kind === 'light' ? 'Light' : 'Dark'}_Gray_Reference/MapServer/tile/{z}/{y}/{x}`;
}
const ESRI_ATTR = 'Tiles &copy; Esri — Source: Esri, Garmin, USGS, NPS';

function applyBase() {
  if (!map) return;
  const kind = layers.sat ? 'sat' : theme();
  if (baseLayer) map.removeLayer(baseLayer);
  baseLayer = L.tileLayer(baseUrl(kind), {
    maxZoom: 18, maxNativeZoom: kind === 'sat' ? 18 : 16, attribution: ESRI_ATTR,
    className: 'wx-base-tiles', crossOrigin: true
  }).addTo(map);
  baseLayer.setZIndex(1);
  if (labelLayer) { map.removeLayer(labelLayer); labelLayer = null; }
  if (layers.labels) {
    labelLayer = L.tileLayer(labelUrl(kind), {
      maxZoom: 18, maxNativeZoom: kind === 'sat' ? 16 : 16, attribution: ESRI_ATTR,
      className: 'wx-label-tiles', crossOrigin: true, opacity: kind === 'sat' ? 0.9 : 1
    }).addTo(map);
    labelLayer.setZIndex(4);
  }
}

/* ---------------- cloud imagery (NASA GIBS) ---------------- */

function isoDate(d) { return d.toISOString().slice(0, 10); }
function cloudUrl(date) {
  return `${GIBS}/${CLOUD_LAYER}/default/${date}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
}
async function probeCloudDate() {
  if (cloudDate) return cloudDate;
  if (cloudProbePromise) return cloudProbePromise;
  cloudProbePromise = (async () => {
    const now = new Date();
    for (let back = 0; back <= 4; back += 1) {
      const d = new Date(now.getTime() - back * 86400000);
      const date = isoDate(d);
      const probe = `${GIBS}/${CLOUD_LAYER}/default/${date}/GoogleMapsCompatible_Level9/2/1/2.jpg`;
      try {
        const res = await fetch(probe, { method: 'GET', cache: 'force-cache' });
        if (res.ok) { cloudDate = date; return date; }
      } catch { /* try previous day */ }
    }
    return null;
  })();
  const date = await cloudProbePromise;
  cloudProbePromise = null;
  return date;
}
async function applyCloud() {
  if (!map) return;
  if (cloudLayer) { map.removeLayer(cloudLayer); cloudLayer = null; }
  if (!layers.cloud) { setChipState('cloud', layers.cloud, true); return; }
  const date = await probeCloudDate();
  if (!date) { layers.cloud = false; setChipState('cloud', false, false); note(t('global.cloudNA')); return; }
  cloudLayer = L.tileLayer(cloudUrl(date), {
    maxZoom: 18, maxNativeZoom: 8, opacity: cloudOpacity, attribution: 'Imagery &copy; NASA GIBS / NOAA VIIRS',
    className: 'wx-cloud-tiles', crossOrigin: true, bounds: [[-85, -180], [85, 180]]
  }).addTo(map);
  cloudLayer.setZIndex(2);
  setChipState('cloud', true, true);
}

/* ---------------- precipitation radar (RainViewer) ---------------- */

async function loadRadar() {
  try {
    const res = await fetch(RAINVIEWER_API, { cache: 'no-store' });
    if (!res.ok) throw new Error('rainviewer');
    const data = await res.json();
    radarHost = data.host || 'https://tilecache.rainviewer.com';
    radarFrames = (data.radar?.past || []).slice(-13);
    radarAvailable = radarFrames.length > 0;
  } catch {
    radarAvailable = false;
    radarFrames = [];
  }
  if (!radarAvailable) { layers.rain = false; setChipState('rain', false, false); note(t('global.rainNA')); }
  buildRadarLayers();
  syncTimeline();
}
function radarUrl(frame) {
  return `${radarHost}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
}
function buildRadarLayers() {
  if (!map) return;
  radarLayers.forEach((l) => map.removeLayer(l));
  radarLayers = radarFrames.map((f) => L.tileLayer(radarUrl(f), {
    maxZoom: 18, maxNativeZoom: 12, opacity: 0.8, attribution: 'Radar &copy; RainViewer',
    className: 'wx-radar-tiles', crossOrigin: true
  }));
  radarLayers.forEach((l) => l.setZIndex(3));
  radarIndex = Math.max(0, radarFrames.length - 1);
  if (layers.rain && radarAvailable) showRadarFrame(radarIndex);
}
function showRadarFrame(i) {
  if (!map || !radarLayers.length) return;
  radarLayers.forEach((l, idx) => { if (idx === i) { if (!map.hasLayer(l)) l.addTo(map); } else if (map.hasLayer(l)) map.removeLayer(l); });
  radarIndex = i;
  syncTimeline();
}
function startRadar() {
  if (!radarAvailable || radarLayers.length < 2) return;
  stopRadar();
  radarPlaying = true;
  const step = () => {
    showRadarFrame((radarIndex + 1) % radarLayers.length);
    radarTimer = setTimeout(step, 700 / radarSpeed);
  };
  radarTimer = setTimeout(step, 700 / radarSpeed);
  syncTimeline();
}
function stopRadar() {
  radarPlaying = false;
  if (radarTimer) { clearTimeout(radarTimer); radarTimer = null; }
  syncTimeline();
}
export function suspendGlobal() { stopRadar(); }

/* ---------------- city temperatures (Open-Meteo multi-point) ---------------- */

async function loadTemps() {
  if (tempData && Date.now() - tempData.savedAt < TEMP_TTL) return tempData;
  if (tempPromise) return tempPromise;
  tempPromise = (async () => {
    await ensurePlaces();
    const cities = majorCities();
    if (!cities.length) return null;
    const lat = cities.map((c) => c.lat.toFixed(3)).join(',');
    const lon = cities.map((c) => c.lon.toFixed(3)).join(',');
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}`
      + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto';
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('temps');
      const data = await res.json();
      const arr = Array.isArray(data) ? data : [data];
      const points = cities.map((c, i) => {
        const cur = arr[i]?.current || {};
        return {
          city: c, lat: c.lat, lon: c.lon,
          temp: cur.temperature_2m, code: cur.weather_code ?? 3,
          feels: cur.apparent_temperature, humidity: cur.relative_humidity_2m,
          wind: cur.wind_speed_10m, tz: arr[i]?.timezone || c.tz
        };
      }).filter((p) => Number.isFinite(p.temp));
      tempData = { savedAt: Date.now(), points };
      return tempData;
    } catch {
      return null;
    } finally {
      tempPromise = null;
    }
  })();
  return tempPromise;
}

function markerHtml(p) {
  // p.city is a raw gazetteer entry ({en, zh, tw}), not a makePlace location,
  // so pick its native variant directly rather than displayName (which reads
  // nameZh/nameTw flat fields that gazetteer entries do not carry).
  const lang = getLang();
  const c = p.city;
  const name = lang === 'zh' ? (c.zh || c.tw || c.en) : lang === 'tw' ? (c.tw || c.zh || c.en) : (c.en || c.zh || c.tw);
  const temp = dispTemp(p.temp);
  return `<div class="wx-temp-marker" title="${escapeAttr(name)}">
    <span class="wtm-t">${temp}</span><span class="wtm-n">${escapeHtml(name)}</span>
  </div>`;
}
function escapeAttr(s) { return String(s).replace(/"/g, '&quot;'); }
function escapeHtml(s) { return String(s).replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]); }

async function applyMarkers() {
  if (!map) return;
  tempMarkers.forEach((m) => map.removeLayer(m));
  tempMarkers = [];
  if (!layers.temp) { setChipState('temp', false, true); return; }
  const data = await loadTemps();
  if (!data || !data.points.length) { layers.temp = false; setChipState('temp', false, false); note(t('global.tempNA')); return; }
  for (const p of data.points) {
    const icon = L.divIcon({ className: 'wx-temp-divicon', html: markerHtml(p), iconSize: null, iconAnchor: [22, 14] });
    const m = L.marker([p.lat, p.lon], { icon, keyboard: false, riseOnHover: true }).addTo(map);
    m.setZIndexOffset(600);
    m.on('click', (e) => { L.DomEvent.stopPropagation(e); selectCity(p); });
    tempMarkers.push(m);
  }
  setChipState('temp', true, true);
}
function refreshMarkerText() {
  if (!tempData) return;
  tempMarkers.forEach((m, i) => {
    const p = tempData.points[i];
    if (p) m.setIcon(L.divIcon({ className: 'wx-temp-divicon', html: markerHtml(p), iconSize: null, iconAnchor: [22, 14] }));
  });
}

/* ---------------- point selection ---------------- */

async function fetchPointCurrent(lat, lon) {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`
    + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto';
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const cur = data.current || {};
    return { temp: cur.temperature_2m, code: cur.weather_code ?? 3, feels: cur.apparent_temperature, humidity: cur.relative_humidity_2m, wind: cur.wind_speed_10m, tz: data.timezone || 'UTC' };
  } catch { return null; }
}

async function selectCity(p) {
  const loc = makePlace({
    id: `gaz-${p.city.cc}-${p.lat}-${p.lon}`,
    enName: p.city.en, zhName: p.city.zh, twName: p.city.tw,
    adminEn: p.city.adminEn, adminZh: p.city.adminZh, adminTw: p.city.adminTw,
    countryEn: p.city.countryEn, countryZh: p.city.countryZh, countryTw: p.city.countryTw,
    cc: p.city.cc, lat: p.lat, lon: p.lon, tz: p.tz
  }, getLang());
  selected = { loc, current: { temp: p.temp, code: p.code, feels: p.feels, humidity: p.humidity, wind: p.wind, tz: p.tz } };
  showCard();
}

async function selectPoint(lat, lon) {
  showCardLoading(lat, lon);
  let locn = null;
  try { locn = await reversePlace(lat, lon, getLang()); } catch { /* fall back to coords */ }
  if (!locn) {
    locn = makePlace({ id: `geo-${lat.toFixed(3)},${lon.toFixed(3)}`, enName: '', lat, lon, tz: 'UTC' }, getLang());
    locn.nameEn = locn.nameZh = locn.nameTw = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    locn.name = locn.nameEn;
  }
  const current = await fetchPointCurrent(lat, lon);
  selected = { loc: locn, current };
  showCard();
}

function cardEl() { return document.getElementById('global-card'); }
function showCardLoading(lat, lon) {
  const card = cardEl();
  if (!card) return;
  card.hidden = false;
  card.innerHTML = `<div class="gc-loading"><span class="gc-spin"></span>${t('global.loading')}</div>`;
}
function showCard() {
  const card = cardEl();
  if (!card || !selected) return;
  const { loc: locn, current } = selected;
  const lang = getLang();
  const name = displayName(locn, lang) || t('global.point');
  const region = displayRegion(locn, lang);
  const saved = hooks.isSaved(locn);
  const hasData = current && Number.isFinite(current.temp);
  const cond = hasData ? loc(descriptionForCode(current.code)) : t('global.noData');
  const updated = hasData ? new Date().toLocaleTimeString(lang === 'zh' ? 'zh-CN' : lang === 'tw' ? 'zh-TW' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  card.hidden = false;
  card.innerHTML = `
    <button class="gc-close" type="button" aria-label="${t('global.close')}">${uiIcon('close')}</button>
    <div class="gc-head">
      <div class="gc-ic">${hasData ? weatherIcon(current.code) : uiIcon('pin')}</div>
      <div class="gc-titles">
        <b class="gc-name">${escapeHtml(name)}</b>
        <small class="gc-region">${escapeHtml(region || `${locn.latitude.toFixed(2)}, ${locn.longitude.toFixed(2)}`)}</small>
      </div>
      ${hasData ? `<div class="gc-temp">${dispTemp(current.temp)}</div>` : ''}
    </div>
    <div class="gc-cond">${escapeHtml(cond)}</div>
    ${hasData ? `<div class="gc-stats">
      <span>${t('global.feels')} <b>${dispTemp(current.feels)}</b></span>
      <span>${t('global.wind')} <b>${Number.isFinite(current.wind) ? Math.round(current.wind) + ' km/h' : '—'}</b></span>
      <span>${t('global.humidity')} <b>${Number.isFinite(current.humidity) ? Math.round(current.humidity) + '%' : '—'}</b></span>
    </div>` : ''}
    <div class="gc-actions">
      <button class="primary-btn gc-view" type="button">${t('global.viewWeather')}</button>
      <button class="sheet-btn gc-save ${saved ? 'is-saved' : ''}" type="button">${uiIcon(saved ? 'star_filled' : 'star')} ${saved ? t('global.saved') : t('global.save')}</button>
    </div>
    ${updated ? `<div class="gc-updated">${t('global.updated')} ${updated}</div>` : ''}`;
  card.querySelector('.gc-close').addEventListener('click', hideCard);
  card.querySelector('.gc-view').addEventListener('click', () => { const s = selected; hideCard(); if (s) hooks.onSelectLocation(s.loc); });
  card.querySelector('.gc-save').addEventListener('click', () => {
    if (!selected) return;
    hooks.onToggleSave(selected.loc);
    showCard();
  });
}
function hideCard() {
  const card = cardEl();
  if (card) { card.hidden = true; card.innerHTML = ''; }
  selected = null;
}

/* ---------------- chips / timeline / status ---------------- */

function chipDefs() {
  return [
    { key: 'cloud', icon: 'cloud', label: t('global.cloud') },
    { key: 'rain', icon: 'rain', label: t('global.rain') },
    { key: 'temp', icon: 'gauge', label: t('global.temp') },
    { key: 'sat', icon: 'eye', label: t('global.sat') },
    { key: 'labels', icon: 'pin', label: t('global.labels') }
  ];
}
function renderChips() {
  const host = document.getElementById('global-chips');
  if (!host) return;
  host.innerHTML = chipDefs().map((c) =>
    `<button class="gchip ${layers[c.key] ? 'on' : ''}" type="button" data-layer="${c.key}" aria-pressed="${layers[c.key]}">${uiIcon(c.icon)}<span>${c.label}</span></button>`
  ).join('');
  host.querySelectorAll('[data-layer]').forEach((b) => b.addEventListener('click', () => toggleLayer(b.dataset.layer)));
  // Restore disabled states for unavailable layers.
  setChipState('cloud', layers.cloud, !!cloudDate || layers.cloud);
  setChipState('rain', layers.rain, radarAvailable);
  setChipState('temp', layers.temp, !!tempData || layers.temp);
}
function setChipState(key, on, available) {
  const b = document.querySelector(`#global-chips [data-layer="${key}"]`);
  if (!b) return;
  b.classList.toggle('on', !!on);
  b.setAttribute('aria-pressed', String(!!on));
  b.classList.toggle('na', !available);
  b.disabled = !available && !on;
}
function toggleLayer(key) {
  if (key === 'cloud' && !cloudDate && !layers.cloud) { note(t('global.cloudNA')); return; }
  if (key === 'rain' && !radarAvailable) { note(t('global.rainNA')); return; }
  if (key === 'temp' && !tempData && !layers.temp) { note(t('global.tempNA')); return; }
  layers[key] = !layers[key];
  writeStore();
  if (key === 'cloud') applyCloud();
  else if (key === 'rain') { if (layers.rain) { showRadarFrame(radarIndex); startRadar(); } else stopRadar(); syncTimeline(); }
  else if (key === 'temp') applyMarkers();
  else if (key === 'sat' || key === 'labels') applyBase();
  renderChips();
  syncControlBar();
}

function syncTimeline() {
  const tl = document.getElementById('global-timeline');
  if (!tl) return;
  const show = layers.rain && radarAvailable && radarFrames.length > 1;
  tl.hidden = !show;
  if (!show) return;
  const frame = radarFrames[radarIndex];
  const time = frame ? new Date(frame.time * 1000).toLocaleTimeString(getLang() === 'zh' ? 'zh-CN' : getLang() === 'tw' ? 'zh-TW' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
  tl.innerHTML = `
    <button class="gt-play" type="button" aria-label="${radarPlaying ? t('global.pause') : t('global.play')}">${radarPlaying ? '❚❚' : '▶'}</button>
    <input class="gt-slider" type="range" min="0" max="${radarFrames.length - 1}" value="${radarIndex}" step="1" aria-label="${t('global.radarTime')}">
    <span class="gt-time">${time}</span>
    <select class="gt-speed" aria-label="${t('global.speed')}">
      <option value="0.5" ${radarSpeed === 0.5 ? 'selected' : ''}>0.5×</option>
      <option value="1" ${radarSpeed === 1 ? 'selected' : ''}>1×</option>
      <option value="2" ${radarSpeed === 2 ? 'selected' : ''}>2×</option>
    </select>`;
  tl.querySelector('.gt-play').addEventListener('click', () => { radarPlaying ? stopRadar() : startRadar(); });
  tl.querySelector('.gt-slider').addEventListener('input', (e) => { stopRadar(); showRadarFrame(Number(e.target.value)); });
  tl.querySelector('.gt-speed').addEventListener('change', (e) => { radarSpeed = Number(e.target.value); if (radarPlaying) startRadar(); });
}

function syncControlBar() {
  const bar = document.getElementById('global-controlbar');
  if (!bar) return;
  // The radar timeline and the control bar share the same bottom dock, so they
  // must be mutually exclusive: while radar is active the timeline owns the dock.
  if (layers.rain) { bar.hidden = true; return; }
  bar.hidden = false;
  // Cloud opacity slider when clouds are on; otherwise a tap hint.
  if (layers.cloud && cloudDate) {
    bar.innerHTML = `<label class="gcb-label">${t('global.opacity')}</label>
      <input class="gcb-slider" type="range" min="0.2" max="1" step="0.05" value="${cloudOpacity}" aria-label="${t('global.opacity')}">
      <span class="gcb-val">${Math.round(cloudOpacity * 100)}%</span>`;
    bar.querySelector('.gcb-slider').addEventListener('input', (e) => {
      cloudOpacity = Number(e.target.value);
      if (cloudLayer) cloudLayer.setOpacity(cloudOpacity);
      bar.querySelector('.gcb-val').textContent = `${Math.round(cloudOpacity * 100)}%`;
      writeStore();
    });
  } else {
    bar.innerHTML = `<span class="gcb-hint">${uiIcon('info')} ${t('global.tapHint')}</span>`;
  }
}

let noteTimer = null;
function note(msg) {
  const s = document.getElementById('global-status');
  if (!s || !msg) return;
  s.textContent = msg;
  s.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { s.hidden = true; }, 4200);
}

function renderTools() {
  const tools = document.getElementById('global-tools');
  if (!tools) return;
  tools.innerHTML = `
    <button class="gtool" type="button" data-tool="reset" title="${t('global.reset')}" aria-label="${t('global.reset')}">${uiIcon('refresh')}</button>
    <button class="gtool" type="button" data-tool="locate" title="${t('global.locate')}" aria-label="${t('global.locate')}">${uiIcon('pin')}</button>`;
  tools.querySelector('[data-tool="reset"]').addEventListener('click', () => {
    if (!map) return;
    map.setView([22, 8], 2);
    writeStore();
  });
  tools.querySelector('[data-tool="locate"]').addEventListener('click', async () => {
    if (!map) return;
    try {
      const c = await browserLocation();
      map.setView([c.latitude, c.longitude], 8);
      selectPoint(c.latitude, c.longitude);
      writeStore();
    } catch { note(t('global.locateNA')); }
  });
}

/* ---------------- init + render ---------------- */

function initMap() {
  const el = document.getElementById('global-map');
  if (!el || map) return;
  map = L.map(el, {
    center: viewState.center, zoom: viewState.zoom, minZoom: 2, maxZoom: 12,
    zoomControl: false, attributionControl: true, worldCopyJump: true,
    maxBounds: [[-85, -Infinity], [85, Infinity]], maxBoundsViscosity: 0.6
  });
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  map.attributionControl.setPrefix(false);
  applyBase();
  map.on('click', (e) => { selectPoint(e.latlng.lat, e.latlng.lng); });
  map.on('moveend zoomend', () => writeStore());
  map.on('resize', () => writeStore());
  initialized = true;
}

export async function renderGlobal() {
  container = document.getElementById('view-global');
  if (!container || container.hidden) return;
  readStore();
  const status = document.getElementById('global-status');
  try {
    await ensureLeaflet();
  } catch {
    initFailed = true;
    if (status) { status.hidden = false; status.textContent = t('global.unavailable'); }
    const el = document.getElementById('global-map');
    if (el) el.innerHTML = `<div class="global-fallback"><p>${t('global.unavailable')}</p><button class="primary-btn" type="button" id="global-retry">${t('global.retry')}</button></div>`;
    const retry = document.getElementById('global-retry');
    if (retry) retry.addEventListener('click', () => { initFailed = false; renderGlobal(); });
    return;
  }
  if (!map) initMap();
  if (!map) return;
  setTimeout(() => map.invalidateSize(), 60);

  const lang = getLang();
  const th = theme();
  const un = unit();
  renderChips();
  renderTools();
  syncControlBar();

  if (th !== lastTheme) { applyBase(); lastTheme = th; }
  // Layers that depend on remote data.
  await Promise.all([applyCloud(), loadRadar(), applyMarkers()]);
  if (layers.rain && radarAvailable && radarPlaying) startRadar();
  syncTimeline();
  syncControlBar();
  if (lang !== lastLang) { refreshMarkerText(); if (selected) showCard(); lastLang = lang; }
  if (un !== lastUnit) { refreshMarkerText(); if (selected) showCard(); lastUnit = un; }
  if (selected) showCard();
  writeStore();
}

export function resizeGlobal() { if (map) setTimeout(() => map.invalidateSize(), 80); }
export function isGlobalInitialized() { return initialized; }