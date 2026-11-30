'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs'), path = require('node:path');
const f = require('./news-fixtures.cjs');
test('@evidence entrada e leitor 390×844 sem alterar a fonte', async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await f.install(page); await f.home(page); await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(500);
  const dir = path.join(process.env.CUX_ARTIFACTS_DIR, 'visuals'); fs.mkdirSync(dir, { recursive: true });
  const entry = await page.locator('.news-room .news-headline').first().evaluate(el => { const r = el.getBoundingClientRect(); return { headlineY: r.y, headlineBottom: r.bottom, viewport: { width: innerWidth, height: innerHeight }, scrollY }; });
  await page.screenshot({ path: path.join(dir, info.project.name + '-entry-390x844.png') });
  await f.headline(page).click(); await expect(f.reader(page)).toContainText(f.SUMMARY);
  await page.screenshot({ path: path.join(dir, info.project.name + '-reader-390x844.png') });
  const evidence = { sourceRef: process.env.CUX_SOURCE_REF, phase: process.env.CUX_PHASE, browser: info.project.name,
    browserVersion: browser.version(), fixtureItems: 8, entry, screenshotKind: 'unmodified viewport PNG from the isolated runner',
    note: 'This case collects visual evidence; baseline acceptance failures remain recorded in their separate 21-case run.' };
  await f.attach(info, 'visual-evidence', evidence);
  fs.writeFileSync(path.join(dir, info.project.name + '-visual-evidence.json'), JSON.stringify(evidence, null, 2));
});
