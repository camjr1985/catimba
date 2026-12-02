/* Club selection regressions without launching a browser or touching the network. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const walk=node=>[node,...node.children.flatMap(walk)];
const flush=async()=>{for(let index=0;index<10;index++)await new Promise(resolve=>setImmediate(resolve));};
class Element{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentElement=null;this.attributes={};this.dataset={};this.style={};this.listeners={};this.hidden=false;this.className='';this.ownText='';this._value='';this.open=false;}
 get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected;}
 get firstChild(){return this.children[0]||null;}
 // Match native select behavior: assigning an unavailable option loses the value.
 get value(){return this._value;}
 set value(value){value=String(value);this._value=this.tagName==='SELECT'&&!this.children.some(option=>option.value===value)?'':value;}
 set textContent(value){for(const node of [...this.children])node.remove();this.ownText=String(value);if(this.tagName==='SELECT')this._value='';}
 get textContent(){return this.ownText+this.children.map(node=>node.textContent).join('');}
 append(...nodes){for(let node of nodes){if(typeof node!=='object'){const text=new Element('#text',this.ownerDocument);text.ownText=String(node);node=text;}node.remove();node.parentElement=this;this.children.push(node);}}
 insertBefore(node,before){if(node===before)return node;if(!this.children.includes(before))throw Error('Missing reference child');node.remove();const index=this.children.indexOf(before);node.parentElement=this;this.children.splice(index,0,node);return node;}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 remove(){const removesFocus=this.contains(this.ownerDocument.activeElement);if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;if(removesFocus)this.ownerDocument.activeElement=this.ownerDocument.body;}
 contains(node){return this===node||this.children.some(child=>child.contains(node));}
 setAttribute(key,value){this.attributes[key]=String(value);if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]=String(value);}
 getAttribute(key){return this.attributes[key]??null;}
 addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
 trigger(name,extra={}){const event={type:name,button:0,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...extra};for(const fn of this.listeners[name]||[])fn(event);return event;}
 querySelectorAll(selector){return walk(this).slice(1).filter(node=>selector==='[data-news-action]'?node.dataset.newsAction:selector==='[data-news-id]'?node.dataset.newsId:node.tagName===selector.toUpperCase());}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 closest(selector){for(let node=this;node;node=node.parentElement)if(selector==='[hidden]'&&node.hidden)return node;return null;}
 getClientRects(){return this.isConnected&&!this.closest('[hidden]')?[{}]:[];}
 focus(options){this.ownerDocument.activeElement=this;this.focusOptions=options;}
 scrollIntoView(){throw Error('Club selection must not scroll the page automatically');}
}
function fixture(href='https://camjr1985.github.io/catimba/?secao=news'){
 const events=new Map(),entries=[{href,state:{}}];let pointer=0;
 const view={location:new URL(href),scrollY:420,scrolls:[],addEventListener(name,fn){if(!events.has(name))events.set(name,new Set());events.get(name).add(fn);},scrollTo(x,y){this.scrolls.push([x,y]);this.scrollY=y;},requestAnimationFrame(fn){fn();}};
 const move=delta=>{const next=pointer+delta;if(next<0||next>=entries.length)return;pointer=next;view.location=new URL(entries[pointer].href);for(const fn of events.get('popstate')||[])fn({state:entries[pointer].state});};
 view.history={get state(){return entries[pointer].state;},replaceState(state,title,next){entries[pointer]={href:String(next),state};view.location=new URL(next);},pushState(state,title,next){entries.splice(pointer+1);entries.push({href:String(next),state});pointer++;view.location=new URL(next);},back(){move(-1);},forward(){move(1);}};
 const listeners=new Map(),doc={defaultView:view,hidden:false,events:[],createElement(tag){return new Element(tag,this);},getElementById(id){return walk(this.body).find(node=>node.id===id)||null;},addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener(name,fn){listeners.get(name)?.delete(fn);},dispatchEvent(event){this.events.push(event);for(const fn of [...listeners.get(event.type)||[]])fn(event);},querySelectorAll(selector){return this.body.querySelectorAll(selector);}};
 doc.body=new Element('body',doc);doc.activeElement=doc.body;
 const picker=doc.createElement('details');picker.id='club-selection';picker.open=true;
 const summary=doc.createElement('summary');summary.textContent='Escolher clube';
 const directory=doc.createElement('div'),container=doc.createElement('div');picker.append(summary,directory);doc.body.append(picker,container);
 return {doc,view,container,directory,picker,summary};
}
const hasClass=(node,name)=>node.className.split(' ').includes(name);
const byClass=(root,name)=>walk(root).find(node=>hasClass(node,name));
const button=(root,text)=>walk(root).find(node=>node.tagName==='BUTTON'&&node.textContent===text);
const field=(root,label)=>walk(root).find(node=>node.getAttribute('aria-label')===label);
const tiles=root=>walk(root).filter(node=>hasClass(node,'news-club-button'));
const contexts=env=>env.doc.events.filter(event=>event.type==='catimba:club-selected').map(event=>event.detail);
const change=(input,value)=>{input.value=value;input.trigger('change');};
module.exports={Element,fixture,walk,flush,byClass,button,field,tiles,contexts,change};
if(require.main===module)(async()=>{
 const original={fetch:global.fetch,document:global.document,setInterval:global.setInterval,clearInterval:global.clearInterval,storage:Object.getOwnPropertyDescriptor(global,'localStorage')};
 const controllers=[];
 try{
  const {NEWS_CLUBS,getNewsClub}=await import('./news-clubs.js');
  const ceara=NEWS_CLUBS.find(club=>club.name==='Ceará'),now=Date.now(),ids=[...new Set([...NEWS_CLUBS.slice(0,24).map(club=>club.id),'flamengo','palmeiras','remo',ceara.id])];
  const payload={version:1,updatedAt:new Date(now).toISOString(),maxItems:1800,items:ids.flatMap((id,index)=>Array.from({length:3},(_,story)=>({url:`https://ge.globo.com/futebol/times/${id}/noticia/2026/11/30/club-fixture-${index}-${story}.ghtml`,title:`Notícia de teste ${story} do ${getNewsClub(id).name}`,sourceId:'ge',publishedAt:new Date(now-index*3000-story*1000).toISOString(),region:'brasil',topic:'futebol',clubIds:[id]}))),clubFeeds:ids.map(clubId=>({clubId,available:true})),sources:[{id:'ge'}]};
  global.fetch=async value=>({ok:true,json:async()=>String(value).includes('news-editorial-data')?{version:1,updatedAt:payload.updatedAt,items:[]}:payload});
  const stores=new Map([['catimba:v2','private predictions'],['catimba:backup:test','private backup']]);
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem:key=>stores.get(key)??null,setItem:(key,value)=>stores.set(key,value),removeItem:key=>stores.delete(key)}});
  global.setInterval=()=>1;global.clearInterval=()=>{};
  let env=fixture();global.document=env.doc;
  const {mountNews,clubCompetitions}=await import('./news.js');
  const routeImport=fs.readFileSync('news.js','utf8').match(/from '(\.\/news-routing\.js[^']*)'/)[1];
  const routes=await import(routeImport);
  const mount=async current=>{global.document=current.doc;const controller=mountNews(current.container,{clubContainer:current.directory});controllers.push(controller);await flush();return controller;};
  const controller=await mount(env);
  const area=byClass(env.directory,'news-clubs'),search=field(env.directory,'Buscar clube'),advanced=byClass(env.directory,'news-club-filter-details'),selected=byClass(env.directory,'news-selected-club'),grid=byClass(env.directory,'news-club-grid');
  assert.equal(search.placeholder,'Digite o nome do clube');assert.equal(search.parentElement.parentElement,area);assert.ok(area.children.indexOf(search.parentElement)<area.children.indexOf(advanced));assert.ok(area.children.indexOf(selected)<area.children.indexOf(grid));
  assert.equal(advanced.tagName,'DETAILS');assert.equal(advanced.querySelector('summary').textContent,'Mais filtros');assert.equal(advanced.querySelectorAll('select').length,4);assert.equal(grid.getAttribute('tabindex'),'0');
  assert.equal(env.summary.textContent,'Escolher clube');assert.deepEqual(contexts(env),[{clubId:'',competition:null,season:'2026'}]);
  console.log('OK search first, optional advanced filters, selected actions before results and keyboard-focusable results.');

  button(env.directory,'Todos').trigger('click');button(env.directory,'Mostrar mais clubes').trigger('click');
  const page2=byClass(env.directory,'news-club-pager').textContent,choice=tiles(env.directory)[20],choiceId=choice.children[0].getAttribute('data-club-logo');
  assert.match(page2,/40 de/);choice.trigger('click');
  assert.equal(routes.getNewsRoute(env.view).clubId,choiceId);assert.equal(byClass(env.directory,'news-club-pager').textContent,page2);assert.equal(tiles(env.directory).find(node=>node.getAttribute('aria-pressed')==='true')?.getAttribute('aria-label'),`Notícias do ${getNewsClub(choiceId).name}`);
  assert.equal(env.picker.open,false);assert.equal(env.doc.activeElement,env.summary);assert.deepEqual(env.summary.focusOptions,{preventScroll:true});assert.equal(env.view.scrolls.length,0);
  assert.equal(env.summary.textContent,`${getNewsClub(choiceId).name} · ${getNewsClub(choiceId).uf} · Trocar`);assert.equal(contexts(env).length,2);
  assert.ok(env.container.textContent.includes(`Últimas do ${getNewsClub(choiceId).name}`));
  console.log('OK a page-2 club keeps its page, selected tile, URL and feed; the picker closes and returns focus without scrolling.');

  controller.selectClub('flamengo');controller.selectClub('palmeiras');const beforeBack=contexts(env).length;
  env.view.history.back();assert.equal(routes.getNewsRoute(env.view).clubId,'flamengo');assert.equal(contexts(env).at(-1).clubId,'flamengo');assert.equal(contexts(env).length,beforeBack+1);assert.equal(env.summary.textContent,'Flamengo · RJ · Trocar');
  env.view.history.forward();assert.equal(routes.getNewsRoute(env.view).clubId,'palmeiras');assert.equal(contexts(env).at(-1).clubId,'palmeiras');
  const beforeRender=contexts(env).length;controller.selectClub('palmeiras');await controller.refresh();env.doc.dispatchEvent({type:'catimba:news-edited'});const newsSearch=field(env.container,'Buscar notícia');newsSearch.value='teste';newsSearch.trigger('input');assert.equal(contexts(env).length,beforeRender);
  button(env.container,'Limpar filtros').trigger('click');assert.deepEqual(contexts(env).at(-1),{clubId:'',competition:null,season:'2026'});assert.equal(contexts(env).length,beforeRender+1);assert.equal(env.summary.textContent,'Escolher clube');
  console.log('OK Back/Forward and clear publish current club context once; feed refresh, edits and news searches do not repeat it.');

  const remo=getNewsClub('remo'),membership=clubCompetitions(remo).find(row=>row.competition!==clubCompetitions(remo)[0].competition)||clubCompetitions(remo)[0];
  env=fixture(`https://camjr1985.github.io/catimba/?secao=news&clube=remo&regiao=norte&uf=PA&competicao=${membership.competition}`);const restored=await mount(env);
  const region=field(env.directory,'Região dos clubes nas notícias'),uf=field(env.directory,'Estado dos clubes nas notícias'),competition=field(env.directory,'Campeonato ou divisão dos clubes nas notícias');
  assert.equal(region.value,'norte');assert.equal(uf.value,'PA');assert.equal(competition.value,membership.competition);assert.deepEqual(contexts(env),[{clubId:'remo',competition:membership.competition,season:String(membership.season||remo.season||'2026')}]);assert.equal(env.summary.textContent,'Remo · PA · Trocar');assert.ok(tiles(env.directory).some(node=>node.getAttribute('aria-pressed')==='true'));
  const initialContextCount=contexts(env).length;button(env.directory,'Ver notícias').trigger('click');assert.equal(env.picker.open,false);assert.equal(contexts(env).length,initialContextCount);
  env.picker.open=true;button(env.directory,'Limpar seleção').trigger('click');assert.equal(routes.getNewsRoute(env.view).clubId,'');assert.equal(region.value,'norte');assert.equal(uf.value,'PA');assert.equal(competition.value,membership.competition);assert.deepEqual(contexts(env).at(-1),{clubId:'',competition:null,season:'2026'});assert.equal(env.picker.open,false);
  restored.selectClub('remo');const beforeRegionChange=contexts(env).length;change(region,'nordeste');assert.equal(routes.getNewsRoute(env.view).clubId,'');assert.deepEqual(contexts(env).at(-1),{clubId:'',competition:null,season:'2026'});assert.equal(contexts(env).length,beforeRegionChange+1);assert.equal(uf.value,'');assert.equal(competition.value,'');
  const beforeSubject=contexts(env).length;change(field(env.container,'Assunto'),'esportes');assert.equal(contexts(env).length,beforeSubject);
  console.log('OK native-like selects restore deep-link region/state/competition and correct membership; clear keeps geography and geographic changes clear context.');

  restored.selectClub('palmeiras');const beforeRequest=contexts(env).length;env.doc.dispatchEvent({type:'catimba:club-news',detail:{clubId:'flamengo'}});assert.equal(routes.getNewsRoute(env.view).clubId,'flamengo');assert.equal(contexts(env).at(-1).clubId,'flamengo');assert.equal(contexts(env).length,beforeRequest+1);
  const beforeUrl=contexts(env).length;routes.navigateNews({clubId:ceara.id,clubRegion:'nordeste',clubUf:'CE',clubCompetition:''},{view:env.view});assert.equal(contexts(env).at(-1).clubId,ceara.id);assert.equal(contexts(env).length,beforeUrl+1);assert.equal(env.summary.textContent,'Ceará · CE · Trocar');
  console.log('OK table-to-news requests and in-session URL navigation synchronize club context once.');

  env=fixture('https://camjr1985.github.io/catimba/?secao=tables');await mount(env);assert.equal(env.picker.open,true);
  button(env.directory,'Todos').trigger('click');const nextTablePage=button(env.directory,'Mostrar mais clubes');nextTablePage.focus();nextTablePage.trigger('click');assert.equal(env.doc.activeElement,nextTablePage,'Show more keeps its existing focused button');
  const tableChoice=tiles(env.directory)[20],tableClubId=tableChoice.children[0].getAttribute('data-club-logo');tableChoice.focus();tableChoice.trigger('click');assert.equal(routes.getNewsRoute(env.view).section,'tables');assert.equal(env.picker.open,true);assert.equal(contexts(env).length,2);
  const focusedTile=tiles(env.directory).find(node=>node.getAttribute('aria-pressed')==='true');assert.equal(tableChoice.isConnected,false);assert.ok(env.doc.activeElement===focusedTile,'The replacement selected tile receives focus');assert.equal(focusedTile.children[0].getAttribute('data-club-logo'),tableClubId);assert.deepEqual(focusedTile.focusOptions,{preventScroll:true});assert.equal(env.view.scrolls.length,0);assert.match(byClass(env.directory,'news-club-pager').textContent,/40 de/);
  await controllers.at(-1).refresh();let liveFocusedTile=tiles(env.directory).find(node=>node.getAttribute('aria-pressed')==='true');assert.ok(env.doc.activeElement===liveFocusedTile,'A feed refresh preserves focused club identity');assert.equal(focusedTile.isConnected,false);assert.deepEqual(liveFocusedTile.focusOptions,{preventScroll:true});
  let tableAction=button(env.directory,'Ver tabela');tableAction.focus();env.doc.dispatchEvent({type:'catimba:news-edited'});const replacementAction=button(env.directory,'Ver tabela');assert.equal(tableAction.isConnected,false);assert.ok(env.doc.activeElement===replacementAction,'Editorial rendering preserves the selected club action');assert.deepEqual(replacementAction.focusOptions,{preventScroll:true});
  const stableSearch=field(env.directory,'Buscar clube');stableSearch.focus();await controllers.at(-1).refresh();assert.ok(env.doc.activeElement===stableSearch,'Rendering never steals focus from a connected input');
  const clearTableClub=button(env.directory,'Limpar seleção');clearTableClub.focus();clearTableClub.trigger('click');assert.equal(clearTableClub.isConnected,false);const allTableClubs=field(env.directory,'Buscar clube');assert.ok(env.doc.activeElement===allTableClubs);assert.equal(allTableClubs.isConnected,true);assert.deepEqual(allTableClubs.focusOptions,{preventScroll:true});assert.equal(env.picker.open,true);assert.equal(routes.getNewsRoute(env.view).clubId,'');assert.equal(env.view.scrolls.length,0);assert.equal(contexts(env).length,3);
  env.doc.addEventListener('catimba:navigate',event=>routes.navigateNews({section:event.detail.section},{view:env.view}));env.doc.dispatchEvent({type:'catimba:club-news',detail:{clubId:'palmeiras'}});assert.equal(routes.getNewsRoute(env.view).section,'news');assert.equal(env.picker.open,false);assert.equal(env.doc.activeElement,env.summary);assert.equal(contexts(env).at(-1).clubId,'palmeiras');assert.equal(contexts(env).length,4);
  assert.equal(stores.get('catimba:v2'),'private predictions');assert.equal(stores.get('catimba:backup:test'),'private backup');
  console.log('OK tables preserve the picker, page and keyboard focus on the new tile; pagination retains focus, and private predictions/backups stay intact. Node DOM assertions do not certify browser geometry.');
 }finally{
  for(const controller of controllers)controller.destroy();global.fetch=original.fetch;global.document=original.document;global.setInterval=original.setInterval;global.clearInterval=original.clearInterval;if(original.storage)Object.defineProperty(global,'localStorage',original.storage);else delete global.localStorage;
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
