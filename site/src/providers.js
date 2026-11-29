const model = (id, name, countryCode, agency, modelName, family, priorSkill, docs, extra = {}) => ({
  id,
  name,
  countryCode,
  agency,
  modelName,
  family,
  priorSkill,
  horizonDays: 16,
  kind: 'open-meteo',
  apiModel: id,
  docs,
  local: false,
  ...extra
});

export const PROVIDERS = [
  model('ecmwf_ifs025', 'ECMWF', 'EU', 'European Centre for Medium-Range Weather Forecasts', 'IFS 0.25°', 'ecmwf', 0.99, 'https://open-meteo.com/en/docs/ecmwf-api'),
  model('icon_seamless', 'DWD · ICON', 'DE', 'Deutscher Wetterdienst', 'ICON Seamless', 'icon', 0.98, 'https://open-meteo.com/en/docs/dwd-api'),
  model('gfs_seamless', 'NOAA · GFS', 'US', 'National Oceanic and Atmospheric Administration', 'GFS Seamless', 'gfs', 0.96, 'https://open-meteo.com/en/docs/gfs-api'),
  model('ukmo_seamless', 'UK Met Office', 'GB', 'Met Office', 'Global Seamless', 'ukmo', 0.97, 'https://open-meteo.com/en/docs/ukmo-api'),
  model('meteofrance_seamless', 'Météo-France', 'FR', 'Météo-France', 'ARPEGE / AROME Seamless', 'meteofrance', 0.97, 'https://open-meteo.com/en/docs/meteofrance-api'),
  model('gem_seamless', 'Environment Canada', 'CA', 'Environment and Climate Change Canada', 'GEM Seamless', 'gem', 0.96, 'https://open-meteo.com/en/docs/gem-api'),
  model('jma_seamless', 'JMA', 'JP', 'Japan Meteorological Agency', 'GSM / MSM Seamless', 'jma', 0.95, 'https://open-meteo.com/en/docs/jma-api'),
  model('cma_grapes_global', 'CMA · GRAPES', 'CN', 'China Meteorological Administration', 'GRAPES Global', 'cma', 0.93, 'https://open-meteo.com/en/docs/cma-api'),
  model('metno_seamless', 'MET Norway', 'NO', 'Norwegian Meteorological Institute', 'MEPS / ECMWF Seamless', 'metno', 0.94, 'https://open-meteo.com/en/docs/metno-api'),
  model('knmi_seamless', 'KNMI', 'NL', 'Royal Netherlands Meteorological Institute', 'HARMONIE Seamless', 'knmi', 0.94, 'https://open-meteo.com/en/docs/knmi-api'),
  model('dmi_seamless', 'DMI', 'DK', 'Danish Meteorological Institute', 'HARMONIE AROME Seamless', 'dmi', 0.93, 'https://open-meteo.com/en/docs/dmi-api'),
  model('geosphere_seamless', 'GeoSphere', 'AT', 'GeoSphere Austria', 'C-LAEF Seamless', 'geosphere', 0.92, 'https://open-meteo.com/en/docs/geosphere-austria-api'),
  {
    id: 'metno_locationforecast',
    name: 'MET Norway · Official',
    shortName: 'MET Norway',
    countryCode: 'NO',
    agency: 'Norwegian Meteorological Institute',
    modelName: 'Locationforecast 2.0',
    family: 'ecmwf',
    fallbackFamily: 'ecmwf',
    priorSkill: 0.96,
    horizonDays: 10,
    kind: 'metno',
    docs: 'https://api.met.no/',
    terms: 'https://api.met.no/doc/TermsOfService',
    local: true
  },
  {
    id: 'nws_forecast',
    name: 'NWS · Official',
    shortName: 'NOAA NWS',
    countryCode: 'US',
    agency: 'US National Weather Service',
    modelName: 'National Blend / point forecast',
    family: 'gfs',
    fallbackFamily: 'gfs',
    priorSkill: 0.98,
    horizonDays: 7,
    kind: 'nws',
    docs: 'https://www.weather.gov/documentation/services-web-api',
    terms: 'https://www.weather.gov/disclaimer',
    local: true
  },
  {
    id: 'hko_forecast',
    name: 'Hong Kong Observatory',
    shortName: 'HKO',
    countryCode: 'HK',
    agency: 'Hong Kong Observatory',
    modelName: '9-day official forecast',
    family: 'hko',
    fallbackFamily: 'hko',
    priorSkill: 0.98,
    horizonDays: 9,
    kind: 'hko',
    docs: 'https://www.hko.gov.hk/en/abouthko/opendata_intro.htm',
    terms: 'https://data.gov.hk/en/about-open-data',
    local: true
  },
  {
    id: 'eccc_forecast',
    name: 'Environment Canada · Official',
    shortName: 'ECCC',
    countryCode: 'CA',
    agency: 'Environment and Climate Change Canada',
    modelName: 'Official city forecast',
    family: 'gem',
    fallbackFamily: 'gem',
    priorSkill: 0.98,
    horizonDays: 7,
    kind: 'eccc',
    docs: 'https://eccc-msc.github.io/open-data/msc-data/citypage-weather/readme_citypageweather_en/',
    terms: 'https://open.canada.ca/en/open-government-licence-canada',
    local: true
  }
];

export const OPEN_METEO_MODELS = PROVIDERS.filter((provider) => provider.kind === 'open-meteo');

export function providerById(id) {
  return PROVIDERS.find((provider) => provider.id === id);
}

export function appliesTo(provider, location) {
  if (provider.kind !== 'metno' && provider.kind !== 'nws' && provider.kind !== 'hko' && provider.kind !== 'eccc') return true;
  if (provider.kind === 'nws') return ['US', 'PR', 'VI', 'GU', 'AS', 'MP'].includes(location.countryCode);
  if (provider.kind === 'hko') return location.latitude >= 21.7 && location.latitude <= 22.8 && location.longitude >= 113.5 && location.longitude <= 114.8;
  if (provider.kind === 'eccc') return location.countryCode === 'CA';
  return location.latitude >= 54 && location.latitude <= 72 && location.longitude >= 4 && location.longitude <= 32;
}
