// places.js — bilingual place-name layer for v1.5.
// Lazily loads the curated gazetteer + OpenCC conversion maps (places-data.js) so
// English-only sessions never pay for the CJK data. Display helpers read flat
// nameZh/nameTw/nameEn fields carried on every location object, so they stay
// synchronous and survive language switches without a re-fetch.
//
// No i18n import here: callers pass the active language explicitly, keeping this
// module decoupled (and safe to import from geocoding.js without a ?v= mismatch).

let DATA = null;
let loading = null;
let S2T_INDEX = null;
let T2S_INDEX = null;
let BY_COORD = null;

const CJK = /[㐀-鿿豈-﫿]/;

export function ensurePlaces() {
  if (DATA) return Promise.resolve(DATA);
  if (!loading) {
    loading = import('./places-data.js').then((m) => {
      DATA = m.PLACES_DATA;
      S2T_INDEX = phraseIndex(DATA.s2tPhrases);
      T2S_INDEX = phraseIndex(DATA.t2sPhrases);
      BY_COORD = DATA.gazetteer.map((e) => e);
      return DATA;
    }).catch((err) => { loading = null; throw err; });
  }
  return loading;
}

export function placesReady() { return !!DATA; }

function phraseIndex(pairs) {
  const byFirst = new Map();
  for (const [k, v] of pairs) {
    if (!byFirst.has(k[0])) byFirst.set(k[0], []);
    byFirst.get(k[0]).push([k, v]);
  }
  for (const list of byFirst.values()) list.sort((a, b) => b[0].length - a[0].length);
  return byFirst;
}

function convert(text, index, chars) {
  if (!text || !index) return text || '';
  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    const list = index.get(c);
    let matched = false;
    if (list) {
      for (const [k, v] of list) {
        if (text.startsWith(k, i)) { out += v; i += k.length; matched = true; break; }
      }
    }
    if (!matched) { out += chars[c] || c; i += 1; }
  }
  return out;
}

export function normalizeZh(text) { return DATA ? convert(text, T2S_INDEX, DATA.t2sChars) : (text || ''); }
export function normalizeTw(text) { return DATA ? convert(text, S2T_INDEX, DATA.s2tChars) : (text || ''); }
export function hasCjk(text) { return CJK.test(text || ''); }

export function allCities() { return DATA ? DATA.gazetteer : []; }
export function majorCities() { return DATA ? DATA.gazetteer.filter((e) => e.major) : []; }

export function countryName(cc, lang) {
  if (!DATA || !cc) return '';
  const c = DATA.countries[String(cc).toUpperCase()];
  if (!c) return '';
  return lang === 'zh' ? c.zh : lang === 'tw' ? c.tw : c.en;
}

// Match a gazetteer entry near a coordinate (used to translate reverse-geocoded
// English names and to enrich live search hits with their Chinese variants).
export function gazetteerByCoords(lat, lon, tol = 0.35) {
  if (!DATA || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  let best = null;
  let bestD = Infinity;
  for (const e of BY_COORD) {
    const d = Math.abs(e.lat - lat) + Math.abs(e.lon - lon);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best && bestD <= tol ? best : null;
}

export function gazetteerByName(name) {
  if (!DATA || !name) return null;
  const q = String(name).trim().toLowerCase();
  if (!q) return null;
  for (const e of DATA.gazetteer) {
    if (e.en.toLowerCase() === q || e.zh === name || e.tw === name) return e;
  }
  return null;
}

// Rank gazetteer hits for a query in any language (en / zh / tw / admin / country).
export function gazetteerSearch(query, lang) {
  if (!DATA) return [];
  const q = String(query).trim().toLowerCase();
  if (q.length < 1) return [];
  const scored = [];
  for (const e of DATA.gazetteer) {
    const fields = [
      [e.zh, 0], [e.tw, 0], [e.en.toLowerCase(), 1],
      [e.adminZh, 2], [e.adminTw, 2], [e.adminEn.toLowerCase(), 3],
      [e.countryZh, 4], [e.countryTw, 4], [e.countryEn.toLowerCase(), 5]
    ];
    let score = -1;
    for (const [val, tier] of fields) {
      if (!val) continue;
      const v = String(val).toLowerCase();
      if (v === q) { score = tier * 10; break; }
      if (v.startsWith(q)) { score = tier * 10 + 1; break; }
      if (v.includes(q)) { score = tier * 10 + 2; break; }
    }
    if (score >= 0) scored.push({ e, score });
  }
  scored.sort((a, b) => a.score - b.score || b.e.pop - a.e.pop);
  return scored.slice(0, 6).map(({ e }) => e);
}

function regionJoin(admin, country) {
  const parts = [admin, country].filter(Boolean);
  if (parts.length === 2 && (parts[0].includes(parts[1]) || parts[1].includes(parts[0]))) return parts[0];
  return parts.join(', ');
}

// Build a fully-variant location object from whatever a source provided. Missing
// Chinese/English variants are filled from the gazetteer, the country table and
// OpenCC normalisation, so every place displays correctly in all three languages.
export function makePlace(src, lang) {
  const cc = String(src.cc || src.countryCode || '').toUpperCase();
  const lat = Number(src.lat ?? src.latitude);
  const lon = Number(src.lon ?? src.longitude);
  const g = gazetteerByCoords(lat, lon) || gazetteerByName(src.enName || src.name);
  const countryEn = src.countryEn || (g && g.countryEn) || countryName(cc, 'en') || '';
  const countryZh = src.countryZh || (g && g.countryZh) || countryName(cc, 'zh') || '';
  const countryTw = src.countryTw || (g && g.countryTw) || countryName(cc, 'tw') || '';

  let nameEn = src.enName || (g && g.en) || '';
  let nameZh = src.zhName || (g && g.zh) || '';
  let nameTw = src.twName || (g && g.tw) || '';
  const rawName = src.name || '';
  if (!nameEn && !hasCjk(rawName)) nameEn = rawName;
  if (!nameZh && hasCjk(rawName)) nameZh = normalizeZh(rawName);
  if (!nameTw && hasCjk(rawName)) nameTw = normalizeTw(rawName);
  if (!nameZh && nameTw) nameZh = normalizeZh(nameTw);
  if (!nameTw && nameZh) nameTw = normalizeTw(nameZh);
  if (!nameEn && g) nameEn = g.en;
  if (!nameZh && nameEn && g) nameZh = g.zh;
  if (!nameTw && nameEn && g) nameTw = g.tw;

  const adminEn = src.adminEn || (g && g.adminEn) || '';
  const adminZh = src.adminZh || (g && g.adminZh) || '';
  const adminTw = src.adminTw || (g && g.adminTw) || '';

  const loc = {
    id: src.id || `geo-${lat.toFixed(3)},${lon.toFixed(3)}`,
    nameEn, nameZh, nameTw,
    regionEn: regionJoin(adminEn, countryEn),
    regionZh: regionJoin(adminZh, countryZh),
    regionTw: regionJoin(adminTw, countryTw),
    countryEn, countryZh, countryTw,
    countryCode: cc,
    latitude: lat,
    longitude: lon,
    timeZone: src.tz || src.timeZone || (g && g.tz) || 'UTC',
    elevation: src.elevation ?? null
  };
  loc.name = displayName(loc, lang);
  loc.region = displayRegion(loc, lang);
  loc.country = displayCountry(loc, lang);
  return loc;
}

function pickVariant(loc, lang, base) {
  const suffix = lang === 'zh' ? 'Zh' : lang === 'tw' ? 'Tw' : 'En';
  const direct = loc[base + suffix];
  if (direct) return direct;
  const raw = loc[base];
  if (raw && hasCjk(raw)) {
    if (lang === 'zh') return normalizeZh(raw);
    if (lang === 'tw') return normalizeTw(raw);
    return raw;
  }
  if (lang === 'en') return loc[base + 'En'] || raw || '';
  return raw || '';
}

export function displayName(loc, lang) {
  if (!loc) return '';
  return pickVariant(loc, lang, 'name') || loc.name || '';
}
export function displayRegion(loc, lang) {
  if (!loc) return '';
  return pickVariant(loc, lang, 'region') || loc.region || '';
}
export function displayCountry(loc, lang) {
  if (!loc) return '';
  return pickVariant(loc, lang, 'country') || loc.country || '';
}

// Fill any missing variants on an existing location (old favourites, URL/saved
// places) once the gazetteer is available. Safe to call repeatedly.
export async function enrichLocation(loc, lang) {
  if (!loc) return loc;
  await ensurePlaces();
  const g = gazetteerByCoords(loc.latitude, loc.longitude) || gazetteerByName(loc.name);
  const cc = String(loc.countryCode || '').toUpperCase();
  if (g) {
    loc.nameEn = loc.nameEn || g.en;
    loc.nameZh = loc.nameZh || g.zh;
    loc.nameTw = loc.nameTw || g.tw;
    loc.regionEn = loc.regionEn || regionJoin(g.adminEn, g.countryEn);
    loc.regionZh = loc.regionZh || regionJoin(g.adminZh, g.countryZh);
    loc.regionTw = loc.regionTw || regionJoin(g.adminTw, g.countryTw);
    loc.countryEn = loc.countryEn || g.countryEn;
    loc.countryZh = loc.countryZh || g.countryZh;
    loc.countryTw = loc.countryTw || g.countryTw;
    loc.countryCode = loc.countryCode || g.cc;
  }
  if (cc) {
    loc.countryEn = loc.countryEn || countryName(cc, 'en');
    loc.countryZh = loc.countryZh || countryName(cc, 'zh');
    loc.countryTw = loc.countryTw || countryName(cc, 'tw');
  }
  if (!loc.nameZh && loc.nameTw) loc.nameZh = normalizeZh(loc.nameTw);
  if (!loc.nameTw && loc.nameZh) loc.nameTw = normalizeTw(loc.nameZh);
  if (!loc.nameZh && hasCjk(loc.name)) loc.nameZh = normalizeZh(loc.name);
  if (!loc.nameTw && hasCjk(loc.name)) loc.nameTw = normalizeTw(loc.name);
  if (!loc.regionZh && loc.regionTw) loc.regionZh = normalizeZh(loc.regionTw);
  if (!loc.regionTw && loc.regionZh) loc.regionTw = normalizeTw(loc.regionZh);
  loc.name = displayName(loc, lang);
  loc.region = displayRegion(loc, lang);
  loc.country = displayCountry(loc, lang);
  return loc;
}