import {setNewsSnapshot,selectNews,subscribeNews,requestNewsBroadcast} from './news-store.js?v=20261130-noticias-tv';
const NEWS_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/news-feed/news-data.json';
const CACHE_KEY='catimba:news:v1',FEATURE_KEY='catimba:news-featured:v1';
const SOURCES={ge:{name:'ge',hosts:['ge.globo.com']},palmeiras:{name:'Palmeiras · oficial',hosts:['www.palmeiras.com.br','palmeiras.com.br']}};
const REGIONS={brasil:'Brasil','america-do-sul':'América do Sul',mundo:'Mundo'};
const TOPICS={palmeiras:'Palmeiras',futebol:'Futebol',esportes:'Outros esportes'};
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
  if(payload?.version!==1||!Array.isArray(payload.items)||payload.items.length>200
    ||!Number.isFinite(Date.parse(payload.updatedAt))||Date.parse(payload.updatedAt)>now+300000)throw Error('Seleção de notícias inválida.');
  const seen=new Set(),items=[];
  for(const raw of payload.items){
    const source=Object.hasOwn(SOURCES,raw?.sourceId)?SOURCES[raw.sourceId]:null,published=Date.parse(raw?.publishedAt);
    if(!source||!Number.isFinite(published)||published<now-WEEK||published>now+300000
      ||typeof raw.title!=='string'||!raw.title.trim()||raw.title.length>350)continue;
    let url;
    try{url=new URL(raw.url);if(url.protocol!=='https:'||!source.hosts.includes(url.hostname)||url.port||url.username||url.password)continue;url.hash='';url.search='';}catch{continue;}
    if(seen.has(url.href))continue;seen.add(url.href);
    items.push({id:url.href,title:raw.title.trim(),url:url.href,sourceId:raw.sourceId,sourceName:source.name,
      publishedAt:new Date(published).toISOString(),topic:Object.hasOwn(TOPICS,raw.topic)?raw.topic:'esportes',region:Object.hasOwn(REGIONS,raw.region)?raw.region:'mundo',
      imageUrl:newsImageUrl(raw.imageUrl,raw.sourceId),imageCredit:typeof raw.imageCredit==='string'?raw.imageCredit.trim().slice(0,250):null});
  }
  items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  return {version:1,updatedAt:new Date(payload.updatedAt).toISOString(),items:items.slice(0,60),
    sources:(Array.isArray(payload.sources)?payload.sources:[]).filter(s=>Object.hasOwn(SOURCES,s?.id)).map(s=>({id:s.id,name:SOURCES[s.id].name,lastSuccessAt:s.lastSuccessAt,error:typeof s.error==='string'?s.error.slice(0,250):''}))};
}

export function filterNews(items,{region='',topic='',query=''}={}){
  const key=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const search=key(query.trim());
  return items.filter(item=>(!region||item.region===region)&&(!topic||item.topic===topic||(topic==='futebol'&&item.topic==='palmeiras'))
    &&(!search||key(`${item.title} ${item.sourceName}`).includes(search)));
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
  const toolbar=make('div',undefined,'news-toolbar');
  function select(label,options){const field=make('label',label);const input=make('select');input.setAttribute('aria-label',label);for(const [value,text] of Object.entries(options)){const option=make('option',text);option.value=value;input.append(option);}field.append(input);toolbar.append(field);return input;}
  const region=select('Região',{'':'Todas as regiões',...REGIONS});
  const topic=select('Assunto',{'':'Todos os esportes',palmeiras:'Palmeiras',futebol:'Futebol',esportes:'Outros esportes'});
  const searchLabel=make('label','Buscar notícia');const search=make('input');search.type='search';search.setAttribute('aria-label','Buscar notícia');search.placeholder='Time, atleta ou assunto';searchLabel.append(search);toolbar.append(searchLabel);
  const status=make('p','Consultando as notícias da semana…','news-status');status.setAttribute('role','status');
  const feedback=make('p',undefined,'news-feedback');feedback.setAttribute('role','status');
  const featured=make('div',undefined,'news-featured');
  const count=make('p',undefined,'news-count');const list=make('div',undefined,'news-grid');
  const more=make('button','Ver mais notícias','news-more');more.type='button';more.hidden=true;
  const sourceLine=make('p','Chamadas do ge e do Palmeiras, com links para as publicações originais. A lista reúne publicações recentes das fontes, sem uma ordem de importância definida.','news-source-note');
  root.append(toolbar,status,feedback,featured,count,list,more,sourceLine);container.replaceChildren(root);
  let data=null,limit=6,request=0,selected='';
  try{selected=localStorage.getItem(FEATURE_KEY)||'';}catch{}
  const date=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
  async function copy(item){
    const text=`${item.title}\nFonte: ${item.sourceName}\n${item.url}`;
    try{await navigator.clipboard.writeText(text);feedback.textContent='Chamada e link copiados para compartilhar.';}
    catch{feedback.textContent='Não foi possível copiar automaticamente. Abra a notícia para copiar a chamada e o link.';}
  }
  function card(item,{highlight=false}={}){
    const article=make('article',undefined,highlight?'news-card news-card--featured':'news-card');
    if(highlight)article.append(make('p','NA PAUTA DO CATIMBA','news-kicker'));
    if(item.imageUrl){
      article.className+=' news-card--illustrated';
      const figure=make('figure',undefined,'news-picture'),image=make('img');image.src=item.imageUrl;image.alt=`Imagem da notícia: ${item.title}`;image.loading='lazy';image.decoding='async';
      const unavailable=make('p','Imagem indisponível na fonte.','news-image-fallback');unavailable.hidden=true;
      image.addEventListener('error',()=>{image.hidden=true;unavailable.hidden=false;});
      figure.append(image,unavailable,make('figcaption',item.imageCredit||`Imagem da publicação · ${item.sourceName}`));article.append(figure);
    }
    const meta=make('p',`${item.sourceName} · ${REGIONS[item.region]} · ${TOPICS[item.topic]}`,'news-meta');
    const heading=make(highlight?'h3':'h4');const link=make('a',item.title);link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';heading.append(link);
    const time=make('time',`${date(item.publishedAt)} (Lisboa)`);time.dateTime=item.publishedAt;
    const actions=make('div',undefined,'news-actions');const read=make('a',`Ler ${item.sourceId==='ge'?'no ge':'na fonte'}`,'news-read');read.href=item.url;read.target='_blank';read.rel='noopener noreferrer';actions.append(read);
    const copyButton=make('button','Copiar chamada');copyButton.type='button';copyButton.addEventListener('click',()=>copy(item));actions.append(copyButton);
    const transmit=make('button','Transmitir notícia','news-transmit');transmit.type='button';transmit.setAttribute('aria-label',`Transmitir notícia: ${item.title}`);transmit.addEventListener('click',()=>{selectNews(item.id);requestNewsBroadcast(item.id);});actions.append(transmit);
    if(!highlight){const spotlight=make('button','Destacar');spotlight.type='button';spotlight.setAttribute('aria-label',`Destacar: ${item.title}`);spotlight.addEventListener('click',()=>{selected=item.id;try{localStorage.setItem(FEATURE_KEY,selected);}catch{}render();featured.scrollIntoView({block:'center',behavior:'smooth'});});actions.append(spotlight);}
    article.append(meta,heading,time,actions);return article;
  }
  function render({publish=true}={}){
    const now=Date.now(),recent=(data?.items||[]).filter(item=>{const published=Date.parse(item.publishedAt);return published>=now-WEEK&&published<=now+300000;});
    const items=filterNews(recent,{region:region.value,topic:topic.value,query:search.value});
    const hero=items.find(item=>item.id===selected)||items.find(item=>item.topic==='palmeiras')||items[0];
    selected=hero?.id||'';
    if(publish)setNewsSnapshot({items,selectedId:selected,updatedAt:data?.updatedAt});
    featured.replaceChildren(...(hero?[card(hero,{highlight:true})]:[]));featured.hidden=!hero;
    const others=items.filter(item=>item.id!==hero?.id);list.replaceChildren(...others.slice(0,limit).map(item=>card(item)));
    count.textContent=`${items.length} notícia${items.length===1?'':'s'} dos últimos sete dias${region.value?` · ${REGIONS[region.value]}`:''}.`;
    if(!items.length)list.append(make('p',data?.items?.length?'Nenhuma notícia encontrada para esta busca.':'Nenhuma chamada recente está disponível agora. Confira as fontes abaixo.','empty'));
    more.hidden=others.length<=limit;
  }
  async function update(){
    const id=++request;root.setAttribute('aria-busy','true');status.textContent='Consultando as notícias da semana…';
    try{
      const results=await Promise.allSettled([readNews(NEWS_URL),readNews('./news-data.json')]);
      if(id!==request)return;
      const choices=results.filter(r=>r.status==='fulfilled').map(r=>r.value).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
      if(!choices.length)throw Error('Sem atualização disponível.');
      data=choices[0];try{localStorage.setItem(CACHE_KEY,JSON.stringify(data));}catch{}
      const aged=Date.now()-Date.parse(data.updatedAt)>7200000;
      status.textContent=`${aged?'Última seleção disponível':'Seleção atualizada'}: ${date(data.updatedAt)} (Lisboa).${data.sources.some(s=>s.error)?' Uma das fontes não pôde ser atualizada; as chamadas válidas continuam disponíveis.':''}`;
      render();
    }catch{
      if(id!==request)return;
      if(!data){try{data=normalizeNews(JSON.parse(localStorage.getItem(CACHE_KEY)||'null'));}catch{}}
      status.textContent=data?`Sem conexão para atualizar. Última seleção guardada: ${date(data.updatedAt)} (Lisboa).`:'Não foi possível consultar as notícias agora. Tente atualizar ou abra as fontes.';render();
    }finally{if(id===request)root.setAttribute('aria-busy','false');}
  }
  for(const field of [region,topic])field.addEventListener('change',()=>{limit=6;render();});
  search.addEventListener('input',()=>{limit=6;render();});more.addEventListener('click',()=>{limit+=6;render();});
  const unsubscribe=subscribeNews(next=>{if(data&&next.selectedId&&next.selectedId!==selected){selected=next.selectedId;try{localStorage.setItem(FEATURE_KEY,selected);}catch{}render({publish:false});}});
  const timer=setInterval(()=>{if(!doc.hidden)void update();},15*60*1000);
  void update();return {refresh:update,destroy(){clearInterval(timer);unsubscribe();}};
}

if(typeof document!=='undefined'){
  const target=document.getElementById('news-room');if(target)mountNews(target);
}
