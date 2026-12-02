const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const appSource=fs.readFileSync('app.js','utf8'),portalSource=fs.readFileSync('portal.js','utf8');
const appFunction=name=>{
  const found=appSource.match(new RegExp('^export function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'));
  assert.ok(found,`Missing real app function ${name}`);return found[0].replace(/^export /,'');
};
const sharedFunction=name=>{const single=appSource.match(new RegExp('^function '+name+'\\([^\\n]*\\}\\s*$','m'))?.[0],found=single||appSource.match(new RegExp('^function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'))?.[0];assert.ok(found,'Missing real shared dependency '+name);return found;};
class Element{
  constructor(){this.dataset={};this.hidden=false;this.value='';this.open=false;this.listeners={};this.classList={contains:()=>false};}
  addEventListener(name,fn){this.listeners[name]=fn;}scrollIntoView(){this.scrolled=true;}focus(){this.focused=true;}
}
class Event{
  constructor(type,{detail}={}){this.type=type;this.detail=detail;this.stopped=false;}
  stopImmediatePropagation(){this.stopped=true;}
}
const flush=async()=>{for(let turn=0;turn<16;turn++)await Promise.resolve();};
(async()=>{
  const routing=await import('./news-routing.js'),{getNewsClub}=await import('./news-clubs.js'),{COMPETITION_BY_ID}=await import('./competition-config.js');
  function harness(query=''){
    let url=new URL(`https://camjr1985.github.io/catimba/${query}`),module=null,releaseImport,imports=0,refreshes=0;
    const listeners=new Map(),nodes=new Map(),activations=[],competitions=[],borderos=[],clubEvents=[];
    const field=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
    const areas=[['clubs-section','tables news'],['standings-board','tables picks'],['noticias','news'],['live-tv-section','tv']].map(([id,sections])=>{const node=field(id);node.dataset.siteSections=sections;return node;});
    const view={location:{get href(){return url.href;},get search(){return url.search;},get hash(){return url.hash;}},history:{state:null,replaceState(state,_title,next){this.state=state;url=new URL(next);},pushState(state,_title,next){this.state=state;url=new URL(next);}},addEventListener(){},requestAnimationFrame:fn=>fn()};
    // This fixture contains club routes only; migration has its own adapter and
    // real-browser suites. An absent container must not be fabricated by field().
    const doc={defaultView:view,body:new Element(),querySelector:selector=>selector==='base'?{href:'https://camjr1985.github.io/catimba/'}:null,querySelectorAll:()=>areas,getElementById:id=>id==='domain-migration-room'?null:field(id),
      addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},
      dispatchEvent(event){for(const fn of [...listeners.get(event.type)||[]]){fn(event);if(event.stopped)break;}return true;}
    };view.document=doc;
    // This fake lazy engine has no loaded calendar; the real selection observer
    // still executes against its empty catalogue and current route fields.
    const engineContext={publicSharedOnly:false,sharedPolicy:null,fixtures:[],sharedSelectionRevision:0,sharedSelectionFingerprint:'',sharedSelectionListeners:new Set(),document:doc,window:view,location:view.location,URL,URLSearchParams,CustomEvent:Event,$:field,siteSection:'tables',siteNavigation:null,tableMatchdayController:null,selectedClubContext:null,broadcastController:null,getNewsClub,getNewsRoute:routing.getNewsRoute,COMPETITION_BY_ID,configureCompetitions(){},changeCurrentSelection(){refreshes++;},setRecordingMode(){},navigateArea:section=>routing.navigateArea(section,{view})};
    vm.createContext(engineContext);vm.runInContext(['canonicalSharedFixtures','sharedSelection','notifySharedSelection','syncTableMatchdayContext'].map(sharedFunction).join('\n')+'\n'+appFunction('setSelectedClubContext')+'\n'+appFunction('activateSiteSection'),engineContext);
    const context={document:doc,window:view,URL,URLSearchParams,CustomEvent:Event,COMPETITION_BY_ID,navigateNews:routing.navigateNews,navigateArea:routing.navigateArea,isNewsRouteClosing:routing.isNewsRouteClosing,subscribeNewsRoute:routing.subscribeNewsRoute,mountSiteNavigation:()=>({setActive(){}}),subscribeNewsBroadcastRequests:()=>()=>{},requestNewsBroadcast(){},loadSports(){imports++;return new Promise(resolve=>{releaseImport=resolve;});}};
    vm.createContext(context);
    const executable=portalSource.replace(/^import .*;\r?\n/gm,'').replace(/import\.meta\.url/g,JSON.stringify('https://camjr1985.github.io/catimba/portal.js')).replace(/import\('\.\/app\.js\?[^']+'\)/,'loadSports()');
    vm.runInContext(executable,context);
    function installEngine(){
      assert.ok(releaseImport,'The engine must have been requested');
      // Execute the real startup restoration and public event handlers as the lazy module does.
      const initial=appSource.match(/^const initialClubRoute[^\n]*\r?\nsetSelectedClubContext\([^\n]*\);/m);assert.ok(initial);vm.runInContext(initial[0],engineContext);
      const clubListener=appSource.match(/^document\.addEventListener\('catimba:club-selected'[^\n]*/m);assert.ok(clubListener);vm.runInContext(clubListener[0],engineContext);
      const competitionListener=appSource.match(/^document\.addEventListener\('catimba:competition',[\s\S]*?\r?\n\}\);/m);assert.ok(competitionListener);vm.runInContext(competitionListener[0],engineContext);
      doc.addEventListener('catimba:competition',event=>competitions.push(event.detail));doc.addEventListener('catimba:borderos-club',event=>borderos.push(event.detail));doc.addEventListener('catimba:club-selected',event=>clubEvents.push(event.detail));
      const startup=appSource.match(/^const initialSectionParams[^\n]*\r?\nactivateSiteSection\([^\n]*/m);assert.ok(startup);vm.runInContext(startup[0],engineContext);
      module={setSelectedClubContext:engineContext.setSelectedClubContext,activateSiteSection(section,options){activations.push({section,options});engineContext.activateSiteSection(section,options);}};
      releaseImport(module);
    }
    return {view,doc,field,activations,competitions,borderos,clubEvents,engineContext,installEngine,get imports(){return imports;},get refreshes(){return refreshes;},
      route:patch=>routing.navigateNews(patch,{view}),event:(type,detail)=>doc.dispatchEvent(new Event(type,{detail})),state:()=>vm.runInContext('({pendingCompetition,pendingBordero,activeArea})',context)};
  }
  const deep=harness('?secao=tables&clube=cbf-59116&competicao=pernambucano');
  deep.installEngine();assert.equal(deep.field('competition').value,'pernambucano','The actual app startup reads the club membership from the deep link before automatic fetches');await flush();
  assert.equal(deep.engineContext.selectedClubContext.clubId,'cbf-59116');assert.equal(deep.activations.length,1);assert.equal(deep.activations[0].options.refresh,false,'Lazy startup already starts its own initial data refresh');assert.equal(deep.clubEvents.length,0,'Lazy synchronization does not replay the public club event');
  deep.field('club-selection').open=false;deep.field('competition-region').value='sul';deep.field('competition-state').value='RS';deep.field('season').value='2027';
  deep.route({clubUf:'PE'});await flush();deep.route({clubCompetition:'brasileirao-d'});await flush();
  assert.equal(deep.activations.length,1,'Changing picker filters in tables does not reactivate/reset the motor');assert.equal(deep.refreshes,0);assert.equal(deep.field('competition-state').value,'RS');assert.equal(deep.field('season').value,'2027');assert.equal(deep.field('club-selection').open,false,'Filtering does not reopen a collapsed picker');
  const future=harness('?secao=news&clube=remo&competicao=paraense');future.event('catimba:club-selected',{clubId:'remo',competition:'paraense',season:'2027'});future.route({section:'tables'});future.installEngine();assert.equal(future.field('season').value,'2027','Startup resolves the selected membership year before data fetches');assert.equal(future.field('standings-season').value,'2027','The automatic standings query reads the restored year from its own selector');await flush();assert.equal(future.engineContext.selectedClubContext.season,'2027');assert.equal(future.field('season').value,'2027','Navigating from news preserves the membership year even without a new club event');
  future.route({section:'news'});await flush();future.route({section:'tables'});await flush();assert.equal(future.field('season').value,'2027','Loaded-motor navigation also preserves the membership year');
  const futureDirect=harness('?secao=tables&clube=bahia&competicao=baiano');futureDirect.installEngine();await flush();assert.equal(futureDirect.field('season').value,'2027','Direct URLs restore a membership in the next season');
  const legacy=harness('?clube=remo&competicao=paraense#central-navigation');legacy.installEngine();assert.equal(legacy.field('season').value,'2027','Legacy table hashes restore the club before initial data fetches');await flush();assert.equal(legacy.state().activeArea,'tables');
  deep.route({clubId:'flamengo',clubCompetition:''});await flush();assert.equal(deep.refreshes,1,'A newly selected club in tables refreshes its table once');assert.equal(deep.field('competition').value,'brasileirao');
  deep.route({clubId:''});deep.event('catimba:club-selected',{clubId:'',competition:null,season:'2026'});await flush();assert.equal(deep.engineContext.selectedClubContext,null,'Clearing the club clears the real motor context');
  deep.route({section:'news'});await flush();deep.field('competition').value='paulista';deep.route({section:'tables'});await flush();assert.equal(deep.field('competition').value,'paulista','Returning after clearing does not restore the former club competition');
  const priorRefreshes=deep.refreshes;deep.event('catimba:competition',{competition:'pernambucano',season:'2026'});await flush();assert.equal(deep.competitions.length,1);assert.equal(deep.competitions[0].fromPortal,true);assert.equal(deep.refreshes,priorRefreshes+1,'An explicit table action refreshes once, without an extra generic table reset');
  const stale=harness();stale.event('catimba:competition',{competition:'pernambucano',season:'2026'});stale.route({section:'news'});stale.installEngine();await flush();stale.route({section:'tv'});await flush();
  assert.equal(stale.competitions.length,0,'A pending table action is cancelled when its target area is left');assert.equal(stale.state().activeArea,'tv');assert.equal(stale.view.location.search,'?secao=tv');assert.equal(stale.state().pendingCompetition,null);
  const reports=harness();reports.event('catimba:borderos-club',{clubId:'cbf-59116',season:'2026'});reports.route({section:'news'});reports.installEngine();await flush();reports.route({section:'tables'});await flush();assert.equal(reports.borderos.length,0,'A report action is not replayed after its target area was left');assert.equal(reports.state().pendingBordero,null);
  const latest=harness();latest.event('catimba:competition',{competition:'paulista',season:'2026'});latest.event('catimba:competition',{competition:'pernambucano',season:'2027'});latest.installEngine();await flush();assert.equal(latest.imports,1);assert.equal(latest.competitions.length,1);assert.equal(latest.competitions[0].competition,'pernambucano');assert.equal(latest.field('season').value,'2027');
  const switched=harness('?secao=news&clube=remo');switched.event('catimba:competition',{competition:'paraense',season:'2027'});switched.route({clubId:'flamengo',clubCompetition:''});switched.installEngine();await flush();assert.equal(switched.competitions.length,0,'Selecting another club cancels the former club table request while the motor loads');assert.equal(switched.field('competition').value,'brasileirao');assert.equal(switched.engineContext.selectedClubContext.clubId,'flamengo');
  const switchedReport=harness('?secao=news&clube=remo');switchedReport.event('catimba:borderos-club',{clubId:'remo',season:'2027'});switchedReport.route({clubId:'flamengo',clubCompetition:''});switchedReport.installEngine();await flush();assert.equal(switchedReport.borderos.length,0,'Selecting another club also cancels a stale report request');
  latest.event('catimba:borderos-club',{clubId:'cbf-59116',season:'2026'});await flush();assert.equal(latest.borderos.length,1);assert.equal(latest.borderos[0].fromPortal,true);assert.equal(latest.state().activeArea,'tv');
  console.log('OK lazy club deep links, clear context, stable table filters, one explicit refresh and cancellation of stale table/report intents');
})().catch(error=>{console.error(error);process.exitCode=1;});
