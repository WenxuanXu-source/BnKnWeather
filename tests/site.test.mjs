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
  assert.match(gradle, /versionName = "1\.1\.0"/);
  assert.match(gradle, /versionCode = 3/);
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
