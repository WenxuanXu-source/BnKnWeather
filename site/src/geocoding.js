// geocoding.js — place search + reverse geocoding for v1.5.
// Chinese-character queries are answered from the curated bilingual gazetteer and
// Photon (Open-Meteo's geocoder returns nothing for CJK input). Latin queries use
// Open-Meteo with language=zh in Chinese modes so results come back already named
// in Chinese. Every result carries en/zh/tw name variants via places.makePlace.
import {
  ensurePlaces, gazetteerSearch, makePlace, hasCjk, countryName,
  gazetteerByCoords, normalizeZh, normalizeTw
} from './places.js';

const SEARCH_CACHE = 'wx-geocode-v2-';
const SEARCH_TTL = 24 * 60 * 60 * 1000;
const REVERSE_CACHE = 'wx-reverse-v2-';

function cached(key) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return Date.now() - value.savedAt < SEARCH_TTL ? value.results : null;
  } catch {
    return null;
  }
}

function remember(key, results) {
  try { globalThis.localStorage?.setItem(key, JSON.stringify({ savedAt: Date.now(), results })); } catch { /* Storage is optional. */ }
}

async function fetchJson(url, signal, timeoutMs = 12_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

function gazetteerToPlace(e, lang) {
  return makePlace({
    id: `gaz-${e.cc}-${e.lat}-${e.lon}`,
    enName: e.en, zhName: e.zh, twName: e.tw,
    adminEn: e.adminEn, adminZh: e.adminZh, adminTw: e.adminTw,
    countryEn: e.countryEn, countryZh: e.countryZh, countryTw: e.countryTw,
    cc: e.cc, lat: e.lat, lon: e.lon, tz: e.tz
  }, lang);
}

function openMeteoToPlace(p, lang, zhMode) {
  const base = {
    id: p.id, cc: p.country_code || '', lat: p.latitude, lon: p.longitude,
    tz: p.timezone || 'UTC', elevation: p.elevation
  };
  if (zhMode) {
    return makePlace({ ...base, name: p.name, adminZh: p.admin1 || '', countryZh: p.country || '' }, lang);
  }
  return makePlace({ ...base, enName: p.name, adminEn: p.admin1 || '', countryEn: p.country || '' }, lang);
}

const PHOTON_PLACE_TYPES = new Set(['city', 'town', 'village', 'administrative', 'suburb', 'county', 'state', 'country', 'locality', 'hamlet', 'municipality']);

function photonToPlace(f, lang) {
  const p = f.properties || {};
  const coords = f.geometry?.coordinates || [];
  const name = p.name || p.city || p.locality || '';
  if (!name) return null;
  return makePlace({
    id: `ph-${p.osm_id || name}`,
    name,
    adminZh: p.state || '', adminEn: p.state || '',
    countryZh: p.country || '', countryEn: p.country || '',
    cc: p.countrycode || '',
    lat: coords[1], lon: coords[0], tz: 'UTC'
  }, lang);
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (!p || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
    const key = `${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export async function searchPlaces(query, signal, lang = 'en') {
  const text = query.trim();
  if (text.length < 2) return [];
  const key = `${SEARCH_CACHE}${lang}-${text.toLowerCase()}`;
  const previous = cached(key);
  if (previous) return previous;

  try { await ensurePlaces(); } catch { /* gazetteer optional; remote still works */ }

  const zhMode = lang === 'zh' || lang === 'tw';
  const cjk = hasCjk(text);
  const results = [];

  // 1) Curated gazetteer — instant, fully bilingual, covers world capitals and
  //    major cities (including foreign cities searched by their Chinese name).
  for (const e of gazetteerSearch(text, lang)) results.push(gazetteerToPlace(e, lang));

  // 2) Remote geocoder.
  if (cjk) {
    // Open-Meteo returns nothing for CJK input; Photon resolves Chinese-named places.
    try {
      const params = new URLSearchParams({ q: text, limit: '8' });
      const data = await fetchJson(`https://photon.komoot.io/api/?${params}`, signal);
      const features = (data.features || [])
        .filter((f) => PHOTON_PLACE_TYPES.has(f.properties?.type) || f.properties?.osm_key === 'place')
        .sort((a, b) => placeRank(a) - placeRank(b));
      for (const f of features) {
        const p = photonToPlace(f, lang);
        if (p) results.push(p);
      }
    } catch { /* Photon optional */ }
  } else {
    try {
      const parameters = new URLSearchParams({ name: text, count: '7', language: zhMode ? 'zh' : 'en', format: 'json' });
      const data = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?${parameters}`, signal);
      for (const p of (data.results || [])) results.push(openMeteoToPlace(p, lang, zhMode));
    } catch {
      // Open-Meteo down — fall back to Photon for Latin queries too.
      try {
        const params = new URLSearchParams({ q: text, limit: '7', lang: 'en' });
        const data = await fetchJson(`https://photon.komoot.io/api/?${params}`, signal);
        for (const f of (data.features || [])) {
          const p = photonToPlace(f, lang);
          if (p) results.push(p);
        }
      } catch { /* both unavailable */ }
    }
  }

  const merged = dedupe(results).slice(0, 7);
  if (merged.length) remember(key, merged);
  return merged;
}

function placeRank(f) {
  const t = f.properties?.type;
  const order = { country: 0, state: 1, city: 2, town: 3, administrative: 4, village: 5, suburb: 6, locality: 7, hamlet: 8 };
  return order[t] ?? 9;
}

export async function reversePlace(latitude, longitude, lang = 'en') {
  const key = `${REVERSE_CACHE}${lang}-${latitude.toFixed(3)},${longitude.toFixed(3)}`;
  const previous = cached(key);
  if (previous) return previous;
  try { await ensurePlaces(); } catch { /* optional */ }
  const zhMode = lang === 'zh' || lang === 'tw';
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const id = `geo-${latitude.toFixed(3)},${longitude.toFixed(3)}`;
  let place = null;

  // Chinese modes: Photon reverse returns local-language names directly.
  if (zhMode) {
    try {
      const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude), lang: 'zh' });
      const data = await fetchJson(`https://photon.komoot.io/reverse?${params}`, null, 10_000);
      const p = data.features?.[0]?.properties;
      if (p && (p.name || p.city || p.locality)) {
        place = makePlace({
          id, name: p.city || p.name || p.locality || '',
          adminZh: p.state || p.county || '', countryZh: p.country || '',
          cc: p.countrycode || '', lat: latitude, lon: longitude, tz: timeZone
        }, lang);
      }
    } catch { /* fall through to BigDataCloud */ }
  }

  if (!place) {
    // BigDataCloud (English, reliable worldwide) then translate via gazetteer/country table.
    try {
      const parameters = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: 'en' });
      const data = await fetchJson(`https://api.bigdatacloud.net/data/reverse-geocode-client?${parameters}`, null, 12_000);
      const enName = data.city || data.locality || data.principalSubdivision || '';
      place = makePlace({
        id, enName, adminEn: data.principalSubdivision || '',
        countryEn: data.countryName || '', cc: data.countryCode || '',
        lat: latitude, lon: longitude, tz: timeZone
      }, lang);
    } catch {
      place = makePlace({ id, enName: '', lat: latitude, lon: longitude, tz: timeZone }, lang);
    }
  }

  // Ocean / remote points with no settled name: label by coordinate.
  if (!place.nameEn && !place.nameZh && !place.nameTw) {
    place.nameEn = `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
    place.nameZh = place.nameEn;
    place.nameTw = place.nameEn;
    place.name = place.nameEn;
  }
  place.latitude = latitude;
  place.longitude = longitude;
  place.timeZone = place.timeZone || timeZone;
  place.elevation = null;
  remember(key, place);
  return place;
}

export function browserLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser does not support location access.'));
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      () => reject(new Error('Location access was not available.')),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 15 * 60 * 1000 }
    );
  });
}

export function locationFromUrl() {
  const parameters = new URLSearchParams(globalThis.location?.search || '');
  const latRaw = parameters.get('lat');
  const lonRaw = parameters.get('lon');
  if (latRaw === null || lonRaw === null || latRaw.trim() === '' || lonRaw.trim() === '') return null;
  const latitude = Number(latRaw);
  const longitude = Number(lonRaw);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return {
    id: parameters.get('id') || `url-${latitude.toFixed(3)},${longitude.toFixed(3)}`,
    name: parameters.get('name') || 'Selected location',
    region: parameters.get('region') || '',
    country: parameters.get('country') || '',
    countryCode: parameters.get('cc') || '',
    latitude,
    longitude,
    timeZone: parameters.get('tz') || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  };
}

export function updateLocationUrl(location) {
  const url = new URL(globalThis.location.href);
  url.search = '';
  url.searchParams.set('lat', location.latitude.toFixed(4));
  url.searchParams.set('lon', location.longitude.toFixed(4));
  url.searchParams.set('name', location.name);
  if (location.region) url.searchParams.set('region', location.region);
  if (location.country) url.searchParams.set('country', location.country);
  if (location.countryCode) url.searchParams.set('cc', location.countryCode);
  if (location.timeZone) url.searchParams.set('tz', location.timeZone);
  globalThis.history?.replaceState({}, '', url);
}

export function savedLocation() {
  try { return JSON.parse(globalThis.localStorage?.getItem('wx-last-location') || 'null'); } catch { return null; }
}

export function saveLocation(location) {
  try { globalThis.localStorage?.setItem('wx-last-location', JSON.stringify(location)); } catch { /* Storage is optional. */ }
}