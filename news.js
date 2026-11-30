import {setNewsSnapshot,selectNews,subscribeNews,requestNewsBroadcast} from './news-store.js?v=20261130-noticias-tv';
import {NEWS_CLUBS,getNewsClub,inferNewsClubIds} from './news-clubs.js?v=20261130-regioes';
import {REGIONS as BRAZIL_REGIONS} from './football-regions.js?v=20261130-regioes';
const NEWS_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/news-feed/news-data.json';
const CACHE_KEY='catimba:news:v1',FEATURE_KEY='catimba:news-featured:v1',FEATURE_LIST_KEY='catimba:news-featured:v2',CLUB_KEY='catimba:news-club:v1';
const SOURCES={ge:{name:'ge',hosts:['ge.globo.com']},palmeiras:{name:'Palmeiras · oficial',hosts:['www.palmeiras.com.br','palmeiras.com.br']}};
const REGIONS={brasil:'Brasil','america-do-sul':'América do Sul',mundo:'Mundo'};
const TOPICS={palmeiras:'Futebol',futebol:'Futebol',esportes:'Outros esportes'};
const WEEK=7*24*60*60*1000;

export function newsImageUrl(value,sourceId){
  if(typeof value!=='string'||value.length>2500)return null;
  try{const url=new URL(value);if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
    if(sourceId==='ge'&&url.hostname==='s2-ge.glbimg.com')return url.href;
    if(sourceId==='palmeiras'&&['palmeiras.com.br','www.palmeiras.com.br'].includes(url.hostname)&&url.pathname.startsWith('/wp-content/uploads/'))return url.href;
  }catch{}return null;
}

/** Public headlines only: require an attributed publisher, a safe link and a recent date. */
export function normalizeNews(payload,{now=Date.now()}={}){
  if(payload?.version!==1||!Array.isArray(payload.items)||payload.items.length>300
    ||!Number.isFinite(Date.parse(payload.updatedAt))||Date.parse(payload.updatedAt)>now+300000)throw Error('Seleção de notícias inválida.');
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
      imageUrl:newsImageUrl(raw.imageUrl,raw.sourceId),imageCredit:typeof raw.imageCredit==='string'?raw.imageCredit.trim().slice(0,250):null};
    item.clubIds=inferNewsClubIds({...item,clubIds:raw.clubIds});items.push(item);
  }
  items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  const clubFeeds=(Array.isArray(payload.clubFeeds)?payload.clubFeeds:[]).filter(feed=>getNewsClub(feed?.clubId)).map(feed=>({clubId:feed.clubId,available:feed.available===true}));
  return {version:1,updatedAt:new Date(payload.updatedAt).toISOString(),items:items.slice(0,180),maxItems:payload.maxItems===180?180:60,clubFeeds,
    sources:(Array.isArray(payload.sources)?payload.sources:[]).filter(s=>Object.hasOwn(SOURCES,s?.id)).map(s=>({id:s.id,name:SOURCES[s.id].name,lastSuccessAt:s.lastSuccessAt,error:typeof s.error==='string'?s.error.slice(0,250):''}))};
}

/** During a rolling deploy, an older general feed must not displace the club edition. */
export function chooseNewsSnapshot(choices){
  const clubEdition=data=>data?.maxItems===180&&data.clubFeeds?.length&&data.items?.some(item=>item.clubIds?.length);
  return [...choices].sort((a,b)=>Number(Boolean(clubEdition(b)))-Number(Boolean(clubEdition(a)))||Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]||null;
}

export function filterNews(items,{region='',topic='',query='',clubId='',clubRegion=''}={}){
  const key=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const search=key(query.trim());
  return items.filter(item=>(!region||item.region===region)&&(!topic||item.topic===topic||(topic==='futebol'&&item.topic==='palmeiras'))
    &&(!clubId||inferNewsClubIds(item).includes(clubId))&&(!clubRegion||inferNewsClubIds(item).some(id=>getNewsClub(id)?.region===clubRegion))&&(!search||key(`${item.title} ${item.sourceName}`).includes(search)));
}

async function readNews(url){
  const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('Fonte da seleção indisponível.');
  return normalizeNews(await response.json());
}

export function mountNews(container){
  const doc=container.ownerDocument;
  const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('div',undefined,'news-room');
  const clubArea=make('div',undefined,'news-clubs');clubArea.append(make('h3','Notícias do seu clube'),make('p','Escolha o escudo para ver três notícias do clube. Você também pode abrir as notícias ao clicar no clube na tabela.','news-clubs-intro'));
  const clubRegionLabel=make('label','Região dos clubes'),clubRegion=make('select');clubRegion.setAttribute('aria-label','Região dos clubes nas notícias');for(const [id,label] of Object.entries({'':'Todas as regiões do Brasil',...BRAZIL_REGIONS})){const option=make('option',label);option.value=id;clubRegion.append(option);}clubRegionLabel.append(clubRegion);clubArea.append(clubRegionLabel);
  const clubButtons=make('div',undefined,'news-club-grid');clubButtons.setAttribute('role','group');clubButtons.setAttribute('aria-label','Escolher clube para ver notícias');
  const clubControls=new Map();
  const allClubs=make('button','Todos os clubes','news-club-button');allClubs.type='button';allClubs.addEventListener('click',()=>chooseClub(''));clubButtons.append(allClubs);clubControls.set('',allClubs);
  for(const club of NEWS_CLUBS){
    const button=make('button',undefined,'news-club-button');button.type='button';button.setAttribute('aria-label',`Notícias do ${club.name}`);
    const image=make('img');image.src=club.logoUrl;image.alt='';image.width=32;image.height=32;image.loading='lazy';image.decoding='async';image.addEventListener('error',()=>{image.hidden=true;});
    button.append(image,make('span',club.name));button.addEventListener('click',()=>chooseClub(club.id));clubButtons.append(button);clubControls.set(club.id,button);
  }
  clubArea.append(clubButtons);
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
  root.append(clubArea,toolbar,status,feedback,featured,resultHeading,count,list,more,sourceLine);container.replaceChildren(root);
  let data=null,limit=6,request=0,selected='',clubId='',pinIds=[];
  try{
    selected=localStorage.getItem(FEATURE_KEY)||'';clubId=getNewsClub(localStorage.getItem(CLUB_KEY))?.id||'';
    const saved=localStorage.getItem(FEATURE_LIST_KEY),parsed=saved===null?null:JSON.parse(saved);
    pinIds=Array.isArray(parsed)?[...new Set(parsed.filter(value=>typeof value==='string'&&value.length<=2500))].slice(0,30):selected?[selected]:[];
  }catch{}
  if(clubId)limit=3;
  const date=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
  function savePins(){try{localStorage.setItem(FEATURE_LIST_KEY,JSON.stringify(pinIds));if(selected)localStorage.setItem(FEATURE_KEY,selected);}catch{feedback.textContent='O destaque está visível, mas não foi possível guardá-lo neste navegador.';}}
  function chooseClub(id){
    if(id&&!getNewsClub(id))return false;if(id&&clubRegion.value&&getNewsClub(id).region!==clubRegion.value)clubRegion.value='';clubId=id;limit=id?3:6;region.value='';topic.value='';search.value='';
    try{localStorage.setItem(CLUB_KEY,id);}catch{}render();return true;
  }
  async function copy(item){
    const text=`${item.title}\nFonte: ${item.sourceName}\n${item.url}`;
    try{await navigator.clipboard.writeText(text);feedback.textContent='Chamada e link copiados para compartilhar.';}
    catch{feedback.textContent='Não foi possível copiar automaticamente. Abra a notícia para copiar a chamada e o link.';}
  }
  function togglePin(item){
    if(pinIds.includes(item.id)){pinIds=pinIds.filter(id=>id!==item.id);feedback.textContent='Notícia retirada dos destaques.';}
    else {if(pinIds.length>=30){feedback.textContent='Retire um destaque antes de adicionar outro. Você pode guardar até 30.';return;}pinIds.push(item.id);selected=item.id;feedback.textContent='Notícia adicionada aos destaques para a transmissão.';}
    savePins();render();
  }
  function card(item,{highlight=false}={}){
    const article=make('article',undefined,highlight?'news-card news-card--featured':'news-card');
    if(highlight)article.append(make('p','DESTAQUE DO CATIMBA','news-kicker'));
    if(item.imageUrl){
      article.className+=' news-card--illustrated';
      const figure=make('figure',undefined,'news-picture'),image=make('img');image.src=item.imageUrl;image.alt=`Imagem da notícia: ${item.title}`;image.loading='lazy';image.decoding='async';
      const unavailable=make('p','Imagem indisponível na fonte.','news-image-fallback');unavailable.hidden=true;
      image.addEventListener('error',()=>{image.hidden=true;unavailable.hidden=false;});
      figure.append(image,unavailable,make('figcaption',item.imageCredit||`Imagem da publicação · ${item.sourceName}`));article.append(figure);
    }
    const meta=make('p',`${item.sourceName} · ${REGIONS[item.region]} · ${TOPICS[item.topic]}`,'news-meta');
    const heading=make('h4');const link=make('a',item.title);link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';heading.append(link);
    const time=make('time',`${date(item.publishedAt)} (Lisboa)`);time.dateTime=item.publishedAt;
    const actions=make('div',undefined,'news-actions');const read=make('a',`Ler ${item.sourceId==='ge'?'no ge':'na fonte'}`,'news-read');read.href=item.url;read.target='_blank';read.rel='noopener noreferrer';actions.append(read);
    const copyButton=make('button','Copiar chamada');copyButton.type='button';copyButton.addEventListener('click',()=>copy(item));actions.append(copyButton);
    const transmit=make('button','Transmitir notícia','news-transmit');transmit.type='button';transmit.setAttribute('aria-label',`Transmitir notícia: ${item.title}`);transmit.addEventListener('click',()=>{selectNews(item.id);requestNewsBroadcast(item.id);});actions.append(transmit);
    const pinned=pinIds.includes(item.id),spotlight=make('button',pinned?'Retirar destaque':'Destacar');spotlight.type='button';spotlight.setAttribute('aria-label',`${pinned?'Retirar destaque':'Destacar'}: ${item.title}`);spotlight.setAttribute('aria-pressed',String(pinned));spotlight.addEventListener('click',()=>togglePin(item));actions.append(spotlight);
    article.append(meta,heading,time,actions);return article;
  }
  function render({publish=true}={}){
    const now=Date.now(),recent=(data?.items||[]).filter(item=>{const published=Date.parse(item.publishedAt);return published>=now-WEEK&&published<=now+300000;});
    const items=filterNews(recent,{region:region.value,topic:topic.value,query:search.value,clubId,clubRegion:clubRegion.value});
    const pinned=pinIds.map(id=>recent.find(item=>item.id===id)).filter(Boolean);
    let linked=null;
    try{const query=new URLSearchParams(doc.defaultView?.location?.search||'');if(query.get('cena')==='noticias')linked=recent.find(item=>item.id===query.get('noticia'))||null;}catch{}
    const broadcastItems=[...new Map([...items,...pinned,...(linked?[linked]:[])].map(item=>[item.id,item])).values()];
    if(!broadcastItems.some(item=>item.id===selected))selected=broadcastItems[0]?.id||'';
    if(publish)setNewsSnapshot({items:broadcastItems,selectedId:selected,updatedAt:data?.updatedAt});
    for(const [id,button] of clubControls){button.setAttribute('aria-pressed',String(id===clubId));button.hidden=Boolean(id&&clubRegion.value&&getNewsClub(id)?.region!==clubRegion.value);}
    featuredList.replaceChildren(...pinned.map(item=>card(item,{highlight:true})));featured.hidden=!pinned.length;
    list.replaceChildren(...items.slice(0,limit).map(item=>card(item)));
    const club=getNewsClub(clubId),shown=Math.min(items.length,limit);
    resultHeading.textContent=club?`Notícias do ${club.name}`:'Notícias da semana';
    count.textContent=`${items.length} notícia${items.length===1?'':'s'} dos últimos sete dias${club?` · ${club.name}`:region.value?` · ${REGIONS[region.value]}`:''}.${club&&items.length?` Mostrando ${shown}${shown===3?' notícias para acompanhar':''}.`:''}`;
    if(club&&items.length<3&&data){const note=make('p',`A fonte disponibilizou ${items.length} notícia${items.length===1?'':'s'} recente${items.length===1?'':'s'} para esta seleção. Novas publicações entram automaticamente. Confira também a página do clube.`, 'news-club-availability');const source=make('a',`Ver ${club.name} no ge`);source.href=club.newsUrl;source.target='_blank';source.rel='noopener noreferrer';note.append(' ',source);list.append(note);}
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
  clubRegion.addEventListener('change',()=>{clubId='';limit=6;region.value='';topic.value='';search.value='';try{localStorage.setItem(CLUB_KEY,'');}catch{}render();});
  search.addEventListener('input',()=>{limit=clubId?3:6;render();});more.addEventListener('click',()=>{limit+=clubId?3:6;render();});
  const onClubRequest=event=>{const id=event?.detail?.clubId;if(getNewsClub(id)&&chooseClub(id))root.scrollIntoView({block:'start',behavior:'instant'});};doc.addEventListener?.('catimba:club-news',onClubRequest);
  const unsubscribe=subscribeNews(next=>{if(data&&next.selectedId&&next.selectedId!==selected){selected=next.selectedId;try{localStorage.setItem(FEATURE_KEY,selected);}catch{}render({publish:false});}});
  const timer=setInterval(()=>{if(!doc.hidden)void update();},15*60*1000);
  render();void update();return {refresh:update,selectClub:chooseClub,destroy(){clearInterval(timer);unsubscribe();doc.removeEventListener?.('catimba:club-news',onClubRequest);}};
}

if(typeof document!=='undefined'){
  const target=document.getElementById('news-room');if(target)mountNews(target);
}
