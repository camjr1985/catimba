import {normalizeNews,chooseNewsSnapshot} from './news.js?v=d1207c';
import {getNewsClub} from './news-clubs.js?v=20261201-dominio-1';
import {getNewsEditorial,loadNewsEditorial,subscribeNewsEditorial} from './news-reader.js?v=20261203-medicao-1';
import {newsHref} from './news-routing.js?v=20261201-navegacao-1';
import {requestJSON} from './news-platform.js?v=20261130-cux';
import {formatNewsPublication} from './news-time.js?v=20261202-contexto-noticias-1';
import {createClubLogo} from './club-logos.js?v=20261201-dominio-1';
import {createJornalDataLoader} from './jornal-expresso-data.js?v=20261207-jornal-1';
import {MARKET_TYPES,MARKET_STATUSES,validateMarketCuration,selectMarketNews} from './market-news.js?v=m1112';

const NEWS_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/news-feed/news-data.json';
export function mountMarketPage(root,{fetchJSON=requestJSON,view=root.ownerDocument.defaultView,now=Date.now}={}){
 const doc=root.ownerDocument,$=selector=>root.querySelector(selector),form=$('#market-filters'),fields=$('#market-fields'),club=$('#market-club'),type=$('#market-type'),status=$('#market-stage'),query=$('#market-query'),list=$('#market-list'),message=$('#market-message'),stamp=$('#market-edition'),count=$('#market-count'),more=$('#market-more'),apply=$('#market-apply'),refresh=$('#market-refresh'),fallback=$('#market-fallback');
 let data=null,source='',records=new Map(),interacted=false,pending=null,destroyed=false,busy=null,timer=null,limit=12,editorialPending=false,lastReturn=0,initialized=false;
 const make=(tag,text,className)=>{const el=doc.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
 const params=new URL(view.location.href).searchParams;
 query.value=(params.get('q')||'').replace(/[\u0000-\u001f]/g,' ').slice(0,100);type.value=Object.hasOwn(MARKET_TYPES,params.get('tipo'))?params.get('tipo'):'';status.value=Object.hasOwn(MARKET_STATUSES,params.get('andamento'))?params.get('andamento'):'';
 let selectedClub=getNewsClub(params.get('clube'))?.id||'';
 const filters=()=>({clubId:club.value||selectedClub,type:type.value,status:status.value,query:query.value});
 function saveFilters(){const url=new URL(view.location.href);for(const [key,value]of [['clube',club.value],['tipo',type.value],['andamento',status.value],['q',query.value.trim()]])value?url.searchParams.set(key,value):url.searchParams.delete(key);try{view.history.replaceState(view.history.state,'',url.href);}catch{}}
 function clubOptions(rows){const ids=new Set(rows.flatMap(row=>row.item.clubIds||[]));if(selectedClub)ids.add(selectedClub);const clubs=[...ids].map(getNewsClub).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));const all=make('option','Todos');all.value='';club.replaceChildren(all,...clubs.map(c=>{const el=make('option',c.name);el.value=c.id;return el;}));club.value=selectedClub;}
 const shorter=(text,max=300)=>text.length>max?text.slice(0,max).replace(/\s+\S*$/,'')+'…':text;
 function card(row,index){
  const {item}=row,article=make('article',undefined,'market-card'+(index===0?' market-card--lead':''));article.dataset.marketId=item.id;
  const top=make('div',undefined,'market-card__top'),label=make('span',row.types.map(t=>MARKET_TYPES[t]).join(' · '),'market-type'),badge=make('span',MARKET_STATUSES[row.status],'market-stage market-stage--'+row.status);badge.title='Situação descrita na fonte identificada abaixo';top.append(label,badge);article.append(top);
  const editorial=getNewsEditorial(item),own=editorial?.kind==='catimba-summary',canRead=Boolean(editorial?.paragraphs?.some(p=>p.trim())||item.sourceBrief);
  const title=make('h3'),link=make('a',item.title);link.href=canRead?newsHref({section:'news',article:item.id,clubId:'',query:'',production:false},{view}):item.url;if(canRead)link.dataset.marketRead='';else{link.target='_blank';link.rel='noopener noreferrer';}title.append(link);article.append(title);
  const byline=make('p',undefined,'market-byline'),time=make('time',formatNewsPublication(item));time.dateTime=item.publishedAt;byline.append(make('span',item.sourceName+' · '),time);article.append(byline);
  if(row.media){const figure=make('figure'),image=make('img');image.src=row.media.url;image.alt=row.media.context;image.width=640;image.height=360;image.loading='lazy';image.addEventListener('error',()=>figure.remove());figure.append(image,make('figcaption',row.media.credit+' · '+row.media.context));article.append(figure);}
  let text='',kind='';
  if(own){text=editorial.paragraphs[0];kind='Resumo do Catimba';}else if(row.note){text=row.note;kind='Contexto da notícia';}else if(editorial?.paragraphs?.[0]||item.sourceBrief){text=editorial?.paragraphs?.[0]||item.sourceBrief;kind='Extrato da fonte';}
  if(text){const body=make('div',undefined,'market-card__reading');body.append(make('strong',kind),make('p',shorter(text)));article.append(body);}
  if(own&&editorial.commentary){const note=make('aside',undefined,'market-commentary');note.append(make('strong','Na resenha do Catimba'),make('p',shorter(editorial.commentary,200)));article.append(note);}
  const clubs=make('div',undefined,'market-clubs');for(const id of item.clubIds||[]){const c=getNewsClub(id);if(!c)continue;const button=make('button');button.type='button';button.setAttribute('aria-label','Filtrar notícias de '+c.name);button.append(createClubLogo(doc,c,{size:24}),make('span',c.name));button.addEventListener('click',()=>{selectedClub=c.id;club.value=c.id;filterChange();$('#market-results-title').focus({preventScroll:true});});clubs.append(button);}article.append(clubs);
  const actions=make('div',undefined,'market-card__actions'),read=make('a',canRead?'Ler no Catimba':'Ler reportagem original ↗');read.href=link.href;if(canRead)read.dataset.marketRead='';else{read.target='_blank';read.rel='noopener noreferrer';}const original=make('a','Fonte: '+item.sourceName+' ↗');original.href=item.url;original.target='_blank';original.rel='noopener noreferrer';original.setAttribute('aria-label','Fonte: '+item.sourceName+' · abrir publicação original em nova aba');actions.append(read,original);article.append(actions);return article;
 }
 function render({options=true}={}){
  if(destroyed||!data)return;const all=selectMarketNews(data.items,records,{now:now()});if(options)clubOptions(all);const rows=selectMarketNews(data.items,records,{now:now(),...filters()});fallback.hidden=true;fields.disabled=false;list.replaceChildren(...rows.slice(0,limit).map(card));count.textContent=rows.length+' notícia'+(rows.length===1?'':'s');more.hidden=rows.length<=limit;$('#market-empty').hidden=rows.length!==0;
  const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(data.updatedAt));stamp.textContent=(source==='feed'?'Feed atualizado em ':'Seleção conferida em ')+date+' (Lisboa)';
 }
 function filterChange(){if(destroyed)return;interacted=true;selectedClub=club.value;limit=12;saveFilters();render({options:false});}
 form.addEventListener('submit',event=>{event.preventDefault();filterChange();});for(const el of [club,type,status])el.addEventListener('change',filterChange);query.addEventListener('input',filterChange);form.addEventListener('focusin',()=>{interacted=true;});
 $('#market-clear').addEventListener('click',()=>{club.value='';selectedClub='';type.value='';status.value='';query.value='';filterChange();query.focus();});
 more.addEventListener('click',()=>{const old=limit;interacted=true;limit+=12;render({options:false});const first=list.children[old]?.querySelector('h3 a');first?.focus();});
 function offer(candidate,nextSource){
  const before=data?JSON.stringify(selectMarketNews(data.items,records,{now:now()}).map(r=>[r.item.id,r.item.title,r.item.publishedAt,r.status])):'',after=JSON.stringify(selectMarketNews(candidate.items,records,{now:now()}).map(r=>[r.item.id,r.item.title,r.item.publishedAt,r.status]));
  if(data&&before===after){data=candidate;source=nextSource;return;}
  if(data&&interacted){pending={data:candidate,source:nextSource};apply.hidden=false;return;}
  data=candidate;source=nextSource;render();
 }
 async function loadFeeds(){const out=await Promise.allSettled(['./news-data.json',NEWS_URL].map(async url=>normalizeNews(await fetchJSON(url,{cache:'no-store',timeoutMs:12000}),{now:now()})));return chooseNewsSnapshot(out.filter(r=>r.status==='fulfilled').map(r=>r.value));}
 async function refreshNews(){
  if(destroyed)return;if(busy)return busy;refresh.disabled=true;message.textContent='Procurando notícias…';
  busy=(async()=>{try{const candidate=await loadFeeds();if(destroyed)return;if(candidate){const next=source==='feed'&&data?chooseNewsSnapshot([data,candidate]):candidate;offer(next,'feed');message.textContent=pending?'Há notícias disponíveis para atualizar.':'Notícias carregadas.';}else message.textContent=data?'A consulta está indisponível. A última seleção foi mantida.':'Não foi possível consultar o feed. Os links da seleção abaixo continuam disponíveis.';}catch{if(!destroyed)message.textContent='Não foi possível atualizar agora.';}finally{busy=null;if(!destroyed)refresh.disabled=false;}})();return busy;
 }
 apply.addEventListener('click',()=>{if(pending){data=pending.data;source=pending.source;pending=null;}editorialPending=false;apply.hidden=true;render();message.textContent='Notícias atualizadas.';$('#market-results-title').focus({preventScroll:true});});
 refresh.addEventListener('click',()=>{interacted=true;void refreshNews();});
 const journalLoader=createJornalDataLoader({fetcher:view.fetch.bind(view),now,baseUrl:doc.baseURI});
 async function journal(){const value=await journalLoader.load();if(destroyed||!value)return;const link=$('#market-journal-link');link.href=value.video.watchUrl;link.target='_blank';link.rel='noopener noreferrer';$('#market-journal-title').textContent=value.video.title;const time=$('#market-journal-date');time.dateTime=value.video.publishedAt;time.textContent='Edição de '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short'}).format(new Date(value.video.publishedAt));time.hidden=false;}
 const unsubscribe=subscribeNewsEditorial(()=>{if(destroyed||!data)return;if(interacted){editorialPending=true;apply.hidden=false;}else render({options:false});});void loadNewsEditorial().catch(()=>{});
 function stop(){if(timer!==null){view.clearInterval(timer);timer=null;}}
 function visible(){if(destroyed||doc.hidden){stop();return;}if(!initialized)return;if(timer===null)timer=view.setInterval(()=>{if(!doc.hidden){void refreshNews();void journal();}},900000);if(Date.now()-lastReturn>60000){lastReturn=Date.now();void refreshNews();void journal();}}
 const onInteract=()=>{interacted=true;};root.addEventListener('pointerdown',onInteract);root.addEventListener('focusin',onInteract);
 doc.addEventListener('visibilitychange',visible);view.addEventListener('pageshow',visible);view.addEventListener('focus',visible);
 const ready=(async()=>{let seed=null;try{const raw=await fetchJSON('./market-curation-data.json?v=m1112',{cache:'no-store',timeoutMs:8000});records=validateMarketCuration(raw,{now:now()});seed=normalizeNews({version:1,updatedAt:raw.updatedAt,items:raw.items},{now:now()});}catch{}if(destroyed)return;if(seed&&!data){data=seed;source='selection';render();}await refreshNews();if(destroyed)return;initialized=true;lastReturn=Date.now();void journal();visible();})();
 return{ready,refresh:refreshNews,destroy(){destroyed=true;stop();unsubscribe();root.removeEventListener('pointerdown',onInteract);root.removeEventListener('focusin',onInteract);doc.removeEventListener('visibilitychange',visible);view.removeEventListener('pageshow',visible);view.removeEventListener('focus',visible);}};
}
if(typeof document!=='undefined'){const root=document.getElementById('market-main');if(root)mountMarketPage(root);}
