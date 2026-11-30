import {setNewsSnapshot,selectNews,subscribeNews,requestNewsBroadcast} from './news-store.js?v=20261130-noticias-tv';
import {NEWS_CLUBS,getNewsClub,inferNewsClubIds} from './news-clubs.js?v=20261130-todas-series';
import {REGIONS as BRAZIL_REGIONS,STATE_NAMES} from './football-regions.js?v=20261130-regioes';
import {COMPETITION_BY_ID} from './competition-config.js?v=20261130-todas-series';
import {openNewsReader,getNewsDisplay} from './news-reader.js?v=20261130-todas-series';
const NEWS_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/news-feed/news-data.json';
const CACHE_KEY='catimba:news:v1',FEATURE_KEY='catimba:news-featured:v1',FEATURE_LIST_KEY='catimba:news-featured:v2',CLUB_KEY='catimba:news-club:v1';
const SOURCES={ge:{name:'ge',hosts:['ge.globo.com']},palmeiras:{name:'Palmeiras · oficial',hosts:['www.palmeiras.com.br','palmeiras.com.br']}};
const REGIONS={brasil:'Brasil','america-do-sul':'América do Sul',mundo:'Mundo'};
const TOPICS={palmeiras:'Futebol',futebol:'Futebol',esportes:'Outros esportes'};
const WEEK=7*24*60*60*1000;
export const MAX_NEWS_ITEMS=1800;
export const MAX_NEWS_BYTES=4_000_000;
const CLUB_PAGE_SIZE=12;
const searchKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function clubCompetitions(club){
  if(Array.isArray(club?.memberships))return club.memberships.map(row=>typeof row==='string'?{competition:row}:row).filter(row=>row?.competition);
  if(Array.isArray(club?.competitions))return club.competitions.map(row=>typeof row==='string'?{competition:row}:row).filter(row=>row?.competition);
  return club?.competition?[{competition:club.competition,season:club.season}]:[];
}
export function filterNewsClubs(clubs,{region='',competition='',uf='',query=''}={}){
  const needle=searchKey(query.trim());
  return clubs.filter(club=>(!region||club.region===region)&&(!competition||clubCompetitions(club).some(row=>row.competition===competition))&&(!uf||club.uf===uf)
    &&(!needle||searchKey([club.name,club.id,...(club.aliases||[])].join(' ')).includes(needle)));
}

export function newsImageUrl(value,sourceId){
  if(typeof value!=='string'||value.length>2500)return null;
  try{const url=new URL(value);if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
    if(sourceId==='ge'&&url.hostname==='s2-ge.glbimg.com')return url.href;
    if(sourceId==='palmeiras'&&['palmeiras.com.br','www.palmeiras.com.br'].includes(url.hostname)&&url.pathname.startsWith('/wp-content/uploads/'))return url.href;
  }catch{}return null;
}

/** Public headlines only: require an attributed publisher, a safe link and a recent date. */
export function normalizeNews(payload,{now=Date.now()}={}){
  if(payload?.version!==1||!Array.isArray(payload.items)||payload.items.length>MAX_NEWS_ITEMS
    ||!Number.isFinite(Date.parse(payload.updatedAt))||Date.parse(payload.updatedAt)>now+300000)throw Error('Seleção de notícias inválida.');
  if(new TextEncoder().encode(JSON.stringify(payload)).byteLength>MAX_NEWS_BYTES)throw Error('Seleção de notícias inválida.');
  const seen=new Set(),items=[];
  for(const raw of payload.items){
    const source=Object.hasOwn(SOURCES,raw?.sourceId)?SOURCES[raw.sourceId]:null,published=Date.parse(raw?.publishedAt);
    if(!source||!Number.isFinite(published)||published<now-WEEK||published>now+300000
      ||typeof raw.title!=='string'||!raw.title.trim()||raw.title.length>350)continue;
    let url;
    try{url=new URL(raw.url);if(url.protocol!=='https:'||!source.hosts.includes(url.hostname)||url.port||url.username||url.password)continue;url.hash='';url.search='';}catch{continue;}
    if(seen.has(url.href))continue;seen.add(url.href);
    const item={id:url.href,title:raw.title.trim(),url:url.href,sourceId:raw.sourceId,sourceName:source.name,
      publishedAt:new Date(published).toISOString(),topic:Object.hasOwn(TOPICS,raw.topic)?raw.topic:'esportes',region:Object.hasOwn(REGIONS,raw.region)?raw.region:'mundo',
      imageUrl:newsImageUrl(raw.imageUrl,raw.sourceId),imageCredit:typeof raw.imageCredit==='string'?raw.imageCredit.trim().slice(0,250):null,
      sourceBrief:typeof raw.sourceBrief==='string'?raw.sourceBrief.trim().split(/\s+/).slice(0,25).join(' ').slice(0,500):null,
      author:typeof raw.author==='string'?raw.author.trim().slice(0,160):null};
    item.clubIds=inferNewsClubIds({...item,clubIds:raw.clubIds});items.push(item);
  }
  items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  const clubFeeds=[...new Map((Array.isArray(payload.clubFeeds)?payload.clubFeeds:[]).filter(feed=>getNewsClub(feed?.clubId)).map(feed=>[feed.clubId,{clubId:feed.clubId,available:feed.available===true}])).values()];
  return {version:1,updatedAt:new Date(payload.updatedAt).toISOString(),items:items.slice(0,MAX_NEWS_ITEMS),maxItems:[60,180,900,MAX_NEWS_ITEMS].includes(payload.maxItems)?payload.maxItems:60,clubFeeds,
    sources:(Array.isArray(payload.sources)?payload.sources:[]).filter(s=>Object.hasOwn(SOURCES,s?.id)).map(s=>({id:s.id,name:SOURCES[s.id].name,lastSuccessAt:s.lastSuccessAt,error:typeof s.error==='string'?s.error.slice(0,250):''}))};
}

/** During a rolling deploy, an older general feed must not displace the club edition. */
export function chooseNewsSnapshot(choices){
  const coverage=data=>data?.maxItems>=180&&data.clubFeeds?.length&&data.items?.some(item=>item.clubIds?.length)?data.clubFeeds.length:0;
  return [...choices].sort((a,b)=>coverage(b)-coverage(a)||Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]||null;
}

export function filterNews(items,{region='',topic='',query='',clubId='',clubRegion='',clubCompetition='',clubUf=''}={}){
  const key=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const search=key(query.trim());
  return items.filter(item=>(!region||item.region===region)&&(!topic||item.topic===topic||(topic==='futebol'&&item.topic==='palmeiras'))
    &&(!clubId||inferNewsClubIds(item).includes(clubId))&&(!(clubRegion||clubCompetition||clubUf)||inferNewsClubIds(item).some(id=>filterNewsClubs([getNewsClub(id)].filter(Boolean),{region:clubRegion,competition:clubCompetition,uf:clubUf}).length))&&(!search||key(`${item.title} ${getNewsDisplay(item).title} ${item.sourceName}`).includes(search)));
}

async function readNews(url){
  const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Fonte da seleção indisponível.');
  return normalizeNews(await response.json());
}

export function mountNews(container,{clubContainer=null}={}){
  const doc=container.ownerDocument;
  const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('div',undefined,'news-room');
  const clubArea=make('div',undefined,'news-clubs');clubArea.append(make('p','Encontre seu clube por região, estado e campeonato. Escolha o escudo para ver a tabela e acompanhar as notícias disponíveis.','news-clubs-intro'));
  const clubFilters=make('div',undefined,'news-club-filters');
  function clubSelect(label,aria){const field=make('label',label),input=make('select');input.setAttribute('aria-label',aria||label);field.append(input);clubFilters.append(field);return input;}
  const clubRegion=clubSelect('Região dos clubes','Região dos clubes nas notícias');
  const clubUf=clubSelect('Estado (UF)','Estado dos clubes nas notícias');
  const clubCompetition=clubSelect('Campeonato / divisão','Campeonato ou divisão dos clubes nas notícias');
  const clubSearchLabel=make('label','Buscar clube'),clubSearch=make('input');clubSearch.type='search';clubSearch.placeholder='Nome ou apelido do clube';clubSearch.setAttribute('aria-label','Buscar clube');clubSearchLabel.append(clubSearch);clubFilters.append(clubSearchLabel);clubArea.append(clubFilters);
  const clubSummary=make('p',undefined,'news-club-summary');clubSummary.setAttribute('role','status');clubArea.append(clubSummary);
  const clubButtons=make('div',undefined,'news-club-grid');clubButtons.setAttribute('role','group');clubButtons.setAttribute('aria-label','Escolher clube para ver notícias');
  const clubControls=new Map();
  const clubPager=make('div',undefined,'news-club-pager'),clubPrevious=make('button','Clubes anteriores'),clubPageLabel=make('span'),clubNext=make('button','Próximos clubes');clubPrevious.type=clubNext.type='button';clubPager.append(clubPrevious,clubPageLabel,clubNext);
  const allClubs=make('button','Todos os clubes desta seleção','news-all-clubs');allClubs.type='button';allClubs.addEventListener('click',()=>chooseClub(''));
  const selectedClub=make('div',undefined,'news-selected-club');
  clubArea.append(allClubs,clubButtons,clubPager,selectedClub);
  const toolbar=make('div',undefined,'news-toolbar');
  function select(label,options){const field=make('label',label);const input=make('select');input.setAttribute('aria-label',label);for(const [value,text] of Object.entries(options)){const option=make('option',text);option.value=value;input.append(option);}field.append(input);toolbar.append(field);return input;}
  const region=select('Região',{'':'Todas as regiões',...REGIONS});
  const topic=select('Assunto',{'':'Todos os esportes',futebol:'Futebol',esportes:'Outros esportes'});
  const searchLabel=make('label','Buscar notícia');const search=make('input');search.type='search';search.setAttribute('aria-label','Buscar notícia');search.placeholder='Time, atleta ou assunto';searchLabel.append(search);toolbar.append(searchLabel);
  const status=make('p','Consultando as notícias da semana…','news-status');status.setAttribute('role','status');
  const feedback=make('p',undefined,'news-feedback');feedback.setAttribute('role','status');
  const featured=make('section',undefined,'news-featured');featured.setAttribute('aria-label','Notícias em destaque');
  const featuredHeading=make('h3','Notícias em destaque');const featuredNote=make('p','Sua seleção para a transmissão fica guardada neste navegador.','news-source-note');const featuredList=make('div',undefined,'news-featured-list');featured.append(featuredHeading,featuredNote,featuredList);
  const resultHeading=make('h3','Notícias da semana','news-results-heading');
  const count=make('p',undefined,'news-count');const list=make('div',undefined,'news-grid');
  const more=make('button','Ver mais notícias','news-more');more.type='button';more.hidden=true;
  const sourceLine=make('p','Chamadas do ge e do Palmeiras, com links para as publicações originais. A seleção inicial reúne as publicações mais recentes de cada clube, com fonte e imagem quando disponíveis.','news-source-note');
  if(clubContainer)clubContainer.replaceChildren(clubArea);else root.append(clubArea);
  root.append(toolbar,status,feedback,featured,resultHeading,count,list,more,sourceLine);container.replaceChildren(root);
  let data=null,limit=6,request=0,selected='',clubId='',pinIds=[],clubPage=0;
  try{
    selected=localStorage.getItem(FEATURE_KEY)||'';clubId=getNewsClub(localStorage.getItem(CLUB_KEY))?.id||'';
    const saved=localStorage.getItem(FEATURE_LIST_KEY),parsed=saved===null?null:JSON.parse(saved);
    pinIds=Array.isArray(parsed)?[...new Set(parsed.filter(value=>typeof value==='string'&&value.length<=2500))].slice(0,30):selected?[selected]:[];
  }catch{}
  if(clubId)limit=3;
  const date=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
  const competitionLabel=(id,row)=>row?.label||COMPETITION_BY_ID[id]?.label||id;
  function emitDocument(name,detail){const Event=doc.defaultView?.CustomEvent||globalThis.CustomEvent;doc.dispatchEvent?.(Event?new Event(name,{detail}):{type:name,detail});}
  function setOptions(input,options){const wanted=input.value;input.replaceChildren(...Object.entries(options).map(([id,label])=>{const option=make('option',label);option.value=id;return option;}));input.value=Object.hasOwn(options,wanted)?wanted:'';}
  function matchingClubs(){return filterNewsClubs(NEWS_CLUBS,{region:clubRegion.value,uf:clubUf.value,competition:clubCompetition.value,query:clubSearch.value});}
  function renderClubPicker(){
    setOptions(clubRegion,{'':'Todas as regiões do Brasil',...BRAZIL_REGIONS});
    const regionClubs=filterNewsClubs(NEWS_CLUBS,{region:clubRegion.value}),ufs=[...new Set(regionClubs.map(club=>club.uf).filter(Boolean))].sort();
    setOptions(clubUf,{'':'Todos os estados',...Object.fromEntries(ufs.map(uf=>[uf,`${STATE_NAMES[uf]||uf} · ${uf}`]))});
    const competitions=new Map();for(const club of filterNewsClubs(regionClubs,{uf:clubUf.value}))for(const row of clubCompetitions(club))competitions.set(row.competition,competitionLabel(row.competition,row));
    setOptions(clubCompetition,{'':'Todos os campeonatos e divisões',...Object.fromEntries([...competitions].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')))});
    const matches=matchingClubs(),pages=Math.max(1,Math.ceil(matches.length/CLUB_PAGE_SIZE));clubPage=Math.min(clubPage,pages-1);
    clubControls.clear();clubButtons.replaceChildren();
    for(const club of matches.slice(clubPage*CLUB_PAGE_SIZE,(clubPage+1)*CLUB_PAGE_SIZE)){
      const button=make('button',undefined,'news-club-button');button.type='button';button.setAttribute('aria-label',`Notícias do ${club.name}`);button.setAttribute('aria-pressed',String(club.id===clubId));
      if(club.logoUrl){const image=make('img');image.src=club.logoUrl;image.alt='';image.width=32;image.height=32;image.loading='lazy';image.decoding='async';image.addEventListener('error',()=>{image.hidden=true;});button.append(image);}
      const label=make('span',club.name);label.append(make('small',`${club.uf||''}${club.city?` · ${club.city}`:''}`));button.append(label);button.addEventListener('click',()=>chooseClub(club.id));clubButtons.append(button);clubControls.set(club.id,button);
    }
    if(!matches.length)clubButtons.append(make('p','Nenhum clube encontrado nesta seleção. Ajuste os filtros ou o nome.','empty'));
    clubSummary.textContent=`${matches.length} clube${matches.length===1?'':'s'} nesta seleção · ${NEWS_CLUBS.length} no catálogo.`;
    clubPageLabel.textContent=`Página ${clubPage+1} de ${pages}`;clubPrevious.disabled=clubPage===0;clubNext.disabled=clubPage>=pages-1;clubPager.hidden=pages===1;allClubs.setAttribute('aria-pressed',String(!clubId));
    selectedClub.replaceChildren();const club=getNewsClub(clubId);selectedClub.hidden=!club;
    if(club){
      if(club.logoUrl){const crest=make('img');crest.src=club.logoUrl;crest.alt='';crest.width=40;crest.height=40;crest.addEventListener('error',()=>{crest.hidden=true;});selectedClub.append(crest);}
      const name=make('strong',club.name),meta=make('span',[BRAZIL_REGIONS[club.region],club.uf,club.city].filter(Boolean).join(' · '));selectedClub.append(name,meta);
      const memberships=clubCompetitions(club),membership=memberships.find(row=>row.competition===clubCompetition.value)||memberships[0];
      if(membership){selectedClub.append(make('span',competitionLabel(membership.competition,membership)));const table=make('button','Ver tabela');table.type='button';table.setAttribute('aria-label',`Ver tabela do campeonato · ${competitionLabel(membership.competition,membership)}`);table.addEventListener('click',()=>{
        emitDocument('catimba:competition',{competition:membership.competition,season:String(membership.season||club.season||'2026')});
      });selectedClub.append(table);}
      const newsButton=make('button','Ver notícias');newsButton.type='button';newsButton.addEventListener('click',()=>emitDocument('catimba:navigate',{section:'news'}));selectedClub.append(newsButton);
      const reportsButton=make('button','Ver borderôs');reportsButton.type='button';reportsButton.addEventListener('click',()=>{emitDocument('catimba:navigate',{section:'tv'});emitDocument('catimba:borderos-club',{clubId:club.id,season:String(membership?.season||club.season||'2026')});});selectedClub.append(reportsButton);
    }
  }
  function savePins(){try{localStorage.setItem(FEATURE_LIST_KEY,JSON.stringify(pinIds));if(selected)localStorage.setItem(FEATURE_KEY,selected);}catch{feedback.textContent='O destaque está visível, mas não foi possível guardá-lo neste navegador.';}}
  function chooseClub(id){
    if(id&&!getNewsClub(id))return false;
    if(!id){clubSearch.value='';clubPage=0;}
    if(id&&!matchingClubs().some(club=>club.id===id)){clubRegion.value='';clubUf.value='';clubCompetition.value='';clubSearch.value='';}
    clubId=id;limit=id?3:6;region.value='';topic.value='';search.value='';
    if(id)clubPage=Math.max(0,Math.floor(matchingClubs().findIndex(club=>club.id===id)/CLUB_PAGE_SIZE));
    try{localStorage.setItem(CLUB_KEY,id);}catch{}render();
    const club=getNewsClub(id),membership=clubCompetitions(club).find(row=>row.competition===clubCompetition.value)||clubCompetitions(club)[0];
    emitDocument('catimba:club-selected',{clubId:id,competition:membership?.competition||null,season:String(membership?.season||club?.season||'2026')});return true;
  }
  async function copy(item){
    const display=getNewsDisplay(item),text=`${display.title}${display.catimbaEditor?`\nChamada do Catimba · ${display.catimbaEditor}`:''}\nFonte: ${item.sourceName}\n${item.url}`;
    try{await navigator.clipboard.writeText(text);feedback.textContent='Chamada e link copiados para compartilhar.';}
    catch{feedback.textContent='Não foi possível copiar automaticamente. Abra a notícia para copiar a chamada e o link.';}
  }
  function togglePin(item){
    if(pinIds.includes(item.id)){pinIds=pinIds.filter(id=>id!==item.id);feedback.textContent='Notícia retirada dos destaques.';}
    else {if(pinIds.length>=30){feedback.textContent='Retire um destaque antes de adicionar outro. Você pode guardar até 30.';return;}pinIds.push(item.id);selected=item.id;feedback.textContent='Notícia adicionada aos destaques para a transmissão.';}
    savePins();render();
  }
  function card(item,{highlight=false,automatic=false}={}){
    const display=getNewsDisplay(item);
    const article=make('article',undefined,highlight?'news-card news-card--featured':'news-card');
    if(highlight)article.append(make('p',automatic?'SELEÇÃO AUTOMÁTICA':'DESTAQUE DO CATIMBA','news-kicker'));
    if(item.imageUrl){
      article.className+=' news-card--illustrated';
      const figure=make('figure',undefined,'news-picture'),image=make('img');image.src=item.imageUrl;image.alt=`Imagem da notícia: ${item.title}`;image.loading='lazy';image.decoding='async';
      const unavailable=make('p','Imagem indisponível na fonte.','news-image-fallback');unavailable.hidden=true;
      image.addEventListener('error',()=>{image.hidden=true;unavailable.hidden=false;});
      figure.append(image,unavailable,make('figcaption',item.imageCredit||`Imagem da publicação · ${item.sourceName}`));article.append(figure);
    }
    const meta=make('p',`${item.sourceName} · ${REGIONS[item.region]} · ${TOPICS[item.topic]}`,'news-meta');
    const readHere=()=>openNewsReader(item,{onHighlight:()=>togglePin(item),onBroadcast:()=>{selectNews(item.id);requestNewsBroadcast(item.id);}});
    const heading=make('h4');const link=make('button',display.title,'news-headline');link.type='button';link.addEventListener('click',readHere);heading.append(link);
    const time=make('time',`${date(item.publishedAt)} (Lisboa)`);time.dateTime=item.publishedAt;
    const actions=make('div',undefined,'news-actions');const read=make('button','Ler no Catimba','news-read');read.type='button';read.addEventListener('click',readHere);actions.append(read);
    const original=make('a','Fonte original','news-original');original.href=item.url;original.target='_blank';original.rel='noopener noreferrer';actions.append(original);
    const copyButton=make('button','Copiar chamada');copyButton.type='button';copyButton.addEventListener('click',()=>copy(item));actions.append(copyButton);
    const transmit=make('button','Transmitir notícia','news-transmit');transmit.type='button';transmit.setAttribute('aria-label',`Transmitir notícia: ${item.title}`);transmit.addEventListener('click',()=>{selectNews(item.id);requestNewsBroadcast(item.id);});actions.append(transmit);
    const pinned=pinIds.includes(item.id),spotlight=make('button',pinned?'Retirar destaque':'Destacar');spotlight.type='button';spotlight.setAttribute('aria-label',`${pinned?'Retirar destaque':'Destacar'}: ${item.title}`);spotlight.setAttribute('aria-pressed',String(pinned));spotlight.addEventListener('click',()=>togglePin(item));actions.append(spotlight);
    article.append(meta,heading);
    if(display.catimbaEditor){article.append(make('p',`Chamada e comentário do Catimba · ${display.catimbaEditor}`,'news-editorial-origin'));if(display.catimbaComment)article.append(make('p',display.catimbaComment.slice(0,180)+(display.catimbaComment.length>180?'…':''),'news-editorial-preview'));}
    article.append(time,actions);return article;
  }
  function render({publish=true}={}){
    const now=Date.now(),recent=(data?.items||[]).filter(item=>{const published=Date.parse(item.publishedAt);return published>=now-WEEK&&published<=now+300000;});
    const items=filterNews(recent,{region:region.value,topic:topic.value,query:search.value,clubId,clubRegion:clubRegion.value,clubCompetition:clubCompetition.value,clubUf:clubUf.value});
    const allPinned=pinIds.map(id=>recent.find(item=>item.id===id)).filter(Boolean);
    const visibleIds=new Set(items.map(item=>item.id)),pinned=allPinned.filter(item=>visibleIds.has(item.id));
    const automatic=Boolean(clubId&&!pinned.length),featuredItems=automatic?items.slice(0,3):pinned;
    let linked=null;
    try{const query=new URLSearchParams(doc.defaultView?.location?.search||'');if(query.get('cena')==='noticias')linked=recent.find(item=>item.id===query.get('noticia'))||null;}catch{}
    const broadcastItems=[...new Map([...items,...allPinned,...(linked?[linked]:[])].map(item=>[item.id,item])).values()];
    if(!broadcastItems.some(item=>item.id===selected))selected=broadcastItems[0]?.id||'';
    if(publish)setNewsSnapshot({items:broadcastItems.map(getNewsDisplay),selectedId:selected,updatedAt:data?.updatedAt});
    renderClubPicker();
    featuredHeading.textContent=clubId?`Em destaque no ${getNewsClub(clubId).name}`:'Notícias em destaque';
    featuredNote.textContent=automatic?'Seleção automática das três publicações mais recentes disponíveis na fonte. Você pode escolher seus destaques.':'Sua seleção para a transmissão fica guardada neste navegador.';
    featuredList.replaceChildren(...featuredItems.map(item=>card(item,{highlight:true,automatic})));featured.hidden=!featuredItems.length;
    const featuredIds=new Set(featuredItems.map(item=>item.id));
    const remaining=clubId?items.filter(item=>!featuredIds.has(item.id)):items;
    list.replaceChildren(...remaining.slice(0,clubId?Math.max(0,limit-featuredItems.length):limit).map(item=>card(item)));
    const club=getNewsClub(clubId),shown=Math.min(items.length,limit);
    resultHeading.textContent=club?`Notícias do ${club.name}`:'Notícias da semana';
    count.textContent=`${items.length} notícia${items.length===1?'':'s'} dos últimos sete dias${club?` · ${club.name}`:region.value?` · ${REGIONS[region.value]}`:''}.${club&&items.length?` Mostrando ${shown}${shown===3?' notícias para acompanhar':''}.`:''}`;
    if(club&&items.length<3&&data){const hasFilters=Boolean(region.value||topic.value||search.value),feed=data.clubFeeds.find(row=>row.clubId===club.id);const note=make('p',hasFilters?`Esta busca encontrou ${items.length} notícia${items.length===1?'':'s'} recente${items.length===1?'':'s'} do clube.`:feed?.available?`A fonte disponibilizou ${items.length} notícia${items.length===1?'':'s'} recente${items.length===1?'':'s'} nos últimos sete dias. Novas publicações entram automaticamente.`:feed?`O feed do clube não pôde ser atualizado. Há ${items.length} ${items.length===1?'publicação':'publicações'} recente${items.length===1?'':'s'} preservada${items.length===1?'':'s'} nesta seleção.`:'Este clube ainda não tem um feed de notícias confirmado no catálogo. Publicações identificadas na fonte geral aparecerão aqui, quando disponíveis.', 'news-club-availability');if(club.newsUrl){const source=make('a',`Página do ${club.name} na fonte`);source.href=club.newsUrl;source.target='_blank';source.rel='noopener noreferrer';note.append(' ',source);}list.append(note);}
    else if(!items.length)list.append(make('p',data?.items?.length?'Nenhuma notícia encontrada para esta busca.':'Nenhuma chamada recente está disponível agora. Confira as fontes abaixo.','empty'));
    more.hidden=items.length<=limit;
  }
  async function update(){
    const id=++request;root.setAttribute('aria-busy','true');status.textContent='Consultando as notícias da semana…';
    try{
      const results=await Promise.allSettled([readNews(NEWS_URL),readNews('./news-data.json')]);
      if(id!==request)return;
      const choice=chooseNewsSnapshot(results.filter(r=>r.status==='fulfilled').map(r=>r.value));
      if(!choice)throw Error('Sem atualização disponível.');
      data=choice;try{localStorage.setItem(CACHE_KEY,JSON.stringify(data));}catch{}
      const aged=Date.now()-Date.parse(data.updatedAt)>7200000;
      status.textContent=`${aged?'Última seleção disponível':'Seleção atualizada'}: ${date(data.updatedAt)} (Lisboa).${data.sources.some(s=>s.error)?' Uma das fontes não pôde ser atualizada; as chamadas válidas continuam disponíveis.':''}`;
      render();
    }catch{
      if(id!==request)return;
      if(!data){try{data=normalizeNews(JSON.parse(localStorage.getItem(CACHE_KEY)||'null'));}catch{}}
      status.textContent=data?`Sem conexão para atualizar. Última seleção guardada: ${date(data.updatedAt)} (Lisboa).`:'Não foi possível consultar as notícias agora. Tente atualizar ou abra as fontes.';render();
    }finally{if(id===request)root.setAttribute('aria-busy','false');}
  }
  for(const field of [region,topic])field.addEventListener('change',()=>{limit=clubId?3:6;render();});
  const changeClubFilter=field=>{if(field===clubRegion){clubUf.value='';clubCompetition.value='';}else if(field===clubUf)clubCompetition.value='';clubSearch.value='';clubId='';clubPage=0;limit=6;region.value='';topic.value='';search.value='';try{localStorage.setItem(CLUB_KEY,'');}catch{}render();};
  for(const field of [clubRegion,clubUf,clubCompetition])field.addEventListener('change',()=>changeClubFilter(field));
  clubSearch.addEventListener('input',()=>{clubPage=0;renderClubPicker();});
  clubPrevious.addEventListener('click',()=>{clubPage=Math.max(0,clubPage-1);renderClubPicker();});clubNext.addEventListener('click',()=>{clubPage++;renderClubPicker();});
  search.addEventListener('input',()=>{limit=clubId?3:6;render();});more.addEventListener('click',()=>{limit+=clubId?3:6;render();});
  const onClubRequest=event=>{const id=event?.detail?.clubId;if(getNewsClub(id)&&chooseClub(id))emitDocument('catimba:navigate',{section:'news'});};doc.addEventListener?.('catimba:club-news',onClubRequest);
  const onNewsEdited=()=>render();doc.addEventListener?.('catimba:news-edited',onNewsEdited);
  const unsubscribe=subscribeNews(next=>{if(data&&next.selectedId&&next.selectedId!==selected){selected=next.selectedId;try{localStorage.setItem(FEATURE_KEY,selected);}catch{}render({publish:false});}});
  const timer=setInterval(()=>{if(!doc.hidden)void update();},15*60*1000);
  render();void update();return {refresh:update,selectClub:chooseClub,destroy(){clearInterval(timer);unsubscribe();doc.removeEventListener?.('catimba:club-news',onClubRequest);doc.removeEventListener?.('catimba:news-edited',onNewsEdited);}};
}

if(typeof document!=='undefined'){
  const target=document.getElementById('news-room');if(target)mountNews(target,{clubContainer:document.getElementById('club-directory-container')});
}
