/* Optional deployment notices must never interrupt reading or editing. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const release=JSON.parse(fs.readFileSync('site-version.json','utf8')),entry=fs.readFileSync('index.html','utf8');
assert.match(release.version,/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/);
assert.ok(entry.includes(`name="catimba:version" content="${release.version}"`),'HTML and manifest must declare the same release');
if(release.cssVersion!==undefined)assert.match(release.cssVersion,/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/);
if(release.appVersion!==undefined)assert.match(release.appVersion,/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/);
const releaseStyles=new Set(['news.css','news-reader.css','portal.css','site-theme.css']);
for(const file of ['portal.js','news.js','site-update.js','site-update.css',...releaseStyles]){const expected=releaseStyles.has(file)?release.cssVersion||release.version:release.moduleVersions?.[file]||release.appVersion||release.version;assert.ok(entry.includes(`${file}?v=${expected}`),`Entry asset ${file} needs its current module or CSS release URL`);}
const flush=async()=>{for(let turn=0;turn<8;turn++)await Promise.resolve();};
class Events{
 constructor(){this.listeners=new Map();}
 addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);}
 removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
 dispatch(type){for(const fn of [...this.listeners.get(type)||[]])fn({type});}
 listenerCount(){return [...this.listeners.values()].reduce((sum,set)=>sum+set.size,0);}
}
class Element extends Events{
 constructor(tag){super();this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.textContent='';}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 prepend(node){node.remove();node.parentElement=this;this.children.unshift(node);}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;}
 setAttribute(name,value){this.attributes[name]=String(value);}
 focus(){throw Error('An update notice must never steal focus');}
}
const response=(payload,extra={})=>({ok:true,url:'https://camjr1985.github.io/catimba/site-version.json',text:async()=>JSON.stringify(payload),...extra});
function fixture({version='20261130-leitura-1',href='https://camjr1985.github.io/catimba/noticias/abc/?secao=news&clube=flamengo&busca=gol&noticia=abc#texto',assign=true}={}){
 const doc=new Events(),view=new Events(),timeouts=new Map(),intervals=new Map(),requests=[],navigations=[];let current=1000,serial=0;
 const blocked={get(){throw Error('Deployment notices must not touch private storage');}};
 Object.defineProperties(view,{localStorage:blocked,indexedDB:blocked});
 view.location={href,...(assign?{assign:value=>navigations.push(value)}:{})};view.navigator={onLine:true};
 view.setTimeout=(fn,ms)=>{const id=++serial;timeouts.set(id,{fn,ms});return id;};view.clearTimeout=id=>timeouts.delete(id);
 view.setInterval=(fn,ms)=>{const id=++serial;intervals.set(id,{fn,ms});return id;};view.clearInterval=id=>intervals.delete(id);
 let payload={version},next=()=>response(payload);
 const fetcher=async(url,options)=>{requests.push({url,options});return next(url,options);};
 doc.body=new Element('body');doc.defaultView=view;doc.hidden=false;
 const editor=new Element('textarea');editor.value='Palpite e texto ainda em edição';doc.body.append(editor);doc.activeElement=editor;
 doc.querySelector=selector=>selector==='meta[name="catimba:version"]'?{content:version}:null;doc.createElement=tag=>new Element(tag);
 return{doc,view,editor,requests,navigations,timeouts,intervals,fetcher,now:()=>current,advance:ms=>{current+=ms;},payload:value=>{payload=value;},next:fn=>{next=fn;},interval(){for(const {fn}of intervals.values())fn();}};
}
(async()=>{
 const {mountSiteUpdateNotice}=await import('./site-update.js');
 const mounted=[];const mount=env=>{const api=mountSiteUpdateNotice(env.doc,{view:env.view,fetcher:env.fetcher,versionUrl:'https://camjr1985.github.io/catimba/site-version.json',now:env.now});mounted.push(api);return api;};
 try{
  const env=fixture(),api=mount(env);await api.check();
  assert.equal(env.requests.length,1);assert.equal(api.notice,null);assert.equal(env.doc.activeElement,env.editor);assert.equal(env.editor.value,'Palpite e texto ainda em edição');assert.equal(env.navigations.length,0);
  const first=new URL(env.requests[0].url);assert.equal(first.origin,'https://camjr1985.github.io');assert.equal(first.pathname,'/catimba/site-version.json');assert.equal(first.searchParams.get('_catimba_check'),'1000');assert.equal(env.requests[0].options.cache,'no-store');
  assert.equal(env.intervals.size,1);assert.equal([...env.intervals.values()][0].ms,300000);assert.equal(env.timeouts.size,0);
  env.payload({version:'20261201-leitura-2'});env.view.dispatch('focus');env.view.dispatch('pageshow');await flush();assert.equal(env.requests.length,1,'Events inside the throttle window do not refetch');
  env.advance(60000);env.doc.hidden=true;env.doc.dispatch('visibilitychange');env.interval();await flush();assert.equal(env.requests.length,1,'Hidden documents do not poll');
  env.doc.hidden=false;env.doc.dispatch('visibilitychange');await api.check();
  assert.equal(env.requests.length,2);const notice=api.notice;assert.ok(notice);assert.equal(notice.attributes.role,'status');assert.equal(notice.attributes['aria-live'],'polite');assert.equal(notice.children[0].textContent,'Nova versão disponível. Atualize quando terminar sua edição.');assert.equal(env.doc.activeElement,env.editor);assert.equal(env.navigations.length,0);
  const update=notice.children.find(node=>node.textContent==='Atualizar agora');update.dispatch('click');assert.equal(env.navigations.length,1);const destination=new URL(env.navigations[0]),prior=new URL(env.view.location.href);assert.equal(destination.pathname,prior.pathname);assert.equal(destination.hash,prior.hash);assert.equal(destination.searchParams.get('versao'),'20261201-leitura-2');for(const [key,value]of prior.searchParams)assert.equal(destination.searchParams.get(key),value);
  notice.children.find(node=>node.textContent==='Agora não').dispatch('click');assert.equal(api.notice,null);env.advance(60000);await api.check();assert.equal(api.notice,null,'Deferring applies only to this version in memory');
  env.payload({version:'20261202-leitura-3'});env.advance(60000);env.interval();await api.check();assert.equal(api.notice.dataset.version,'20261202-leitura-3');
  api.destroy();assert.equal(api.notice,null);assert.equal(env.intervals.size,0);assert.equal(env.timeouts.size,0);assert.equal(env.view.listenerCount(),0);assert.equal(env.doc.listenerCount(),0);const requests=env.requests.length;env.advance(60000);await api.check();assert.equal(env.requests.length,requests);assert.equal(env.editor.value,'Palpite e texto ainda em edição');
  console.log('OK version checks are throttled/visible-only; notice is passive; explicit update preserves article, filters and hash; defer and cleanup stay local.');

  if(release.appVersion&&release.appVersion!==release.version){const css=fixture({version:release.appVersion});css.payload(release);const cssApi=mount(css);await cssApi.check();assert.equal(cssApi.notice.dataset.version,release.version);assert.equal(css.navigations.length,0);assert.equal(css.doc.activeElement,css.editor);cssApi.notice.children.find(node=>node.textContent==='Atualizar agora').dispatch('click');assert.equal(new URL(css.navigations[0]).searchParams.get('versao'),release.version);assert.equal(css.editor.value,'Palpite e texto ainda em edição');cssApi.destroy();const current=fixture({version:release.version});current.payload(release);const currentApi=mount(current);await currentApi.check();assert.equal(currentApi.notice,null);currentApi.destroy();console.log('OK CSS-only release notifies the old tab, keeps module URLs stable and does not reload or repeat the notice in a current tab.');}
  for(const payload of [{version:'<script>'},{version:'other/version'},{version:''},{version:'next\n'},{version:'x'.repeat(81)},[],null,{version:42}]){
   const bad=fixture();bad.payload(payload);const inactive=mount(bad);await inactive.check();assert.equal(inactive.notice,null);assert.equal(bad.navigations.length,0);inactive.destroy();
  }
  for(const next of [async()=>{throw Error('offline');},async()=>response({}, {ok:false}),async()=>response({version:'next'}, {url:'https://other.example/site-version.json'}),async()=>response({}, {text:async()=>'{broken'}),async()=>response({}, {text:async()=>'x'.repeat(2049)})]){
   const bad=fixture();bad.next(next);const inactive=mount(bad);assert.equal(await inactive.check(),false);assert.equal(inactive.notice,null);assert.equal(bad.timeouts.size,0);assert.equal(bad.editor.value,'Palpite e texto ainda em edição');inactive.destroy();
  }
  const cross=fixture(),inactive=mountSiteUpdateNotice(cross.doc,{view:cross.view,fetcher:cross.fetcher,versionUrl:'https://other.example/version.json'});await inactive.check();assert.equal(cross.requests.length,0);assert.equal(cross.intervals.size,0);
  const absent=fixture({version:''}),missing=mount(absent);await missing.check();assert.equal(absent.requests.length,0);assert.equal(absent.view.listenerCount(),0);
  console.log('OK offline, malformed, oversized, foreign-origin and missing-version checks leave the portal usable and never touch private storage.');

  const fallback=fixture({assign:false});fallback.payload({version:'next-release'});const old=mount(fallback);await old.check();old.notice.children.find(node=>node.textContent==='Atualizar agora').dispatch('click');assert.equal(new URL(fallback.view.location.href).searchParams.get('versao'),'next-release');old.destroy();
  const offline=fixture();offline.view.navigator.onLine=false;const offlineApi=mount(offline);await offlineApi.check();assert.equal(offline.requests.length,0);offline.view.navigator.onLine=true;await offlineApi.check();assert.equal(offline.requests.length,1);offlineApi.destroy();
  const hanging=fixture();hanging.next(()=>new Promise(()=>{}));const pending=mount(hanging),completion=pending.check();await flush();assert.equal(hanging.timeouts.size,1);pending.destroy();assert.equal(await completion,false);assert.equal(hanging.timeouts.size,0);assert.equal(hanging.intervals.size,0);
  const savedController=globalThis.AbortController;
  try{
   globalThis.AbortController=undefined;
   const timeout=fixture();timeout.next(()=>new Promise(()=>{}));const timeoutApi=mount(timeout),timed=timeoutApi.check();await flush();assert.equal('signal' in timeout.requests[0].options,false);assert.equal([...timeout.timeouts.values()][0].ms,8000);[...timeout.timeouts.values()][0].fn();assert.equal(await timed,false);assert.equal(timeoutApi.notice,null);assert.equal(timeout.timeouts.size,0);timeoutApi.destroy();
  }finally{globalThis.AbortController=savedController;}
  console.log('OK href fallback, offline recovery, bounded requests and destruction of a pending check do not reload or strand timers. No browser executed.');
 }finally{for(const api of mounted)api.destroy();}
})().catch(error=>{console.error(error);process.exitCode=1;});
