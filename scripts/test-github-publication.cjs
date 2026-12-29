'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {READ_BACKOFF_MS,MAX_TREE_COMMIT_ATTEMPTS,confirmPublishedRef,createCommitAfterTreeCheck}=require('./github-publication.cjs');
const H='1'.repeat(40),C='2'.repeat(40),OTHER='3'.repeat(40),TREE='4'.repeat(40),BLOB='5'.repeat(40);
const repo=()=>({owner:'camjr1985',repo:'catimba'});
const clone=x=>JSON.parse(JSON.stringify(x));
const http=(status,message='mock HTTP '+status)=>Object.assign(new Error(message),{status,response:{data:{message},headers:{'retry-after':'60','x-ratelimit-remaining':'0'}}});
const unavailable=()=>http(422,'Tree SHA does not exist');
function refRig(sequence,extra={}){
  const reads=[],waits=[];let index=0;
  const github={rest:{git:{getRef:async args=>{reads.push(clone(args));const next=sequence[Math.min(index++,sequence.length-1)];if(next instanceof Error)throw next;return {data:{object:{sha:next}}};}}}};
  const options={github,repo:repo(),branch:'codex/news-feed',expectedSha:C,previousSha:H,sleep:async ms=>waits.push(ms),...extra};
  return{reads,waits,options,run:()=>confirmPublishedRef(options)};
}
function treeRig({commits=[{data:{sha:C}}],trees,assertions=[],sleepHook}={}){
  const calls=[],waits=[];let commitIndex=0,treeIndex=0,assertIndex=0;
  const proof={data:{sha:TREE,truncated:false,tree:[{path:'catimba-live-data.json',mode:'100644',type:'blob',sha:BLOB},{path:'unrelated.txt',mode:'100644',type:'blob',sha:OTHER}]}};
  const treeSequence=trees||[proof];
  const github={rest:{git:{
    createCommit:async args=>{calls.push(['commit',clone(args)]);const value=commits[Math.min(commitIndex++,commits.length-1)];if(value instanceof Error)throw value;return value;},
    getTree:async args=>{calls.push(['tree',clone(args)]);const value=treeSequence[Math.min(treeIndex++,treeSequence.length-1)];if(value instanceof Error)throw value;return value;}
  }}};
  const options={github,repo:repo(),branch:'codex/catimba-live-feed',params:{...repo(),message:'Conferir transmissões ao vivo do Catimba, sem IA',tree:TREE,parents:[H]},expectedEntry:{path:'catimba-live-data.json',mode:'100644',type:'blob',sha:BLOB},assertBaselineHead:async()=>{calls.push(['baseline']);const value=assertions[assertIndex++];if(value instanceof Error)throw value;},sleep:async ms=>{waits.push(ms);if(sleepHook)await sleepHook(ms);}};
  return{calls,waits,options,proof,run:()=>createCommitAfterTreeCheck(options)};
}

test('confirmation accepts only a matching GET, without any write or delay',async()=>{
  const r=refRig([C]),result=await r.run();assert.deepEqual(result,{sha:C,attempts:1,waitedMs:0});assert.equal(r.reads.length,1);assert.deepEqual(r.waits,[]);
  assert.deepEqual(r.reads[0],{...repo(),ref:'heads/codex/news-feed',headers:{'cache-control':'no-cache'}});
});
test('confirmation converges from the original H using read-only bounded backoff',async()=>{
  const r=refRig([H,H,C]);assert.deepEqual(await r.run(),{sha:C,attempts:3,waitedMs:3000});assert.deepEqual(r.waits,[1000,2000]);assert.equal(r.reads.length,3);
});
test('the fifth and final matching observation can succeed after exactly15seconds',async()=>{
  const r=refRig([H,H,H,H,C]);assert.deepEqual(await r.run(),{sha:C,attempts:5,waitedMs:15000});assert.deepEqual(r.waits,[1000,2000,4000,8000]);
});
test('permanently stale H remains failure after five reads, never success from PATCH response',async()=>{
  const r=refRig([H]);await assert.rejects(r.run,error=>error.code==='published-ref-mismatch'&&error.attempts===5&&error.waitedMs===15000);assert.equal(r.reads.length,5);assert.deepEqual(r.waits,[1000,2000,4000,8000]);
});
test('a different valid sibling SHA is a real conflict and fails immediately',async()=>{
  const r=refRig([OTHER,C]);await assert.rejects(r.run,/published-ref-mismatch/);assert.equal(r.reads.length,1);assert.deepEqual(r.waits,[]);
});
test('a sibling observed after initial lag stops immediately instead of waiting for a later matching read',async()=>{
  const r=refRig([H,OTHER,C]);await assert.rejects(r.run,/published-ref-mismatch/);assert.equal(r.reads.length,2);assert.deepEqual(r.waits,[1000]);
});
test('a malformed or absent SHA is never treated as propagation lag',async()=>{
  for(const actual of ['bad',null,undefined]){const r=refRig([actual,C]);await assert.rejects(r.run,/published-ref-invalid/);assert.equal(r.reads.length,1);assert.deepEqual(r.waits,[]);}
});
test('a newly created branch can become visible after404 without repeating creation',async()=>{
  const r=refRig([http(404),http(404),C],{previousSha:null,branch:'codex/catimba-live-feed'});assert.deepEqual(await r.run(),{sha:C,attempts:3,waitedMs:3000});assert.equal(r.reads.length,3);
});
test('permanent404 remains a visible bounded failure',async()=>{
  const r=refRig([http(404)],{previousSha:null});await assert.rejects(r.run,e=>e.code==='published-ref-unavailable'&&e.attempts===5&&e.status===404);assert.equal(r.reads.length,5);
});
test('authorization and throttling responses preserve their error and receive no retry',async()=>{
  for(const status of [401,403,429]){const error=http(status),r=refRig([error,C]);await assert.rejects(r.run,e=>e===error);assert.equal(r.reads.length,1);assert.deepEqual(r.waits,[]);}
});
test('403/429 after a stale read stop the remaining backoff without another request',async()=>{
  for(const status of [403,429]){const error=http(status),r=refRig([H,error,C]);await assert.rejects(r.run,e=>e===error);assert.equal(r.reads.length,2);assert.deepEqual(r.waits,[1000]);}
});
test('other server or ambiguous network errors are not classified as stale reads',async()=>{
  for(const error of [http(500),http(503),Object.assign(new Error('reset'),{code:'ECONNRESET'})]){const r=refRig([error,C]);await assert.rejects(r.run,e=>e===error);assert.equal(r.reads.length,1);assert.deepEqual(r.waits,[]);}
});
test('invalid confirmation arguments fail before API calls or waiting',async()=>{
  for(const extra of [{repo:{owner:'',repo:'catimba'}},{branch:'main'},{expectedSha:'bad'},{previousSha:'bad'},{sleep:null}]){const r=refRig([C],extra);await assert.rejects(r.run,/invalid-/);assert.equal(r.reads.length,0);assert.deepEqual(r.waits,[]);}
});
test('a failed sleeper cannot release another API read',async()=>{
  const error=new Error('cancelled wait'),r=refRig([H,C],{sleep:async()=>{throw error;}});await assert.rejects(r.run,e=>e===error);assert.equal(r.reads.length,1);
});
test('the repository cannot be changed while confirmation is waiting',async()=>{
  const r=refRig([H,C]);r.options.sleep=async()=>{r.options.repo.owner='other';};await r.run();assert(r.reads.every(x=>x.owner==='camjr1985'));
});
test('the backoff and tree commit limits are fixed immutable module values',()=>{
  assert.deepEqual(READ_BACKOFF_MS,[1000,2000,4000,8000]);assert.equal(MAX_TREE_COMMIT_ATTEMPTS,3);assert.throws(()=>READ_BACKOFF_MS.push(1));
});
test('a normal commit creation is one request without extra reads, waits or guards',async()=>{
  const value={data:{sha:C}},r=treeRig({commits:[value]});assert.equal(await r.run(),value);assert.deepEqual(r.calls.map(x=>x[0]),['commit']);assert.deepEqual(r.waits,[]);
});
test('the exact rejected tree422 is retried only after proof and two baseline checks',async()=>{
  const r=treeRig({commits:[unavailable(),{data:{sha:C}}]});await r.run();assert.deepEqual(r.calls.map(x=>x[0]),['commit','baseline','tree','baseline','commit']);assert.deepEqual(r.waits,[1000]);assert.deepEqual(r.calls[0][1],r.calls[4][1]);
  assert.deepEqual(r.calls[2][1],{...repo(),tree_sha:TREE,headers:{'cache-control':'no-cache'}});
});
test('the observed Octokit docs suffix is recognized, unrelated422 is not',async()=>{
  const observed=http(422,'Tree SHA does not exist - https://docs.github.com/rest/git/commits#create-a-commit');const r=treeRig({commits:[observed,{data:{sha:C}}]});await r.run();assert.equal(r.calls.filter(x=>x[0]==='commit').length,2);
  for(const message of ['Validation Failed','Tree SHA does not exist elsewhere','Tree SHA does not exist: invalid parent']){const error=http(422,message),x=treeRig({commits:[error]});await assert.rejects(x.run,e=>e===error);assert.equal(x.calls.length,1);assert.deepEqual(x.waits,[]);}
});
test('403/429 and ambiguous createCommit errors are never repeated',async()=>{
  for(const error of [http(403),http(429),http(503),Object.assign(new Error('reset'),{code:'ECONNRESET'})]){const r=treeRig({commits:[error]});await assert.rejects(r.run,e=>e===error);assert.equal(r.calls.length,1);assert.deepEqual(r.waits,[]);}
});
test('a tree that is not yet readable consumes only the shared finite read budget',async()=>{
  const probe=treeRig(),r=treeRig({commits:[unavailable(),{data:{sha:C}}],trees:[http(404),http(404),probe.proof]});await r.run();assert.deepEqual(r.waits,[1000,2000,4000]);assert.equal(r.calls.filter(x=>x[0]==='commit').length,2);assert.equal(r.calls.filter(x=>x[0]==='tree').length,3);
});
test('a permanently unavailable tree cannot release another commit request',async()=>{
  const r=treeRig({commits:[unavailable()],trees:[http(404)]});await assert.rejects(r.run,e=>e.status===404);assert.equal(r.calls.filter(x=>x[0]==='commit').length,1);assert.equal(r.calls.filter(x=>x[0]==='tree').length,4);assert.deepEqual(r.waits,[1000,2000,4000,8000]);
});
test('throttling or authorization during tree proof stops without another read or mutation',async()=>{
  for(const status of [403,429]){const error=http(status),r=treeRig({commits:[unavailable()],trees:[error]});await assert.rejects(r.run,e=>e===error);assert.equal(r.calls.filter(x=>x[0]==='commit').length,1);assert.equal(r.calls.filter(x=>x[0]==='tree').length,1);assert.deepEqual(r.waits,[1000]);}
});
test('tree SHA, exact blob entry and complete response are required before retry',async()=>{
  const original=treeRig().proof;
  for(const mutate of [d=>d.sha=OTHER,d=>d.truncated=true,d=>delete d.truncated,d=>d.tree=null,d=>d.tree[0].sha=OTHER,d=>d.tree[0].mode='100755',d=>d.tree[0].type='tree',d=>d.tree[0].path='other.json',d=>d.tree.push(clone(d.tree[0]))]){
    const proof=clone(original);mutate(proof.data);const r=treeRig({commits:[unavailable()],trees:[proof]});await assert.rejects(r.run,/publication-tree-/);assert.equal(r.calls.filter(x=>x[0]==='commit').length,1);
  }
});
test('a baseline conflict before tree proof prevents proof and every retry',async()=>{
  const error=new Error('feed-changed-no-overwrite'),r=treeRig({commits:[unavailable()],assertions:[error]});await assert.rejects(r.run,e=>e===error);assert.deepEqual(r.calls.map(x=>x[0]),['commit','baseline']);
});
test('a baseline conflict after tree proof still prevents the second commit request',async()=>{
  const error=new Error('feed-changed-no-overwrite'),r=treeRig({commits:[unavailable()],assertions:[null,error]});await assert.rejects(r.run,e=>e===error);assert.deepEqual(r.calls.map(x=>x[0]),['commit','baseline','tree','baseline']);
});
test('a persistent exact422 is limited to three identical commit requests',async()=>{
  const r=treeRig({commits:[unavailable()]});await assert.rejects(r.run,e=>e.status===422);const commits=r.calls.filter(x=>x[0]==='commit');assert.equal(commits.length,3);assert(commits.every(x=>JSON.stringify(x[1])===JSON.stringify(commits[0][1])));assert.deepEqual(r.waits,[1000,2000]);
});
test('a different error on the second commit request is immediately propagated',async()=>{
  const error=http(500),r=treeRig({commits:[unavailable(),error,{data:{sha:C}}]});await assert.rejects(r.run,e=>e===error);assert.equal(r.calls.filter(x=>x[0]==='commit').length,2);assert.deepEqual(r.waits,[1000]);
});
test('all tree and commit availability waits share at most fifteen seconds',async()=>{
  const proof=treeRig().proof,r=treeRig({commits:[unavailable(),unavailable(),{data:{sha:C}}],trees:[http(404),proof,http(404),proof]});await r.run();assert.deepEqual(r.waits,[1000,2000,4000,8000]);assert.equal(r.waits.reduce((a,b)=>a+b,0),15000);assert.equal(r.calls.filter(x=>x[0]==='commit').length,3);
});
test('caller mutation cannot change the commit, repository, parent or entry during backoff',async()=>{
  const r=treeRig({commits:[unavailable(),{data:{sha:C}}]});r.options.sleep=async()=>{r.options.params.tree=OTHER;r.options.params.parents[0]=OTHER;r.options.params.message='changed';r.options.repo.owner='other';r.options.expectedEntry.sha=OTHER;};await r.run();const commits=r.calls.filter(x=>x[0]==='commit');assert.deepEqual(commits[0][1],commits[1][1]);assert.equal(commits[1][1].owner,'camjr1985');assert.equal(commits[1][1].tree,TREE);assert.deepEqual(commits[1][1].parents,[H]);
});
test('invalid tree retry arguments fail before all API calls',async()=>{
  for(const mutate of [o=>o.branch='main',o=>o.params.tree='bad',o=>o.params.parents=[H,OTHER],o=>o.params.owner='other',o=>o.expectedEntry.path='news-data.json',o=>o.expectedEntry.sha='bad',o=>o.assertBaselineHead=null,o=>o.sleep=null]){const r=treeRig();mutate(r.options);await assert.rejects(r.run,/invalid-/);assert.equal(r.calls.length,0);assert.deepEqual(r.waits,[]);}
});
