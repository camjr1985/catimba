import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import React from 'react';
import { renderToString } from 'react-dom/server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const check = process.argv.includes('--check');
if (process.argv.slice(2).some(argument => argument !== '--check')) throw new Error('Usage: node scripts/build-brand.mjs [--check]');

const serverPath = path.join(root, 'output/ui-build/brand-server.cjs');
await build({
  entryPoints: [path.join(root, 'src/brand-hub.jsx')],
  outfile: serverPath,
  platform: 'node',
  format: 'cjs',
  bundle: true,
  external: ['react'],
  jsx: 'automatic',
  target: 'node20',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
});
const { AdvertisingFormats, BrandHub } = require(serverPath);
const markup = renderToString(React.createElement(BrandHub));
const advertising = renderToString(React.createElement(AdvertisingFormats));
const island = `<!-- brand:start --><div id="brand-hub" class="brand-hub" data-site-sections="news">${markup}</div><div id="brand-ad-slot" data-site-sections="news">${advertising}</div><!-- brand:end -->`;
const indexPath = path.join(root, 'index.html');
const original = await fs.readFile(indexPath, 'utf8');
const boundary = /<!-- brand:start -->[\s\S]*?<!-- brand:end -->/;
if (!boundary.test(original)) throw new Error('index.html precisa dos marcadores <!-- brand:start --> e <!-- brand:end -->.');
const html = original.replace(boundary, island);
if (check) {
  if (html !== original) throw new Error('Branding estático desatualizado: execute pnpm build:ui.');
} else await fs.writeFile(indexPath, html);

const client = await build({
  entryPoints: [path.join(root, 'src/brand-client.jsx')],
  outfile: path.join(root, 'assets/ui/brand.js'),
  platform: 'browser',
  format: 'esm',
  bundle: true,
  minify: true,
  jsx: 'automatic',
  target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'external',
  write: false,
});
for (const file of client.outputFiles) {
  if (check) {
    let existing;
    try { existing = await fs.readFile(file.path); } catch { throw new Error(`Bundle ausente: ${path.relative(root, file.path)}`); }
    if (!existing.equals(file.contents)) throw new Error(`Bundle desatualizado: ${path.relative(root, file.path)}`);
  } else {
    await fs.mkdir(path.dirname(file.path), { recursive: true });
    await fs.writeFile(file.path, file.contents);
  }
}
console.log(`${check ? 'Checked' : 'Built'} independent React brand and advertising islands: static HTML, hydration bundle and legal notices.`);
