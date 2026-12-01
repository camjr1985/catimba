import {mountSiteNavigation} from './site-navigation.js?v=20261130-cux';
import {isNewsRouteClosing,navigateArea,subscribeNewsRoute} from './news-routing.js?v=20261201-dominio-1';
import {subscribeNewsBroadcastRequests,requestNewsBroadcast} from './news-store.js?v=20261130-noticias-tv';
import {mountDomainMigrationAdapter} from './domain-migration-adapter.js?v=20261201-migracao-backup-2';

const doc=document,view=doc.defaultView||window,allowed=new Set(['news','tables','picks','tv','players','pitches']);
// Freeze relative assets/fetches at the project root even when history uses article paths.
if(!doc.querySelector('base')){const base=doc.createElement('base');base.href=new URL('./',import.meta.url).href;doc.head.prepend(base);}
let sportsPromise=null,sports=null,pendingClub=null,pendingCompetition=null,pendingBordero=null,generation=0,activeArea=null,activatedArea=null,activatedClubId='',activatedBroadcast=false;
const navigation=mountSiteNavigation(doc.getElementById('site-sections-menu'),{onSelect:section=>navigateArea(section,{view})});
function showArea(section,{openClubPicker=false}={}){
  if(!allowed.has(section))section='news';
  for(const node of doc.querySelectorAll('[data-site-sections]'))node.hidden=!node.dataset.siteSections.split(' ').includes(section);
  doc.body.dataset.siteSection=section;navigation.setActive(section);
  const picker=doc.getElementById('club-selection');if(openClubPicker&&section==='tables'&&pendingClub)picker.open=true;
}
async function ensureSports(){
  if(!sportsPromise)sportsPromise=import('./app.js?v=20261201-dominio-1').then(module=>{
    sports=module;
    module.setSelectedClubContext(pendingClub);
    return module;
  }).catch(error=>{sportsPromise=null;const notice=doc.getElementById('storage-notice');notice.hidden=false;notice.textContent='Não foi possível abrir esta área agora. As notícias e os links das fontes continuam disponíveis.';throw error;});
  return sportsPromise;
}
async function applyRoute(route,context={}){
  const id=++generation,params=new URLSearchParams(view.location.search);
  const legacyArea=!params.has('secao')?({'#predictions-section':'picks','#central-navigation':'tables','#pitch':'pitches','#players-section':'players'}[view.location.hash]):null;
  const section=params.get('tv')==='1'?'tv':legacyArea|| (allowed.has(route.section)?route.section:'news');
  const areaChanged=section!==activeArea;activeArea=section;
  pendingClub=route.clubId?{clubId:route.clubId,competition:route.clubCompetition}:null;
  sports?.setSelectedClubContext(pendingClub);
  if(section!=='tables'||(pendingCompetition&&pendingCompetition.clubId!==(route.clubId||'')))pendingCompetition=null;
  if(section!=='tv'||(pendingBordero&&pendingBordero.clubId!==(route.clubId||'')))pendingBordero=null;
  const competitionIntent=pendingCompetition,borderoIntent=pendingBordero;
  if(competitionIntent)competitionIntent.generation=id;
  if(borderoIntent)borderoIntent.generation=id;
  showArea(section,{openClubPicker:areaChanged});
  if(section!=='news'||route.broadcast){
    const alreadyLoaded=Boolean(sports);
    try{const module=await ensureSports();if(id!==generation)return;
      module.setSelectedClubContext(pendingClub);
      const clubId=pendingClub?.clubId||'',clubChanged=Boolean(clubId)&&clubId!==activatedClubId;
      const hasCompetition=section==='tables'&&competitionIntent===pendingCompetition&&competitionIntent?.generation===id;
      const hasBordero=section==='tv'&&borderoIntent===pendingBordero&&borderoIntent?.generation===id;
      if(section!==activatedArea||(section==='tables'&&clubChanged)||Boolean(route.broadcast)!==activatedBroadcast||hasCompetition||hasBordero){
        module.activateSiteSection(section,{scroll:false,updateHistory:false,preserveBroadcast:context.reason==='initial',preserveStandings:hasCompetition,refresh:alreadyLoaded&&!hasCompetition});
        activatedArea=section;activatedClubId=clubId;activatedBroadcast=Boolean(route.broadcast);
      }else if(!clubId)activatedClubId='';
      if(hasCompetition){pendingCompetition=null;doc.dispatchEvent(new CustomEvent('catimba:competition',{detail:{...competitionIntent.detail,fromPortal:true}}));}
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
  const intent={detail:{...event.detail},clubId:pendingClub?.clubId||'',generation:null};
  pendingCompetition=section==='tables'?intent:null;pendingBordero=section==='tv'?intent:null;
  const previousGeneration=generation,route=navigateArea(section,{view});
  if(generation===previousGeneration&&route.section===section&&!isNewsRouteClosing(view))void applyRoute(route,{reason:'intent'});
}
doc.addEventListener('catimba:competition',event=>requestSportsIntent(event,'tables'));
doc.addEventListener('catimba:borderos-club',event=>requestSportsIntent(event,'tv'));
doc.querySelector('[data-portal-search]')?.addEventListener('click',()=>{
  navigateArea('news',{view});
  const search=doc.querySelector('.news-toolbar input[aria-label="Buscar notícia"]');search?.focus();search?.scrollIntoView({block:'center'});
});
const migrationRoom=doc.getElementById('domain-migration-room');
const migrationPanel=migrationRoom?mountDomainMigrationAdapter(migrationRoom,{loadSports:ensureSports,document:doc,view}):null;
if(migrationPanel&&!doc.querySelector('[data-domain-migration-link]')){
  const link=doc.createElement('a');link.href='?secao=picks#domain-migration';link.textContent='Backup para novo domínio';link.setAttribute('data-domain-migration-link','');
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
const channels=doc.getElementById('portal-channels');let audience=false;
const loadAudience=()=>import('./audience.js?v=20261201-dominio-1');
// Count the public visit independently of opening the optional numbers panel.
// The same module/session guard is reused by its later visual mount.
void loadAudience().then(api=>{if(api.isAudienceProduction(view.location))return api.readPublicVisits({location:view.location});}).catch(()=>{});
for(const disclosure of [channels,doc.getElementById('audience-disclosure')])disclosure?.addEventListener('toggle',()=>{if(disclosure.open&&!audience){audience=true;void loadAudience().then(({mountAudience})=>mountAudience(doc.getElementById('audience-room'))).catch(()=>{audience=false;});}});
if(['#clubs-section','#club-directory-container','#club-selection'].includes(view.location.hash)){doc.getElementById('club-selection').open=true;}
let stopBroadcastBroker=()=>{};
stopBroadcastBroker=subscribeNewsBroadcastRequests(async id=>{
  if(sports)return;
  stopBroadcastBroker();
  try{await ensureSports();requestNewsBroadcast(id);}catch{}
});
