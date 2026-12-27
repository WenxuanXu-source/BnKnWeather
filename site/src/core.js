export const WMO_CODES = {
  0: ['Clear sky', 'clear'],
  1: ['Mainly clear', 'partly'],
  2: ['Partly cloudy', 'partly'],
  3: ['Overcast', 'cloudy'],
  45: ['Fog', 'fog'],
  48: ['Rime fog', 'fog'],
  51: ['Light drizzle', 'rain'],
  53: ['Drizzle', 'rain'],
  55: ['Heavy drizzle', 'rain'],
  56: ['Freezing drizzle', 'sleet'],
  57: ['Freezing drizzle', 'sleet'],
  61: ['Light rain', 'rain'],
  63: ['Rain', 'rain'],
  65: ['Heavy rain', 'rain'],
  66: ['Freezing rain', 'sleet'],
  67: ['Heavy freezing rain', 'sleet'],
  71: ['Light snow', 'snow'],
  73: ['Snow', 'snow'],
  75: ['Heavy snow', 'snow'],
  77: ['Snow grains', 'snow'],
  80: ['Light showers', 'rain'],
  81: ['Rain showers', 'rain'],
  82: ['Heavy showers', 'rain'],
  85: ['Snow showers', 'snow'],
  86: ['Heavy snow showers', 'snow'],
  95: ['Thunderstorm', 'storm'],
  96: ['Thunderstorm with hail', 'storm'],
  99: ['Severe thunderstorm', 'storm']
};

export function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

export function toFinite(value, fallback = null) {
  if (value == null || value === '' || typeof value === 'boolean') return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function celsiusToDisplay(value, unit) {
  return unit === 'F' ? value * 9 / 5 + 32 : value;
}

export function displayTemperature(value, unit = 'C') {
  return `${Math.round(celsiusToDisplay(value, unit))}°`;
}

export function displayTemperatureDifference(value, unit = 'C') {
  return `${Math.round(value * (unit === 'F' ? 9 / 5 : 1))}°`;
}

export function windDisplay(kph, unit = 'C') {
  return `${Math.round(unit === 'F' ? kph * 0.621371 : kph)} ${unit === 'F' ? 'mph' : 'km/h'}`;
}

export function precipitationDisplay(mm, unit = 'C') {
  return `${(unit === 'F' ? mm / 25.4 : mm).toFixed(unit === 'F' ? 2 : 1)} ${unit === 'F' ? 'in' : 'mm'}`;
}

export function descriptionForCode(code) {
  return WMO_CODES[code]?.[0] || 'Conditions unavailable';
}

export function categoryForCode(code) {
  return WMO_CODES[code]?.[1] || 'unknown';
}

export function codeFromText(text = '') {
  const value = text.toLowerCase();
  if (/thunder|storm/.test(value)) return 95;
  if (/snow|sleet|freezing/.test(value)) return 73;
  if (/fog|mist|haze/.test(value)) return 45;
  if (/rain|shower|drizzle/.test(value)) return 63;
  if (/overcast/.test(value)) return 3;
  if (/cloud/.test(value)) return 2;
  if (/sunny|clear/.test(value)) return 0;
  return 3;
}

export function mostSevereCode(codes) {
  const valid = codes.filter(Number.isFinite);
  if (!valid.length) return null;
  const severity = (code) => {
    if (code >= 95) return 8;
    if (code >= 71 && code <= 77) return 7;
    if (code >= 85) return 6;
    if (code >= 65) return 5;
    if (code >= 56) return 4;
    if (code >= 61) return 3;
    if (code >= 51) return 2;
    if (code === 3) return 1;
    return 0;
  };
  return valid.reduce((worst, code) => severity(code) > severity(worst) ? code : worst, 0);
}

export function weightedQuantile(values, quantile) {
  const entries = values
    .filter((entry) => Number.isFinite(entry.value) && entry.weight > 0)
    .map((entry) => ({ value: entry.value, weight: entry.weight }))
    .sort((a, b) => a.value - b.value);
  if (!entries.length) return null;
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  let accumulated = 0;
  for (const entry of entries) {
    accumulated += entry.weight;
    if (accumulated >= total * quantile) return entry.value;
  }
  return entries[entries.length - 1].value;
}

export function weightedMean(values) {
  const entries = values.filter((entry) => Number.isFinite(entry.value) && entry.weight > 0);
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  return total ? entries.reduce((sum, entry) => sum + entry.value * entry.weight, 0) / total : null;
}

export function localDate(time, timeZone) {
  if (typeof time === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(time)) return time;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date(time));
    const part = (type) => parts.find((item) => item.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return typeof time === 'string' ? time.slice(0, 10) : new Date(time).toISOString().slice(0, 10);
  }
}

export function localHour(time, timeZone) {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(time)));
  } catch {
    return new Date(time).getUTCHours();
  }
}

export function dateFromOffset(baseDate, offset) {
  const date = new Date(`${baseDate.slice(0, 10)}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function aggregateDays(hourly, timeZone) {
  const grouped = new Map();
  for (const point of hourly) {
    if (!point || !Number.isFinite(point.temperature)) continue;
    const date = point.date || localDate(point.time, timeZone);
    if (!grouped.has(date)) grouped.set(date, []);
    grouped.get(date).push(point);
  }
  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, points]) => {
    const temperatures = points.map((point) => point.temperature);
    const apparent = points.map((point) => point.apparentTemperature).filter(Number.isFinite);
    const precipitation = points.map((point) => point.precipitation).filter(Number.isFinite);
    const precipProbabilities = points.map((point) => point.precipitationProbability).filter(Number.isFinite);
    const wind = points.map((point) => point.windSpeed).filter(Number.isFinite);
    const humidity = weightedMean(points.map((point) => ({ value: point.humidity, weight: 1 })));
    return {
      date,
      high: Math.max(...temperatures),
      low: Math.min(...temperatures),
      apparentHigh: apparent.length ? Math.max(...apparent) : null,
      apparentLow: apparent.length ? Math.min(...apparent) : null,
      precipitation: precipitation.length ? precipitation.reduce((sum, value) => sum + value, 0) : null,
      precipitationProbability: precipProbabilities.length ? Math.max(...precipProbabilities) : null,
      windMax: wind.length ? Math.max(...wind) : null,
      humidity: humidity == null ? null : Math.round(humidity),
      weatherCode: mostSevereCode(points.map((point) => point.weatherCode)),
      hours: points.length
    };
  });
}

export function calibrationReliability(calibration, providerId, dayIndex) {
  const byHorizon = calibration?.horizonReliabilities?.[providerId];
  if (Array.isArray(byHorizon) && byHorizon.length) {
    if (dayIndex >= byHorizon.length) return 1;
    const index = Math.max(0, dayIndex);
    return Number.isFinite(byHorizon[index]) ? byHorizon[index] : 1;
  }
  const overall = calibration?.reliabilities?.[providerId];
  return Number.isFinite(overall) ? overall : 1;
}

export function sourceWeight(provider, dayIndex, reliability = 1, localBonus = 1) {
  const base = (provider.priorSkill || 0.9) * reliability * localBonus;
  const decay = Math.exp((dayIndex / Math.max(2, provider.horizonDays || 15)) * 0.75);
  return base / decay;
}

export function groupWeights(entries) {
  const families = new Map();
  for (const entry of entries) {
    if (!Number.isFinite(entry.day?.high) || entry.weight <= 0) continue;
    const family = entry.family || entry.provider.family;
    if (!families.has(family)) families.set(family, []);
    families.get(family).push(entry);
  }
  const adjusted = new Map();
  for (const members of families.values()) {
    const total = members.reduce((sum, member) => sum + member.weight, 0);
    const familyWeight = Math.max(...members.map((member) => member.weight));
    for (const member of members) adjusted.set(member.provider.id, familyWeight * member.weight / total);
  }
  return adjusted;
}

export function analyseDay(dayIndex, sources, providers, calibration = {}) {
  const today = sources[0]?.days?.[0]?.date;
  const date = sources.find((source) => source.days[dayIndex])?.days[dayIndex]?.date || dateFromOffset(today || new Date().toISOString(), dayIndex);
  const entries = [];
  for (const source of sources) {
    const provider = providers.find((item) => item.id === source.providerId);
    const day = source.days?.find((item) => item.date === date);
    if (!provider || !day) continue;
    const reliability = calibrationReliability(calibration, provider.id, dayIndex);
    const weight = sourceWeight(provider, dayIndex, reliability, provider.local ? 1.08 : 1);
    entries.push({ provider, source, day, weight, family: provider.family });
  }
  const weights = groupWeights(entries);
  const adjustedEntries = entries.map((entry) => ({ ...entry, adjustedWeight: weights.get(entry.provider.id) || 0 }));
  const available = adjustedEntries.filter((entry) => entry.adjustedWeight > 0);
  if (!available.length) return null;

  const temperatureEntries = available.map((entry) => ({ value: entry.day.high, weight: entry.adjustedWeight }));
  const low = weightedQuantile(available.map((entry) => ({ value: entry.day.low, weight: entry.adjustedWeight })), 0.5);
  const high = weightedQuantile(temperatureEntries, 0.5);
  const highRange = [
    weightedQuantile(temperatureEntries, 0.1),
    weightedQuantile(temperatureEntries, 0.9)
  ];
  const lowRange = [
    weightedQuantile(available.map((entry) => ({ value: entry.day.low, weight: entry.adjustedWeight })), 0.1),
    weightedQuantile(available.map((entry) => ({ value: entry.day.low, weight: entry.adjustedWeight })), 0.9)
  ];
  const totalWeight = available.reduce((sum, entry) => sum + entry.adjustedWeight, 0);
  const categories = new Map();
  let rainWeight = 0;
  let heavyRainWeight = 0;
  let snowWeight = 0;
  let precipitationMean = 0;
  let precipitationProbabilityMean = 0;
  let windMean = 0;
  let precipitationWeight = 0;
  let probabilityWeight = 0;
  let windWeight = 0;
  for (const entry of available) {
    const share = entry.adjustedWeight / totalWeight;
    const category = categoryForCode(entry.day.weatherCode);
    categories.set(category, (categories.get(category) || 0) + share);
    if (['rain', 'storm', 'sleet'].includes(category)) rainWeight += share;
    if ((entry.day.precipitation ?? 0) >= 10 || [65, 67, 82, 95, 96, 99].includes(entry.day.weatherCode)) heavyRainWeight += share;
    if (['snow', 'sleet'].includes(category)) snowWeight += share;
    if (Number.isFinite(entry.day.precipitation)) {
      precipitationMean += entry.day.precipitation * share;
      precipitationWeight += share;
    }
    if (Number.isFinite(entry.day.precipitationProbability)) {
      precipitationProbabilityMean += entry.day.precipitationProbability * share;
      probabilityWeight += share;
    }
    if (Number.isFinite(entry.day.windMax)) {
      windMean += entry.day.windMax * share;
      windWeight += share;
    }
  }
  precipitationMean = precipitationWeight ? precipitationMean / precipitationWeight : null;
  precipitationProbabilityMean = probabilityWeight ? precipitationProbabilityMean / probabilityWeight : null;
  windMean = windWeight ? windMean / windWeight : null;
  const dominant = [...categories.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const medianDeviation = available.reduce((sum, entry) => sum + Math.abs(entry.day.high - high) * entry.adjustedWeight, 0) / totalWeight;
  const temperatureAgreement = clamp(1 - medianDeviation / 8);
  const conditionAgreement = clamp((categories.get(dominant) || 0) * 1.35);
  const familyCount = new Set(available.map((entry) => entry.family)).size;
  const expectedFamilies = new Set(entries.map((entry) => entry.family)).size || 1;
  const coverage = familyCount / expectedFamilies;
  const horizonFactor = clamp(1 - dayIndex / 25, 0.35, 1);
  const rawConfidence = Math.round(100 * (0.4 * temperatureAgreement + 0.35 * conditionAgreement + 0.25 * coverage) * horizonFactor);
  const confidenceCap = [0, 60, 80, 100][Math.min(3, familyCount)];
  const confidence = Math.min(rawConfidence, confidenceCap);
  const labels = {
    clear: 'Mostly clear',
    partly: 'Partly cloudy',
    cloudy: 'Cloudy',
    fog: 'Foggy periods',
    rain: 'Rain at times',
    snow: 'Snow at times',
    sleet: 'Sleet or freezing rain',
    storm: 'Thunderstorms possible',
    unknown: 'Mixed conditions'
  };
  return {
    date,
    high,
    low,
    highRange,
    lowRange,
    precipitation: precipitationMean,
    precipitationProbability: precipitationProbabilityMean,
    precipitationChance: Math.round(Math.max(rainWeight * 100, precipitationProbabilityMean ?? 0)),
    heavyRainChance: Math.round(heavyRainWeight * 100),
    snowChance: Math.round(snowWeight * 100),
    windMax: windMean,
    category: dominant,
    description: labels[dominant],
    weatherCode: categoryCode(dominant),
    confidence,
    temperatureAgreement: Math.round(temperatureAgreement * 100),
    conditionAgreement: Math.round(conditionAgreement * 100),
    coverage: Math.round(coverage * 100),
    sourceCount: available.length,
    familyCount,
    spread: Math.max(...available.map((entry) => entry.day.high)) - Math.min(...available.map((entry) => entry.day.high)),
    entries: adjustedEntries.sort((a, b) => b.adjustedWeight - a.adjustedWeight)
  };
}

function categoryCode(category) {
  return ({ clear: 0, partly: 2, cloudy: 3, fog: 45, rain: 63, snow: 73, sleet: 66, storm: 95, unknown: 3 })[category] || 3;
}

export function analyseCurrent(sources, providers) {
  const entries = sources
    .map((source) => {
      const provider = providers.find((item) => item.id === source.providerId);
      return provider && source.current?.temperature != null ? { provider, source, current: source.current } : null;
    })
    .filter(Boolean);
  if (!entries.length) return null;
  const weights = groupWeights(entries.map((entry) => ({ ...entry, day: { high: entry.current.temperature }, weight: entry.provider.priorSkill || 0.9, family: entry.provider.family })));
  const total = entries.reduce((sum, entry) => sum + (weights.get(entry.provider.id) || 0), 0);
  const mean = (key, fallback = null) => {
    const values = entries.filter((entry) => Number.isFinite(entry.current[key]));
    const sum = values.reduce((result, entry) => result + entry.current[key] * (weights.get(entry.provider.id) || 0), 0);
    const weight = values.reduce((result, entry) => result + (weights.get(entry.provider.id) || 0), 0);
    return weight ? sum / weight : fallback;
  };
  const temperatures = entries.map((entry) => ({ value: entry.current.temperature, weight: weights.get(entry.provider.id) || 0 }));
  const categories = new Map();
  entries.forEach((entry) => {
    const share = (weights.get(entry.provider.id) || 0) / total;
    const category = categoryForCode(entry.current.weatherCode);
    categories.set(category, (categories.get(category) || 0) + share);
  });
  const category = [...categories.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return {
    temperature: weightedQuantile(temperatures, 0.5),
    apparentTemperature: mean('apparentTemperature'),
    humidity: mean('humidity'),
    windSpeed: mean('windSpeed'),
    precipitation: mean('precipitation'),
    visibility: mean('visibility'),
    category,
    weatherCode: categoryCode(category),
    description: ({ clear: 'Clear sky', partly: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Foggy', rain: 'Rain', snow: 'Snow', sleet: 'Sleet', storm: 'Thunderstorms', unknown: 'Mixed conditions' })[category],
    low: Math.min(...temperatures.map((entry) => entry.value)),
    high: Math.max(...temperatures.map((entry) => entry.value)),
    sourceCount: entries.length,
    familyCount: new Set(entries.map((entry) => entry.provider.family)).size
  };
}

export function agreementLabel(score) {
  if (score >= 80) return 'Strong agreement';
  if (score >= 60) return 'Good agreement';
  if (score >= 40) return 'Mixed signals';
  return 'Low agreement';
}

export function formatDay(date, options = {}) {
  const { weekday = 'short', day = 'numeric', month = 'short', ...rest } = options;
  return new Intl.DateTimeFormat('en-GB', {
    weekday,
    day,
    month,
    timeZone: 'UTC',
    ...rest
  }).format(new Date(`${date}T12:00:00Z`));
}

export function formatLocalTime(timeZone, date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(date);
}

export function formatUpdated(timestamp) {
  const elapsed = Math.max(0, Date.now() - new Date(timestamp).getTime());
  if (elapsed < 60_000) return 'just now';
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)} min ago`;
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(timestamp));
}

export function distanceKm(a, b) {
  const toRadians = (degrees) => degrees * Math.PI / 180;
  const deltaLat = toRadians(b.latitude - a.latitude);
  const deltaLon = toRadians(b.longitude - a.longitude);
  const value = Math.sin(deltaLat / 2) ** 2 + Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(deltaLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}
