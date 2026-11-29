import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateDays, analyseDay, calibrationReliability, displayTemperature, displayTemperatureDifference,
  groupWeights, localDate, toFinite, weightedQuantile, windDisplay
} from '../site/src/core.js';
import { OPEN_METEO_MODELS, PROVIDERS, appliesTo } from '../site/src/providers.js';

const day = (date, high, code = 2, precipitation = 0) => ({
  date, high, low: high - 7, apparentHigh: high + 1, apparentLow: high - 8,
  precipitation, precipitationProbability: precipitation ? 70 : 10, windMax: 15,
  weatherCode: code, hours: 24
});

test('weighted median is robust to an extreme source', () => {
  const result = weightedQuantile([
    { value: 5, weight: 1 }, { value: 10, weight: 1 }, { value: 10, weight: 1 }, { value: 90, weight: 0.2 }
  ], 0.5);
  assert.equal(result, 10);
});

test('correlated providers receive one family-level influence', () => {
  const entries = [
    { provider: { id: 'a' }, family: 'shared', weight: 1, day: { high: 10 } },
    { provider: { id: 'b' }, family: 'shared', weight: 1, day: { high: 10 } },
    { provider: { id: 'c' }, family: 'independent', weight: 1, day: { high: 14 } }
  ];
  const weights = groupWeights(entries);
  assert.ok(Math.abs(weights.get('a') + weights.get('b') - weights.get('c')) < 0.001);
});

test('missing values stay unavailable instead of becoming zero', () => {
  assert.equal(toFinite(null), null);
  assert.equal(toFinite(false), null);
  const days = aggregateDays([{
    time: '2026-11-29T12:00:00Z', date: '2026-11-29', hour: 12,
    temperature: 8, precipitation: null, precipitationProbability: null,
    windSpeed: null, humidity: null, weatherCode: 2
  }], 'UTC');
  assert.equal(days[0].precipitation, null);
  assert.equal(days[0].precipitationProbability, null);
  assert.equal(days[0].windMax, null);
  assert.equal(days[0].humidity, null);
});

test('consensus means exclude unavailable measurements', () => {
  const providers = [
    { id: 'a', name: 'A', priorSkill: 0.95, horizonDays: 16, family: 'a' },
    { id: 'b', name: 'B', priorSkill: 0.94, horizonDays: 16, family: 'b' }
  ];
  const sources = [
    { providerId: 'a', days: [{ ...day('2026-11-29', 10, 61), precipitation: null, precipitationProbability: null, windMax: null }] },
    { providerId: 'b', days: [{ ...day('2026-11-29', 12, 0), precipitation: 4, precipitationProbability: null, windMax: 20 }] }
  ];
  const analysis = analyseDay(0, sources, providers);
  assert.equal(analysis.precipitation, 4);
  assert.equal(analysis.precipitationProbability, null);
  assert.equal(analysis.windMax, 20);
});

test('daily aggregation uses the location calendar day', () => {
  const days = aggregateDays([
    { time: '2026-11-29T23:00:00Z', date: '2026-11-30', hour: 1, temperature: 8, precipitation: 1, precipitationProbability: 40, weatherCode: 2 },
    { time: '2026-11-30T12:00:00Z', date: '2026-11-30', hour: 13, temperature: 12, precipitation: 2, precipitationProbability: 80, weatherCode: 61 }
  ], 'Asia/Tokyo');
  assert.equal(days.length, 1);
  assert.equal(days[0].date, '2026-11-30');
  assert.equal(days[0].high, 12);
  assert.equal(days[0].low, 8);
  assert.equal(days[0].precipitation, 3);
  assert.equal(days[0].precipitationProbability, 80);
  assert.equal(days[0].weatherCode, 61);
});

test('consensus exposes uncertainty and source attribution', () => {
  const providers = [
    { id: 'a', name: 'A', priorSkill: 0.95, horizonDays: 16, family: 'a' },
    { id: 'b', name: 'B', priorSkill: 0.94, horizonDays: 16, family: 'b' }
  ];
  const sources = [
    { providerId: 'a', days: [day('2026-11-29', 10, 61, 2)] },
    { providerId: 'b', days: [day('2026-11-29', 12, 63, 3)] }
  ];
  const analysis = analyseDay(0, sources, providers);
  assert.equal(analysis.high, 10);
  assert.equal(analysis.low, 3);
  assert.equal(analysis.sourceCount, 2);
  assert.equal(analysis.familyCount, 2);
  assert.equal(analysis.category, 'rain');
  assert.ok(analysis.confidence > 50 && analysis.confidence <= 100);
  assert.equal(analysis.entries.length, 2);
});

test('a single model family cannot imply near-certainty', () => {
  const providers = [{ id: 'a', name: 'A', priorSkill: 0.99, horizonDays: 16, family: 'a' }];
  const analysis = analyseDay(0, [{ providerId: 'a', days: [day('2026-11-29', 10)] }], providers);
  assert.ok(analysis.confidence <= 60);
});

test('long-lead verified reliability is used when available', () => {
  const calibration = { horizonReliabilities: { model: [1.1, 1.05, 0.95, 0.9, 0.85, 0.8, 0.75] } };
  assert.equal(calibrationReliability(calibration, 'model', 1), 1.05);
  assert.equal(calibrationReliability(calibration, 'model', 6), 0.75);
  assert.equal(calibrationReliability(calibration, 'model', 15), 1);
  assert.equal(calibrationReliability(calibration, 'unknown', 1), 1);
});

test('regional services only apply inside their service areas', () => {
  const nws = PROVIDERS.find((provider) => provider.id === 'nws_forecast');
  const hko = PROVIDERS.find((provider) => provider.id === 'hko_forecast');
  const eccc = PROVIDERS.find((provider) => provider.id === 'eccc_forecast');
  assert.equal(appliesTo(eccc, { countryCode: 'CA' }), true);
  assert.equal(appliesTo(eccc, { countryCode: 'US' }), false);
  assert.equal(appliesTo(nws, { countryCode: 'US' }), true);
  assert.equal(appliesTo(nws, { countryCode: 'GB' }), false);
  assert.equal(appliesTo(hko, { latitude: 22.3, longitude: 114.17 }), true);
  assert.equal(appliesTo(hko, { latitude: 35.7, longitude: 139.7 }), false);
});

test('display conversions preserve units', () => {
  assert.equal(displayTemperature(20, 'C'), '20°');
  assert.equal(displayTemperature(20, 'F'), '68°');
  assert.equal(displayTemperatureDifference(5, 'F'), '9°');
  assert.equal(displayTemperatureDifference(5, 'C'), '5°');
  assert.equal(windDisplay(10, 'F'), '6 mph');
  assert.equal(localDate('2026-01-01T00:30:00Z', 'Asia/Tokyo'), '2026-01-01');
});

test('provider registry excludes retired BOM and KMA feeds', () => {
  assert.ok(OPEN_METEO_MODELS.length >= 12);
  assert.ok(OPEN_METEO_MODELS.every((provider) => !provider.apiModel.includes('bom') && !provider.apiModel.includes('kma')));
  assert.equal(new Set(OPEN_METEO_MODELS.map((provider) => provider.family)).size, OPEN_METEO_MODELS.length);
});
