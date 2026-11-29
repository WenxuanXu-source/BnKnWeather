import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../site/', import.meta.url);

async function text(path) {
  return readFile(new URL(path, root), 'utf8');
}

test('site is a single-page English weather application', async () => {
  const html = await text('index.html');
  assert.match(html, /<html lang="en"/);
  assert.match(html, /Wenxuan Xu Weather/);
  assert.match(html, /weather\.wenxuanxu\.uk/);
  assert.match(html, /data-mode="analysis"/);
  assert.match(html, /data-mode="sources"/);
  assert.doesNotMatch(html, /AIza[0-9A-Za-z_-]{20,}|sk-[0-9A-Za-z]{20,}/);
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
