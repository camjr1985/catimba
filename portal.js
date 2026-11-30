import {mountSiteNavigation} from './site-navigation.js?v=20261130-cux';
import {navigateArea,subscribeNewsRoute} from './news-routing.js?v=20261130-cux';
import {subscribeNewsBroadcastRequests,requestNewsBroadcast} from './news-store.js?v=20261130-noticias-tv';

const doc=document,view=doc.defaultView||window,allowed=new Set(['news','tables','picks','tv','players','pitches']);
// Freeze relative assets/fetches at the project root even when history uses article paths.
if(!doc.querySelector('base')){const base=doc.createElement('base');base.href=new URL('./',import.meta.url).href;doc.head.prepend(base);}
let sportsPromise=null,sports=null,pendingClub=null,pendingCompetition=null,pendingBordero=null,generation=0,activeArea=null;
const navigation=mountSiteNavigation(doc.getElementById('site-sections-menu'),{onSelect:section=>navigateArea(section,{view})});
function showArea(section){
  if(!allowed.has(section))section='news';
  for(const node of doc.querySelectorAll('[data-site-sections]'))node.hidden=!node.dataset.siteSections.split(' ').includes(section);
  doc.body.dataset.siteSection=section;navigation.setActive(section);
  const picker=doc.getElementById('club-selection');if(section==='tables'&&pendingClub)picker.open=true;
}
async function ensureSports(){
  if(!sportsPromise)sportsPromise=import('./app.js?v=20261130-cux').then(module=>{
    sports=module;
    if(pendingClub)doc.dispatchEvent(new CustomEvent('catimba:club-selected',{detail:pendingClub}));
    return module;
  }).catch(error=>{sportsPromise=null;const notice=doc.getElementById('storage-notice');notice.hidden=false;notice.textContent='Não foi possível abrir esta área agora. As notícias e os links das fontes continuam disponíveis.';throw error;});
  return sportsPromise;
}
async function applyRoute(route,context={}){
  const id=++generation,params=new URLSearchParams(view.location.search);
  const legacyArea=!params.has('secao')?({'#predictions-section':'picks','#central-navigation':'tables','#pitch':'pitches','#players-section':'players'}[view.location.hash]):null;
  const section=params.get('tv')==='1'?'tv':legacyArea|| (allowed.has(route.section)?route.section:'news');
  const areaChanged=section!==activeArea;activeArea=section;showArea(section);
  if(section!=='news'||route.broadcast){
    try{const module=await ensureSports();if(id!==generation)return;
      module.activateSiteSection(section,{scroll:false,updateHistory:false,preserveBroadcast:context.reason==='initial'});
      if(pendingCompetition){const detail=pendingCompetition;pendingCompetition=null;doc.dispatchEvent(new CustomEvent('catimba:competition',{detail:{...detail,fromPortal:true}}));}
      if(pendingBordero){const detail=pendingBordero;pendingBordero=null;doc.dispatchEvent(new CustomEvent('catimba:borderos-club',{detail:{...detail,fromPortal:true}}));}
    }catch{}
  }else if(sports){sports.activateSiteSection('news',{scroll:false,refresh:false,updateHistory:false});}
  if(context.reason==='push'&&areaChanged&&!route.article){view.requestAnimationFrame?.(()=>{if(id===generation)doc.getElementById('main-content')?.scrollIntoView({block:'start'});});}
}
subscribeNewsRoute(applyRoute,{view});
doc.addEventListener('catimba:navigate',event=>{const section=event.detail?.section;if(allowed.has(section))navigateArea(section,{view});});
doc.addEventListener('catimba:club-selected',event=>{pendingClub=event.detail?.clubId?event.detail:null;});
doc.addEventListener('catimba:competition',event=>{if(event.detail?.fromPortal||sports)return;pendingCompetition=event.detail;navigateArea('tables',{view});});
doc.addEventListener('catimba:borderos-club',event=>{if(event.detail?.fromPortal||sports)return;pendingBordero=event.detail;navigateArea('tv',{view});});
doc.querySelector('[data-portal-search]')?.addEventListener('click',()=>{
  navigateArea('news',{view});
  const search=doc.querySelector('.news-toolbar input[aria-label="Buscar notícia"]');search?.focus();search?.scrollIntoView({block:'center'});
});
const channels=doc.getElementById('portal-channels');let audience=false;
for(const disclosure of [channels,doc.getElementById('audience-disclosure')])disclosure?.addEventListener('toggle',()=>{if(disclosure.open&&!audience){audience=true;void import('./audience.js?v=20261130-todas-series').then(({mountAudience})=>mountAudience(doc.getElementById('audience-room'))).catch(()=>{audience=false;});}});
if(['#clubs-section','#club-directory-container','#club-selection'].includes(view.location.hash)){doc.getElementById('club-selection').open=true;}
let stopBroadcastBroker=()=>{};
stopBroadcastBroker=subscribeNewsBroadcastRequests(async id=>{
  if(sports)return;
  stopBroadcastBroker();
  try{await ensureSports();requestNewsBroadcast(id);}catch{}
});
