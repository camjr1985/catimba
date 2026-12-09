const assert=require('node:assert/strict');
const fs=require('node:fs');
class Events{constructor(){this.events=new Map();}addEventListener(k,f){if(!this.events.has(k))this.events.set(k,new Set());this.events.get(k).add(f);}removeEventListener(k,f){this.events.get(k)?.delete(f);}emit(k){for(const f of this.events.get(k)||[])f();}count(){return [...this.events.values()].reduce((n,s)=>n+s.size,0);}}
class Element{constructor(doc){this.ownerDocument=doc;this.children=[];this.className='';this.ownText='';}set textContent(v){this.ownText=String(v);this.children=[];}get textContent(){return this.ownText+this.children.map(c=>c.textContent).join('');}append(...c){this.children.push(...c);}replaceChildren(...c){this.children=c;}setAttribute(){}}
const tick=async()=>{for(let i=0;i<15;i++)await Promise.resolve();};
(async()=>{
 const mod=await import('./audience.js?recovery-qa'),source=JSON.parse(fs.readFileSync('audience-data.json','utf8')),realNow=Date.now;
 let now=Date.now(),id=0;const timers=new Map(),view=new Events(),doc=new Events();
 view.setTimeout=(f,delay)=>{timers.set(++id,{f,delay});return id;};view.clearTimeout=id=>timers.delete(id);doc.defaultView=view;doc.hidden=false;doc.createElement=()=>new Element(doc);
 const data=new Map([['catimba:v2','private-drafts']]),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const location={protocol:'https:',hostname:'catimbafutebol.com.br',pathname:'/',search:''};
 const calls=[];let mode='pending',release;const pending=new Promise((_,reject)=>{release=reject;});
 const fetcher=async url=>{if(!url.includes('counterapi.com'))return{ok:true,json:async()=>({...source,updatedAt:new Date(now).toISOString(),channels:source.channels.map(c=>({...c,checkedAt:new Date(now).toISOString()}))})};calls.push(url);if(mode==='pending')return pending;if(mode==='offline')throw Error('offline');return{ok:true,json:async()=>({ns:'camjr1985.github.io',action:'view',key:'catimba-visits-since-20261130',value:mode==='lower'?6:47})};};
 try{
  Date.now=()=>now;const root=new Element(doc),ui=mod.mountAudience(root,{fetcher,location,storage});await tick();
  assert.ok(root.textContent.includes(source.channels[0].subscriberCountText),'subscribers render while counter is pending');
  assert.equal(calls.length,1);release(Error('ambiguous timeout'));await ui.ready;
  assert.match(root.children[0].textContent,/Indisponível/);assert.doesNotMatch(root.children[0].textContent,/(^|\D)0(\D|$)/);assert.equal([...timers.values()][0].delay,30000);
  mode='47';const runTimer=async()=>{const [key,t]=[...timers][0];timers.delete(key);now+=t.delay;t.f();await tick();};
  await runTimer();assert.equal(root.children[0].children[1].textContent,'47');assert.equal(calls.filter(u=>!u.includes('readOnly=true')).length,1);assert.equal(mod.getLastPublicVisits(storage).value,47);
  mode='offline';await runTimer();assert.equal(root.children[0].children[1].textContent,'47');assert.match(root.children[0].textContent,/Última contagem válida/);assert.match(root.children[0].textContent,/Serviço indisponível/);
  doc.hidden=true;doc.emit('visibilitychange');assert.equal(timers.size,0);const n=calls.length;view.emit('focus');await tick();assert.equal(calls.length,n);
  now+=20000;doc.hidden=false;view.emit('focus');await tick();assert.equal(calls.length,n+1);view.emit('focus');await tick();assert.equal(calls.length,n+1,'foreground events are throttled');
  mode='lower';await ui.refresh();assert.equal(root.children[0].children[1].textContent,'47','lower provider total never silently replaces history');
  ui.destroy();assert.equal(timers.size,0);assert.equal(doc.count()+view.count(),0);view.emit('focus');await ui.refresh();assert.equal(data.get('catimba:v2'),'private-drafts');assert.equal(calls.filter(u=>!u.includes('readOnly=true')).length,1);
  const clean=await import('./audience.js?cache-validation'),key='catimba:audience:visits-last-valid:v1',counter=calls[0];
  for(const entry of [{version:1,counter:'wrong',value:7,checkedAt:new Date(now).toISOString()},{version:1,counter,value:-1,checkedAt:new Date(now).toISOString()},{version:1,counter,value:1,checkedAt:new Date(now+300001).toISOString()}])assert.equal(clean.getLastPublicVisits({getItem:()=>JSON.stringify(entry)},now),null);
  assert.equal(clean.getLastPublicVisits({getItem:()=>JSON.stringify({version:1,counter,value:0,checkedAt:new Date(now).toISOString()})},now).value,0,'a real zero is valid');
  assert.equal(await clean.readPublicVisits({readOnly:true,location,storage:{getItem(){},setItem(){}},fetcher:async()=>({ok:true,json:async()=>({ns:'camjr1985.github.io',action:'view',key:'catimba-visits-since-20261130',value:0})})}),0);
  console.log('OK recovery: independent subscribers, ambiguous timeout, read-only retries, real last-known total, no silent reset, hidden pause, throttling, cleanup, cache identity and private drafts');
 }finally{Date.now=realNow;}
})().catch(error=>{console.error(error);process.exitCode=1;});
