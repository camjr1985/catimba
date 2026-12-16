import {completeNewsExcerpt} from './news-excerpt.js?v=w1612';
import {validGeneratedNewsSummary} from './news-generated-summary.js?v=x1612';
import {getNewsClub} from './news-clubs.js?v=20261201-dominio-1';
import {safeStorage,requestJSON,copyText} from './news-platform.js?v=20261130-cux';
import {newsHref} from './news-routing.js?v=20261201-navegacao-1';
import {getNewsPagePath} from './news-page-index.js?v=20261130-cux';
import {formatNewsPublication,newsImageAttribution} from './news-time.js?v=20261202-contexto-noticias-1';

const KEY='catimba:news-editorial:v1',TTL=60000,listeners=new Set();
const clean=(value,max=5000)=>typeof value==='string'?value.trim().slice(0,max):'';
let records=[],editionAt=0,checkedAt=0,editorialPromise=null,opened=null,sequence=0;
function safeSource(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&['ge.globo.com','palmeiras.com.br','www.palmeiras.com.br','www.espn.com.br','espn.com.br','www.espn.com','espn.com'].includes(url.hostname)?url.href:null;}catch{return null;}}
function sourceKey(value){try{const url=new URL(safeSource(value));url.search='';url.hash='';return url.href;}catch{return '';}}
function safeImage(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&(url.hostname==='s2-ge.glbimg.com'||['palmeiras.com.br','www.palmeiras.com.br'].includes(url.hostname)&&url.pathname.startsWith('/wp-content/uploads/'))?url.href:null;}catch{return null;}}
export function getNewsOverride(id){try{const saved=JSON.parse(safeStorage.getItem(KEY)||'{}'),item=Object.prototype.hasOwnProperty.call(saved,id)?saved[id]:null;return item&&['Carlinhos','Tiba'].includes(item.author)?{title:clean(item.title,250),text:clean(item.text),author:item.author,updatedAt:clean(item.updatedAt,50)}:null;}catch{return null;}}
// Existing one-argument callers retain the local production preview.
export function getNewsDisplay(item,{production=true}={}){const edited=production?getNewsOverride(item.id):null;return edited?{...item,title:edited.title||item.title,sourceTitle:item.title,catimbaComment:edited.text,catimbaEditor:edited.author}:item;}
export function getNewsEditorial(itemOrUrl){const key=sourceKey(typeof itemOrUrl==='string'?itemOrUrl:itemOrUrl?.url),record=records.find(record=>record.url===key)||null;return record?.automatic&&typeof itemOrUrl==='object'&&(record.sourceTitle!==itemOrUrl.title||Date.parse(record.sourcePublishedAt)!==Date.parse(itemOrUrl.publishedAt))?null:record;}
export function subscribeNewsEditorial(listener){if(typeof listener!=='function')return ()=>{};listeners.add(listener);return ()=>listeners.delete(listener);}
function normalizeEditorial(payload){
  const stamp=Date.parse(payload?.updatedAt);if(payload?.version!==1||!Number.isFinite(stamp)||stamp>Date.now()+300000||!Array.isArray(payload.items)||payload.items.length>1000)throw Error('Resumos inválidos.');
  const items=new Map(),has=(raw,key)=>Object.prototype.hasOwnProperty.call(raw,key);
  for(const raw of payload.items){
    const url=sourceKey(raw?.url);if(!url)continue;
    const own=!has(raw,'kind')&&!has(raw,'generatedBy')&&Array.isArray(raw.paragraphs)&&raw.paragraphs.length>0&&raw.paragraphs.length<=6&&raw.paragraphs.every(paragraph=>typeof paragraph==='string'&&paragraph.trim()&&paragraph.length<=2000),excerpt=raw.kind==='source-excerpt'&&raw.generatedBy==='catimba-source-excerpt-v1'&&Object.keys(raw).every(key=>['url','kind','generatedBy','excerpt'].includes(key))&&typeof raw.excerpt==='string'&&raw.excerpt.trim()&&raw.excerpt.length<=500&&raw.excerpt.trim().split(/\s+/u).length<=25&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(raw.excerpt)&&!/<\/?[a-z][^>]*>/iu.test(raw.excerpt);
    if(Object.hasOwn(raw,'summaryMethod')&&!validGeneratedNewsSummary(raw)||!own&&(!excerpt||!completeNewsExcerpt(raw.excerpt,25)))continue;
    const next=Object.freeze({url,kind:own?'catimba-summary':'source-excerpt',automatic:own&&Object.hasOwn(raw,'summaryMethod'),sourceTitle:clean(raw.sourceTitle,350),sourcePublishedAt:clean(raw.sourcePublishedAt,50),checkedAt:own?clean(raw.checkedAt,100):'',paragraphs:Object.freeze(own?raw.paragraphs.map(paragraph=>paragraph.trim()):[completeNewsExcerpt(raw.excerpt,25)].filter(Boolean)),context:own?clean(raw.context,2000):'',commentary:own?clean(raw.commentary,2000):''});
    if(!items.has(url)||next.kind==='catimba-summary'&&items.get(url).kind!=='catimba-summary')items.set(url,next);
  }
  return {stamp,items:Object.freeze([...items.values()])};
}
export function loadNewsEditorial({force=false}={}){
  if(!force&&editorialPromise&&Date.now()-checkedAt<TTL)return editorialPromise;
  checkedAt=Date.now();let complete=0,settled=false,resolveFirst;
  const first=new Promise(resolve=>{resolveFirst=resolve;});editorialPromise=first;
  for(const url of ['./news-editorial-data.json','https://raw.githubusercontent.com/camjr1985/catimba/codex/news-feed/news-editorial-data.json']){
    void requestJSON(url,{timeoutMs:8000,cache:'no-store'}).then(normalizeEditorial).then(next=>{
      if(next.stamp>=editionAt){editionAt=next.stamp;records=next.items;for(const listener of [...listeners]){try{listener(records);}catch{}}}
      if(!settled){settled=true;resolveFirst(records);}
    }).catch(()=>{}).finally(()=>{if(++complete===2&&!settled){settled=true;resolveFirst(records);}});
  }
  return first;
}
function visible(node){try{return !!node&&node.isConnected!==false&&!node.disabled&&!node.hidden&&!node.closest?.('[hidden]')&&(!node.getClientRects||node.getClientRects().length>0);}catch{return false;}}
function focus(node){if(!visible(node)||typeof node.focus!=='function')return false;try{node.focus({preventScroll:true});return true;}catch{try{node.focus();return true;}catch{return false;}}}
function plainClick(event){return !event.defaultPrevented&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&(event.button===undefined||event.button===0);}
function internalHref(value,fallback,view){try{const base=new URL(view.location?.href||'https://catimbafutebol.com.br/'),url=new URL(value||fallback,base);if(['https:','http:'].includes(url.protocol)&&url.origin===base.origin&&!url.username&&!url.password)return url.href;}catch{}return fallback;}

/** A public summary reader; local production tools require production:true. */
export function openNewsReader(item,{production=false,onHighlight,onBroadcast,onClose,returnFocus,related=[],onNavigateRelated}={}){
  production=production===true;
  const sourceURL=safeSource(item?.url);if(!sourceURL||!clean(item.title,350))return null;
  if(opened)opened.close({restoreFocus:false,reason:'replace'});
  const doc=globalThis.document,view=doc.defaultView||globalThis,newsId=clean(item.id,2500)||sourceURL,previous=doc.activeElement,token=++sequence;
  const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const candidate=make('dialog');let native=typeof candidate.showModal==='function';
  let current=native?candidate:make('section');current.className='news-reader news-reader--page'+(native?'':' news-reader--inline');current.dataset.newsId=newsId;current.setAttribute('aria-labelledby',`news-reader-title-${token}`);
  if(!native){current.setAttribute('role','region');current.setAttribute('tabindex','-1');}
  const top=make('div',undefined,'news-reader-top'),brand=make('strong','CATIMBA · NOTÍCIAS'),close=make('button',undefined,'news-reader-close');close.type='button';close.setAttribute('aria-label','Voltar às notícias');close.title='Voltar às notícias';close.append(make('span','Voltar às notícias','news-reader-close-label'));top.append(brand,close);current.append(top);
  const contentKind=make('p','Leitura rápida','news-reader-content-kind');current.append(contentKind);
  const display=getNewsDisplay(item,{production}),heading=make('h2',display.title);heading.id=`news-reader-title-${token}`;heading.tabIndex=-1;current.append(heading);
  const publication=formatNewsPublication(item),byline=[item.sourceName||'Fonte identificada',clean(item.author,160),formatNewsPublication(item,{dateStyle:'long'})].filter(Boolean);current.append(make('p',byline.join(' · '),'news-reader-meta'));
  if(production)current.append(make('p','MODO PRODUÇÃO · Rascunhos e destaques ficam somente neste navegador. Não são publicação no portal.','news-reader-production-note'));
  const imageURL=safeImage(item.imageUrl);if(imageURL){const figure=make('figure'),image=make('img'),unavailable=make('p','Imagem indisponível.','news-reader-image-fallback');image.src=imageURL;image.alt=clean(item.imageAlt,350)||`Imagem da notícia: ${clean(item.title,350)}`;image.decoding='async';unavailable.hidden=true;image.addEventListener('error',()=>{image.hidden=true;unavailable.hidden=false;});figure.append(image,unavailable,make('figcaption',newsImageAttribution(item)+(publication?` · Publicação: ${publication}`:'')));current.append(figure);}
  const body=make('div',undefined,'news-reader-body');current.append(body);
  const brief=completeNewsExcerpt(clean(item.sourceBrief,500),25);
  const availability=make('p','As informações desta notícia ainda não estão disponíveis para leitura no Catimba.','news-reader-availability');
  const updateRegion=make('div',undefined,'news-reader-update-available'),updateStatus=make('p',undefined,'news-reader-update-status'),update=make('button',undefined,'news-reader-update');update.type='button';update.hidden=true;updateStatus.hidden=true;updateStatus.setAttribute('role','status');updateRegion.append(updateStatus,update);
  const attribution=make('footer',undefined,'news-reader-attribution'),source=make('a',`Fonte: ${clean(item.sourceName,100)||'publicação identificada'} · publicação original`,'news-reader-source'),editorialCredit=make('p',undefined,'news-reader-meta');source.href=sourceURL;source.target='_blank';source.rel='noopener noreferrer';source.setAttribute('aria-label',`Fonte: ${clean(item.sourceName,100)||'publicação identificada'} · publicação original (abre em nova aba)`);editorialCredit.hidden=true;attribution.append(source,editorialCredit);current.append(attribution);
  let closed=false,shown=null,pending=null,measurementMounted=false,measurementAnnounced=false;
  const measurementPath=getNewsPagePath(item),measurementId=measurementPath.match(/^noticias\/([a-f0-9]{16})\/$/u)?.[1]||'';
  function measurementEvent(name,detail){
    // Measurement is optional: blocked scripts or unavailable CustomEvent must never stop reading.
    if(production)return;try{const EventType=view.CustomEvent||globalThis.CustomEvent;if(typeof EventType==='function')doc.dispatchEvent(new EventType(name,{detail}));}catch{}
  }
  function refreshMeasurement(){
    if(production)return;
    const readable=Boolean(shown?.paragraphs?.some(paragraph=>paragraph.trim())||brief),kind=shown?.kind||(brief?'source-excerpt':'unavailable');
    Object.assign(current.dataset,{analyticsArticleId:measurementId,analyticsArticleTitle:clean(item.title,350),analyticsSourceName:clean(item.sourceName,100),analyticsContentKind:kind,analyticsPagePath:measurementId?'/'+measurementPath:'',analyticsReadable:String(readable)});
    // A missing excerpt is not a read. If text later becomes available, announce this entry once.
    if(measurementMounted&&readable&&!measurementAnnounced){measurementAnnounced=true;measurementEvent('catimba:analytics-article-open',{element:current,articleId:measurementId,articleTitle:clean(item.title,350),sourceName:clean(item.sourceName,100),contentKind:kind,pagePath:measurementId?'/'+measurementPath:'',readable});}
  }
  const signature=record=>JSON.stringify([record?.kind,record?.paragraphs,record?.context,record?.commentary]);
  function renderReading(editorial){
    shown=editorial||null;pending=null;body.replaceChildren();update.hidden=true;updateStatus.hidden=true;editorialCredit.hidden=true;
    if(editorial){
      const own=editorial.kind==='catimba-summary';contentKind.textContent=own?'Resumo do Catimba':'Leitura rápida';body.append(make('p',own?'Resumo do Catimba':'Extrato da fonte','news-reader-kicker'));
      if(publication)body.append(make('p',`Notícia: ${publication}`,'news-reader-meta'));
      for(const paragraph of editorial.paragraphs)body.append(make('p',paragraph));
      if(own&&editorial.context)body.append(make('h3','Contexto para acompanhar'),make('p',editorial.context));
      if(own&&editorial.commentary){const commentary=make('section',undefined,'news-reader-commentary');commentary.append(make('h3','Na resenha do Catimba'));if(publication)commentary.append(make('p',`Notícia: ${publication}`,'news-reader-meta'));commentary.append(make('p',editorial.commentary));body.append(commentary);}
      editorialCredit.textContent=editorial.automatic?`Síntese automática do Catimba baseada no texto da publicação de ${clean(item.sourceName,100)||'fonte identificada'}.`:own?`Síntese própria baseada na publicação de ${clean(item.sourceName,100)||'fonte identificada'}.${editorial.checkedAt?` Conferida em ${editorial.checkedAt}.`:''}`:'Extrato disponibilizado pela fonte e organizado para leitura no Catimba. A reportagem completa está na publicação original.';editorialCredit.hidden=false;
    }else{
      contentKind.textContent='Leitura rápida';if(brief){body.append(make('p','Extrato da fonte','news-reader-kicker'));if(publication)body.append(make('p',`Notícia: ${publication}`,'news-reader-meta'));body.append(make('p',brief,'news-reader-brief'));editorialCredit.textContent='Extrato disponibilizado pela fonte e organizado para leitura no Catimba. A reportagem completa está na publicação original.';editorialCredit.hidden=false;}availability.hidden=Boolean(brief);body.append(availability);
    }
    refreshMeasurement();
  }
  function offerReading(){
    if(closed)return;const next=getNewsEditorial(item);if(!next||shown?.kind==='catimba-summary'&&next.kind!=='catimba-summary')return;
    if(signature(next)===signature(shown)||!shown&&next.kind==='source-excerpt'&&next.paragraphs[0]===brief)return;
    pending=next;update.textContent=next.kind==='catimba-summary'?'Ler resumo do Catimba':'Ler extrato atualizado';updateStatus.textContent=next.kind==='catimba-summary'?'Há um resumo do Catimba disponível. A leitura atual foi mantida.':'Há um extrato da fonte atualizado. A leitura atual foi mantida.';update.hidden=false;updateStatus.hidden=false;
  }
  update.addEventListener('click',()=>{if(!pending||closed)return;renderReading(pending);focus(heading);try{heading.scrollIntoView?.({block:'start'});}catch{}});
  renderReading(getNewsEditorial(item));const unsubscribe=subscribeNewsEditorial(offerReading);void loadNewsEditorial().then(offerReading);
  const actions=make('div',undefined,'news-reader-actions'),share=make('button','Copiar link da notícia'),shareStatus=make('p',undefined,'news-reader-share-status');share.type='button';shareStatus.setAttribute('role','status');
  const shareURL=newsHref({section:'news',article:newsId,production:false},{view});
  const shareFallback=make('input');shareFallback.type='text';shareFallback.readOnly=true;shareFallback.value=shareURL;shareFallback.hidden=true;shareFallback.setAttribute('aria-label','Link da notícia para copiar');
  share.addEventListener('click',async()=>{if(await copyText(shareURL)){shareStatus.textContent='Link da notícia copiado.';}else{shareStatus.textContent='A cópia automática não está disponível. Selecione e copie o endereço abaixo.';shareFallback.hidden=false;shareFallback.focus?.();shareFallback.select?.();}});actions.append(share);current.append(actions,shareStatus,shareFallback);
  if(production){
    for(const [label,handler] of [['Destacar notícia',onHighlight],['Transmitir notícia',onBroadcast]])if(typeof handler==='function'){const button=make('button',label);button.type='button';button.addEventListener('click',()=>{handler(item);if(label==='Transmitir notícia')finish({restoreFocus:false,reason:'broadcast'});});actions.append(button);}
    const own=make('section',undefined,'news-reader-comment');
    const renderComment=()=>{own.replaceChildren();const note=getNewsOverride(newsId);if(note?.text){own.append(make('h3',`Rascunho local · ${note.author}`));for(const paragraph of note.text.split(/\n\s*\n/))own.append(make('p',paragraph));}};renderComment();current.append(own);
    const edit=make('button','Editar rascunho local');edit.type='button';edit.setAttribute('aria-expanded','false');actions.append(edit);
    const form=make('form',undefined,'news-reader-editor');form.id=`news-reader-editor-${token}`;edit.setAttribute('aria-controls',form.id);form.hidden=true;const name=make('select');name.setAttribute('aria-label','Quem está editando o rascunho');for(const person of ['Carlinhos','Tiba']){const option=make('option',person);option.value=person;name.append(option);}
    const title=make('input');title.maxLength=250;title.setAttribute('aria-label','Chamada local do Catimba');const text=make('textarea');text.maxLength=5000;text.rows=7;text.setAttribute('aria-label','Rascunho local do Catimba');const note=getNewsOverride(newsId);name.value=note?.author||'Carlinhos';title.value=note?.title||item.title;text.value=note?.text||'';
    const label=(value,input)=>{const field=make('label',value);field.append(input);return field;},save=make('button','Salvar rascunho neste navegador'),status=make('p');save.type='submit';status.setAttribute('role','status');form.append(make('h3','Produção do Catimba'),make('p','A chamada e o comentário são um rascunho local identificado. A fonte e os créditos originais são preservados.'),label('Quem edita',name),label('Chamada local',title),label('Comentário local',text),save,status);current.append(form);
    edit.addEventListener('click',()=>{form.hidden=!form.hidden;edit.setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden){title.focus?.();title.scrollIntoView?.({block:'nearest'});}});
    form.addEventListener('submit',event=>{
      event.preventDefault();const saved={title:clean(title.value,250),text:clean(text.value),author:name.value,updatedAt:new Date().toISOString()};if(!['Carlinhos','Tiba'].includes(saved.author))return;
      let previous={};try{const raw=JSON.parse(safeStorage.getItem(KEY)||'{}');if(raw&&typeof raw==='object'&&!Array.isArray(raw))previous=raw;}catch{}
      const next=Object.assign(Object.create(null),previous);next[newsId]=saved;
      if(!safeStorage.setItem(KEY,JSON.stringify(next))){status.textContent='Não foi possível guardar o rascunho. O texto continua aberto para copiar.';return;}
      heading.textContent=saved.title||item.title;renderComment();status.textContent=`Rascunho de ${saved.author} salvo somente neste navegador.`;
      try{doc.dispatchEvent(new CustomEvent('catimba:news-edited',{detail:{id:newsId}}));}catch{}
    });
  }
  const clubs=[...new Set(Array.isArray(item.clubIds)?item.clubIds:[])].map(getNewsClub).filter(Boolean);
  if(clubs.length){const context=make('nav',undefined,'news-reader-context');context.setAttribute('aria-label','Acompanhar clubes desta notícia');context.append(make('h3','Acompanhe o clube'));for(const club of clubs){const link=make('a',`${club.name}${club.uf?` · ${club.uf}`:''}`);link.href=newsHref({section:'news',article:'',clubId:club.id,query:'',clubRegion:'',clubUf:'',clubCompetition:'',region:'',topic:''},{view});context.append(link);}current.append(context);}
  const recommendations=[],seen=new Set([sourceKey(sourceURL)]);
  for(const other of Array.isArray(related)?related:[]){const key=sourceKey(other?.url);if(!key||seen.has(key)||other.id===newsId||!clean(other.title,350))continue;seen.add(key);recommendations.push(other);if(recommendations.length===3)break;}
  if(recommendations.length){const region=make('nav',undefined,'news-reader-related');region.setAttribute('aria-label','Notícias relacionadas');region.append(make('h3','Continue acompanhando'));for(const other of recommendations){const link=make('a',other.title);link.href=internalHref(other.href,newsHref({section:'news',article:other.id||other.url},{view}),view);link.dataset.newsId=other.id||other.url;link.dataset.newsAction='related';if(typeof onNavigateRelated==='function')link.addEventListener('click',event=>{if(plainClick(event)){event.preventDefault();onNavigateRelated(other);}});region.append(link);}current.append(region);}
  if(!production){const channel=make('nav',undefined,'news-reader-related');channel.setAttribute('aria-label','A resenha continua');const watch=make('a','Acompanhar o Resenha Esporte Mais no YouTube');watch.href='https://www.youtube.com/@resenhaesportesmais';watch.target='_blank';watch.rel='noopener noreferrer';watch.setAttribute('aria-label','Acompanhar o Resenha Esporte Mais no YouTube (abre em nova aba)');channel.append(make('h3','A resenha continua'),watch);current.append(channel);}
  // Append updates below existing reading/editor content so their arrival does not shift it.
  current.append(updateRegion);
  const previousAction=previous?.dataset?.newsAction||'read';
  function restore(){
    try{const target=returnFocus?.({id:newsId,action:previousAction});if(target===true||focus(target))return;if(visible(doc.activeElement)&&doc.activeElement!==doc.body&&doc.activeElement!==current)return;}catch{}
    const matches=Array.from(doc.querySelectorAll?.('[data-news-id]')||[]).filter(node=>node.dataset?.newsId===newsId&&visible(node));
    const candidate=matches.find(node=>node.dataset.newsAction===previousAction)||matches.find(node=>['read','headline','source','context'].includes(node.dataset.newsAction));
    if(focus(candidate)||focus(previous))return;const fallback=doc.getElementById?.('news-title');if(fallback){fallback.tabIndex=-1;focus(fallback);}
  }
  function finish({restoreFocus=true,reason='programmatic'}={}){
    if(closed)return;closed=true;unsubscribe();doc.removeEventListener?.('keydown',onKey);
    if(measurementMounted)measurementEvent('catimba:analytics-article-close',{element:current});
    if(opened?.element===current)opened=null;try{if(native)current.close();}catch{}current.remove();
    try{onClose?.({reason});}catch{}
    if(restoreFocus){restore();Promise.resolve().then(()=>{if(doc.activeElement===doc.body||doc.activeElement?.isConnected===false)restore();});}
  }
  const onKey=event=>{if(event.key==='Escape'&&!event.isComposing){event.preventDefault();finish({reason:'escape'});}};
  close.addEventListener('click',()=>finish({reason:'close-button'}));current.addEventListener('cancel',event=>{event.preventDefault();finish({reason:'escape'});});doc.addEventListener?.('keydown',onKey);doc.body.append(current);
  if(native){try{current.showModal();close.focus?.();}catch{native=false;const inline=make('section');inline.className='news-reader news-reader--page news-reader--inline';inline.dataset.newsId=newsId;inline.setAttribute('role','region');inline.setAttribute('aria-labelledby',heading.id);inline.setAttribute('tabindex','-1');while(current.firstChild)inline.append(current.firstChild);current.remove();current=inline;doc.body.append(current);}}
  if(!native){current.setAttribute('data-reader-mode','inline');heading.focus?.();current.scrollIntoView?.({block:'start'});}
  measurementMounted=true;refreshMeasurement();
  const api={element:current,close:finish};opened=api;return api;
}
