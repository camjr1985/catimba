export const LIVE_CHANNELS = Object.freeze([
  Object.freeze({channelId:'UC1PWCYHFa-T7z7SuWGU8ENw',channelUrl:'https://www.youtube.com/@ResenhaEsportesmais',name:'Resenha Esporte Mais'}),
  Object.freeze({channelId:'UCx-W-a8cwn3ejV_BtELyABQ',channelUrl:'https://www.youtube.com/@tibacast',name:'TibaCast'})
]);
export const LIVE_LOCAL_URL = './catimba-live-data.json';
export const LIVE_REMOTE_URL = 'https://raw.githubusercontent.com/camjr1985/catimba/codex/catimba-live-feed/catimba-live-data.json';
export const LIVE_TTL_MS = 480000;
export const LIVE_FUTURE_MS = 30000;
export const LIVE_MAX_BYTES = 16384;

function instant(value) {
  if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === (value.length === 20 ? value.replace('Z','.000Z') : value) ? parsed : null;
}
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function title(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 250 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value) ? value.trim() : null;
}

/** Validate into a small, immutable shape. No source label or URL reaches the UI unchecked. */
export function validateLiveSnapshot(value,{now = Date.now()} = {}) {
  const checked = instant(value?.checkedAt);
  if(!Number.isFinite(now) || !object(value) || value.version !== 1 || checked === null || checked > now + LIVE_FUTURE_MS || !Array.isArray(value.channels) || value.channels.length !== LIVE_CHANNELS.length) throw Error('invalid-live-snapshot');
  const seen = new Set(), rows = new Map();
  for(const row of value.channels) {
    const channel = LIVE_CHANNELS.find(item => item.channelId === row?.channelId), at = instant(row?.checkedAt);
    if(!object(row) || !channel || seen.has(channel.channelId) || row.channelUrl !== channel.channelUrl || at === null || at > checked || !['live','offline','unknown'].includes(row.status)) throw Error('invalid-live-channel');
    seen.add(channel.channelId);
    let video = null;
    if(row.status === 'live') {
      const item = row.video, text = title(item?.title);
      if(!object(item) || !/^[A-Za-z0-9_-]{11}$/.test(item.id) || !text || item.watchUrl !== `https://www.youtube.com/watch?v=${item.id}` || typeof item.thumbnailUrl !== 'string' || !new RegExp(`^https://i\\.ytimg\\.com/vi/${item.id}/(?:default|mqdefault|hqdefault|sddefault|maxresdefault)\\.jpg$`).test(item.thumbnailUrl)) throw Error('invalid-live-video');
      video = Object.freeze({id:item.id,title:text,watchUrl:item.watchUrl,thumbnailUrl:item.thumbnailUrl});
    } else if(row.video !== null) throw Error('invalid-live-video');
    rows.set(channel.channelId,Object.freeze({channelId:channel.channelId,channelUrl:channel.channelUrl,checkedAt:row.checkedAt,status:row.status,video}));
  }
  return Object.freeze({version:1,checkedAt:value.checkedAt,channels:Object.freeze(LIVE_CHANNELS.map(channel => rows.get(channel.channelId)))});
}

/** Preserve per-channel watermarks, including offline/unknown, across late source responses. */
export function mergeLiveSnapshots(current,incoming,{now = Date.now()} = {}) {
  const next = validateLiveSnapshot(incoming,{now});
  if(!current) return next;
  const prior = validateLiveSnapshot(current,{now});
  const rank = {live:0,unknown:1,offline:2};
  const channels = next.channels.map((row,index) => {
    const old = prior.channels[index], delta = Date.parse(row.checkedAt) - Date.parse(old.checkedAt);
    if(delta !== 0) return delta > 0 ? row : old;
    if(row.status !== old.status) return rank[row.status] > rank[old.status] ? row : old;
    if(row.status === 'live' && row.video.id !== old.video.id) return Object.freeze({...row,status:'unknown',video:null});
    return old;
  });
  return Object.freeze({version:1,checkedAt:Date.parse(next.checkedAt) > Date.parse(prior.checkedAt) ? next.checkedAt : prior.checkedAt,channels:Object.freeze(channels)});
}

/** Resenha has priority if both are live. Expired and unknown data never advertise a LIVE. */
export function selectLiveHighlight(snapshot,{now = Date.now()} = {}) {
  if(!snapshot || !Number.isFinite(now)) return null;
  for(const channel of LIVE_CHANNELS) {
    const row = snapshot.channels?.find(item => item.channelId === channel.channelId), at = instant(row?.checkedAt);
    if(row?.status === 'live' && row.video && at !== null && now - at < LIVE_TTL_MS && at <= now + LIVE_FUTURE_MS) return Object.freeze({...channel,checkedAt:row.checkedAt,expiresAt:at + LIVE_TTL_MS,video:row.video});
  }
  return null;
}

async function boundedText(response,signal,maxBytes) {
  const length = response.headers?.get?.('content-length');
  if(length && /^\d+$/.test(length) && Number(length) > maxBytes) throw Error('live-body-too-large');
  if(!response.body?.getReader) {
    const raw = await response.text();
    if(new TextEncoder().encode(raw).length > maxBytes) throw Error('live-body-too-large');
    return raw;
  }
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8',{fatal:true});
  let bytes = 0, text = '';
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort',abort,{once:true});
  try {
    while(true) {
      if(signal.aborted) throw Error('live-request-aborted');
      const chunk = await reader.read();
      if(chunk.done) break;
      if(!(chunk.value instanceof Uint8Array) || (bytes += chunk.value.byteLength) > maxBytes) throw Error('live-body-too-large');
      text += decoder.decode(chunk.value,{stream:true});
    }
    return text + decoder.decode();
  } catch(error) { void reader.cancel().catch(() => {}); throw error; }
  finally { signal.removeEventListener('abort',abort); reader.releaseLock?.(); }
}

/** Only the two fixed public files are read; memory state expires by source time, never fetch time. */
export function createLiveHighlightLoader({fetchImpl = globalThis.fetch,now = Date.now,timeoutMs = 8000,maxBytes = LIVE_MAX_BYTES,setTimer = globalThis.setTimeout,clearTimer = globalThis.clearTimeout} = {}) {
  if(typeof fetchImpl !== 'function' || typeof now !== 'function' || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 8000 || !Number.isInteger(maxBytes) || maxBytes < 1 || maxBytes > LIVE_MAX_BYTES || typeof setTimer !== 'function' || typeof clearTimer !== 'function') throw TypeError('Invalid live loader policy.');
  let snapshot = null, epoch = 0, active = null;
  async function read(url,outerSignal) {
    const controller = new AbortController(); let timer, abortReject;
    const aborted = new Promise((_,reject) => { abortReject = reject; });
    const abort = () => { controller.abort(); abortReject(Error('live-request-aborted')); };
    outerSignal.addEventListener('abort',abort,{once:true});
    if(outerSignal.aborted) abort();
    const timeout = new Promise((_,reject) => { timer = setTimer(() => { controller.abort(); reject(Error('live-request-timeout')); },timeoutMs); });
    try {
      return await Promise.race([(async () => {
        if(controller.signal.aborted) throw Error('live-request-aborted');
        const response = await fetchImpl(url,{signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
        if(!response?.ok) throw Error('live-request-unavailable');
        const raw = await boundedText(response,controller.signal,maxBytes);
        return validateLiveSnapshot(JSON.parse(raw),{now:Number(now())});
      })(),aborted,timeout]);
    } finally { clearTimer(timer); outerSignal.removeEventListener('abort',abort); controller.abort(); }
  }
  function cancel() { epoch++; active?.abort(); active = null; }
  async function load({signal,onUpdate} = {}) {
    cancel(); const token = epoch, controller = new AbortController(); active = controller;
    const abort = () => controller.abort();
    signal?.addEventListener('abort',abort,{once:true});
    if(signal?.aborted) controller.abort();
    try {
      if(controller.signal.aborted) return snapshot;
      await Promise.allSettled([LIVE_LOCAL_URL,LIVE_REMOTE_URL].map(async url => {
        const value = await read(url,controller.signal);
        if(controller.signal.aborted || token !== epoch) return;
        snapshot = mergeLiveSnapshots(snapshot,value,{now:Number(now())});
        if(typeof onUpdate === 'function') onUpdate(snapshot);
      }));
      return snapshot;
    } finally { signal?.removeEventListener('abort',abort); if(token === epoch) active = null; }
  }
  return Object.freeze({load,cancel,getSnapshot:() => snapshot});
}
