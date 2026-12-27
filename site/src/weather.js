import { OPEN_METEO_MODELS, PROVIDERS, appliesTo } from './providers.js';
import { aggregateDays, codeFromText, dateFromOffset, distanceKm, localDate, localHour, mostSevereCode, toFinite } from './core.js';

const CACHE_PREFIX = 'wx-weather-v5-';
const CACHE_TTL = 10 * 60 * 1000;
const HOURLY_VARIABLES = [
  'temperature_2m', 'apparent_temperature', 'relative_humidity_2m',
  'precipitation_probability', 'precipitation', 'weather_code', 'wind_speed_10m', 'visibility'
];
const DAILY_VARIABLES = [
  'weather_code', 'temperature_2m_max', 'temperature_2m_min',
  'apparent_temperature_max', 'apparent_temperature_min', 'precipitation_sum',
  'precipitation_probability_max', 'wind_speed_10m_max', 'sunrise', 'sunset'
];
const CURRENT_VARIABLES = [
  'temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'precipitation',
  'weather_code', 'wind_speed_10m', 'visibility', 'is_day'
];

export function cacheKey(location) {
  return `${CACHE_PREFIX}${Number(location.latitude).toFixed(2)},${Number(location.longitude).toFixed(2)}`;
}

function storageGet(key) {
  try { return globalThis.localStorage?.getItem(key) || null; } catch { return null; }
}

function storageSet(key, value) {
  try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* Private browsing may disable storage. */ }
}

export function readCache(location, maxAge = CACHE_TTL) {
  const raw = storageGet(cacheKey(location));
  if (!raw) return null;
  try {
    const cached = JSON.parse(raw);
    if (Date.now() - cached.savedAt > maxAge) return null;
    return cached.sources;
  } catch {
    return null;
  }
}

function writeCache(location, sources) {
  storageSet(cacheKey(location), { savedAt: Date.now(), sources });
}

async function fetchJSON(url, options = {}, externalSignal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  const signal = externalSignal ? AbortSignal.any([controller.signal, externalSignal]) : controller.signal;
  try {
    const response = await fetch(url, { ...options, signal });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const body = await response.json();
        message = body.reason || body.error?.message || message;
      } catch { /* Keep the HTTP status. */ }
      throw new Error(message);
    }
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

function valueAt(data, group, variable, model = null) {
  const values = data[group];
  if (!values) return [];
  const key = model && values[`${variable}_${model}`] ? `${variable}_${model}` : variable;
  return Array.isArray(values[key]) ? values[key] : [];
}

function buildHourly(data, model, timeZone) {
  const times = valueAt(data, 'hourly', 'time', model);
  const temperature = valueAt(data, 'hourly', 'temperature_2m', model);
  return times.map((time, index) => ({
    time,
    date: localDate(time, timeZone),
    hour: localHour(time, timeZone),
    temperature: toFinite(temperature[index]),
    apparentTemperature: toFinite(valueAt(data, 'hourly', 'apparent_temperature', model)[index]),
    humidity: toFinite(valueAt(data, 'hourly', 'relative_humidity_2m', model)[index]),
    precipitationProbability: toFinite(valueAt(data, 'hourly', 'precipitation_probability', model)[index]),
    precipitation: toFinite(valueAt(data, 'hourly', 'precipitation', model)[index]),
    weatherCode: toFinite(valueAt(data, 'hourly', 'weather_code', model)[index]),
    windSpeed: toFinite(valueAt(data, 'hourly', 'wind_speed_10m', model)[index]),
    visibility: toFinite(valueAt(data, 'hourly', 'visibility', model)[index])
  })).filter((point) => point.temperature != null);
}

function buildDays(data, model) {
  const times = valueAt(data, 'daily', 'time', model);
  return times.map((date, index) => ({
    date,
    high: toFinite(valueAt(data, 'daily', 'temperature_2m_max', model)[index]),
    low: toFinite(valueAt(data, 'daily', 'temperature_2m_min', model)[index]),
    apparentHigh: toFinite(valueAt(data, 'daily', 'apparent_temperature_max', model)[index]),
    apparentLow: toFinite(valueAt(data, 'daily', 'apparent_temperature_min', model)[index]),
    precipitation: toFinite(valueAt(data, 'daily', 'precipitation_sum', model)[index]),
    precipitationProbability: toFinite(valueAt(data, 'daily', 'precipitation_probability_max', model)[index]),
    windMax: toFinite(valueAt(data, 'daily', 'wind_speed_10m_max', model)[index]),
    weatherCode: toFinite(valueAt(data, 'daily', 'weather_code', model)[index]),
    sunrise: valueAt(data, 'daily', 'sunrise', model)[index] || null,
    sunset: valueAt(data, 'daily', 'sunset', model)[index] || null
  })).filter((day) => Number.isFinite(day.high) && Number.isFinite(day.low));
}

function parseOpenMeteo(data, location, providers = OPEN_METEO_MODELS) {
  const sources = [];
  const timeZone = data.timezone || location.timeZone || 'UTC';
  const fetchedAt = new Date().toISOString();
  for (const provider of providers) {
    const days = buildDays(data, provider.apiModel);
    if (!days.length) {
      sources.push({ providerId: provider.id, status: 'unavailable', error: 'No forecast for this coordinate', days: [], hourly: [], fetchedAt });
      continue;
    }
    sources.push({
      providerId: provider.id,
      status: 'ok',
      days,
      hourly: buildHourly(data, provider.apiModel, timeZone),
      current: null,
      timeZone,
      fetchedAt
    });
  }
  return { sources, timeZone };
}

async function fetchOpenMeteo(location, signal) {
  const chunks = [];
  for (let index = 0; index < OPEN_METEO_MODELS.length; index += 4) {
    chunks.push(OPEN_METEO_MODELS.slice(index, index + 4));
  }
  const chunkPromises = chunks.map(async (chunk) => {
    const parameters = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      hourly: HOURLY_VARIABLES.join(','),
      daily: DAILY_VARIABLES.join(','),
      timezone: 'auto',
      forecast_days: '16',
      models: chunk.map((provider) => provider.apiModel).join(',')
    });
    try {
      const data = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${parameters}`, {}, signal);
      return parseOpenMeteo(data, location, chunk);
    } catch (error) {
      return { sources: chunk.map((provider) => failed(provider, error)), timeZone: location.timeZone || 'UTC' };
    }
  });

  const currentModels = ['ecmwf_ifs025', 'icon_seamless', 'gfs_seamless', 'ukmo_seamless'];
  const currentPromise = Promise.allSettled(currentModels.map(async (model) => {
    const currentParameters = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      current: CURRENT_VARIABLES.join(','),
      timezone: 'auto',
      models: model
    });
    const currentData = await fetchJSON(`https://api.open-meteo.com/v1/forecast?${currentParameters}`, {}, signal);
    const current = {
      time: currentData.current?.time || new Date().toISOString(),
      temperature: toFinite(currentData.current?.temperature_2m),
      apparentTemperature: toFinite(currentData.current?.apparent_temperature),
      humidity: toFinite(currentData.current?.relative_humidity_2m),
      precipitation: toFinite(currentData.current?.precipitation),
      weatherCode: toFinite(currentData.current?.weather_code, 3),
      windSpeed: toFinite(currentData.current?.wind_speed_10m),
      visibility: toFinite(currentData.current?.visibility)
    };
    return { model, current: current.temperature == null ? null : current };
  }));

  const [chunkResults, currentResults] = await Promise.all([Promise.all(chunkPromises), currentPromise]);
  const sources = chunkResults.flatMap((result) => result.sources);
  const timeZone = chunkResults.find((result) => result.sources.some((source) => source.status === 'ok'))?.timeZone
    || location.timeZone || 'UTC';
  for (const result of currentResults) {
    if (result.status !== 'fulfilled' || !result.value.current) continue;
    const source = sources.find((item) => item.providerId === result.value.model);
    if (source) {
      source.current = result.value.current;
    }
  }
  return { sources, timeZone };
}

function failed(provider, error, fetchedAt = new Date().toISOString()) {
  return { providerId: provider.id, status: 'unavailable', error: String(error?.message || error), days: [], hourly: [], fetchedAt };
}

async function fetchMetNo(location, signal) {
  const parameters = new URLSearchParams({ latitude: String(location.latitude), longitude: String(location.longitude), altitude: '0' });
  const data = await fetchJSON(`https://api.met.no/weatherapi/locationforecast/2.0/complete?${parameters}`, {}, signal);
  const timeZone = location.timeZone || 'UTC';
  const hourly = (data.properties?.timeseries || []).map((item) => {
    const instant = item.data?.instant?.details || {};
    const nextHour = item.data?.next_1_hours || {};
    return {
      time: item.time,
      date: localDate(item.time, timeZone),
      hour: localHour(item.time, timeZone),
      temperature: toFinite(instant.air_temperature),
      apparentTemperature: toFinite(instant.air_temperature) != null && toFinite(instant.relative_humidity) != null && toFinite(instant.wind_speed) != null
        ? apparentTemperature(instant.air_temperature, instant.relative_humidity, instant.wind_speed)
        : null,
      humidity: toFinite(instant.relative_humidity),
      precipitation: toFinite(nextHour.details?.precipitation_amount),
      precipitationProbability: toFinite(nextHour.details?.probability_of_precipitation),
      weatherCode: codeFromText(nextHour.summary?.symbol_code),
      windSpeed: toFinite(instant.wind_speed) != null ? instant.wind_speed * 3.6 : null,
      visibility: null
    };
  }).filter((point) => point.temperature != null);
  return { providerId: 'metno_locationforecast', status: 'ok', days: aggregateDays(hourly, timeZone), hourly, current: hourly[0] || null, timeZone, fetchedAt: new Date().toISOString() };
}

function apparentTemperature(temperature, humidity, windSpeed) {
  return temperature + 0.33 * (humidity / 100 * 6.112 * Math.exp(17.67 * temperature / (temperature + 243.5)) - 2) - 0.7 * windSpeed;
}

function nwsWind(text = '') {
  const match = text.match(/([\d.]+)\s*(mph|km\/h|kt|knots)/i);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  return unit === 'mph' ? value * 1.609344 : unit.startsWith('k') ? value * 1.852 : value;
}

async function fetchNws(location, signal) {
  const point = await fetchJSON(`https://api.weather.gov/points/${location.latitude.toFixed(4)},${location.longitude.toFixed(4)}`, {}, signal);
  const forecastUrl = point.properties?.forecastHourly;
  if (!forecastUrl) throw new Error('No NWS hourly forecast for this location');
  const data = await fetchJSON(forecastUrl, {}, signal);
  const periods = data.properties?.periods || [];
  if (!periods.length) throw new Error('NWS returned no forecast periods');
  const timeZone = location.timeZone || data.properties?.timeZone || 'UTC';
  const hourly = periods.map((period) => ({
    time: period.startTime,
    date: localDate(period.startTime, timeZone),
    hour: localHour(period.startTime, timeZone),
    temperature: period.temperatureUnit === 'F' ? (period.temperature - 32) * 5 / 9 : period.temperature,
    apparentTemperature: null,
    humidity: toFinite(period.relativeHumidity?.value),
    precipitationProbability: toFinite(period.probabilityOfPrecipitation?.value),
    precipitation: null,
    weatherCode: codeFromText(period.shortForecast),
    windSpeed: nwsWind(period.windSpeed),
    visibility: null
  })).filter((point) => Number.isFinite(point.temperature));
  const days = aggregateDays(hourly, timeZone);
  const now = Date.now();
  const current = hourly.reduce((closest, point) => Math.abs(new Date(point.time) - now) < Math.abs(new Date(closest.time) - now) ? point : closest, hourly[0]);
  return { providerId: 'nws_forecast', status: 'ok', days, hourly, current, timeZone, fetchedAt: new Date().toISOString() };
}

async function fetchHko(location, signal) {
  const data = await fetchJSON('https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=fnd&lang=en', {}, signal);
  const rows = data.weatherForecast || [];
  if (!rows.length) throw new Error('HKO returned no forecast series');
  const days = rows.map((row) => {
    const humidity = [toFinite(row.forecastMinrh?.value), toFinite(row.forecastMaxrh?.value)].filter(Number.isFinite);
    return {
      date: `${row.forecastDate.slice(0, 4)}-${row.forecastDate.slice(4, 6)}-${row.forecastDate.slice(6, 8)}`,
      high: toFinite(row.forecastMaxtemp?.value),
      low: toFinite(row.forecastMintemp?.value),
      apparentHigh: null,
      apparentLow: null,
      precipitation: null,
      precipitationProbability: null,
      windMax: null,
      humidity: humidity.length ? humidity.reduce((sum, value) => sum + value, 0) / humidity.length : null,
      weatherCode: codeFromText(row.forecastWeather),
      forecast: row.forecastWeather,
      details: row.forecastWind || ''
    };
  }).filter((day) => Number.isFinite(day.high) && Number.isFinite(day.low));
  return { providerId: 'hko_forecast', status: 'ok', days, hourly: [], current: null, timeZone: 'Asia/Hong_Kong', fetchedAt: new Date().toISOString(), issuedAt: data.updateTime || null };
}

function english(value) {
  if (value && typeof value === 'object') return value.en ?? value.value ?? null;
  return value ?? null;
}

function ecccValue(value) {
  if (value && typeof value === 'object') return toFinite(value.value?.en ?? value.value ?? value.en ?? value);
  return toFinite(value);
}

async function fetchEccc(location, signal) {
  const longitudeSpan = 0.45 / Math.max(0.25, Math.cos(location.latitude * Math.PI / 180));
  const parameters = new URLSearchParams({
    f: 'json',
    limit: '10',
    bbox: [location.longitude - longitudeSpan, location.latitude - 0.45, location.longitude + longitudeSpan, location.latitude + 0.45].join(',')
  });
  const data = await fetchJSON(`https://api.weather.gc.ca/collections/citypageweather-realtime/items?${parameters}`, {}, signal);
  const features = [...(data.features || [])].sort((a, b) => {
    const aCoordinates = a.geometry?.coordinates || [Infinity, Infinity];
    const bCoordinates = b.geometry?.coordinates || [Infinity, Infinity];
    return distanceKm(location, { latitude: aCoordinates[1], longitude: aCoordinates[0] })
      - distanceKm(location, { latitude: bCoordinates[1], longitude: bCoordinates[0] });
  });
  const nearest = features[0];
  const coordinates = nearest?.geometry?.coordinates;
  if (!coordinates || distanceKm(location, { latitude: coordinates[1], longitude: coordinates[0] }) > 100) {
    throw new Error('No ECCC city forecast within 100 km');
  }
  const properties = nearest.properties || {};
  const timeZone = location.timeZone || 'UTC';
  const hourly = (properties.hourlyForecastGroup?.hourlyForecasts || []).map((period) => ({
    time: period.timestamp,
    date: localDate(period.timestamp, timeZone),
    hour: localHour(period.timestamp, timeZone),
    temperature: ecccValue(period.temperature),
    apparentTemperature: null,
    humidity: null,
    precipitation: null,
    precipitationProbability: ecccValue(period.lop),
    weatherCode: codeFromText(english(period.condition)),
    windSpeed: ecccValue(period.wind?.speed),
    visibility: null
  })).filter((point) => Number.isFinite(point.temperature));
  const issuedAt = english(properties.forecastGroup?.timestamp) || new Date().toISOString();
  const baseDate = localDate(issuedAt, timeZone);
  const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const baseWeekday = weekdays[new Date(`${baseDate}T12:00:00Z`).getUTCDay()];
  const grouped = new Map();
  for (const forecast of properties.forecastGroup?.forecasts || []) {
    const periodName = String(english(forecast.period?.textForecastName) || '').toLowerCase();
    const weekday = weekdays.find((name) => periodName.includes(name));
    const offset = weekday ? (weekdays.indexOf(weekday) - weekdays.indexOf(baseWeekday) + 7) % 7 : 0;
    const date = dateFromOffset(baseDate, offset);
    const temperatures = forecast.temperatures?.temperature || [];
    const highs = temperatures.filter((item) => english(item.class) === 'high').map(ecccValue).filter(Number.isFinite);
    const lows = temperatures.filter((item) => english(item.class) === 'low').map(ecccValue).filter(Number.isFinite);
    const condition = english(forecast.abbreviatedForecast?.textSummary) || english(forecast.cloudPrecip) || '';
    const details = english(forecast.cloudPrecip) || '';
    const chances = [...details.matchAll(/(\d+)\s*percent/gi)].map((match) => Number(match[1]));
    const precipitation = ecccValue(forecast.precipitation?.accumulation?.amount);
    const winds = (forecast.winds?.periods || []).map((period) => ecccValue(period.speed)).filter(Number.isFinite);
    const existing = grouped.get(date) || {
      date, high: null, low: null, apparentHigh: null, apparentLow: null,
      precipitation: 0, precipitationProbability: null, windMax: null,
      weatherCode: null, forecast: '', partCount: 0, precipitationParts: 0
    };
    if (highs.length) existing.high = existing.high == null ? Math.max(...highs) : Math.max(existing.high, ...highs);
    if (lows.length) existing.low = existing.low == null ? Math.min(...lows) : Math.min(existing.low, ...lows);
    if (precipitation != null) {
      existing.precipitation += precipitation;
      existing.precipitationParts += 1;
    }
    if (chances.length) existing.precipitationProbability = Math.max(existing.precipitationProbability ?? 0, ...chances);
    if (winds.length) existing.windMax = Math.max(existing.windMax ?? 0, ...winds);
    const weatherCode = codeFromText(`${condition} ${details}`);
    existing.weatherCode = existing.weatherCode == null ? weatherCode : mostSevereCode([existing.weatherCode, weatherCode]);
    existing.forecast = [...new Set([existing.forecast, condition].filter(Boolean))].join('; ');
    existing.partCount += 1;
    grouped.set(date, existing);
  }
  const days = [...grouped.values()].filter((day) => Number.isFinite(day.high) && Number.isFinite(day.low)).map((day) => ({
    ...day,
    precipitation: day.precipitationParts === day.partCount ? day.precipitation : null
  }));
  for (const day of days) {
    delete day.partCount;
    delete day.precipitationParts;
  }
  const currentData = properties.currentConditions || {};
  const current = {
    time: english(currentData.timestamp) || new Date().toISOString(),
    temperature: ecccValue(currentData.temperature),
    apparentTemperature: ecccValue(currentData.windChill),
    humidity: ecccValue(currentData.relativeHumidity),
    precipitation: null,
    weatherCode: codeFromText(english(currentData.condition)),
    windSpeed: ecccValue(currentData.wind?.speed),
    visibility: null
  };
  return {
    providerId: 'eccc_forecast', status: 'ok', days, hourly,
    current: current.temperature == null ? null : current,
    timeZone, fetchedAt: new Date().toISOString(), issuedAt,
    coverageName: english(properties.name)
  };
}

const DIRECT_FETCHERS = { metno: fetchMetNo, nws: fetchNws, hko: fetchHko, eccc: fetchEccc };

export async function getForecastSources(location, { signal, allowCache = true } = {}) {
  const cached = allowCache ? readCache(location) : null;
  if (cached?.some((source) => source.status === 'ok')) return { sources: cached, cached: true };
  const applicable = PROVIDERS.filter((provider) => appliesTo(provider, location));
  const retainedSources = readCache(location, 30 * 60 * 1000) || [];
  const results = await Promise.allSettled([
    fetchOpenMeteo(location, signal).catch((error) => OPEN_METEO_MODELS.map((provider) => failed(provider, error))),
    ...applicable.filter((provider) => DIRECT_FETCHERS[provider.kind]).map(async (provider) => {
      if (provider.kind === 'metno') {
        const retained = retainedSources.find((source) => source.providerId === provider.id && source.status === 'ok');
        const age = retained ? Date.now() - new Date(retained.fetchedAt).getTime() : Infinity;
        if (retained && age <= 30 * 60 * 1000) return { ...retained, stale: age > CACHE_TTL };
      }
      try {
        return await DIRECT_FETCHERS[provider.kind](location, signal);
      } catch (error) {
        return failed(provider, error);
      }
    })
  ]);
  const sources = results.flatMap((result) => {
    if (result.status !== 'fulfilled') return [];
    if (Array.isArray(result.value)) return result.value;
    if (result.value?.providerId) return [result.value];
    return result.value?.sources || [];
  });
  if (!sources.some((source) => source.status === 'ok')) {
    throw new Error('Weather services could not be reached. Check your connection and try again.');
  }
  writeCache(location, sources);
  return { sources, cached: false };
}

export function bestHourlySource(sources) {
  return sources.filter((source) => source.status === 'ok' && source.hourly.length)
    .sort((a, b) => b.hourly.length - a.hourly.length)[0] || null;
}
