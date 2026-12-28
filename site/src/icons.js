export function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}

const paths = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  external: '<path d="M14 3h7v7M10 14 21 3M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6"/>',
  wind: '<path d="M3 8h10.5a2.5 2.5 0 1 0-2.4-3.2M3 12h14a2.5 2.5 0 1 1-2.4 3.2M3 16h6"/>',
  drop: '<path d="M12 3S5.5 10 5.5 14.8a6.5 6.5 0 0 0 13 0C18.5 10 12 3 12 3Z"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  gauge: '<path d="M4 19a9 9 0 1 1 16 0M12 12l4-4M7 17h10"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M6.1 8a7 7 0 0 1 11.6-2L20 8M4 16l2.3 2A7 7 0 0 0 18 16"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  star: '<path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9L12 3.2z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 9.5h16M8 3.5v3M16 3.5v3"/>',
  layers: '<path d="M12 3.5l9 4.5-9 4.5-9-4.5 9-4.5Z"/><path d="M3 12.5l9 4.5 9-4.5M3 16.5l9 4.5 9-4.5"/>',
  rain: '<path d="M7 14h10a4 4 0 0 0 .4-8A5.5 5.5 0 0 0 6.8 5a4.5 4.5 0 0 0 .2 9Z"/><path d="M8 17l-1 3M12.5 17l-1 3M17 17l-1 3"/>',
  sunrise: '<path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 4v4M9 6.5L12 4l3 2.5"/>',
  sunset: '<path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 8V4M9.5 5.5L12 8l2.5-2.5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  widget: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M3.5 10h17M10 10v10.5"/>',
  share: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.4 10.8 7.2-4.2M8.4 13.2l7.2 4.2"/>',
  download: '<path d="M12 3v11m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c2.6 2.7 4 5.8 4 9s-1.4 6.3-4 9c-2.6-2.7-4-5.8-4-9s1.4-6.3 4-9Z"/>',
  cloud: '<path d="M7 18h10.5a4.2 4.2 0 0 0 .4-8.4A6 6 0 0 0 6.6 8.6a4.6 4.6 0 0 0 .4 9.4Z"/>',
  chart: '<path d="M4 19V5M4 19h16"/><path d="m7 15 3.5-4 3 2.5L20 7"/>'
};

export function uiIcon(name, className = '') {
  if (name === 'star_filled') {
    return `<svg class="ui-icon ${className}" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths.star}</svg>`;
  }
  return `<svg class="ui-icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.info}</svg>`;
}

export function brandLogoSvg(size = 30) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 96 96" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="92" height="92" rx="24" fill="#0a0a0c" stroke="#9a6bff" stroke-width="5"/>
    <path d="M22 52a26 26 0 0 1 52 0" stroke="#9a6bff" stroke-width="9" stroke-linecap="round"/>
    <circle cx="48" cy="49" r="13" fill="#e9c46a"/>
    <path d="M22 62h52M32 73h32" stroke="#9a6bff" stroke-width="7" stroke-linecap="round"/>
  </svg>`;
}

export function weatherIcon(code = 3, className = '') {
  const value = Number(code);
  let content = '<path class="cloud" d="M8 20C8 15 11 12 15 12C16 6 22 3 28 3C34 3 39 6 40 12C44 12 46 15 46 20Z"/>';
  if (value <= 1) {
    content = '<circle class="sun" cx="25" cy="25" r="9"/><path class="sun-ray" d="M25 7v5M25 38v5M7 25h5M38 25h5M12 12l4 4M34 34l4 4M38 12l-4 4M16 34l-4 4"/>';
  } else if (value === 2) {
    content = '<circle class="sun" cx="41" cy="9" r="6"/><path class="sun-ray" d="M41 1v2M49 9h2M47 3l1.5-1.5M35 3l-1.5-1.5"/>' + content;
  } else if (value === 45 || value === 48) {
    content = '<path class="fog" d="M8 26h38M5 32h40M9 38h35M14 44h28"/>' + content;
  } else if (value >= 51 && value <= 67 || value >= 80 && value <= 82) {
    content += '<path class="rain" d="m14 24-3 7M25 24l-3 7M36 24l-3 7"/>';
    if (value >= 65) content += '<path class="rain" d="m18 34-3 7M29 34l-3 7M40 34l-3 7"/>';
  } else if (value >= 71 && value <= 77 || value >= 85 && value <= 86) {
    content += '<path class="snow" d="M16 25v9M11.5 27.5l9 4M20.5 27.5l-9 4M34 25v9M29.5 27.5l9 4M38.5 27.5l-9 4"/>';
  } else if (value >= 95) {
    content += '<path class="lightning" d="m25 24-7 13h7l-3 10 13-16h-8l4-7Z"/>';
  }
  return `<svg class="weather-icon ${className}" viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${weatherLabel(value)}">${content}</svg>`;
}

export function weatherLabel(code) {
  return ({ 0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Heavy freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Rain showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Severe thunderstorm' })[code] || 'Weather conditions';
}
