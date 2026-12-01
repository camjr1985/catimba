'use strict';
// Functional Node DOM contracts; no browser, network or geometry certification.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {fixture,walk,flush,byClass,field,tiles,contexts,change,button}=require('./club-selection-qa.cjs');
const source=fs.readFileSync('news.js','utf8'),ref=source.match(/from '(\.\/news-routing\.js[^']*)'/)[1];
const find=(root,attribute,value)=>walk(root).find(node=>node.getAttribute(attribute)===value);
(async()=>{
 const saved={fetch:global.fetch,document:global.document,setInterval:global.setInterval,clearInterval:global.clearInterval,storage:Object.getOwnPropertyDescriptor(global,'localStorage')};
 const mounted=[],stores=new Map([['catimba:v2','private predictions'],['catimba:backup:test','private backup']]);
 let cases=0;const test=async(name,run)=>{await run();cases++;console.log('PASS '+name);};
 try{
  global.fetch=async()=>({ok:true,json:async()=>({version:1,updatedAt:new Date().toISOString(),items:[],sources:[],clubFeeds:[]})});global.setInterval=()=>1;global.clearInterval=()=>{};
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem:key=>stores.get(key)??null,setItem:(key,value)=>stores.set(key,value)}});
  const {mountNews,CLUB_DIRECTORY,filterNewsClubs}=await import('./news.js'),{HOME_CLUBS}=await import('./news-home.js?v=20261201-dominio-1'),{WORLD_CLUB_CATALOG_META,getNewsClub}=await import('./news-clubs.js?v=20261201-dominio-1'),routes=await import(ref);
  const mount=async href=>{const env=fixture(href);global.document=env.doc;env.controller=mountNews(env.container,{clubContainer:env.directory});mounted.push(env.controller);await flush();return env;};
  const env=await mount();
  await test('default shows all twenty Serie A crests with no large legacy controls',()=>{
   assert.equal(HOME_CLUBS.length,20);assert.deepEqual(tiles(env.directory).map(tile=>tile.children[0].getAttribute('data-club-logo')),HOME_CLUBS.map(club=>club.id));
   for(const text of ['Todos os clubes desta seleção','Clubes anteriores','Próximos clubes'])assert.equal(button(env.directory,text),undefined);
   assert.equal(byClass(env.directory,'news-club-pager').hidden,true);assert.match(byClass(env.directory,'news-club-summary').textContent,/Série A/);
   assert.equal(byClass(env.directory,'news-club-filter-details').querySelector('summary').textContent,'Mais filtros');assert.equal(byClass(env.directory,'news-club-filter-details').open,false);
  });
  await test('scope chips have one pressed state and additive show-more retains the first results and keyboard focus',()=>{
   find(env.directory,'data-finder-scope','todos').trigger('click');const first=tiles(env.directory).map(tile=>tile.getAttribute('aria-label'));
   assert.equal(first.length,20);const more=button(env.directory,'Mostrar mais clubes');more.focus();more.trigger('click');assert.equal(tiles(env.directory).length,40);assert.deepEqual(tiles(env.directory).slice(0,20).map(tile=>tile.getAttribute('aria-label')),first);assert.equal(env.doc.activeElement,more);
   assert.equal(walk(byClass(env.directory,'club-finder__tabs')).filter(node=>node.getAttribute('aria-pressed')==='true').length,1);
  });
  await test('search spans the entire catalogue even with incompatible previous Brazil filters; choosing clears only incompatible URL context',()=>{
   change(field(env.directory,'Região dos clubes nas notícias'),'nordeste');change(field(env.directory,'Estado dos clubes nas notícias'),'PE');
   const search=field(env.directory,'Buscar clube');search.focus();search.value='Barça';search.trigger('input');assert.ok(tiles(env.directory).some(tile=>tile.getAttribute('aria-label')==='Notícias do Barcelona'));assert.equal(env.doc.activeElement,search);
   const tile=tiles(env.directory).find(node=>node.getAttribute('aria-label')==='Notícias do Barcelona');tile.trigger('click');const current=routes.getNewsRoute(env.view);assert.equal(current.clubId,'world-espn-83');assert.equal(current.clubRegion,'');assert.equal(current.clubUf,'');assert.equal(current.clubCompetition,'');assert.equal(env.picker.open,false);assert.equal(env.doc.activeElement,env.summary);assert.equal(env.view.scrolls.length,0);
  });
  await test('world leagues and country chips use the complete verified catalogue, not one team',()=>{
   find(env.directory,'data-finder-scope','mundo').trigger('click');assert.equal(routes.getNewsRoute(env.view).clubRegion,'mundo');assert.ok(tiles(env.directory).length>1);
   const countries=WORLD_CLUB_CATALOG_META.coverage.competitions.map(row=>row.countryGroup).filter(group=>group.key!=='international');
   const country=countries.find(group=>group.label==='Inglaterra')||countries[0];find(env.directory,'data-finder-filter','country:'+country.key).trigger('click');assert.equal(routes.getNewsRoute(env.view).clubUf,'world:'+country.key);
   const expected=filterNewsClubs(CLUB_DIRECTORY,{region:'mundo',uf:'world:'+country.key});assert.ok(expected.length>1);assert.deepEqual(new Set(tiles(env.directory).map(tile=>tile.children[0].getAttribute('data-club-logo'))),new Set(expected.slice(0,20).map(club=>club.id)));
   find(env.directory,'data-finder-filter','competition:champions-league').trigger('click');assert.equal(routes.getNewsRoute(env.view).clubCompetition,'champions-league');assert.equal(routes.getNewsRoute(env.view).clubUf,'');assert.ok(tiles(env.directory).every(tile=>getNewsClub(tile.children[0].getAttribute('data-club-logo')).competitions.includes('champions-league')));
  });
  await test('global search drops an incompatible state while preserving a compatible region',()=>{
   find(env.directory,'data-finder-scope','brasil').trigger('click');change(field(env.directory,'Região dos clubes nas notícias'),'nordeste');change(field(env.directory,'Estado dos clubes nas notícias'),'PE');
   const target=CLUB_DIRECTORY.find(club=>club.uf==='RN'&&club.region==='nordeste');assert.ok(target);const search=field(env.directory,'Buscar clube');search.value=target.name;search.trigger('input');
   const choice=tiles(env.directory).find(node=>node.children[0].getAttribute('data-club-logo')===target.id);assert.ok(choice);choice.trigger('click');
   const current=routes.getNewsRoute(env.view);assert.equal(current.clubId,target.id);assert.equal(current.clubRegion,'nordeste');assert.equal(current.clubUf,'');
  });
  await test('all three major foreign identities remain independently selectable through global search',()=>{
   for(const [query,id]of [['Juventus','world-espn-111'],['Real Madrid','world-espn-86'],['Barcelona','world-espn-83']]){const search=field(env.directory,'Buscar clube');search.value=query;search.trigger('input');const tile=tiles(env.directory).find(node=>node.children[0].getAttribute('data-club-logo')===id);assert.ok(tile,query);tile.trigger('click');assert.equal(routes.getNewsRoute(env.view).clubId,id);}
  });
  await test('deep links and history preserve region, league and strict selected club identity',async()=>{
   const deep=await mount('https://camjr1985.github.io/catimba/?secao=news&clube=remo&regiao=norte&uf=PA&competicao=brasileirao');
   assert.equal(field(deep.directory,'Região dos clubes nas notícias').value,'norte');assert.equal(field(deep.directory,'Estado dos clubes nas notícias').value,'PA');assert.equal(field(deep.directory,'Campeonato ou divisão dos clubes nas notícias').value,'brasileirao');assert.equal(contexts(deep).at(-1).clubId,'remo');assert.ok(tiles(deep.directory).some(tile=>tile.getAttribute('aria-pressed')==='true'));
   deep.controller.selectClub('flamengo');deep.controller.selectClub('palmeiras');deep.view.history.back();assert.equal(routes.getNewsRoute(deep.view).clubId,'flamengo');deep.view.history.forward();assert.equal(routes.getNewsRoute(deep.view).clubId,'palmeiras');
  });
  await test('tables keep selected-tile focus and clearing returns to the persistent search without scrolling',async()=>{
   const table=await mount('https://camjr1985.github.io/catimba/?secao=tables');const tile=tiles(table.directory)[0];tile.focus();tile.trigger('click');assert.equal(table.picker.open,true);const selected=tiles(table.directory).find(node=>node.getAttribute('aria-pressed')==='true');assert.equal(table.doc.activeElement,selected);await table.controller.refresh();assert.equal(table.doc.activeElement,tiles(table.directory).find(node=>node.getAttribute('aria-pressed')==='true'));
   button(table.directory,'Limpar seleção').trigger('click');assert.equal(table.doc.activeElement,field(table.directory,'Buscar clube'));assert.equal(table.view.scrolls.length,0);assert.equal(routes.getNewsRoute(table.view).clubId,'');
  });
  await test('compact stylesheet is scoped and tokenized while the module graph and author data remain unchanged',()=>{
   const css=fs.readFileSync('club-finder.css','utf8');assert.ok(css.includes('body #main-content .club-finder'));assert.ok(css.includes('--catimba-selected-text'));assert.ok(css.includes('min-height:44px'));assert.ok(css.includes('@media(max-width:220px)'));assert.ok(css.includes('max-height:none;overflow:visible'));
   assert.ok(!source.includes('club-finder.css?v='));assert.equal(stores.get('catimba:v2'),'private predictions');assert.equal(stores.get('catimba:backup:test'),'private backup');
  });
  console.log(`${cases}/${cases} club finder contracts passed; no browser or network used.`);
 }finally{for(const api of mounted)api.destroy();global.fetch=saved.fetch;global.document=saved.document;global.setInterval=saved.setInterval;global.clearInterval=saved.clearInterval;if(saved.storage)Object.defineProperty(global,'localStorage',saved.storage);else delete global.localStorage;}
})().catch(error=>{console.error(error);process.exitCode=1;});
