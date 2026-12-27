import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildModelSeries, buildWidgetSnapshot, chipName, clockNow, fmtMD, fmtMonthDay, fmtWeekdayLong,
  fmtWeekdayShort, monotonePath, polyBand, polyPath, shortDesc, specialDayTag, tableName
} from '../site/src/ensemble.js';
import { OPEN_METEO_MODELS } from '../site/src/providers.js';

const DATES = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'];

function fakeSources() {
  return [
    {
      providerId: 'ecmwf_ifs025', status: 'ok',
      days: DATES.map((date, i) => ({ date, high: 8 + i, low: 2 + i, precipitationProbability: 20 + i * 5, weatherCode: 3 }))
    },
    {
      providerId: 'gfs_seamless', status: 'ok',
      days: DATES.map((date, i) => ({ date, high: 10 + i, low: 4 + i, precipitationProbability: 10, weatherCode: 2 }))
    },
    // A model that only covers the first two days must not poison the band.
    {
      providerId: 'icon_seamless', status: 'ok',
      days: DATES.slice(0, 2).map((date, i) => ({ date, high: 6 + i, low: 0, precipitationProbability: 70, weatherCode: 61 }))
    },
    { providerId: 'jma_seamless', status: 'error', days: [] }
  ];
}

function fakeAnalyses() {
  return DATES.map((date, i) => ({
    date,
    high: 9 + i,
    low: 3 + i,
    highRange: [8 + i, 10 + i],
    lowRange: [2 + i, 4 + i],
    precipitationChance: 25,
    heavyRainChance: 5,
    snowChance: 0,
    precipitation: 0.4,
    confidence: 70 - i,
    spread: 2,
    coverage: 80,
    sourceCount: 3,
    familyCount: 3,
    weatherCode: 3,
    description: 'Overcast',
    entries: []
  }));
}

test('monotonePath never overshoots the data extrema', () => {
  const points = [[0, 10], [40, 2], [80, 14], [120, 6]];
  const d = monotonePath(points);
  assert.match(d, /^M0\.0,10\.0 C/);
  const segments = d.slice(1).split(' C').slice(1);
  assert.equal(segments.length, points.length - 1);
  segments.forEach((segment, i) => {
    const nums = segment.split(' ').map((pair) => pair.split(',').map(Number));
    const y0 = points[i][1];
    const y1 = points[i + 1][1];
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    for (const [, cy] of nums.slice(0, 2)) {
      assert.ok(cy >= lo - 1e-9 && cy <= hi + 1e-9, `control point ${cy} escapes [${lo}, ${hi}]`);
    }
  });
});

test('monotonePath tolerates degenerate input', () => {
  assert.equal(monotonePath([]), '');
  assert.equal(monotonePath([[5, 5]]), 'M5.0,5.0');
  assert.equal(monotonePath([[0, 0], [0, 4]]), 'M0.0,0.0 C0.0,1.3 0.0,2.7 0.0,4.0');
  assert.equal(monotonePath(null), '');
});

test('polyPath and polyBand build closed straight geometry', () => {
  assert.equal(polyPath([[0, 0], [10, 5]]), 'M0.0,0.0 L10.0,5.0');
  assert.equal(polyBand([[0, 0], [10, 5]], [[0, 4], [10, 9]]), 'M0.0,0.0 L10.0,5.0 L10.0,9.0 L0.0,4.0 Z');
  assert.equal(polyBand([[0, 0]], [[0, 4], [10, 9]]), '');
});

test('buildModelSeries aligns every model to the analysis dates', () => {
  const series = buildModelSeries(OPEN_METEO_MODELS, fakeSources(), fakeAnalyses(), 5, 'high');
  assert.deepEqual(series.dates, DATES);
  assert.equal(series.rows.length, OPEN_METEO_MODELS.length);
  assert.deepEqual(series.consensus, [9, 10, 11, 12, 13]);

  const ecmwf = series.rows.find((r) => r.provider.id === 'ecmwf_ifs025');
  assert.deepEqual(ecmwf.values, [8, 9, 10, 11, 12]);

  const icon = series.rows.find((r) => r.provider.id === 'icon_seamless');
  assert.deepEqual(icon.values, [6, 7, null, null, null], 'short-horizon models stay null, never zero');

  const failed = series.rows.find((r) => r.provider.id === 'jma_seamless');
  assert.deepEqual(failed.values, [null, null, null, null, null]);

  assert.deepEqual(series.minBand, [6, 7, 10, 11, 12]);
  assert.deepEqual(series.maxBand, [10, 11, 12, 13, 14]);
});

test('buildModelSeries can plot the low field too', () => {
  const series = buildModelSeries(OPEN_METEO_MODELS, fakeSources(), fakeAnalyses(), 3, 'low');
  assert.deepEqual(series.consensus, [3, 4, 5]);
  assert.deepEqual(series.rows.find((r) => r.provider.id === 'gfs_seamless').values, [4, 5, 6]);
});

test('specialDayTag flags rain, trends and disagreement only', () => {
  const base = fakeAnalyses()[0];
  assert.equal(specialDayTag({ ...base, precipitationChance: 80, precipitation: 4 }), 'Wet day');
  assert.equal(specialDayTag({ ...base, high: 16 }, { ...base, high: 9 }), 'Warming trend');
  assert.equal(specialDayTag({ ...base, high: 2 }, { ...base, high: 9 }), 'Cooling trend');
  assert.equal(specialDayTag({ ...base, spread: 9 }), 'Wide model spread');
  assert.equal(specialDayTag(base), '');
  assert.equal(specialDayTag(null), '');
});

test('buildWidgetSnapshot produces the shape the Android widget reads', () => {
  const snapshot = buildWidgetSnapshot({
    location: { name: 'London', country: 'United Kingdom', region: 'England', countryCode: 'GB', latitude: 51.5, longitude: -0.12, timeZone: 'Europe/London' },
    current: { temperature: 7.4, apparentTemperature: 4.1, weatherCode: 61, sourceCount: 4, familyCount: 4 },
    analyses: fakeAnalyses(),
    sources: fakeSources(),
    openMeteoProviders: OPEN_METEO_MODELS,
    unit: 'C',
    dark: true
  });
  assert.equal(snapshot.v, 1);
  assert.equal(snapshot.name, 'London');
  assert.equal(snapshot.unit, 'C');
  assert.equal(snapshot.temp, 7);
  assert.equal(snapshot.feels, 4);
  assert.equal(snapshot.code, 61);
  assert.equal(snapshot.cond, 'Light rain');
  assert.equal(snapshot.hi, 9);
  assert.equal(snapshot.lo, 3);
  assert.equal(snapshot.hMin, 6);
  assert.equal(snapshot.hMax, 10);
  assert.equal(snapshot.agree, 'Good agreement');
  assert.equal(snapshot.sources, 4);
  assert.equal(snapshot.families, 4);
  assert.equal(snapshot.days.length, 4);
  assert.equal(snapshot.days[0].label, 'Today');
  assert.equal(snapshot.days[1].label, fmtWeekdayShort(DATES[1]));
  assert.deepEqual(snapshot.days[0], { label: 'Today', hi: 9, lo: 3, code: 3, rain: 25 });
  assert.match(snapshot.updatedAt, /^\d{2}:\d{2}$/);
});

test('buildWidgetSnapshot converts to Fahrenheit and survives missing current data', () => {
  const snapshot = buildWidgetSnapshot({
    location: { name: 'London', timeZone: 'Europe/London' },
    current: null,
    analyses: fakeAnalyses(),
    sources: fakeSources(),
    openMeteoProviders: OPEN_METEO_MODELS,
    unit: 'F',
    dark: false
  });
  assert.equal(snapshot.unit, 'F');
  assert.equal(snapshot.dark, false);
  assert.equal(snapshot.hi, 48); // 9 °C
  assert.equal(snapshot.lo, 37); // 3 °C
  assert.equal(snapshot.days[0].hi, 48);
  assert.equal(typeof snapshot.temp, 'number');
  assert.equal(buildWidgetSnapshot({ analyses: [], sources: [], openMeteoProviders: OPEN_METEO_MODELS }), null);
});

test('names and dates are rendered for the English serif UI', () => {
  assert.equal(chipName({ id: 'meteofrance_seamless', name: 'Météo-France' }), 'M-Fr');
  assert.equal(tableName({ id: 'meteofrance_seamless', name: 'Météo-France' }), 'Météo-Fr');
  assert.equal(tableName({ id: 'hko_forecast', shortName: 'HKO', name: 'Hong Kong Observatory' }), 'HKO');
  assert.equal(chipName(null), '');
  assert.equal(fmtMD('2026-12-28'), '12/28');
  assert.equal(fmtMonthDay('2027-01-01'), 'Jan 1');
  assert.equal(fmtWeekdayShort('2026-12-28'), 'Mon');
  assert.equal(fmtWeekdayLong('2026-12-28'), 'Monday');
  assert.equal(shortDesc(95), 'Thunderstorm');
  assert.equal(shortDesc(66), 'Freezing rain');
  assert.equal(shortDesc(85), 'Snow showers');
  assert.equal(shortDesc(3), 'Overcast');
  assert.match(clockNow('UTC'), /^\d{2}:\d{2}$/);
});
