'use strict';
// Node-only contracts for served HTML. Does not launch or control a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { ROOT, INPUT, HTML_MARKER, buildSnapshot, normalizeSourceURL, wordCount } = require('./scripts/build-news-pages.cjs');
const themeVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'site-version.json'), 'utf8')).cssVersion || '20261130-leitura-1';
const decode = value => String(value).replace(/&(?:amp|lt|gt|quot|#39);/g, entity => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }[entity]));
function attr(tag, name) { return decode(String(tag || '').match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] || ''); }
function meta(head, name) {
  const found = [...head.matchAll(/<meta\b[^>]*>/gu)].map(match => match[0]).find(tag => attr(tag, 'name') === name || attr(tag, 'property') === name);
  return found ? attr(found, 'content') : '';
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }

(async () => {
  const input = JSON.parse(fs.readFileSync(INPUT, 'utf8').replace(/^\uFEFF/u, ''));
  const { pages, items, indexSource, articleCSS } = buildSnapshot(input);
  assert.equal(fs.readFileSync(path.join(ROOT,'news-article.css'),'utf8'),articleCSS,'Article styles are a reproducible shared asset');
  assert.equal(input.provenance.feed.count, 509, 'Input must be the connector-verified feed, not the stale local feed');
  assert.equal(input.provenance.editorial.count, 28);
  assert.equal(pages.length, 26, 'Only the actual remote intersection has a page');
  assert.equal(input.provenance.excludedUrls.length, 2);
  assert.equal(input.provenance.feed.sha, 'e4d892eda5e1d7c5b68a8d38ffafe490883f3de7');
  assert.equal(input.provenance.editorial.sha, '5b8386086d3445ce1e4a095fc10c0d43c22dde5c');
  assert.equal(fs.readFileSync(path.join(ROOT, 'news-page-index.js'), 'utf8'), indexSource, 'Manifest is reproducible');
  const manifest = await import(pathToFileURL(path.join(ROOT, 'news-page-index.js')).href);
  assert.equal(Object.keys(manifest.NEWS_PAGE_PATHS).length, pages.length);
  assert.ok(Object.isFrozen(manifest.NEWS_PAGE_PATHS));
  assert.equal(manifest.NEWS_PAGES_PROVENANCE.count, pages.length);
  const keys = new Set(); const knownURLs = new Set(items.map(item => item.url));

  for (const page of pages) {
    const item = items.find(record => record.url === page.url);
    const filename = path.join(ROOT, page.path, 'index.html');
    const html = fs.readFileSync(filename, 'utf8');
    assert.equal(html, page.html, `${page.path} must match its verified input`);
    assert.ok(html.includes(HTML_MARKER));
    const breadcrumb=html.match(/<nav class="breadcrumbs"[\s\S]*?<\/nav>/)?.[0];
    assert.ok(breadcrumb.includes('<a href="../">Arquivo de resumos</a>'),'Every summary has a keyboard-accessible return to its archive');
    assert.equal(new URL('../',page.canonical).href,input.siteBase+'noticias/');
    assert.ok(html.includes('<a href="../">Ver todos os resumos</a>'),'The archive remains reachable after reading');
    assert.ok(/^<!doctype html>/u.test(html));
    assert.match(html, /<html lang="pt-BR">/u);
    assert.ok(!/<(?:dialog|iframe|form|input|textarea)\b/iu.test(html), 'Standalone public reading requires no app, modal or editor');
    const scripts = [...html.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/giu)].map(match => match[0]);
    assert.deepEqual(scripts, ['<script type="module" src="../../analytics.js?v=20261203-medicao-2"></script>'], 'Only the optional, consent-controlled measurement module may accompany standalone reading');
    assert.equal((html.match(/<script\b/giu)||[]).length, 1, 'No additional or unclosed script tag is allowed');
    const measurementArticle = html.match(/<article\b[^>]*>/u)?.[0];
    assert.equal(attr(measurementArticle, 'data-analytics-article-id'), page.key);
    assert.equal(attr(measurementArticle, 'data-analytics-article-title'), item.title);
    assert.equal(attr(measurementArticle, 'data-analytics-source-name'), item.sourceName);
    assert.equal(attr(measurementArticle, 'data-analytics-content-kind'), 'catimba-summary');
    assert.equal(attr(measurementArticle, 'data-analytics-page-path'), '/'+page.path);
    assert.equal(attr(measurementArticle, 'data-analytics-readable'), 'true');
    assert.ok(html.includes('href="../../analytics.css?v=20261203-medicao-1"'));
    assert.ok(!/localStorage|sessionStorage|document\.cookie|producao=|production:|catimba:news-editorial|catimba:picks/iu.test(html), 'No production or personal state is embedded');
    assert.ok(!/\bon(?:click|load|error)\s*=/iu.test(html));
    assert.equal(page.key, createHash('sha256').update(page.url).digest('hex').slice(0, 16));
    assert.match(page.path, /^noticias\/[a-f0-9]{16}\/$/u);
    assert.ok(!keys.has(page.key), 'Every source has an unambiguous stable path'); keys.add(page.key);
    assert.equal(manifest.getNewsPagePath(page.url), page.path);
    assert.equal(manifest.getNewsPagePath({ url: `${page.url}?utm_source=test#chapter` }), page.path);

    const head = html.split('</head>')[0]; const body = html.split('<body>')[1];
    assert.equal(decode(head.match(/<title>([\s\S]*?)<\/title>/u)?.[1]), `${item.title} | Resumo do Catimba`);
    assert.equal(decode(body.match(/<h1 id="article-title">([\s\S]*?)<\/h1>/u)?.[1]), item.title);
    assert.equal(meta(head, 'og:title'), `${item.title} | Resumo do Catimba`);
    assert.equal(meta(head, 'og:description'), meta(head, 'description'));
    assert.ok(meta(head, 'description').startsWith('Resumo do Catimba: '));
    assert.ok(meta(head, 'description').length <= 180);
    assert.equal(meta(head, 'og:url'), page.canonical);
    assert.equal(meta(head, 'og:type'), 'article');
    assert.equal(meta(head, 'og:site_name'), 'Catimba');
    assert.equal(meta(head, 'catimba:source-published-at'), item.publishedAt);
    assert.equal(meta(head, 'catimba:source-url'), item.url);
    assert.equal(meta(head, 'article:published_time'), '', 'Do not present the original source date as an invented Catimba publication date');
    assert.equal(meta(head, 'viewport'), 'width=device-width,initial-scale=1');
    const canonical = [...head.matchAll(/<link\b[^>]*>/gu)].map(match => match[0]).find(tag => attr(tag, 'rel') === 'canonical');
    assert.equal(attr(canonical, 'href'), page.canonical);
    assert.equal(new URL(page.path, input.siteBase).href, page.canonical);
    assert.ok(body.includes(`Resumo do Catimba · síntese baseada em ${item.sourceName}`));
    assert.ok(body.includes(`datetime="${item.publishedAt}"`));
    assert.ok(body.includes(`Conferida em ${item.checkedAt}`));
    if (!item.author) assert.ok(body.includes('Não informada no feed da fonte.'));

    const sourceLink = body.match(/<a class="source-link"[^>]*>/u)?.[0];
    assert.equal(attr(sourceLink, 'href'), item.url);
    assert.equal(attr(sourceLink, 'rel'), 'noopener noreferrer');
    assert.ok(body.indexOf('class="source-link"') > body.indexOf('class="summary"'), 'The source sits after the reading as requested');
    assert.ok(body.includes('<footer class="article-source">'), 'Source attribution remains a distinct footer');
    assert.ok(body.includes('Fonte: '+item.sourceName+' · publicação original'));
    assert.ok(html.includes(`href="../../site-theme.css?v=${themeVersion}"`), 'Every generated page uses the current shared theme revision');
    const summary = body.match(/<div class="summary"[^>]*>([\s\S]*?)<\/div>/u)?.[1];
    const paragraphs = [...summary.matchAll(/<p>([\s\S]*?)<\/p>/gu)].map(match => decode(match[1]));
    assert.deepEqual(paragraphs, item.paragraphs, 'Preserve every verified original paragraph exactly');
    assert.ok(wordCount(paragraphs.join(' ')) >= 80 && wordCount(paragraphs.join(' ')) <= 140);
    if (!item.imageCredit) {
      assert.ok(!/<img\b/iu.test(html), 'No image is reproduced without a supplied credit');
      assert.ok(body.includes('Crédito não informado no feed.'));
      assert.equal(meta(head, 'og:image'), '');
    }

    const related = body.match(/<nav class="related"[^>]*>([\s\S]*?)<\/nav>/u)?.[1];
    const relatedLinks = [...related.matchAll(/<a\b[^>]*>/gu)].map(match => attr(match[0], 'href'));
    assert.equal(relatedLinks.length, 3);
    assert.equal(new Set(relatedLinks).size, relatedLinks.length);
    assert.equal(new Set(page.relatedUrls).size, page.relatedUrls.length);
    for (const [index, href] of relatedLinks.entries()) {
      assert.match(href, /^\.\.\/[a-f0-9]{16}\/$/u);
      assert.notEqual(new URL(href, page.canonical).href, page.canonical);
      assert.ok(knownURLs.has(page.relatedUrls[index]));
      const target = new URL(manifest.getNewsPagePath(page.relatedUrls[index]), input.siteBase);
      assert.equal(new URL(href, page.canonical).href, target.href);
    }
    const rootLinks = [...body.matchAll(/<a\b[^>]*>/gu)].map(match => attr(match[0], 'href')).filter(href => href.startsWith('../../'));
    assert.ok(rootLinks.includes('../../?secao=news'));
    for (const href of rootLinks) assert.equal(new URL(href, page.canonical).pathname, new URL(input.siteBase).pathname);
    assert.ok(html.includes('href="../../news-article.css?v=20261201-dominio-1"'),'Every page loads the corrected versioned shared article stylesheet');
    assert.ok(html.indexOf('news-article.css')<html.indexOf('site-theme.css'),'The shared theme is loaded last');
    assert.match(articleCSS, /min-block-size:44px/u);
    assert.match(articleCSS, /overflow-wrap:anywhere/u);
    assert.match(articleCSS, /font-size:clamp\(1\.75rem/u);
    assert.match(articleCSS, /max-inline-size:72ch/u);
    assert.match(articleCSS, /safe-area-inset-left/u);
    assert.match(body, /<a class="skip" href="#conteudo">/u);
    assert.match(body, /<main class="shell" id="conteudo" tabindex="-1">/u);
  }
  for (const missing of input.provenance.excludedUrls) assert.equal(manifest.getNewsPagePath(missing), '');
  assert.equal(manifest.getNewsPagePath('https://example.com/noticia'), '');
  assert.equal(manifest.getNewsPagePath(null), '');
  assert.equal(normalizeSourceURL('javascript:alert(1)'), '');
  assert.equal(normalizeSourceURL('https://ge.globo.com.evil.example/noticia'), '');
  const duplicate = clone(input); duplicate.items[1].url = `${duplicate.items[0].url}?utm_source=duplicate`;
  assert.throws(() => buildSnapshot(duplicate), /duplicate source URL/u);
  const unsafe = clone(input); unsafe.items[0].url = 'https://other.invalid/article';
  assert.throws(() => buildSnapshot(unsafe), /Invalid or duplicate/u);
  const unverified = clone(input); unverified.provenance.ref = 'local-fixture';
  assert.throws(() => buildSnapshot(unverified), /Missing published feed provenance/u);
  const short = clone(input); short.items[0].paragraphs = ['curto', 'demais'];
  assert.throws(() => buildSnapshot(short), /outside 80–140 words/u);
  const unsafeTitle = clone(input); unsafeTitle.items[0].title = 'Clube <img src=x onerror=alert(1)> & "teste"';
  const escapedPage = buildSnapshot(unsafeTitle).pages.find(page => page.url === unsafeTitle.items[0].url).html;
  assert.ok(escapedPage.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;teste&quot;'));
  assert.ok(!escapedPage.includes('<img src=x'));
  console.log(`PASS ${pages.length} standalone HTML pages: verified remote intersection, exact own summaries, canonical/OG metadata, source/date/credit, working root/related links, readable without JS/private state, and only the optional consent-controlled measurement module. Static layout contracts checked; browser geometry remains a separate remote QA.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
