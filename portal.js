import {mountSiteNavigation} from './site-navigation.js?v=20261201-navegacao-1';
import {isNewsRouteClosing,navigateArea,navigateNews,subscribeNewsRoute} from './news-routing.js?v=20261201-navegacao-1';
import {COMPETITION_BY_ID} from './competition-config.js?v=20261130-todas-series';
import {subscribeNewsBroadcastRequests,requestNewsBroadcast} from './news-store.js?v=20261130-noticias-tv';
import {mountDomainMigrationAdapter} from './domain-migration-adapter.js?v=20261202-palpites-ajuda-1';

const doc=document,view=doc.defaultView||window,allowed=new Set(['news','tables','picks','tv','players','pitches']);
// Freeze relative assets/fetches at the project root even when history uses article paths.
if(!doc.querySelector('base')){const base=doc.createElement('base');base.href=new URL('./',import.meta.url).href;doc.head.prepend(base);}
let sportsPromise=null,sports=null,pendingClub=null,pendingCompetition=null,pendingBordero=null,generation=0,activeArea=null,activatedArea=null,activatedClubId='',activatedBroadcast=false,activatedTableKey='';
const navigation=mountSiteNavigation(doc.getElementById('site-sections-menu'),{onSelect:section=>navigateArea(section,{view})});
function showArea(section){
  if(!allowed.has(section))section='news';
  for(const node of doc.querySelectorAll('[data-site-sections]'))node.hidden=!node.dataset.siteSections.split(' ').includes(section);
  doc.body.dataset.siteSection=section;navigation.setActive(section);
}
async function ensureSports(){
  if(!sportsPromise)sportsPromise=import('./app.js?v=20261202-identidade-campinhos-1').then(module=>{
    sports=module;
    module.setSelectedClubContext(pendingClub);
    return module;
  }).catch(error=>{sportsPromise=null;const notice=doc.getElementById('storage-notice');notice.hidden=false;notice.textContent='Não foi possível abrir esta área agora. As notícias e os links das fontes continuam disponíveis.';throw error;});
  return sportsPromise;
}
function validTableDetail(competition,season){
  return typeof competition==='string'&&Object.hasOwn(COMPETITION_BY_ID,competition)&&['2025','2026','2027'].includes(String(season))?{competition,season:String(season)}:null;
}
function tableAlreadySelected(detail){
  return activatedArea==='tables'&&doc.getElementById('competition')?.value===detail.competition&&doc.getElementById('season')?.value===detail.season&&doc.getElementById('standings-season')?.value===detail.season&&doc.getElementById('standings-view')?.value==='real';
}
async function applyRoute(route,context={}){
  const id=++generation,params=new URLSearchParams(view.location.search);
  const legacyArea=!params.has('secao')?({'#predictions-section':'picks','#central-navigation':'tables','#pitch':'pitches','#players-section':'players'}[view.location.hash]):null;
  const section=params.get('tv')==='1'?'tv':legacyArea|| (allowed.has(route.section)?route.section:'news');
  const areaChanged=section!==activeArea;activeArea=section;
  pendingClub=route.clubId?{clubId:route.clubId,competition:route.clubCompetition}:null;
  sports?.setSelectedClubContext(pendingClub);
  const tableDetail=validTableDetail(route.tableCompetition,route.tableSeason),tableKey=tableDetail?`${tableDetail.competition}:${tableDetail.season}`:'';
  // Cancel an unconsumed action if its target/club was abandoned while lazy
  // loading. Already applied URL table choices remain durable across areas.
  if(pendingCompetition&&pendingCompetition.key===tableKey&&(section!=='tables'||pendingCompetition.clubId!==(route.clubId||''))){pendingCompetition=null;navigateNews({tableCompetition:'',tableSeason:''},{replace:true,view});return;}
  const wantsTable=section==='tables'&&tableDetail&&(tableKey!==activatedTableKey||activatedArea!=='tables');
  pendingCompetition=wantsTable?{detail:tableDetail,key:tableKey,clubId:route.clubId||'',generation:id}:null;
  const tableCleared=section==='tables'&&!tableKey&&Boolean(activatedTableKey);
  if(section!=='tv'||(pendingBordero&&pendingBordero.clubId!==(route.clubId||'')))pendingBordero=null;
  const competitionIntent=pendingCompetition,borderoIntent=pendingBordero;
  if(competitionIntent)competitionIntent.generation=id;
  if(borderoIntent)borderoIntent.generation=id;
  showArea(section);
  if(section!=='news'||route.broadcast){
    const alreadyLoaded=Boolean(sports);
    try{const module=await ensureSports();if(id!==generation)return;
      module.setSelectedClubContext(pendingClub);
      const clubId=pendingClub?.clubId||'',clubChanged=Boolean(clubId)&&clubId!==activatedClubId;
      const hasCompetition=section==='tables'&&competitionIntent===pendingCompetition&&competitionIntent?.generation===id;
      const competitionAlreadyApplied=hasCompetition&&tableAlreadySelected(competitionIntent.detail);
      const resetDefault=section==='tables'&&tableCleared&&!clubId;
      const hasBordero=section==='tv'&&borderoIntent===pendingBordero&&borderoIntent?.generation===id;
      if(section!==activatedArea||(section==='tables'&&clubChanged&&!tableDetail)||Boolean(route.broadcast)!==activatedBroadcast||hasCompetition&&!competitionAlreadyApplied||hasBordero||tableCleared){
        module.activateSiteSection(section,{scroll:false,updateHistory:false,preserveBroadcast:context.reason==='initial',preserveStandings:hasCompetition||resetDefault,refresh:alreadyLoaded&&!hasCompetition&&!resetDefault});
        activatedArea=section;activatedClubId=clubId;activatedBroadcast=Boolean(route.broadcast);
      }else if(!clubId)activatedClubId='';
      if(hasCompetition){pendingCompetition=null;activatedTableKey=competitionIntent.key;if(!competitionAlreadyApplied)doc.dispatchEvent(new CustomEvent('catimba:competition',{detail:{...competitionIntent.detail,fromPortal:true}}));}
      else if(tableCleared){activatedTableKey='';if(resetDefault)doc.dispatchEvent(new CustomEvent('catimba:competition',{detail:{competition:'brasileirao',season:'2026',fromPortal:true}}));}
      if(hasBordero){pendingBordero=null;doc.dispatchEvent(new CustomEvent('catimba:borderos-club',{detail:{...borderoIntent.detail,fromPortal:true}}));}
    }catch{}
  }else if(sports&&activatedArea!=='news'){sports.activateSiteSection('news',{scroll:false,refresh:false,updateHistory:false});activatedArea='news';activatedClubId=pendingClub?.clubId||'';activatedBroadcast=false;}
  if(context.reason==='push'&&areaChanged&&!route.article){view.requestAnimationFrame?.(()=>{if(id===generation)doc.getElementById('main-content')?.scrollIntoView({block:'start'});});}
}
subscribeNewsRoute(applyRoute,{view});
doc.addEventListener('catimba:navigate',event=>{const section=event.detail?.section;if(allowed.has(section))navigateArea(section,{view});});
doc.addEventListener('catimba:club-selected',event=>{pendingClub=event.detail?.clubId?event.detail:null;});
function requestSportsIntent(event,section){
  if(event.detail?.fromPortal)return;
  // The portal owns the transition; the motor receives one replay in its target area.
  event.stopImmediatePropagation();
  if(section==='tables'){
    const detail=validTableDetail(event.detail?.competition,event.detail?.season);if(!detail)return;
    pendingBordero=null;const previousGeneration=generation,route=navigateNews({section:'tables',article:'',tableCompetition:detail.competition,tableSeason:detail.season},{view});
    if(generation===previousGeneration&&route.section==='tables'&&!isNewsRouteClosing(view)&&activatedTableKey!==`${detail.competition}:${detail.season}`)void applyRoute(route,{reason:'intent'});
    return;
  }
  const intent={detail:{...event.detail},clubId:pendingClub?.clubId||'',generation:null};
  pendingCompetition=section==='tables'?intent:null;pendingBordero=section==='tv'?intent:null;
  const previousGeneration=generation,route=navigateArea(section,{view});
  if(generation===previousGeneration&&route.section===section&&!isNewsRouteClosing(view))void applyRoute(route,{reason:'intent'});
}
doc.addEventListener('catimba:competition',event=>requestSportsIntent(event,'tables'));
doc.addEventListener('catimba:borderos-club',event=>requestSportsIntent(event,'tv'));
// Target change handlers in the existing motor run before document bubbling.
// Persist their resulting selection, rather than issuing a second table fetch.
doc.addEventListener('change',event=>{
  if(activeArea!=='tables'||!sports||!['competition','season','standings-season','competition-area','competition-region','competition-state','competition-city'].includes(event.target?.id))return;
  const detail=validTableDetail(doc.getElementById('competition')?.value,doc.getElementById('season')?.value);if(!detail)return;
  navigateNews({tableCompetition:detail.competition,tableSeason:detail.season},{view});
});
doc.querySelector('[data-portal-search]')?.addEventListener('click',()=>{
  navigateArea('news',{view});
  const search=doc.querySelector('.news-toolbar input[aria-label="Buscar notícia"]');search?.focus();search?.scrollIntoView({block:'center'});
});
const migrationRoom=doc.getElementById('domain-migration-room');
const migrationPanel=migrationRoom?mountDomainMigrationAdapter(migrationRoom,{loadSports:ensureSports,document:doc,view}):null;
if(migrationPanel&&!doc.querySelector('[data-domain-migration-link]')){
  const link=doc.createElement('a');link.href='?secao=picks#domain-migration';link.textContent=doc.body?.dataset?.picksMode==='shared'?'Dados deste navegador':'Backup para novo domínio';link.setAttribute('data-domain-migration-link','');
  doc.querySelector('.portal-footer nav')?.append(link);
}
async function openMigration(){
  const editor=Array.from(doc.querySelectorAll('.news-reader-editor')).find(node=>!node.hidden);
  if(editor){
    let note=editor.querySelector('.domain-migration-pending-note');
    if(!note){note=doc.createElement('p');note.className='domain-migration-pending-note';note.setAttribute('role','alert');editor.append(note);}
    note.textContent='Salve o rascunho e feche o editor antes de abrir o backup de migração. O texto foi mantido nesta tela.';
    editor.querySelector('button[type="submit"]')?.focus();note.scrollIntoView?.({block:'nearest'});return;
  }
  navigateArea('picks',{view});
  const intentGeneration=generation;
  try{
    await ensureSports();
    await new Promise(resolve=>view.requestAnimationFrame?view.requestAnimationFrame(resolve):resolve());
    if(activeArea==='picks'&&generation===intentGeneration)migrationPanel?.open();
  }catch{}
}
doc.querySelector('[data-domain-migration-link]')?.addEventListener('click',event=>{
  if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();void openMigration();
});
if(view.location.hash==='#domain-migration')void openMigration();
const loadAudience=()=>import('./audience.js?v=20261201-dominio-1');
// The visible numbers use the existing single-session guard and actual sources.
void loadAudience().then(({mountAudience})=>{const room=doc.getElementById('audience-room');if(room)mountAudience(room,{location:view.location});}).catch(()=>{});
if(['#clubs-section','#club-directory-container','#club-selection'].includes(view.location.hash)){doc.getElementById('club-selection').open=true;}
let stopBroadcastBroker=()=>{};
stopBroadcastBroker=subscribeNewsBroadcastRequests(async id=>{
  if(sports)return;
  stopBroadcastBroker();
  try{await ensureSports();requestNewsBroadcast(id);}catch{}
});

// The account entry reuses the portal's only motor promise; no second app is created.
let integratedPicksTask=null;
function prepareIntegratedPicks(){
 const headerContainer=doc.getElementById('account-access'),panelContainer=doc.getElementById('shared-picks-panel');
 if(!headerContainer||!panelContainer||doc.body?.dataset?.picksMode!=='shared')return Promise.resolve(null);
 if(integratedPicksTask)return integratedPicksTask;
 integratedPicksTask=Promise.all([ensureSports(),import('./shared-picks/shared-picks-entry.js?v=20261202-acesso-diagnostico-1'),import('./shared-picks/shared-picks-service.js?v=20261202-google-popup-1'),import('./shared-picks/shared-picks-config.js?v=20261202-palpites-1')]).then(([app,entry,service,settings])=>{
  const config=settings.SHARED_PICKS_CONFIG;let storage=null;try{storage=view.localStorage;}catch{}
  return entry.mountIntegratedSharedPicks({app,loadService:service.loadIntegratedSharedService,roomId:config.roomId,fixtureIds:[...config.fixtureIds],headerContainer,panelContainer,storage});
 }).catch(()=>{integratedPicksTask=null;headerContainer.replaceChildren();const retry=doc.createElement('button');retry.type='button';retry.className='catimba-shared-account__button';retry.textContent='Tentar entrar';retry.setAttribute('aria-label','Tentar preparar entrada com Google');retry.addEventListener('click',()=>{retry.disabled=true;void prepareIntegratedPicks();});headerContainer.append(retry);return null;});
 return integratedPicksTask;
}
// Prepare outside the click stack. The Google popup still requires a later explicit click.
void prepareIntegratedPicks();
