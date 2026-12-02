'use strict';
// Functional Node contracts using the real directory/router; no browser, network or visual certification.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {fixture,walk,flush,byClass,field,tiles,change}=require('./club-selection-qa.cjs');
const source=fs.readFileSync('news.js','utf8'),routingRef=source.match(/from '(\.\/news-routing\.js[^']*)'/)[1];
const dataId=tile=>tile.children[0].getAttribute('data-club-logo');
const findScope=(root,id)=>walk(root).find(node=>node.getAttribute('data-finder-scope')===id);
(async()=>{
 const original={fetch:global.fetch,document:global.document,setInterval:global.setInterval,clearInterval:global.clearInterval,storage:Object.getOwnPropertyDescriptor(global,'localStorage')};
 const mounted=[],stores=new Map([['catimba:v2','private predictions unchanged'],['catimba:backup:test','private backup unchanged']]);
 let cases=0;const test=async(name,run)=>{await run();cases++;console.log('PASS '+name);};
 try{
  global.fetch=async()=>({ok:true,json:async()=>({version:1,updatedAt:new Date().toISOString(),items:[],sources:[],clubFeeds:[]})});global.setInterval=()=>1;global.clearInterval=()=>{};
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem:key=>stores.get(key)??null,setItem:(key,value)=>stores.set(key,value),removeItem:key=>stores.delete(key)}});
  const {mountNews,CLUB_DIRECTORY,filterNewsClubs,filterNews,normalizeNews}=await import('./news.js'),routes=await import(routingRef);
  const {NEWS_CLUBS,WORLD_NEWS_CLUBS,getNewsClub}=await import(source.match(/from '(\.\/news-clubs\.js[^']*)'/)[1]);
  const {HOME_CLUBS}=await import(source.match(/from '(\.\/news-home\.js[^']*)'/)[1]);
  const before=JSON.stringify(CLUB_DIRECTORY),interior=filterNewsClubs(CLUB_DIRECTORY,{region:'interior'});
  const mount=async href=>{const env=fixture(href);global.document=env.doc;env.controller=mountNews(env.container,{clubContainer:env.directory});mounted.push(env.controller);await flush();return env;};
  await test('Interior and regions exposes the checked Brazilian catalogue including clubs whose city is not yet known',()=>{
   assert.deepEqual(interior,NEWS_CLUBS);assert.ok(interior.includes(getNewsClub('cbf-20112')));assert.ok(interior.includes(getNewsClub('cbf-59116')));
   assert.equal(getNewsClub('cbf-20112').city,null);assert.equal(getNewsClub('cbf-59116').city,null);
   assert.ok(interior.every(club=>CLUB_DIRECTORY.includes(club)&&!club.id.startsWith('world-')));assert.ok(!source.includes('STATE_CAPITALS'));assert.ok(!source.includes('isInteriorClub'));
   assert.equal(CLUB_DIRECTORY.length,NEWS_CLUBS.length+WORLD_NEWS_CLUBS.length);assert.equal(new Set(CLUB_DIRECTORY.map(club=>club.id)).size,CLUB_DIRECTORY.length);
  });
  await test('exact club identities precede geography while genuine homonyms remain independently discoverable',()=>{
   for(const [query,id]of [['Ceará',NEWS_CLUBS.find(club=>club.name==='Ceará').id],['  SÃO   PAULO  ','sao-paulo'],['Barça','world-espn-83']]){
    const matches=filterNewsClubs(CLUB_DIRECTORY,{query});assert.equal(matches.length,1,query);if(query==='Ceará')assert.equal(matches[0].name,'Ceará');else assert.equal(matches[0].id,id);
   }
   assert.deepEqual(new Set(filterNewsClubs(CLUB_DIRECTORY,{query:'Juventus'}).map(club=>club.id)),new Set(['ge-301','ge-2588','world-espn-111']));
   assert.deepEqual(new Set(filterNewsClubs(CLUB_DIRECTORY,{query:'Santos'}).map(club=>club.id)),new Set(['santos','ge-1342']));
  });
  await test('city and state fallback finds existing records without guessing missing cities or amateur teams',()=>{
   assert.deepEqual(filterNewsClubs(CLUB_DIRECTORY,{query:'Caruaru'}).map(club=>club.id),['cbf-20112']);
   assert.ok(filterNewsClubs(CLUB_DIRECTORY,{query:'Chapecó'}).some(club=>club.id==='chapecoense'));
   const state=filterNewsClubs(CLUB_DIRECTORY,{region:'interior',query:'Pernambuco'});assert.ok(state.length>2);assert.ok(state.every(club=>club.uf==='PE'));
   assert.deepEqual(filterNewsClubs(CLUB_DIRECTORY,{query:'Maguary'}).map(club=>club.id),['cbf-59116']);
   assert.equal(filterNewsClubs(CLUB_DIRECTORY,{query:'Clube amador que não está no catálogo'}).length,0);
   assert.equal(filterNewsClubs(CLUB_DIRECTORY,{region:'interior',uf:'PE',query:'São Paulo'}).length,0,'A club-name match cannot bypass the explicit state filter');
  });
  const home=await mount();
  await test('the default remains twenty Serie A clubs and the new access is a named keyboard-focusable button',()=>{
   assert.deepEqual(tiles(home.directory).map(dataId),HOME_CLUBS.map(club=>club.id));assert.equal(tiles(home.directory).length,20);
   const link=byClass(home.container,'news-interior-link');assert.equal(link.tagName,'BUTTON');assert.equal(link.type,'button');assert.match(link.textContent,/Interior/);assert.ok(findScope(home.directory,'interior'));
  });
  await test('Interior entry opens the directory, focuses search and lists authoritative records alphabetically',()=>{
   home.picker.open=false;byClass(home.container,'news-interior-link').trigger('click');
   assert.equal(routes.getNewsRoute(home.view).clubRegion,'interior');assert.equal(home.picker.open,true);assert.equal(home.doc.activeElement,field(home.directory,'Buscar clube'));assert.equal(home.view.scrolls.length,0);
   const expected=[...interior].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).slice(0,20).map(club=>club.id);assert.deepEqual(tiles(home.directory).map(dataId),expected);
   const intro=byClass(home.directory,'news-clubs-intro').textContent;assert.match(intro,/cidade ou estado/);assert.match(intro,/amador/);assert.doesNotMatch(intro,/fora das capitais|todos os clubes amadores|cobertura completa/i);
  });
  await test('state and division refinements retain Central and Maguary and selection uses their actual identity',()=>{
   change(field(home.directory,'Estado dos clubes nas notícias'),'PE');change(field(home.directory,'Campeonato ou divisão dos clubes nas notícias'),'brasileirao-d');
   const ids=tiles(home.directory).map(dataId);assert.ok(ids.includes('cbf-20112'));assert.ok(ids.includes('cbf-59116'));assert.ok(ids.every(id=>getNewsClub(id).uf==='PE'));
   tiles(home.directory).find(tile=>dataId(tile)==='cbf-59116').trigger('click');const route=routes.getNewsRoute(home.view);assert.equal(route.clubId,'cbf-59116');assert.equal(route.clubRegion,'interior');assert.equal(route.clubUf,'PE');assert.equal(route.clubCompetition,'brasileirao-d');
  });
  await test('Interior deep links, reload reconstruction and browser history keep the same region and selected club',async()=>{
   const deep=await mount(home.view.location.href);assert.equal(field(deep.directory,'Região dos clubes nas notícias').value,'interior');assert.equal(field(deep.directory,'Estado dos clubes nas notícias').value,'PE');assert.ok(tiles(deep.directory).some(tile=>dataId(tile)==='cbf-59116'&&tile.getAttribute('aria-pressed')==='true'));
   deep.controller.selectClub('cbf-20112');assert.equal(routes.getNewsRoute(deep.view).clubId,'cbf-20112');deep.view.history.back();assert.equal(routes.getNewsRoute(deep.view).clubId,'cbf-59116');deep.view.history.forward();assert.equal(routes.getNewsRoute(deep.view).clubId,'cbf-20112');
  });
  await test('global search from Interior still reaches world identities and clears only incompatible regional context',()=>{
   const search=field(home.directory,'Buscar clube');search.value='Barcelona';search.trigger('input');const barca=tiles(home.directory).find(tile=>dataId(tile)==='world-espn-83');assert.ok(barca);barca.trigger('click');
   const route=routes.getNewsRoute(home.view);assert.equal(route.clubId,'world-espn-83');assert.equal(route.clubRegion,'');assert.equal(route.clubUf,'');assert.equal(route.clubCompetition,'');
   search.value='Juventus';search.trigger('input');assert.equal(tiles(home.directory).length,3);findScope(home.directory,'mundo').trigger('click');assert.equal(routes.getNewsRoute(home.view).clubRegion,'mundo');assert.ok(tiles(home.directory).every(tile=>dataId(tile).startsWith('world-')));
   search.value='Juventus';search.trigger('input');assert.ok(tiles(home.directory).some(tile=>dataId(tile)==='world-espn-111'));
   byClass(home.container,'news-interior-link').trigger('click');assert.equal(search.value,'');assert.equal(routes.getNewsRoute(home.view).clubRegion,'interior');assert.ok(tiles(home.directory).every(tile=>!dataId(tile).startsWith('world-')));
  });
  await test('club news remains strictly attributed after directory geography or exact-name search changes',()=>{
   const stamp=new Date().toISOString(),story=(name,url,clubIds)=>({title:name,url,clubIds,sourceId:'ge',publishedAt:stamp,region:'brasil',topic:'futebol'});
   const central=story('Central de Caruaru confirma preparação',getNewsClub('cbf-20112').newsUrl+'noticia/2026/12/01/qa-central.ghtml',['cbf-20112']);
   const maguary=story('Maguary confirma preparação',getNewsClub('cbf-59116').newsUrl+'noticia/2026/12/01/qa-maguary.ghtml',['cbf-59116']);
   const general=story('Panorama da rodada do futebol pernambucano','https://ge.globo.com/pe/futebol/noticia/2026/12/01/qa-geral.ghtml',[]);
   const flamengo=story('Flamengo confirma preparação','https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/01/qa-flamengo.ghtml',['flamengo']);
   const normalized=normalizeNews({version:1,updatedAt:stamp,items:[central,maguary,general,flamengo]});
   assert.deepEqual(filterNews(normalized.items,{clubId:'cbf-20112',clubRegion:'interior'}).map(item=>item.url),[central.url]);assert.deepEqual(filterNews(normalized.items,{clubId:'cbf-59116',clubRegion:'interior'}).map(item=>item.url),[maguary.url]);
   assert.ok(filterNews(normalized.items).some(item=>item.url===general.url));assert.equal(JSON.stringify(CLUB_DIRECTORY),before);assert.equal(stores.get('catimba:v2'),'private predictions unchanged');assert.equal(stores.get('catimba:backup:test'),'private backup unchanged');
  });
  console.log(`${cases}/${cases} Interior directory and search contracts passed; no browser or network used.`);
 }finally{for(const api of mounted)api.destroy();global.fetch=original.fetch;global.document=original.document;global.setInterval=original.setInterval;global.clearInterval=original.clearInterval;if(original.storage)Object.defineProperty(global,'localStorage',original.storage);else delete global.localStorage;}
})().catch(error=>{console.error(error);process.exitCode=1;});
