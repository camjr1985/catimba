'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const m = require('./update-catimba-live.cjs');
const NOW = Date.parse('2026-12-03T22:20:00.000Z');
const C = [
  { channelId: 'UC1PWCYHFa-T7z7SuWGU8ENw', handle: 'ResenhaEsportesmais' },
  { channelId: 'UCx-W-a8cwn3ejV_BtELyABQ', handle: 'tibacast' }
];
const IDS = ['ZxxKhpMh0AY', 'YA1kMetEtTQ'];
function card(id = IDS[0], badge = 'AO VIVO', title = 'Debate dos apresentadores') {
  return { richItemRenderer: { content: { lockupViewModel: {
    contentId: id, contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
    contentImage: { thumbnailViewModel: { overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: badge } }] } }] } },
    metadata: { lockupMetadataViewModel: { title: { content: title } } },
    rendererContext: { commandContext: { onTap: { innertubeCommand: { watchEndpoint: { videoId: id } } } } }
  } } } };
}
function data(channel = C[0], cards = [card()], continuation = false) {
  return {
    metadata: { channelMetadataRenderer: { externalId: channel.channelId, channelUrl: `https://www.youtube.com/channel/${channel.channelId}` } },
    contents: { twoColumnBrowseResultsRenderer: { tabs: [
      { tabRenderer: { title: 'Início', selected: false, content: { richGridRenderer: { contents: [card('abcdefghijk')] } } } },
      { tabRenderer: { title: 'Ao vivo', selected: true, endpoint: { commandMetadata: { webCommandMetadata: { url: `/@${channel.handle}/streams` } } }, content: { richGridRenderer: { contents: [...cards, ...(continuation ? [{ continuationItemRenderer: {} }] : [])] } } } }
    ] } }
  };
}
const html = value => '<html><script>var ytInitialData = ' + JSON.stringify(value) + ';</script></html>';
const lockup = value => value.richItemRenderer.content.lockupViewModel;
function response(channel, value) {
  const res = new Response(typeof value === 'string' ? value : html(value), { status: 200 });
  Object.defineProperty(res, 'url', { value: `https://www.youtube.com/channel/${channel.channelId}/streams?hl=pt-BR`, configurable: true });
  return res;
}
function fakeFetch(make) {
  return async url => { const index = C.findIndex(c => url.includes(c.channelId)); assert.notEqual(index, -1); return make(C[index], index); };
}
const collect = fetchImpl => m.collectSnapshot({ fetchImpl, now: () => NOW });
function sampleSnapshot() {
  return { version: 1, checkedAt: new Date(NOW).toISOString(), channels: C.map((c, i) => ({
    channelId: c.channelId, channelUrl: `https://www.youtube.com/@${c.handle}`, checkedAt: new Date(NOW).toISOString(), status: 'live',
    video: { id: IDS[i], title: 'Resenha ao vivo', watchUrl: `https://www.youtube.com/watch?v=${IDS[i]}`, thumbnailUrl: `https://i.ytimg.com/vi/${IDS[i]}/hqdefault.jpg` }
  })) };
}
test('public badge in the selected channel streams grid authorizes live', () => {
  const p = m.parsePublicUI(html(data()), C[0]);
  assert.equal(p.status, 'live'); assert.equal(p.video.id, IDS[0]);
});
test('upcoming title saying AO VIVO never authorizes live', () => {
  assert.equal(m.parsePublicUI(html(data(C[0], [card(IDS[0], 'Em breve', 'AO VIVO hoje')])), C[0]).status, 'offline');
});
test('archived title saying LIVE never authorizes live', () => {
  assert.equal(m.parsePublicUI(html(data(C[0], [card(IDS[0], '1:20:04', 'LIVE agora')])), C[0]).status, 'offline');
});
test('LIVE English thumbnail badge is recognized', () => {
  assert.equal(m.parsePublicUI(html(data(C[0], [card(IDS[0], 'LIVE')])), C[0]).status, 'live');
});
test('live result is supported even when an archive continuation exists', () => {
  assert.equal(m.parsePublicUI(html(data(C[0], [card()], true)), C[0]).status, 'live');
});
test('truncated archive/upcoming grid cannot prove offline', () => {
  assert.throws(() => m.parsePublicUI(html(data(C[0], [card(IDS[0], '3:12')], true)), C[0]));
});
test('foreign channel metadata is rejected', () => {
  const d = data(); d.metadata.channelMetadataRenderer.externalId = C[1].channelId;
  assert.throws(() => m.parsePublicUI(html(d), C[0]));
});
test('foreign channel canonical is rejected', () => {
  const d = data(); d.metadata.channelMetadataRenderer.channelUrl = `https://www.youtube.com/channel/${C[1].channelId}`;
  assert.throws(() => m.parsePublicUI(html(d), C[0]));
});
test('a same-named foreign streams route is rejected', () => {
  const d = data(); d.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.endpoint.commandMetadata.webCommandMetadata.url = '/@other/streams';
  assert.throws(() => m.parsePublicUI(html(d), C[0]));
});
test('two selected tabs are rejected', () => {
  const d = data(); d.contents.twoColumnBrowseResultsRenderer.tabs[0].tabRenderer.selected = true;
  assert.throws(() => m.parsePublicUI(html(d), C[0]));
});
test('public badge outside selected grid cannot activate archived cards', () => {
  const d = data(C[0], [card(IDS[0], '3:12')]); d.recommendations = { richGridRenderer: { contents: [card()] } };
  assert.equal(m.parsePublicUI(html(d), C[0]).status, 'offline');
});
test('nested recommendation inside a shelf is ignored', () => {
  const d = data(C[0], [card(IDS[0], '3:12')]);
  d.contents.twoColumnBrowseResultsRenderer.tabs[1].tabRenderer.content.richGridRenderer.contents.push({ shelfRenderer: { contents: [card()] } });
  assert.equal(m.parsePublicUI(html(d), C[0]).status, 'offline');
});
test('title or hover overlay text does not replace the thumbnail badge', () => {
  const c = card(IDS[0], '3:12', 'AO VIVO');
  lockup(c).contentImage.thumbnailViewModel.overlays.push({ thumbnailHoverOverlayToggleActionsViewModel: { text: 'AO VIVO' } });
  assert.equal(m.parsePublicUI(html(data(C[0], [c])), C[0]).status, 'offline');
});
test('an unrecognized thumbnail badge fails closed', () => {
  assert.throws(() => m.parsePublicUI(html(data(C[0], [card(IDS[0], 'Começa hoje')])), C[0]));
});
test('missing thumbnail metadata fails closed', () => {
  const c = card(); delete lockup(c).contentImage;
  assert.throws(() => m.parsePublicUI(html(data(C[0], [c])), C[0]));
});
test('mismatched click target fails closed', () => {
  const c = card(); lockup(c).rendererContext.commandContext.onTap.innertubeCommand.watchEndpoint.videoId = IDS[1];
  assert.throws(() => m.parsePublicUI(html(data(C[0], [c])), C[0]));
});
test('an explicit foreign owner in public card metadata fails closed', () => {
  const c = card(); lockup(c).metadata.owner = { browseEndpoint: { browseId: C[1].channelId } };
  assert.throws(() => m.parsePublicUI(html(data(C[0], [c])), C[0]));
});
test('duplicate card identity fails closed', () => {
  assert.throws(() => m.parsePublicUI(html(data(C[0], [card(), card()])), C[0]));
});
test('multiple live cards fail closed rather than choose by title', () => {
  assert.throws(() => m.parsePublicUI(html(data(C[0], [card(), card(IDS[1])])), C[0]));
});
test('no grid cards is unknown, never offline', () => {
  assert.throws(() => m.parsePublicUI(html(data(C[0], [])), C[0]));
});
test('empty shell or malformed JSON is unknown', () => {
  for (const value of ['<html></html>', '<script>var ytInitialData = {bad};</script>']) assert.throws(() => m.parsePublicUI(value, C[0]));
});
test('both channels are independently collected and final wrapper clock follows rows', async () => {
  let time = NOW;
  const s = await m.collectSnapshot({ fetchImpl: fakeFetch((c, i) => response(c, data(c, [card(IDS[i])]))), now: () => time++ });
  assert.deepEqual(s.channels.map(c => c.status), ['live', 'live']);
  assert.ok(s.channels.every(c => Date.parse(c.checkedAt) <= Date.parse(s.checkedAt)));
  assert.equal(m.validateSnapshot(s, { nowMs: NOW + 100 }), true);
});
test('network failure is unknown and never reuses a previous live', async () => {
  const s = await collect(fakeFetch((c, i) => { if (i === 0) throw Object.assign(Error('private@example.com secret'), { cause: { code: 'EACCES' } }); return response(c, data(c, [card(IDS[i])])); }));
  assert.equal(s.channels[0].status, 'unknown'); assert.equal(s.channels[0].video, null); assert.equal(s.channels[1].status, 'live');
  assert.equal(JSON.stringify(s).includes('private@example.com'), false);
});
test('HTTP error publishes unknown, not offline', async () => {
  const s = await collect(async () => new Response('fail', { status: 503 }));
  assert.deepEqual(s.channels.map(c => [c.status, c.video]), [['unknown', null], ['unknown', null]]);
});
test('an oversized response publishes unknown without parsing its contents', async () => {
  const s = await collect(fakeFetch(c => response(c, 'x'.repeat(m.MAX_BYTES + 1))));
  assert.ok(s.channels.every(c => c.status === 'unknown' && c.video === null));
});
test('foreign redirect origin publishes unknown', async () => {
  const s = await collect(fakeFetch(c => { const r = response(c, data(c)); Object.defineProperty(r, 'url', { value: 'https://other.invalid/', configurable: true }); return r; }));
  assert.ok(s.channels.every(c => c.status === 'unknown'));
});
test('syntax validator accepts old baseline without reviving it', () => {
  const s = sampleSnapshot(); s.checkedAt = s.channels[0].checkedAt = s.channels[1].checkedAt = '2026-11-01T10:00:00.000Z';
  assert.equal(m.validateSnapshot(s, { nowMs: NOW }), true);
});
test('syntax validator rejects a row newer than its wrapper', () => {
  const s = sampleSnapshot(); s.channels[0].checkedAt = new Date(NOW + 1).toISOString();
  assert.throws(() => m.validateSnapshot(s, { nowMs: NOW }));
});
test('syntax validator rejects excessive future dates', () => {
  const s = sampleSnapshot(); s.checkedAt = s.channels[0].checkedAt = s.channels[1].checkedAt = new Date(NOW + 30001).toISOString();
  assert.throws(() => m.validateSnapshot(s, { nowMs: NOW }));
});
test('syntax validator requires exact channels, shape and URLs', () => {
  const edits = [
    s => { s.channels.pop(); },
    s => { s.channels[1].channelId = C[0].channelId; },
    s => { s.channels[0].channelUrl += '?x=1'; },
    s => { s.channels[0].video.watchUrl += '&other=1'; },
    s => { s.channels[0].video.thumbnailUrl = 'https://other.invalid/photo.jpg'; },
    s => { s.channels[0].email = 'private@example.com'; },
    s => { s.channels[0].video.claims = 'secret'; },
    s => { s.version = 2; }
  ];
  for (const edit of edits) { const s = sampleSnapshot(); edit(s); assert.throws(() => m.validateSnapshot(s, { nowMs: NOW })); }
});
test('offline and unknown snapshots always require null video', () => {
  for (const status of ['offline', 'unknown']) {
    const s = sampleSnapshot(); s.channels[0].status = status;
    assert.throws(() => m.validateSnapshot(s, { nowMs: NOW })); s.channels[0].video = null;
    assert.equal(m.validateSnapshot(s, { nowMs: NOW }), true);
  }
});
test('timestamps require canonical UTC ISO and titles have bounded plain text', () => {
  const edits = [s => { s.checkedAt = '2026-12-03'; }, s => { s.channels[0].video.title = ''; }, s => { s.channels[0].video.title = 'x'.repeat(251); }, s => { s.channels[0].video.id = 'bad'; }];
  for (const edit of edits) { const s = sampleSnapshot(); edit(s); assert.throws(() => m.validateSnapshot(s, { nowMs: NOW })); }
});
test('CLI requires explicit output and never silently writes a root seed', async () => {
  await assert.rejects(m.main([]), { code: 'explicit-output-required' });
  await assert.rejects(m.main(['--output']), { code: 'explicit-output-required' });
});
test('unsupported length, control and Bidi titles become unknown without truncating', async () => {
  for (const title of ['x'.repeat(251), 'Live\nsecret', 'Live\tsecret', 'Live\u007fsecret', 'Live\u202esecret', 'Live\u2066secret']) {
    const snapshot = await collect(fakeFetch((c, i) => response(c, data(c, [card(IDS[i], 'AO VIVO', title)]))));
    assert.ok(snapshot.channels.every(c => c.status === 'unknown' && c.video === null));
  }
});
test('actual frozen UI validator accepts all generated live/offline/unknown snapshots', async () => {
  const uiPath = process.env.CATIMBA_LIVE_UI_MODULE || path.resolve(__dirname, '..', 'live-highlight-data.js');
  const ui = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(uiPath, 'utf8')).toString('base64'));
  for (const status of ['live', 'offline', 'unknown']) {
    const snapshot = await collect(fakeFetch((c, i) => {
      if (status === 'unknown') throw Error('network-error');
      return response(c, data(c, [card(IDS[i], status === 'live' ? 'AO VIVO' : '12:30')]));
    }));
    assert.equal(m.validateSnapshot(snapshot, { nowMs: NOW }), true);
    const accepted = ui.validateLiveSnapshot(snapshot, { now: NOW });
    assert.deepEqual(accepted, snapshot);
  }
});
