'use strict';
const {createHash}=require('node:crypto');
const {validateSpotifyEpisode}=require('./update-spotify-episode.cjs');

const https = require('node:https');
const fs = require('node:fs');
const {TextDecoder} = require('node:util');

const CHANNEL_ID = 'UC1PWCYHFa-T7z7SuWGU8ENw';
const CHANNEL_URL = 'https://www.youtube.com/@ResenhaEsportesmais';
const CHANNEL_PAGE = `https://www.youtube.com/channel/${CHANNEL_ID}`;
const FEED_URL = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;
const MAX_SNAPSHOT = 16000, MAX_FEED = 1000000, MAX_WATCH = 8000000;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_PLATFORM_DESCRIPTION = 'Enjoy the videos and music you love, upload original content, and share it all with friends, family, and the world on YouTube.';
const ISO_Z = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const SOURCE_DATE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;

function fail(code) { const error = new Error(code); error.code = code; throw error; }
function plain(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function exact(value, keys) { return plain(value) && Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k)); }
function clock(now) { const value = typeof now === 'number' ? now : Date.parse(now); if (!Number.isFinite(value)) fail('invalid-clock'); return value; }
function sourceDate(value) {
  if (typeof value !== 'string') fail('invalid-date');
  const m = SOURCE_DATE.exec(value);
  if (!m) fail('invalid-date');
  const [y, month, day, h, min, s] = m.slice(1, 7).map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (y < 2000 || month < 1 || month > 12 || day < 1 || day > days[month - 1] || h > 23 || min > 59 || s > 59) fail('invalid-date');
  if (m[8] !== 'Z') { const z = m[8].slice(1).split(':').map(Number); if (z[0] > 14 || z[1] > 59 || (z[0] === 14 && z[1] !== 0)) fail('invalid-date'); }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) fail('invalid-date');
  return date.toISOString();
}
function titleKey(value) { return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function validTitle(title) { return typeof title === 'string' && title.trim() === title && title.length > 0 && title.length <= 200 && !/[\x00-\x1f\x7f]/.test(title); }
function isClipTitle(title){const text=titleKey(title);return /#shorts|\bshorts?\b|\bcortes\b/.test(text)||/^(?:corte|trecho)(?:\s*[:|–—-]|\s+d[oa]\s+(?:jornal|resenha|live|entrevista))/.test(text)||/[|–—]\s*corte\s*$/.test(text);}
function isJournalTitle(title) {
  return validTitle(title) && /\bjornal (?:expresso|do resenha)\b/.test(titleKey(title)) && !isClipTitle(title);
}
// Official Atom + watch metadata + oEmbed + dated programme cover were checked.
// This exact edition has no programme name in its title. No general upload rule.
const VERIFIED_EDITIONS = Object.freeze([Object.freeze({
  id:'53imTgdBpf4',
  title:'Flamengo 2027: o que muda com as saídas de Boto e Jardim',
  publishedAt:'2026-12-04T11:00:06.000Z'
})]);
function isVerifiedEdition(video) {
  return plain(video) && VERIFIED_EDITIONS.some(edition => edition.id === video.id && edition.title === video.title && edition.publishedAt === video.publishedAt);
}
function programmeEvidence(description,video){
 if(typeof description!=='string'||description.length>10000||/(?:#shorts|\bneste corte\b|\bneste trecho\b)/i.test(description)||isClipTitle(video.title))return null;
 const text=description.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const heading=/(?:^|[.!?]\s+)o jornal do resenha (?:explica|traz|apresenta|analisa|acompanha)\b/.test(text.slice(0,700));
 const producer=/(?:^|\n)jornal produzido (?:com|por)\b/.test(text)&&/vinheta original:[^\n]*jornal do resenha/.test(text);
 const labelled=/(?:^|\n)tambem no spotify:\s*jornal (?:do resenha|expresso(?: do resenha)?)\.?\s*(?:\n|$)/.test(text);
 const episode=/(?:^|\s)https:\/\/open\.spotify\.com\/episode\/[a-z0-9]{22}(?:\?[^\s]*)?(?=\s|$)/.test(text);
 const dates=[...text.matchAll(/(?:^|\n)edicao (\d{2})\/(\d{2})\/(20\d{2})(?:\.|\s|$)/g)];
 let dated=false;if(dates.length===1){try{const expected=`${dates[0][3]}-${dates[0][2]}-${dates[0][1]}`;dated=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(video.publishedAt))===expected;}catch{}}
 const bylines=[...text.matchAll(/(?:^|\n)conteudo jornalistico\s+[—–-]\s+jornal do resenha\s*\|\s*(\d{2})\/(\d{2})\/(20\d{2})\s*(?=\n|$)/g)];
 let datedByline=false;if(bylines.length===1&&(!dates.length||dated)){try{const expected=`${bylines[0][3]}-${bylines[0][2]}-${bylines[0][1]}`;datedByline=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(video.publishedAt))===expected;}catch{}}
 const identifiedEdition=labelled&&episode&&dated;
 const branded=[...text.matchAll(/(?:^|\n)jornal do resenha\s*\|\s*(\d{2})\/(\d{2})\/(20\d{2})[\t ]*\r?\nconteudo jornalistico\.?(?:[\t ]|\r?\n|$)/g)];
 let datedBrand=false;if(branded.length===1&&!bylines.length&&(!dates.length||dated)){try{const expected=`${branded[0][3]}-${branded[0][2]}-${branded[0][1]}`;datedBrand=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(video.publishedAt))===expected;}catch{}}
 if(!heading&&!producer&&!identifiedEdition&&!datedByline&&!datedBrand)return null;
 return {sourceUrl:FEED_URL,videoId:video.id,publishedAt:video.publishedAt,kind:heading||identifiedEdition||datedByline||datedBrand?'content-description':'producer-description',descriptionSha256:createHash('sha256').update(description).digest('hex')};
}
function validProgramme(value,video){return exact(value,['sourceUrl','videoId','publishedAt','kind','descriptionSha256'])&&value.sourceUrl===FEED_URL&&value.videoId===video.id&&value.publishedAt===video.publishedAt&&['content-description','producer-description'].includes(value.kind)&&/^[a-f0-9]{64}$/.test(value.descriptionSha256);}
function isJournalEntry(video) {
  return plain(video) && validTitle(video.title) && (isJournalTitle(video.title) || isVerifiedEdition(video) || validProgramme(video.programme,video));
}
function videoUrls(id) {
  if (!VIDEO_ID.test(id)) fail('invalid-video-id');
  return {watchUrl:`https://www.youtube.com/watch?v=${id}`, thumbnailUrl:`https://i.ytimg.com/vi/${id}/mqdefault.jpg`};
}
function validateSnapshot(value, {now = Date.now()} = {}) {
  const keys=['version','channelId','channelUrl','updatedAt','video'];if(plain(value)&&Object.hasOwn(value,'programme'))keys.push('programme');if(plain(value)&&Object.hasOwn(value,'spotify'))keys.push('spotify');
  if (!exact(value, keys) || value.version !== 1 || value.channelId !== CHANNEL_ID || value.channelUrl !== CHANNEL_URL) fail('invalid-snapshot');
  const v = value.video;
  if (!exact(v, ['id','title','publishedAt','watchUrl','thumbnailUrl']) || !VIDEO_ID.test(v.id) || !isJournalEntry({...v,programme:value.programme}) || (value.programme!==undefined&&!validProgramme(value.programme,v))) fail('invalid-video');
  const urls = videoUrls(v.id);
  if (v.watchUrl !== urls.watchUrl || v.thumbnailUrl !== urls.thumbnailUrl || !ISO_Z.test(v.publishedAt) || !ISO_Z.test(value.updatedAt)) fail('invalid-snapshot-urls-date');
  const published = Date.parse(sourceDate(v.publishedAt)), updated = Date.parse(sourceDate(value.updatedAt)), instant = clock(now);
  if (published > instant || updated < published || updated > instant + 300000) fail('invalid-snapshot-time');
  if(value.spotify!==undefined){validateSpotifyEpisode(value.spotify,{now:instant});if(Date.parse(value.spotify.publishedAt)>updated)fail('invalid-snapshot-time');}
  return true;
}
function jsonSnapshot(bytes, options) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 2 || bytes.length > MAX_SNAPSHOT) fail('invalid-snapshot-size');
  const value = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  validateSnapshot(value, options);
  return value;
}
function xmlText(value) {
  if (/&(?![^&<>]*;)/.test(value)) fail('invalid-xml-entity');
  return value.replace(/&([^;]*);/g, (all, entity) => {
    const simple = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
    if (Object.hasOwn(simple, entity)) return simple[entity];
    const num = /^#(\d+)$/.exec(entity), hex = /^#x([a-fA-F0-9]+)$/.exec(entity);
    const point = num ? Number(num[1]) : hex ? parseInt(hex[1], 16) : NaN;
    if (!Number.isInteger(point) || point < 32 && ![9,10,13].includes(point) || point > 0x10ffff || point >= 0xd800 && point <= 0xdfff) fail('invalid-xml-entity');
    return String.fromCodePoint(point);
  });
}
// Small, bounded XML tree. No DTDs/entities, external resources or scripts.
function parseXml(xml) {
  if (typeof xml !== 'string' || Buffer.byteLength(xml) > MAX_FEED || /<!DOCTYPE|<!ENTITY/i.test(xml) || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(xml)) fail('invalid-feed-xml');
  const root = {name:'#root',attrs:{},children:[],text:''}, stack = [root];
  let pos = 0, count = 0;
  while (pos < xml.length) {
    if (xml.startsWith('<!--', pos)) { const end = xml.indexOf('-->', pos + 4); if (end < 0) fail('invalid-feed-xml'); pos = end + 3; continue; }
    if (xml.startsWith('<?', pos)) { const end = xml.indexOf('?>', pos + 2); if (end < 0) fail('invalid-feed-xml'); pos = end + 2; continue; }
    if (xml.startsWith('<![CDATA[', pos)) { const end = xml.indexOf(']]>', pos + 9); if (end < 0) fail('invalid-feed-xml'); stack.at(-1).text += xml.slice(pos + 9, end); pos = end + 3; continue; }
    if (xml[pos] !== '<') { let end = xml.indexOf('<', pos); if (end < 0) end = xml.length; stack.at(-1).text += xmlText(xml.slice(pos, end)); pos = end; continue; }
    const m = /^<\s*(\/?)\s*([A-Za-z_][\w:.-]*)([^<>]*?)>/.exec(xml.slice(pos));
    if (!m) fail('invalid-feed-xml');
    pos += m[0].length;
    if (m[1]) { if (m[3].trim() || stack.length === 1 || stack.pop().name !== m[2]) fail('invalid-feed-xml'); continue; }
    if (++count > 10000 || stack.length > 16) fail('invalid-feed-complexity');
    let tail = m[3], closed = /\/\s*$/.test(tail); if (closed) tail = tail.replace(/\/\s*$/, '');
    const attrs = {}; let rest = tail;
    while (rest.trim()) {
      const a = /^\s+([A-Za-z_][\w:.-]*)\s*=\s*("[^"]*"|'[^']*')/.exec(rest);
      if (!a || Object.hasOwn(attrs, a[1])) fail('invalid-feed-attributes');
      attrs[a[1]] = xmlText(a[2].slice(1,-1)); rest = rest.slice(a[0].length);
    }
    const node = {name:m[2],attrs,children:[],text:''}; stack.at(-1).children.push(node); if (!closed) stack.push(node);
  }
  if (stack.length !== 1 || root.children.length !== 1 || root.text.trim()) fail('invalid-feed-xml');
  return root.children[0];
}
function only(node, name) { const rows = node.children.filter(x => x.name === name); if (rows.length !== 1) fail('invalid-feed-fields'); return rows[0]; }
function textNode(node, name) { const child = only(node, name); if (child.children.length) fail('invalid-feed-fields'); return child.text.trim(); }
function alternate(node) { const rows = node.children.filter(x => x.name === 'link' && x.attrs.rel === 'alternate'); if (rows.length !== 1) fail('invalid-feed-link'); return rows[0].attrs.href; }
function parseFeed(xml) {
  const feed = parseXml(xml);
  if (feed.name !== 'feed' || feed.attrs.xmlns !== 'http://www.w3.org/2005/Atom' || feed.attrs['xmlns:yt'] !== 'http://www.youtube.com/xml/schemas/2015') fail('invalid-feed-namespace');
  const rootId = textNode(feed,'yt:channelId');
  if (![CHANNEL_ID,CHANNEL_ID.slice(2)].includes(rootId) || textNode(feed,'id') !== `yt:channel:${rootId}` || alternate(feed) !== CHANNEL_PAGE || textNode(only(feed,'author'),'uri') !== CHANNEL_PAGE) fail('wrong-channel');
  const entries = feed.children.filter(x => x.name === 'entry');
  if (entries.length > 50) fail('invalid-feed-size');
  const seen = new Set();
  return entries.map(entry => {
    const id = textNode(entry,'yt:videoId'), title = textNode(entry,'title');
    if (!VIDEO_ID.test(id) || seen.has(id) || textNode(entry,'id') !== `yt:video:${id}` || textNode(entry,'yt:channelId') !== CHANNEL_ID || textNode(only(entry,'author'),'uri') !== CHANNEL_PAGE || !validTitle(title)) fail('invalid-feed-entry');
    const url = alternate(entry), short = url === `https://www.youtube.com/shorts/${id}`;
    if (!short && url !== videoUrls(id).watchUrl) fail('invalid-feed-entry');
    seen.add(id);
    const publishedAt = sourceDate(textNode(entry,'published'));
    const media=entry.children.find(x=>x.name==='media:group'),hasDescription=media?.children?.some(x=>x.name==='media:description'),description=hasDescription?textNode(media,'media:description'):'';
    const programme=programmeEvidence(description,{id,title,publishedAt});
    return short ? null : {id,title,publishedAt,...(programme?{programme}:{})};
  }).filter(Boolean);
}
function htmlAttributes(tag) {
  const attrs = {}; const body = tag.replace(/^<\/?[\w:-]+/, '').replace(/\/?\s*>$/, '');
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g; let m;
  while ((m = re.exec(body))) {
    const name = m[1].toLowerCase(); if (Object.hasOwn(attrs,name)) fail('invalid-watch-meta');
    const raw = m[2] ?? m[3] ?? m[4];
    attrs[name] = raw.replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[a-fA-F0-9]+);/g, entity => xmlText(entity));
  }
  return attrs;
}
function verifyWatch(html, video, now) {
  if (typeof html !== 'string' || Buffer.byteLength(html) > MAX_WATCH) fail('invalid-watch-size');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
  const publicHtml = html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '');
  const meta = new Map(), metaRecords = []; let hasItemprop = false;
  for (const match of publicHtml.matchAll(/<meta\b[^>]*>/gi)) {
    const a = htmlAttributes(match[0]), key = a.property || a.itemprop || a.name;
    if (a.itemprop) hasItemprop = true;
    if (key) metaRecords.push({attrs:a,key});
    if (!key || a.content === undefined) continue;
    if (!meta.has(key)) meta.set(key, []); meta.get(key).push(a.content);
  }
  // Some official watch responses are a generic public YouTube shell: the
  // exact watch URL returns 200, but that POP publishes no server-rendered
  // video metadata. Do not invent dates from it or read internal player APIs.
  // Atom + official oEmbed + thumbnail HEAD remain mandatory downstream.
  const selectedMetadata = hasItemprop || metaRecords.some(({attrs,key}) => {
    // Exact, observed platform defaults are not video SEO. This exception is
    // only considered by the generic-title/no-JSON-LD shell path below.
    if (!attrs.property && !attrs.itemprop && (attrs.name === 'title' && attrs.content === '' || attrs.name === 'description' && attrs.content === YOUTUBE_PLATFORM_DESCRIPTION)) return false;
    return /^(?:og|twitter):/i.test(key) || ['name','title','description','videoid','channelid','identifier','url','image','datepublished','uploaddate','startdate','enddate','islivebroadcast'].includes(key.toLowerCase());
  });
  const hasJsonLd = scripts.some(script => (htmlAttributes(`<script${script[1]}>`).type || '').toLowerCase() === 'application/ld+json');
  const titles = [...publicHtml.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/gi)];
  const genericTitle = titles.length === 1 && /^(?:-\s*)?YouTube$/.test(titles[0][1].trim());
  if (!selectedMetadata && !hasJsonLd && genericTitle) {
    const visibleHtml = publicHtml.replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,'').replace(/<!--[\s\S]*?-->/g,'');
    const visibleText = visibleHtml.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
    if (/before you continue|unusual traffic|our systems have detected|sign in to confirm|confirm (?:that )?you(?:'|’)?re not a bot|verify (?:that )?you are human|antes de continuar|tráfego incomum|confirme que voc[eê] n[aã]o [eé] um rob[oô]|fazer login para confirmar|\bg-recaptcha\b|\bcaptcha-challenge\b/i.test(visibleText + ' ' + visibleHtml)) fail('watch-interstitial');
    for (const form of visibleHtml.matchAll(/<form\b[^>]*>/gi)) {
      const action = htmlAttributes(form[0]).action || '';
      if (/accounts\.google\.|consent\.google\.|(?:^|\/)(?:signin|login|sorry|challenge|consent)(?:[/?#]|$)/i.test(action)) fail('watch-interstitial');
    }
    const canonical = [...visibleHtml.matchAll(/<link\b[^>]*>/gi)].map(match => htmlAttributes(match[0])).filter(attrs => String(attrs.rel || '').toLowerCase().split(/\s+/).includes('canonical'));
    if (canonical.length > 1 || canonical.length === 1 && ![videoUrls(video.id).watchUrl,'undefined'].includes(canonical[0].href)) fail('watch-identity-mismatch');
    return 'public-shell';
  }
  function one(key, required = true) { const rows = [...new Set(meta.get(key) || [])]; if (rows.length !== 1) { if (!rows.length && !required) return null; fail('invalid-watch-meta'); } return rows[0]; }
  if (one('og:url') !== videoUrls(video.id).watchUrl || titleKey(one('og:title')) !== titleKey(video.title)) fail('watch-identity-mismatch');
  const dates = ['datePublished','uploadDate'].map(key => one(key,false)).filter(Boolean).map(sourceDate);
  if (!dates.length || dates.some(date => date !== video.publishedAt) || Date.parse(video.publishedAt) > now) fail('watch-date-mismatch');
  const starts = [];
  const metaStart = one('startDate',false); if (metaStart) starts.push(sourceDate(metaStart));
  const liveMeta = one('isLiveBroadcast',false);
  if (liveMeta !== null && !['true','false'].includes(liveMeta)) fail('invalid-watch-live');
  let broadcasts = 0;
  const visit = (value, depth = 0) => {
    if (depth > 20) fail('invalid-watch-jsonld');
    if (Array.isArray(value)) { value.forEach(x => visit(x,depth + 1)); return; }
    if (!plain(value)) return;
    const types = Array.isArray(value['@type']) ? value['@type'] : [value['@type']];
    if (types.includes('BroadcastEvent')) {
      broadcasts++;
      if (value.isLiveBroadcast === true) { if (typeof value.startDate !== 'string') fail('unverified-live-start'); starts.push(sourceDate(value.startDate)); }
      if (value.eventStatus && /scheduled|postponed/i.test(String(value.eventStatus))) fail('upcoming-video');
    }
    Object.values(value).forEach(x => visit(x,depth + 1));
  };
  for (const script of scripts) {
    const attrs = htmlAttributes(`<script${script[1]}>`);
    if ((attrs.type || '').toLowerCase() !== 'application/ld+json') continue;
    if (script[2].length > 500000) fail('invalid-watch-jsonld');
    let value; try { value = JSON.parse(script[2]); } catch { fail('invalid-watch-jsonld'); }
    visit(value);
  }
  if (starts.some(date => Date.parse(date) > now) || liveMeta === 'true' && !starts.length || broadcasts > 20) fail('upcoming-video');
  return true;
}
function verifyOembed(data, video) {
  if (!plain(data) || data.type !== 'video' || data.provider_name !== 'YouTube' || data.provider_url !== 'https://www.youtube.com/' || !isJournalEntry(video) || !isJournalEntry({...video,title:data.title}) || titleKey(data.title) !== titleKey(video.title)) fail('invalid-oembed');
  if (![CHANNEL_URL.toLowerCase(),CHANNEL_PAGE.toLowerCase()].includes(String(data.author_url).toLowerCase())) fail('wrong-oembed-channel');
  if (typeof data.html !== 'string' || data.html.length > 5000) fail('invalid-oembed-html');
  const iframe = /<iframe\b[^>]*>/i.exec(data.html); if (!iframe) fail('invalid-oembed-html');
  const src = htmlAttributes(iframe[0]).src; let parsed;
  try { parsed = new URL(src); } catch { fail('invalid-oembed-html'); }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'www.youtube.com' || parsed.username || parsed.password || parsed.port || parsed.pathname !== `/embed/${video.id}`) fail('invalid-oembed-html');
  return true;
}
function oembedUrl(id) { return `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrls(id).watchUrl)}&format=json`; }
function requestSpec(url, method) {
  if (url === FEED_URL && method === 'GET') return {limit:MAX_FEED};
  if (/^https:\/\/www\.youtube\.com\/watch\?v=[A-Za-z0-9_-]{11}$/.test(url) && method === 'GET') return {limit:MAX_WATCH};
  const om = /^https:\/\/www\.youtube\.com\/oembed\?url=https%3A%2F%2Fwww\.youtube\.com%2Fwatch%3Fv%3D([A-Za-z0-9_-]{11})&format=json$/.exec(url);
  if (om && method === 'GET') return {limit:100000};
  if (/^https:\/\/i\.ytimg\.com\/vi\/[A-Za-z0-9_-]{11}\/mqdefault\.jpg$/.test(url) && method === 'HEAD') return {limit:0};
  fail('source-url-not-allowed');
}
function fetchOfficial(url, {method = 'GET'} = {}) {
  const {limit} = requestSpec(url,method);
  return new Promise((resolve,reject) => {
    const request = https.request(url,{method,headers:{Accept:method === 'HEAD' ? 'image/jpeg' : url === FEED_URL ? 'application/atom+xml' : 'text/html,application/json;q=0.9'},rejectUnauthorized:true}, response => {
      let size = 0; const chunks = [];
      response.on('data',chunk => { size += chunk.length; if (size > limit) { request.destroy(new Error('source-size-limit')); return; } chunks.push(chunk); });
      response.on('end',() => resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks).toString('utf8')}));
      response.on('error',reject);
    });
    const timer = setTimeout(() => request.destroy(new Error('source-timeout')),15000);
    request.on('close',() => clearTimeout(timer));
    request.setTimeout(15000,() => request.destroy(new Error('source-timeout')));
    request.on('error',reject); request.end();
  });
}
async function fetchChecked(fetcher,url,method = 'GET') {
  requestSpec(url,method);
  const result = await fetcher(url,{method});
  if (!plain(result) || result.status !== 200 || typeof result.body !== 'string' && method !== 'HEAD') fail('source-unavailable');
  return result;
}
async function verifyCandidate(video,fetcher,now) {
  const watch = await fetchChecked(fetcher,videoUrls(video.id).watchUrl);
  const watchMode = verifyWatch(watch.body,video,now) === 'public-shell' ? 'public-shell' : 'metadata';
  if (watchMode === 'public-shell' && !/^text\/html(?:\s*;|$)/i.test(String(watch.headers?.['content-type'] || ''))) fail('invalid-watch-meta');
  const embedded = await fetchChecked(fetcher,oembedUrl(video.id));
  if (Buffer.byteLength(embedded.body) > 100000) fail('invalid-oembed-size');
  let data; try { data = JSON.parse(embedded.body); } catch { fail('invalid-oembed'); }
  verifyOembed(data,video);
  const poster = await fetchChecked(fetcher,videoUrls(video.id).thumbnailUrl,'HEAD');
  if (!/^image\/jpeg(?:\s*;|$)/i.test(String(poster.headers?.['content-type'] || ''))) fail('invalid-poster');
  return watchMode;
}
const REASONS = new Set(['unchanged','updated','no-journal','older-edition','ambiguous-edition','publication-date-changed','invalid-feed-xml','invalid-feed-namespace','invalid-feed-fields','invalid-feed-link','invalid-feed-entry','invalid-feed-size','invalid-feed-attributes','invalid-feed-complexity','invalid-xml-entity','wrong-channel','source-unavailable','source-url-not-allowed','invalid-date','invalid-watch-size','invalid-watch-meta','watch-interstitial','watch-identity-mismatch','watch-date-mismatch','upcoming-video','unverified-live-start','invalid-watch-live','invalid-watch-jsonld','invalid-oembed','invalid-oembed-size','invalid-oembed-html','wrong-oembed-channel','invalid-poster']);
function safeReason(error) { return REASONS.has(error?.code) ? error.code : 'source-unavailable'; }
async function collect({previous = null,fetcher = fetchOfficial,now = Date.now()} = {}) {
  const instant = clock(now);
  if (previous !== null) validateSnapshot(previous,{now:instant});
  let eligible = 0, watchMode = 'not-checked';
  const keep = reason => ({snapshot:previous,changed:false,reason,eligible,watchMode});
  try {
    const response = await fetchChecked(fetcher,FEED_URL);
    const journals = parseFeed(response.body).filter(v => isJournalEntry(v) && Date.parse(v.publishedAt) <= instant).sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || a.id.localeCompare(b.id));
    eligible = journals.length;
    if (!journals.length) return keep('no-journal');
    const latest = journals[0], timestamp = Date.parse(latest.publishedAt);
    if (journals.some(v => v.id !== latest.id && v.publishedAt === latest.publishedAt)) return keep('ambiguous-edition');
    if (previous) {
      const previousTime = Date.parse(previous.video.publishedAt);
      if (latest.id === previous.video.id && latest.publishedAt !== previous.video.publishedAt) return keep('publication-date-changed');
      if (timestamp < previousTime) return keep('older-edition');
      if (timestamp === previousTime && latest.id !== previous.video.id) return keep('ambiguous-edition');
    }
    // Verify even an unchanged entry: a successful collection is not assumed
    // from a cached id alone. Failure always retains the last valid edition.
    watchMode = await verifyCandidate(latest,fetcher,instant);
    const video = {id:latest.id,title:latest.title,publishedAt:latest.publishedAt,...videoUrls(latest.id)};
    if (previous && ['id','title','publishedAt','watchUrl','thumbnailUrl'].every(key => previous.video[key] === video[key])) return keep('unchanged');
    const snapshot = {version:1,channelId:CHANNEL_ID,channelUrl:CHANNEL_URL,updatedAt:new Date(instant).toISOString(),video,...(latest.programme?{programme:latest.programme}:{}),...(previous?.spotify?{spotify:previous.spotify}:{})};
    validateSnapshot(snapshot,{now:instant});
    return {snapshot,changed:true,reason:'updated',eligible,watchMode};
  } catch (error) {
    if (previous === null) fail(safeReason(error));
    return keep(safeReason(error));
  }
}
async function main(args) {
  if (args.length === 2 && args[0] === '--validate') { jsonSnapshot(fs.readFileSync(args[1])); process.stdout.write('Snapshot do Jornal válido.\n'); return; }
  const parsed = {};
  for (let i = 0; i < args.length; i += 2) { if (!['--input','--output','--report'].includes(args[i]) || !args[i+1] || args[i+1].startsWith('--') || Object.hasOwn(parsed,args[i])) fail('invalid-arguments'); parsed[args[i]] = args[i+1]; }
  if (Object.keys(parsed).length !== 3 || new Set(Object.values(parsed)).size !== 3) fail('invalid-arguments');
  const input = fs.readFileSync(parsed['--input']), previous = jsonSnapshot(input), result = await collect({previous});
  if (!result.snapshot) fail('missing-valid-edition');
  const output = result.changed ? Buffer.from(JSON.stringify(result.snapshot,null,2) + '\n') : input;
  jsonSnapshot(output);
  fs.writeFileSync(parsed['--output'],output);
  const report = {checkedAt:new Date().toISOString(),changed:result.changed,reason:result.reason,eligible:result.eligible,watchMode:result.watchMode,videoId:result.snapshot.video.id,publishedAt:result.snapshot.video.publishedAt,updatedAt:result.snapshot.updatedAt,usedAI:false,downloadedVideo:false};
  fs.writeFileSync(parsed['--report'],JSON.stringify(report,null,2) + '\n');
  process.stdout.write(JSON.stringify(report) + '\n');
}

module.exports = {CHANNEL_ID,CHANNEL_URL,FEED_URL,MAX_SNAPSHOT,validateSnapshot,jsonSnapshot,sourceDate,isJournalTitle,isJournalEntry,programmeEvidence,parseFeed,verifyWatch,verifyOembed,videoUrls,oembedUrl,fetchOfficial,collect};
if (require.main === module) main(process.argv.slice(2)).catch(error => { process.stderr.write(`Jornal: ${safeReason(error)}.\n`); process.exitCode = 1; });

