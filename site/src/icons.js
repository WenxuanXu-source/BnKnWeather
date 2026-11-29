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
  wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h6"/>',
  drop: '<path d="M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13Z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  gauge: '<path d="M4 19a9 9 0 1 1 16 0M12 12l4-4M7 17h10"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  refresh: '<path d="M20 7v5h-5M4 17v-5h5M6.1 8a7 7 0 0 1 11.6-2L20 8M4 16l2.3 2A7 7 0 0 0 18 16"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>'
};

export function uiIcon(name, className = '') {
  return `<svg class="ui-icon ${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.info}</svg>`;
}

export function weatherIcon(code = 3, className = '') {
  const value = Number(code);
  let content = '<path class="cloud" d="M8 18h37a8 8 0 0 0 .8-16A12 12 0 0 0 23 4 10 10 0 0 0 8 18Z"/>';
  if (value <= 1) {
    content = '<circle class="sun" cx="25" cy="25" r="9"/><path class="sun-ray" d="M25 7v5M25 38v5M7 25h5M38 25h5M12 12l4 4M34 34l4 4M38 12l-4 4M16 34l-4 4"/>';
  } else if (value === 2) {
    content = '<circle class="sun" cx="34" cy="15" r="7"/><path class="sun-ray" d="M34 3v3M22 15h3M46 15h3M26 7l2 2M42 7l-2 2"/>' + content;
  } else if (value === 45 || value === 48) {
    content = '<path class="fog" d="M8 16h38M5 23h40M9 30h35M14 37h28"/>' + content;
  } else if (value >= 51 && value <= 67 || value >= 80 && value <= 82) {
    content += '<path class="rain" d="m14 24-3 7M25 24l-3 7M36 24l-3 7"/>';
    if (value >= 65) content += '<path class="rain" d="m18 34-3 7M29 34l-3 7M40 34l-3 7"/>';
  } else if (value >= 71 && value <= 77 || value >= 85 && value <= 86) {
    content += '<path class="snow" d="M16 25v9M11.5 27.5l9 4M20.5 27.5l-9 4M34 25v9M29.5 27.5l9 4M38.5 27.5l-9 4"/>';
  } else if (value >= 95) {
    content += '<path class="lightning" d="m25 20-7 13h7l-3 10 13-16h-8l4-7Z"/>';
  }
  return `<svg class="weather-icon ${className}" viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${weatherLabel(value)}">${content}</svg>`;
}

export function weatherLabel(code) {
  return ({ 0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Heavy freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Rain showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Severe thunderstorm' })[code] || 'Weather conditions';
}
