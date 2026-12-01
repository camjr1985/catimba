'use strict';
// Functional presentation tests only: synthetic DOM/models/callbacks, no SDK/backend/browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
class Element{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.listeners={};this.ownText='';this.hidden=false;this.disabled=false;this.value='';}
 set textContent(value){this.ownText=String(value);for(const node of this.children)node.parentNode=null;this.children=[];}get textContent(){return this.ownText+this.children.map(node=>node.textContent).join('');}
 append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);}}remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}}
 setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
 addEventListener(type,handler){(this.listeners[type]??=[]).push(handler);}removeEventListener(type,handler){this.listeners[type]=(this.listeners[type]||[]).filter(value=>value!==handler);}
 focus(){this.ownerDocument.focusCalls++;this.ownerDocument.activeElement=this;}
 async click(){if(this.disabled||!visible(this))return;for(const listener of [...this.listeners.click||[]])await listener({target:this,preventDefault(){}});await flush();}
}
const walk=node=>[node,...node.children.flatMap(walk)];
const visible=node=>!node.hidden&&(!node.parentNode||visible(node.parentNode));
const flush=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function model(changes={}){
 const identityId=changes.identityId||'carlinhos',sessionId=changes.sessionId||'session-c1',roundId=changes.roundId||'brasileirao:2026:37';
 return{account:{state:'verified',identityId,sessionId,serverVerified:true,email:'qa@example.test',...changes.account},round:{id:roundId,label:'37ª rodada',competitionId:'brasileirao',season:'2026',competitionLabel:'Brasileirão 2026',...changes.round},sync:{identityId,sessionId,roundId,phase:'pending',coreSaveStatus:'draft',canSaveCurrentRound:true,canRetryCurrentRound:true,pendingVisible:10,pendingOther:2,draftRevision:'generation-1',requestId:'',operationId:'',operationSettled:false,localPersisted:true,conflicts:[],...changes.sync}};
}
function saved(changes={}){
 const value=model(changes);Object.assign(value.sync,{phase:'confirmed',coreSaveStatus:'saved',pendingVisible:0,pendingOther:0,operationId:'operation-1',operationSettled:true,progress:{confirmed:10,total:10,pending:0},...changes.sync});
 value.sync.ack={serverConfirmed:true,identityId:value.account.identityId,sessionId:value.account.sessionId,roundId:value.round.id,operationId:value.sync.operationId,draftRevision:value.sync.draftRevision,...changes.ack};return value;
}
function conflict(changes={}){
 const value=model(changes);Object.assign(value.sync,{phase:'conflict',coreSaveStatus:'conflict',pendingVisible:1,...changes.sync});value.sync.conflicts=[{id:'conflict-1',matchId:'brasileirao:2026:cbf:901001',label:'PARTIDA PRIVADA CARLINHOS',identityId:value.account.identityId,sessionId:value.account.sessionId,roundId:value.round.id,local:[0,2],saved:[1,1],serverRevision:4,...changes.conflict}];return value;
}
function harness(mount,options={}){
 const calls=[],doc={focusCalls:0,createElement(tag){return new Element(tag,this);}};doc.body=doc.createElement('body');doc.activeElement=doc.body;const container=doc.createElement('div');doc.body.append(container);
 const callbacks=Object.fromEntries(['onSignIn','onSignOut','onSave','onRetry','onResolveConflict'].map(name=>[name,async payload=>{calls.push({name,payload});}]));
 const ui=mount(container,{...callbacks,...options});const all=()=>walk(container),byClass=className=>all().find(node=>(node.className||'').split(' ').includes(className)),button=label=>{const node=all().find(node=>node.tagName==='BUTTON'&&node.textContent===label);assert.ok(node,`Missing button: ${label}`);return node;};
 return{ui,doc,container,calls,all,byClass,button,status:()=>byClass('shared-picks__status'),private:()=>byClass('shared-picks__private')};
}
let cases=0;async function test(label,fn){await fn();cases++;console.log('OK '+label);}
(async()=>{
 const {mountSharedPicksPanel}=await import('./shared-picks-ui.js');
 await test('Google sign-in is explicit, deduplicated and never grants identity from callback success',async()=>{
  const wait=deferred(),h=harness(mountSharedPicksPanel,{onSignIn:payload=>{h.calls.push({name:'onSignIn',payload});return wait.promise;}});
  assert.equal(h.calls.length,0);assert.equal(h.private().hidden,true);await h.button('Entrar com Google').click();await h.button('Autorizando…').click();assert.equal(h.calls.length,1);assert.equal(h.calls[0].payload.provider,'google');wait.resolve({ok:true,identityId:'carlinhos'});await flush();assert.equal(h.private().hidden,true);assert.notEqual(h.status().dataset.state,'confirmed');
  h.ui.render({account:{state:'unassigned',email:'<img src=x>'}});assert.equal(h.private().hidden,true);assert.ok(h.status().textContent.includes('ainda não está associada'));assert.equal(h.all().filter(node=>node.tagName==='SELECT').length,0);assert.equal(h.all().filter(node=>node.tagName==='IMG').length,0);h.ui.destroy();
 });
 await test('checking/error immediately hide private data and require a new verified session',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(conflict());assert.ok(h.container.textContent.includes('PARTIDA PRIVADA CARLINHOS'));
  h.ui.render({account:{state:'checking',email:'new@example.test'}});assert.equal(h.private().hidden,true);assert.ok(!h.container.textContent.includes('PARTIDA PRIVADA CARLINHOS'));assert.ok(h.status().textContent.includes('Conferindo'));assert.equal(h.button('Salvar meus palpites').disabled,true);
  h.ui.render({account:{state:'error',email:'new@example.test'}});assert.ok(h.status().textContent.includes('Não foi possível verificar'));assert.equal(h.private().hidden,true);
  h.ui.render(conflict());assert.equal(h.private().hidden,true,'Old verified epoch cannot reappear');h.ui.render(conflict({sessionId:'session-c2'}));assert.equal(h.private().hidden,false);h.ui.destroy();
 });
 await test('trusted account/sync/round binding is required; names never create permission',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(null);assert.equal(h.private().hidden,true);h.ui.render(model({account:{serverVerified:false}}));assert.equal(h.private().hidden,true);h.ui.render(model({sync:{identityId:'tiba'}}));assert.equal(h.private().hidden,true);h.ui.render(model({sync:{sessionId:'old'}}));assert.equal(h.private().hidden,true);h.ui.render(model({sync:{roundId:'other-round'}}));assert.equal(h.private().hidden,true);h.ui.render(model({sessionId:'fresh-c'}));assert.equal(h.private().hidden,false);h.ui.destroy();
 });
 await test('save scope is visible and callback contains only current identity/round context',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(model());assert.ok(h.container.textContent.includes('37ª rodada · Brasileirão 2026'));assert.ok(h.container.textContent.includes('Somente seus palpites desta rodada'));assert.ok(h.container.textContent.includes('2 pendências em outras rodadas'));await h.button('Salvar meus palpites').click();assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,'onSave');assert.equal(h.calls[0].payload.roundId,'brasileirao:2026:37');assert.equal(h.calls[0].payload.identityId,'carlinhos');assert.ok(h.calls[0].payload.actionId);assert.ok(!Object.hasOwn(h.calls[0].payload,'predictions'));assert.ok(!Object.hasOwn(h.calls[0].payload,'scores'));assert.notEqual(h.status().dataset.state,'confirmed');h.ui.destroy();
 });
 await test('double click and callback resolution cannot fake server ACK or duplicate saving',async()=>{
  const wait=deferred(),h=harness(mountSharedPicksPanel,{onSave:payload=>{h.calls.push({name:'onSave',payload});return wait.promise;}});h.ui.render(model());await h.button('Salvar meus palpites').click();await h.button('Salvando…').click();assert.equal(h.calls.length,1);h.ui.render(model());assert.equal(h.button('Salvando…').disabled,true,'Identical realtime render cannot unlock a write');wait.resolve({ok:true,cached:true});await flush();assert.equal(h.button('Salvar meus palpites').disabled,true);assert.notEqual(h.status().dataset.state,'confirmed');assert.equal(h.button('Conferir envio').disabled,false);h.ui.render(saved());assert.equal(h.status().dataset.state,'confirmed');h.ui.destroy();
 });
 await test('only current complete group plus core saved authorizes confirmed appearance',async()=>{
  for(const changed of [{sync:{coreSaveStatus:'draft'}},{sync:{progress:{confirmed:8,total:10,pending:2}}},{sync:{operationSettled:false}},{ack:{serverConfirmed:false}},{ack:{draftRevision:'old-generation'}},{ack:{operationId:'old-operation'}},{ack:{identityId:'tiba'}},{ack:{sessionId:'old-session'}},{ack:{roundId:'old-round'}}]){const h=harness(mountSharedPicksPanel);h.ui.render(saved(changed));assert.notEqual(h.status().dataset.state,'confirmed',JSON.stringify(changed));h.ui.destroy();}
  const h=harness(mountSharedPicksPanel);h.ui.render(saved());assert.equal(h.status().dataset.state,'confirmed');h.ui.destroy();
 });
 await test('partial 8+2 progress and offline retry preserve the original pending request',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(model({sync:{phase:'offline',coreSaveStatus:'retry-required',operationId:'operation-1',requestId:'mutation-original-8',pendingVisible:2,progress:{confirmed:8,total:10,pending:2}}}));assert.ok(h.container.textContent.includes('8 de 10 confirmados · 2 pendentes'));assert.equal(h.button('Salvar meus palpites').disabled,true);await h.button('Verificar conexão').click();assert.equal(h.calls[0].name,'onRetry');assert.equal(h.calls[0].payload.pendingRequestId,'mutation-original-8');assert.notEqual(h.status().dataset.state,'confirmed');h.ui.destroy();
 });
 await test('new edits during save stay pending and next click is released only after operation settles',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(model());await h.button('Salvar meus palpites').click();h.ui.render(model({sync:{phase:'saving',coreSaveStatus:'saving',pendingVisible:1,draftRevision:'generation-2',operationId:'operation-1',progress:{confirmed:8,total:10,pending:2}}}));assert.equal(h.button('Salvar meus palpites').disabled,true);
  h.ui.render(model({sync:{phase:'pending',coreSaveStatus:'draft',pendingVisible:1,draftRevision:'generation-2',operationId:'operation-1',operationSettled:true,actionId:h.calls[0].payload.actionId,progress:{confirmed:10,total:10,pending:0},ack:{serverConfirmed:true,identityId:'carlinhos',sessionId:'session-c1',roundId:'brasileirao:2026:37',operationId:'operation-1',draftRevision:'generation-1'}}}));assert.notEqual(h.status().dataset.state,'confirmed');assert.equal(h.button('Salvar meus palpites').disabled,false);await h.button('Salvar meus palpites').click();assert.equal(h.calls.filter(call=>call.name==='onSave').length,2);h.ui.destroy();
 });
 await test('explicit capabilities allow a safe current round despite an outside conflict and fail closed before baseline',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(model({sync:{coreSaveStatus:'conflict',pendingOther:1,canSaveCurrentRound:true}}));assert.equal(h.button('Salvar meus palpites').disabled,false);h.ui.render(conflict({sync:{canSaveCurrentRound:true}}));assert.equal(h.button('Salvar meus palpites').disabled,true,'Visible conflict still requires review');
  h.ui.render(model({sync:{phase:'idle',coreSaveStatus:'loading',canSaveCurrentRound:false,canRetryCurrentRound:false}}));assert.equal(h.button('Salvar meus palpites').disabled,true);h.ui.render(model({sync:{phase:'retry-pending',coreSaveStatus:'retry-required',canSaveCurrentRound:false,canRetryCurrentRound:false}}));assert.equal(h.button('Conferir envio').disabled,true);
  h.ui.render(model({sync:{canSaveCurrentRound:undefined,canRetryCurrentRound:undefined}}));assert.equal(h.button('Salvar meus palpites').disabled,true,'Missing capability is not permission');h.ui.destroy();
 });
 await test('correlated settled operation clears awaiting with outside conflict or validation block without claiming success',async()=>{
  for(const ending of ['outside-conflict','incomplete-score','nothing-to-save']){
   const h=harness(mountSharedPicksPanel);h.ui.render(model());await h.button('Salvar meus palpites').click();const actionId=h.calls[0].payload.actionId;
   const fields={phase:ending==='outside-conflict'?'pending':'error',coreSaveStatus:ending==='outside-conflict'?'conflict':'draft',pendingVisible:ending==='nothing-to-save'?0:2,pendingOther:1,operationId:'operation-1',operationSettled:true,errorCode:ending,canRetryCurrentRound:false};
   h.ui.render(model({sync:{...fields,actionId:'unrelated-action'}}));assert.ok(h.status().textContent.includes('Envio solicitado'),'Wrong action cannot clear awaiting');
   h.ui.render(model({sync:{...fields,actionId}}));assert.notEqual(h.status().dataset.state,'confirmed');assert.ok(!h.status().textContent.includes('Envio solicitado'));assert.equal(h.byClass('shared-picks__confirmation').hidden,true);
   if(ending==='outside-conflict'){assert.equal(h.button('Salvar meus palpites').disabled,false);assert.equal(h.button('Conferir envio').hidden,true);}else assert.equal(h.button('Salvar meus palpites').disabled,true);
   h.ui.destroy();
  }
 });
 await test('opaque revision of a full ten-match round is preserved instead of being truncated as an ID',async()=>{
  const token=JSON.stringify(Array.from({length:10},(_,i)=>[`brasileirao:2026:cbf:9010${String(i).padStart(2,'0')}`,i+1,[0,2],null]));assert.ok(token.length>200);const h=harness(mountSharedPicksPanel);h.ui.render(model({sync:{draftRevision:token}}));assert.equal(h.button('Salvar meus palpites').disabled,false);await h.button('Salvar meus palpites').click();assert.equal(h.calls[0].payload.draftRevision,token);assert.ok(!h.container.textContent.includes(token));h.ui.destroy();
 });
 await test('other-round pending prevents generic all-saved appearance even when this group is ACKed',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(saved({sync:{pendingOther:3,coreSaveStatus:'draft'}}));assert.notEqual(h.status().dataset.state,'confirmed');assert.ok(h.status().textContent.includes('outras rodadas'));assert.ok(h.container.textContent.includes('3 pendências'));h.ui.destroy();
 });
 await test('conflict choices are explicit local decisions and never auto-save',async()=>{
  for(const [label,choice]of [['Manter meu palpite','keep-local'],['Usar palpite salvo','use-remote']]){const h=harness(mountSharedPicksPanel);h.ui.render(conflict());assert.ok(h.container.textContent.includes('0 × 2'));await h.button(label).click();assert.equal(h.calls.length,1);assert.equal(h.calls[0].name,'onResolveConflict');assert.equal(h.calls[0].payload.choice,choice);assert.equal(h.calls[0].payload.matchId,'brasileirao:2026:cbf:901001');assert.equal(h.button('Manter meu palpite').disabled,true);assert.notEqual(h.status().dataset.state,'confirmed');h.ui.render(model({sync:{pendingVisible:choice==='keep-local'?1:0}}));assert.equal(h.calls.filter(call=>call.name==='onSave').length,0);assert.equal(h.button('Salvar meus palpites').disabled,choice!=='keep-local');h.ui.destroy();}
 });
 await test('cross-owner conflict is never exposed or selectable',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(conflict({conflict:{identityId:'tiba',label:'OTHER OWNER SECRET'}}));assert.ok(!h.container.textContent.includes('OTHER OWNER SECRET'));assert.equal(h.button('Salvar meus palpites').disabled,true);assert.ok(h.status().textContent.includes('conferir todos'));h.ui.destroy();
 });
 await test('logout clears private DOM immediately; signout failure and stale callbacks do not restore it',async()=>{
  const wait=deferred(),h=harness(mountSharedPicksPanel,{onSignOut:()=>wait.promise});h.ui.render(conflict());await h.button('Sair da conta').click();assert.equal(h.private().hidden,true);assert.ok(!h.container.textContent.includes('PARTIDA PRIVADA CARLINHOS'));wait.reject(Error('PRIVATE BACKEND ERROR'));await flush();assert.ok(!h.container.textContent.includes('PRIVATE BACKEND ERROR'));assert.ok(h.status().textContent.includes('confirmar a saída'));h.ui.render(conflict());assert.equal(h.private().hidden,true);h.ui.render(conflict({identityId:'tiba',sessionId:'session-t1',conflict:{label:'TIBA CURRENT'}}));assert.equal(h.private().hidden,false);assert.ok(!h.container.textContent.includes('PARTIDA PRIVADA CARLINHOS'));h.ui.render(conflict());assert.equal(h.private().hidden,true,'Replayed old identity remains retired after another account');h.ui.destroy();
 });
 await test('late save rejection after identity switch cannot alter current account status',async()=>{
  const wait=deferred(),h=harness(mountSharedPicksPanel,{onSave:()=>wait.promise});h.ui.render(model());await h.button('Salvar meus palpites').click();h.ui.render(model({identityId:'tiba',sessionId:'session-t1',sync:{pendingVisible:3}}));const status=h.status().textContent;wait.reject(Error('old owner secret'));await flush();assert.equal(h.status().textContent,status);assert.ok(!h.container.textContent.includes('old owner secret'));assert.ok(h.container.textContent.includes('Conta confirmada: Tiba'));h.ui.destroy();
 });
 await test('signout remains actionable during an in-flight save and old completion is ignored',async()=>{
  const wait=deferred(),h=harness(mountSharedPicksPanel,{onSave:()=>wait.promise});h.ui.render(conflict());h.ui.render(model());await h.button('Salvar meus palpites').click();await h.button('Sair da conta').click();assert.equal(h.calls.filter(call=>call.name==='onSignOut').length,1);assert.equal(h.private().hidden,true);wait.resolve({ok:true});await flush();assert.equal(h.private().hidden,true);assert.notEqual(h.status().dataset.state,'confirmed');h.ui.destroy();
 });
 await test('recovered envelope has neutral status and cannot reconstruct a completed group',async()=>{
  const h=harness(mountSharedPicksPanel),value=saved({sync:{phase:'recovered',coreSaveStatus:'draft',pendingVisible:2}});h.ui.render(value);assert.equal(h.status().dataset.state,'neutral');assert.ok(h.status().textContent.includes('Envio anterior confirmado'));assert.equal(h.byClass('shared-picks__progress').hidden,true);assert.equal(h.byClass('shared-picks__confirmation').hidden,true);assert.equal(h.button('Salvar meus palpites').disabled,false);h.ui.destroy();
 });
 await test('pending envelope outside visible round blocks save/retry without sending it implicitly',async()=>{
  const h=harness(mountSharedPicksPanel);h.ui.render(model({sync:{phase:'retry-pending',coreSaveStatus:'retry-required',pendingOutsideRound:true,pendingRoundLabel:'38ª rodada',requestId:'old-outside'}}));assert.ok(h.status().textContent.includes('Selecione a 38ª rodada'));assert.equal(h.button('Salvar meus palpites').disabled,true);assert.equal(h.button('Conferir envio').disabled,true);await h.button('Salvar meus palpites').click();await h.button('Conferir envio').click();assert.equal(h.calls.length,0);h.ui.render(model({roundId:'brasileirao:2026:38',round:{label:'38ª rodada'},sync:{phase:'retry-pending',coreSaveStatus:'retry-required',requestId:'old-outside'}}));assert.equal(h.button('Conferir envio').disabled,false);h.ui.destroy();
 });
 await test('HTML-like/long labels remain text, keyed controls keep focus and realtime never steals it',async()=>{
  const literal='<img src=x onerror=alert(1)>',h=harness(mountSharedPicksPanel,{describeMatch:()=>literal+' nome muito longo '.repeat(60)});h.ui.render(conflict({round:{label:literal},account:{email:literal}}));assert.ok(h.container.textContent.includes(literal));assert.equal(h.all().filter(node=>['IMG','SCRIPT'].includes(node.tagName)).length,0);const keep=h.button('Manter meu palpite');keep.focus();const focusCalls=h.doc.focusCalls;h.ui.render(conflict({conflict:{saved:[2,2]},round:{label:literal}}));assert.equal(h.button('Manter meu palpite'),keep);assert.equal(h.doc.activeElement,keep);assert.equal(h.doc.focusCalls,focusCalls);assert.equal(h.status().getAttribute('aria-live'),'polite');assert.equal(h.status().getAttribute('aria-atomic'),'true');h.ui.destroy();
 });
 await test('unsupported competition/year, unknown counters and unavailable callbacks remain disabled',async()=>{
  const h=harness(mountSharedPicksPanel);for(const round of [{competitionId:'libertadores'},{season:'2025'}]){h.ui.render(model({round}));assert.equal(h.button('Salvar meus palpites').disabled,true);assert.ok(h.status().textContent.includes('somente para o Brasileirão 2026'));}h.ui.render(model({sync:{pendingVisible:undefined,pendingOther:undefined,localPersisted:false}}));assert.equal(h.button('Salvar meus palpites').disabled,true);assert.ok(h.container.textContent.includes('Não informado'));assert.ok(h.container.textContent.includes('ainda não foi confirmada'));h.ui.destroy();
  const unavailable=harness(mountSharedPicksPanel,{onSignIn:undefined});assert.equal(unavailable.button('Entrar com Google').disabled,true);assert.ok(unavailable.status().textContent.includes('não está disponível'));unavailable.ui.destroy();
 });
 await test('unprovisioned round explains unavailability instead of endless loading and cannot invoke save',async()=>{const h=harness(mountSharedPicksPanel);h.ui.render({...model({round:{provisioned:false}}),sync:null});assert.equal(h.private().hidden,true);assert.equal(h.button('Salvar meus palpites').disabled,true);assert.ok(h.status().textContent.includes('Esta rodada ainda não está disponível'));assert.ok(!h.status().textContent.includes('Conferindo'));await h.button('Salvar meus palpites').click();assert.equal(h.calls.length,0);h.ui.destroy();});
 await test('callback errors do not claim server rejection/success; teardown ignores late replies',async()=>{
  const h=harness(mountSharedPicksPanel,{onSave:async()=>{throw Error('private stack');}});h.ui.render(model());await h.button('Salvar meus palpites').click();assert.notEqual(h.status().dataset.state,'confirmed');assert.ok(h.status().textContent.includes('confirmação continua pendente'));assert.ok(!h.container.textContent.includes('private stack'));h.ui.destroy();
  const wait=deferred(),late=harness(mountSharedPicksPanel,{onSave:()=>wait.promise});late.ui.render(model());await late.button('Salvar meus palpites').click();late.ui.destroy();wait.resolve({ok:true});await flush();assert.equal(late.container.children.length,0);late.ui.render(saved());assert.equal(late.container.children.length,0);
 });
 const css=fs.readFileSync(path.join(__dirname,'shared-picks-ui.css'),'utf8'),js=fs.readFileSync(path.join(__dirname,'shared-picks-ui.js'),'utf8');assert.match(css,/min-height:44px/);assert.match(css,/minmax\(0,1fr\)/);assert.match(css,/max-width:319px/);assert.match(css,/outline:3px/);assert.ok(!/\b(?:fetch|localStorage|indexedDB)\s*\(/.test(js));
 console.log(`Shared picks presentation QA passed: ${cases} scenarios. No browser, SDK, backend, real account or production file used. Cloud rendering at180/320/390/1280 remains pending.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
