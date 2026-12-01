'use strict';
// Real portal source + real shared routing module. Controlled lazy motor;
// no browser, network or claim about the motor's automatic startup requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('portal.js','utf8'),flush=async()=>{for(let turn=0;turn<24;turn++)await Promise.resolve();};
class Event{constructor(type,{detail}={}){this.type=type;this.detail=detail;this.stopped=false;}stopImmediatePropagation(){this.stopped=true;}}
class Element{constructor(){this.dataset={};this.hidden=false;this.open=false;this.listeners={};this.textContent='';}addEventListener(type,fn){this.listeners[type]=fn;}scrollIntoView(){}focus(){}}
(async()=>{
 const routes=await import('./news-routing.js'),{COMPETITION_BY_ID}=await import('./competition-config.js');
 function harness(href='https://catimbafutebol.com.br/?secao=news',{asyncBack=false}={}){
  let url=new URL(href),pointer=0,release,imports=0,historyWrites=0,queued=null;const entries=[{href:url.href,state:{}}],viewListeners=new Map(),listeners=new Map(),nodes=new Map(),activations=[],competitions=[],clubContexts=[];
  const field=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  const areas=['news','tables','picks','tv'].map(section=>{const node=new Element();node.dataset.siteSections=section;return node;});
  function traverse(delta){const next=pointer+delta;if(next<0||next>=entries.length)return;const complete=()=>{pointer=next;url=new URL(entries[pointer].href);for(const fn of viewListeners.get('popstate')||[])fn({state:entries[pointer].state});};if(asyncBack)queued=complete;else complete();}
  const view={location:{get href(){return url.href;},get search(){return url.search;},get hash(){return url.hash;}},scrollY:135,requestAnimationFrame:fn=>fn(),addEventListener(type,fn){if(!viewListeners.has(type))viewListeners.set(type,[]);viewListeners.get(type).push(fn);}};
  view.history={get state(){return entries[pointer].state;},replaceState(state,title,next){historyWrites++;entries[pointer]={href:String(next),state};url=new URL(next);},pushState(state,title,next){historyWrites++;entries.splice(pointer+1);entries.push({href:String(next),state});pointer++;url=new URL(next);},back:()=>traverse(-1),forward:()=>traverse(1)};
  const doc={defaultView:view,body:new Element(),querySelector:selector=>selector==='base'?{href:'https://catimbafutebol.com.br/'}:null,querySelectorAll:()=>areas,getElementById:id=>id==='domain-migration-room'?null:field(id),
   addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},dispatchEvent(event){for(const fn of [...listeners.get(event.type)||[]]){fn(event);if(event.stopped)break;}return true;}};view.document=doc;
  const selection={competition:'brasileirao',season:'2026'};
  function setFields(competition,season,standingsSeason=season,standingsView='real'){selection.competition=competition;selection.season=season;field('competition').value=competition;field('season').value=season;field('standings-season').value=standingsSeason;field('standings-view').value=standingsView;}
  setFields('brasileirao','2026');
  const motor={setSelectedClubContext(value){clubContexts.push(value);},activateSiteSection(section,options){activations.push({section,options});if(section==='picks')setFields('brasileirao','2026','2026','confrontation');}};
  const context={document:doc,window:view,URL,URLSearchParams,CustomEvent:Event,COMPETITION_BY_ID,navigateArea:routes.navigateArea,navigateNews:routes.navigateNews,isNewsRouteClosing:routes.isNewsRouteClosing,subscribeNewsRoute:routes.subscribeNewsRoute,mountSiteNavigation:()=>({setActive(){}}),subscribeNewsBroadcastRequests:()=>()=>{},requestNewsBroadcast(){},loadSports(){imports++;return new Promise(resolve=>{release=resolve;});}};
  vm.createContext(context);const executable=source.replace(/^import .*;\r?\n/gm,'').replace(/import\.meta\.url/g,JSON.stringify('https://catimbafutebol.com.br/portal.js')).replace(/import\('\.\/app\.js\?[^']+'\)/,'loadSports()');vm.runInContext(executable,context);
  return{view,doc,selection,activations,competitions,clubContexts,get imports(){return imports;},get writes(){return historyWrites;},patch:patch=>routes.navigateNews(patch,{view}),area:section=>routes.navigateArea(section,{view}),event:detail=>doc.dispatchEvent(new Event('catimba:competition',{detail})),
   native(id,competition,season,standingsSeason=season,standingsView='real'){setFields(competition,season,standingsSeason,standingsView);const event=new Event('change');event.target={id};doc.dispatchEvent(event);},
   install(){assert.ok(release,'The lazy motor must have been requested');doc.addEventListener('catimba:competition',event=>{assert.equal(event.detail.fromPortal,true);competitions.push(event.detail);setFields(event.detail.competition,event.detail.season);});release(motor);},
   completeBack(){assert.ok(queued);const complete=queued;queued=null;complete();}};
 }
 let cases=0;const test=async(name,fn)=>{await fn();cases++;console.log('PASS '+name);};
 await test('table query keys are separate from club/news filters and are preserved by area links',()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=news&clube=flamengo&competicao=brasileirao&regiao=sudeste&uf=RJ&busca=gol');
  const href=routes.newsHref({section:'tables',tableCompetition:'premier-league',tableSeason:'2027'},{view:h.view}),url=new URL(href);
  assert.equal(url.searchParams.get('tabela'),'premier-league');assert.equal(url.searchParams.get('ano-tabela'),'2027');assert.equal(url.searchParams.get('competicao'),'brasileirao');assert.equal(url.searchParams.get('clube'),'flamengo');assert.equal(url.searchParams.get('busca'),'gol');
 });
 await test('initial direct table route restores validated competition/year once without a generic extra refresh',async()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=tables&tabela=premier-league&ano-tabela=2027&clube=flamengo&competicao=brasileirao');h.install();await flush();
  assert.equal(h.imports,1);assert.deepEqual(h.selection,{competition:'premier-league',season:'2027'});assert.equal(h.competitions.length,1);assert.equal(h.activations.length,1);assert.equal(h.activations[0].options.preserveStandings,true);assert.equal(h.activations[0].options.refresh,false);assert.equal(h.clubContexts.at(-1).clubId,'flamengo');
 });
 await test('explicit choices persist in URL, deduplicate identical intents and restore through Back/Forward/reload',async()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=news&clube=flamengo&competicao=brasileirao');h.event({competition:'premier-league',season:'2026'});h.install();await flush();
  assert.equal(routes.getNewsRoute(h.view).tableCompetition,'premier-league');assert.equal(routes.getNewsRoute(h.view).clubCompetition,'brasileirao');const writes=h.writes;
  h.event({competition:'premier-league',season:'2026'});await flush();assert.equal(h.competitions.length,1);assert.equal(h.writes,writes);
  h.event({competition:'la-liga',season:'2027'});await flush();assert.equal(h.competitions.length,2);h.view.history.back();await flush();assert.deepEqual(h.selection,{competition:'premier-league',season:'2026'});assert.equal(h.competitions.length,3);h.view.history.forward();await flush();assert.deepEqual(h.selection,{competition:'la-liga',season:'2027'});assert.equal(h.competitions.length,4);
  const reload=harness(h.view.location.href);reload.install();await flush();assert.deepEqual(reload.selection,{competition:'la-liga',season:'2027'});assert.equal(reload.competitions.length,1);
 });
 await test('applied table context survives news navigation while picks keeps the motor default',async()=>{
  const h=harness();h.event({competition:'serie-a-italiana',season:'2027'});h.install();await flush();h.area('news');await flush();assert.equal(routes.getNewsRoute(h.view).tableCompetition,'serie-a-italiana');h.area('picks');await flush();assert.deepEqual(h.selection,{competition:'brasileirao',season:'2026'});assert.equal(h.competitions.length,1);h.area('tables');await flush();assert.deepEqual(h.selection,{competition:'serie-a-italiana',season:'2027'});assert.equal(h.competitions.length,2);assert.equal(h.imports,1);
 });
 await test('Back to the initial unqualified table URL restores Serie A after an explicit choice',async()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=tables');h.install();await flush();assert.equal(h.competitions.length,0);h.event({competition:'libertadores',season:'2027'});await flush();assert.deepEqual(h.selection,{competition:'libertadores',season:'2027'});h.view.history.back();await flush();assert.equal(routes.getNewsRoute(h.view).tableCompetition,'');assert.deepEqual(h.selection,{competition:'brasileirao',season:'2026'});assert.equal(h.competitions.length,2);assert.equal(h.activations.at(-1).options.refresh,false);
 });
 await test('native competition and season controls persist their already-applied fields without duplicate replay',async()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=tables&tabela=premier-league&ano-tabela=2026');h.install();await flush();const activations=h.activations.length;
  h.native('season','premier-league','2027');await flush();assert.equal(routes.getNewsRoute(h.view).tableSeason,'2027');assert.equal(h.competitions.length,1);assert.equal(h.activations.length,activations);
  const reload=harness(h.view.location.href);reload.install();await flush();assert.deepEqual(reload.selection,{competition:'premier-league',season:'2027'});
  h.view.history.back();await flush();assert.deepEqual(h.selection,{competition:'premier-league',season:'2026'});assert.equal(h.competitions.length,2);h.view.history.forward();await flush();assert.deepEqual(h.selection,{competition:'premier-league',season:'2027'});assert.equal(h.competitions.length,3);
  for(const [index,id]of ['competition','standings-season','competition-area','competition-region','competition-state','competition-city'].entries()){const competition=index%2?'la-liga':'serie-a-italiana',season=String(2025+index%3);h.native(id,competition,season);await flush();assert.equal(routes.getNewsRoute(h.view).tableCompetition,competition);assert.equal(routes.getNewsRoute(h.view).tableSeason,season);assert.equal(h.competitions.length,3);}
 });
 await test('replay is not skipped for incomplete native synchronization or a confrontation view',async()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=tables&tabela=premier-league&ano-tabela=2026');h.install();await flush();h.native('season','premier-league','2027','2026');await flush();assert.equal(h.competitions.length,2);assert.deepEqual(h.selection,{competition:'premier-league',season:'2027'});
  h.native('competition','la-liga','2027','2027','confrontation');await flush();assert.equal(h.competitions.length,3);assert.deepEqual(h.selection,{competition:'la-liga',season:'2027'});
 });
 await test('invalid IDs and seasons never replay an arbitrary competition; legacy club routing remains available',async()=>{
  for(const suffix of['tabela=__proto__&ano-tabela=2026','tabela=unknown&ano-tabela=2026','tabela=premier-league&ano-tabela=2028','tabela=premier-league','ano-tabela=2026']){const h=harness('https://catimbafutebol.com.br/?secao=tables&clube=remo&competicao=paraense&'+suffix);h.install();await flush();assert.equal(h.competitions.length,0);assert.equal(h.clubContexts.at(-1).clubId,'remo');}
  const h=harness();h.event({competition:'https://evil.test',season:'2026'});h.event({competition:'premier-league',season:'NaN'});await flush();assert.equal(h.imports,0);assert.equal(h.writes,0);
 });
 await test('news-only filter changes do not reset or refetch an already restored explicit table',async()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=tables&tabela=premier-league&ano-tabela=2026');h.install();await flush();h.patch({clubId:'flamengo',clubCompetition:'brasileirao',clubUf:'RJ',query:'gol'});await flush();assert.equal(h.competitions.length,1);assert.equal(h.activations.length,1);assert.deepEqual(h.selection,{competition:'premier-league',season:'2026'});
 });
 await test('unconsumed lazy actions can be abandoned without replaying in the wrong area',async()=>{
  const h=harness();h.event({competition:'pernambucano',season:'2026'});h.area('news');h.install();await flush();assert.equal(h.competitions.length,0);assert.equal(routes.getNewsRoute(h.view).tableCompetition,'');assert.equal(routes.getNewsRoute(h.view).section,'news');
 });
 await test('competition action waits for the real reader close queue and uses the destination URL',async()=>{
  const h=harness('https://catimbafutebol.com.br/?secao=news&clube=flamengo&busca=gol',{asyncBack:true}),article=JSON.parse(fs.readFileSync('news-pages-data.json','utf8')).items[0].url;
  h.patch({article});const articleHref=h.view.location.href,closing=routes.closeNewsRoute({view:h.view});h.event({competition:'bundesliga',season:'2027'});assert.equal(h.view.location.href,articleHref);assert.equal(h.imports,0);assert.equal(h.competitions.length,0);h.completeBack();await closing;await flush();assert.equal(routes.getNewsRoute(h.view).tableCompetition,'bundesliga');assert.equal(routes.getNewsRoute(h.view).article,'');assert.equal(routes.getNewsRoute(h.view).clubId,'flamengo');h.install();await flush();assert.equal(h.competitions.length,1);assert.deepEqual(h.selection,{competition:'bundesliga',season:'2027'});assert.equal(h.imports,1);
 });
 console.log(`${cases}/${cases} table URL/portal routing contracts passed. Controlled motor; no browser, network or automatic-startup fetch certification.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
