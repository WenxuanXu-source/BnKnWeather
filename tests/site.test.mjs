import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../site/', import.meta.url);

async function text(path) {
  return readFile(new URL(path, root), 'utf8');
}

test('site is a five-tab English weather application', async () => {
  const html = await text('index.html');
  assert.match(html, /<html lang="en"/);
  assert.match(html, /Wenxuan Xu Weather/);
  assert.match(html, /weather\.wenxuanxu\.uk/);
  for (const view of ['now', 'hourly', 'forecast', 'ensemble', 'models']) {
    assert.match(html, new RegExp(`data-view="${view}"`), `missing ${view} view`);
    assert.match(html, new RegExp(`data-tab="${view}"`), `missing ${view} tab`);
  }
  assert.match(html, /id="widget-pin-btn"/, 'widget pin button must stay reachable from the sheet');
  assert.doesNotMatch(html, /data-mode="analysis"/);
  assert.doesNotMatch(html, /AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{20,}/);
});

test('styles stay serif, single-screen and theme aware', async () => {
  const css = await text('styles.css');
  assert.match(css, /--serif:/);
  assert.match(css, /html, body \{[^}]*overflow: hidden/);
  assert.match(css, /html\[data-theme="light"\]/);
  assert.match(css, /@media \(max-height: 855px\)/, 'compact-phone block keeps all five tabs unclipped');
  assert.match(css, /#b57a10/, 'light-theme gold is deepened for contrast');
});

test('android widget resources are wired up', async () => {
  const android = new URL('../android/app/src/main/', import.meta.url);
  const manifest = await readFile(new URL('AndroidManifest.xml', android), 'utf8');
  assert.match(manifest, /android\.appwidget\.action\.APPWIDGET_UPDATE/);
  assert.match(manifest, /\.WeatherWidgetProvider/);
  const info = await readFile(new URL('res/xml/widget_weather.xml', android), 'utf8');
  assert.match(info, /android:updatePeriodMillis="1800000"/);
  assert.match(info, /android:targetCellWidth="4"/);
  assert.match(info, /android:widgetFeatures="reconfigurable\|configuration_optional"/);
  for (const layout of ['res/layout/widget_weather.xml', 'res/layout/widget_weather_small.xml']) {
    assert.match(await readFile(new URL(layout, android), 'utf8'), /widget_temp/);
  }
  const provider = await readFile(new URL('java/uk/wenxuanxu/weather/WeatherWidgetProvider.java', android), 'utf8');
  assert.match(provider, /requestPinAppWidget|saveSnapshot/);
  const activity = await readFile(new URL('java/uk/wenxuanxu/weather/MainActivity.java', android), 'utf8');
  assert.match(activity, /requestPinWidget/);
  assert.match(activity, /onWidgetData/);
  assert.doesNotMatch(activity, /目前/, 'native favorites strings are English now');
  const gradle = await readFile(new URL('../android/app/build.gradle.kts', import.meta.url), 'utf8');
  assert.match(gradle, /versionName = "1\.4\.0"/);
  assert.match(gradle, /versionCode = 5/);
});

test('future custom domain and Pages files are configured', async () => {
  assert.equal((await text('CNAME')).trim(), 'weather.wenxuanxu.uk');
  assert.match(await text('robots.txt'), /Sitemap: https:\/\/weather\.wenxuanxu\.uk\/sitemap\.xml/);
  assert.match(await text('sitemap.xml'), /https:\/\/weather\.wenxuanxu\.uk\//);
  await readFile(new URL('.nojekyll', root));
});

test('calibration starts honestly without invented measured accuracy', async () => {
  const calibration = JSON.parse(await text('data/calibration.json'));
  assert.equal(calibration.verified, false);
  assert.equal(calibration.sampleCount, 0);
  assert.deepEqual(calibration.reliabilities, {});
});

test('site icons are exact copies of the main site artwork', async () => {
  const html = await text('index.html');
  assert.doesNotMatch(html, /favicon\.svg/);
  for (const [siteFile, referenceFile] of [
    ['favicon/favicon.ico', 'reference-icon.ico'],
    ['favicon/favicon-32x32.png', 'reference-32x32.png'],
    ['favicon/apple-touch-icon.png', 'reference-icon.png']
  ]) {
    const deployed = await readFile(new URL(siteFile, root));
    const reference = await readFile(new URL(`../public/favicon/${referenceFile}`, root));
    assert.deepEqual(deployed, reference);
  }
});

test('required weather source links are present', async () => {
  const providers = await text('src/providers.js');
  for (const id of ['ecmwf_ifs025', 'icon_seamless', 'gfs_seamless', 'jma_seamless', 'ukmo_seamless', 'meteofrance_seamless', 'gem_seamless', 'cma_grapes_global', 'metno_locationforecast', 'nws_forecast', 'hko_forecast', 'eccc_forecast']) {
    assert.ok(providers.includes(`id: '${id}'`) || providers.includes(`'${id}'`), `Missing ${id}`);
  }
});

/* ---------------- v1.3: bilingual, sidebar, share posters ---------------- */

test('v1.4 trilingual layer has full EN/ZH/TW key parity and CJK webfonts', async () => {
  const { STRINGS } = await import('../site/src/i18n.js');
  const enKeys = Object.keys(STRINGS.en).sort();
  for (const lang of ['zh', 'tw']) {
    assert.deepEqual(Object.keys(STRINGS[lang]).sort(), enKeys, `${lang} dictionary must cover every EN key`);
    for (const key of enKeys) {
      assert.ok(STRINGS[lang][key].length > 0 || STRINGS.en[key].length === 0, `empty ${lang} value for ${key}`);
    }
  }
  assert.equal(STRINGS.tw['brand.name'], '天氣');
  assert.equal(STRINGS.zh['brand.name'], '天气');
  const css = await text('styles.css');
  assert.match(css, /font-family: "WxKai"/);
  assert.match(css, /font-family: "WxSong"/);
  assert.match(css, /html:is\(\[data-lang="zh"\], \[data-lang="tw"\]\)/, 'kai/song rules must cover both Chinese variants');
  assert.match(css, /--kai:/);
  for (const font of ['fonts/kai.woff2', 'fonts/song.woff2']) {
    const bytes = await readFile(new URL(font, root));
    assert.ok(bytes.length > 100000, `${font} must be a real subsetted CJK font`);
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'wOF2');
  }
  const html = await text('index.html');
  assert.match(html, /data-setlang="zh"/);
  assert.match(html, /data-setlang="tw"/);
  assert.match(html, /data-setlang="en"/);
  assert.match(html, /localStorage\.getItem\('wx-lang'\)/, 'boot script must apply persisted language early');
});

test('v1.4 Traditional Chinese localisation helpers', async () => {
  const i18n = await import('../site/src/i18n.js');
  i18n.setLang('tw');
  assert.equal(i18n.isZh(), true);
  assert.equal(i18n.isHant(), true);
  assert.equal(i18n.loc('Overcast'), '陰');
  assert.equal(i18n.loc('Rain at times'), '間歇有雨');
  assert.equal(i18n.weekdayShort('2026-12-28'), '週一');
  assert.equal(i18n.t('sidebar.title'), '收藏地點');
  assert.match(i18n.posterFonts().display, /WxKai/);
  i18n.setLang('zh');
  assert.equal(i18n.loc('Overcast'), '阴');
  assert.equal(i18n.weekdayShort('2026-12-28'), '周一');
  i18n.setLang('en');
  assert.equal(i18n.loc('Overcast'), 'Overcast');
});

test('v1.4 brand icon opens the sidebar and the star saves the current place', async () => {
  const html = await text('index.html');
  assert.match(html, /id="brand-chev"/);
  assert.match(html, /id="brand-home"[^>]*data-i18n-aria="top\.places"/);
  const app = await text('src/app.js');
  assert.match(app, /el\('brand-home'\)\.addEventListener\('click', \(\) => \{ sidebarOpen\(\) \? closeSidebar\(\) : openSidebar\(\); \}\)/);
  assert.match(app, /el\('fav-toggle'\)\.addEventListener\('click', toggleSaveCurrent\)/);
  assert.match(app, /btn\.classList\.toggle\('starred', saved\)/);
  const css = await text('styles.css');
  assert.match(css, /\.brand-chev/);
});

test('v1.4 poster footer drops the tagline line', async () => {
  const share = await text('src/share.js');
  assert.doesNotMatch(share, /poster\.tagline/);
  assert.match(share, /drawFooter\(ctx, data, fonts, 1816\)/);
  const { STRINGS } = await import('../site/src/i18n.js');
  for (const lang of ['en', 'zh', 'tw']) assert.equal(STRINGS[lang]['poster.tagline'], undefined);
});

test('v1.3 saved-places sidebar is wired on web and native', async () => {
  const html = await text('index.html');
  for (const id of ['sidebar', 'sidebar-save', 'sidebar-list', 'sidebar-locate', 'sidebar-search', 'sidebar-close']) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  }
  const app = await text('src/app.js');
  assert.match(app, /function renderSidebar/);
  assert.match(app, /wx-place-cache-v1/, 'sidebar rows show cached temperatures');
  assert.match(app, /bridge\.getFavorites|bridge\?\.getFavorites/);
  assert.match(app, /addFavorite/);
  assert.match(app, /removeFavorite/);
  const activity = await readFile(new URL('../android/app/src/main/java/uk/wenxuanxu/weather/MainActivity.java', import.meta.url), 'utf8');
  assert.match(activity, /public String getFavorites\(\)/);
  assert.match(activity, /public void addFavorite\(/);
  assert.match(activity, /public void removeFavorite\(/);
});

test('v1.3 share posters render both kinds and reach the native share/save bridge', async () => {
  const html = await text('index.html');
  assert.match(html, /id="share-button"/);
  assert.match(html, /id="share-sheet"/);
  assert.match(html, /id="poster-canvas" width="1080" height="1920"/);
  assert.match(html, /data-share="today"/);
  assert.match(html, /data-share="forecast"/);
  assert.match(html, /id="poster-share-btn"/);
  assert.match(html, /id="poster-save-btn"/);
  const share = await text('src/share.js');
  assert.match(share, /async function drawToday/);
  assert.match(share, /async function drawForecast/);
  assert.match(share, /monotonePath/);
  assert.match(share, /polyBand/);
  assert.match(share, /export async function renderPoster/);
  assert.match(share, /export function posterBlob/);
  const app = await text('src/app.js');
  assert.match(app, /renderPosterPreview/);
  assert.match(app, /sharePoster/);
  assert.match(app, /savePoster/);
  const activity = await readFile(new URL('../android/app/src/main/java/uk/wenxuanxu/weather/MainActivity.java', import.meta.url), 'utf8');
  assert.match(activity, /public void sharePoster\(/);
  assert.match(activity, /public void savePoster\(/);
  assert.match(activity, /FileProvider\.getUriForFile/);
  assert.match(activity, /MediaStore\.Images\.Media\.EXTERNAL_CONTENT_URI/);
  const manifest = await readFile(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  assert.match(manifest, /androidx\.core\.content\.FileProvider/);
  assert.match(manifest, /@\xml\/file_paths/);
  await readFile(new URL('../android/app/src/main/res/xml/file_paths.xml', import.meta.url));
});

test('v1.3 widget follows the app language', async () => {
  const app = await text('src/app.js');
  assert.match(app, /snapshot\.lang = getLang\(\)/);
  const loader = await readFile(new URL('../android/app/src/main/java/uk/wenxuanxu/weather/WidgetDataLoader.java', import.meta.url), 'utf8');
  assert.match(loader, /String lang, int days/);
  assert.match(loader, /describeZh/);
  assert.match(loader, /describeTw/);
  assert.match(loader, /今日/);
  const provider = await readFile(new URL('../android/app/src/main/java/uk/wenxuanxu/weather/WeatherWidgetProvider.java', import.meta.url), 'utf8');
  assert.match(provider, /KEY_LANG/);
  assert.match(provider, /currentLang/);
  assert.match(provider, /未来 4 天/);
  assert.match(provider, /未來 4 天/);
});
