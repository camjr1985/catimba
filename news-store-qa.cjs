const assert=require('node:assert/strict');
let sequence=0;
const fresh=()=>import(`./news-store.js?store-qa=${sequence++}`);
const story=id=>({id:`https://ge.globo.com/futebol/noticia/${id}.ghtml`,title:`Notícia ${id}`,sourceId:'ge',sourceName:'ge',publishedAt:'2026-11-30T09:00:00Z'});
(async()=>{
 let api=await fresh(),items=[story('a'),story('b')];
 const input={items,selectedId:items[1].id,updatedAt:'2026-11-30T09:30:00Z'};
 const first=api.setNewsSnapshot(input);assert.equal(first.selectedId,items[1].id);
 assert.ok(Object.isFrozen(first));assert.ok(Object.isFrozen(first.items));assert.ok(first.items.every(Object.isFrozen));
 items[0].title='External edit';items.push(story('c'));input.selectedId='injected';
 assert.equal(api.getNewsSnapshot().items.length,2);assert.equal(api.getNewsSnapshot().items[0].title,'Notícia a');
 assert.throws(()=>first.items.push(story('d')));
 api.setNewsSnapshot({items:[story('a'),story('b')]});assert.equal(api.getNewsSnapshot().selectedId,story('b').id);
 api.setNewsSnapshot({items:[story('a')],selectedId:'not-in-the-snapshot'});assert.equal(api.getNewsSnapshot().selectedId,story('a').id);
 console.log('OK snapshots detach and freeze caller data, preserve known selections and replace missing selections with an existing item');

 api=await fresh();const observations=[];
 const stop=api.subscribeNews(next=>observations.push(next));assert.equal(observations.length,1);assert.equal(observations[0].items.length,0);
 api.setNewsSnapshot({items:[story('a'),story('b')]});assert.equal(observations.length,2);
 assert.equal(api.selectNews('javascript:alert(1)'),false);assert.equal(api.requestNewsBroadcast('https://evil.test/arbitrary'),false);
 assert.equal(observations.length,2);
 assert.equal(api.selectNews(story('b').id),true);assert.equal(observations.length,3);
 assert.equal(api.selectNews(story('b').id),true);assert.equal(observations.length,3);
 stop();api.selectNews(story('a').id);assert.equal(observations.length,3);
 console.log('OK initial subscription, updates, unsubscribe and known-ID validation; repeated selection does not notify twice');

 api=await fresh();api.setNewsSnapshot({items:[story('a'),story('b')]});
 assert.equal(api.requestNewsBroadcast(story('a').id),true);assert.equal(api.requestNewsBroadcast(story('b').id),true);
 const received=[],stopRequests=api.subscribeNewsBroadcastRequests(id=>received.push(id));
 assert.deepEqual(received,[story('b').id]);assert.equal(api.getNewsSnapshot().selectedId,story('b').id);
 const second=[];const stopSecond=api.subscribeNewsBroadcastRequests(id=>second.push(id));assert.deepEqual(second,[]);
 api.requestNewsBroadcast(story('a').id);assert.deepEqual(received,[story('b').id,story('a').id]);assert.deepEqual(second,[story('a').id]);
 stopRequests();stopSecond();api.requestNewsBroadcast(story('b').id);
 const resumed=[];api.subscribeNewsBroadcastRequests(id=>resumed.push(id));assert.deepEqual(resumed,[story('b').id]);
 console.log('OK the latest queued request is consumed once, active listeners receive selection requests and unsubscribed consumers can resume');

 api=await fresh();api.setNewsSnapshot({items:[story('a'),story('b')]});api.requestNewsBroadcast(story('a').id);
 api.setNewsSnapshot({items:[story('b')]});
 const expired=[];api.subscribeNewsBroadcastRequests(id=>expired.push(id));assert.deepEqual(expired,[]);
 assert.equal(api.getNewsSnapshot().selectedId,story('b').id);
 api=await fresh();api.setNewsSnapshot({items:[story('a')]});api.requestNewsBroadcast(story('a').id);api.setNewsSnapshot({items:[]});
 const cleared=[];api.subscribeNewsBroadcastRequests(id=>cleared.push(id));assert.deepEqual(cleared,[]);
 assert.equal(api.getNewsSnapshot().selectedId,'');
 console.log('OK queued selections removed by a filter or expired snapshot cannot trigger a stale/arbitrary broadcast');
})().catch(error=>{console.error(error);process.exitCode=1;});
