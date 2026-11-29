import { PROVIDERS } from './providers.js';
import {
  agreementLabel, analyseCurrent, analyseDay, celsiusToDisplay, dateFromOffset, descriptionForCode,
  displayTemperature, displayTemperatureDifference, formatDay, formatLocalTime, formatUpdated, localDate, localHour,
  precipitationDisplay, weightedMean, windDisplay
} from './core.js';
import { bestHourlySource, getForecastSources } from './weather.js';
import { loadGlobalCalibration, rememberForecasts, verifyStoredForecasts } from './calibration.js';
import { browserLocation, locationFromUrl, reversePlace, savedLocation, saveLocation, searchPlaces, updateLocationUrl } from './geocoding.js';
import { escapeHtml, uiIcon, weatherIcon } from './icons.js';

const DEFAULT_LOCATION = {
  id: 'london', name: 'London', region: 'England, United Kingdom', country: 'United Kingdom', countryCode: 'GB',
  latitude: 51.5072, longitude: -0.1276, timeZone: 'Europe/London'
};

const state = {
  location: null,
  sources: [],
  analyses: [],
  calibration: null,
  selectedDay: 0,
  mode: 'analysis',
  unit: readSetting('wx-unit', 'C'),
  cached: false,
  currentComparison: false,
  loadToken: 0
};

const elements = Object.fromEntries([
  'theme-toggle', 'search-form', 'place-search', 'search-icon', 'search-results', 'locate-button',
  'notice', 'loading', 'loading-text', 'loading-detail', 'dashboard', 'location-country',
  'location-name', 'location-detail', 'updated-time', 'refresh-button', 'partial-warning',
  'current-icon', 'current-temperature', 'current-description', 'current-meta', 'metric-wind',
  'metric-humidity', 'metric-rain', 'metric-visibility', 'source-badge', 'current-spread',
  'agreement-label', 'agreement-fill', 'current-range', 'next-summary', 'compare-current',
  'hourly-chart', 'day-strip', 'day-panel', 'mode-description', 'provider-list',
  'calibration-explanation', 'toast', 'copyright-year'
].map((id) => [id, document.getElementById(id)]));

let searchController = null;
let searchTimer = null;
let searchResults = [];
let activeResult = -1;
let toastTimer = null;

function readSetting(key, fallback) {
  try { return globalThis.localStorage?.getItem(key) || fallback; } catch { return fallback; }
}

function writeSetting(key, value) {
  try { globalThis.localStorage?.setItem(key, value); } catch { /* Storage is optional. */ }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#0a0a0c' : '#f4f1eb';
  writeSetting('wx-theme', theme);
  elements['theme-toggle'].innerHTML = uiIcon(theme === 'dark' ? 'sun' : 'moon');
  elements['theme-toggle'].setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}

function showNotice(message, type = 'info') {
  clearTimeout(elements.notice.hideTimer);
  elements.notice.hidden = false;
  elements.notice.innerHTML = `${uiIcon(type === 'error' ? 'info' : 'pin')}<span>${escapeHtml(message)}</span>`;
  elements.notice.dataset.type = type;
}

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  toastTimer = setTimeout(() => { elements.toast.hidden = true; }, 3500);
}

function setLoading(visible, title = 'Reading the weather…', detail = 'Consulting international weather agencies') {
  elements.loading.hidden = !visible;
  elements.dashboard.hidden = visible;
  elements['loading-text'].textContent = title;
  elements['loading-detail'].textContent = detail;
}

async function initialise() {
  elements['search-icon'].innerHTML = uiIcon('search');
  elements['locate-button'].innerHTML = uiIcon('pin');
  elements['refresh-button'].innerHTML = uiIcon('refresh');
  elements['copyright-year'].textContent = new Date().getFullYear();
  setTheme(document.documentElement.dataset.theme || 'dark');
  renderUnitButtons();
  renderProviderList();
  bindEvents();

  const globalCalibrationPromise = loadGlobalCalibration();
  const urlLocation = locationFromUrl();
  if (urlLocation) {
    await loadLocation(urlLocation, globalCalibrationPromise);
    return;
  }
  setLoading(true, 'Finding your location…', 'Your browser will ask for permission');
  let location;
  try {
    const coordinates = await browserLocation();
    try {
      location = await reversePlace(coordinates.latitude, coordinates.longitude);
    } catch {
      location = { ...coordinates, id: 'current', name: 'Your location', region: '', country: '', countryCode: '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' };
    }
  } catch {
    location = savedLocation() || DEFAULT_LOCATION;
    showNotice('Location access is unavailable. Search for your city, or use the location button to try again.');
  }
  await loadLocation(location, globalCalibrationPromise);
}

async function loadLocation(location, calibrationPromise) {
  const token = ++state.loadToken;
  state.location = location;
  state.selectedDay = 0;
  state.currentComparison = false;
  saveLocation(location);
  updateLocationUrl(location);
  elements['location-name'].textContent = location.name;
  setLoading(true, `Forecast for ${location.name}`, 'Comparing independent weather agencies');
  elements['notice'].hidden = true;
  try {
    const [forecast, globalCalibration] = await Promise.all([
      getForecastSources(location),
      calibrationPromise || loadGlobalCalibration()
    ]);
    if (token !== state.loadToken) return;
    state.sources = forecast.sources;
    state.cached = forecast.cached;
    state.calibration = globalCalibration;
    rememberForecasts(location, state.sources);
    render();
    setLoading(false);
    verifyStoredForecasts(location, globalCalibration).then((calibration) => {
      if (token !== state.loadToken) return;
      state.calibration = calibration;
      render();
    });
  } catch (error) {
    if (token !== state.loadToken) return;
    setLoading(false);
    elements.dashboard.hidden = true;
    elements.loading.hidden = false;
    elements['loading-text'].textContent = 'The weather is out of reach.';
    elements['loading-detail'].textContent = error.message;
    const retry = document.createElement('button');
    retry.className = 'search-submit';
    retry.type = 'button';
    retry.textContent = 'Try again';
    retry.style.marginTop = '1.2rem';
    retry.addEventListener('click', () => loadLocation(location, loadGlobalCalibration()), { once: true });
    elements.loading.querySelectorAll('button').forEach((button) => button.remove());
    elements.loading.append(retry);
  }
}

function render() {
  const { location, sources } = state;
  if (!location || !sources.length) return;
  state.analyses = Array.from({ length: 16 }, (_, index) => analyseDay(index, sources, PROVIDERS, state.calibration));
  elements['location-country'].textContent = location.country ? `${location.country} · Local time` : 'Current weather';
  elements['location-name'].textContent = location.name;
  elements['location-detail'].textContent = [location.region, formatLocalTime(location.timeZone)].filter(Boolean).join(' · ');
  const newest = Math.max(...sources.map((source) => new Date(source.fetchedAt).getTime()).filter(Number.isFinite));
  elements['updated-time'].textContent = `${state.cached ? 'Cached · ' : ''}${formatUpdated(newest)}`;
  renderCurrent();
  renderHourly();
  renderDayStrip();
  renderDayPanel();
  renderPartialWarning();
  renderCalibrationText();
}

function renderCurrent() {
  const current = analyseCurrent(state.sources, PROVIDERS);
  const today = state.analyses[0];
  const currentSources = state.sources.filter((source) => source.current?.temperature != null).length;
  elements['source-badge'].textContent = `${currentSources} live ${currentSources === 1 ? 'source' : 'sources'}`;
  if (!current) {
    elements['current-temperature'].textContent = '—';
    elements['current-description'].textContent = 'Current observations unavailable';
    elements['current-meta'].textContent = 'Daily forecasts are still available below.';
    ['metric-wind', 'metric-humidity', 'metric-rain', 'metric-visibility'].forEach((id) => { elements[id].textContent = '—'; });
  } else {
    elements['current-icon'].innerHTML = weatherIcon(current.weatherCode);
    elements['current-temperature'].textContent = displayTemperature(current.temperature, state.unit);
    elements['current-description'].textContent = current.description;
    elements['current-meta'].textContent = `Feels like ${displayTemperature(current.apparentTemperature ?? current.temperature, state.unit)} · ${current.familyCount} model ${current.familyCount === 1 ? 'family' : 'families'}`;
    elements['metric-wind'].textContent = current.windSpeed == null ? '—' : windDisplay(current.windSpeed, state.unit);
    elements['metric-humidity'].textContent = current.humidity == null ? '—' : `${Math.round(current.humidity)}%`;
    elements['metric-rain'].textContent = current.precipitation == null ? '—' : precipitationDisplay(current.precipitation, state.unit);
    elements['metric-visibility'].textContent = current.visibility == null ? '—' : `${Math.round(current.visibility / 1000)} km`;
  }
  if (!today) {
    elements['current-spread'].textContent = '—';
    elements['agreement-label'].textContent = 'No comparison';
    elements['agreement-fill'].style.width = '0%';
    elements['current-range'].textContent = '';
  } else {
    elements['current-spread'].textContent = `${today.confidence}%`;
    elements['agreement-label'].textContent = agreementLabel(today.confidence);
    elements['agreement-fill'].style.width = `${today.confidence}%`;
    const unit = state.unit === 'F' ? 'F' : 'C';
    elements['current-range'].textContent = `${today.sourceCount} ${today.sourceCount === 1 ? 'source' : 'sources'} in ${today.familyCount} independent model ${today.familyCount === 1 ? 'family' : 'families'}. Today's high estimates span ${Math.round(celsiusToDisplay(Math.min(...today.entries.map((entry) => entry.day.high)), unit))}–${Math.round(celsiusToDisplay(Math.max(...today.entries.map((entry) => entry.day.high)), unit))}°${unit}.`;
  }
  const hourly = bestHourlySource(state.sources)?.hourly || [];
  const now = new Date();
  const nowKey = `${localDate(now.toISOString(), state.location.timeZone)}-${localHour(now.toISOString(), state.location.timeZone)}`;
  const upcoming = hourly.filter((point) => `${point.date}-${String(point.hour).padStart(2, '0')}` >= nowKey).slice(0, 24);
  if (!upcoming.length) {
    elements['next-summary'].textContent = 'Hourly detail is temporarily unavailable.';
  } else {
    const high = Math.max(...upcoming.map((point) => point.temperature));
    const low = Math.min(...upcoming.map((point) => point.temperature));
    const rain = Math.max(...upcoming.map((point) => point.precipitationProbability || 0));
    const wet = upcoming.some((point) => (point.precipitation || 0) >= 0.1 || ['rain', 'storm', 'sleet', 'snow'].includes(descriptionForCode(point.weatherCode).toLowerCase()));
    elements['next-summary'].textContent = `High ${displayTemperature(high, state.unit)}, low ${displayTemperature(low, state.unit)}. ${wet ? `Rain or snow possible${rain ? ` · up to ${Math.round(rain)}% chance` : ''}.` : 'No significant precipitation indicated.'}`;
  }
}

function renderHourly() {
  const source = bestHourlySource(state.sources);
  if (!source?.hourly.length) {
    elements['hourly-chart'].innerHTML = '<text x="20" y="100">Hourly data is temporarily unavailable.</text>';
    return;
  }
  const now = new Date();
  const currentKey = `${localDate(now.toISOString(), source.timeZone)}-${localHour(now.toISOString(), source.timeZone)}`;
  const points = source.hourly.filter((point) => `${point.date}-${String(point.hour).padStart(2, '0')}` >= currentKey).slice(0, 24);
  if (!points.length) return;
  const width = 1000;
  const height = 210;
  const left = 38;
  const right = 18;
  const top = 18;
  const tempBottom = 146;
  const chartBottom = 178;
  const plotWidth = width - left - right;
  const temperatures = points.map((point) => point.temperature);
  const minTemp = Math.floor(Math.min(...temperatures) - 2);
  const maxTemp = Math.ceil(Math.max(...temperatures) + 2);
  const maxRain = Math.max(1, ...points.map((point) => point.precipitationProbability || 0));
  const x = (index) => left + index * plotWidth / Math.max(1, points.length - 1);
  const y = (temperature) => tempBottom - (temperature - minTemp) / Math.max(1, maxTemp - minTemp) * (tempBottom - top);
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(point.temperature).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1)},${tempBottom} L${left},${tempBottom} Z`;
  const bars = points.map((point, index) => {
    const chance = point.precipitationProbability || 0;
    const barHeight = chance / maxRain * 27;
    return `<rect class="rain-bar" x="${(x(index) - 5).toFixed(1)}" y="${chartBottom - barHeight}" width="10" height="${barHeight.toFixed(1)}" rx="1"><title>${formatDay(point.date, { weekday: undefined, month: undefined, day: 'numeric' })} ${String(point.hour).padStart(2, '0')}:00 · ${Math.round(chance)}% precipitation chance</title></rect>`;
  }).join('');
  const grid = [maxTemp, (maxTemp + minTemp) / 2, minTemp].map((temperature) => `<line class="grid-line" x1="${left}" x2="${width - right}" y1="${y(temperature)}" y2="${y(temperature)}"/><text x="0" y="${y(temperature) + 3}">${Math.round(celsiusToDisplay(temperature, state.unit))}°</text>`).join('');
  const labels = points.map((point, index) => index % 3 === 0 ? `<text x="${x(index)}" y="202" text-anchor="middle">${String(point.hour).padStart(2, '0')}:00</text>` : '').join('');
  const values = points.map((point, index) => index % 6 === 0 ? `<text x="${x(index)}" y="${Math.max(10, y(point.temperature) - 10)}" text-anchor="middle" style="fill:var(--accent-2)">${Math.round(celsiusToDisplay(point.temperature, state.unit))}°</text>` : '').join('');
  elements['hourly-chart'].innerHTML = `<defs><linearGradient id="temperature-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--accent)" stop-opacity=".18"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>${grid}${bars}<path class="temperature-area" d="${area}"/><path class="temperature-line" d="${line}"/>${values}${labels}`;
  elements['hourly-chart'].setAttribute('aria-label', `Hourly temperature and precipitation forecast for ${state.location.name}, based on ${source.providerId}`);
}

function renderDayStrip() {
  const firstSource = state.sources.find((source) => source.days?.length);
  const baseDate = firstSource?.days?.[0]?.date || localDate(new Date().toISOString(), state.location.timeZone);
  const today = localDate(new Date().toISOString(), state.location.timeZone);
  elements['day-strip'].innerHTML = Array.from({ length: 16 }, (_, index) => {
    const analysis = state.analyses[index];
    const date = analysis?.date || dateFromOffset(baseDate, index);
    const selected = index === state.selectedDay;
    return `<button class="day-button" type="button" role="listitem" data-day="${index}" aria-pressed="${selected}" aria-label="${escapeHtml(formatDay(date, { weekday: 'long', month: 'long' }))}${analysis ? `, high ${displayTemperature(analysis.high, state.unit)}, low ${displayTemperature(analysis.low, state.unit)}` : ', forecast unavailable'}">
      <span class="day-name">${date === today ? 'Today' : escapeHtml(formatDay(date, { weekday: 'short', month: undefined, day: undefined }))}</span>
      <span class="day-date">${escapeHtml(formatDay(date, { weekday: undefined, month: 'short', day: 'numeric' }))}</span>
      ${weatherIcon(analysis?.weatherCode ?? 3)}
      <span class="day-temps"><strong>${analysis ? displayTemperature(analysis.high, state.unit) : '—'}</strong><span>${analysis ? displayTemperature(analysis.low, state.unit) : '—'}</span></span>
      <span class="day-rain">${analysis?.precipitationChance != null ? `${analysis.precipitationChance}% rain` : 'No rain data'}</span>
    </button>`;
  }).join('');
}

function renderDayPanel() {
  const analysis = state.analyses[state.selectedDay];
  if (state.mode === 'sources') {
    renderSourcesPanel();
    return;
  }
  elements['mode-description'].textContent = 'A weighted consensus, with the range showing how much the sources differ.';
  if (!analysis) {
    elements['day-panel'].innerHTML = '<div class="analysis-primary"><p>No forecast is available for this day.</p></div>';
    return;
  }
  const totalWeight = analysis.entries.reduce((sum, entry) => sum + entry.adjustedWeight, 0);
  const weights = analysis.entries.slice(0, 6).map((entry) => {
    const share = totalWeight ? Math.round(entry.adjustedWeight / totalWeight * 100) : 0;
    return `<div class="weight-row"><span>${escapeHtml(entry.provider.name)}</span><strong>${share}% share</strong><div class="weight-track"><i style="width:${Math.min(100, share * 3)}%"></i></div></div>`;
  }).join('');
  elements['day-panel'].innerHTML = `<div class="analysis-grid">
    <div class="analysis-primary">
      <div class="analysis-day">${escapeHtml(formatDay(analysis.date, { weekday: 'long', month: 'long' }))}</div>
      <div class="analysis-title-row">${weatherIcon(analysis.weatherCode)}<div><h4>${escapeHtml(analysis.description)}</h4><p>Central 80% of source estimates: ${displayTemperature(analysis.highRange[0], state.unit)} to ${displayTemperature(analysis.highRange[1], state.unit)}</p></div></div>
      <div class="analysis-temperatures">
        <div class="temperature-estimate">${displayTemperature(analysis.high, state.unit)}<span> / ${displayTemperature(analysis.low, state.unit)}</span></div>
        <div class="temperature-range"><strong>Source spread ${displayTemperatureDifference(analysis.spread, state.unit)}</strong>High / low · feels-like high ${analysis.entries.length ? displayTemperature(weightedMean(analysis.entries.filter((entry) => Number.isFinite(entry.day.apparentHigh)).map((entry) => ({ value: entry.day.apparentHigh, weight: entry.adjustedWeight }))) ?? analysis.high, state.unit) : '—'}</div>
      </div>
      <div class="probability-row">
        <div class="probability-cell"><span>Rain or snow</span><strong>${analysis.precipitationChance}%</strong></div>
        <div class="probability-cell"><span>Heavy rain</span><strong>${analysis.heavyRainChance}%</strong></div>
        <div class="probability-cell"><span>Snow / sleet</span><strong>${analysis.snowChance}%</strong></div>
      </div>
    </div>
    <div class="analysis-secondary">
      <h5>Confidence &amp; weighting</h5>
      <div class="agreement-value"><strong>${analysis.confidence}%</strong><span>${agreementLabel(analysis.confidence)}</span></div>
      <div class="agreement-track"><span style="width:${analysis.confidence}%"></span></div>
      <p class="analysis-footnote">${analysis.temperatureAgreement}% temperature agreement · ${analysis.coverage}% source coverage · ${analysis.familyCount} independent model families</p>
      <div class="weight-list">${weights}</div>
      <p class="analysis-footnote">Shares reflect reliability priors${state.calibration?.verified ? ' plus verified adjustments' : ''}, lead time and model-family correlation. They are not provider accuracy percentages.</p>
    </div>
  </div>`;
}

function renderSourcesPanel() {
  elements['mode-description'].textContent = 'Each agency’s forecast, shown without blending. Select another day to compare.';
  const analysis = state.analyses[state.selectedDay];
  const totalWeight = analysis?.entries.reduce((sum, entry) => sum + entry.adjustedWeight, 0) || 1;
  const currentRows = state.currentComparison ? state.sources.map((source) => {
    const provider = PROVIDERS.find((item) => item.id === source.providerId);
    const current = source.current;
    return current?.temperature != null ? `<tr><td>${sourceCell(provider, source)}</td><td>${escapeHtml(descriptionForCode(current.weatherCode))}</td><td class="source-temp">${displayTemperature(current.temperature, state.unit)} <span>feels ${displayTemperature(current.apparentTemperature ?? current.temperature, state.unit)}</span></td><td>${current.windSpeed == null ? '—' : windDisplay(current.windSpeed, state.unit)}</td><td>${current.humidity == null ? '—' : `${Math.round(current.humidity)}%`}</td></tr>` : '';
  }).join('') : '';
  const rows = state.sources.map((source) => {
    const provider = PROVIDERS.find((item) => item.id === source.providerId);
    const day = source.days?.find((item) => item.date === analysis?.date);
    const entry = analysis?.entries.find((item) => item.provider.id === source.providerId);
    const share = entry ? Math.round(entry.adjustedWeight / totalWeight * 100) : 0;
    if (!day) return `<tr><td>${sourceCell(provider, source)}</td><td colspan="6" class="source-unavailable">${source.stale ? 'Showing an older cached forecast for this day.' : escapeHtml(source.error || 'No forecast available for this day.')}</td></tr>`;
    return `<tr>
      <td>${sourceCell(provider, source)}</td>
      <td><span class="source-condition">${weatherIcon(day.weatherCode)}${escapeHtml(day.forecast || descriptionForCode(day.weatherCode))}</span></td>
      <td class="source-temp">${displayTemperature(day.high, state.unit)} <span>/ ${displayTemperature(day.low, state.unit)}</span></td>
      <td>${day.precipitationProbability == null ? '—' : `${Math.round(day.precipitationProbability)}%`}</td>
      <td>${day.precipitation == null ? '—' : precipitationDisplay(day.precipitation, state.unit)}</td>
      <td>${day.windMax == null ? '—' : windDisplay(day.windMax, state.unit)}</td>
      <td><span class="weight-pill" title="Adjusted consensus share"><i><b style="width:${Math.min(100, share * 3)}%"></b></i>${share}%</span></td>
    </tr>`;
  }).join('');
  const comparison = state.currentComparison ? `<div class="current-comparison"><h4>Current conditions, source by source</h4><p>Latest readings available from each service. Some regional services publish daily forecasts only.</p></div><div class="source-table-wrap"><table class="source-table"><thead><tr><th>Source</th><th>Condition</th><th>Temperature</th><th>Wind</th><th>Humidity</th></tr></thead><tbody>${currentRows || '<tr><td colspan="5" class="source-unavailable">No current readings are available.</td></tr>'}</tbody></table></div>` : '';
  elements['day-panel'].innerHTML = `<div class="sources-header"><div><h4>${state.currentComparison ? 'Current readings' : escapeHtml(formatDay(analysis?.date || state.analyses[0]?.date, { weekday: 'long', month: 'long' }))}</h4><p>${state.currentComparison ? 'Unblended observations and nowcasts' : `${state.sources.length} sources · click a provider name for its documentation`}</p></div>${state.currentComparison ? '<button class="text-button" type="button" id="back-to-days" style="width:auto;margin:0;padding:0;border:0">Back to daily sources</button>' : ''}</div>${comparison}
    ${state.currentComparison ? '' : `<div class="source-table-wrap"><table class="source-table"><thead><tr><th>Source</th><th>Forecast</th><th>High / low</th><th>Rain chance</th><th>Precipitation</th><th>Max wind</th><th>Consensus share</th></tr></thead><tbody>${rows}</tbody></table></div>`}`;
  document.getElementById('back-to-days')?.addEventListener('click', () => { state.currentComparison = false; renderDayPanel(); });
}

function sourceCell(provider, source) {
  const terms = provider?.terms ? ` · <a href="${escapeHtml(provider.terms)}" target="_blank" rel="noopener noreferrer">Terms</a>` : '';
  const coverage = source.coverageName ? ` · ${escapeHtml(source.coverageName)}` : '';
  return `<div class="source-name"><span class="source-country">${escapeHtml(provider?.countryCode || '—')}</span><span><a href="${escapeHtml(provider?.docs || '#')}" target="_blank" rel="noopener noreferrer">${escapeHtml(provider?.name || source.providerId)} ↗</a><small>${escapeHtml(provider?.modelName || '')}${coverage}${source.stale ? ' · stale' : ''}${terms}</small></span></div>`;
}

function renderPartialWarning() {
  const unavailable = state.sources.filter((source) => source.status !== 'ok');
  if (!unavailable.length) {
    elements['partial-warning'].hidden = true;
    return;
  }
  const names = unavailable.map((source) => PROVIDERS.find((provider) => provider.id === source.providerId)?.shortName || source.providerId).join(', ');
  elements['partial-warning'].hidden = false;
  elements['partial-warning'].innerHTML = `${uiIcon('info')}<span>${unavailable.length} ${unavailable.length === 1 ? 'source is' : 'sources are'} temporarily unavailable (${escapeHtml(names)}). The analysis uses all sources that responded.</span>`;
}

function renderCalibrationText() {
  const calibration = state.calibration;
  if (calibration?.verified) {
    elements['calibration-explanation'].textContent = `${calibration.method === 'local-archive-verification' ? 'Local archive verification' : 'Published verification'} is active: ${calibration.sampleCount} matched forecast days. Weights blend measured performance with conservative priors to avoid overreacting to a small sample.`;
  } else {
    elements['calibration-explanation'].textContent = 'Initial weights are conservative editorial priors, not claimed accuracy scores. Return within 15 days to begin local verification.';
  }
}

function renderProviderList() {
  elements['provider-list'].innerHTML = `<div class="provider-grid">${PROVIDERS.map((provider) => `<div class="provider-item"><a href="${escapeHtml(provider.docs)}" target="_blank" rel="noopener noreferrer">${escapeHtml(provider.name)} ↗</a><span>${escapeHtml(provider.countryCode)} · ${provider.horizonDays}d${provider.terms ? ` · <a href="${escapeHtml(provider.terms)}" target="_blank" rel="noopener noreferrer">Terms</a>` : ''}</span></div>`).join('')}</div><p>Global models are delivered through Open-Meteo. Official regional products appear only within their service area. Coverage and availability can change. Provider names and source links provide attribution; regional reuse conditions are linked where applicable.</p>`;
}

function renderUnitButtons() {
  document.querySelectorAll('[data-unit]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.unit === state.unit)));
}

function selectDay(index) {
  state.selectedDay = index;
  state.currentComparison = false;
  renderDayStrip();
  renderDayPanel();
}

function setMode(mode) {
  state.mode = mode;
  state.currentComparison = false;
  document.querySelectorAll('[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  renderDayPanel();
}

async function refresh() {
  if (!state.location || state.loadToken === -1) return;
  state.loadToken += 1;
  elements['refresh-button'].disabled = true;
  elements['updated-time'].textContent = 'Refreshing…';
  try {
    const forecast = await getForecastSources(state.location, { allowCache: false });
    state.sources = forecast.sources;
    state.cached = false;
    rememberForecasts(state.location, state.sources);
    render();
    showToast('Weather updated from all available sources.');
  } catch (error) {
    showNotice(error.message, 'error');
  } finally {
    elements['refresh-button'].disabled = false;
  }
}

function bindEvents() {
  elements['theme-toggle'].addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
  elements['refresh-button'].addEventListener('click', refresh);
  elements['locate-button'].addEventListener('click', async () => {
    try {
      const coordinates = await browserLocation();
      elements['locate-button'].disabled = true;
      let location;
      try { location = await reversePlace(coordinates.latitude, coordinates.longitude); }
      catch { location = { ...coordinates, id: 'current', name: 'Your location', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }; }
      await loadLocation(location);
    } catch (error) {
      showNotice(error.message, 'error');
    } finally {
      elements['locate-button'].disabled = false;
    }
  });
  document.querySelectorAll('[data-unit]').forEach((button) => button.addEventListener('click', () => {
    state.unit = button.dataset.unit;
    writeSetting('wx-unit', state.unit);
    renderUnitButtons();
    render();
  }));
  document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => setMode(button.dataset.mode)));
  elements['day-strip'].addEventListener('click', (event) => {
    const button = event.target.closest('[data-day]');
    if (button) selectDay(Number(button.dataset.day));
  });
  elements['compare-current'].addEventListener('click', () => {
    state.mode = 'sources';
    state.currentComparison = true;
    document.querySelectorAll('[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === 'sources')));
    renderDayPanel();
    document.getElementById('forecast').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  elements['place-search'].addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchController?.abort();
    activeResult = -1;
    const query = elements['place-search'].value.trim();
    if (query.length < 2) {
      elements['search-results'].hidden = true;
      elements['place-search'].setAttribute('aria-expanded', 'false');
      return;
    }
    searchTimer = setTimeout(() => runSearch(query), 260);
  });
  elements['place-search'].addEventListener('keydown', handleSearchKeys);
  elements['search-form'].addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = elements['place-search'].value.trim();
    if (!query) return;
    if (activeResult >= 0 && searchResults[activeResult]) {
      choosePlace(searchResults[activeResult]);
      return;
    }
    await runSearch(query, true);
    if (searchResults[0]) choosePlace(searchResults[0]);
    else showNotice(`No places matched “${query}”. Try a nearby city or include its country.`, 'error');
  });
  elements['search-results'].addEventListener('click', (event) => {
    const button = event.target.closest('[data-result]');
    if (button) choosePlace(searchResults[Number(button.dataset.result)]);
  });
  document.addEventListener('click', (event) => {
    if (!elements['search-form'].contains(event.target)) closeSearchResults();
  });
}

async function runSearch(query, immediate = false) {
  searchController = new AbortController();
  const controller = searchController;
  elements['search-results'].hidden = false;
  if (immediate) elements['search-results'].innerHTML = '<p class="search-empty">Searching worldwide…</p>';
  try {
    const results = await searchPlaces(query, controller.signal);
    if (controller !== searchController) return;
    searchResults = results;
    activeResult = -1;
    renderSearchResults();
  } catch (error) {
    if (error.name === 'AbortError' || controller !== searchController) return;
    elements['search-results'].innerHTML = '<p class="search-empty">Place search is unavailable. Please try again.</p>';
  }
}

function renderSearchResults() {
  elements['place-search'].setAttribute('aria-expanded', 'true');
  if (!searchResults.length) {
    elements['search-results'].innerHTML = '<p class="search-empty">No matching places. Try another spelling or add a country.</p>';
    return;
  }
  elements['search-results'].innerHTML = searchResults.map((place, index) => `<button class="search-result" id="search-option-${index}" type="button" role="option" aria-selected="${index === activeResult}" data-result="${index}">${uiIcon('pin')}<span><strong>${escapeHtml(place.name)}</strong><small>${escapeHtml(place.region || place.country)}</small></span><span class="country-code">${escapeHtml(place.countryCode)}</span></button>`).join('');
}

function handleSearchKeys(event) {
  if (elements['search-results'].hidden) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (!searchResults.length) return;
    activeResult = event.key === 'ArrowDown'
      ? (activeResult + 1) % searchResults.length
      : (activeResult - 1 + searchResults.length) % searchResults.length;
    renderSearchResults();
    document.getElementById(`search-option-${activeResult}`)?.scrollIntoView({ block: 'nearest' });
    elements['place-search'].setAttribute('aria-activedescendant', `search-option-${activeResult}`);
  } else if (event.key === 'Escape') {
    closeSearchResults();
    elements['place-search'].blur();
  }
}

function closeSearchResults() {
  elements['search-results'].hidden = true;
  elements['place-search'].setAttribute('aria-expanded', 'false');
  elements['place-search'].removeAttribute('aria-activedescendant');
  activeResult = -1;
}

function choosePlace(place) {
  elements['place-search'].value = place.name;
  closeSearchResults();
  loadLocation(place);
  if (window.innerWidth < 760) elements['place-search'].blur();
}

initialise().catch((error) => {
  elements['loading-text'].textContent = 'Something went wrong.';
  elements['loading-detail'].textContent = error.message;
});
