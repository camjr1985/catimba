'use strict';
// Even listing Playwright cases is restricted to the explicitly authorized runner.
module.exports = function requireRemoteRunner({ platform = 'Linux' } = {}) {
  const actualPlatform = { Linux: 'linux', macOS: 'darwin' }[platform];
  if (!actualPlatform || process.platform !== actualPlatform || process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_OS !== platform || !process.env.RUNNER_TEMP) {
    throw new Error('CUX QA is authorized only in the explicitly selected isolated GitHub Actions runner. Do not install or run browsers on the user PC.');
  }
};
