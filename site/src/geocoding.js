const SEARCH_CACHE = 'wx-geocode-v1-';
const SEARCH_TTL = 24 * 60 * 60 * 1000;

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

export async function searchPlaces(query, signal) {
  const text = query.trim();
  if (text.length < 2) return [];
  const key = `${SEARCH_CACHE}${text.toLowerCase()}`;
  const previous = cached(key);
  if (previous) return previous;
  const parameters = new URLSearchParams({ name: text, count: '7', language: 'en', format: 'json' });
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${parameters}`, { signal });
  if (!response.ok) throw new Error('Place search is temporarily unavailable.');
  const data = await response.json();
  const results = (data.results || []).map((place) => ({
    id: place.id,
    name: place.name,
    region: [place.admin1, place.country].filter(Boolean).join(', '),
    country: place.country || '',
    countryCode: place.country_code || '',
    latitude: place.latitude,
    longitude: place.longitude,
    timeZone: place.timezone || 'UTC',
    elevation: place.elevation
  }));
  remember(key, results);
  return results;
}

export async function reversePlace(latitude, longitude) {
  const parameters = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: 'en' });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  let data;
  try {
    const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${parameters}`, { signal: controller.signal });
    if (!response.ok) throw new Error('Reverse geocoding unavailable');
    data = await response.json();
  } finally {
    clearTimeout(timeout);
  }
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return {
    id: `geo-${latitude.toFixed(3)},${longitude.toFixed(3)}`,
    name: data.city || data.locality || data.principalSubdivision || 'Your location',
    region: [data.principalSubdivision, data.countryName].filter(Boolean).join(', '),
    country: data.countryName || '',
    countryCode: data.countryCode || '',
    latitude,
    longitude,
    timeZone,
    elevation: null
  };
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
