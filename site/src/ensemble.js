// Pure chart and widget-snapshot helpers for the v1.1 Ensemble view and Android home-screen widget.
import { agreementLabel, celsiusToDisplay, categoryForCode } from './core.js';

export const CHIP_SHORT = {
  ecmwf_ifs025: 'ECMWF',
  gfs_seamless: 'GFS',
  icon_seamless: 'ICON',
  ukmo_seamless: 'UKMO',
  meteofrance_seamless: 'M-Fr',
  gem_seamless: 'GEM',
  jma_seamless: 'JMA',
  cma_grapes_global: 'CMA',
  metno_seamless: 'MET',
  knmi_seamless: 'KNMI',
  dmi_seamless: 'DMI',
  geosphere_seamless: 'GeoS'
};

export const TABLE_SHORT = {
  ecmwf_ifs025: 'ECMWF',
  gfs_seamless: 'NOAA GFS',
  icon_seamless: 'DWD ICON',
  ukmo_seamless: 'Met Office',
  meteofrance_seamless: 'Météo-Fr',
  gem_seamless: 'Canada GEM',
  jma_seamless: 'JMA',
  cma_grapes_global: 'CMA',
  metno_seamless: 'MET Norway',
  knmi_seamless: 'KNMI',
  dmi_seamless: 'DMI',
  geosphere_seamless: 'GeoSphere'
};

const WK_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WK_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const SHORT_DESC = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Fog', 48: 'Fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 95: 'Thunderstorm', 96: 'Storm', 99: 'Storm'
};

export function shortDesc(code) {
  const n = Number(code);
  if (SHORT_DESC[n]) return SHORT_DESC[n];
  if (n >= 56 && n <= 67) return 'Freezing rain';
  if (n >= 85 && n <= 86) return 'Snow showers';
  return 'Mixed';
}

export function chipName(provider) {
  return CHIP_SHORT[provider?.id] || (provider?.name || '').slice(0, 6);
}

export function tableName(provider) {
  return TABLE_SHORT[provider?.id] || provider?.shortName || provider?.name || provider?.id || 'Source';
}

// Local clock string (HH:mm) in the place's own time zone — the widget shows it verbatim.
export function clockNow(timeZone) {
  try {
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: timeZone || undefined }).format(new Date());
  } catch { return ''; }
}

function utcDate(dateStr) {
  return new Date(`${String(dateStr).slice(0, 10)}T12:00:00Z`);
}

export function fmtMD(dateStr) {
  const d = utcDate(dateStr);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

export function fmtMonthDay(dateStr) {
  const d = utcDate(dateStr);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function fmtWeekdayShort(dateStr) {
  return WK_SHORT[utcDate(dateStr).getUTCDay()];
}

export function fmtWeekdayLong(dateStr) {
  return WK_FULL[utcDate(dateStr).getUTCDay()];
}

// toFixed can emit "-0.0" for tiny negative values; path data stays canonical without it.
const num = (v) => {
  const text = v.toFixed(1);
  return text === '-0.0' ? '0.0' : text;
};

export function polyPath(pts) {
  if (!pts || !pts.length) return '';
  return `M${pts.map((p) => `${num(p[0])},${num(p[1])}`).join(' L')}`;
}

export function polyBand(up, dn) {
  if (!up?.length || !dn?.length || up.length !== dn.length) return '';
  return `${polyPath([...up, ...dn.slice().reverse()])} Z`;
}

// Fritsch-Carlson monotone cubic Hermite -> Bezier (never overshoots data extrema).
export function monotonePath(points) {
  const pts = (points || []).filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const n = pts.length;
  if (!n) return '';
  if (n === 1) return `M${num(pts[0][0])},${num(pts[0][1])}`;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const dxs = [];
  const ms = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1] - xs[i] || 1e-6;
    dxs.push(dx);
    ms.push((ys[i + 1] - ys[i]) / dx);
  }
  const t = new Array(n).fill(0);
  t[0] = ms[0];
  t[n - 1] = ms[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (ms[i - 1] * ms[i] <= 0) t[i] = 0;
    else {
      const w1 = 2 * dxs[i] + dxs[i - 1];
      const w2 = dxs[i] + 2 * dxs[i - 1];
      t[i] = (w1 + w2) / (w1 / ms[i - 1] + w2 / ms[i]);
    }
  }
  let d = `M${num(xs[0])},${num(ys[0])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dxs[i] / 3;
    const c1x = xs[i] + h;
    const c1y = ys[i] + t[i] * h;
    const c2x = xs[i + 1] - h;
    const c2y = ys[i + 1] - t[i + 1] * h;
    d += ` C${num(c1x)},${num(c1y)} ${num(c2x)},${num(c2y)} ${num(xs[i + 1])},${num(ys[i + 1])}`;
  }
  return d;
}

// Align each global model's daily series by date to the analysis dates.
// field is 'high' or 'low'. Missing model days become null and never affect min/max band.
export function buildModelSeries(openMeteoProviders, sources, analyses, ndays, field = 'high') {
  const slice = analyses.slice(0, ndays).filter(Boolean);
  const dates = slice.map((a) => a.date);
  const rows = openMeteoProviders.map((provider) => {
    const src = sources.find((s) => s.providerId === provider.id);
    const values = dates.map((date) => {
      const day = src?.days?.find((d) => d.date === date);
      return day && Number.isFinite(day[field]) ? day[field] : null;
    });
    return { provider, values };
  });
  const consensus = slice.map((a) => a[field]);
  const minBand = dates.map((_, i) => {
    const vals = rows.map((r) => r.values[i]).filter(Number.isFinite);
    return vals.length ? Math.min(...vals) : null;
  });
  const maxBand = dates.map((_, i) => {
    const vals = rows.map((r) => r.values[i]).filter(Number.isFinite);
    return vals.length ? Math.max(...vals) : null;
  });
  return { dates, rows, consensus, minBand, maxBand };
}

export function specialDayTag(analysis, prevAnalysis = null) {
  if (!analysis) return '';
  if (analysis.precipitationChance >= 55 && (analysis.precipitation ?? 0) >= 1) return 'Wet day';
  if (prevAnalysis && Math.abs(analysis.high - prevAnalysis.high) >= 5) {
    return analysis.high > prevAnalysis.high ? 'Warming trend' : 'Cooling trend';
  }
  if (analysis.spread >= 6) return 'Wide model spread';
  return '';
}

// Snapshot consumed by the native Android AppWidget (also unit-tested).
// Temperatures are stored in Celsius; the widget formats according to `unit`.
export function buildWidgetSnapshot({ location, current, analyses, sources, openMeteoProviders, unit = 'C', dark = true }) {
  const today = analyses[0];
  if (!today) return null;
  const series = buildModelSeries(openMeteoProviders, sources, analyses, 4, 'high');
  const days = analyses.slice(0, 4).filter(Boolean).map((a, idx) => {
    return {
      label: idx === 0 ? 'Today' : fmtWeekdayShort(a.date),
      hi: Math.round(celsiusToDisplay(a.high, unit)),
      lo: Math.round(celsiusToDisplay(a.low, unit)),
      code: a.weatherCode ?? 3,
      rain: Math.round(a.precipitationChance ?? 0)
    };
  });
  const todayVals = series.rows.map((r) => r.values[0]).filter(Number.isFinite);
  const conv = (v) => (Number.isFinite(v) ? Math.round(celsiusToDisplay(v, unit)) : 0);
  const curTemp = current?.temperature != null ? current.temperature : (today.high + today.low) / 2;
  return {
    v: 1,
    name: location?.name || 'Weather',
    country: location?.country || '',
    unit: unit === 'F' ? 'F' : 'C',
    updatedAt: clockNow(location?.timeZone),
    dark: dark !== false,
    temp: conv(curTemp),
    feels: conv(current?.apparentTemperature ?? curTemp),
    code: current?.weatherCode ?? today.weatherCode ?? 3,
    cond: shortDesc(current?.weatherCode ?? today.weatherCode),
    hi: conv(today.high),
    lo: conv(today.low),
    hMin: todayVals.length ? conv(Math.min(...todayVals)) : conv(today.low),
    hMax: todayVals.length ? conv(Math.max(...todayVals)) : conv(today.high),
    agree: agreementLabel(today.confidence ?? 0),
    sources: current?.sourceCount || today.sourceCount || 0,
    families: current?.familyCount || today.familyCount || 0,
    days
  };
}
