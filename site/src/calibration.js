import { clamp, localDate, toFinite } from './core.js';
import { cacheKey } from './weather.js';

const checkedLocations = new Set();

export async function loadGlobalCalibration() {
  try {
    const response = await fetch(new URL('data/calibration.json', document.baseURI), { cache: 'no-cache' });
    if (!response.ok) throw new Error('Calibration data unavailable');
    const data = await response.json();
    return { ...data, reliabilities: data.reliabilities || {}, verified: Boolean(data.verified) };
  } catch {
    return { version: 1, method: 'editorial-prior', verified: false, sampleCount: 0, reliabilities: {} };
  }
}

function historyKey(location) {
  return `${cacheKey(location)}-history-v1`;
}

function calibrationKey(location) {
  return `${cacheKey(location)}-calibration-v1`;
}

function readJson(key) {
  try { return JSON.parse(globalThis.localStorage?.getItem(key) || 'null'); } catch { return null; }
}

function writeJson(key, value) {
  try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* Storage is optional. */ }
}

export function rememberForecasts(location, sources) {
  const today = sources.find((source) => source.days?.length)?.days?.[0]?.date || localDate(new Date().toISOString(), location.timeZone);
  const previous = readJson(historyKey(location)) || {};
  for (const source of sources) {
    if (source.status !== 'ok' || !source.days?.length) continue;
    previous[`${source.providerId}:${today}`] = {
      providerId: source.providerId,
      issuedAt: new Date().toISOString(),
      issueDate: today,
      days: source.days.map(({ date, high, low, weatherCode, precipitation }) => ({ date, high, low, weatherCode, precipitation }))
    };
  }
  const entries = Object.entries(previous).sort(([, a], [, b]) => String(a.issuedAt).localeCompare(String(b.issuedAt))).slice(-40);
  writeJson(historyKey(location), Object.fromEntries(entries));
}

async function fetchArchive(location) {
  const parameters = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum',
    timezone: location.timeZone || 'auto',
    past_days: '14',
    forecast_days: '1'
  });
  const response = await fetch(`https://archive-api.open-meteo.com/v1/archive?${parameters}`);
  if (!response.ok) throw new Error('Archive verification unavailable');
  const data = await response.json();
  return (data.daily?.time || []).map((date, index) => ({
    date,
    high: toFinite(data.daily.temperature_2m_max?.[index]),
    low: toFinite(data.daily.temperature_2m_min?.[index]),
    weatherCode: toFinite(data.daily.weather_code?.[index]),
    precipitation: toFinite(data.daily.precipitation_sum?.[index])
  })).filter((day) => day.high != null && day.low != null);
}

export async function verifyStoredForecasts(location, globalCalibration) {
  const key = `${location.latitude.toFixed(2)},${location.longitude.toFixed(2)}`;
  if (checkedLocations.has(key)) return readJson(calibrationKey(location)) || globalCalibration;
  checkedLocations.add(key);
  const previous = readJson(historyKey(location));
  if (!previous || !Object.keys(previous).length) return globalCalibration;
  try {
    const archive = await fetchArchive(location);
    const results = new Map();
    for (const forecast of Object.values(previous)) {
      for (const day of forecast.days || []) {
        const actual = archive.find((item) => item.date === day.date);
        if (!actual || day.date >= forecast.issueDate || !Number.isFinite(day.high) || !Number.isFinite(day.low)) continue;
        const lead = Math.round((new Date(`${day.date}T12:00:00Z`) - new Date(`${forecast.issueDate}T12:00:00Z`)) / 86_400_000);
        if (lead < 1 || lead > 15) continue;
        const provider = forecast.providerId;
        if (!results.has(provider)) results.set(provider, []);
        results.get(provider).push({
          lead,
          temperatureError: (Math.abs(day.high - actual.high) + Math.abs(day.low - actual.low)) / 2,
          precipitationError: Number.isFinite(day.precipitation) && Number.isFinite(actual.precipitation)
            ? Math.abs(day.precipitation - actual.precipitation)
            : null,
          weatherCorrect: day.weatherCode === actual.weatherCode
        });
      }
    }
    const reliabilities = {};
    const details = {};
    for (const [provider, rows] of results) {
      if (rows.length < 3) continue;
      const temperatureMae = rows.reduce((sum, row) => sum + row.temperatureError, 0) / rows.length;
      const precipitationRows = rows.filter((row) => row.precipitationError != null);
      const precipitationMae = precipitationRows.length ? precipitationRows.reduce((sum, row) => sum + row.precipitationError, 0) / precipitationRows.length : null;
      const conditionAccuracy = rows.filter((row) => row.weatherCorrect).length / rows.length;
      let score = clamp(1.3 - temperatureMae / 4, 0.6, 1.2);
      if (precipitationMae != null) score = score * 0.7 + clamp(1.3 - precipitationMae / 8, 0.55, 1.2) * 0.3;
      score = score * 0.8 + clamp(conditionAccuracy * 1.4, 0.5, 1.1) * 0.2;
      const shrink = rows.length / (rows.length + 8);
      const prior = globalCalibration.reliabilities?.[provider] || 1;
      reliabilities[provider] = Number(clamp(prior + shrink * (score - 1), 0.65, 1.25).toFixed(3));
      details[provider] = { samples: rows.length, temperatureMae: Number(temperatureMae.toFixed(2)), precipitationMae: precipitationMae == null ? null : Number(precipitationMae.toFixed(2)) };
    }
    const local = {
      version: 1,
      method: Object.keys(reliabilities).length ? 'local-archive-verification' : 'editorial-prior',
      verified: Object.keys(reliabilities).length > 0,
      sampleCount: Object.values(details).reduce((sum, detail) => sum + detail.samples, 0),
      generatedAt: new Date().toISOString(),
      reliabilities: { ...globalCalibration.reliabilities, ...reliabilities },
      horizonReliabilities: globalCalibration.horizonReliabilities || {},
      details
    };
    writeJson(calibrationKey(location), local);
    return local;
  } catch {
    return globalCalibration;
  }
}
