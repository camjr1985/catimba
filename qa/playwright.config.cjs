'use strict';
require('./remote-only.cjs')();
const path = require('node:path');
const { defineConfig } = require('@playwright/test');
const artifacts = path.resolve(process.env.CUX_ARTIFACTS_DIR || path.join(process.env.RUNNER_TEMP, 'catimba-cux-artifacts'));
module.exports = defineConfig({
  testDir: __dirname,
  testMatch: process.env.CUX_SUITE === 'analytics' ? /(?:analytics|cux-regressions)\.spec\.cjs/ : process.env.CUX_SUITE === 'all' ? /(?:analytics|responsividade|cux-regressions|performance|club-theme|standings-quality|borderos-quality|domain-backup|domain-metadata|history-shortcuts)\.spec\.cjs/ : process.env.CUX_SUITE === 'perf' ? 'performance.spec.cjs' : process.env.CUX_SUITE === 'visuals' ? 'visual-evidence.spec.cjs' : 'responsividade.spec.cjs',
  grep: process.env.CUX_SUITE === 'analytics' ? /@medição|@CUX12 páginas HTML próprias/ : undefined,
  outputDir: path.join(artifacts, 'test-results'),
  reporter: [
    ['list'],
    ['json', { outputFile: path.join(artifacts, 'results.json') }],
    ['html', { outputFolder: path.join(artifacts, 'html'), open: 'never' }],
    [path.join(__dirname, 'evidence-reporter.cjs'), { outputDir: artifacts }],
  ],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90000,
  globalTimeout: 15 * 60 * 1000,
  expect: { timeout: 8000 },
  metadata: { sourceRef: process.env.CUX_SOURCE_REF, phase: process.env.CUX_PHASE, suite: process.env.CUX_SUITE || 'baseline' },
  use: {
    baseURL: 'http://127.0.0.1:8765/', headless: true,
    actionTimeout: 10000, navigationTimeout: 20000,
    locale: 'pt-BR', timezoneId: 'Europe/Lisbon', viewport: { width: 390, height: 844 },
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
  },
  projects: ['chromium', 'firefox', 'webkit'].map(browserName => ({ name: browserName, use: { browserName } })),
  webServer: {
    command: `node "${path.join(__dirname, 'preview-server.cjs')}"`,
    url: 'http://127.0.0.1:8765/', reuseExistingServer: false, timeout: 20000,
  },
});
