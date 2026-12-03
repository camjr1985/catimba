'use strict';
/* Anonymous public channel UI only. Never calls a YouTube internal API. */
const fs = require('node:fs');
const path = require('node:path');
const CHANNELS = [
  { channelId: 'UC1PWCYHFa-T7z7SuWGU8ENw', handle: 'ResenhaEsportesmais' },
  { channelId: 'UCx-W-a8cwn3ejV_BtELyABQ', handle: 'tibacast' }
];
const ID = /^[A-Za-z0-9_-]{11}$/;
function initialData(html) {
  const marker = /(?:var\s+)?ytInitialData\s*=\s*/g;
  if (!marker.exec(html) || html[marker.lastIndex] !== '{') throw Error('public-ui-missing');
  let depth = 0, quoted = false, escaped = false;
  const start = marker.lastIndex;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted) { if (escaped) escaped = false; else if (c === '\\') escaped = true; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
  throw Error('public-ui-invalid');
}
function watchIds(value, found = new Set()) {
  if (!value || typeof value !== 'object') return found;
  for (const [key, child] of Object.entries(value)) {
    if (key === 'watchEndpoint' && ID.test(child?.videoId || '')) found.add(child.videoId);
    if (child && typeof child === 'object') watchIds(child, found);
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
function parsePublicUI(html, channel) {
  const data = initialData(html), meta = data.metadata?.channelMetadataRenderer;
  const canonical = `https://www.youtube.com/channel/${channel.channelId}`;
  if (meta?.externalId !== channel.channelId || meta.channelUrl !== canonical) throw Error('channel-identity');
  const tabs = (data.contents?.twoColumnBrowseResultsRenderer?.tabs || []).map(x => x.tabRenderer).filter(Boolean);
  const selected = tabs.filter(t => t.selected === true);
  const route = selected[0]?.endpoint?.commandMetadata?.webCommandMetadata?.url;
  if (selected.length !== 1 || ![canonical.replace('https://www.youtube.com', '') + '/streams', `/@${channel.handle}/streams`].some(x => x.startsWith('/@') ? x.toLowerCase() === String(route).toLowerCase() : x === route)) throw Error('streams-tab');
  const grid = selected[0].content?.richGridRenderer;
  if (!grid || !Array.isArray(grid.contents)) throw Error('streams-grid');
  const rows = grid.contents.filter(x => x.richItemRenderer).map(x => x.richItemRenderer.content?.lockupViewModel);
  if (!rows.length || rows.some(x => !x)) throw Error('recognized-cards-missing');
  const cards = rows.map(card => {
    const id = card.contentId, title = card.metadata?.lockupMetadataViewModel?.title?.content;
    const navigationIds = [...watchIds(card.rendererContext?.commandContext?.onTap)];
    if (card.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO' || !ID.test(id || '') || navigationIds.length !== 1 || navigationIds[0] !== id || typeof title !== 'string' || !title.trim() || title.length > 500) throw Error('card-identity');
    const badges = thumbBadges(card);
    const live = badges.some(x => x === 'AO VIVO' || x === 'LIVE');
    const upcoming = badges.some(x => x === 'Em breve' || x === 'UPCOMING' || x === 'Upcoming');
    const archived = badges.some(x => /^\d{1,3}:\d{2}(?::\d{2})?$/.test(x));
    if ([live, upcoming, archived].filter(Boolean).length !== 1) throw Error('card-status-unknown');
    return { id, title: title.trim(), status: live ? 'live' : upcoming ? 'upcoming' : 'archived', badges };
  });
  const live = cards.filter(c => c.status === 'live');
  if (live.length > 1) throw Error('multiple-live-cards');
  return {
    channelId: channel.channelId, channelUrl: canonical + '/streams', status: live.length ? 'live' : 'offline',
    video: live.length ? { id: live[0].id, title: live[0].title, watchUrl: `https://www.youtube.com/watch?v=${live[0].id}`, thumbnailUrl: `https://i.ytimg.com/vi/${live[0].id}/hqdefault.jpg` } : null,
    proof: { identityMatches: true, selectedStreamsTab: true, cardCount: cards.length, liveCount: live.length,
      upcomingCount: cards.filter(c => c.status === 'upcoming').length, archivedCount: cards.filter(c => c.status === 'archived').length,
      liveBadges: live.map(c => ({ id: c.id, badges: c.badges })) }
  };
}
async function fetchChannel(channel) {
  const url = `https://www.youtube.com/channel/${channel.channelId}/streams?hl=pt-BR`;
  const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CatimbaPublicLiveProbe/1.0)', 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.5' }, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw Error('http-error');
  const finalURL = new URL(response.url);
  if (finalURL.protocol !== 'https:' || finalURL.hostname !== 'www.youtube.com') throw Error('source-origin');
  const chunks = []; let size = 0;
  for await (const chunk of response.body) { size += chunk.length; if (size > 8000000) throw Error('response-limit'); chunks.push(chunk); }
  const result = parsePublicUI(Buffer.concat(chunks).toString('utf8'), channel);
  return { ...result, checkedAt: new Date().toISOString() };
}
async function main() {
  const channels = await Promise.all(CHANNELS.map(async channel => {
    try { return await fetchChannel(channel); }
    catch (error) { const code = error?.cause?.code || error?.message; return { channelId: channel.channelId, status: 'unknown', checkedAt: new Date().toISOString(), error: /^[a-zA-Z0-9-]{1,60}$/.test(code || '') ? code : 'source-error' }; }
  }));
  const result = { version: 1, checkedAt: new Date().toISOString(), source: 'anonymous-public-streams-ui', channels };
  fs.mkdirSync('output', { recursive: true });
  fs.writeFileSync(path.resolve('output/live-source-proof.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
  if (channels.length !== 2 || channels.some(c => c.status === 'unknown')) process.exitCode = 1;
}
module.exports = { CHANNELS, initialData, thumbBadges, parsePublicUI, fetchChannel };
if (require.main === module) main().catch(() => { console.error('source-proof-failed'); process.exitCode = 1; });
