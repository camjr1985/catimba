#!/usr/bin/env node
'use strict';

// Repackage the publisher's already supplied short excerpt. No network or AI.
const fs = require('node:fs');
const path = require('node:path');
const {TextDecoder} = require('node:util');
const {completeNewsExcerpt}=require('../news-excerpt.js');
const {isCompletedInternationalReport}=require('../news-major-titles.js');
const {validGeneratedNewsSummary}=require('../news-generated-summary.js');
const MAX_BYTES = 4_000_000, MAX_NEWS = 1800, MAX_EDITORIAL = 1000;
const KIND = 'source-excerpt', GENERATOR = 'catimba-source-excerpt-v1';
const SOURCES = new Map([
  ['ge', new Set(['ge.globo.com'])],
  ['palmeiras', new Set(['palmeiras.com.br', 'www.palmeiras.com.br'])]
]);
const EDITORIAL_HOSTS = new Set([...SOURCES.values()].flatMap(hosts => [...hosts]).concat(['espn.com.br', 'www.espn.com.br', 'espn.com', 'www.espn.com']));
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const fail = label => {throw new Error(label);};

function timestamp(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) fail(`${label}: data inválida.`);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().replace('.000Z', 'Z') !== value.replace('.000Z', 'Z')) fail(`${label}: data inválida.`);
  return parsed;
}
function sourceKey(value, hosts = EDITORIAL_HOSTS) {
  if (typeof value !== 'string' || value.length > 2000 || /[\s\u0000-\u001f\u007f]/u.test(value)) fail('URL inválida.');
  let url;
  try {url = new URL(value);} catch {fail('URL inválida.');}
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.has(url.hostname)) fail('URL não autorizada.');
  url.search = ''; url.hash = '';
  return url.href;
}
function paragraphs(value, label) {
  if (!Array.isArray(value) || !value.length || value.length > 6 || !value.every(text => typeof text === 'string' && text.trim() && text.length <= 2000)) fail(`${label}: parágrafos inválidos.`);
}
function validateNews(news) {
  if (!object(news) || news.version !== 1 || news.maxItems !== MAX_NEWS || !Array.isArray(news.items) || news.items.length > MAX_NEWS) fail('Seleção de notícias inválida.');
  if (Buffer.byteLength(JSON.stringify(news), 'utf8') > MAX_BYTES) fail('Seleção de notícias excessiva.');
  timestamp(news.updatedAt, 'Notícias');
  const seen = new Set();
  for (const item of news.items) {
    if (!object(item) || !SOURCES.has(item.sourceId) || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 300) fail('Notícia inválida.');
    const key = sourceKey(item.url, SOURCES.get(item.sourceId));
    const url = new URL(item.url);
    if (item.sourceId === 'ge' && ((!url.pathname.includes('/noticia/')&&!isCompletedInternationalReport(item)) || !url.pathname.endsWith('.ghtml')) || item.sourceId === 'palmeiras' && !/^\/noticias\/[^?#]+/.test(url.pathname)) fail('Caminho da publicação inválido.');
    if (seen.has(key)) fail('Notícia duplicada.');
    seen.add(key);
    timestamp(item.publishedAt, 'Publicação');
    if (item.sourceBrief != null && (typeof item.sourceBrief !== 'string' || item.sourceBrief.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(item.sourceBrief) || /<\/?[a-z][^>]*>/iu.test(item.sourceBrief))) fail('Extrato da fonte inválido.');
  }
  return news;
}
function validateEditorial(editorial) {
  if (!object(editorial) || editorial.version !== 1 || !Array.isArray(editorial.items) || editorial.items.length > MAX_EDITORIAL) fail('Edição de leitura inválida.');
  if (Buffer.byteLength(JSON.stringify(editorial), 'utf8') > MAX_BYTES) fail('Edição de leitura excessiva.');
  timestamp(editorial.updatedAt, 'Edição');
  const own = [], seen = new Set();
  for (const item of editorial.items) {
    if (!object(item)) fail('Registro de leitura inválido.');
    const key = sourceKey(item.url);
    if (seen.has(key)) fail('Registro de leitura duplicado.');
    seen.add(key);
    const hasKind = Object.hasOwn(item, 'kind'), hasGenerator = Object.hasOwn(item, 'generatedBy');
    if (hasKind || hasGenerator) {
      if (item.kind !== KIND || item.generatedBy !== GENERATOR || Object.keys(item).some(key => !['url', 'kind', 'generatedBy', 'excerpt'].includes(key)) || typeof item.excerpt !== 'string' || !item.excerpt.trim() || item.excerpt.length > 500 || item.excerpt.trim().split(/\s+/u).length > 25 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(item.excerpt) || /<\/?[a-z][^>]*>/iu.test(item.excerpt)) fail('Proveniência automática inválida.');
      continue; // Rebuild only the exact machine format; never promote it to own.
    }
    paragraphs(item.paragraphs, 'Leitura');
    if(Object.hasOwn(item,'summaryMethod')&&!validGeneratedNewsSummary(item))fail('Síntese automática inválida.');
    // Keep legacy human/editorial objects intact, including their checked dates.
    own.push(item);
  }
  return own;
}
function mergeGeneratedEditorial(editorial,drafts,news){
 const own=validateEditorial(editorial);validateNews(news);if(!object(drafts)||drafts.version!==1||!Array.isArray(drafts.items)||drafts.items.length>6)fail('Lote de sínteses inválido.');const source=new Map(news.items.map(x=>[sourceKey(x.url),x])),byUrl=new Map(own.map(x=>[sourceKey(x.url),x])),seen=new Set();
 for(const row of drafts.items){const key=sourceKey(row.url),item=source.get(key),previous=byUrl.get(key);if(seen.has(key)||!item||!validGeneratedNewsSummary(row,{item}))fail('Síntese sem vínculo válido com a matéria.');seen.add(key);if(previous&&!previous.summaryMethod)fail('O lote não pode substituir um resumo editorial existente.');byUrl.set(key,row);}
 const items=[...byUrl.values(),...editorial.items.filter(x=>Object.hasOwn(x,'kind')&&!byUrl.has(sourceKey(x.url)))];if(items.length>MAX_EDITORIAL)fail('Limite de leitura atingido.');return{...editorial,updatedAt:new Date(Math.max(timestamp(editorial.updatedAt,'Edição'),...drafts.items.map(x=>timestamp(x.generatedAt,'Geração')))).toISOString(),items};
}
function buildEdition(news, editorial) {
  validateNews(news);
  const own = validateEditorial(editorial), owned = new Set(own.map(item => sourceKey(item.url)));
  const items = [...own];
  for (const item of news.items) {
    if (items.length >= MAX_EDITORIAL) break;
    if (owned.has(sourceKey(item.url))) continue;
    const excerpt = completeNewsExcerpt(item.sourceBrief,25);
    if (!excerpt) continue;
    // Older readers accept only paragraphs[] and therefore ignore this format.
    items.push({url:item.url, kind:KIND, generatedBy:GENERATOR, excerpt});
  }
  const updatedAt = new Date(Math.max(timestamp(news.updatedAt, 'Notícias'), timestamp(editorial.updatedAt, 'Edição'))).toISOString();
  const edition = {version:1, updatedAt, items};
  if (Buffer.byteLength(serialize(edition), 'utf8') > MAX_BYTES) fail('Edição de leitura excessiva.');
  return edition;
}
function serialize(value) {return `${JSON.stringify(value, null, 2)}\n`;}
function readJSON(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size === 0 || stat.size > MAX_BYTES) fail('Arquivo de entrada excessivo ou inválido.');
  const bytes = fs.readFileSync(file);
  if (bytes.length !== stat.size || bytes.length > MAX_BYTES) fail('Arquivo de entrada alterado ou excessivo.');
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
}
function parseArgs(args) {
  const options = {news:'news-data.json', editorial:'news-editorial-data.json', output:null, check:false};
  const seen = new Set();
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (seen.has(arg)) fail('Opção repetida.');
    seen.add(arg);
    if (arg === '--check') {options.check = true; continue;}
    if (!['--news', '--editorial', '--output'].includes(arg) || !args[index + 1] || args[index + 1].startsWith('--')) fail('Opções: --news caminho --editorial caminho --output caminho --check.');
    options[arg.slice(2)] = args[++index];
  }
  options.output ||= options.editorial;
  return options;
}
function main(args = process.argv.slice(2)) {
  const options = parseArgs(args);
  if (path.resolve(options.news) === path.resolve(options.output)) fail('A saída não pode substituir a seleção de notícias.');
  const output = serialize(buildEdition(readJSON(options.news), readJSON(options.editorial)));
  if (options.check) {
    if (!fs.existsSync(options.output) || fs.readFileSync(options.output, 'utf8') !== output) fail('A edição de leitura precisa ser atualizada.');
    console.log('Edição de leitura atual, sem alterações.');
    return;
  }
  fs.writeFileSync(options.output, output, {encoding:'utf8'});
  console.log('Edição de leitura preparada sem IA; textos próprios preservados.');
}
module.exports = {buildEdition, mergeGeneratedEditorial, validateNews, validateEditorial, sourceKey, readJSON, serialize, parseArgs, main, MAX_BYTES, MAX_NEWS, MAX_EDITORIAL, KIND, GENERATOR};
if (require.main === module) {try {main();} catch (error) {console.error(error.message); process.exitCode = 1;}}
