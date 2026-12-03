const assert=require('node:assert/strict');
const flush=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
const url='https://ge.globo.com/futebol/noticia/2026/12/02/reader-edition-fixture.ghtml';
const item={id:url,url,title:'Uma notícia para ler no Catimba',sourceName:'ge',sourceBrief:'Chamada fornecida pela fonte para acompanhar o futebol.',clubIds:[]};
const own=(text='Síntese editorial própria já disponível.')=>({url,checkedAt:'02/12/2026',paragraphs:[text],context:'Contexto editorial verificado.'});
const excerpt=(text='Extrato disponibilizado pela fonte para leitura rápida.')=>({url,kind:'source-excerpt',generatedBy:'catimba-source-excerpt-v1',excerpt:text});
const edition=(items,offset=0)=>({version:1,updatedAt:new Date(Date.now()+offset).toISOString(),items});
class Element{
 constructor(tag,doc){Object.assign(this,{tagName:tag.toUpperCase(),ownerDocument:doc,children:[],attributes:{},listeners:{},dataset:{},hidden:false,disabled:false,value:'',ownText:''});}
 get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected;}
 get firstChild(){return this.children[0]||null;}
 set textContent(value){for(const node of this.children)node.parentElement=null;this.children=[];this.ownText=String(value);}
 get textContent(){return this.ownText+this.children.map(node=>node.textContent).join('');}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;}
 contains(node){return node===this||this.children.some(child=>child.contains(node));}
 setAttribute(key,value){this.attributes[key]=String(value);}
 addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
 trigger(name){const event={preventDefault(){},button:0};for(const fn of this.listeners[name]||[])fn(event);}
 closest(selector){for(let node=this;node;node=node.parentElement)if(selector==='[hidden]'&&node.hidden)return node;return null;}
 getClientRects(){return this.isConnected&&!this.closest('[hidden]')?[{}]:[];}
 focus(options){this.focusOptions=options;if(this.isConnected&&!this.hidden)this.ownerDocument.activeElement=this;}
 scrollIntoView(options){(this.scrollCalls??=[]).push(options);}
}
const walk=node=>[node,...node.children.flatMap(walk)];
const byClass=(root,className)=>walk(root).find(node=>(node.className||'').split(' ').includes(className));
const field=(root,label)=>walk(root).find(node=>node.attributes['aria-label']===label);
function fixture(){
 const listeners={};const doc={defaultView:{location:{href:'https://catimbafutebol.com.br/?secao=news'}},createElement(tag){const node=new Element(tag,this);if(tag==='dialog'){node.showModal=()=>node.setAttribute('open','');node.close=()=>{};}return node;},addEventListener(name,fn){(listeners[name]??=new Set()).add(fn);},removeEventListener(name,fn){listeners[name]?.delete(fn);},querySelectorAll(){return[];}};
 doc.body=new Element('body',doc);doc.activeElement=doc.body;return doc;
}
let serial=0;
async function load(items){const api=await import(`./news-reader.js?edition-qa=${++serial}`);global.fetch=async()=>({ok:true,json:async()=>edition(items)});await api.loadNewsEditorial();await flush();return api;}
(async()=>{
 const originals={fetch:global.fetch,document:global.document,storage:Object.getOwnPropertyDescriptor(global,'localStorage')};
 let passed=0;
 try{
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem(){return null;},setItem(){throw Error('No writes in reader edition QA');}}});
  let api=await load([own()]),doc=fixture();global.document=doc;let reader=api.openNewsReader(item),body=byClass(reader.element,'news-reader-body');
  assert.equal(api.getNewsEditorial(item).kind,'catimba-summary');assert.ok(body.textContent.startsWith('Resumo do CatimbaSíntese editorial própria'));assert.ok(!body.textContent.includes(item.sourceBrief));assert.ok(reader.element.textContent.includes('Síntese própria baseada na publicação de ge. Conferida em 02/12/2026.'));reader.close();passed++;

  api=await load([excerpt()]);doc=fixture();global.document=doc;reader=api.openNewsReader(item);body=byClass(reader.element,'news-reader-body');
  assert.equal(byClass(reader.element,'news-reader-content-kind').textContent,'Leitura rápida');assert.ok(body.textContent.startsWith('Extrato da fonte'));assert.ok(!reader.element.textContent.includes('Síntese própria'));assert.ok(reader.element.textContent.includes('A reportagem completa está na publicação original.'));assert.equal(byClass(reader.element,'news-reader-source').href,url);assert.equal(api.getNewsEditorial(item).checkedAt,'');reader.close();passed++;

  const invalid=[{...excerpt(),checkedAt:'02/12/2026'},{...excerpt(),context:'Texto inventado.'},{...excerpt(),generatedBy:'outro-gerador'}, {...own(),kind:'source-excerpt'}, {...own(),generatedBy:undefined}, excerpt(Array.from({length:26},(_,i)=>'palavra'+i).join(' ')),excerpt('a'.repeat(501)),excerpt('<b>Texto indevido</b>'),excerpt('Texto\u0000indevido'), {...excerpt(),paragraphs:['Não pode parecer síntese própria no leitor antigo.']}, {url,kind:'source-excerpt',generatedBy:'catimba-source-excerpt-v1',paragraphs:['Formato antigo incompatível.']}];
  for(const record of invalid){api=await load([record]);assert.equal(api.getNewsEditorial(item),null,'Malformed/unknown provenance never becomes a Catimba summary');}passed++;

  const compatible=excerpt();assert.deepEqual(Object.keys(compatible).sort(),['excerpt','generatedBy','kind','url']);assert.equal(Object.hasOwn(compatible,'paragraphs'),false);assert.equal(Array.isArray(compatible.paragraphs),false,'The published legacy reader skips machine excerpts because its required paragraph array is absent');api=await load([compatible]);assert.deepEqual(api.getNewsEditorial(item).paragraphs,[compatible.excerpt]);passed++;

  for(const ordered of [[excerpt(),own()],[own(),excerpt()]]){api=await load(ordered);assert.equal(api.getNewsEditorial(item).kind,'catimba-summary');assert.equal(api.getNewsEditorial(item).paragraphs[0],own().paragraphs[0]);}passed++;

  api=await load([]);doc=fixture();global.document=doc;reader=api.openNewsReader(item,{production:true});body=byClass(reader.element,'news-reader-body');const originalText=body.textContent,originalChildren=[...body.children],editor=byClass(reader.element,'news-reader-editor'),toggle=walk(reader.element).find(node=>node.tagName==='BUTTON'&&node.textContent==='Editar rascunho local');toggle.trigger('click');const draft=field(reader.element,'Rascunho local do Catimba'),title=field(reader.element,'Chamada local do Catimba');draft.value='Rascunho que ainda não foi salvo.';title.value='Chamada privada em edição.';draft.focus();reader.element.scrollTop=321;
  global.fetch=async()=>({ok:true,json:async()=>edition([own('Resumo que chegou após abrir a leitura.')],1000)});await api.loadNewsEditorial({force:true});await flush();
  assert.equal(body.textContent,originalText);assert.deepEqual(body.children,originalChildren);assert.equal(doc.activeElement,draft);assert.equal(reader.element.scrollTop,321);assert.equal(draft.value,'Rascunho que ainda não foi salvo.');assert.equal(title.value,'Chamada privada em edição.');assert.equal(editor.hidden,false);const action=byClass(reader.element,'news-reader-update'),heading=walk(reader.element).find(node=>node.tagName==='H2');assert.equal(heading.scrollCalls,undefined,'An asynchronous update never scrolls to the new summary');assert.equal(action.hidden,false);assert.equal(action.textContent,'Ler resumo do Catimba');assert.equal(reader.element.children.at(-1),byClass(reader.element,'news-reader-update-available'));
  action.trigger('click');assert.ok(body.textContent.includes('Resumo que chegou após abrir a leitura.'));assert.ok(!body.textContent.includes(item.sourceBrief));assert.equal(byClass(reader.element,'news-reader-editor'),editor);assert.equal(draft.value,'Rascunho que ainda não foi salvo.');assert.equal(title.value,'Chamada privada em edição.');assert.equal(doc.activeElement,heading);assert.deepEqual(heading.focusOptions,{preventScroll:true});assert.deepEqual(heading.scrollCalls,[{block:'start'}],'Only the explicit action brings the new reading into view');reader.close();passed++;

  api=await load([]);doc=fixture();global.document=doc;reader=api.openNewsReader({...item,sourceBrief:null});assert.equal(byClass(reader.element,'news-reader-availability').hidden,false);assert.ok(!reader.element.textContent.includes('Resumo do Catimba'));assert.ok(!reader.element.textContent.includes('reportagem completa no Catimba'));reader.close();passed++;

  doc=fixture();global.document=doc;const longBrief=Array.from({length:40},(_,i)=>'palavra'+i).join(' ');reader=api.openNewsReader({...item,sourceBrief:longBrief});const shownBrief=byClass(reader.element,'news-reader-brief').textContent;assert.equal(shownBrief.split(/\s+/u).length,25);assert.ok(shownBrief.endsWith('…'));assert.ok(!shownBrief.includes('palavra25'));assert.equal(byClass(reader.element,'news-reader-kicker').textContent,'Extrato da fonte');reader.close();passed++;

  api=await load([own('Leitura inicial preservada.')]);doc=fixture();global.document=doc;reader=api.openNewsReader(item);body=byClass(reader.element,'news-reader-body');global.fetch=async()=>({ok:true,json:async()=>edition([excerpt('Extrato posterior não substitui síntese própria.')],2000)});await api.loadNewsEditorial({force:true});await flush();assert.ok(body.textContent.includes('Leitura inicial preservada.'));assert.equal(byClass(reader.element,'news-reader-update').hidden,true);reader.close();global.fetch=async()=>({ok:true,json:async()=>edition([own('Depois do fechamento.')],3000)});await api.loadNewsEditorial({force:true});await flush();assert.equal(reader.element.isConnected,false);assert.ok(body.textContent.includes('Leitura inicial preservada.'));passed++;
  for(const [context,clock,label]of [[{clubIds:['flamengo']},'15:00','Brasília'],[{clubIds:[],region:'mundo',displayTimeZone:'Europe/Lisbon',displayTimeZoneLabel:'Lisboa'},'18:00','Lisboa'],[{clubIds:[],region:'mundo',title:'Futebol nos Estados Unidos em uma fixture'},'13:00','Nova York']]){
   api=await load([{...own(),commentary:'Comentário editorial sintético, sem data de criação inventada.'}]);doc=fixture();global.document=doc;const timed={...item,...context,publishedAt:'2026-12-02T18:00:00Z',imageUrl:'https://s2-ge.glbimg.com/reader-time-fixture.jpg',imageCredit:null};reader=api.openNewsReader(timed);body=byClass(reader.element,'news-reader-body');const caption=walk(reader.element).find(node=>node.tagName==='FIGCAPTION');assert.ok(caption.textContent.startsWith('Fonte: ge · Publicação: '));assert.ok(caption.textContent.endsWith(clock+' ('+label+')'));assert.equal(caption.textContent.includes('Foto:'),false);assert.ok(byClass(reader.element,'news-reader-meta').textContent.endsWith(clock+' ('+label+')'));assert.ok(body.textContent.includes('Notícia: '));assert.ok(byClass(body,'news-reader-commentary').textContent.includes(clock+' ('+label+')'));assert.equal(timed.publishedAt,'2026-12-02T18:00:00Z');reader.close();
  }passed++;
  console.log(`OK reader edition ${passed}/${passed}: provenance, priority, excerpts, explicit async action, regional publication clocks, drafts and focus preserved.`);
 }finally{global.fetch=originals.fetch;global.document=originals.document;if(originals.storage)Object.defineProperty(global,'localStorage',originals.storage);else delete global.localStorage;}
})().catch(error=>{console.error(error);process.exitCode=1;});
