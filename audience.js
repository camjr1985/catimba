import {PUBLIC_VISITS,parsePublicVisitCount,validVisitSnapshot,registeredVisitTotal} from './audience-counter-config.js?v=t1612';
const COUNTER=PUBLIC_VISITS.readUrl,SESSION_KEY=PUBLIC_VISITS.sessionKey,VISIT_CACHE_KEY=PUBLIC_VISITS.cacheKey;
const AUDIENCE_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/audience-feed/audience-data.json';
const CHANNELS=Object.freeze([{handle:'resenhaesportesmais',channelId:'UC1PWCYHFa-T7z7SuWGU8ENw',name:'Resenha Esportes+'},{handle:'tibacast',channelId:'UCx-W-a8cwn3ejV_BtELyABQ',name:'TIBA CAST'}]);
let attempted=false,visitRequest=null,lastVisitSnapshot=null;
function sessionStorageOrNull(){try{return globalThis.sessionStorage||null;}catch{return null;}}
export function getLastPublicVisits(storage=sessionStorageOrNull(),now=Date.now()){
 const valid=value=>validVisitSnapshot(value,now);
 let cached=valid(lastVisitSnapshot)?lastVisitSnapshot:null;try{const raw=storage?.getItem(VISIT_CACHE_KEY);if(typeof raw==='string'&&raw.length<1000){const value=JSON.parse(raw);if(valid(value)&&(!cached||Date.parse(value.checkedAt)>Date.parse(cached.checkedAt)))cached=value;}}catch{}
 return cached?{...cached}:null;
}
export function chooseAudienceSnapshot(candidates,{now=Date.now()}={}){
 return candidates.filter(data=>data?.version===1&&Array.isArray(data.channels)&&data.channels.length===2&&new Set(data.channels.map(row=>row.channelId)).size===2&&Number.isFinite(Date.parse(data.updatedAt))&&Date.parse(data.updatedAt)<=now+300000&&data.channels.every(row=>CHANNELS.some(channel=>channel.handle===row.handle&&channel.channelId===row.channelId)&&row.sourceUrl===`https://www.youtube.com/@${row.handle}`)).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]||null;
}
export async function loadAudienceSnapshot(fetcher=globalThis.fetch){
 const results=await Promise.allSettled(['./audience-data.json',AUDIENCE_URL].map(async url=>{const response=await fetcher(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('Fonte indisponível');return response.json();}));
 return chooseAudienceSnapshot(results.filter(result=>result.status==='fulfilled').map(result=>result.value));
}
export function isAudienceProduction(location){const legacy=location?.hostname==='camjr1985.github.io'&&/^\/catimba(?:\/|$)/.test(location.pathname),custom=['catimbafutebol.com.br','www.catimbafutebol.com.br'].includes(location?.hostname);return location?.protocol==='https:'&&(legacy||custom)&&!new URLSearchParams(location.search||'').has('transmissao');}
export async function readPublicVisits({fetcher=globalThis.fetch,location=globalThis.location,storage=sessionStorageOrNull(),readOnly=false}={}){
 const live=isAudienceProduction(location);
 if(visitRequest)return visitRequest;
 let recorded=false;try{recorded=Boolean(storage?.getItem(SESSION_KEY));}catch{}
 const increment=!readOnly&&live&&!recorded&&!attempted;
 if(increment){
  // Mark before I/O: a timed-out increment may already have reached the service.
  attempted=true;try{storage?.setItem(SESSION_KEY,new Date().toISOString());}catch{}
 }
 visitRequest=(async()=>{
  const url=increment?PUBLIC_VISITS.incrementUrl:COUNTER;
  const response=await fetcher(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Contador indisponível');
  const data=await response.json();
  const value=parsePublicVisitCount(data);
  if(live){const previous=getLastPublicVisits(storage);if(previous&&value<previous.value)throw Error('Contagem inferior à última consulta válida');lastVisitSnapshot={version:1,counter:COUNTER,value,checkedAt:new Date().toISOString()};try{storage?.setItem(VISIT_CACHE_KEY,JSON.stringify(lastVisitSnapshot));}catch{}}
  return value;
 })();
 try{return await visitRequest;}finally{visitRequest=null;}
}
export function mountAudience(container,{fetcher=globalThis.fetch,location=globalThis.location,storage=sessionStorageOrNull(),view=container.ownerDocument?.defaultView||globalThis}={}){
 const doc=container.ownerDocument||document;let destroyed=false,started=false,timer=null,failures=0,visitTask=null,lastAttempt=-Infinity;
 const later=typeof view.setTimeout==='function'?view.setTimeout.bind(view):null,cancel=typeof view.clearTimeout==='function'?view.clearTimeout.bind(view):null;
 const make=(tag,className,text)=>{const element=doc.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element;};
 container.className=[container.className,'audience-strip'].filter(Boolean).join(' ');container.setAttribute('aria-label','Audiência e canais');
 const initial=getLastPublicVisits(storage),visits=make('div','audience-card audience-card--visits'),visitValue=make('strong','audience-value',new Intl.NumberFormat('pt-BR').format(registeredVisitTotal(initial?.value||0)));
 const visitTitle=make('span','audience-label','Visitas registradas desde 30/11/2026');
 const visitHint=make('small','audience-note','Atualizando a contagem por sessão do navegador.');
 const visitHistory=make('small','audience-note','Total parcial confirmado. Intervalo sem dados: 03/12 a 16/12.');
 visits.append(visitTitle,visitValue,visitHint,visitHistory);
 const cards=CHANNELS.map(channel=>{
  const card=make('a','audience-card audience-card--youtube');card.href=`https://www.youtube.com/@${channel.handle}`;card.target='_blank';card.rel='noopener noreferrer';
  const name=make('span','audience-label',channel.name),value=make('strong','audience-value','—'),hint=make('small','audience-note','YouTube · consultar canal');card.append(name,value,hint);return {card,value,hint,channel};
 });
 container.replaceChildren(visits,...cards.map(row=>row.card));
 function stop(){if(timer!==null){cancel?.(timer);timer=null;}}
 function schedule(){stop();if(destroyed||doc.hidden||!later)return;const delay=failures?Math.min(300000,30000*2**Math.min(failures-1,4)):120000;timer=later(()=>{timer=null;if(!doc.hidden)void refreshVisits(true);},delay);timer?.unref?.();}
 function unavailable(){const cached=getLastPublicVisits(storage);visitValue.textContent=new Intl.NumberFormat('pt-BR').format(registeredVisitTotal(cached?.value||0));visitHint.textContent=cached?`Última contagem válida: ${new Date(cached.checkedAt).toLocaleString('pt-BR')}. Serviço indisponível; nova consulta automática.`:'Registro histórico confirmado. A contagem atual está indisponível; nova consulta automática.';}
 function refreshVisits(readOnly){
  if(destroyed)return Promise.resolve();if(visitTask)return visitTask;stop();lastAttempt=Date.now();
  const task=(async()=>{try{const value=await readPublicVisits({fetcher,location,storage,readOnly});if(destroyed)return;failures=0;visitValue.textContent=new Intl.NumberFormat('pt-BR').format(registeredVisitTotal(value));visitHint.textContent='Atualização automática · visitas por sessão do navegador.';}catch{if(destroyed)return;failures++;unavailable();}finally{visitTask=null;schedule();}})();visitTask=task;return task;
 }
 async function refreshChannels(){
  let data=null;try{data=await loadAudienceSnapshot(fetcher);}catch{}if(destroyed)return;
  const backup=data?.visits?.lastKnown;
  if(isAudienceProduction(location)&&validVisitSnapshot(backup)){const previous=getLastPublicVisits(storage);if(!previous||backup.value>previous.value||backup.value===previous.value&&Date.parse(backup.checkedAt)>Date.parse(previous.checkedAt)){lastVisitSnapshot={...backup};try{storage?.setItem(VISIT_CACHE_KEY,JSON.stringify(backup));}catch{}}if(failures)unavailable();}
  for(const row of cards){
   const source=data?.channels?.find(item=>item.channelId===row.channel.channelId&&item.handle===row.channel.handle);
   const stamp=Date.parse(source?.checkedAt),valid=Number.isFinite(stamp)&&stamp<=Date.now()+300000&&Date.now()-stamp<=172800000;
   if(valid&&typeof source.subscriberCountText==='string'&&source.subscriberCountText.length<100){
    row.value.textContent=source.subscriberCountText;
    row.hint.textContent=`YouTube${source.approximate?' · aproximado':''} · ${new Date(stamp).toLocaleDateString('pt-BR')}`;
   }else{row.value.textContent='Indisponível';row.hint.textContent='YouTube · consultar inscritos no canal';}
  }
 }
 function refresh(){if(destroyed)return Promise.resolve();const readOnly=started;started=true;return Promise.allSettled([refreshVisits(readOnly),refreshChannels()]);}
 const onReturn=()=>{if(destroyed)return;if(doc.hidden){stop();return;}if(Date.now()-lastAttempt>=15000)void refreshVisits(true);else schedule();};
 doc.addEventListener?.('visibilitychange',onReturn);view.addEventListener?.('focus',onReturn);view.addEventListener?.('pageshow',onReturn);
 const ready=refresh();return {ready,refresh,destroy(){destroyed=true;stop();doc.removeEventListener?.('visibilitychange',onReturn);view.removeEventListener?.('focus',onReturn);view.removeEventListener?.('pageshow',onReturn);}};
}
