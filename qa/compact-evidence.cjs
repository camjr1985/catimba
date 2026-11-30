'use strict';
// Pure artifact processing: no browser imports, network, profile access or application writes.
const fs = require('node:fs'), path = require('node:path');
function compactEvidence(directory, { runUrl, artifactUrl } = {}) {
  const evidence = JSON.parse(fs.readFileSync(path.join(directory, 'evidence.json'), 'utf8'));
  const perfDir = path.join(directory, 'perf');
  const performance = fs.existsSync(perfDir) ? fs.readdirSync(perfDir).filter(file => file.endsWith('.json')).map(file => JSON.parse(fs.readFileSync(path.join(perfDir, file), 'utf8'))) : [];
  const cases = evidence.cases || [];
  const totals = rows => ({ executed: rows.length, passed: rows.filter(row => row.status === 'passed').length,
    failed: rows.filter(row => ['failed', 'timedOut'].includes(row.status)).length, other: rows.filter(row => !['passed', 'failed', 'timedOut'].includes(row.status)).length });
  return { version: 1, sourceRef: evidence.sourceRef, harnessRef: evidence.harnessRef, phase: evidence.phase, suite: evidence.suite,
    runUrl, artifactUrl, status: evidence.status, expectedCases: evidence.expectedCases, ...totals(cases),
    playwrightVersion: evidence.playwrightVersion, runner: evidence.runner,
    engines: ['chromium', 'firefox', 'webkit'].map(browser => {
      const rows = cases.filter(row => row.project === browser), measurements = performance.filter(row => row.browser === browser);
      const environment = rows.flatMap(row => row.attachments || []).find(item => item.name === 'environment.json')?.value;
      return { browser, browserVersion: measurements[0]?.browserVersion || environment?.browserVersion || null, ...totals(rows),
        originalSevenBehaviors: totals(rows.filter(row => /^@(?:aceite-futuro|regressao)\b/.test(row.scenario))),
        scenarios: rows.map(row => ({ name: row.scenario, status: row.status, durationMs: row.durationMs,
          ...(row.errors?.length ? { errors: row.errors.map(error => error.message) } : {}) })),
        performance: measurements.map(row => { const sample = row.firstObservation, metrics = sample.metrics;
          return { condition: row.condition.id, protocol: row.measurementProtocol, sampledAtNavigationMs: sample.sampledAtNavigationMs,
            viewport: row.viewport, fixtureItems: row.fixture.itemCount, firstHeadlineMs: metrics.firstHeadlineMs,
            headlineY: sample.headline.y, resourceCount: sample.resources.length, ...sample.totals,
            headerImagesLoaded: sample.headerImagesLoaded, headerImageCount: sample.headerImageCount,
            lcp: metrics.lcp.supported ? metrics.lcp.entries.at(-1) || null : 'unsupported',
            cls: metrics.cls.supported ? metrics.cls.value : 'unsupported',
            observedInputListenerToNextFrameMs: row.interaction.inputToNextFrameMs };
        }) };
    }),
    performanceScope: 'Successful performance cases confirm measurement collection; inspect actual CLS/LCP values separately. These are not field CWV, INP or p75.',
    manualPending: evidence.manualPending, limits: evidence.limits,
  };
}
module.exports = compactEvidence;
if (require.main === module) {
  const [, , directory, output, runUrl, artifactUrl] = process.argv;
  if (!directory || !output) throw Error('Usage: node compact-evidence.cjs <artifact-directory> <output-json> [run-url] [artifact-url]');
  const result = compactEvidence(directory, { runUrl, artifactUrl });
  fs.writeFileSync(output, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ sourceRef: result.sourceRef, status: result.status, executed: result.executed, passed: result.passed, failed: result.failed }));
}
