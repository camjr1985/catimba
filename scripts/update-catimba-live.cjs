'use strict';
/* Official anonymous public UI only: channel metadata + selected streams grid.
   No cookies, authentication, internal API, player state, RSS or title inference. */
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const CHANNELS = Object.freeze([
  Object.freeze({ channelId: 'UC1PWCYHFa-T7z7SuWGU8ENw', handle: 'ResenhaEsportesmais' }),
  Object.freeze({ channelId: 'UCx-W-a8cwn3ejV_BtELyABQ', handle: 'tibacast' })
]);
const ID = /^[A-Za-z0-9_-]{11}$/;
const MAX_BYTES = 8000000;
const TIMEOUT_MS = 25000;
const canonical = channel => `https://www.youtube.com/channel/${channel.channelId}`;
const publicChannelUrl = channel => `https://www.youtube.com/@${channel.handle}`;
const failure = code => Object.assign(new Error(code), { code });
function initialData(html) {
  if (typeof html !== 'string' || Buffer.byteLength(html) > MAX_BYTES) throw failure('response-limit');
  const marker = /(?:var\s+)?ytInitialData\s*=\s*/g;
  if (!marker.exec(html) || html[marker.lastIndex] !== '{') throw failure('public-ui-missing');
  let depth = 0, quoted = false, escaped = false;
  const start = marker.lastIndex;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)); } catch { throw failure('public-ui-invalid'); }
    }
  }
  throw failure('public-ui-invalid');
}
function navigationIds(value, field, found = new Set()) {
  if (!value || typeof value !== 'object') return found;
  for (const [key, child] of Object.entries(value)) {
    if (field === 'watch' && key === 'watchEndpoint' && ID.test(child?.videoId || '')) found.add(child.videoId);
    if (field === 'owner' && key === 'browseEndpoint' && /^UC[A-Za-z0-9_-]{22}$/.test(child?.browseId || '')) found.add(child.browseId);
    if (child && typeof child === 'object') navigationIds(child, field, found);
  }
  return found;
}
function thumbBadges(card) {
  const result = [];
  const thumb = card.contentImage?.thumbnailViewModel || card.image?.thumbnailViewModel;
  for (const overlay of thumb?.overlays || []) {
    for (const value of overlay.thumbnailBottomOverlayViewModel?.badges || []) {
      const badge = value.thumbnailBadgeViewModel;
      if (badge && typeof badge.text === 'string') result.push(badge.text.trim());
    }
  }
  return result;
}
function cleanTitle(value) {
  if (typeof value !== 'string' || value.length > 250 || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)) throw failure('card-title');
  const title = value.replace(/\s+/g, ' ').trim();
  if (!title || title.length > 250) throw failure('card-title');
  return title;
}
function parsePublicUI(html, channel) {
  if (!CHANNELS.some(c => c.channelId === channel?.channelId && c.handle === channel?.handle)) throw failure('unsupported-channel');
  const data = initialData(html), meta = data.metadata?.channelMetadataRenderer;
  if (meta?.externalId !== channel.channelId || meta.channelUrl !== canonical(channel)) throw failure('channel-identity');
  const tabs = (data.contents?.twoColumnBrowseResultsRenderer?.tabs || []).map(x => x.tabRenderer).filter(Boolean);
  const selected = tabs.filter(t => t.selected === true);
  const route = selected[0]?.endpoint?.commandMetadata?.webCommandMetadata?.url;
  const allowed = [`/channel/${channel.channelId}/streams`, `/@${channel.handle}/streams`];
  if (selected.length !== 1 || !allowed.some(x => x.startsWith('/@') ? x.toLowerCase() === String(route).toLowerCase() : x === route)) throw failure('streams-tab');
  const grid = selected[0].content?.richGridRenderer;
  if (!grid || !Array.isArray(grid.contents) || grid.contents.length > 100) throw failure('streams-grid');
  const rows = grid.contents.filter(x => x.richItemRenderer).map(x => x.richItemRenderer.content?.lockupViewModel);
  if (!rows.length || rows.some(x => !x)) throw failure('recognized-cards-missing');
  const seen = new Set();
  const cards = rows.map(card => {
    const id = card.contentId;
    const navigation = [...navigationIds(card.rendererContext?.commandContext?.onTap, 'watch')];
    const owners = [...navigationIds(card.metadata, 'owner')];
    if (card.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO' || !ID.test(id || '') || navigation.length !== 1 || navigation[0] !== id || seen.has(id) || owners.some(owner => owner !== channel.channelId)) throw failure('card-identity');
    seen.add(id);
    const title = cleanTitle(card.metadata?.lockupMetadataViewModel?.title?.content);
    const badges = thumbBadges(card);
    const live = badges.some(x => x === 'AO VIVO' || x === 'LIVE');
    const upcoming = badges.some(x => x === 'Em breve' || x === 'UPCOMING' || x === 'Upcoming');
    const archived = badges.some(x => /^\d{1,3}:\d{2}(?::\d{2})?$/.test(x));
    if ([live, upcoming, archived].filter(Boolean).length !== 1) throw failure('card-status-unknown');
    return { id, title, status: live ? 'live' : upcoming ? 'upcoming' : 'archived' };
  });
  const live = cards.filter(c => c.status === 'live');
  if (live.length > 1) throw failure('multiple-live-cards');
  if (!live.length && grid.contents.some(c => c.continuationItemRenderer)) throw failure('partial-grid-no-live');
  return {
    channelId: channel.channelId, channelUrl: publicChannelUrl(channel), status: live.length ? 'live' : 'offline',
    video: live.length ? { id: live[0].id, title: live[0].title, watchUrl: `https://www.youtube.com/watch?v=${live[0].id}`, thumbnailUrl: `https://i.ytimg.com/vi/${live[0].id}/hqdefault.jpg` } : null
  };
}
async function fetchChannel(channel, fetchImpl) {
  const response = await fetchImpl(canonical(channel) + '/streams?hl=pt-BR', {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CatimbaPublicLiveProbe/1.0)', 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.5' },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response?.ok) throw failure('http-error');
  let finalURL;
  try { finalURL = new URL(response.url); } catch { throw failure('source-origin'); }
  if (finalURL.protocol !== 'https:' || finalURL.hostname !== 'www.youtube.com' || finalURL.username || finalURL.password || finalURL.port) throw failure('source-origin');
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw failure('response-limit');
    chunks.push(chunk);
  }
  return parsePublicUI(Buffer.concat(chunks).toString('utf8'), channel);
}
function instant(now) {
  const ms = now();
  if (!Number.isFinite(ms)) throw failure('clock-invalid');
  return new Date(ms).toISOString();
}
async function collectSnapshot({ fetchImpl = fetch, now = () => Date.now() } = {}) {
  const channels = await Promise.all(CHANNELS.map(async channel => {
    let value;
    try { value = await fetchChannel(channel, fetchImpl); }
    catch { value = { channelId: channel.channelId, channelUrl: publicChannelUrl(channel), status: 'unknown', video: null }; }
    return { ...value, checkedAt: instant(now) };
  }));
  const snapshot = { version: 1, checkedAt: instant(now), channels };
  validateSnapshot(snapshot, { nowMs: Date.parse(snapshot.checkedAt) });
  return snapshot;
}
function exactKeys(value, keys) {
  return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join('|') === [...keys].sort().join('|');
}
function iso(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}
/* Syntax/identity/future-clock validation. Freshness is enforced by publisher/UI. */
function validateSnapshot(snapshot, { nowMs = Date.now() } = {}) {
  if (!Number.isFinite(nowMs) || !exactKeys(snapshot, ['version', 'checkedAt', 'channels']) || snapshot.version !== 1 || !iso(snapshot.checkedAt) || Date.parse(snapshot.checkedAt) > nowMs + 30000 || !Array.isArray(snapshot.channels) || snapshot.channels.length !== CHANNELS.length) throw failure('snapshot-invalid');
  const seen = new Set();
  for (const row of snapshot.channels) {
    const channel = CHANNELS.find(c => c.channelId === row?.channelId);
    if (!exactKeys(row, ['channelId', 'channelUrl', 'checkedAt', 'status', 'video']) || !channel || seen.has(row.channelId) || row.channelUrl !== publicChannelUrl(channel) || !iso(row.checkedAt) || Date.parse(row.checkedAt) > Date.parse(snapshot.checkedAt) || !['live', 'offline', 'unknown'].includes(row.status)) throw failure('channel-invalid');
    seen.add(row.channelId);
    if (row.status !== 'live') { if (row.video !== null) throw failure('inactive-video'); continue; }
    const video = row.video;
    if (!exactKeys(video, ['id', 'title', 'watchUrl', 'thumbnailUrl']) || !ID.test(video.id || '') || cleanTitle(video.title) !== video.title || video.watchUrl !== `https://www.youtube.com/watch?v=${video.id}` || video.thumbnailUrl !== `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`) throw failure('video-invalid');
  }
  return true;
}
async function main(args = process.argv.slice(2)) {
  if (args.length !== 2 || args[0] !== '--output' || typeof args[1] !== 'string' || !args[1].trim()) throw failure('explicit-output-required');
  const snapshot = await collectSnapshot();
  const target = path.resolve(args[1]), temporary = target + `.${process.pid}.${randomBytes(8).toString('hex')}.tmp`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  let created = false;
  try { fs.writeFileSync(temporary, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' }); created = true; fs.renameSync(temporary, target); created = false; }
  finally { if (created && fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  console.log(JSON.stringify({ checkedAt: snapshot.checkedAt, channels: snapshot.channels.map(c => ({ channelId: c.channelId, status: c.status })) }));
}
module.exports = { CHANNELS, MAX_BYTES, TIMEOUT_MS, initialData, thumbBadges, parsePublicUI, collectSnapshot, validateSnapshot, main };
if (require.main === module) main().catch(error => { console.error(error?.code === 'explicit-output-required' ? error.code : 'live-update-failed'); process.exitCode = 1; });
