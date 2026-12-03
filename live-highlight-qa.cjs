const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const dataPath = path.join(__dirname,'live-highlight-data.js'), uiPath = path.join(__dirname,'live-highlight.js');
  const dataText = fs.readFileSync(dataPath,'utf8'), uiText = fs.readFileSync(uiPath,'utf8');
  const uri = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  const dataUri = uri(dataText), data = await import(dataUri);
  const importPath = "'./live-highlight-data.js?v=20261203-live-automatico-1'";
  assert.equal(uiText.split(importPath).length,2,'one versioned data import');
  const {mountLiveHighlight} = await import(uri(uiText.replace(importPath,JSON.stringify(dataUri))));
  const {LIVE_CHANNELS,LIVE_LOCAL_URL,LIVE_REMOTE_URL,LIVE_TTL_MS,validateLiveSnapshot,mergeLiveSnapshots,selectLiveHighlight,createLiveHighlightLoader} = data;
  const T = Date.parse('2026-12-03T18:00:00.000Z'), iso = value => new Date(value).toISOString();
  const video = (id = 'ZxxKhpMh0AY',title = 'Resenha de hoje') => ({id,title,watchUrl:`https://www.youtube.com/watch?v=${id}`,thumbnailUrl:`https://i.ytimg.com/vi/${id}/hqdefault.jpg`});
  const snap = (status = 'live',at = T,other = 'offline') => ({version:1,checkedAt:iso(at),channels:LIVE_CHANNELS.map((row,index) => ({channelId:row.channelId,channelUrl:row.channelUrl,checkedAt:iso(at),status:index ? other : status,video:(index ? other : status) === 'live' ? video(index ? 'AbCdEfGhI_2' : undefined) : null}))});
  const copy = value => JSON.parse(JSON.stringify(value));
  const response = value => ({ok:true,headers:{get:() => null},text:async () => JSON.stringify(value)});
  const deferred = () => { let resolve,reject; const promise = new Promise((yes,no) => {resolve=yes;reject=no;}); return {promise,resolve,reject}; };
  const flush = async () => { for(let index=0;index<12;index++) await Promise.resolve(); };
  const tests = [];
  const test = (name,run) => tests.push({name,run});

  test('valid LIVE and immutable canonical channel order',() => {
    const raw = snap(); raw.channels.reverse(); const row = validateLiveSnapshot(raw,{now:T});
    assert.equal(row.channels[0].channelId,LIVE_CHANNELS[0].channelId); assert(Object.isFrozen(row.channels[0].video));
    assert.equal(selectLiveHighlight(row,{now:T}).name,'Resenha Esporte Mais');
  });
  test('two simultaneous LIVEs prioritize Resenha; Tiba alone is identified',() => {
    assert.equal(selectLiveHighlight(validateLiveSnapshot(snap('live',T,'live'),{now:T}),{now:T}).name,'Resenha Esporte Mais');
    assert.equal(selectLiveHighlight(validateLiveSnapshot(snap('offline',T,'live'),{now:T}),{now:T}).name,'TibaCast');
  });
  test('offline and unknown never advertise LIVE',() => {
    for(const state of ['offline','unknown']) assert.equal(selectLiveHighlight(validateLiveSnapshot(snap(state),{now:T}),{now:T}),null);
  });
  test('TTL is source time and expires at the exact boundary',() => {
    const row = validateLiveSnapshot(snap(),{now:T});
    assert(selectLiveHighlight(row,{now:T+LIVE_TTL_MS-1})); assert.equal(selectLiveHighlight(row,{now:T+LIVE_TTL_MS}),null);
  });
  test('fresh wrapper cannot renew an expired channel',() => {
    const raw = snap('live',T+LIVE_TTL_MS); raw.channels[0].checkedAt = iso(T);
    assert.equal(selectLiveHighlight(validateLiveSnapshot(raw,{now:T+LIVE_TTL_MS}),{now:T+LIVE_TTL_MS}),null);
  });
  test('future tolerance is bounded and clock rollback hides',() => {
    assert(validateLiveSnapshot(snap('live',T+30000),{now:T}));
    assert.throws(() => validateLiveSnapshot(snap('live',T+30001),{now:T}));
    assert.equal(selectLiveHighlight(validateLiveSnapshot(snap(),{now:T}),{now:T-30001}),null);
  });
  test('channel newer than wrapper and non-real calendar timestamps fail closed',() => {
    const raw = snap(); raw.channels[0].checkedAt=iso(T+1); assert.throws(() => validateLiveSnapshot(raw,{now:T}));
    raw.checkedAt='2026-02-30T12:00:00.000Z'; assert.throws(() => validateLiveSnapshot(raw,{now:T}));
  });
  test('wrong, duplicated, missing and divergent channel identities are rejected',() => {
    for(const change of [raw => raw.channels[0].channelId='UCfake',raw => raw.channels[1]=copy(raw.channels[0]),raw => raw.channels.pop(),raw => raw.channels[0].channelUrl='https://www.youtube.com/@fake']) {
      const raw=snap();change(raw);assert.throws(() => validateLiveSnapshot(raw,{now:T}));
    }
  });
  test('watch and thumbnail URL confusion is rejected',() => {
    for(const watchUrl of ['https://youtube.com/watch?v=ZxxKhpMh0AY','https://www.youtube.com/watch?v=ZxxKhpMh0AY&x=1','https://www.youtube.com/watch?v=ZxxKhpMh0AY#x','https://www.youtube.com.evil.test/watch?v=ZxxKhpMh0AY','javascript:alert(1)','https://user@www.youtube.com/watch?v=ZxxKhpMh0AY']) {
      const raw=snap();raw.channels[0].video.watchUrl=watchUrl;assert.throws(() => validateLiveSnapshot(raw,{now:T}));
    }
    const raw=snap();raw.channels[0].video.thumbnailUrl='https://i.ytimg.com/vi/AbCdEfGhI_2/hqdefault.jpg';assert.throws(() => validateLiveSnapshot(raw,{now:T}));
  });
  test('non-LIVE video payload and invalid titles are rejected',() => {
    const raw=snap('offline');raw.channels[0].video=video();assert.throws(() => validateLiveSnapshot(raw,{now:T}));
    for(const title of ['', 'a'.repeat(251), 'live\u0000bad']) {const row=snap();row.channels[0].video.title=title;assert.throws(() => validateLiveSnapshot(row,{now:T}));}
  });
  test('newer offline watermark beats delayed older LIVE',() => {
    const state=mergeLiveSnapshots(snap('offline',T+60000),snap('live',T),{now:T+60000});assert.equal(selectLiveHighlight(state,{now:T+60000}),null);
  });
  test('newer unknown beats prior LIVE without refreshing the other channel',() => {
    const old=snap('live',T,'live'), next=snap('unknown',T+60000);next.channels[1].checkedAt=iso(T-1);
    const state=mergeLiveSnapshots(old,next,{now:T+60000});assert.equal(state.channels[0].status,'unknown');assert.equal(selectLiveHighlight(state,{now:T+60000}).name,'TibaCast');
  });
  test('conflicting equal timestamp states fail closed in either response order',() => {
    for(const [a,b] of [['live','offline'],['offline','live'],['live','unknown'],['unknown','live']]) assert.equal(selectLiveHighlight(mergeLiveSnapshots(snap(a),snap(b),{now:T}),{now:T}),null);
    const next=snap();next.channels[0].video=video('AbCdEfGhI_2');assert.equal(selectLiveHighlight(mergeLiveSnapshots(snap(),next,{now:T}),{now:T}),null);
  });
  test('loader merges two out-of-order sources and only fixed public URLs',async () => {
    const requests=[],calls=[];const loader=createLiveHighlightLoader({now:() => T+60000,fetchImpl:(url,options) => {calls.push({url,options});const item=deferred();requests.push(item);return item.promise;}});
    const promise=loader.load();requests[1].resolve(response(snap('offline',T+60000)));await flush();
    assert.equal(loader.getSnapshot().channels[0].status,'offline');requests[0].resolve(response(snap('live',T)));await promise;
    assert.equal(selectLiveHighlight(loader.getSnapshot(),{now:T+60000}),null);assert.deepEqual(calls.map(row => row.url),[LIVE_LOCAL_URL,LIVE_REMOTE_URL]);
    for(const {options} of calls) {assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');}
  });
  test('network failure retains only still-fresh memory and never renews its TTL',async () => {
    let time=T,fail=false;const loader=createLiveHighlightLoader({now:() => time,fetchImpl:async () => {if(fail)throw Error('offline');return response(snap());}});
    await loader.load();fail=true;time+=60000;await loader.load();assert(selectLiveHighlight(loader.getSnapshot(),{now:time}));
    time=T+LIVE_TTL_MS;await loader.load();assert.equal(selectLiveHighlight(loader.getSnapshot(),{now:time}),null);assert.equal(loader.getSnapshot().channels[0].checkedAt,iso(T));
  });
  test('UTF-8 body cap is bytes, not character count',async () => {
    const raw=snap();raw.channels[0].video.title='ã'.repeat(100);
    const serialized=JSON.stringify(raw),cap=serialized.length+1;assert(Buffer.byteLength(serialized)>cap);
    const loader=createLiveHighlightLoader({now:() => T,maxBytes:cap,fetchImpl:async () => response(raw)});await loader.load();assert.equal(loader.getSnapshot(),null);
  });
  test('stream limit cancels at the first excess chunk',async () => {
    let read=0,canceled=0;const loader=createLiveHighlightLoader({now:() => T,maxBytes:32,fetchImpl:async () => ({ok:true,headers:{get:() => null},body:{getReader:() => ({read:async () => {read++;return {done:false,value:new Uint8Array(33)};},cancel:async () => {canceled++;},releaseLock(){}})}})});
    await loader.load();assert.equal(loader.getSnapshot(),null);assert.equal(read,2);assert.equal(canceled,2);
  });
  test('Content-Length rejects an oversized body before reading it',async () => {
    let reads=0;const loader=createLiveHighlightLoader({now:() => T,fetchImpl:async () => ({ok:true,headers:{get:() => '999999'},text:async () => {reads++;return '{}';}})});
    await loader.load();assert.equal(reads,0);assert.equal(loader.getSnapshot(),null);
  });
  test('timeout aborts both ignored network promises within the bounded request',async () => {
    const signals=[];const loader=createLiveHighlightLoader({now:() => T,timeoutMs:10,fetchImpl:async (_,options) => {signals.push(options.signal);return new Promise(() => {});}});
    await loader.load();assert.equal(signals.length,2);assert(signals.every(signal => signal.aborted));assert.equal(loader.getSnapshot(),null);
  });
  test('external cancellation fences late successful responses',async () => {
    const pending=[],controller=new AbortController();let updates=0;
    const loader=createLiveHighlightLoader({now:() => T,fetchImpl:() => {const item=deferred();pending.push(item);return item.promise;}});
    const promise=loader.load({signal:controller.signal,onUpdate:() => updates++});controller.abort();await promise;
    pending.forEach(item => item.resolve(response(snap())));await flush();assert.equal(loader.getSnapshot(),null);assert.equal(updates,0);
  });
  test('new request cancels previous epoch and prevents older state overwrite',async () => {
    const pending=[];const loader=createLiveHighlightLoader({now:() => T+60000,fetchImpl:() => {const item=deferred();pending.push(item);return item.promise;}});
    const first=loader.load(),second=loader.load();pending[2].resolve(response(snap('offline',T+60000)));pending[3].resolve(response(snap('offline',T+60000)));await second;await first;
    pending[0].resolve(response(snap()));pending[1].resolve(response(snap()));await flush();assert.equal(loader.getSnapshot().channels[0].status,'offline');
  });
  test('malformed JSON, non-200 and invalid policies do not produce LIVE',async () => {
    for(const fetchImpl of [async () => ({ok:false}),async () => ({ok:true,text:async () => '{',headers:{get:() => null}})]) {const loader=createLiveHighlightLoader({fetchImpl,now:() => T});await loader.load();assert.equal(loader.getSnapshot(),null);}
    assert.throws(() => createLiveHighlightLoader({timeoutMs:8001}));assert.throws(() => createLiveHighlightLoader({maxBytes:16385}));
  });

  class Clock {
    constructor(){this.now=T;this.next=1;this.timers=new Map();}
    setTimeout(run,delay){const id=this.next++;this.timers.set(id,{run,at:this.now+delay});return id;}
    clearTimeout(id){this.timers.delete(id);}
    async tick(ms){const end=this.now+ms;let count=0;while(true){const next=[...this.timers].sort((a,b) => a[1].at-b[1].at).find(([,row]) => row.at<=end);if(!next)break;if(++count>1000)throw Error('timer-loop');this.now=next[1].at;this.timers.delete(next[0]);next[1].run();await flush();}this.now=end;await flush();}
  }
  class Events {
    constructor(){this.listeners=new Map();}
    addEventListener(name,run){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(run);}
    removeEventListener(name,run){this.listeners.get(name)?.delete(run);}
    fire(name){for(const run of [...(this.listeners.get(name)||[])])run();}
    count(){return [...this.listeners.values()].reduce((sum,set) => sum+set.size,0);}
  }
  function fixture({snapshot=snap(),hidden=false,defer=false}={}) {
    const clock=new Clock(),view=new Events(),doc=new Events(),observers=[];
    view.setTimeout=clock.setTimeout.bind(clock);view.clearTimeout=clock.clearTimeout.bind(clock);
    view.MutationObserver=class {constructor(run){this.run=run;this.targets=[];this.disconnected=false;observers.push(this);}observe(target){this.targets.push(target);}disconnect(){this.disconnected=true;}};
    doc.defaultView=view;doc.hidden=false;const classes=new Set();doc.body={classList:{contains:name => classes.has(name)}};
    const node=() => ({hidden:true,textContent:'fixed initial',attrs:new Map(),setAttribute(name,value){this.attrs.set(name,String(value));},getAttribute(name){return this.attrs.has(name)?this.attrs.get(name):null;}});
    const current=node(),watch=node();let sectionHidden=hidden;
    const section={ownerDocument:doc,isConnected:true,get hidden(){return sectionHidden;},set hidden(value){sectionHidden=value;},getAttribute:name => name==='hidden'&&sectionHidden?'':null,querySelector:selector => selector==='[data-live-highlight-current]'?current:selector==='[data-live-highlight-watch]'?watch:null};
    let value=snapshot?validateLiveSnapshot(snapshot,{now:clock.now}):null,calls=0,cancels=0,pending=null,lastSignal;
    const loader={getSnapshot:() => value,cancel(){cancels++;},async load({signal,onUpdate}={}) {calls++;lastSignal=signal;if(defer){pending=deferred();const next=await pending.promise;value=next;onUpdate?.(next);}return value;}};
    const api=mountLiveHighlight(section,{loader,now:() => clock.now});
    return {api,section,current,watch,clock,view,doc,classes,observers,loader,get calls(){return calls;},get cancels(){return cancels;},get signal(){return lastSignal;},setSnapshot(next){value=validateLiveSnapshot(next,{now:clock.now});},resolve(next){pending.resolve(validateLiveSnapshot(next,{now:clock.now}));},mutation(){for(const item of observers)if(!item.disconnected)item.run();}};
  }
  test('DOM updates only transient nodes with inert text and secure link',async () => {
    const raw=snap();raw.channels[0].video.title='<img src=x onerror=alert(1)>';
    const f=fixture({snapshot:raw});await flush();assert.equal(f.current.hidden,false);assert.equal(f.watch.hidden,false);
    assert(f.current.textContent.includes('<img src=x onerror=alert(1)>'));assert.equal(f.watch.getAttribute('href'),video().watchUrl);assert.equal(f.watch.getAttribute('rel'),'noopener noreferrer');assert.equal(f.watch.getAttribute('target'),'_blank');
    assert.equal(f.section.hidden,false);assert.equal(f.section.querySelector('h2'),null);f.api.destroy();
  });
  test('DOM fresh offline/unknown hides both nodes without hiding invitation section',async () => {
    const f=fixture();await flush();for(const state of ['offline','unknown']) {f.setSnapshot(snap(state));await f.api.refresh();assert.equal(f.current.hidden,true);assert.equal(f.watch.hidden,true);assert.equal(f.section.hidden,false);}f.api.destroy();
  });
  test('DOM expiry hides LIVE without requiring a fetch or response',async () => {
    const f=fixture({defer:true});await flush();assert.equal(f.current.hidden,false);assert.equal(f.calls,1);
    await f.clock.tick(LIVE_TTL_MS);assert.equal(f.current.hidden,true);assert.equal(f.watch.hidden,true);assert.equal(f.calls,1);
    f.resolve(snap());await flush();assert.equal(f.current.hidden,true);f.api.destroy();
  });
  test('DOM polls every 60s visible, and pauses/returns with area visibility',async () => {
    const f=fixture();await flush();assert.equal(f.calls,1);await f.clock.tick(60000);assert.equal(f.calls,2);
    f.section.hidden=true;f.mutation();await f.clock.tick(120000);assert.equal(f.calls,2);assert.equal(f.current.hidden,true);
    f.section.hidden=false;f.mutation();await flush();assert.equal(f.calls,3);assert.equal(f.current.hidden,false);f.api.destroy();
  });
  test('DOM does not query in inactive area and focus return refreshes only when visible',async () => {
    const f=fixture({hidden:true});await flush();assert.equal(f.calls,0);f.view.fire('focus');await flush();assert.equal(f.calls,0);
    f.section.hidden=false;f.mutation();await flush();assert.equal(f.calls,1);f.view.fire('focus');await flush();assert.equal(f.calls,2);
    f.doc.hidden=true;f.doc.fire('visibilitychange');f.view.fire('focus');await flush();assert.equal(f.calls,2);f.api.destroy();
  });
  test('broadcast mode pauses and aborts in-flight request; late observer response stays hidden',async () => {
    const f=fixture({defer:true});await flush();assert.equal(f.calls,1);f.classes.add('is-broadcast');f.mutation();assert.equal(f.signal.aborted,true);
    f.resolve(snap());await flush();assert.equal(f.current.hidden,true);assert.equal(f.watch.hidden,true);await f.clock.tick(60000);assert.equal(f.calls,1);f.api.destroy();
  });
  test('destroy cancels, removes listeners/timers and fences late response',async () => {
    const f=fixture({defer:true});await flush();f.api.destroy();assert.equal(f.signal.aborted,true);assert.equal(f.view.count(),0);assert.equal(f.doc.count(),0);assert(f.observers.every(row => row.disconnected));assert.equal(f.clock.timers.size,0);
    f.resolve(snap());await flush();assert.equal(f.current.hidden,true);assert.equal(f.watch.hidden,true);assert.equal(f.clock.timers.size,0);
  });
  test('mount is idempotent and cleanup permits remount without duplicate subscriptions',async () => {
    const f=fixture();await flush();assert.equal(mountLiveHighlight(f.section,{loader:f.loader}),f.api);assert.equal(f.doc.count(),1);f.api.destroy();
    const next=mountLiveHighlight(f.section,{loader:f.loader,now:() => T});await flush();assert.equal(f.doc.count(),1);next.destroy();assert.equal(f.doc.count(),0);
  });

  let passed=0;
  for(const item of tests) {try {await item.run();passed++;console.log(`ok ${passed} - ${item.name}`);}catch(error){console.error(`not ok ${passed+1} - ${item.name}`);throw error;}}
  console.log(JSON.stringify({ok:true,passed,total:tests.length,scope:'public LIVE snapshot validation, network fencing and isolated DOM controller'}));
})().catch(error => {console.error(error);process.exitCode=1;});
