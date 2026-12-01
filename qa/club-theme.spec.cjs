'use strict';
// Remote-only by playwright.config.cjs; this file is not evidence of execution.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const f = require('./news-fixtures.cjs');

const picker = page => page.locator('#club-selection');
async function openPicker(page) {
  const panel = picker(page);
  if ((await panel.getAttribute('open')) === null) await panel.locator(':scope > summary').click();
  await expect(panel.getByRole('searchbox', { name: 'Buscar clube', exact: true })).toBeVisible();
  return panel;
}
async function capture(page, info, name, data) {
  await f.attach(info, name, data);
  const dir = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals');
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${info.project.name}-${name}.png`), fullPage: true });
}
test.beforeEach(async ({ page, browser }, info) => {
  await f.install(page);
  // Catalog logos are real remote URLs, unlike the news-image fixtures. Keep
  // geometry deterministic and prevent screenshots from depending on that CDN.
  // These placeholders do not certify the availability or appearance of logos.
  await page.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === 'http://127.0.0.1:8765' || ['fetch', 'xhr'].includes(request.resourceType())) return route.fallback();
    if (request.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#ddd"/></svg>' });
    return route.abort('blockedbyclient');
  });
  await f.attach(info, 'environment', { scenario: info.title, browser: info.project.name,
    browserVersion: browser.version(), platform: process.platform, sourceRef: process.env.CUX_SOURCE_REF,
    remoteMedia: 'blocked; external images use fixed SVG placeholders, not actual logo evidence' });
});

test('@clubes catálogo aberto e filtros não repetem setas, mantêm campos acessíveis e não criam overflow', async ({ page }, info) => {
  for (const scope of ['brasil', 'mundo']) {
    await page.goto('?secao=news', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toHaveAttribute('data-site-section', 'news');
    const panel = await openPicker(page);
    await expect(panel.locator('.news-club-button')).toHaveCount(20);
    await panel.locator(`.club-finder__tabs [data-finder-scope="${scope}"]`).click();
    await expect(panel.locator(`[data-finder-scope="${scope}"]`)).toHaveAttribute('aria-pressed', 'true');
    const advanced = panel.locator('.news-club-filter-details');
    await expect(advanced).toHaveJSProperty('open', false);
    await advanced.locator(':scope > summary').click();
    await expect(advanced).toHaveJSProperty('open', true);
    for (const [width, height] of [[240, 900], [320, 568], [390, 844], [844, 390], [1280, 900]]) {
      await page.setViewportSize({ width, height });
      const state = await panel.evaluate(el => {
        const documentWidth = document.documentElement.clientWidth;
        return { documentWidth, scrollWidth: document.documentElement.scrollWidth,
          selects: [...el.querySelectorAll('select')].filter(input => input.getClientRects().length).map(input => {
            const s = getComputedStyle(input), r = input.getBoundingClientRect();
            return { label: input.getAttribute('aria-label'), repeat: s.backgroundRepeat, position: s.backgroundPosition,
              size: s.backgroundSize, image: s.backgroundImage, paddingRight: parseFloat(s.paddingRight),
              fontSize: parseFloat(s.fontSize), x: r.x, right: r.right, width: r.width, height: r.height };
          }),
          searchBeforeFilters: !!(el.querySelector('.news-club-search').compareDocumentPosition(el.querySelector('.news-club-filter-details')) & Node.DOCUMENT_POSITION_FOLLOWING) };
      });
      await capture(page, info, `catalog-${scope}-${width}x${height}`, state);
      expect.soft(state.searchBeforeFilters).toBe(true);
      expect.soft(state.scrollWidth).toBeLessThanOrEqual(state.documentWidth + 1);
      expect(state.selects).toHaveLength(scope === 'mundo' ? 2 : 3);
      for (const select of state.selects) {
        expect.soft(select.repeat, select.label).toBe('no-repeat');
        expect.soft(select.size, select.label).toBe('12px 8px');
        expect.soft(select.image, select.label).toMatch(/^url\(/);
        expect.soft(select.position, select.label).toMatch(/(?:100%\s*-\s*12px|right\s+12px)/);
        expect.soft(select.paddingRight, select.label).toBeGreaterThanOrEqual(35);
        expect.soft(select.fontSize, select.label).toBeGreaterThanOrEqual(16);
        expect.soft(select.height, select.label).toBeGreaterThanOrEqual(44);
        expect.soft(select.x, select.label).toBeGreaterThanOrEqual(-1);
        expect.soft(select.right, select.label).toBeLessThanOrEqual(state.documentWidth + 1);
      }
    }
  }
  // Tables now have a competition chooser, with no club prerequisite. Keep the
  // previous table-area geometry coverage without opening an intentionally hidden picker.
  await page.goto('?secao=tables', { waitUntil: 'domcontentloaded' });
  await expect(picker(page)).toBeHidden(); await expect(page.locator('.competition-navigation')).toBeVisible();
  for (const [width,height] of [[240,900],[320,568],[390,844],[844,390],[1280,900]]) {
    await page.setViewportSize({width,height});
    const state = await page.evaluate(() => ({documentWidth:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));
    expect(state.scrollWidth).toBeLessThanOrEqual(state.documentWidth+1);
    await capture(page,info,`catalog-tables-competition-${width}x${height}`,state);
  }
});

test('@clubes Nordeste → PE → Série D preserva clube, filtros e foco ao voltar', async ({ page }, info) => {
  await f.home(page);
  const panel = await openPicker(page);
  await panel.locator('.news-club-filter-details > summary').click();
  const region = panel.getByRole('combobox', { name: 'Região dos clubes nas notícias', exact: true });
  const uf = panel.getByRole('combobox', { name: 'Estado dos clubes nas notícias', exact: true });
  const competition = panel.getByRole('combobox', { name: 'Campeonato ou divisão dos clubes nas notícias', exact: true });
  await region.selectOption('nordeste'); await uf.selectOption('PE'); await competition.selectOption('brasileirao-d');
  for (const name of ['Maguary', 'Retrô', 'Decisão']) await expect(panel.getByRole('button', { name: `Notícias do ${name}`, exact: true })).toBeVisible();
  const filteredURL = page.url();
  const choice = panel.getByRole('button', { name: 'Notícias do Maguary', exact: true });
  await choice.click();
  await expect(panel).toHaveJSProperty('open', false);
  await expect(panel.locator(':scope > summary')).toContainText('Maguary');
  await expect(panel.locator(':scope > summary')).toBeFocused();
  const chosenURL = page.url();
  expect(new URL(chosenURL).searchParams.get('clube')).toBe('cbf-59116');
  await page.goBack();
  await expect(page).toHaveURL(filteredURL);
  await openPicker(page);
  await expect(region).toHaveValue('nordeste'); await expect(uf).toHaveValue('PE');
  await expect(competition).toHaveValue('brasileirao-d');
  await page.goForward();
  await expect(page).toHaveURL(chosenURL);
  await expect(panel.locator(':scope > summary')).toContainText('Maguary');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(chosenURL);
  await openPicker(page);
  await panel.locator('.news-club-filter-details > summary').click();
  await expect(panel.locator('.news-club-filter-details')).toHaveJSProperty('open', true);
  await expect(region).toHaveValue('nordeste'); await expect(uf).toHaveValue('PE');
  await expect(competition).toHaveValue('brasileirao-d');
  await expect(panel.locator('.news-club-button[aria-pressed="true"]')).toContainText('Maguary');
  await capture(page, info, 'catalog-nordeste-pe-serie-d', { filteredURL, chosenURL, finalURL: page.url(), viewport: page.viewportSize() });
});
