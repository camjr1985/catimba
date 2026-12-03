import {getNewsSnapshot,subscribeNews,subscribeNewsBroadcastRequests,selectNews} from './news-store.js?v=20261130-noticias-tv';

const VERSION='20261130-noticias-tv';
const plain=(value,max=350)=>typeof value==='string'?value.trim().slice(0,max):'';
function publicNewsUrl(value,image=false){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    const palmeiras=['palmeiras.com.br','www.palmeiras.com.br'].includes(url.hostname);
    const accepted=image?(url.hostname==='s2-ge.glbimg.com'||palmeiras&&url.pathname.startsWith('/wp-content/uploads/')):(url.hostname==='ge.globo.com'||palmeiras);
    return accepted?url.href:null;
  }catch{return null;}
}

/** Keep the live field intact while switching independent 16:9 capture scenes. */
export function mountBroadcastMode({panel,gallery,onChange,onNavigate}={}) {
  const document=panel?.ownerDocument||globalThis.document,window=document?.defaultView;
  if(!document?.createElement||!window)return {enter(){},exit(){},get active(){return false;}};
  const match=panel?.querySelector?.('.live-match'),toolbar=panel?.querySelector?.('.live-match__toolbar'),hasField=Boolean(match&&toolbar);
  const make=(tag,className,value)=>{const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=value;return node;};
  const button=(label,className='')=>{const node=make('button',className,label);node.type='button';return node;};
  const entry=make('div','broadcast-entry'),open=button('Modo transmissão','broadcast-entry__open');
  open.setAttribute('aria-pressed','false');entry.append(open);toolbar?.append(entry);
  function makeBrand(label,news=false){
    const brand=make('div','broadcast-brand'+(news?' broadcast-news__brand':''));
    const name=make('div','broadcast-brand__name','CATIMBA');
    name.append(make('span','broadcast-brand__subtitle','DO CARLINHOS E TIBA'));
    const podcasts=make('div','broadcast-brand__podcasts');
    for(const [source,alt,text] of [['assets/logo-resenha.png?v=20261203-resenha-1','Logo do Resenha Esporte+','RESENHA ESPORTE+'],['assets/logo-tiba-cast.png','Logo do Tiba Cast','TIBA CAST']]){
      const podcast=make('div','broadcast-brand__podcast'),image=make('img','');
      image.src=source;image.alt=alt;image.width=48;image.height=48;
      podcast.append(image,make('span','',text));podcasts.append(podcast);
    }
    brand.append(name,make('strong','broadcast-brand__match',label),podcasts);return brand;
  }
  const fieldBrand=hasField?makeBrand('LIBERTADORES · FINAL'):null;if(fieldBrand)match.prepend(fieldBrand);

  const newsStage=make('div','broadcast-news');newsStage.hidden=true;newsStage.setAttribute('role','region');newsStage.setAttribute('aria-label','Notícia em transmissão');
  const newsMain=make('div','broadcast-news__main'),newsFigure=make('figure','broadcast-news__figure');
  const newsPicture=make('div','broadcast-news__picture'),newsImage=make('img','broadcast-news__image');
  newsImage.hidden=true;newsImage.referrerPolicy='no-referrer';newsImage.decoding='async';
  const imageFallback=make('div','broadcast-news__image-fallback');
  const imageMessage=make('span','','Imagem não informada pela fonte');imageFallback.append(make('strong','','CATIMBA'),imageMessage);
  const newsCredit=make('figcaption','broadcast-news__credit');newsCredit.hidden=true;
  newsPicture.append(newsImage,imageFallback);newsFigure.append(newsPicture,newsCredit);
  const newsCopy=make('div','broadcast-news__copy'),newsPublisher=make('p','broadcast-news__publisher');
  const newsTitle=make('h2','broadcast-news__title','Carregando as notícias da semana…');
  const newsSource=make('a','broadcast-news__source','Ler a notícia na fonte');newsSource.target='_blank';newsSource.rel='noopener noreferrer';newsSource.hidden=true;
  newsCopy.append(make('p','broadcast-news__kicker','NA PAUTA DO CATIMBA'),newsPublisher,newsTitle,newsSource);
  newsMain.append(newsFigure,newsCopy);
  const newsFooter=make('div','broadcast-news__footer'),newsPublished=make('span','broadcast-news__published'),newsUpdated=make('span','broadcast-news__updated');
  newsFooter.append(newsPublished,newsUpdated);
  newsStage.append(makeBrand('NOTÍCIAS DA SEMANA',true),newsMain,newsFooter);document.body.append(newsStage);

  const controls=make('aside','broadcast-controls');controls.hidden=true;controls.setAttribute('aria-label','Controles da transmissão');
  const actions=make('div','broadcast-controls__actions');
  const fullscreen=button('Tela cheia'),copy=button('Copiar link'),helpToggle=button('Como transmitir'),hide=button('Ocultar controles'),leave=button('Voltar ao site');
  helpToggle.setAttribute('aria-expanded','false');actions.append(fullscreen,copy,helpToggle,hide,leave);
  const tableLink=button('Tabela e campeonatos'),predictionsLink=button('Palpites'),newsLink=button('Ver todas as notícias');actions.prepend(tableLink,predictionsLink,newsLink);
  const reveal=button('Menu do Catimba','broadcast-reveal');reveal.hidden=true;document.body.append(reveal);
  tableLink.addEventListener('click',()=>{exit();onNavigate?.('menu');});
  predictionsLink.addEventListener('click',()=>{exit();onNavigate?.('predictions');});
  newsLink.addEventListener('click',()=>{exit();onNavigate?.('news');});
  reveal.addEventListener('click',showControls);
  const scenes=make('div','broadcast-controls__actions broadcast-controls__scenes');
  const fieldScene=button('Campinho'),newsScene=button('Notícias'),posterScene=button('Pôster do X'),gridScene=button('Imagens divididas'),crowdScene=button('Torcida'),previous=button('Imagem anterior'),next=button('Próxima imagem');
  scenes.append(fieldScene,newsScene,posterScene,gridScene,crowdScene,previous,next);
  fieldScene.hidden=!hasField;
  for(const node of [posterScene,gridScene,crowdScene])node.hidden=!gallery?.count;
  const newsActions=make('div','broadcast-controls__actions broadcast-controls__news');
  const newsPrevious=button('Notícia anterior'),newsNext=button('Próxima notícia'),newsPosition=make('span','broadcast-controls__news-position');
  newsActions.append(newsPrevious,newsNext,newsPosition);newsActions.hidden=true;
  const status=make('p','broadcast-controls__status','Compartilhe esta aba. Oculte os controles antes de colocar no ar. Esc mostra os controles novamente.');status.setAttribute('role','status');
  const linkInput=make('input','broadcast-controls__link');linkInput.type='text';linkInput.readOnly=true;linkInput.hidden=true;linkInput.setAttribute('aria-label','Link do modo transmissão');
  const help=make('div','broadcast-controls__help');help.hidden=true;
  help.append(make('p','','No StreamYard, usando Chrome: Apresentar → Compartilhar tela → Aba do Chrome → Catimba → Compartilhar. Se necessário, adicione a tela ao palco.'));
  help.append(make('p','','Em outros estúdios, escolha compartilhar uma aba ou janela do navegador. Compartilhe esta mesma aba para mostrar as notícias, imagens e movimentos dos botões.'));
  help.append(make('p','','Uma página aberta separadamente em outro navegador não recebe os ajustes desta aba. Para uma imagem mais legível, use uma janela ampla, de preferência 16:9.'));
  const helpSource=make('a','','Ajuda oficial do StreamYard');helpSource.href='https://support.streamyard.com/hc/en-us/articles/360043726731-Share-a-Screen';helpSource.target='_blank';helpSource.rel='noopener noreferrer';help.append(helpSource);
  controls.append(actions,scenes,newsActions,status,linkInput,help);document.body.append(controls);
  const initial=new URLSearchParams(window.location.search);
  let enabled=false,hadRecording=false,returnUrl='',previousFocus=null,scene=hasField?'field':'news',requestedNewsId=initial.get('cena')==='noticias'?plain(initial.get('noticia'),2000):'';
  let snapshot=getNewsSnapshot(),renderedNewsKey='';
  const newsItems=()=>Array.isArray(snapshot?.items)?snapshot.items.filter(item=>item&&plain(item.id,2000)&&plain(item.title)&&publicNewsUrl(item.url)&&publicNewsUrl(item.id)===publicNewsUrl(item.url)):[];
  function currentNews(){
    const items=newsItems(),id=requestedNewsId||snapshot?.selectedId;
    return items.find(item=>item.id===id)||(!requestedNewsId?(items.find(item=>item.topic==='palmeiras')||items[0]):null);
  }
  function date(value){
    if(!Number.isFinite(Date.parse(value)))return '';
    return new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
  }
  function renderNews(){
    const items=newsItems(),item=currentNews(),index=item?items.findIndex(value=>value.id===item.id):-1;
    newsPrevious.disabled=newsNext.disabled=items.length<2;
    newsPosition.textContent=index>=0?String(index+1)+' de '+items.length:(snapshot?.updatedAt?'Selecione outra notícia':'Aguardando notícias');
    newsUpdated.textContent=date(snapshot?.updatedAt)?'Seleção de '+date(snapshot.updatedAt)+' (Lisboa)':'Aguardando atualização das fontes';
    const key=JSON.stringify(item?[item.id,item.title,item.url,item.sourceName,item.publishedAt,item.imageUrl,item.imageCredit]:[null,snapshot?.updatedAt,requestedNewsId]);
    if(key===renderedNewsKey)return;renderedNewsKey=key;
    newsStage.classList.toggle('broadcast-news--empty',!item);
    newsImage.hidden=true;imageFallback.hidden=false;imageMessage.textContent='Imagem não informada pela fonte';newsCredit.hidden=true;newsImage.removeAttribute('src');
    if(!item){
      newsTitle.textContent=snapshot?.updatedAt?'Notícia não disponível nesta seleção':'Carregando as notícias da semana…';
      newsPublisher.textContent=snapshot?.updatedAt?'Use os controles para escolher outra chamada.':'As chamadas serão exibidas com fonte e data.';
      newsSource.hidden=true;newsSource.removeAttribute('href');newsPublished.textContent='';return;
    }
    newsTitle.textContent=plain(item.title);newsTitle.dataset.length=item.title.length>220?'long':item.title.length>130?'medium':'short';
    newsPublisher.textContent='Fonte: '+plain(item.sourceName,100);
    newsPublished.textContent=date(item.publishedAt)?'Publicado em '+date(item.publishedAt)+' (Lisboa)':'Data não informada pela fonte';
    newsSource.href=publicNewsUrl(item.url);newsSource.hidden=false;
    const imageUrl=publicNewsUrl(item.imageUrl,true);
    if(imageUrl){newsImage.alt='Imagem da notícia: '+plain(item.title);newsImage.src=imageUrl;newsImage.hidden=false;imageFallback.hidden=true;}
    const credit=plain(item.imageCredit,250);if(imageUrl&&credit){newsCredit.textContent=credit;newsCredit.hidden=false;}
    if(enabled&&scene==='news')updateUrl();
  }
  newsImage.addEventListener('error',()=>{newsImage.hidden=true;imageFallback.hidden=false;newsCredit.hidden=true;imageMessage.textContent='Imagem indisponível nesta transmissão';});
  function captureLink(){
    const url=new URL(window.location.pathname,window.location.origin);
    url.searchParams.set('transmissao','1');url.searchParams.set('v',VERSION);
    if(scene==='x'){url.searchParams.set('cena',gallery.mode==='grid'?'mosaico':'poster');if(gallery.currentId)url.searchParams.set('imagem',gallery.currentId);}
    if(scene==='news'){url.searchParams.set('cena','noticias');const item=currentNews();if(item)url.searchParams.set('noticia',item.id);}
    return url.href;
  }
  function updateUrl(){
    if(!enabled)return;
    try{
      const url=new URL(window.location.href);url.searchParams.set('transmissao','1');url.searchParams.set('v',VERSION);url.hash='';
      for(const key of ['cena','imagem','noticia'])url.searchParams.delete(key);
      if(scene==='x'){url.searchParams.set('cena',gallery.mode==='grid'?'mosaico':'poster');if(gallery.currentId)url.searchParams.set('imagem',gallery.currentId);}
      if(scene==='news'){url.searchParams.set('cena','noticias');const item=currentNews();if(item)url.searchParams.set('noticia',item.id);else if(requestedNewsId)url.searchParams.set('noticia',requestedNewsId);}
      window.history.replaceState(window.history.state,'',url.href);
    }catch{}
  }
  function showScene(value){
    scene=value==='news'?'news':value==='x'&&gallery?.count?'x':hasField?'field':'news';
    document.body.classList.toggle('broadcast-scene-x',enabled&&scene==='x');
    document.body.classList.toggle('broadcast-scene-news',enabled&&scene==='news');
    newsStage.hidden=!(enabled&&scene==='news');newsActions.hidden=scene!=='news';
    previous.hidden=next.hidden=scene==='news'||!gallery?.count;
    fieldScene.setAttribute('aria-pressed',String(scene==='field'));newsScene.setAttribute('aria-pressed',String(scene==='news'));
    posterScene.setAttribute('aria-pressed',String(scene==='x'&&gallery?.mode==='poster'));gridScene.setAttribute('aria-pressed',String(scene==='x'&&gallery?.mode==='grid'));
    if(scene==='news')renderNews();updateUrl();
  }
  function moveNews(offset){
    const items=newsItems();if(!items.length)return;
    const index=items.findIndex(item=>item.id===currentNews()?.id),nextIndex=index<0?(offset<0?items.length-1:0):(index+offset+items.length)%items.length;
    requestedNewsId=items[nextIndex].id;selectNews(requestedNewsId);renderNews();updateUrl();
  }
  fieldScene.addEventListener('click',()=>showScene('field'));newsScene.addEventListener('click',()=>showScene('news'));
  posterScene.addEventListener('click',()=>{gallery?.showPoster();showScene('x');});
  gridScene.addEventListener('click',()=>{gallery?.showGrid();showScene('x');});
  crowdScene.addEventListener('click',()=>{gallery?.showPoster('torcida-1');showScene('x');});
  previous.addEventListener('click',()=>{gallery?.previous();showScene('x');});next.addEventListener('click',()=>{gallery?.next();showScene('x');});
  newsPrevious.addEventListener('click',()=>moveNews(-1));newsNext.addEventListener('click',()=>moveNews(1));
  function fit(){if(!enabled)return;const unit=Math.max(.1,Math.min(window.innerWidth/1280,window.innerHeight/720));document.documentElement.style.setProperty('--broadcast-unit',String(unit)+'px');}
  function showControls(){if(!enabled)return;controls.hidden=false;reveal.hidden=true;document.body.classList.remove('broadcast-controls-hidden');}
  function enter(options={}){
    if(options?.scene==='news'&&typeof options.id==='string'){requestedNewsId=plain(options.id,2000);selectNews(requestedNewsId);}
    const nextScene=options?.scene||scene;
    if(enabled){showScene(nextScene);showControls();return;}
    enabled=true;returnUrl=window.location.href;previousFocus=document.activeElement;
    hadRecording=document.body.classList.contains('is-recording-mode');document.body.classList.remove('is-recording-mode');
    document.body.classList.add('is-broadcast');open.setAttribute('aria-pressed','true');showScene(nextScene);fit();showControls();
    if(typeof onChange==='function')onChange(true,{scene});
  }
  function exit(){
    if(!enabled)return;enabled=false;document.body.classList.remove('is-broadcast','broadcast-controls-hidden','broadcast-scene-x','broadcast-scene-news');
    if(hadRecording)document.body.classList.add('is-recording-mode');
    controls.hidden=true;reveal.hidden=true;newsStage.hidden=true;open.setAttribute('aria-pressed','false');
    try{const url=new URL(returnUrl||window.location.href);for(const key of ['transmissao','cena','imagem','noticia'])url.searchParams.delete(key);window.history.replaceState(window.history.state,'',url.href);}catch{}
    if(document.fullscreenElement&&document.exitFullscreen)Promise.resolve(document.exitFullscreen()).catch(()=>{});
    if(typeof onChange==='function')onChange(false,{scene});
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});else if(hasField)open.focus({preventScroll:true});
  }
  open.addEventListener('click',()=>enter({scene:'field'}));leave.addEventListener('click',exit);
  hide.addEventListener('click',()=>{controls.hidden=true;reveal.hidden=false;document.body.classList.add('broadcast-controls-hidden');});
  helpToggle.addEventListener('click',()=>{help.hidden=!help.hidden;helpToggle.setAttribute('aria-expanded',String(!help.hidden));});
  fullscreen.addEventListener('click',async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else throw Error('Unavailable');}
    catch{status.textContent='Tela cheia indisponível aqui. Amplie a janela do navegador; o enquadramento continua em 16:9.';}
  });
  const fullscreenChanged=()=>{fullscreen.textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';fit();};
  const keydown=event=>{
    if(!enabled)return;
    if(event.key==='Escape'){showControls();status.textContent='Controles visíveis. Clique em Ocultar controles para limpar a imagem.';return;}
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowLeft','ArrowRight'].includes(event.key)||['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName)||event.defaultPrevented)return;
    if(scene==='news'){event.preventDefault();moveNews(event.key==='ArrowLeft'?-1:1);}
    else if(scene==='x'){event.preventDefault();if(event.key==='ArrowLeft')gallery.previous();else gallery.next();updateUrl();}
  };
  document.addEventListener('fullscreenchange',fullscreenChanged);document.addEventListener('keydown',keydown);window.addEventListener('resize',fit);
  copy.addEventListener('click',async()=>{
    const link=captureLink();
    try{if(!window.navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await window.navigator.clipboard.writeText(link);linkInput.hidden=true;status.textContent=scene==='news'?'Link da notícia em transmissão copiado. Compartilhe esta mesma aba na live.':'Link copiado. Ele abre o modo transmissão; compartilhe a mesma aba para mostrar seus movimentos.';}
    catch{linkInput.value=link;linkInput.hidden=false;linkInput.focus();linkInput.select();status.textContent='Selecione e copie o link abaixo.';}
  });
  const unsubscribeNews=subscribeNews(value=>{snapshot=value;renderNews();});
  if(initial.get('transmissao')==='1'){
    if(initial.get('cena')==='noticias')enter({scene:'news',id:requestedNewsId});
    else{
      enter({scene:'field'});
      if(['poster','mosaico'].includes(initial.get('cena'))&&gallery?.count){gallery.showPoster(initial.get('imagem'));if(initial.get('cena')==='mosaico')gallery.showGrid();showScene('x');}
    }
  }
  const unsubscribeRequests=subscribeNewsBroadcastRequests(id=>enter({scene:'news',id}));
  return {enter,exit,get active(){return enabled;},get scene(){return scene;},destroy(){exit();unsubscribeNews?.();unsubscribeRequests?.();document.removeEventListener('fullscreenchange',fullscreenChanged);document.removeEventListener('keydown',keydown);window.removeEventListener('resize',fit);controls.remove();reveal.remove();newsStage.remove();entry.remove();fieldBrand?.remove();}};
}
