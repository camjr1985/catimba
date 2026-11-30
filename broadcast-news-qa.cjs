const assert=require('node:assert/strict');

class Node {
  constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.listeners={};this.attributes={};this.dataset={};this.className='';this.hidden=false;this.disabled=false;this.ownText='';this.parentNode=null;this.style={setProperty(){}};}
  get textContent(){return this.ownText+this.children.map(child=>child.textContent||'').join('');}
  set textContent(value){this.ownText=String(value);this.children=[];}
  get classList(){const self=this;return {contains(value){return self.className.split(/\s+/).includes(value);},add(...values){self.className=[...new Set([...self.className.split(/\s+/).filter(Boolean),...values])].join(' ');},remove(...values){self.className=self.className.split(/\s+/).filter(value=>!values.includes(value)).join(' ');},toggle(value,force){const exists=this.contains(value),add=force===undefined?!exists:force;if(add)this.add(value);else this.remove(value);return add;}};}
  append(...nodes){for(const node of nodes){if(node.parentNode)node.remove();node.parentNode=this;this.children.push(node);}}
  prepend(...nodes){for(const node of [...nodes].reverse()){if(node.parentNode)node.remove();node.parentNode=this;this.children.unshift(node);}}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
  setAttribute(name,value){this.attributes[name]=String(value);}
  removeAttribute(name){delete this.attributes[name];if(['src','href'].includes(name))this[name]='';}
  getAttribute(name){return this.attributes[name]??null;}
  addEventListener(name,handler){(this.listeners[name]??=new Set()).add(handler);}
  removeEventListener(name,handler){this.listeners[name]?.delete(handler);}
  async click(){if(this.disabled)return;for(const handler of this.listeners.click||[])await handler({target:this});}
  emit(name,event={}){for(const handler of this.listeners[name]||[])handler({target:this,...event});}
  querySelector(selector){return walk(this).find(node=>node!==this&&(selector.startsWith('.')?node.classList.contains(selector.slice(1)):node.tagName.toLowerCase()===selector))||null;}
  get isConnected(){return this.tagName==='BODY'||this.tagName==='HTML'||Boolean(this.parentNode?.isConnected);}
  focus(){this.ownerDocument.activeElement=this;}
  select(){this.selected=true;}
}
const walk=node=>[node,...node.children.flatMap(walk)];
function environment(url='https://camjr1985.github.io/catimba/?v=normal#noticias',withField=false){
  const state={url:new URL(url),clipboard:''};
  const doc={listeners:{},fullscreenElement:null,createElement(tag){return new Node(tag,this);},addEventListener(name,fn){(this.listeners[name]??=new Set()).add(fn);},removeEventListener(name,fn){this.listeners[name]?.delete(fn);},emit(name,event={}){for(const fn of this.listeners[name]||[])fn(event);}};
  doc.body=new Node('body',doc);doc.documentElement=new Node('html',doc);doc.activeElement=new Node('button',doc);doc.body.append(doc.activeElement);
  const win={innerWidth:1280,innerHeight:720,listeners:{},location:{get href(){return state.url.href;},get search(){return state.url.search;},get pathname(){return state.url.pathname;},get origin(){return state.url.origin;}},history:{state:null,replaceState(_state,_title,url){state.url=new URL(url);}},navigator:{clipboard:{async writeText(text){state.clipboard=text;}}},addEventListener(name,fn){(this.listeners[name]??=new Set()).add(fn);},removeEventListener(name,fn){this.listeners[name]?.delete(fn);}};
  doc.defaultView=win;const panel=new Node('div',doc);doc.body.append(panel);
  let match=null,field=null;
  if(withField){match=new Node('div',doc);match.className='live-match';const toolbar=new Node('div',doc);toolbar.className='live-match__toolbar';field=new Node('div',doc);field.className='live-match__pitch';field.dataset.playerX='24.5';match.append(toolbar,field);panel.append(match);}
  const byClass=name=>walk(doc.body).find(node=>node.classList.contains(name));
  const byButton=text=>walk(doc.body).find(node=>node.tagName==='BUTTON'&&node.textContent===text);
  return {doc,win,panel,state,match,field,byClass,byButton};
}
const article=(slug,image=true)=>({id:'https://ge.globo.com/futebol/noticia/2026/11/30/'+slug+'.ghtml',url:'https://ge.globo.com/futebol/noticia/2026/11/30/'+slug+'.ghtml',title:'Manchete '+slug,sourceName:'ge',sourceId:'ge',publishedAt:'2026-11-30T09:00:00Z',imageUrl:image?'https://s2-ge.glbimg.com/'+slug+'.jpg':null,imageCredit:image?'Foto: Crédito informado pela fonte':null});
const a=article('primeira'),b=article('segunda',false),c=article('terceira');

(async()=>{
  const store=await import('./news-store.js?v=20261130-noticias-tv');
  const {mountBroadcastMode}=await import('./broadcast.js');
  store.setNewsSnapshot({items:[a,b],selectedId:a.id,updatedAt:'2026-11-30T10:00:00Z'});
  const env=environment(),changes=[];env.doc.body.classList.add('is-recording-mode');
  const api=mountBroadcastMode({panel:env.panel,onChange:(enabled,detail)=>changes.push([enabled,detail.scene])});
  assert.equal(api.active,false);assert.equal(env.byClass('broadcast-news').hidden,true);
  assert.equal(store.requestNewsBroadcast(a.id),true);
  assert.equal(api.active,true);assert.equal(api.scene,'news');assert.equal(env.doc.body.classList.contains('broadcast-scene-news'),true);
  assert.equal(env.byClass('broadcast-news').parentNode,env.doc.body);assert.equal(env.byClass('broadcast-news').hidden,false);
  assert.equal(env.byClass('broadcast-news__title').textContent,a.title);assert.equal(env.byClass('broadcast-news__source').href,a.url);
  assert.equal(env.byClass('broadcast-news__image').src,a.imageUrl);assert.equal(env.byClass('broadcast-news__credit').textContent,a.imageCredit);
  assert.match(env.byClass('broadcast-news__brand').textContent,/NOTÍCIAS DA SEMANA/);assert.doesNotMatch(env.byClass('broadcast-news').textContent,/LIBERTADORES/);
  await env.byButton('Copiar link').click();const shared=new URL(env.state.clipboard);
  assert.equal(shared.searchParams.get('cena'),'noticias');assert.equal(shared.searchParams.get('noticia'),a.id);assert.equal(shared.searchParams.get('v'),'20261130-noticias-tv');
  await env.byButton('Próxima notícia').click();assert.equal(env.byClass('broadcast-news__title').textContent,b.title);assert.equal(env.byClass('broadcast-news__image').hidden,true);assert.equal(env.byClass('broadcast-news__credit').hidden,true);
  assert.match(env.byClass('broadcast-news__image-fallback').textContent,/Imagem não informada pela fonte/);
  await env.byButton('Notícia anterior').click();assert.equal(env.byClass('broadcast-news__title').textContent,a.title);
  env.byClass('broadcast-news__image').emit('error');assert.equal(env.byClass('broadcast-news__image').hidden,true);assert.match(env.byClass('broadcast-news__image-fallback').textContent,/Imagem indisponível/);
  console.log('OK news broadcasts without a final or gallery, with attributed image, fallback, independent navigation and selected-news URL');

  await env.byButton('Ocultar controles').click();assert.equal(env.byClass('broadcast-controls').hidden,true);assert.equal(env.byButton('Menu do Catimba').hidden,false);
  env.doc.emit('keydown',{key:'Escape'});assert.equal(env.byClass('broadcast-controls').hidden,false);assert.equal(env.byButton('Menu do Catimba').hidden,true);
  await env.byButton('Ocultar controles').click();await env.byButton('Menu do Catimba').click();assert.equal(env.byClass('broadcast-controls').hidden,false);
  api.exit();assert.equal(api.active,false);assert.equal(env.byClass('broadcast-news').hidden,true);
  for(const key of ['transmissao','cena','imagem','noticia'])assert.equal(env.state.url.searchParams.has(key),false);
  assert.equal(env.state.url.hash,'#noticias');assert.equal(env.doc.body.classList.contains('is-recording-mode'),true);
  assert.deepEqual(changes,[[true,'news'],[false,'news']]);api.destroy();
  console.log('OK hide, Menu and Escape recover controls; exiting clears news scene/query and restores prior recording mode');

  const url=new URL('https://camjr1985.github.io/catimba/');url.searchParams.set('transmissao','1');url.searchParams.set('cena','noticias');url.searchParams.set('noticia',c.id);
  store.setNewsSnapshot({items:[],selectedId:'',updatedAt:null});
  const pending=environment(url.href),pendingApi=mountBroadcastMode({panel:pending.panel});
  assert.equal(pendingApi.scene,'news');assert.match(pending.byClass('broadcast-news__title').textContent,/Carregando/);
  store.setNewsSnapshot({items:[a,b,c],selectedId:a.id,updatedAt:'2026-11-30T10:01:00Z'});
  assert.equal(pending.byClass('broadcast-news__title').textContent,c.title);
  store.setNewsSnapshot({items:[a,b],selectedId:a.id,updatedAt:'2026-11-30T10:02:00Z'});
  assert.match(pending.byClass('broadcast-news__title').textContent,/não disponível/);
  await pending.byButton('Próxima notícia').click();assert.equal(pending.byClass('broadcast-news__title').textContent,a.title);pendingApi.destroy();
  console.log('OK a direct link waits for news data, preserves the requested identity and reports an expired/missing item honestly');

  store.setNewsSnapshot({items:[a,b],selectedId:a.id,updatedAt:'2026-11-30T10:00:00Z'});
  assert.equal(store.requestNewsBroadcast(b.id),true);const queued=environment(),queuedApi=mountBroadcastMode({panel:queued.panel});
  assert.equal(queuedApi.active,true);assert.equal(queued.byClass('broadcast-news__title').textContent,b.title);queuedApi.destroy();
  const live=environment(undefined,true),calls=[];
  const gallery={count:2,mode:'poster',currentId:'torcida-1',showPoster(id){this.mode='poster';if(id)this.currentId=id;calls.push('poster');},showGrid(){this.mode='grid';calls.push('grid');},previous(){calls.push('previous');},next(){calls.push('next');}};
  const liveChanges=[],liveApi=mountBroadcastMode({panel:live.panel,gallery,onChange:flag=>liveChanges.push(flag)});
  liveApi.enter();assert.equal(liveApi.scene,'field');const original=live.field;
  await live.byButton('Pôster do X').click();assert.equal(liveApi.scene,'x');assert.equal(live.doc.body.classList.contains('broadcast-scene-news'),false);
  live.doc.emit('keydown',{key:'ArrowRight',target:live.doc.body,preventDefault(){}});assert.ok(calls.includes('next'));
  await live.byButton('Notícias').click();assert.equal(liveApi.scene,'news');assert.equal(live.byButton('Imagem anterior').hidden,true);assert.equal(live.byClass('broadcast-controls__news').hidden,false);
  await live.byButton('Campinho').click();assert.equal(liveApi.scene,'field');assert.equal(live.field,original);assert.equal(original.dataset.playerX,'24.5');assert.equal(original.parentNode,live.match);
  liveApi.exit();assert.deepEqual(liveChanges,[true,false]);liveApi.destroy();
  console.log('OK queued requests, X controls and field buttons coexist without remounting the pitch or repeating enter callbacks');

  const evil={...a,id:'https://evil.example/article',url:'https://evil.example/article',imageUrl:'https://evil.example/image.jpg'};
  store.setNewsSnapshot({items:[evil],selectedId:evil.id,updatedAt:'2026-11-30T10:00:00Z'});
  const unsafe=environment(),unsafeApi=mountBroadcastMode({panel:unsafe.panel});unsafeApi.enter({scene:'news',id:evil.id});
  assert.match(unsafe.byClass('broadcast-news__title').textContent,/não disponível/);assert.equal(unsafe.byClass('broadcast-news__image').src,'');
  unsafeApi.destroy();
  console.log('OK unknown publisher URLs never become links or image requests');
})().catch(error=>{console.error(error);process.exitCode=1;});
