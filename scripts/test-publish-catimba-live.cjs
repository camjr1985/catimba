'use strict';
const assert = require('node:assert/strict');
const {refreshAndPublish,decode,blob} = require('./publish-catimba-live.cjs');
const T=Date.parse('2026-12-03T18:00:00.000Z'),BRANCH='codex/catimba-live-feed',FILE='catimba-live-data.json';
const MAIN='a'.repeat(40),HEAD='b'.repeat(40),TREE='c'.repeat(40),COMMIT='d'.repeat(40),NEW_TREE='e'.repeat(40),OTHER='f'.repeat(40);
const CHANNELS=[['UC1PWCYHFa-T7z7SuWGU8ENw','https://www.youtube.com/@ResenhaEsportesmais'],['UCx-W-a8cwn3ejV_BtELyABQ','https://www.youtube.com/@tibacast']];
const clone=x=>JSON.parse(JSON.stringify(x)),iso=x=>new Date(x).toISOString(),text=x=>JSON.stringify(x)+'\n';
function snapshot({at=T,status='live',other='offline'}={}) {return {version:1,checkedAt:iso(at),channels:CHANNELS.map(([channelId,channelUrl],index)=>({channelId,channelUrl,checkedAt:iso(at),status:index?other:status,video:(index?other:status)==='live'?{id:'ZxxKhpMh0AY',title:'Catimba de hoje',watchUrl:'https://www.youtube.com/watch?v=ZxxKhpMh0AY',thumbnailUrl:'https://i.ytimg.com/vi/ZxxKhpMh0AY/hqdefault.jpg'}:null}))};}
// Deliberately independent fake validator: this suite does not certify the collector or its parser.
function validateSnapshot(value) {
  assert.equal(value?.version,1);assert(Array.isArray(value.channels));assert.equal(value.channels.length,2);
  const root=Date.parse(value.checkedAt);assert.equal(new Date(root).toISOString(),value.checkedAt);
  const seen=new Set();for(const row of value.channels){const id=CHANNELS.find(pair=>pair[0]===row.channelId);assert(id);assert(!seen.has(row.channelId));seen.add(row.channelId);assert.equal(row.channelUrl,id[1]);
    const at=Date.parse(row.checkedAt);assert.equal(new Date(at).toISOString(),row.checkedAt);assert(at<=root);assert(['live','offline','unknown'].includes(row.status));
    if(row.status==='live'){assert.match(row.video?.id,/^[A-Za-z0-9_-]{11}$/);assert.equal(typeof row.video.title,'string');assert(row.video.title.trim().length>0&&row.video.title.length<=250);assert.equal(row.video.watchUrl,`https://www.youtube.com/watch?v=${row.video.id}`);assert.equal(row.video.thumbnailUrl,`https://i.ytimg.com/vi/${row.video.id}/hqdefault.jpg`);}
    else assert.equal(row.video,null);
  }return value;
}
function envelope(raw) {const bytes=Buffer.from(raw);return {type:'file',encoding:'base64',size:bytes.length,sha:blob(raw),content:bytes.toString('base64')};}
function http(status) {return Object.assign(Error('mock-http-'+status),{status});}
function rig(options={}) {
  const previous=options.previous||snapshot({at:T-60000}),next=options.next||snapshot();
  const initialText=options.oldText??text(previous),calls=[],infos=[],warnings=[],waits=[],contents=new Map([[HEAD,initialText],[MAIN,initialText]]),blobs=new Map([[blob(initialText),initialText]]),trees=new Map();
  let branchExists=options.exists!==false,branchHead=branchExists?HEAD:null,refCalls=0,collectCalls=0,postWriteReads=0,commitCalls=0;
  const state={get head(){return branchHead;},get exists(){return branchExists;},calls,infos,warnings,waits,get collectCalls(){return collectCalls;},trees};
  function record(name,args){calls.push({name,args:clone(args)});}
  const github={rest:{repos:{
    async get(args){record('repos.get',args);return {data:options.metadata??{private:false,default_branch:'main'}};},
    async getContent(args){record('repos.getContent',args);assert.equal(args.path,FILE);assert.equal(args.owner,'camjr1985');assert.equal(args.repo,'catimba');
      const raw=contents.get(args.ref);assert.equal(typeof raw,'string','reads use an immutable existing commit');
      let data=envelope(raw);if(args.ref===COMMIT&&options.badReadback)data=options.badReadback(data);if((args.ref===HEAD||args.ref===MAIN)&&options.badOldFile)data=options.badOldFile(data);return {data};}
  },git:{
    async getRef(args){record('git.getRef',args);assert.equal(args.ref,'heads/'+BRANCH);refCalls++;if(options.onRef)options.onRef({call:refCalls,state,setHead:value=>{branchExists=true;branchHead=value;}});if(options.refError)throw http(options.refError);if(!branchExists)throw http(404);let observed=branchHead;if(branchHead===COMMIT&&options.postWriteRefs){const sequence=options.postWriteRefs;observed=sequence[Math.min(postWriteReads++,sequence.length-1)];if(observed instanceof Error)throw observed;}return {data:{object:{sha:options.badHead||observed}}};},
    async getCommit(args){record('git.getCommit',args);const data={sha:args.commit_sha,tree:{sha:TREE}};return {data:options.badBaseline?options.badBaseline(data):data};},
    async createBlob(args){record('git.createBlob',args);assert.equal(args.encoding,'base64');const raw=Buffer.from(args.content,'base64').toString('utf8'),sha=blob(raw);blobs.set(sha,raw);return {data:{sha:options.badBlob||sha}};},
    async createTree(args){record('git.createTree',args);assert.equal(args.base_tree,TREE);const result={[FILE]:blob(initialText),'unrelated.txt':blob('untouched\n')};for(const item of args.tree)result[item.path]=item.sha;trees.set(NEW_TREE,result);return {data:{sha:options.badTree||NEW_TREE}};},
    async getTree(args){record('git.getTree',args);assert.equal(args.tree_sha,NEW_TREE);if(options.treeProofError)throw options.treeProofError;const result=trees.get(args.tree_sha);assert(result);let data={sha:args.tree_sha,truncated:false,tree:Object.entries(result).map(([path,sha])=>({path,mode:'100644',type:'blob',sha}))};if(options.badTreeProof)data=options.badTreeProof(data);return {data};},
    async createCommit(args){record('git.createCommit',args);const index=commitCalls++;if(options.commitErrors){const error=options.commitErrors[Math.min(index,options.commitErrors.length-1)];if(error)throw error;}const tree=trees.get(args.tree);assert(tree);contents.set(COMMIT,blobs.get(tree[FILE]));const data={sha:COMMIT,tree:{sha:args.tree},parents:args.parents.map(sha=>({sha}))};return {data:options.badCommit?options.badCommit(data):data};},
    async updateRef(args){record('git.updateRef',args);assert.equal(args.force,false);assert.equal(args.ref,'heads/'+BRANCH);if(options.updateConflict){branchHead=OTHER;throw http(422);}assert.equal(branchHead,HEAD,'a sibling commit cannot fast-forward over a concurrently published head');branchHead=args.sha;return {data:{object:{sha:branchHead}}};},
    async createRef(args){record('git.createRef',args);assert.equal(args.ref,'refs/heads/'+BRANCH);if(options.createConflict){branchExists=true;branchHead=OTHER;throw http(422);}assert.equal(branchExists,false);branchExists=true;branchHead=args.sha;return {data:{object:{sha:branchHead}}};}
  }}};
  const context={repo:{owner:'camjr1985',repo:'catimba'},ref:'refs/heads/main',sha:MAIN,...options.context};
  const core={info:value=>infos.push(value),warning:value=>warnings.push(value)};
  const run=async()=>{const old=Date.now;Date.now=()=>T;try{return await refreshAndPublish({github,context,core,validateSnapshot,sleep:async ms=>waits.push(ms),collectSnapshot:async()=>{collectCalls++;return clone(next);}});}finally{Date.now=old;}};
  return {...state,get head(){return branchHead;},get exists(){return branchExists;},get collectCalls(){return collectCalls;},run};
}
const tests=[];function test(name,run){tests.push({name,run});}
const names=rig=>rig.calls.map(call=>call.name),writes=rig=>rig.calls.filter(call=>/^git\.(create|update)/.test(call.name));

test('existing public main publishes one JSON delta with immutable H, parent and exact readback',async()=>{
  const r=rig(),result=await r.run();assert.equal(result.report.head,COMMIT);assert.equal(r.head,COMMIT);
  const tree=r.calls.find(row=>row.name==='git.createTree').args;assert.deepEqual(tree,{owner:'camjr1985',repo:'catimba',base_tree:TREE,tree:[{path:FILE,mode:'100644',type:'blob',sha:blob(text(result.snapshot))}]});
  assert.equal(r.trees.get(NEW_TREE)['unrelated.txt'],blob('untouched\n'));assert.equal(r.trees.get(NEW_TREE)[FILE],result.report.blob);
  assert.deepEqual(r.calls.find(row=>row.name==='git.createCommit').args.parents,[HEAD]);assert.equal(r.calls.find(row=>row.name==='git.updateRef').args.force,false);
  assert.deepEqual(r.calls.filter(row=>row.name==='repos.getContent').map(row=>row.args.ref),[HEAD,COMMIT]);assert.equal(r.infos.length,1);
});
test('first branch creation starts from context main SHA and never updates main',async()=>{
  const r=rig({exists:false});await r.run();assert.equal(r.head,COMMIT);assert.equal(names(r).filter(name=>name==='git.createRef').length,1);assert(!names(r).includes('git.updateRef'));
  assert.equal(r.calls.find(row=>row.name==='git.getCommit').args.commit_sha,MAIN);assert.deepEqual(r.calls.find(row=>row.name==='git.createCommit').args.parents,[MAIN]);
});
test('identical bytes are a readback-verified no-op without orphan objects',async()=>{
  const old=snapshot();const r=rig({previous:old,next:old});const result=await r.run();assert.equal(result.report.head,HEAD);assert.equal(writes(r).length,0);assert.equal(r.calls.filter(row=>row.name==='repos.getContent').length,2);
});
test('wrong repository, ref and source SHA fail before any API or collection',async()=>{
  for(const context of [{repo:{owner:'other',repo:'catimba'}},{repo:{owner:'camjr1985',repo:'other'}},{ref:'refs/heads/test'},{sha:'not-a-sha'}]){const r=rig({context});await assert.rejects(r.run,/unauthorized/);assert.equal(r.calls.length,0);assert.equal(r.collectCalls,0);}
});
test('public and default-main metadata are strict, including absent/null/string values',async()=>{
  for(const metadata of [{private:true,default_branch:'main'},{default_branch:'main'},{private:null,default_branch:'main'},{private:'false',default_branch:'main'},{private:false,default_branch:'master'}]){const r=rig({metadata});await assert.rejects(r.run,/requires-public-main/);assert.deepEqual(names(r),['repos.get']);assert.equal(r.collectCalls,0);}
});
test('authorization/network ref errors are not mistaken for first branch creation',async()=>{
  const r=rig({refError:403});await assert.rejects(r.run,/mock-http-403/);assert.equal(writes(r).length,0);assert.equal(r.collectCalls,0);
});
test('invalid H and baseline tree fail closed',async()=>{
  for(const options of [{badHead:'x'}, {badBaseline:data=>({...data,sha:OTHER})},{badBaseline:data=>({...data,tree:{sha:'bad'}})}]){const r=rig(options);await assert.rejects(r.run,/invalid-baseline/);assert.equal(writes(r).length,0);assert.equal(r.collectCalls,0);}
});
test('old file schema/bytes/hash validation precedes collection',async()=>{
  for(const badOldFile of [data=>({...data,sha:OTHER}),data=>({...data,size:data.size+1}),data=>({...data,content:'!!!!'}),data=>({...data,type:'dir'})]){const r=rig({badOldFile});await assert.rejects(r.run);assert.equal(writes(r).length,0);assert.equal(r.collectCalls,0);}
  const r=rig({oldText:'{}\n'});await assert.rejects(r.run);assert.equal(r.collectCalls,0);
});
test('decode bounds encoded allocation and strict canonical Base64',()=>{
  const valid=envelope('hello\n');assert.equal(decode(valid),'hello\n');assert.equal(decode({...valid,content:valid.content.match(/.{1,4}/g).join('\n')}),'hello\n');
  for(const value of [{...valid,content:' '.repeat(50000)},{...valid,content:'a'.repeat(22000)},{...valid,size:0},{...valid,size:16001},{...valid,content:'a==='}])assert.throws(()=>decode(value));
});
test('decode rejects invalid UTF-8 rather than re-hashing substituted characters',()=>{
  const bytes=Buffer.from([0xc3,0x28]);assert.throws(()=>decode({type:'file',encoding:'base64',size:bytes.length,sha:HEAD,content:bytes.toString('base64')}));
});
test('new schema/identity validation and non-LIVE video payload fail before mutations',async()=>{
  for(const mutate of [value=>value.version=2,value=>value.channels[1].channelId=value.channels[0].channelId,value=>{value.channels[0].status='unknown';},value=>value.channels[0].video.watchUrl='javascript:alert(1)']){const next=snapshot();mutate(next);const r=rig({next});await assert.rejects(r.run);assert.equal(writes(r).length,0);}
});
test('current collection window rejects stale wrapper and excessive future wrapper',async()=>{
  for(const at of [T-120001,T+30001]){const r=rig({previous:snapshot({at:T-200000}),next:snapshot({at})});await assert.rejects(r.run,/collection-not-current/);assert.equal(writes(r).length,0);}
});
test('per-channel monotonic clock rejects rollback despite fresh wrapper',async()=>{
  const next=snapshot();next.channels[0].checkedAt=iso(T-60001);const r=rig({next});await assert.rejects(r.run,/channel-clock-regression/);assert.equal(writes(r).length,0);
});
test('fresh unknown replaces previous LIVE with null video and an honest warning',async()=>{
  const r=rig({next:snapshot({status:'unknown'})}),result=await r.run();assert.equal(r.head,COMMIT);assert.equal(result.snapshot.channels[0].video,null);assert.equal(result.report.statuses[0].status,'unknown');assert.equal(result.report.statuses[0].videoId,null);assert.equal(r.warnings.length,1);
  const report=JSON.parse(r.infos[0]);assert.deepEqual(Object.keys(report).sort(),['blob','checkedAt','head','statuses']);assert.equal(JSON.stringify(report).includes('Catimba de hoje'),false);
});
test('feed moving before first mutation aborts rather than overwriting',async()=>{
  const r=rig({onRef:({call,setHead})=>{if(call===2)setHead(OTHER);}});await assert.rejects(r.run,/feed-changed-no-overwrite/);assert.equal(r.head,OTHER);assert.equal(writes(r).length,0);
});
test('feed moving after object creation leaves orphan objects but does not update ref',async()=>{
  const r=rig({onRef:({call,setHead})=>{if(call===3)setHead(OTHER);}});await assert.rejects(r.run,/feed-changed-no-overwrite/);assert.equal(r.head,OTHER);assert(names(r).includes('git.createCommit'));assert(!names(r).includes('git.updateRef'));
});
test('non-fast-forward race at update is propagated without force or retry',async()=>{
  const r=rig({updateConflict:true});await assert.rejects(r.run,/mock-http-422/);assert.equal(r.head,OTHER);assert.equal(names(r).filter(name=>name==='git.updateRef').length,1);assert.equal(r.infos.length,0);
});
test('branch appearing before create fails without overwriting it',async()=>{
  const r=rig({exists:false,onRef:({call,setHead})=>{if(call===3)setHead(OTHER);}});await assert.rejects(r.run,/feed-changed-no-overwrite/);assert.equal(r.head,OTHER);assert(!names(r).includes('git.createRef'));
});
test('createRef race is propagated, never retried as updateRef',async()=>{
  const r=rig({exists:false,createConflict:true});await assert.rejects(r.run,/mock-http-422/);assert.equal(r.head,OTHER);assert.equal(names(r).filter(name=>name==='git.createRef').length,1);assert(!names(r).includes('git.updateRef'));
});
test('server blob hash mismatch halts before creating tree/commit',async()=>{
  const r=rig({badBlob:OTHER});await assert.rejects(r.run,/created-blob-mismatch/);assert(!names(r).includes('git.createTree'));assert.equal(r.head,HEAD);
});
test('malformed tree SHA halts before creating commit',async()=>{
  const r=rig({badTree:'invalid'});await assert.rejects(r.run,/created-tree-invalid/);assert(!names(r).includes('git.createCommit'));assert.equal(r.head,HEAD);
});
test('server commit parent/tree mismatch halts before moving the ref',async()=>{
  for(const badCommit of [data=>({...data,tree:{sha:OTHER}}),data=>({...data,parents:[{sha:OTHER}]}),data=>({...data,parents:[]}),data=>({...data,sha:'bad'})]){const r=rig({badCommit});await assert.rejects(r.run,/created-commit-mismatch/);assert(!names(r).includes('git.updateRef'));assert.equal(r.head,HEAD);}
});
test('post-write ref mismatch is failure and does not falsely claim zero writes',async()=>{
  const r=rig({onRef:({call,setHead})=>{if(call===4)setHead(OTHER);}});await assert.rejects(r.run,/published-ref-mismatch/);assert(names(r).includes('git.updateRef'));assert.equal(r.infos.length,0);
});
test('post-write byte/hash/content readback mismatch remains visible failure',async()=>{
  const r=rig({badReadback:()=>envelope(text(snapshot({status:'offline'})))});await assert.rejects(r.run,/published-content-mismatch/);assert.equal(r.head,COMMIT);assert(names(r).includes('git.updateRef'));assert.equal(r.infos.length,0);
});
test('oversized candidate is not committed even when core shape is valid',async()=>{
  const next=snapshot();next.extra='x'.repeat(16000);const r=rig({next});await assert.rejects(r.run,/snapshot-too-large/);assert.equal(writes(r).length,0);
});
test('wrapper clock rollback is rejected even when all channel clocks advance',async()=>{
  const previous=snapshot({at:T+1000});for(const row of previous.channels)row.checkedAt=iso(T-2000);
  const next=snapshot({at:T});for(const row of next.channels)row.checkedAt=iso(T-1000);
  const r=rig({previous,next});await assert.rejects(r.run,/snapshot-clock-regression/);assert.equal(writes(r).length,0);
});

test('delayed post-write ref observations converge with one ref update and final immutable byte readback',async()=>{
  const r=rig({postWriteRefs:[HEAD,HEAD,COMMIT]}),result=await r.run();assert.equal(result.report.head,COMMIT);assert.equal(names(r).filter(x=>x==='git.updateRef').length,1);assert.equal(names(r).filter(x=>x==='git.createCommit').length,1);assert.deepEqual(r.waits,[1000,2000]);assert.deepEqual(r.calls.filter(x=>x.name==='repos.getContent').map(x=>x.args.ref),[HEAD,COMMIT]);assert.equal(r.infos.length,1);
});
test('a permanently stale read stays failed and never reports an unconfirmed successful publication',async()=>{
  const r=rig({postWriteRefs:[HEAD]});await assert.rejects(r.run,/published-ref-mismatch/);assert.equal(r.head,COMMIT);assert.equal(names(r).filter(x=>x==='git.updateRef').length,1);assert.equal(names(r).filter(x=>x==='git.createCommit').length,1);assert.deepEqual(r.waits,[1000,2000,4000,8000]);assert.deepEqual(r.calls.filter(x=>x.name==='repos.getContent').map(x=>x.args.ref),[HEAD]);assert.equal(r.infos.length,0);
});
test('post-write403 and429 preserve the error and never cause another ref write or immediate retry',async()=>{
  for(const status of [403,429]){const error=http(status),r=rig({postWriteRefs:[error,COMMIT]});await assert.rejects(r.run,e=>e===error);assert.equal(names(r).filter(x=>x==='git.updateRef').length,1);assert.deepEqual(r.waits,[]);assert.equal(r.infos.length,0);}
});
test('an exact tree availability422 allows one proven retry and only one ref update',async()=>{
  const error=Object.assign(new Error('Tree SHA does not exist'),{status:422}),r=rig({commitErrors:[error,null]});await r.run();assert.equal(names(r).filter(x=>x==='git.createCommit').length,2);assert.equal(names(r).filter(x=>x==='git.getTree').length,1);assert.equal(names(r).filter(x=>x==='git.updateRef').length,1);assert.deepEqual(r.waits,[1000]);assert.equal(r.infos.length,1);
});
test('mismatching tree proof halts before a second commit request or any ref update',async()=>{
  const error=Object.assign(new Error('Tree SHA does not exist'),{status:422}),r=rig({commitErrors:[error],badTreeProof:data=>({...data,sha:OTHER})});await assert.rejects(r.run,/publication-tree-proof-invalid/);assert.equal(names(r).filter(x=>x==='git.createCommit').length,1);assert(!names(r).includes('git.updateRef'));assert.equal(r.head,HEAD);assert.equal(r.infos.length,0);
});
test('a real baseline conflict during tree retry does not overwrite the concurrent head',async()=>{
  const error=Object.assign(new Error('Tree SHA does not exist'),{status:422}),r=rig({commitErrors:[error],onRef:({call,setHead})=>{if(call===3)setHead(OTHER);}});await assert.rejects(r.run,/feed-changed-no-overwrite/);assert.equal(r.head,OTHER);assert.equal(names(r).filter(x=>x==='git.createCommit').length,1);assert(!names(r).includes('git.getTree'));assert(!names(r).includes('git.updateRef'));assert.equal(r.infos.length,0);
});
test('persistent exact tree422 is bounded without any ref write',async()=>{
  const error=Object.assign(new Error('Tree SHA does not exist'),{status:422}),r=rig({commitErrors:[error]});await assert.rejects(r.run,e=>e===error);assert.equal(names(r).filter(x=>x==='git.createCommit').length,3);assert(!names(r).includes('git.updateRef'));assert.deepEqual(r.waits,[1000,2000]);assert.equal(r.head,HEAD);assert.equal(r.infos.length,0);
});
test('authorization failure while proving tree availability is not retried',async()=>{
  const error=Object.assign(new Error('Tree SHA does not exist'),{status:422}),blocked=http(403),r=rig({commitErrors:[error],treeProofError:blocked});await assert.rejects(r.run,e=>e===blocked);assert.equal(names(r).filter(x=>x==='git.createCommit').length,1);assert.equal(names(r).filter(x=>x==='git.getTree').length,1);assert(!names(r).includes('git.updateRef'));assert.deepEqual(r.waits,[1000]);
});

(async()=>{let passed=0;for(const item of tests){try{await item.run();passed++;console.log(`ok ${passed} - ${item.name}`);}catch(error){console.error(`not ok ${passed+1} - ${item.name}`);throw error;}}console.log(JSON.stringify({ok:true,passed,total:tests.length,scope:'publisher only; strict injected snapshot fake and stateful GitHub API mocks; no collector/network certification'}));})().catch(error=>{console.error(error);process.exitCode=1;});
