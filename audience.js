const COUNTER='https://counterapi.com/api/camjr1985.github.io/view/catimba-visits-since-20261130';
const SESSION_KEY='catimba:audience:visit-session:v1';
const AUDIENCE_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/audience-feed/audience-data.json';
const CHANNELS=Object.freeze([{handle:'resenhaesportesmais',channelId:'UC1PWCYHFa-T7z7SuWGU8ENw',name:'Resenha Esportes+'},{handle:'tibacast',channelId:'UCx-W-a8cwn3ejV_BtELyABQ',name:'TIBA CAST'}]);
let attempted=false,visitRequest=null;
function sessionStorageOrNull(){try{return globalThis.sessionStorage||null;}catch{return null;}}
export function chooseAudienceSnapshot(candidates,{now=Date.now()}={}){
 return candidates.filter(data=>data?.version===1&&Array.isArray(data.channels)&&data.channels.length===2&&new Set(data.channels.map(row=>row.channelId)).size===2&&Number.isFinite(Date.parse(data.updatedAt))&&Date.parse(data.updatedAt)<=now+300000&&data.channels.every(row=>CHANNELS.some(channel=>channel.handle===row.handle&&channel.channelId===row.channelId)&&row.sourceUrl===`https://www.youtube.com/@${row.handle}`)).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]||null;
}
export async function loadAudienceSnapshot(fetcher=globalThis.fetch){
 const results=await Promise.allSettled(['./audience-data.json',AUDIENCE_URL].map(async url=>{const response=await fetcher(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error('Fonte indisponível');return response.json();}));
 return chooseAudienceSnapshot(results.filter(result=>result.status==='fulfilled').map(result=>result.value));
}
export function isAudienceProduction(location){const legacy=location?.hostname==='camjr1985.github.io'&&/^\/catimba(?:\/|$)/.test(location.pathname),custom=['catimbafutebol.com.br','www.catimbafutebol.com.br'].includes(location?.hostname);return location?.protocol==='https:'&&(legacy||custom)&&!new URLSearchParams(location.search||'').has('transmissao');}
export async function readPublicVisits({fetcher=globalThis.fetch,location=globalThis.location,storage=sessionStorageOrNull()}={}){
 const live=isAudienceProduction(location);
 let recorded=false;try{recorded=Boolean(storage?.getItem(SESSION_KEY));}catch{}
 const increment=live&&!recorded&&!attempted;
 if(increment){
  // Mark before I/O: a timed-out increment may already have reached the service.
  attempted=true;try{storage?.setItem(SESSION_KEY,new Date().toISOString());}catch{}
 }
 if(visitRequest)return visitRequest;
 visitRequest=(async()=>{
  const url=COUNTER+(increment?'':'?readOnly=true');
  const response=await fetcher(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Contador indisponível');
  const data=await response.json();
  if(data.ns!=='camjr1985.github.io'||data.action!=='view'||data.key!=='catimba-visits-since-20261130'||!Number.isSafeInteger(data.value)||data.value<0)throw Error('Contagem inválida');
  return data.value;
 })();
 try{return await visitRequest;}finally{visitRequest=null;}
}
export function mountAudience(container,{fetcher=globalThis.fetch,location=globalThis.location,storage=sessionStorageOrNull()}={}){
 const doc=container.ownerDocument||document;let destroyed=false;
 const make=(tag,className,text)=>{const element=doc.createElement(tag);if(className)element.className=className;if(text!==undefined)element.textContent=text;return element;};
 container.className=[container.className,'audience-strip'].filter(Boolean).join(' ');container.setAttribute('aria-label','Audiência e canais');
 const visits=make('div','audience-card audience-card--visits'),visitValue=make('strong','audience-value','—');
 const visitTitle=make('span','audience-label','Visitas desde 30/11/2026');
 const visitHint=make('small','audience-note','Contagem pública por sessão do navegador.');
 visits.append(visitTitle,visitValue,visitHint);
 const cards=CHANNELS.map(channel=>{
  const card=make('a','audience-card audience-card--youtube');card.href=`https://www.youtube.com/@${channel.handle}`;card.target='_blank';card.rel='noopener noreferrer';
  const name=make('span','audience-label',channel.name),value=make('strong','audience-value','—'),hint=make('small','audience-note','YouTube · consultar canal');card.append(name,value,hint);return {card,value,hint,channel};
 });
 container.replaceChildren(visits,...cards.map(row=>row.card));
 async function refresh(){
  const tasks=await Promise.allSettled([readPublicVisits({fetcher,location,storage}),loadAudienceSnapshot(fetcher)]);
  if(destroyed)return;
  const [visitResult,channelResult]=tasks;
  visitValue.textContent=visitResult.status==='fulfilled'?new Intl.NumberFormat('pt-BR').format(visitResult.value):'Indisponível';
  visitHint.textContent=visitResult.status==='fulfilled'?'Contagem pública por sessão do navegador.':'A contagem pública está temporariamente indisponível.';
  const data=channelResult.status==='fulfilled'?channelResult.value:null;
  for(const row of cards){
   const source=data?.channels?.find(item=>item.channelId===row.channel.channelId&&item.handle===row.channel.handle);
   const stamp=Date.parse(source?.checkedAt),valid=Number.isFinite(stamp)&&stamp<=Date.now()+300000&&Date.now()-stamp<=172800000;
   if(valid&&typeof source.subscriberCountText==='string'&&source.subscriberCountText.length<100){
    row.value.textContent=source.subscriberCountText;
    row.hint.textContent=`YouTube${source.approximate?' · aproximado':''} · ${new Date(stamp).toLocaleDateString('pt-BR')}`;
   }else{row.value.textContent='Indisponível';row.hint.textContent='YouTube · consultar inscritos no canal';}
  }
 }
 const ready=refresh();return {ready,refresh,destroy(){destroyed=true;}};
}
