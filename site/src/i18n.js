// v1.4 trilingual layer: English + Simplified Chinese + Traditional Chinese.
// Chinese typography (both variants): large display text uses KaiTi (WxKai), body/small
// text uses SongTi (WxSong); Western letters and digits stay serif in Chinese modes.
// Pure chart/snapshot helpers in core.js / ensemble.js stay English; this module localises
// their output strings at render time so unit tests and the widget contract remain stable.

const LANG_KEY = 'wx-lang';
const LANGS = ['en', 'zh', 'tw'];

let current = 'en';
try {
  const saved = globalThis.localStorage?.getItem(LANG_KEY);
  if (LANGS.includes(saved)) current = saved;
} catch { /* default en */ }

export function getLang() { return current; }
export function isZh() { return current === 'zh' || current === 'tw'; }
export function isHant() { return current === 'tw'; }

function langAttrs(root) {
  root.lang = current === 'zh' ? 'zh-Hans' : current === 'tw' ? 'zh-Hant' : 'en';
  root.dataset.lang = current;
}

function applyToDocument() {
  if (typeof document !== 'undefined' && document.documentElement) langAttrs(document.documentElement);
}

export function setLang(lang) {
  current = LANGS.includes(lang) ? lang : 'en';
  try { globalThis.localStorage?.setItem(LANG_KEY, current); } catch { /* optional */ }
  applyToDocument();
  return current;
}

// Apply persisted language to <html> as early as possible (called from app boot).
export function applyLangAttr() {
  applyToDocument();
}

const EN = {
  'brand.name': 'Weather',
  'nav.now': 'Now', 'nav.hourly': 'Hourly', 'nav.forecast': 'Forecast', 'nav.ensemble': 'Ensemble', 'nav.models': 'Models',
  'top.places': 'Saved places', 'top.refresh': 'Refresh forecast', 'top.theme': 'Switch colour theme',
  'top.share': 'Share weather poster', 'top.widget': 'Home-screen widget',
  'theme.toLight': 'Switch to light theme', 'theme.toDark': 'Switch to dark theme',
  'loc.change': 'Change location', 'loc.locate': 'Locate', 'loc.locateTitle': 'Use my current location',
  'loc.unit': 'Temperature unit', 'nav.sections': 'Sections',
  'share.kindLabel': 'Poster kind', 'share.previewAria': 'Weather poster preview',
  'loc.meta': 'Local weather', 'loc.selected': 'Selected location',
  'loc.local': 'Local {time}', 'loc.updated': 'Updated {time}', 'loc.cached': ' (cached)', 'loc.refreshing': 'Refreshing…',
  'sheet.title': 'Location & settings', 'sheet.close': 'Close',
  'search.placeholder': 'Search any city or place…', 'search.label': 'Search any city or place', 'search.submit': 'Search',
  'search.searching': 'Searching worldwide…', 'search.none': 'No matching places. Try another spelling.',
  'search.unavailable': 'Place search is unavailable. Please try again.', 'search.unavailableShort': 'Place search is unavailable.',
  'search.noMatch': 'No places matched “{q}”.',
  'sheet.locate': 'Use my location', 'sheet.favorites': 'Saved places',
  'widget.title': 'Home-screen widget', 'widget.pin': 'Add widget to home screen',
  'widget.help': 'See consensus temperature, model range and the next 4 days right on your Android home screen. Updates every 30 minutes and follows the location and unit chosen here.',
  'widget.helpWeb': 'Widgets are part of the Weather Android app. Install it from weather.wenxuanxu.uk/app/, then tap “Add widget to home screen”, or long-press your home screen → Widgets → Weather. The widget follows the location and unit you choose in the app.',
  'widget.confirm': 'Confirm the widget on your home screen', 'widget.openApp': 'Open this page in the Weather Android app to pin the widget',
  'method.open': 'Sources & method', 'method.title': 'Sources & method',
  'method.h3': 'Transparent by design',
  'method.p1': 'Every agency remains visible. The gold consensus line uses a family-weighted median for temperature and weighted votes for conditions, so several versions of the same modelling system do not outvote independent agencies.',
  'method.p2': '“Confidence” combines temperature spread, condition consensus, source coverage and lead time; it is a guide, not a calibrated probability of being correct. It is capped at 60% with one independent model family and 80% with two.',
  'method.p3': 'Initial weights are conservative editorial priors, not claimed accuracy scores.',
  'method.p3verified': 'Local archive verification is active: {n} matched forecast days. Weights blend measured performance with conservative priors.',
  'method.p3idle': 'Initial weights are conservative editorial priors, not claimed accuracy scores. Return within 15 days to begin local verification.',
  'method.p4': 'The Ensemble chart plots each global model’s own daily forecast without smoothing distortion, and merges their streams into the gold consensus. Tap a model chip below the chart to isolate its line.',
  'method.h4': 'Providers', 'method.small': 'Forecast data from Open-Meteo, MET Norway, US NWS, HKO and Environment Canada. Place search by Open-Meteo & Photon; reverse geocoding by Photon & BigDataCloud. Global map tiles by Esri; cloud imagery by NASA GIBS (NOAA VIIRS); precipitation radar by RainViewer.',
  'method.horizon': '{cc} · {d}d horizon',
  'sheet.foot': 'Wenxuan Xu Weather · weather.wenxuanxu.uk',
  'lang.label': 'Language', 'lang.en': 'English', 'lang.zh': '简体中文', 'lang.tw': '繁體中文',
  'loading.finding': 'Finding your location…', 'loading.permission': 'Your browser will ask for permission',
  'loading.reading': 'Reading the weather…', 'loading.consulting': 'Consulting international weather agencies',
  'loading.for': 'Forecast for {name}', 'loading.comparing': 'Comparing independent weather agencies',
  'loading.failed': 'The weather is out of reach.', 'loading.wrong': 'Something went wrong.', 'loading.retry': 'Try again',
  'loading.your': 'Your location',
  'notice.noLocation': 'Location access is unavailable. Tap the city name to search for your place.',
  'noscript': 'JavaScript is required to retrieve live weather forecasts.',
  'now.kicker': 'CURRENT', 'now.live': '{n} live sources', 'now.liveOne': '{n} live source', 'now.noLive': 'No live readings',
  'now.overnight': 'Overnight', 'now.daytime': 'Daytime', 'now.families': '{n} model families', 'now.familyOne': '{n} model family',
  'now.feels': 'Feels like', 'now.today': 'Today', 'now.unavailable': 'Unavailable', 'now.dailyBelow': 'Daily consensus below',
  'now.noObs': 'Sources did not return current observations.',
  'metric.wind': 'Wind', 'metric.humidity': 'Humidity', 'metric.rain': 'Rain', 'metric.visibility': 'Visibility',
  'metric.sunrise': 'Sunrise', 'metric.sunset': 'Sunset', 'metric.local': 'local',
  'now.agreement': 'Source agreement', 'now.sources': '{n} sources', 'now.delta': 'Δ {d}°',
  'now.highEst': 'Today high estimates', 'now.median': 'Median {t}',
  'now.next12': 'Next 12 hours', 'now.maxRain': 'Max rain {p}%', 'now.maxRainNone': 'Max rain —',
  'now.noHourly': 'Hourly detail is temporarily unavailable.',
  'now.summary': 'Low near <b class="gold-t">{low}</b> around {lowH}:00, high <b class="lav-t">{high}</b> near {highH}:00. {tail}',
  'now.wet': 'Rain or snow possible — up to {p}% chance.', 'now.dry': 'No significant precipitation indicated.',
  'now.now': 'Now',
  'hourly.next24': 'Next 24 h', 'hourly.today': 'Today', 'hourly.sourceLabel': 'Hourly source model',
  'hourly.temp': 'Temperature', 'hourly.rainChance': 'Rain chance',
  'hourly.caption': '24 hours at a glance · temp & rain', 'hourly.tap': 'Tap an hour to mark it',
  'hourly.nextDay': 'Lavender hours = next day', 'hourly.localTime': 'Today in local time',
  'hourly.noData': 'Hourly data is temporarily unavailable.', 'hourly.noSource': 'No hourly data from this source.',
  'hourly.hl': 'High {hi} · Low {lo}', 'hourly.aria': 'Hourly forecast from {src}',
  'fc.days1': 'Days 1–8', 'fc.days2': 'Days 9–16', 'fc.consensus': 'Consensus', 'fc.conf': 'conf',
  'fc.confidence': 'Confidence {p}%', 'fc.range80': '80% range {a}–{b}',
  'fc.rainChance': 'Rain chance', 'fc.heavyRain': 'Heavy rain', 'fc.snow': 'Snow / sleet',
  'fc.spread': 'Spread {d}° range', 'fc.coverage': 'Coverage {p}%', 'fc.families': '{n} families',
  'fc.noDay': 'No forecast for this day', 'fc.rain': '{p}% rain',
  'fc.selected': 'Day {n} selected — Ensemble & Models follow',
  'ens.high': 'Daily high', 'ens.low': 'Daily low', 'ens.rangeLabel': 'Ensemble range', 'ens.nextDays': 'Next {n} days',
  'ens.consensus': 'Consensus', 'ens.models': '{n} models', 'ens.band': 'Min–max', 'ens.all': 'All models',
  'ens.noConsensus': 'No consensus for this day', 'ens.consHigh': 'Consensus high', 'ens.consLow': 'Consensus low',
  'ens.modelRange': 'Model range', 'ens.within': 'Within ±2°',
  'ens.fitNote': 'Model streams merge into the gold consensus line.', 'ens.mean': ' Mean {t}° across {n} models.',
  'ens.noModels': 'No model forecasts available for this range.',
  'ens.tapDate': 'tap a date to inspect the fit',
  'ens.aria': 'Ensemble fit chart: {n} model forecasts merging into the weighted consensus',
  'models.forecast': 'Forecast models', 'models.live': 'Live observations',
  'models.prev': 'Previous day', 'models.next': 'Next day',
  'models.agency': 'Agency', 'models.hl': 'H / L', 'models.rain': 'Rain', 'models.weight': 'Weight',
  'models.temp': 'Temp', 'models.hum': 'Hum.', 'models.wind': 'Wind',
  'models.consensus': 'Consensus', 'models.highRange': 'High range', 'models.conf': 'Conf. {p}%',
  'models.dayOf': 'Day {n} of 16 · tap ‹ › to change',
  'models.noLive': 'No live observations available right now.',
  'models.consNow': 'Consensus now', 'models.range': 'Range', 'models.noCons': 'No live consensus',
  'models.now': 'Now · {time}', 'models.unblended': 'Unblended observations, latest reading per agency',
  'models.hourlyView': '{src} hourly view',
  'fav.empty': 'No saved places yet. Use the star in the top bar to save the current location.',
  'fav.remove': 'Remove {name}', 'fav.notReady': 'Location is not ready yet.',
  'fav.removed': 'Removed {name} from saved places', 'fav.saved': 'Saved {name} to your places',
  'sidebar.title': 'Saved places', 'sidebar.save': 'Save current place', 'sidebar.unsave': 'Remove current place',
  'sidebar.empty': 'No saved places yet. Save the current location, or search for a new place below.',
  'sidebar.current': 'Current', 'sidebar.search': 'Search a new place…', 'sidebar.removeAria': 'Remove {name}',
  'sidebar.saved': 'Saved {name}', 'sidebar.removed': 'Removed {name}',
  'share.title': 'Share weather poster', 'share.today': 'Today', 'share.forecast': 'Forecast',
  'share.todayDesc': 'Current temperature & condition with an hourly temperature curve.',
  'share.forecastDesc': 'Every model’s outlook plus the gold consensus, with the daily consensus list below.',
  'share.share': 'Share image', 'share.save': 'Save image', 'share.generating': 'Rendering poster…',
  'share.ready': 'Poster ready', 'share.saved': 'Poster saved to your device', 'share.downloaded': 'Poster downloaded',
  'share.failed': 'Could not render the poster. Please try again.', 'share.noData': 'Weather data is not ready yet.',
  'share.shared': 'Poster shared', 'share.cancelled': '',
  'poster.brand': 'WENXUAN XU WEATHER', 'poster.site': 'weather.wenxuanxu.uk',
  'poster.todayTitle': 'TODAY’S WEATHER', 'poster.forecastTitle': 'MULTI-MODEL FORECAST',
  'poster.feels': 'Feels like {t}', 'poster.todayRange': 'Today {lo} / {hi}',
  'poster.hourlyTitle': 'NEXT 24 HOURS · TEMPERATURE', 'poster.consensusTitle': 'CONSENSUS · NEXT {n} DAYS',
  'poster.dailyTitle': 'DAILY CONSENSUS', 'poster.legendCons': 'Consensus', 'poster.legendModels': '{n} models', 'poster.legendBand': 'Min–max',
  'poster.confidence': 'Confidence {p}%', 'poster.sources': '{n} sources · {f} families',
  'poster.generated': 'Generated {time}', 'poster.rain': 'Rain {p}%', 'poster.high': 'High', 'poster.low': 'Low',
  'poster.dailyHead': 'OUR CONSENSUS · DAY BY DAY', 'poster.now': 'Now',
  'refresh.done': 'Weather updated from all available sources.',
  'nav.global': 'Global',
  'global.title': 'Global view', 'global.cloud': 'Clouds', 'global.rain': 'Rain',
  'global.temp': 'Temps', 'global.sat': 'Satellite', 'global.labels': 'Names',
  'global.reset': 'Reset view', 'global.locate': 'My location', 'global.locateNA': 'Location is unavailable.',
  'global.opacity': 'Cloud opacity', 'global.speed': 'Speed', 'global.play': 'Play', 'global.pause': 'Pause',
  'global.radarTime': 'Radar time', 'global.loading': 'Loading…', 'global.unavailable': 'The map is temporarily unavailable.',
  'global.retry': 'Retry', 'global.cloudNA': 'Cloud imagery is unavailable right now.',
  'global.rainNA': 'Precipitation radar is unavailable right now.', 'global.tempNA': 'City temperatures are unavailable right now.',
  'global.tapHint': 'Tap the map to inspect the weather at any point',
  'global.viewWeather': 'View weather', 'global.save': 'Save', 'global.saved': 'Saved', 'global.close': 'Close',
  'global.feels': 'Feels like', 'global.wind': 'Wind', 'global.humidity': 'Humidity', 'global.updated': 'Updated',
  'global.noData': 'No weather data for this point.', 'global.point': 'Selected point'
};

const ZH = {
  'brand.name': '天气',
  'nav.now': '现在', 'nav.hourly': '小时', 'nav.forecast': '预报', 'nav.ensemble': '综合', 'nav.models': '各家',
  'top.places': '收藏地点', 'top.refresh': '刷新预报', 'top.theme': '切换配色主题',
  'top.share': '分享天气海报', 'top.widget': '桌面小组件',
  'theme.toLight': '切换到浅色主题', 'theme.toDark': '切换到深色主题',
  'loc.change': '更换地点', 'loc.locate': '定位', 'loc.locateTitle': '使用我的当前位置',
  'loc.unit': '温度单位', 'nav.sections': '视图导航',
  'share.kindLabel': '海报类型', 'share.previewAria': '天气海报预览',
  'loc.meta': '本地天气', 'loc.selected': '所选地点',
  'loc.local': '当地 {time}', 'loc.updated': '更新于 {time}', 'loc.cached': '（缓存）', 'loc.refreshing': '刷新中…',
  'sheet.title': '地点与设置', 'sheet.close': '关闭',
  'search.placeholder': '搜索任意城市或地点…', 'search.label': '搜索任意城市或地点', 'search.submit': '搜索',
  'search.searching': '正在全球搜索…', 'search.none': '没有匹配的地点，请换个拼写试试。',
  'search.unavailable': '地点搜索暂不可用，请稍后再试。', 'search.unavailableShort': '地点搜索暂不可用。',
  'search.noMatch': '没有与「{q}」匹配的地点。',
  'sheet.locate': '使用我的位置', 'sheet.favorites': '收藏地点',
  'widget.title': '桌面小组件', 'widget.pin': '添加到主屏幕',
  'widget.help': '在安卓主屏幕直接查看综合气温、各家模式区间与未来 4 天预报。每 30 分钟更新，并跟随此处选择的地点与单位。',
  'widget.helpWeb': '小组件是天气安卓 App 的功能。请先从 weather.wenxuanxu.uk/app/ 安装，再点「添加到主屏幕」；或长按主屏幕 → 小组件 → 天气。小组件会跟随你在 App 中选择的地点与单位。',
  'widget.confirm': '请在主屏幕确认添加小组件', 'widget.openApp': '请在天气安卓 App 中打开本页以添加小组件',
  'method.open': '来源与方法', 'method.title': '来源与方法',
  'method.h3': '透明设计',
  'method.p1': '每一家机构都保持可见。金色综合线对气温采用「模式家族加权中位数」、对天气状况采用加权投票，因此同一建模系统的多个版本不会压过独立机构的声音。',
  'method.p2': '「置信度」综合了气温离散度、天气状况共识、来源覆盖与提前期；它是参考指引，并非经过校准的「正确概率」。仅一家独立模式家族时上限 60%，两家时上限 80%。',
  'method.p3': '初始权重是保守的编辑先验，并非声称的准确率分数。',
  'method.p3verified': '本地档案验证已启用：{n} 个匹配的预报日。权重将实测表现与保守先验混合。',
  'method.p3idle': '初始权重是保守的编辑先验，并非声称的准确率分数。15 天内再次访问即可开始本地验证。',
  'method.p4': '综合图逐日绘制每个全球模式自己的预报，不做平滑失真，并把各家溪流汇入金色综合线。点按图下方的模式标签可单独查看某一家。',
  'method.h4': '数据机构', 'method.small': '预报数据来自 Open-Meteo、挪威气象局、美国 NWS、香港天文台与加拿大环境部。地点搜索由 Open-Meteo 与 Photon 提供；反向地理编码由 Photon 与 BigDataCloud 提供。全球地图瓦片由 Esri 提供；云图由 NASA GIBS（NOAA VIIRS）提供；降水雷达由 RainViewer 提供。',
  'method.horizon': '{cc} · {d} 天预报',
  'sheet.foot': '天气 · weather.wenxuanxu.uk',
  'lang.label': '语言', 'lang.en': 'English', 'lang.zh': '简体中文', 'lang.tw': '繁體中文',
  'loading.finding': '正在定位…', 'loading.permission': '浏览器将请求定位权限',
  'loading.reading': '正在读取天气…', 'loading.consulting': '正在咨询国际气象机构',
  'loading.for': '{name} 的预报', 'loading.comparing': '正在比对独立气象机构',
  'loading.failed': '暂时无法获取天气。', 'loading.wrong': '出了点问题。', 'loading.retry': '重试',
  'loading.your': '你的位置',
  'notice.noLocation': '无法获取定位。点按城市名即可搜索你的地点。',
  'noscript': '需要启用 JavaScript 才能获取实时天气预报。',
  'now.kicker': '当前', 'now.live': '{n} 家实时来源', 'now.liveOne': '{n} 家实时来源', 'now.noLive': '暂无实时读数',
  'now.overnight': '夜间', 'now.daytime': '白天', 'now.families': '{n} 个模式家族', 'now.familyOne': '{n} 个模式家族',
  'now.feels': '体感', 'now.today': '今日', 'now.unavailable': '暂不可用', 'now.dailyBelow': '下方为每日综合',
  'now.noObs': '各家来源未返回当前观测。',
  'metric.wind': '风速', 'metric.humidity': '湿度', 'metric.rain': '降水', 'metric.visibility': '能见度',
  'metric.sunrise': '日出', 'metric.sunset': '日落', 'metric.local': '当地',
  'now.agreement': '来源一致性', 'now.sources': '{n} 家来源', 'now.delta': '温差 {d}°',
  'now.highEst': '今日最高温估计', 'now.median': '中位 {t}',
  'now.next12': '未来 12 小时', 'now.maxRain': '最大降水概率 {p}%', 'now.maxRainNone': '最大降水概率 —',
  'now.noHourly': '逐小时详情暂不可用。',
  'now.summary': '最低约 <b class="gold-t">{low}</b>（{lowH}:00 前后），最高 <b class="lav-t">{high}</b>（{highH}:00 前后）。{tail}',
  'now.wet': '可能有雨或雪——概率最高 {p}%。', 'now.dry': '无明显降水迹象。',
  'now.now': '现在',
  'hourly.next24': '未来 24 小时', 'hourly.today': '今天', 'hourly.sourceLabel': '逐小时来源模式',
  'hourly.temp': '气温', 'hourly.rainChance': '降水概率',
  'hourly.caption': '24 小时一览 · 气温与降水', 'hourly.tap': '点按小时可标记',
  'hourly.nextDay': '淡紫色小时 = 次日', 'hourly.localTime': '今天（当地时间）',
  'hourly.noData': '逐小时数据暂不可用。', 'hourly.noSource': '该来源暂无逐小时数据。',
  'hourly.hl': '最高 {hi} · 最低 {lo}', 'hourly.aria': '来自 {src} 的逐小时预报',
  'fc.days1': '第 1–8 天', 'fc.days2': '第 9–16 天', 'fc.consensus': '综合', 'fc.conf': '置信',
  'fc.confidence': '置信度 {p}%', 'fc.range80': '80% 区间 {a}–{b}',
  'fc.rainChance': '降水概率', 'fc.heavyRain': '强降水', 'fc.snow': '雪 / 雨夹雪',
  'fc.spread': '离散 {d}° 区间', 'fc.coverage': '覆盖 {p}%', 'fc.families': '{n} 个家族',
  'fc.noDay': '该日暂无预报', 'fc.rain': '降水 {p}%',
  'fc.selected': '已选第 {n} 天——综合与各家视图随之联动',
  'ens.high': '每日最高', 'ens.low': '每日最低', 'ens.rangeLabel': '综合图范围', 'ens.nextDays': '未来 {n} 天',
  'ens.consensus': '综合', 'ens.models': '{n} 家模式', 'ens.band': '最小–最大', 'ens.all': '全部模式',
  'ens.noConsensus': '该日暂无综合', 'ens.consHigh': '综合最高', 'ens.consLow': '综合最低',
  'ens.modelRange': '模式区间', 'ens.within': '±2° 以内',
  'ens.fitNote': '各家溪流汇入金色综合线。', 'ens.mean': ' {n} 家模式均值 {t}°。',
  'ens.noModels': '该范围暂无模式预报。',
  'ens.tapDate': '点按日期查看拟合',
  'ens.aria': '综合拟合图：{n} 家模式预报汇入加权综合',
  'models.forecast': '预报模式', 'models.live': '实时观测',
  'models.prev': '前一天', 'models.next': '后一天',
  'models.agency': '机构', 'models.hl': '最高 / 最低', 'models.rain': '降水', 'models.weight': '权重',
  'models.temp': '气温', 'models.hum': '湿度', 'models.wind': '风速',
  'models.consensus': '综合', 'models.highRange': '最高区间', 'models.conf': '置信 {p}%',
  'models.dayOf': '第 {n} 天 / 共 16 天 · 点 ‹ › 切换',
  'models.noLive': '当前暂无实时观测。',
  'models.consNow': '当前综合', 'models.range': '区间', 'models.noCons': '暂无实时综合',
  'models.now': '现在 · {time}', 'models.unblended': '未混合的观测，每家机构最新读数',
  'models.hourlyView': '{src} 逐小时视图',
  'fav.empty': '还没有收藏地点。点按顶栏星标即可收藏当前地点。',
  'fav.remove': '移除 {name}', 'fav.notReady': '地点尚未就绪。',
  'fav.removed': '已从收藏移除 {name}', 'fav.saved': '已收藏 {name}',
  'sidebar.title': '收藏地点', 'sidebar.save': '收藏当前地点', 'sidebar.unsave': '取消收藏当前地点',
  'sidebar.empty': '还没有收藏地点。收藏当前地点，或在下方搜索新地点。',
  'sidebar.current': '当前', 'sidebar.search': '搜索新地点…', 'sidebar.removeAria': '移除 {name}',
  'sidebar.saved': '已收藏 {name}', 'sidebar.removed': '已移除 {name}',
  'share.title': '分享天气海报', 'share.today': '当日天气', 'share.forecast': '未来预报',
  'share.todayDesc': '强调当前气温与天气，附逐小时气温折线。',
  'share.forecastDesc': '各家观点与金色综合线同图呈现，下方罗列本站每日综合。',
  'share.share': '分享图片', 'share.save': '保存图片', 'share.generating': '正在生成海报…',
  'share.ready': '海报已就绪', 'share.saved': '海报已保存到设备', 'share.downloaded': '海报已下载',
  'share.failed': '海报生成失败，请重试。', 'share.noData': '天气数据尚未就绪。',
  'share.shared': '海报已分享', 'share.cancelled': '',
  'poster.brand': '天气', 'poster.site': 'weather.wenxuanxu.uk',
  'poster.todayTitle': '当日天气', 'poster.forecastTitle': '多家模式预报',
  'poster.feels': '体感 {t}', 'poster.todayRange': '今日 {lo} / {hi}',
  'poster.hourlyTitle': '未来 24 小时 · 气温', 'poster.consensusTitle': '综合 · 未来 {n} 天',
  'poster.dailyTitle': '每日综合', 'poster.legendCons': '综合', 'poster.legendModels': '{n} 家模式', 'poster.legendBand': '最小–最大',
  'poster.confidence': '置信度 {p}%', 'poster.sources': '{n} 家来源 · {f} 个家族',
  'poster.generated': '生成于 {time}', 'poster.rain': '降水 {p}%', 'poster.high': '最高', 'poster.low': '最低',
  'poster.dailyHead': '本站综合 · 逐日罗列', 'poster.now': '现在',
  'refresh.done': '已从所有可用来源更新天气。',
  'nav.global': '全球',
  'global.title': '全球视图', 'global.cloud': '云图', 'global.rain': '降水',
  'global.temp': '气温', 'global.sat': '卫星', 'global.labels': '地名',
  'global.reset': '重置视图', 'global.locate': '我的位置', 'global.locateNA': '无法定位。',
  'global.opacity': '云图透明度', 'global.speed': '速度', 'global.play': '播放', 'global.pause': '暂停',
  'global.radarTime': '雷达时间', 'global.loading': '载入中…', 'global.unavailable': '地图暂不可用。',
  'global.retry': '重试', 'global.cloudNA': '云图暂不可用。',
  'global.rainNA': '降水雷达暂不可用。', 'global.tempNA': '城市气温暂不可用。',
  'global.tapHint': '点击地图查看任意地点的天气',
  'global.viewWeather': '查看天气', 'global.save': '收藏', 'global.saved': '已收藏', 'global.close': '关闭',
  'global.feels': '体感', 'global.wind': '风速', 'global.humidity': '湿度', 'global.updated': '更新于',
  'global.noData': '此地点暂无天气数据。', 'global.point': '选定地点'
};

const TW = {
  'brand.name': '天氣',
  'nav.now': '現在', 'nav.hourly': '小時', 'nav.forecast': '預報', 'nav.ensemble': '綜合', 'nav.models': '各家',
  'top.places': '收藏地點', 'top.refresh': '刷新預報', 'top.theme': '切換配色主題',
  'top.share': '分享天氣海報', 'top.widget': '桌面小組件',
  'theme.toLight': '切換到淺色主題', 'theme.toDark': '切換到深色主題',
  'loc.change': '更換地點', 'loc.locate': '定位', 'loc.locateTitle': '使用我的目前位置',
  'loc.unit': '溫度單位', 'nav.sections': '視圖導覽',
  'share.kindLabel': '海報類型', 'share.previewAria': '天氣海報預覽',
  'loc.meta': '本地天氣', 'loc.selected': '所選地點',
  'loc.local': '當地 {time}', 'loc.updated': '更新於 {time}', 'loc.cached': '（快取）', 'loc.refreshing': '刷新中…',
  'sheet.title': '地點與設定', 'sheet.close': '關閉',
  'search.placeholder': '搜尋任意城市或地點…', 'search.label': '搜尋任意城市或地點', 'search.submit': '搜尋',
  'search.searching': '正在全球搜尋…', 'search.none': '沒有匹配的地點，請換個拼寫試試。',
  'search.unavailable': '地點搜尋暫不可用，請稍後再試。', 'search.unavailableShort': '地點搜尋暫不可用。',
  'search.noMatch': '沒有與「{q}」匹配的地點。',
  'sheet.locate': '使用我的位置', 'sheet.favorites': '收藏地點',
  'widget.title': '桌面小組件', 'widget.pin': '添加到主螢幕',
  'widget.help': '在 Android 主螢幕直接查看綜合氣溫、各家模式區間與未來 4 天預報。每 30 分鐘更新，並跟隨此處選擇的地點與單位。',
  'widget.helpWeb': '小組件是天氣 Android App 的功能。請先從 weather.wenxuanxu.uk/app/ 安裝，再點「添加到主螢幕」；或長按主螢幕 → 小組件 → 天氣。小組件會跟隨你在 App 中選擇的地點與單位。',
  'widget.confirm': '請在主螢幕確認添加小組件', 'widget.openApp': '請在天氣 Android App 中打開本頁以添加小組件',
  'method.open': '來源與方法', 'method.title': '來源與方法',
  'method.h3': '透明設計',
  'method.p1': '每一家機構都保持可見。金色綜合線對氣溫採用「模式家族加權中位數」、對天氣狀況採用加權投票，因此同一建模系統的多個版本不會壓過獨立機構的聲音。',
  'method.p2': '「置信度」綜合了氣溫離散度、天氣狀況共識、來源覆蓋與提前期；它是參考指引，並非經過校準的「正確機率」。僅一家獨立模式家族時上限 60%，兩家時上限 80%。',
  'method.p3': '初始權重是保守的編輯先驗，並非聲稱的準確率分數。',
  'method.p3verified': '本地檔案驗證已啟用：{n} 個匹配的預報日。權重將實測表現與保守先驗混合。',
  'method.p3idle': '初始權重是保守的編輯先驗，並非聲稱的準確率分數。15 天內再次訪問即可開始本地驗證。',
  'method.p4': '綜合圖逐日繪製每個全球模式自己的預報，不做平滑失真，並把各家溪流匯入金色綜合線。點按圖下方的模式標籤可單獨查看某一家。',
  'method.h4': '數據機構', 'method.small': '預報數據來自 Open-Meteo、挪威氣象局、美國 NWS、香港天文台與加拿大環境部。地點搜尋由 Open-Meteo 與 Photon 提供；反向地理編碼由 Photon 與 BigDataCloud 提供。全球地圖瓦片由 Esri 提供；雲圖由 NASA GIBS（NOAA VIIRS）提供；降水雷達由 RainViewer 提供。',
  'method.horizon': '{cc} · {d} 天預報',
  'sheet.foot': '天氣 · weather.wenxuanxu.uk',
  'lang.label': '語言', 'lang.en': 'English', 'lang.zh': '简体中文', 'lang.tw': '繁體中文',
  'loading.finding': '正在定位…', 'loading.permission': '瀏覽器將請求定位權限',
  'loading.reading': '正在讀取天氣…', 'loading.consulting': '正在諮詢國際氣象機構',
  'loading.for': '{name} 的預報', 'loading.comparing': '正在比對獨立氣象機構',
  'loading.failed': '暫時無法獲取天氣。', 'loading.wrong': '出了點問題。', 'loading.retry': '重試',
  'loading.your': '你的位置',
  'notice.noLocation': '無法定位。點按城市名即可搜尋你的地點。',
  'noscript': '需要啟用 JavaScript 才能獲取即時天氣預報。',
  'now.kicker': '當前', 'now.live': '{n} 家即時來源', 'now.liveOne': '{n} 家即時來源', 'now.noLive': '暫無即時讀數',
  'now.overnight': '夜間', 'now.daytime': '白天', 'now.families': '{n} 個模式家族', 'now.familyOne': '{n} 個模式家族',
  'now.feels': '體感', 'now.today': '今日', 'now.unavailable': '暫不可用', 'now.dailyBelow': '下方為每日綜合',
  'now.noObs': '各家來源未返回當前觀測。',
  'metric.wind': '風速', 'metric.humidity': '濕度', 'metric.rain': '降水', 'metric.visibility': '能見度',
  'metric.sunrise': '日出', 'metric.sunset': '日落', 'metric.local': '當地',
  'now.agreement': '來源一致性', 'now.sources': '{n} 家來源', 'now.delta': '溫差 {d}°',
  'now.highEst': '今日最高溫估計', 'now.median': '中位 {t}',
  'now.next12': '未來 12 小時', 'now.maxRain': '最大降水機率 {p}%', 'now.maxRainNone': '最大降水機率 —',
  'now.noHourly': '逐小時詳情暫不可用。',
  'now.summary': '最低約 <b class="gold-t">{low}</b>（{lowH}:00 前後），最高 <b class="lav-t">{high}</b>（{highH}:00 前後）。{tail}',
  'now.wet': '可能有雨或雪——機率最高 {p}%。', 'now.dry': '無明顯降水跡象。',
  'now.now': '現在',
  'hourly.next24': '未來 24 小時', 'hourly.today': '今天', 'hourly.sourceLabel': '逐小時來源模式',
  'hourly.temp': '氣溫', 'hourly.rainChance': '降水機率',
  'hourly.caption': '24 小時一覽 · 氣溫與降水', 'hourly.tap': '點按小時可標記',
  'hourly.nextDay': '淡紫色小時 = 次日', 'hourly.localTime': '今天（當地時間）',
  'hourly.noData': '逐小時數據暫不可用。', 'hourly.noSource': '該來源暫無逐小時數據。',
  'hourly.hl': '最高 {hi} · 最低 {lo}', 'hourly.aria': '來自 {src} 的逐小時預報',
  'fc.days1': '第 1–8 天', 'fc.days2': '第 9–16 天', 'fc.consensus': '綜合', 'fc.conf': '置信',
  'fc.confidence': '置信度 {p}%', 'fc.range80': '80% 區間 {a}–{b}',
  'fc.rainChance': '降水機率', 'fc.heavyRain': '強降水', 'fc.snow': '雪 / 雨夾雪',
  'fc.spread': '離散 {d}° 區間', 'fc.coverage': '覆蓋 {p}%', 'fc.families': '{n} 個家族',
  'fc.noDay': '該日暫無預報', 'fc.rain': '降水 {p}%',
  'fc.selected': '已選第 {n} 天——綜合與各家視圖隨之聯動',
  'ens.high': '每日最高', 'ens.low': '每日最低', 'ens.rangeLabel': '綜合圖範圍', 'ens.nextDays': '未來 {n} 天',
  'ens.consensus': '綜合', 'ens.models': '{n} 家模式', 'ens.band': '最小–最大', 'ens.all': '全部模式',
  'ens.noConsensus': '該日暫無綜合', 'ens.consHigh': '綜合最高', 'ens.consLow': '綜合最低',
  'ens.modelRange': '模式區間', 'ens.within': '±2° 以內',
  'ens.fitNote': '各家溪流匯入金色綜合線。', 'ens.mean': ' {n} 家模式均值 {t}°。',
  'ens.noModels': '該範圍暫無模式預報。',
  'ens.tapDate': '點按日期查看擬合',
  'ens.aria': '綜合擬合圖：{n} 家模式預報匯入加權綜合',
  'models.forecast': '預報模式', 'models.live': '即時觀測',
  'models.prev': '前一天', 'models.next': '後一天',
  'models.agency': '機構', 'models.hl': '最高 / 最低', 'models.rain': '降水', 'models.weight': '權重',
  'models.temp': '氣溫', 'models.hum': '濕度', 'models.wind': '風速',
  'models.consensus': '綜合', 'models.highRange': '最高區間', 'models.conf': '置信 {p}%',
  'models.dayOf': '第 {n} 天 / 共 16 天 · 點 ‹ › 切換',
  'models.noLive': '當前暫無即時觀測。',
  'models.consNow': '當前綜合', 'models.range': '區間', 'models.noCons': '暫無即時綜合',
  'models.now': '現在 · {time}', 'models.unblended': '未混合的觀測，每家機構最新讀數',
  'models.hourlyView': '{src} 逐小時視圖',
  'fav.empty': '還沒有收藏地點。點按頂欄星標即可收藏當前地點。',
  'fav.remove': '移除 {name}', 'fav.notReady': '地點尚未就緒。',
  'fav.removed': '已從收藏移除 {name}', 'fav.saved': '已收藏 {name}',
  'sidebar.title': '收藏地點', 'sidebar.save': '收藏當前地點', 'sidebar.unsave': '取消收藏當前地點',
  'sidebar.empty': '還沒有收藏地點。收藏當前地點，或在下方搜尋新地點。',
  'sidebar.current': '當前', 'sidebar.search': '搜尋新地點…', 'sidebar.removeAria': '移除 {name}',
  'sidebar.saved': '已收藏 {name}', 'sidebar.removed': '已移除 {name}',
  'share.title': '分享天氣海報', 'share.today': '當日天氣', 'share.forecast': '未來預報',
  'share.todayDesc': '強調當前氣溫與天氣，附逐小時氣溫折線。',
  'share.forecastDesc': '各家觀點與金色綜合線同圖呈現，下方羅列本站每日綜合。',
  'share.share': '分享圖片', 'share.save': '儲存圖片', 'share.generating': '正在生成海報…',
  'share.ready': '海報已就緒', 'share.saved': '海報已儲存到裝置', 'share.downloaded': '海報已下載',
  'share.failed': '海報生成失敗，請重試。', 'share.noData': '天氣數據尚未就緒。',
  'share.shared': '海報已分享', 'share.cancelled': '',
  'poster.brand': '天氣', 'poster.site': 'weather.wenxuanxu.uk',
  'poster.todayTitle': '當日天氣', 'poster.forecastTitle': '多家模式預報',
  'poster.feels': '體感 {t}', 'poster.todayRange': '今日 {lo} / {hi}',
  'poster.hourlyTitle': '未來 24 小時 · 氣溫', 'poster.consensusTitle': '綜合 · 未來 {n} 天',
  'poster.dailyTitle': '每日綜合', 'poster.legendCons': '綜合', 'poster.legendModels': '{n} 家模式', 'poster.legendBand': '最小–最大',
  'poster.confidence': '置信度 {p}%', 'poster.sources': '{n} 家來源 · {f} 個家族',
  'poster.generated': '生成於 {time}', 'poster.rain': '降水 {p}%', 'poster.high': '最高', 'poster.low': '最低',
  'poster.dailyHead': '本站綜合 · 逐日羅列', 'poster.now': '現在',
  'refresh.done': '已從所有可用來源更新天氣。',
  'nav.global': '全球',
  'global.title': '全球視圖', 'global.cloud': '雲圖', 'global.rain': '降水',
  'global.temp': '氣溫', 'global.sat': '衛星', 'global.labels': '地名',
  'global.reset': '重置視圖', 'global.locate': '我的位置', 'global.locateNA': '無法定位。',
  'global.opacity': '雲圖透明度', 'global.speed': '速度', 'global.play': '播放', 'global.pause': '暫停',
  'global.radarTime': '雷達時間', 'global.loading': '載入中…', 'global.unavailable': '地圖暫不可用。',
  'global.retry': '重試', 'global.cloudNA': '雲圖暫不可用。',
  'global.rainNA': '降水雷達暫不可用。', 'global.tempNA': '城市氣溫暫不可用。',
  'global.tapHint': '點擊地圖查看任意地點的天氣',
  'global.viewWeather': '查看天氣', 'global.save': '收藏', 'global.saved': '已收藏', 'global.close': '關閉',
  'global.feels': '體感', 'global.wind': '風速', 'global.humidity': '濕度', 'global.updated': '更新於',
  'global.noData': '此地點暫無天氣數據。', 'global.point': '選定地點'
};

const DICT = { en: EN, zh: ZH, tw: TW };

// Exposed for the unit-test key-parity check (not used by the app itself).
export const STRINGS = DICT;

export function t(key, vars = {}) {
  const table = DICT[current] || EN;
  let text = table[key] ?? EN[key] ?? key;
  for (const [name, value] of Object.entries(vars)) {
    text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

// ---- localisation of pure-helper English output ----

const DESC_ZH = {
  'Clear': '晴', 'Clear sky': '晴', 'Mainly clear': '大致晴', 'Mostly clear': '大致晴',
  'Partly cloudy': '局部多云', 'Overcast': '阴', 'Cloudy': '多云', 'Fog': '雾', 'Foggy': '雾', 'Foggy periods': '间歇有雾',
  'Rime fog': '雾凇', 'Light drizzle': '小毛毛雨', 'Drizzle': '毛毛雨', 'Heavy drizzle': '强毛毛雨',
  'Light rain': '小雨', 'Rain': '雨', 'Rain at times': '间歇有雨', 'Heavy rain': '大雨',
  'Freezing drizzle': '冻毛毛雨', 'Freezing rain': '冻雨', 'Heavy freezing rain': '强冻雨',
  'Light snow': '小雪', 'Snow': '雪', 'Snow at times': '间歇有雪', 'Heavy snow': '大雪', 'Snow grains': '米雪',
  'Light showers': '小阵雨', 'Showers': '阵雨', 'Rain showers': '阵雨', 'Heavy showers': '强阵雨',
  'Snow showers': '阵雪', 'Heavy snow showers': '强阵雪',
  'Thunderstorm': '雷暴', 'Thunderstorms': '雷暴', 'Thunderstorms possible': '可能有雷暴',
  'Thunderstorm with hail': '雷暴伴冰雹', 'Severe thunderstorm': '强雷暴', 'Storm': '风暴',
  'Sleet': '雨夹雪', 'Sleet or freezing rain': '雨夹雪或冻雨',
  'Mixed': '混合天气', 'Mixed conditions': '混合天气', 'Conditions unavailable': '天气状况暂不可用',
  'Weather conditions': '天气状况',
  'Strong agreement': '高度一致', 'Good agreement': '较为一致', 'Mixed signals': '信号分歧', 'Low agreement': '一致性低',
  'Wet day': '多雨日', 'Warming trend': '升温趋势', 'Cooling trend': '降温趋势', 'Wide model spread': '模式分歧大',
  'Today': '今天', 'Now': '现在'
};

const DESC_TW = {
  'Clear': '晴', 'Clear sky': '晴', 'Mainly clear': '大致晴', 'Mostly clear': '大致晴',
  'Partly cloudy': '局部多雲', 'Overcast': '陰', 'Cloudy': '多雲', 'Fog': '霧', 'Foggy': '霧', 'Foggy periods': '間歇有霧',
  'Rime fog': '霧淞', 'Light drizzle': '小毛毛雨', 'Drizzle': '毛毛雨', 'Heavy drizzle': '強毛毛雨',
  'Light rain': '小雨', 'Rain': '雨', 'Rain at times': '間歇有雨', 'Heavy rain': '大雨',
  'Freezing drizzle': '凍毛毛雨', 'Freezing rain': '凍雨', 'Heavy freezing rain': '強凍雨',
  'Light snow': '小雪', 'Snow': '雪', 'Snow at times': '間歇有雪', 'Heavy snow': '大雪', 'Snow grains': '米雪',
  'Light showers': '小陣雨', 'Showers': '陣雨', 'Rain showers': '陣雨', 'Heavy showers': '強陣雨',
  'Snow showers': '陣雪', 'Heavy snow showers': '強陣雪',
  'Thunderstorm': '雷暴', 'Thunderstorms': '雷暴', 'Thunderstorms possible': '可能有雷暴',
  'Thunderstorm with hail': '雷暴伴冰雹', 'Severe thunderstorm': '強雷暴', 'Storm': '風暴',
  'Sleet': '雨夾雪', 'Sleet or freezing rain': '雨夾雪或凍雨',
  'Mixed': '混合天氣', 'Mixed conditions': '混合天氣', 'Conditions unavailable': '天氣狀況暫不可用',
  'Weather conditions': '天氣狀況',
  'Strong agreement': '高度一致', 'Good agreement': '較為一致', 'Mixed signals': '信號分歧', 'Low agreement': '一致性低',
  'Wet day': '多雨日', 'Warming trend': '升溫趨勢', 'Cooling trend': '降溫趨勢', 'Wide model spread': '模式分歧大',
  'Today': '今天', 'Now': '現在'
};

export function loc(text) {
  if (!isZh() || text == null) return text;
  const table = isHant() ? DESC_TW : DESC_ZH;
  return table[String(text)] ?? String(text);
}

const WK_SHORT_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WK_SHORT_TW = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const WK_FULL_ZH = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

function utcDate(dateStr) { return new Date(`${String(dateStr).slice(0, 10)}T12:00:00Z`); }

export function weekdayShort(dateStr) {
  const d = utcDate(dateStr).getUTCDay();
  return isZh() ? (isHant() ? WK_SHORT_TW : WK_SHORT_ZH)[d] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d];
}
export function weekdayLong(dateStr) {
  const d = utcDate(dateStr).getUTCDay();
  return isZh() ? WK_FULL_ZH[d] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d];
}
export function monthDay(dateStr) {
  const d = utcDate(dateStr);
  return isZh() ? `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`
    : `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${d.getUTCDate()}`;
}
export function localTimeLabel(timeZone, date = new Date()) {
  try {
    if (isZh()) {
      return new Intl.DateTimeFormat(isHant() ? 'zh-TW' : 'zh-CN', {
        timeZone, month: 'long', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).format(date);
    }
    return new Intl.DateTimeFormat('en-GB', {
      timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(date);
  } catch { return ''; }
}
export function clockLabel(timeZone, date = new Date()) {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  } catch { return ''; }
}

// Font stacks used by the canvas posters (must match styles.css @font-face names).
export function posterFonts() {
  // Latin serif first so Western text/digits on Chinese posters are serif too; CJK falls through.
  // Traditional Chinese uses the same kai/song faces as Simplified (subset covers both).
  const latin = '"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,';
  return isZh()
    ? { display: latin + '"WxKai","Kaiti SC",STKaiti,KaiTi,"WxSong",serif', body: latin + '"WxSong","Songti SC",SimSun,"Noto Serif CJK SC","Noto Serif CJK TC",serif' }
    : { display: '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif', body: '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif' };
}

// Ensure the CJK webfonts are fetched before canvas drawing (no-op for English).
export async function ensurePosterFonts() {
  if (!isZh() || !document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load('700 64px WxKai', '天气气温预报天氣氣溫預報'),
      document.fonts.load('400 28px WxSong', '天气气温预报综合各家观点天氣氣溫預報綜合各家觀點')
    ]);
  } catch { /* fall back to system CJK serif */ }
}