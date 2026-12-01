/* UI contracts only. Actual storage, downloads and rendering use the cloud suite. */
const assert=require('node:assert/strict');
class Element{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.listeners={};this.value='';this.ownText='';this.disabled=false;this.hidden=false;this.checked=false;this.inert=false;this.open=false;this.files=[];}
 set textContent(value){this.ownText=String(value);for(const child of this.children)child.parentNode=null;this.children=[];}get textContent(){return this.ownText+this.children.map(child=>child.textContent).join('');}
 append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);if(this.tagName==='SELECT'&&this.children.length===1)this.value=node.value;}}
 replaceChildren(...nodes){this.textContent='';this.append(...nodes);}remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}}
 setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
 addEventListener(type,handler){(this.listeners[type]??=[]).push(handler);}removeEventListener(type,handler){this.listeners[type]=(this.listeners[type]||[]).filter(value=>value!==handler);}
 contains(node){return node===this||this.children.some(child=>child.contains(node));}focus(){this.ownerDocument.activeElement=this;}
 async dispatch(type){for(const handler of [...this.listeners[type]||[]])await handler({target:this,preventDefault(){}});}
 click(){if(this.disabled||this.inert)return Promise.resolve();if(this.tagName==='A'&&this.download)this.ownerDocument.downloads.push({href:this.href,name:this.download});return this.dispatch('click');}
}
const walk=node=>[node,...node.children.flatMap(walk)];
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const summary=(overrides={})=>({source:{origin:'https://camjr1985.github.io',path:'/catimba/',kind:'github-pages'},createdAt:'2026-12-01T10:00:00Z',localKeys:5,predictionSnapshots:3,migrationArchives:2,localHistoryCopies:1,participants:2,predictions:4,completePredictions:3,lineups:1,teamLineups:2,champions:1,newsDrafts:1,livePositions:11,hasMemoryState:true,...overrides});
const inspection=(overrides={})=>({ok:true,complete:true,summary:summary(),backup:{memoryState:{raw:'same'},localStorage:[{key:'catimba:v2',value:'same'}],warnings:[]},...overrides});
const exported=(overrides={})=>({...inspection(),serialized:'{"fixture":"private backup bytes"}',warnings:[],...overrides});
function harness(mount,service={},options={}){
 const downloads=[],urlMap=new Map(),revoked=[];let factoryCalls=0,reloads=0;
 const observers=new Set(),globalListeners={},doc={downloads,createElement(tag){const node=new Element(tag,this);if(options.legacyInert)delete node.inert;return node;},querySelectorAll(selector){assert.equal(selector,'button,input,select,textarea');return walk(this.body).filter(node=>['BUTTON','INPUT','SELECT','TEXTAREA'].includes(node.tagName));},addEventListener(type,handler){(globalListeners[type]??=[]).push(handler);},removeEventListener(type,handler){globalListeners[type]=(globalListeners[type]||[]).filter(value=>value!==handler);}};
 doc.body=doc.createElement('body');doc.activeElement=doc.body;doc.defaultView={location:{href:'https://camjr1985.github.io/catimba/?secao=picks',reload(){reloads++;}},MutationObserver:class{constructor(callback){this.callback=callback;}observe(){observers.add(this.callback);}disconnect(){observers.delete(this.callback);}}};
 const outside=doc.createElement('input'),container=doc.createElement('div');doc.body.append(outside,container);
 const api={async exportBackup(){return exported();},async inspectBackup(){return inspection();},async importBackup(){return{ok:true,confirmed:true,needsReview:false,reloadRequired:true,summary:summary()};},...service};
 const URL={createObjectURL(blob){const url='blob:fixture-'+urlMap.size;urlMap.set(url,blob);return url;},revokeObjectURL(url){revoked.push(url);urlMap.delete(url);}};
 class FixtureBlob{constructor(parts,options){this.parts=parts;this.type=options.type;}}
 const ui=mount(container,{createService:async()=>{factoryCalls++;return api;},URL,Blob:FixtureBlob,...options});
 const all=()=>walk(container),button=name=>{const node=all().find(node=>node.tagName==='BUTTON'&&node.textContent===name);assert.ok(node,`Missing button ${name}`);return node;},field=name=>{const node=all().find(node=>node.attributes['aria-label']===name);assert.ok(node,`Missing field ${name}`);return node;};
 return{ui,doc,outside,container,all,button,field,downloads,urlMap,revoked,notifyMutation:()=>{for(const observer of observers)observer();},guard:(type,target,properties={})=>{let prevented=false;for(const handler of globalListeners[type]||[])handler({type,target,...properties,preventDefault(){prevented=true;},stopImmediatePropagation(){}});return prevented;},factoryCalls:()=>factoryCalls,reloads:()=>reloads,status:()=>all().find(node=>node.className==='domain-migration__status'),select:async file=>{const input=field('Selecionar backup de migração');input.files=file?[file]:[];await input.dispatch('change');}};
}
(async()=>{
 const {mountDomainMigration}=await import('./domain-migration-ui.js');
 {
  const h=harness(mountDomainMigration);assert.equal(h.factoryCalls(),0,'Mounting the folded panel performs no storage work');assert.equal(h.ui.element.open,false);assert.equal(h.ui.element.children[0].tagName,'SUMMARY');assert.equal(h.button('Restaurar neste navegador').disabled,true);
  await h.button('Preparar backup deste navegador').click();assert.equal(h.factoryCalls(),1);assert.equal(h.status().dataset.state,'info');assert.ok(h.container.textContent.includes('6'),'Recovery counts add source copies, without inferring missing counters');
  assert.equal(h.all().filter(node=>node.className==='domain-migration__review-keys').length,0,'A v1 result without the optional diagnostic keeps its existing preview');
  await h.button('Baixar backup').click();assert.equal(h.downloads.length,1);const download=h.downloads[0];assert.equal(download.name,'catimba-migracao-2026-12-01.json');assert.equal(h.urlMap.get(download.href).parts[0],exported().serialized,'Download bytes are the reviewed snapshot');assert.ok(h.status().textContent.includes('Download solicitado'));assert.notEqual(h.status().dataset.state,'success','Requesting a download does not confirm a file was saved');h.ui.destroy();assert.ok(h.revoked.includes(download.href));
 }
 {
  let captures=0;const h=harness(mountDomainMigration,{async exportBackup(){captures++;return exported({serialized:captures===1?'old snapshot':'latest snapshot',summary:summary({predictions:captures===1?4:5})});}});
  await h.button('Preparar backup deste navegador').click();await h.button('Baixar backup').click();assert.equal(captures,2,'Download captures the current state again');assert.equal(h.urlMap.get(h.downloads[0].href).parts[0],'latest snapshot','Edits after prepare are included');assert.ok(h.all().find(node=>node.dataset.metric==='predictions').textContent.includes('5'));h.ui.destroy();
 }
 {
  let captures=0;const h=harness(mountDomainMigration,{async exportBackup(){return ++captures===1?exported():exported({complete:false,serialized:'partial snapshot',warnings:['predictions-timeout']});}});
  await h.button('Preparar backup deste navegador').click();await h.button('Baixar backup').click();assert.equal(h.downloads.length,0,'A complete copy becoming partial must never download under the complete label');assert.equal(h.status().dataset.state,'warning');assert.equal(h.button('Baixar cópia parcial').hidden,false);await h.button('Baixar cópia parcial').click();assert.equal(h.downloads.length,1);assert.ok(h.downloads[0].name.includes('-parcial-'));h.ui.destroy();
 }
 {
  let captures=0;const wait=deferred(),h=harness(mountDomainMigration,{exportBackup(){return ++captures===1?Promise.resolve(exported()):wait.promise;}});
  await h.button('Preparar backup deste navegador').click();const pending=h.button('Baixar backup').click();await Promise.resolve();await Promise.resolve();await h.button('Cancelar seleção').click();wait.resolve(exported());await pending;assert.equal(h.downloads.length,0,'A cancelled recapture cannot issue a late download');h.ui.destroy();
 }
 {
  const h=harness(mountDomainMigration,{async exportBackup(){return exported({summary:summary({predictions:0,completePredictions:0}),complete:false,warnings:['predictions-timeout']});}});
  await h.button('Preparar backup deste navegador').click();assert.equal(h.status().dataset.state,'warning');assert.ok(h.container.textContent.includes('0 palpites com placar'));assert.ok(h.container.textContent.includes('não comprova resgate'));assert.ok(h.container.textContent.includes('Cópia incompleta'));await h.button('Baixar cópia parcial').click();assert.ok(h.downloads[0].name.includes('-parcial-'));assert.equal(h.status().dataset.state,'warning');h.ui.destroy();
 }
 {
  let imports=0,reads=0;const h=harness(mountDomainMigration,{async inspectBackup(raw){assert.equal(raw,'bad');return{ok:false,reason:'invalid-schema'};},async importBackup(){imports++;}});
  await h.select({size:3,text:async()=>{reads++;return'bad';}});assert.equal(reads,1);assert.equal(imports,0);assert.equal(h.status().dataset.state,'error');assert.equal(h.button('Restaurar neste navegador').disabled,true);
  await h.select({size:160_000_001,text:async()=>{throw Error('Oversized file must not be read');}});assert.ok(h.status().textContent.includes('limite'));assert.equal(imports,0);h.ui.destroy();
 }
 {
  let imports=0;const h=harness(mountDomainMigration,{async inspectBackup(){return inspection({complete:false});},async importBackup(){imports++;}});
  await h.select({size:2,text:async()=>'{}'});assert.equal(h.button('Restaurar neste navegador').disabled,true);await h.button('Restaurar neste navegador').click();assert.equal(imports,0);assert.equal(h.status().dataset.state,'warning');h.ui.destroy();
 }
 {
  const calls=[],h=harness(mountDomainMigration,{async importBackup(serialized,options){calls.push({serialized,options});return calls.length===1?{ok:false,confirmed:false,reason:'conflicts',needsReview:true,conflicts:['catimba:v2','catimba:news-editorial:v1']}:{ok:true,confirmed:true,needsReview:false,reloadRequired:true,summary:summary()};}});
  await h.select({size:4,text:async()=>'file'});assert.equal(calls.length,0,'Preview is read-only');await h.button('Restaurar neste navegador').click();assert.deepEqual(calls[0],{serialized:'file',options:{conflictPolicy:'review',allowIncomplete:false}});assert.equal(h.status().dataset.state,'warning');assert.ok(h.container.textContent.includes('Rascunhos das notícias'));
  const replace=h.field('Autorizar substituição dos dados em conflito');assert.equal(replace.checked,false);replace.checked=true;await replace.dispatch('change');await h.button('Confirmar substituição').click();assert.equal(calls[1].options.conflictPolicy,'replace');assert.equal(h.status().dataset.state,'success');assert.equal(h.button('Preparar backup deste navegador').disabled,true);assert.equal(h.button('Restaurar neste navegador').disabled,true);assert.equal(h.button('Cancelar seleção').disabled,true,'A completed restore cannot subsequently be described as cancelled');assert.equal(h.outside.inert,true,'The old engine memory must not be edited before reload');const replacement=h.doc.createElement('button');h.doc.body.append(replacement);h.notifyMutation();assert.equal(replacement.inert,true,'New sibling branches are locked after a render');assert.equal(h.reloads(),0,'Import success does not silently reload');await h.button('Recarregar com os dados importados').click();assert.equal(h.reloads(),1);h.ui.destroy();assert.equal(h.outside.inert,false);assert.equal(replacement.inert,false);
 }
 {
  let options;const h=harness(mountDomainMigration,{async inspectBackup(){return inspection({backup:{memoryState:{raw:'open'},localStorage:[{key:'catimba:v2',value:'saved'}],warnings:[]}});},async importBackup(raw,choice){options=choice;return{ok:false,reason:'destination-backup-incomplete',needsReview:true};}});
  await h.select({size:2,text:async()=>'{}'});assert.equal(h.button('Restaurar neste navegador').disabled,true,'Divergent memory and saved state require a user choice');const primary=h.field('Estado principal a restaurar');primary.value='memory';await primary.dispatch('change');await h.button('Restaurar neste navegador').click();assert.equal(options.primarySource,'memory');assert.equal(options.conflictPolicy,'review');assert.equal(h.status().dataset.state,'warning');h.ui.destroy();
 }
 {
  const h=harness(mountDomainMigration,{async importBackup(){return{ok:true,confirmed:false,needsReview:true,reloadRequired:true,summary:summary({quarantined:2}),warnings:['invalid-records-archived-not-activated']};}});
  await h.select({size:2,text:async()=>'{}'});await h.button('Restaurar neste navegador').click();assert.equal(h.status().dataset.state,'warning');assert.ok(h.status().textContent.includes('não está confirmada'));assert.equal(h.button('Recarregar para conferir').hidden,false);assert.equal(h.button('Restaurar neste navegador').disabled,true);h.ui.destroy();
 }
 {
  const wait=deferred();let imports=0;const h=harness(mountDomainMigration,{async inspectBackup(){imports++;return inspection();}}),pending=h.select({size:2,text:()=>wait.promise});
  assert.equal(h.ui.element.getAttribute('aria-busy'),'true');await h.button('Cancelar seleção').click();wait.resolve('{}');await pending;assert.equal(imports,0,'Cancelled file reads never reach validation/storage service');assert.equal(h.factoryCalls(),0);assert.ok(h.status().textContent.includes('canceladas'));assert.equal(h.button('Restaurar neste navegador').disabled,true);h.ui.destroy();
 }
 {
  const wait=deferred(),h=harness(mountDomainMigration,{exportBackup:()=>wait.promise}),pending=h.button('Preparar backup deste navegador').click();await Promise.resolve();await Promise.resolve();await h.button('Cancelar seleção').click();wait.resolve(exported());await pending;assert.equal(h.button('Baixar backup').hidden,true);assert.ok(h.status().textContent.includes('canceladas'));h.ui.destroy();
 }
 {
  const wait=deferred(),h=harness(mountDomainMigration,{importBackup:()=>wait.promise});await h.select({size:2,text:async()=>'{}'});const pending=h.button('Restaurar neste navegador').click();await Promise.resolve();await Promise.resolve();assert.equal(h.outside.inert,true,'Other editing controls are inert while import is pending');h.outside.disabled=true;assert.equal(h.button('Cancelar seleção').disabled,true,'An import transaction cannot be silently cancelled');wait.resolve({ok:false,confirmed:false,reason:'import-verification-failed',rolledBack:false,needsReview:true});await pending;assert.equal(h.outside.inert,true,'Uncertain rollback keeps editing blocked until reload or teardown');assert.equal(h.outside.disabled,true,'A background disabled state is not overwritten by UI cleanup');assert.notEqual(h.status().dataset.state,'success');assert.ok(h.status().textContent.includes('não continue'));h.ui.destroy();assert.equal(h.outside.inert,false);assert.equal(h.outside.disabled,true);
 }
 {
  const h=harness(mountDomainMigration,{}, {legacyInert:true});await h.select({size:2,text:async()=>'{}'});await h.button('Restaurar neste navegador').click();assert.equal(h.outside.disabled,true,'Older browsers disable external editing controls');const link=h.doc.createElement('a');h.doc.body.append(link);h.notifyMutation();assert.equal(h.guard('click',link),true,'Fallback captures navigation outside the panel');assert.equal(h.guard('beforeinput',h.outside),true);assert.equal(h.guard('keydown',link,{key:'F5'}),false,'Browser reload remains available');h.ui.destroy();assert.equal(h.outside.disabled,false);assert.equal(h.guard('click',link),false,'Teardown removes capture guards');
 }
 {
  const h=harness(mountDomainMigration,{async exportBackup(){throw Error('private data must never be shown');}});await h.button('Preparar backup deste navegador').click();assert.equal(h.status().dataset.state,'error');assert.ok(!h.container.textContent.includes('private data'));assert.equal(h.button('Preparar backup deste navegador').disabled,false);h.ui.destroy();
 }
 {
  const names=['catimba:edicao-pendente','catimba:<img src=x onerror=alert(1)>','catimba:'+ 'longo'.repeat(500)],secret='VALUE_MUST_NEVER_APPEAR_IN_THE_PREVIEW';
  const h=harness(mountDomainMigration,{async exportBackup(){return exported({complete:false,summary:summary({unrecognizedLocalStorageKeys:names}),warnings:['unknown-catimba-keys'],backup:{...inspection().backup,unrecognizedLocalStorageKeys:names,unrelatedPrivateValue:secret},serialized:secret});}});
  await h.button('Preparar backup deste navegador').click();const disclosure=h.all().find(node=>node.className==='domain-migration__review-keys');assert.ok(disclosure);assert.equal(disclosure.open,false,'Diagnostic names are disclosed only when the reader opens the section');assert.equal(disclosure.children[0].textContent,'Registros a revisar');assert.deepEqual(walk(disclosure).filter(node=>node.tagName==='CODE').map(node=>node.textContent),names,'Diagnostic names are rendered exactly as text, including HTML-like and long keys');assert.equal(h.all().filter(node=>['IMG','SCRIPT'].includes(node.tagName)).length,0);assert.ok(!h.container.textContent.includes(secret),'The preview never renders values or the serialized payload');assert.equal(h.status().dataset.state,'warning');assert.equal(h.button('Restaurar neste navegador').disabled,true);assert.ok(h.container.textContent.includes('migração continua bloqueada'));await h.button('Baixar cópia parcial').click();assert.equal(h.status().dataset.state,'warning');assert.ok(h.downloads[0].name.includes('-parcial-'));h.ui.destroy();
 }
 {
  const names=['catimba:preferencia-futura','catimba:<script>nao-executar</script>'];let imports=0;
  const h=harness(mountDomainMigration,{async inspectBackup(){return inspection({complete:false,backup:{...inspection().backup,unrecognizedLocalStorageKeys:names,warnings:['unknown-catimba-keys']}});},async importBackup(){imports++;}});
  await h.select({size:2,text:async()=>'{}'});const disclosure=h.all().find(node=>node.className==='domain-migration__review-keys');assert.ok(disclosure,'Partial files show the same diagnostic during read-only inspection');assert.deepEqual(walk(disclosure).filter(node=>node.tagName==='CODE').map(node=>node.textContent),names);assert.equal(h.all().filter(node=>node.tagName==='SCRIPT').length,0);assert.equal(h.status().dataset.state,'warning');assert.equal(h.button('Restaurar neste navegador').disabled,true);await h.button('Restaurar neste navegador').click();assert.equal(imports,0,'Displaying names never relaxes the incomplete-file import gate');h.ui.destroy();
 }
 {
  const names=['catimba:diagnostico-top-level'],h=harness(mountDomainMigration,{async exportBackup(){return exported({complete:false,unrecognizedLocalStorageKeys:names});}});await h.button('Preparar backup deste navegador').click();assert.deepEqual(h.all().filter(node=>node.tagName==='CODE').map(node=>node.textContent),names,'The documented export-level optional diagnostic is supported');h.ui.destroy();
 }
 {
  const h=harness(mountDomainMigration,{async exportBackup(){return exported({summary:{source:{origin:'https://example.test',path:'/<img src=x>'},createdAt:'invalid'}});}});await h.button('Preparar backup deste navegador').click();const metrics=h.all().filter(node=>node.dataset.metric);assert.ok(metrics.every(node=>node.textContent.includes('Não informado')),'Missing counts are never fabricated as zero');assert.equal(h.all().filter(node=>node.tagName==='IMG').length,0,'Summary metadata is rendered as text, never HTML');h.ui.destroy();
 }
 console.log('OK lazy/read-only preview, fresh download bytes, complete→partial review, zero/missing/partial counts, invalid/oversized files, explicit review/replace/primary choice, readback-only success, quarantined data, cancellation/stale replies, persistent import editing lock and optional name-only review diagnostics without enabling partial imports. Browser download/storage/rendering remain cloud checks.');
})().catch(error=>{console.error(error);process.exitCode=1;});
