/* Node-only route/context regressions. Visual/native module QA runs in the cloud. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const appPath=path.resolve(process.argv[2]||path.join(__dirname,'app.js'));
const basePath=path.resolve(process.argv[3]||path.join(__dirname,'qa/fixtures/app-before-matchday.txt'));
const source=fs.readFileSync(appPath,'utf8'),base=fs.readFileSync(basePath,'utf8');
const extract=(text,name)=>{
  const found=text.match(new RegExp('^(?:export )?(?:async )?function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'));
  assert.ok(found,'Missing actual function '+name);return found[0].replace(/^export /,'');
};
const normal=value=>JSON.parse(JSON.stringify(value));
const contextSource=extract(source,'syncTableMatchdayContext');
const activateSource=extract(source,'activateSiteSection');
const changeSource=extract(source,'changeCurrentSelection');
const bootstrap=source.match(/^configureCompetitions\(\);\r?\ntableMatchdayController=mountTableMatchday\([\s\S]*?^activateSiteSection\([^\n]*;/m)?.[0];
assert.ok(bootstrap,'The actual mount must run between competition setup and initial section activation.');
const viewHandler=source.match(/^\$\('standings-view'\)\.onchange=[^\n]*/m)?.[0];
assert.ok(viewHandler);
const datePath=path.join(__dirname,'live-tv-data.js');
const dateSource=fs.readFileSync(datePath,'utf8').match(/^export function tvBrazilDate\([^\n]*/m)?.[0].replace(/^export /,'');
assert.ok(dateSource);
let assertions=0;
const test=(name,fn)=>{fn();assertions++;console.log('OK '+name);};
function fixture({query='?secao=news',hidden=false,clock='2026-12-03T02:59:00Z'}={}){
  const nodes=new Map(),events=new Map(),contexts=[],routes=[],mounts=[];
  const node=id=>{
    if(!nodes.has(id))nodes.set(id,{id,value:'',hidden:false,textContent:'',options:[],scrolls:0,scrollIntoView(){this.scrolls++;}});
    return nodes.get(id);
  };
  node('competition').value='brasileirao';node('season').value=node('standings-season').value='2026';node('standings-view').value='real';
  node('round').options=[{value:'37'},{value:'38'}];
  const input={value:'2',classList:{contains:name=>name==='catimba-score-input'}};
  const document={hidden,activeElement:input,body:{dataset:{},classList:{contains:()=>false}},querySelectorAll:()=>[],addEventListener(name,fn){assert.equal(events.has(name),false,'No duplicate route listener');events.set(name,fn);}};
  let now=Date.parse(clock);
  class Clock extends Date{static now(){return now;}}
  const controller={setContext(value){contexts.push(normal(value));}};
  const context={console,Intl,Date:Clock,URLSearchParams,document,$:node,siteSection:'tables',tableMatchdayController:null,
    initialClubRoute:{section:new URLSearchParams(query).get('secao')||'news'},location:{search:query,hash:''},broadcastController:null,siteNavigation:null,selectedClubContext:null,centralNavigation:null,
    latestStandingsTables:[],fixtures:[{competition:'brasileirao',season:'2026'},{competition:'paulista',season:'2026'}],
    COMPETITION_BY_ID:{brasileirao:{region:'Brasil'},paulista:{region:'Brasil'}},
    configureCompetitions(){routes.push('configured');},
    mountTableMatchday(container,{opener}){assert.equal(contexts.length,0);assert.equal(context.siteSection,'tables');assert.equal(container,node('table-matchday-room'));assert.equal(opener,node('table-matchday-open'));mounts.push(controller);return controller;},
    navigateArea(value){routes.push(value);},notifySharedSelection(){},syncSeasonLabels(){},renderRounds(){},renderGames(){},renderTitlePicks(){},renderBoardResults(){},renderSavedHistory(){},
    refreshStandings(){},refreshOfficialResults(){},hasUnloadedSavedFixtures:()=>false,ensureCalendar(){},renderStandings(){},
    state:{predictions:{'brasileirao:2026:cbf:371':{carlinhos:[2,null],tiba:[1,0]}}}
  };
  vm.createContext(context);
  vm.runInContext([dateSource,contextSource,activateSource,changeSource].join('\n'),context);
  const before=JSON.stringify(context.state);
  vm.runInContext(bootstrap+'\n'+viewHandler,context);
  return {context,node,events,contexts,mounts,routes,input,before,clock(value){now=Date.parse(value);},activate(section){context.activateSiteSection(section,{scroll:false,refresh:false,updateHistory:false});}};
}

test('startup mounts once and applies the actual news route before any active context',()=>{
  const env=fixture();assert.equal(env.mounts.length,1);assert.deepEqual(env.routes,['configured']);
  assert.deepEqual(env.contexts,[{active:false,competition:'brasileirao',season:'2026',date:'2026-12-02'}]);
});
test('tables starts active only for real view; projection and other areas suspend it',()=>{
  const env=fixture({query:'?secao=tables'});assert.equal(env.contexts.at(-1).active,true);
  env.node('standings-view').value='projection';env.node('standings-view').onchange();assert.equal(env.contexts.at(-1).active,false);
  env.node('standings-view').value='real';env.node('standings-view').onchange();assert.equal(env.contexts.at(-1).active,true);
  for(const section of ['picks','news','tv','players','pitches']){env.activate(section);assert.equal(env.contexts.at(-1).active,false,section);}
  env.activate('tables');assert.equal(env.contexts.at(-1).active,true);assert.equal(env.mounts.length,1);
});
test('competition and season changes send the new selection after standings season synchronization',()=>{
  const env=fixture({query:'?secao=tables'});env.node('competition').value='paulista';env.context.changeCurrentSelection();
  assert.deepEqual(env.contexts.at(-1),{active:true,competition:'paulista',season:'2026',date:'2026-12-02'});
  env.node('competition').value='brasileirao';env.node('season').value='2025';env.context.changeCurrentSelection();
  assert.deepEqual(env.contexts.at(-1),{active:true,competition:'brasileirao',season:'2025',date:'2026-12-02'});
  assert.equal(env.node('standings-season').value,'2025');
});
test('hidden startup suspends polling and resuming recomputes the Brasília day',()=>{
  const env=fixture({query:'?secao=tables',hidden:true});assert.equal(env.contexts.at(-1).active,false);
  env.clock('2026-12-03T03:01:00Z');env.context.document.hidden=false;env.events.get('visibilitychange')();
  assert.deepEqual(env.contexts.at(-1),{active:true,competition:'brasileirao',season:'2026',date:'2026-12-03'});
  env.context.document.hidden=true;env.events.get('visibilitychange')();assert.equal(env.contexts.at(-1).active,false);
});
test('route/view/visibility context changes preserve the focused partial score and existing predictions',()=>{
  const env=fixture({query:'?secao=tables'});env.activate('news');env.activate('tables');env.node('standings-view').value='projection';env.node('standings-view').onchange();env.events.get('visibilitychange')();
  assert.equal(env.context.document.activeElement,env.input);assert.equal(env.input.value,'2');assert.equal(JSON.stringify(env.context.state),env.before);
});
test('score rendering, persistence, auth-facing hooks and legacy campinhos functions are byte-identical to the published app',()=>{
  for(const name of ['validateState','persist','renderGames','renderStandings','getSharedPicksHooks','getDomainMigrationHooks','renderMatchPitches','applyLiveMatch'])assert.equal(extract(source,name),extract(base,name),name);
});
test('module graph changes only the permitted query revisions and adds the date helper and new panel',()=>{
  const imports=text=>[...text.matchAll(/^import .* from '([^']+)';/gm)].map(match=>match[1]);
  const expected=imports(base).map(value=>value.replace('./match-pitches.js?v=20261127-arraste','./match-pitches.js?v=20261202-identidade-campinhos-1').replace('./live-match-data.js?v=20261130-todas-series','./live-match-data.js?v=20261202-jogos-hoje-1').replace('./match-explorer.js?v=20261130-qualidade','./match-explorer.js?v=20261202-jogos-hoje-1').replace('./broadcast.js?v=20261130-noticias-tv','./broadcast.js?v=20261203-resenha-1').replace('./live-tv.js?v=20261201-dominio-1','./live-tv.js?v=20261203-resenha-1'));
  const actual=imports(source);assert.deepEqual(actual.filter(value=>!['./live-tv-data.js?v=20261130-todas-series','./table-matchday.js?v=20261202-identidade-campinhos-1'].includes(value)),expected);
  assert.equal(actual.filter(value=>value==='./live-tv-data.js?v=20261130-todas-series').length,1);assert.equal(actual.filter(value=>value==='./table-matchday.js?v=20261202-identidade-campinhos-1').length,1);
});
console.log(`${assertions}/${assertions} app matchday integration checks passed; no browser, network or real storage used.`);
