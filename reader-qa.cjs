const assert=require('node:assert/strict'),fs=require('node:fs');
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
const url='https://ge.globo.com/futebol/noticia/2026/11/30/noticia-reader-qa.ghtml';
const item={id:url,url,title:'Uma chamada completa para ler',sourceName:'ge',sourceId:'ge',sourceBrief:'Contexto breve fornecido com a chamada.',publishedAt:new Date().toISOString(),author:'Autoria informada na fixture',imageUrl:'https://s2-ge.glbimg.com/fixture.jpg',imageCredit:'Crédito informado na fixture',clubIds:['flamengo']};
const payload=(paragraph='Resumo próprio para o leitor.',stamp=Date.now())=>({version:1,updatedAt:new Date(stamp).toISOString(),items:[{url,checkedAt:'fixture de QA',paragraphs:[paragraph,'Outro parágrafo próprio com contexto.']}]});
class Element{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.ownText='';}
 get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected;}
 get firstChild(){return this.children[0]||null;}
 set textContent(value){for(const node of this.children)node.parentElement=null;this.children=[];this.ownText=String(value);}
 get textContent(){return this.ownText+this.children.map(node=>node.textContent).join('');}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;if(this.contains(this.ownerDocument.activeElement))this.ownerDocument.activeElement=this.ownerDocument.body;}
 contains(node){return node===this||this.children.some(child=>child.contains(node));}
 setAttribute(key,value){this.attributes[key]=String(value);if(key==='tabindex')this.tabIndex=Number(value);}
 addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
 trigger(name,extra={}){const event={type:name,button:0,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...extra};for(const fn of this.listeners[name]||[])fn(event);return event;}
 closest(selector){for(let node=this;node;node=node.parentElement)if(selector==='[hidden]'&&node.hidden)return node;return null;}
 getClientRects(){return this.isConnected&&!this.closest('[hidden]')?[{}]:[];}
 focus(){if(this.isConnected&&!this.hidden)this.ownerDocument.activeElement=this;}
 select(){this.selected=true;}
 scrollIntoView(){}
}
const walk=node=>[node,...node.children.flatMap(walk)];
function documentFixture({modal=true,throws=false}={}){
 const listeners={};const doc={defaultView:{location:{href:'https://camjr1985.github.io/catimba/?secao=news'}},createElement(tag){const node=new Element(tag,this);if(tag==='dialog'&&modal){node.showModal=()=>{if(throws)throw Error('modal unavailable');node.setAttribute('open','');};node.close=()=>{delete node.attributes.open;};}return node;},addEventListener(name,fn){(listeners[name]??=new Set()).add(fn);},removeEventListener(name,fn){listeners[name]?.delete(fn);},dispatchEvent(event){for(const fn of [...listeners[event.type]||[]])fn(event);return true;},querySelectorAll(selector){return walk(this.body).filter(node=>selector==='[data-news-id]'&&node.dataset.newsId);},getElementById(id){return walk(this.body).find(node=>node.id===id)||null;}};
 doc.body=new Element('body',doc);doc.activeElement=doc.body;doc.escape=()=>doc.dispatchEvent({type:'keydown',key:'Escape',preventDefault(){}});return doc;
}
function launcher(doc,action='read'){const node=doc.createElement('a');node.dataset.newsId=url;node.dataset.newsAction=action;doc.body.append(node);node.focus();return node;}
const button=(root,text)=>walk(root).find(node=>node.tagName==='BUTTON'&&node.textContent===text);
let serial=0;const fresh=()=>import(`./news-reader.js?reader-qa=${++serial}`);
(async()=>{
 const original={fetch:global.fetch,document:global.document,AbortController:global.AbortController,AbortSignal:global.AbortSignal,storage:Object.getOwnPropertyDescriptor(global,'localStorage'),navigator:Object.getOwnPropertyDescriptor(global,'navigator')};
 try{
  const stores=new Map([['catimba:v2','private picks remain untouched']]);const touched=[];
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem:key=>{touched.push(key);return stores.get(key)??null;},setItem:(key,value)=>{touched.push(key);stores.set(key,value);},removeItem:key=>{touched.push(key);stores.delete(key);}}});
  Object.defineProperty(global,'navigator',{configurable:true,value:{}});
  const platform=await import('./news-platform.js?v=20261130-cux');assert.equal(platform.safeStorage.getItem('catimba:v2'),null);assert.equal(platform.safeStorage.setItem('catimba:v2','changed'),false);assert.equal(stores.get('catimba:v2'),'private picks remain untouched');
  global.AbortController=undefined;global.AbortSignal=undefined;global.fetch=()=>new Promise(()=>{});await assert.rejects(platform.requestJSON('https://fixture.invalid',{timeoutMs:5}),{name:'AbortError'});global.fetch=async()=>({ok:true,json:async()=>({valid:true})});assert.deepEqual(await platform.requestJSON('https://fixture.invalid',{timeoutMs:20}),{valid:true});global.AbortController=original.AbortController;global.AbortSignal=original.AbortSignal;
  console.log('OK timeout without AbortSignal/AbortController; denied private keys cannot be read or written.');
  let releaseRemote;global.fetch=async request=>String(request).startsWith('./')?{ok:true,json:async()=>payload()}:{ok:true,json:()=>new Promise(resolve=>{releaseRemote=resolve;})};
  let api=await fresh(),settled=false,notifications=0;const unsubscribe=api.subscribeNewsEditorial(()=>notifications++);const loading=api.loadNewsEditorial().then(()=>{settled=true;});await flush();assert.equal(settled,true);assert.ok(api.getNewsEditorial(item));assert.equal(notifications,1);releaseRemote(payload('Resumo remoto mais novo.',Date.now()+1000));await flush();assert.equal(api.getNewsEditorial(item).paragraphs[0],'Resumo remoto mais novo.');unsubscribe();await loading;
  console.log('OK first valid editorial response is readable before the delayed source; newer summaries notify progressively.');
  let doc=documentFixture();global.document=doc;let trigger=launcher(doc),closed=[];
  const other=index=>({...item,id:`https://ge.globo.com/futebol/noticia/relacionada-${index}.ghtml`,url:`https://ge.globo.com/futebol/noticia/relacionada-${index}.ghtml`,title:`Relacionada ${index}`});let navigated=[];
  let reader=api.openNewsReader(item,{onClose:event=>closed.push(event.reason),related:[item,other(1),{...other(1),url:other(1).url+'?dup=1'},other(2),other(3),other(4)],onNavigateRelated:next=>navigated.push(next.id)});
  assert.equal(reader.element.tagName,'DIALOG');assert.ok(reader.element.textContent.includes('RESUMO DO CATIMBA'));assert.ok(reader.element.textContent.includes(item.author));assert.ok(reader.element.textContent.includes(item.imageCredit));assert.ok(!button(reader.element,'Destacar notícia'));assert.ok(!button(reader.element,'Editar rascunho local'));
  global.fetch=async()=>({ok:true,json:async()=>payload('Atualização posterior sem mover a leitura.',Date.now()+2000)});await api.loadNewsEditorial({force:true});await flush();assert.equal(api.getNewsEditorial(item).paragraphs[0],'Atualização posterior sem mover a leitura.');assert.ok(reader.element.textContent.includes('Resumo remoto mais novo.'));assert.ok(!reader.element.textContent.includes('Atualização posterior sem mover a leitura.'));
  const related=walk(reader.element).filter(node=>node.dataset.newsAction==='related');assert.equal(related.length,3);assert.ok(related.every(node=>new URL(node.href).searchParams.get('noticia')!==url));related[0].trigger('click',{ctrlKey:true});assert.equal(navigated.length,0);related[0].trigger('click');assert.equal(navigated.length,1);
  await button(reader.element,'Copiar link da notícia').trigger('click');await flush();const shareField=walk(reader.element).find(node=>node.attributes['aria-label']==='Link da notícia para copiar');assert.equal(shareField.hidden,false);assert.equal(shareField.readOnly,true);
  doc.escape();await flush();assert.equal(doc.activeElement,trigger);assert.deepEqual(closed,['escape']);
  reader=api.openNewsReader(item,{production:'true',onHighlight(){}});assert.ok(!button(reader.element,'Destacar notícia'));reader.close();
  console.log('OK public reader identifies its own summary, source/author/image credit, hides production tools and excludes duplicate/current related articles.');
  api=await fresh();global.fetch=async()=>({ok:true,json:async()=>({version:1,updatedAt:new Date().toISOString(),items:[]})});doc=documentFixture({modal:false});global.document=doc;trigger=launcher(doc);reader=api.openNewsReader(item);await flush();assert.equal(reader.element.tagName,'SECTION');assert.equal(reader.element.attributes.role,'region');assert.equal(reader.element.attributes.open,undefined);assert.equal(reader.element.attributes['aria-modal'],undefined);assert.ok(reader.element.textContent.includes('Ainda não há resumo próprio'));assert.ok(reader.element.textContent.includes('não corresponde à reportagem integral'));assert.ok(walk(reader.element).some(node=>node.tagName==='A'&&node.href===url));doc.escape();assert.equal(doc.activeElement,trigger);
  console.log('OK no-summary source is primary; no-modal browser receives an accessible inline section with Escape, never a fake modal.');
  doc=documentFixture();global.document=doc;trigger=launcher(doc);let replacement;
  reader=api.openNewsReader(item,{production:true,onHighlight(){trigger.remove();replacement=launcher(doc);}});assert.ok(button(reader.element,'Destacar notícia'));button(reader.element,'Destacar notícia').trigger('click');button(reader.element,'Editar rascunho local').trigger('click');const form=walk(reader.element).find(node=>node.tagName==='FORM'),title=walk(form).find(node=>node.attributes['aria-label']==='Chamada local do Catimba'),text=walk(form).find(node=>node.tagName==='TEXTAREA');title.value='Rascunho exclusivo de produção';text.value='Comentário local identificado.';form.trigger('submit');assert.ok(reader.element.textContent.includes('salvo somente neste navegador'));assert.equal(api.getNewsDisplay(item,{production:false}).title,item.title);assert.equal(api.getNewsDisplay(item).title,title.value);doc.escape();await flush();assert.equal(doc.activeElement,replacement);assert.ok(touched.every(key=>key.startsWith('catimba:news')));assert.equal(stores.get('catimba:v2'),'private picks remain untouched');
  console.log('OK highlight/edit replaces launcher but Escape resolves the live news ID/action; drafts stay local and absent from public titles.');
  Object.defineProperty(global,'localStorage',{configurable:true,get(){throw Error('storage blocked');}});doc=documentFixture({modal:true,throws:true});global.document=doc;trigger=launcher(doc);reader=api.openNewsReader(item,{production:true,returnFocus:()=>trigger});assert.equal(reader.element.tagName,'SECTION');button(reader.element,'Editar rascunho local').trigger('click');const deniedForm=walk(reader.element).find(node=>node.tagName==='FORM');deniedForm.trigger('submit');assert.ok(reader.element.textContent.includes('Não foi possível guardar'));reader.close();assert.equal(doc.activeElement,trigger);assert.equal(api.getNewsOverride(url),null);
  const css=fs.readFileSync('news-reader.css','utf8');assert.match(css,/safe-area-inset-top/);assert.match(css,/100dvh/);assert.match(css,/100vh/);assert.match(css,/min-height:44px/);assert.match(css,/\.news-reader--inline[^}]*max-height:none/);
  console.log('OK throwing showModal/storage and missing clipboard preserve reading, draft text, an inline destination and return focus; mobile CSS retains safe-area/dvh fallbacks.');
 }finally{global.fetch=original.fetch;global.document=original.document;global.AbortController=original.AbortController;global.AbortSignal=original.AbortSignal;for(const key of ['localStorage','navigator']){const descriptor=key==='localStorage'?original.storage:original.navigator;if(descriptor)Object.defineProperty(global,key,descriptor);else delete global[key];}}
})().catch(error=>{console.error(error);process.exitCode=1;});
