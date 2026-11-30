'use strict';
// Even listing Playwright cases is restricted to the explicitly authorized runner.
module.exports = function requireRemoteRunner() {
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_OS !== 'Linux' || !process.env.RUNNER_TEMP) {
    throw new Error('CUX QA is authorized only in an isolated GitHub Actions Linux runner. Do not install or run browsers on the user PC.');
  }
};
