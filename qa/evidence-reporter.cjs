'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
class EvidenceReporter {
  constructor(options) { this.outputDir = options.outputDir; this.cases = []; }
  onBegin(config, suite) {
    this.startedAt = new Date().toISOString();
    this.expectedCases = suite.allTests().length;
    this.projects = config.projects.map(p => ({ name: p.name, viewport: p.use.viewport || config.use?.viewport || { width: 390, height: 844 } }));
  }
  onTestEnd(test, result) {
    const environments = result.attachments.filter(item => item.name === 'environment.json' && item.body).map(item => JSON.parse(item.body.toString()));
    for (const environment of environments) console.log('CUX_ENGINE ' + JSON.stringify(environment));
    this.cases.push({ id: test.id, scenario: test.title, project: test.parent.project()?.name,
      expectedStatus: test.expectedStatus, status: result.status, durationMs: result.duration,
      errors: result.errors.map(error => ({ message: error.message })),
      attachments: result.attachments.map(item => ({ name: item.name, contentType: item.contentType, path: item.path || null,
        value: item.body && item.contentType === 'application/json' ? JSON.parse(item.body.toString()) : undefined })) });
  }
  onEnd(result) {
    fs.mkdirSync(this.outputDir, { recursive: true });
    const evidence = { version: 1, startedAt: this.startedAt, finishedAt: new Date().toISOString(), status: result.status,
      sourceRef: process.env.CUX_SOURCE_REF, harnessRef: process.env.CUX_HARNESS_REF,
      phase: process.env.CUX_PHASE, suite: process.env.CUX_SUITE || 'baseline',
      playwrightVersion: require('@playwright/test/package.json').version,
      runner: { os: os.platform(), release: os.release(), arch: os.arch(), node: process.version,
        imageOS: process.env.ImageOS, imageVersion: process.env.ImageVersion },
      expectedCases: this.expectedCases, executedCases: this.cases.length, projects: this.projects, cases: this.cases,
      manualPending: require('./matriz.json').validacao_manual_pendente,
      limits: ['Linux WebKit is not real Safari.', 'Viewport/CSS zoom are not real browser zoom.', 'No physical Android, WhatsApp or Instagram browser was executed.'],
    };
    fs.writeFileSync(path.join(this.outputDir, 'evidence.json'), JSON.stringify(evidence, null, 2));
    const compact = require('./compact-evidence.cjs')(this.outputDir, {
      runUrl: process.env.GITHUB_RUN_ID ? `https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : undefined,
    });
    fs.writeFileSync(path.join(this.outputDir, 'compact.json'), JSON.stringify(compact, null, 2));
    console.log('CUX_RESULT ' + JSON.stringify({ status: evidence.status, sourceRef: evidence.sourceRef, expectedCases: evidence.expectedCases,
      executedCases: evidence.executedCases, counts: ['chromium','firefox','webkit'].map(project => ({ project,
        passed: this.cases.filter(c => c.project === project && c.status === 'passed').length,
        failed: this.cases.filter(c => c.project === project && ['failed','timedOut'].includes(c.status)).length })) }));
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
      `## CUX ${evidence.phase}\n\nSource: \`${evidence.sourceRef}\`\n\nStatus: **${evidence.status}** · ${evidence.executedCases}/${evidence.expectedCases} cases.\n\n` +
      '| Engine | Passed | Failed | Other |\n|---|---:|---:|---:|\n' +
      ['chromium','firefox','webkit'].map(project => { const cases = this.cases.filter(c => c.project === project); return `| ${project} | ${cases.filter(c => c.status === 'passed').length} | ${cases.filter(c => ['failed','timedOut'].includes(c.status)).length} | ${cases.filter(c => !['passed','failed','timedOut'].includes(c.status)).length} |`; }).join('\n') +
      '\n\nReal Safari, physical Android/WhatsApp/Instagram and real browser zoom remain **not tested**. See uploaded JSON, HTML, traces and screenshots.\n');
  }
}
module.exports = EvidenceReporter;
