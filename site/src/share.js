// v1.4 share posters: re-laid-out, weather-emphasised canvas images (1080×1920).
// Two kinds:
//   today    — big current temperature + condition, hourly temperature line chart;
//   forecast — every model's daily-high curve + gold consensus (tributary fit look),
//              with the site's daily consensus listed row by row underneath.
// Posters always use the dark brand palette (#0a0a0c / #9a6bff / #e9c46a) so they
// read as one coherent artifact in any feed, in English, Simplified or Traditional Chinese.

import { celsiusToDisplay, agreementLabel } from './core.js';
import { monotonePath, polyPath, polyBand } from './ensemble.js?v=1.5.0';
// The ?v= suffix must match app.js exactly: a bare './i18n.js' would load a second
// module instance with its own language state, leaving posters in the old language.
import { t, loc, isZh, getLang, weekdayShort, monthDay, posterFonts, ensurePosterFonts, clockLabel } from './i18n.js?v=1.5.0';
import { displayName, displayRegion, displayCountry } from './places.js';

const W = 1080, H = 1920, M = 64;
const P = {
  bg: '#0a0a0c', panel: '#14141c', panel2: '#1a1824', line: '#262332',
  purple: '#9a6bff', lav: '#c3a8ff', gold: '#e9c46a',
  text: '#ece9e4', muted: '#a8a2b2', faint: '#767080',
  cloudFill: '#252138', cloudStroke: '#b49cf5', grid: '#272333', axis: '#8b8497'
};
const TINTS = ['#8d6de0', '#9a6bff', '#6f5bb8'];

const disp = (v, unit) => (Number.isFinite(v) ? `${Math.round(celsiusToDisplay(v, unit))}°` : '—');
const num = (v, unit) => (Number.isFinite(v) ? Math.round(celsiusToDisplay(v, unit)) : null);

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function haloText(ctx, text, x, y, fill, halo = P.bg, width = 8) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = halo;
  ctx.lineWidth = width;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// ---- standalone weather artwork (same geometry as the site icons, explicit colours) ----
const ICON_CACHE = new Map();
function iconSvg(code) {
  const v = Number(code);
  let inner = `<path d="M8 20C8 15 11 12 15 12C16 6 22 3 28 3C34 3 39 6 40 12C44 12 46 15 46 20Z" fill="${P.cloudFill}" stroke="${P.cloudStroke}" stroke-width="2"/>`;
  if (v <= 1) {
    inner = `<circle cx="25" cy="25" r="10" fill="${P.gold}"/><g stroke="${P.gold}" stroke-width="2.6" stroke-linecap="round"><path d="M25 6v5M25 39v5M6 25h5M39 25h5M11.5 11.5l3.6 3.6M34.9 34.9l3.6 3.6M38.5 11.5l-3.6 3.6M15.1 34.9l-3.6 3.6"/></g>`;
  } else if (v === 2) {
    inner = `<circle cx="41" cy="9" r="6" fill="${P.gold}"/><g stroke="${P.gold}" stroke-width="2.4" stroke-linecap="round"><path d="M41 1v2M49 9h2M47 3l1.5-1.5M35 3l-1.5-1.5"/></g>` + inner;
  } else if (v === 45 || v === 48) {
    inner = `<g stroke="${P.lav}" stroke-width="2.4" stroke-linecap="round"><path d="M8 26h38M5 32h40M9 38h35M14 44h28"/></g>` + inner;
  } else if ((v >= 51 && v <= 67) || (v >= 80 && v <= 82)) {
    inner += `<g stroke="${P.lav}" stroke-width="2.6" stroke-linecap="round"><path d="m14 24-3 7M25 24l-3 7M36 24l-3 7"/></g>`;
    if (v >= 65) inner += `<g stroke="${P.lav}" stroke-width="2.6" stroke-linecap="round"><path d="m18 34-3 7M29 34l-3 7M40 34l-3 7"/></g>`;
  } else if ((v >= 71 && v <= 77) || (v >= 85 && v <= 86)) {
    inner += `<g stroke="${P.lav}" stroke-width="2.4" stroke-linecap="round"><path d="M16 25v9M11.5 27.5l9 4M20.5 27.5l-9 4M34 25v9M29.5 27.5l9 4M38.5 27.5l-9 4"/></g>`;
  } else if (v >= 95) {
    inner += `<path d="m25 24-7 13h7l-3 10 13-16h-8l4-7Z" fill="${P.gold}" stroke="${P.gold}" stroke-width="1.4" stroke-linejoin="round"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56" fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}
function iconImage(code) {
  const key = Number(code) || 3;
  if (ICON_CACHE.has(key)) return ICON_CACHE.get(key);
  const promise = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(key))}`;
  });
  ICON_CACHE.set(key, promise);
  return promise;
}
async function drawIcon(ctx, code, cx, cy, size) {
  const img = await iconImage(code);
  if (img) ctx.drawImage(img, cx - size / 2, cy - size / 2, size, size);
}

function drawBrandLogo(ctx, x, y, size) {
  const s = size / 96;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  roundRect(ctx, 2, 2, 92, 92, 24);
  ctx.fillStyle = P.bg; ctx.fill();
  ctx.strokeStyle = P.purple; ctx.lineWidth = 5; ctx.stroke();
  ctx.strokeStyle = P.purple; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(48, 52, 26, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = P.gold; ctx.beginPath(); ctx.arc(48, 49, 13, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(22, 62); ctx.lineTo(74, 62); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(32, 73); ctx.lineTo(64, 73); ctx.stroke();
  ctx.restore();
}

function setFont(ctx, weight, size, kind, fonts) {
  ctx.font = `${weight} ${size}px ${kind === 'display' ? fonts.display : fonts.body}`;
}

function drawHeader(ctx, data, fonts, y0 = 84) {
  drawBrandLogo(ctx, M, y0 - 40, 64);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  setFont(ctx, 700, isZh() ? 44 : 34, 'display', fonts);
  ctx.fillStyle = P.text;
  ctx.fillText(t('poster.brand'), M + 84, y0 + 6);
  setFont(ctx, 400, 24, 'body', fonts);
  ctx.fillStyle = P.faint;
  ctx.fillText(t('poster.site'), M + 84, y0 + 40);
  ctx.textAlign = 'right';
  setFont(ctx, 400, 28, 'body', fonts);
  ctx.fillStyle = P.muted;
  const tz = data.location?.timeZone;
  ctx.fillText(clockLabel(tz), W - M, y0 + 2);
  setFont(ctx, 400, 24, 'body', fonts);
  ctx.fillStyle = P.faint;
  const dateLabel = data.today?.date ? monthDay(data.today.date) : '';
  ctx.fillText(`${weekdayShort(data.today?.date || new Date().toISOString().slice(0, 10))} · ${dateLabel}`, W - M, y0 + 38);
  ctx.textAlign = 'left';
  ctx.strokeStyle = P.line; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, y0 + 66); ctx.lineTo(W - M, y0 + 66); ctx.stroke();
}

function drawLocation(ctx, data, fonts, y) {
  ctx.textAlign = 'left';
  setFont(ctx, 700, isZh() ? 72 : 64, 'display', fonts);
  ctx.fillStyle = P.text;
  const lang = getLang();
  const name = displayName(data.location, lang) || t('loc.selected');
  ctx.fillText(name, M, y, W - 2 * M);
  setFont(ctx, 400, 30, 'body', fonts);
  ctx.fillStyle = P.muted;
  const sub = displayRegion(data.location, lang) || displayCountry(data.location, lang);
  if (sub) ctx.fillText(sub, M, y + 46, W - 2 * M);
}

// v1.4: the old gold tagline line ("Many forecasts…") was dropped at the owner's
// request; the footer now closes with the site address and the generation stamp.
function drawFooter(ctx, data, fonts, footerY) {
  ctx.textAlign = 'center';
  setFont(ctx, 400, 26, 'body', fonts);
  ctx.fillStyle = P.faint;
  ctx.fillText(t('poster.site'), W / 2, footerY);
  const stamp = `${t('poster.generated', { time: clockLabel(data.location?.timeZone) })} · ${data.unit === 'F' ? '°F' : '°C'}`;
  ctx.fillText(stamp, W / 2, footerY + 44);
  ctx.textAlign = 'left';
}

function panel(ctx, x, y, w, h, r = 24) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = P.panel; ctx.fill();
  ctx.strokeStyle = P.line; ctx.lineWidth = 2; ctx.stroke();
}

/* ---------------- Today poster ---------------- */

async function drawToday(ctx, data, fonts) {
  drawHeader(ctx, data, fonts);
  drawLocation(ctx, data, fonts, 250);

  const current = data.current;
  const today = data.today;
  const code = current?.weatherCode ?? today?.weatherCode ?? 3;
  const temp = current?.temperature != null ? current.temperature : (today ? (today.high + today.low) / 2 : null);

  // hero temperature + condition
  ctx.textAlign = 'left';
  setFont(ctx, 700, 220, 'display', fonts);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(disp(temp, data.unit), M - 6, 560);
  setFont(ctx, 700, isZh() ? 62 : 54, 'display', fonts);
  ctx.fillStyle = P.gold;
  const condText = loc(current ? current.description : (today?.description || '')) || t('now.unavailable');
  ctx.fillText(condText, M, 646, 640);
  setFont(ctx, 400, 32, 'body', fonts);
  ctx.fillStyle = P.muted;
  const feels = current?.apparentTemperature ?? temp;
  const subParts = [];
  if (Number.isFinite(feels)) subParts.push(t('poster.feels', { t: disp(feels, data.unit) }));
  if (today) subParts.push(t('poster.todayRange', { lo: disp(today.low, data.unit), hi: disp(today.high, data.unit) }));
  ctx.fillText(subParts.join('   ·   '), M, 706, 700);
  await drawIcon(ctx, code, 880, 480, 300);

  // three metric cells
  const cells = [];
  if (current?.windSpeed != null) cells.push([t('metric.wind'), `${Math.round(data.unit === 'F' ? current.windSpeed * 0.621371 : current.windSpeed)}`, data.unit === 'F' ? 'mph' : 'km/h']);
  if (current?.humidity != null) cells.push([t('metric.humidity'), `${Math.round(current.humidity)}`, '%']);
  if (today?.precipitationChance != null) cells.push([t('fc.rainChance'), `${Math.round(today.precipitationChance)}`, '%']);
  while (cells.length < 3) cells.push(['—', '—', '']);
  const cw = (W - 2 * M - 2 * 20) / 3;
  cells.forEach(([label, value, unit], i) => {
    const x = M + i * (cw + 20);
    panel(ctx, x, 760, cw, 128, 20);
    ctx.textAlign = 'left';
    setFont(ctx, 400, 26, 'body', fonts);
    ctx.fillStyle = P.muted;
    ctx.fillText(label, x + 26, 806);
    setFont(ctx, 700, 52, 'display', fonts);
    ctx.fillStyle = P.text;
    ctx.fillText(value, x + 26, 866);
    setFont(ctx, 400, 26, 'body', fonts);
    ctx.fillStyle = P.faint;
    ctx.fillText(unit, x + 26 + measure(ctx, value, 700, 52, 'display', fonts) + 10, 866);
  });

  // hourly temperature line chart
  const points = (data.hourlyPoints || []).slice(0, 24);
  panel(ctx, M, 930, W - 2 * M, 640, 26);
  ctx.textAlign = 'left';
  setFont(ctx, 700, isZh() ? 38 : 30, 'display', fonts);
  ctx.fillStyle = P.text;
  ctx.fillText(t('poster.hourlyTitle'), M + 34, 992);
  setFont(ctx, 400, 26, 'body', fonts);
  ctx.fillStyle = P.faint;
  ctx.textAlign = 'right';
  if (data.hourlySourceName) ctx.fillText(data.hourlySourceName, W - M - 34, 992);
  ctx.textAlign = 'left';

  if (points.length >= 2) {
    const L = M + 96, R = W - M - 40, T = 1050, B = 1440;
    const temps = points.map((p) => p.temperature).filter(Number.isFinite);
    const tmin = Math.floor(celsiusToDisplay(Math.min(...temps), data.unit) - 1);
    const tmax = Math.ceil(celsiusToDisplay(Math.max(...temps), data.unit) + 1);
    const n = points.length;
    const xs = points.map((_, i) => L + i * (R - L) / Math.max(1, n - 1));
    const yy = (v) => B - (celsiusToDisplay(v, data.unit) - tmin) / Math.max(1, tmax - tmin) * (B - T);
    // grid
    ctx.strokeStyle = P.grid; ctx.lineWidth = 1.6;
    setFont(ctx, 400, 24, 'body', fonts);
    for (const tv of [tmin, Math.round((tmin + tmax) / 2), tmax]) {
      const y = B - (tv - tmin) / Math.max(1, tmax - tmin) * (B - T);
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
      ctx.fillStyle = P.axis; ctx.textAlign = 'right';
      ctx.fillText(`${tv}°`, L - 14, y + 8);
    }
    ctx.textAlign = 'left';
    // rain bars
    const maxRain = Math.max(20, ...points.map((p) => p.precipitationProbability || 0));
    points.forEach((p, i) => {
      const chance = p.precipitationProbability || 0;
      const bh = chance / maxRain * 70;
      if (bh > 1) {
        roundRect(ctx, xs[i] - 7, B - bh, 14, bh, 4);
        ctx.fillStyle = 'rgba(154,107,255,0.65)'; ctx.fill();
      }
    });
    // area + monotone line (Path2D consumes the same SVG path data as the live chart)
    const pts = points.map((p, i) => [xs[i], yy(p.temperature)]);
    const lineD = monotonePath(pts);
    const areaD = `${lineD} L${xs[n - 1].toFixed(1)},${B} L${xs[0].toFixed(1)},${B} Z`;
    const grad = ctx.createLinearGradient(0, T, 0, B);
    grad.addColorStop(0, 'rgba(154,107,255,0.30)');
    grad.addColorStop(1, 'rgba(154,107,255,0.02)');
    ctx.fillStyle = grad; ctx.fill(new Path2D(areaD));
    ctx.strokeStyle = P.purple; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.stroke(new Path2D(lineD));
    // dots, value labels, hour labels
    const every = n > 16 ? 3 : 2;
    points.forEach((p, i) => {
      const isFirst = i === 0;
      ctx.beginPath();
      ctx.arc(xs[i], yy(p.temperature), isFirst ? 9 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = isFirst ? P.gold : P.purple; ctx.fill();
      // keep the final hour label; drop a modulo tick that would crowd it
      const labelled = isFirst || i === n - 1 || (i % every === 0 && n - 1 - i >= every);
      if (labelled) {
        ctx.textAlign = 'center';
        setFont(ctx, 700, 26, 'body', fonts);
        haloText(ctx, `${num(p.temperature, data.unit)}°`, xs[i], Math.max(T + 24, yy(p.temperature) - 18), isFirst ? P.gold : P.lav, P.panel, 7);
        setFont(ctx, isFirst ? 700 : 400, 25, 'body', fonts);
        ctx.fillStyle = isFirst ? P.gold : P.axis;
        const label = isFirst ? t('poster.now') : `${String(p.hour).padStart(2, '0')}:00`;
        ctx.fillText(label, xs[i], B + 44);
        ctx.textAlign = 'left';
      }
    });
    // legend
    setFont(ctx, 400, 24, 'body', fonts);
    ctx.fillStyle = P.muted;
    ctx.fillText(`${t('hourly.temp')} — ${data.unit === 'F' ? '°F' : '°C'}`, L, 1520);
    ctx.fillStyle = P.lav;
    ctx.textAlign = 'right';
    ctx.fillText(t('hourly.rainChance'), R, 1520);
    ctx.textAlign = 'left';
  } else {
    setFont(ctx, 400, 30, 'body', fonts);
    ctx.fillStyle = P.muted;
    ctx.fillText(t('hourly.noData'), M + 34, 1200);
  }

  // consensus strip
  if (today) {
    panel(ctx, M, 1610, W - 2 * M, 120, 20);
    ctx.textAlign = 'left';
    setFont(ctx, 700, 44, 'display', fonts);
    ctx.fillStyle = P.lav;
    ctx.fillText(`${today.confidence}%`, M + 30, 1688);
    setFont(ctx, 400, 28, 'body', fonts);
    ctx.fillStyle = P.gold;
    ctx.fillText(loc(agreementLabel(today.confidence)), M + 160, 1686);
    ctx.textAlign = 'right';
    ctx.fillStyle = P.muted;
    ctx.fillText(t('poster.sources', { n: today.sourceCount, f: today.familyCount }), W - M - 30, 1686);
    ctx.textAlign = 'left';
  }
  drawFooter(ctx, data, fonts, 1816);
}

function measure(ctx, text, weight, size, kind, fonts) {
  ctx.save();
  setFont(ctx, weight, size, kind, fonts);
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w;
}

/* ---------------- Forecast poster ---------------- */

async function drawForecast(ctx, data, fonts) {
  drawHeader(ctx, data, fonts);
  drawLocation(ctx, data, fonts, 250);

  ctx.textAlign = 'left';
  setFont(ctx, 700, isZh() ? 54 : 44, 'display', fonts);
  ctx.fillStyle = P.gold;
  ctx.fillText(t('poster.forecastTitle'), M, 380);
  setFont(ctx, 400, 28, 'body', fonts);
  ctx.fillStyle = P.muted;
  const series = data.series;
  const ndays = series?.dates?.length || 0;
  ctx.fillText(t('poster.consensusTitle', { n: ndays }), M, 424);

  // ensemble chart panel
  panel(ctx, M, 460, W - 2 * M, 620, 26);
  if (series && ndays >= 2) {
    const L = M + 92, R = W - M - 44, T = 520, B = 940;
    const all = [];
    series.rows.forEach((r) => r.values.forEach((v) => { if (Number.isFinite(v)) all.push(v); }));
    series.consensus.forEach((v) => { if (Number.isFinite(v)) all.push(v); });
    let vmin = Math.floor(celsiusToDisplay(Math.min(...all), data.unit) - 1.5);
    let vmax = Math.ceil(celsiusToDisplay(Math.max(...all), data.unit) + 1.5);
    if (vmax - vmin < 4) { vmin -= 1; vmax += 1; }
    const xs = series.dates.map((_, i) => L + i * (R - L) / Math.max(1, ndays - 1));
    const yy = (v) => B - (celsiusToDisplay(v, data.unit) - vmin) / Math.max(1, vmax - vmin) * (B - T);
    // grid
    const step = (vmax - vmin) > 14 ? 5 : ((vmax - vmin) > 8 ? 4 : 2);
    ctx.strokeStyle = P.grid; ctx.lineWidth = 1.6;
    setFont(ctx, 400, 24, 'body', fonts);
    for (let tv = Math.ceil(vmin / step) * step; tv <= vmax; tv += step) {
      const y = B - (tv - vmin) / Math.max(1, vmax - vmin) * (B - T);
      ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.stroke();
      ctx.fillStyle = P.axis; ctx.textAlign = 'right';
      ctx.fillText(`${tv}°`, L - 14, y + 8);
    }
    ctx.textAlign = 'left';
    // min–max band
    const up = [], dn = [];
    for (let i = 0; i < ndays; i++) {
      if (!Number.isFinite(series.minBand[i]) || !Number.isFinite(series.maxBand[i])) break;
      up.push([xs[i], yy(series.maxBand[i])]);
      dn.push([xs[i], yy(series.minBand[i])]);
    }
    if (up.length >= 2) { ctx.fillStyle = 'rgba(154,107,255,0.10)'; ctx.fill(new Path2D(polyBand(up, dn))); }
    // model curves
    series.rows.forEach((row, mi) => {
      const pts = [];
      row.values.forEach((v, i) => { if (Number.isFinite(v)) pts.push([xs[i], yy(v)]); });
      if (pts.length < 2) return;
      ctx.strokeStyle = TINTS[mi % 3]; ctx.globalAlpha = 0.45; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(polyPath(pts)));
      ctx.globalAlpha = 1;
    });
    // gold consensus (monotone, zero overshoot) + halo
    const consPts = [];
    series.consensus.forEach((v, i) => { if (Number.isFinite(v)) consPts.push([xs[i], yy(v), i]); });
    if (consPts.length >= 2) {
      const d = monotonePath(consPts.map((p) => [p[0], p[1]]));
      ctx.strokeStyle = P.gold; ctx.globalAlpha = 0.18; ctx.lineWidth = 20; ctx.lineCap = 'round';
      ctx.stroke(new Path2D(d));
      ctx.globalAlpha = 1; ctx.lineWidth = 8;
      ctx.stroke(new Path2D(d));
    }
    const today = data.today?.date;
    consPts.forEach((p) => {
      const i = p[2];
      ctx.beginPath(); ctx.arc(p[0], p[1], 10, 0, Math.PI * 2);
      ctx.fillStyle = P.gold; ctx.fill();
      ctx.strokeStyle = P.panel; ctx.lineWidth = 3; ctx.stroke();
      ctx.textAlign = 'center';
      setFont(ctx, 700, 32, 'display', fonts);
      haloText(ctx, `${num(series.consensus[i], data.unit)}°`, p[0], p[1] - 24, P.gold, P.panel, 8);
      // x labels
      const isToday = series.dates[i] === today;
      setFont(ctx, isToday ? 700 : 400, 26, 'body', fonts);
      ctx.fillStyle = isToday ? P.gold : P.axis;
      ctx.fillText(isToday ? t('now.today') : weekdayShort(series.dates[i]), p[0], B + 46);
      setFont(ctx, 400, 22, 'body', fonts);
      ctx.fillStyle = P.faint;
      ctx.fillText(monthDay(series.dates[i]), p[0], B + 78);
      ctx.textAlign = 'left';
    });
  } else {
    setFont(ctx, 400, 30, 'body', fonts);
    ctx.fillStyle = P.muted;
    ctx.fillText(t('ens.noModels'), M + 34, 760);
  }

  // legend row
  const ly = 1124;
  ctx.textAlign = 'left';
  setFont(ctx, 700, 26, 'body', fonts);
  ctx.fillStyle = P.gold;
  ctx.fillRect(M, ly - 12, 34, 6);
  ctx.fillText(t('poster.legendCons'), M + 46, ly);
  const consW = measure(ctx, t('poster.legendCons'), 700, 26, 'body', fonts);
  ctx.fillStyle = P.purple; ctx.globalAlpha = 0.65;
  ctx.fillRect(M + 46 + consW + 40, ly - 10, 30, 4);
  ctx.globalAlpha = 1;
  setFont(ctx, 400, 26, 'body', fonts);
  ctx.fillStyle = P.muted;
  const modelsLabel = t('poster.legendModels', { n: series ? series.rows.filter((r) => r.values.some(Number.isFinite)).length : 0 });
  ctx.fillText(modelsLabel, M + 46 + consW + 82, ly);
  const modW = measure(ctx, modelsLabel, 400, 26, 'body', fonts);
  ctx.fillStyle = 'rgba(154,107,255,0.22)';
  ctx.fillRect(M + 46 + consW + 82 + modW + 40, ly - 16, 26, 18);
  ctx.strokeStyle = 'rgba(154,107,255,0.5)'; ctx.lineWidth = 1.5;
  ctx.strokeRect(M + 46 + consW + 82 + modW + 40, ly - 16, 26, 18);
  ctx.fillStyle = P.muted;
  ctx.fillText(t('poster.legendBand'), M + 46 + consW + 82 + modW + 78, ly);

  // daily consensus list
  setFont(ctx, 700, isZh() ? 38 : 30, 'display', fonts);
  ctx.fillStyle = P.text;
  ctx.fillText(t('poster.dailyHead'), M, 1206);
  ctx.strokeStyle = P.line; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(M, 1226); ctx.lineTo(W - M, 1226); ctx.stroke();

  const days = (data.analyses || []).slice(0, ndays || 7).filter(Boolean);
  const rowH = 74;
  const iconPromises = days.map((a) => iconImage(a.weatherCode ?? 3));
  const icons = await Promise.all(iconPromises);
  days.forEach((a, i) => {
    const y = 1246 + i * rowH;
    if (i % 2 === 0) {
      roundRect(ctx, M - 10, y, W - 2 * M + 20, rowH - 6, 14);
      ctx.fillStyle = 'rgba(20,20,28,0.75)'; ctx.fill();
    }
    const cy = y + (rowH - 6) / 2;
    const isToday = a.date === data.today?.date;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    setFont(ctx, 700, isZh() ? 32 : 28, 'display', fonts);
    ctx.fillStyle = isToday ? P.gold : P.text;
    ctx.fillText(isToday ? t('now.today') : weekdayShort(a.date), M + 8, cy - 12);
    setFont(ctx, 400, 22, 'body', fonts);
    ctx.fillStyle = P.faint;
    ctx.fillText(monthDay(a.date), M + 8, cy + 18);
    if (icons[i]) ctx.drawImage(icons[i], M + 150, cy - 24, 48, 48);
    setFont(ctx, 400, isZh() ? 28 : 26, 'body', fonts);
    ctx.fillStyle = P.muted;
    ctx.fillText(loc(a.description) || '', M + 220, cy, 330);
    setFont(ctx, 400, 26, 'body', fonts);
    ctx.fillStyle = P.lav;
    ctx.fillText(`${Math.round(a.precipitationChance ?? 0)}%`, M + 580, cy);
    ctx.textAlign = 'right';
    const loText = `/ ${disp(a.low, data.unit)}`;
    const hiText = disp(a.high, data.unit);
    setFont(ctx, 400, isZh() ? 30 : 26, 'display', fonts);
    ctx.fillStyle = P.muted;
    ctx.fillText(loText, W - M - 110, cy);
    const loW = measure(ctx, loText, 400, isZh() ? 30 : 26, 'display', fonts);
    setFont(ctx, 700, isZh() ? 34 : 30, 'display', fonts);
    ctx.fillStyle = P.text;
    ctx.fillText(hiText, W - M - 110 - loW - 10, cy);
    setFont(ctx, 700, 26, 'body', fonts);
    ctx.fillStyle = P.lav;
    ctx.fillText(`${a.confidence}%`, W - M - 8, cy);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  });

  drawFooter(ctx, data, fonts, 1816);
}

/* ---------------- public API ---------------- */

export async function renderPoster(canvas, data) {
  await ensurePosterFonts();
  const ctx = canvas.getContext('2d');
  canvas.width = W; canvas.height = H;
  const fonts = posterFonts();
  // background with a faint purple aurora wash
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
  const wash = ctx.createRadialGradient(W * 0.85, 240, 60, W * 0.85, 240, 900);
  wash.addColorStop(0, 'rgba(154,107,255,0.14)');
  wash.addColorStop(1, 'rgba(154,107,255,0)');
  ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H);
  const wash2 = ctx.createRadialGradient(W * 0.1, H * 0.92, 40, W * 0.1, H * 0.92, 760);
  wash2.addColorStop(0, 'rgba(233,196,106,0.08)');
  wash2.addColorStop(1, 'rgba(233,196,106,0)');
  ctx.fillStyle = wash2; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  if (data.kind === 'forecast') await drawForecast(ctx, data, fonts);
  else await drawToday(ctx, data, fonts);
  // hairline frame
  ctx.strokeStyle = 'rgba(154,107,255,0.35)'; ctx.lineWidth = 3;
  roundRect(ctx, 10, 10, W - 20, H - 20, 30); ctx.stroke();
  return canvas;
}

export function posterBlob(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty blob'))), 'image/png');
    } catch (error) { reject(error); }
  });
}

export function posterFilename(data) {
  const slug = String(data.location?.name || 'weather').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'weather';
  const date = data.today?.date || new Date().toISOString().slice(0, 10);
  return `weather-${data.kind === 'forecast' ? 'forecast' : 'today'}-${slug}-${date}.png`;
}