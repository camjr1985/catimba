const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
// Repository regression files use fixtures and DOM models; browser suites live separately in qa/.
const files = fs.readdirSync(root).filter(name => /(?:^qa|.*-qa)\.cjs$/.test(name)).sort();
let failures = 0;
for (const name of files) {
  const result = spawnSync(process.execPath, [path.join(root, name)], { cwd: root, encoding: 'utf8', timeout: 60000 });
  const passed = result.status === 0 && !result.error;
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`);
  if (!passed) { failures++; process.stderr.write(result.stdout || ''); process.stderr.write(result.stderr || ''); if (result.error) console.error(result.error); }
}
console.log(`${files.length - failures}/${files.length} repository regression suites passed. Browser certification is separate.`);
process.exitCode = failures ? 1 : 0;
