const VERSION='20261128-central';

/** Present the existing live DOM in a clean, responsive 16:9 capture surface. */
export function mountBroadcastMode({panel,gallery,onChange,onNavigate}={}) {
  if(!panel?.querySelector)return {enter(){},exit(){},get active(){return false;}};
  const document=panel.ownerDocument,window=document.defaultView;
  const match=panel.querySelector('.live-match'),toolbar=panel.querySelector('.live-match__toolbar');
  if(!match||!toolbar)return {enter(){},exit(){},get active(){return false;}};
  const make=(tag,className,value)=>{const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=value;return node;};
  const button=(label,className='')=>{const node=make('button',className,label);node.type='button';return node;};
  const entry=make('div','broadcast-entry'),open=button('Modo transmissão','broadcast-entry__open');
  open.setAttribute('aria-pressed','false');entry.append(open);toolbar.append(entry);

  const brand=make('div','broadcast-brand');
  const brandName=make('div','broadcast-brand__name','CATIMBA');
  brandName.append(make('span','broadcast-brand__subtitle','DO CARLINHOS E TIBA'));
  const matchName=make('strong','broadcast-brand__match','LIBERTADORES · FINAL');
  const podcasts=make('div','broadcast-brand__podcasts');
  for(const [source,alt,label] of [['assets/logo-resenha.png','Logo do Resenha Esporte+','RESENHA ESPORTE+'],['assets/logo-tiba-cast.png','Logo do Tiba Cast','TIBA CAST']]){
    const podcast=make('div','broadcast-brand__podcast'),image=make('img','');image.src=source;image.alt=alt;image.width=48;image.height=48;
    podcast.append(image,make('span','',label));podcasts.append(podcast);
  }
  brand.append(brandName,matchName,podcasts);match.prepend(brand);

  const controls=make('aside','broadcast-controls');controls.hidden=true;controls.setAttribute('aria-label','Controles da transmissão');
  const actions=make('div','broadcast-controls__actions');
  const fullscreen=button('Tela cheia'),copy=button('Copiar link'),helpToggle=button('Como transmitir'),hide=button('Ocultar controles'),leave=button('Voltar ao site');
  helpToggle.setAttribute('aria-expanded','false');actions.append(fullscreen,copy,helpToggle,hide,leave);
  const tableLink=button('Tabela e campeonatos'),predictionsLink=button('Palpites');
  actions.prepend(tableLink,predictionsLink);
  const reveal=button('Menu do Catimba','broadcast-reveal');reveal.hidden=true;document.body.append(reveal);
  tableLink.addEventListener('click',()=>{exit();if(typeof onNavigate==='function')onNavigate('menu');});
  predictionsLink.addEventListener('click',()=>{exit();if(typeof onNavigate==='function')onNavigate('predictions');});
  reveal.addEventListener('click',showControls);
  const scenes=make('div','broadcast-controls__actions broadcast-controls__scenes');
  const fieldScene=button('Campinho'),posterScene=button('Pôster do X'),gridScene=button('Imagens divididas'),crowdScene=button('Torcida'),previous=button('Imagem anterior'),next=button('Próxima imagem');
  scenes.append(fieldScene,posterScene,gridScene,crowdScene,previous,next);scenes.hidden=!gallery?.count;
  const status=make('p','broadcast-controls__status','Compartilhe esta aba. Oculte os controles antes de colocar no ar. Esc mostra os controles novamente.');status.setAttribute('role','status');
  const linkInput=make('input','broadcast-controls__link');linkInput.type='text';linkInput.readOnly=true;linkInput.hidden=true;linkInput.setAttribute('aria-label','Link do modo transmissão');
  const help=make('div','broadcast-controls__help');help.hidden=true;
  help.append(make('p','','No StreamYard, usando Chrome: Apresentar → Compartilhar tela → Aba do Chrome → Catimba → Compartilhar. Se necessário, adicione a tela ao palco.'));
  help.append(make('p','','Em outros estúdios, escolha compartilhar uma aba ou janela do navegador. Para que os movimentos dos botões apareçam na live, arraste os jogadores nesta mesma aba compartilhada.'));
  help.append(make('p','','Uma página aberta separadamente em outro navegador não recebe os ajustes de posição desta aba. Para uma imagem mais legível, use uma janela ampla, de preferência 16:9.'));
  const source=make('a','','Ajuda oficial do StreamYard');source.href='https://support.streamyard.com/hc/en-us/articles/360043726731-Share-a-Screen';source.target='_blank';source.rel='noopener noreferrer';help.append(source);
  controls.append(actions,scenes,status,linkInput,help);document.body.append(controls);
  let enabled=false,hadRecording=false,returnUrl='',previousFocus=null,scene='field';

  function captureLink(){const url=new URL(window.location.pathname,window.location.origin);url.searchParams.set('transmissao','1');url.searchParams.set('v',VERSION);if(scene==='x'){url.searchParams.set('cena',gallery.mode==='grid'?'mosaico':'poster');if(gallery.currentId)url.searchParams.set('imagem',gallery.currentId);}return url.href;}
  function showScene(value){
    scene=value==='x'&&gallery?.count?'x':'field';document.body.classList.toggle('broadcast-scene-x',enabled&&scene==='x');
    fieldScene.setAttribute('aria-pressed',String(scene==='field'));
  }
  fieldScene.addEventListener('click',()=>showScene('field'));
  posterScene.addEventListener('click',()=>{gallery?.showPoster();showScene('x');});
  gridScene.addEventListener('click',()=>{gallery?.showGrid();showScene('x');});
  crowdScene.addEventListener('click',()=>{gallery?.showPoster('torcida-1');showScene('x');});
  previous.addEventListener('click',()=>{gallery?.previous();showScene('x');});
  next.addEventListener('click',()=>{gallery?.next();showScene('x');});
  function fit(){if(!enabled)return;const unit=Math.max(.1,Math.min(window.innerWidth/1280,window.innerHeight/720));document.documentElement.style.setProperty('--broadcast-unit',`${unit}px`);}
  function showControls(){if(!enabled)return;controls.hidden=false;reveal.hidden=true;document.body.classList.remove('broadcast-controls-hidden');}
  function enter(){
    if(enabled){showControls();return;}
    enabled=true;returnUrl=window.location.href;previousFocus=document.activeElement;
    hadRecording=document.body.classList.contains('is-recording-mode');document.body.classList.remove('is-recording-mode');
    document.body.classList.add('is-broadcast');open.setAttribute('aria-pressed','true');showScene(scene);fit();showControls();
    try{const url=new URL(window.location.href);url.searchParams.set('transmissao','1');url.hash='';window.history.replaceState(window.history.state,'',url.href);}catch{}
    if(typeof onChange==='function')onChange(true);
  }
  function exit(){
    if(!enabled)return;enabled=false;document.body.classList.remove('is-broadcast','broadcast-controls-hidden','broadcast-scene-x');
    if(hadRecording)document.body.classList.add('is-recording-mode');
    controls.hidden=true;reveal.hidden=true;open.setAttribute('aria-pressed','false');
    try{const url=new URL(returnUrl||window.location.href);for(const key of ['transmissao','cena','imagem'])url.searchParams.delete(key);window.history.replaceState(window.history.state,'',url.href);}catch{}
    if(document.fullscreenElement&&document.exitFullscreen)Promise.resolve(document.exitFullscreen()).catch(()=>{});
    if(typeof onChange==='function')onChange(false);
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});else open.focus({preventScroll:true});
  }
  open.addEventListener('click',enter);leave.addEventListener('click',exit);
  hide.addEventListener('click',()=>{controls.hidden=true;reveal.hidden=false;document.body.classList.add('broadcast-controls-hidden');});
  helpToggle.addEventListener('click',()=>{help.hidden=!help.hidden;helpToggle.setAttribute('aria-expanded',String(!help.hidden));});
  fullscreen.addEventListener('click',async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else throw Error('Unavailable');}
    catch{status.textContent='Tela cheia indisponível aqui. Amplie a janela do navegador; o enquadramento continua em 16:9.';}
  });
  document.addEventListener('fullscreenchange',()=>{fullscreen.textContent=document.fullscreenElement?'Sair da tela cheia':'Tela cheia';fit();});
  copy.addEventListener('click',async()=>{
    const link=captureLink();
    try{if(!window.navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await window.navigator.clipboard.writeText(link);linkInput.hidden=true;status.textContent='Link copiado. Ele abre o modo transmissão; compartilhe a mesma aba para mostrar seus movimentos.';}
    catch{linkInput.value=link;linkInput.hidden=false;linkInput.focus();linkInput.select();status.textContent='Selecione e copie o link abaixo.';}
  });
  window.addEventListener('resize',fit);
  document.addEventListener('keydown',event=>{if(enabled&&event.key==='Escape'){showControls();status.textContent='Controles visíveis. Clique em Ocultar controles para limpar a imagem.';}});
  document.addEventListener('keydown',event=>{
    if(!enabled||scene!=='x'||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowLeft','ArrowRight'].includes(event.key)||['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName)||event.defaultPrevented)return;
    event.preventDefault();if(event.key==='ArrowLeft')gallery.previous();else gallery.next();
  });
  const initial=new URLSearchParams(window.location.search);
  if(initial.get('transmissao')==='1'){
    enter();if(['poster','mosaico'].includes(initial.get('cena'))&&gallery?.count){gallery.showPoster(initial.get('imagem'));if(initial.get('cena')==='mosaico')gallery.showGrid();showScene('x');}
  }
  return {enter,exit,get active(){return enabled;}};
}
