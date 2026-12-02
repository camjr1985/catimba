import {createSharedPicksIntegration} from './shared-picks-integration.js?v=20261202-acesso-diagnostico-1';
import {createSharedPicksDraftStore} from './shared-picks-draft-store.js?v=20261202-palpites-1';
import {mountSharedPicksPanel} from './shared-picks-ui.js?v=20261202-palpites-1';

const entries=new WeakMap();
const people=Object.freeze({carlinhos:'Carlinhos',tiba:'Tiba'});
const methods=(value,names)=>Boolean(value)&&names.every(name=>typeof value[name]==='function');
const canonical=id=>typeof id==='string'&&/^brasileirao:2026:(?:cbf|espn):\d{1,25}$/.test(id);
let actionSerial=0;

/** Presentation facade. Permission, epochs and actions stay in the existing bridge. */
export function mountIntegratedAccountPanel({headerContainer,panelContainer,onSignIn,onSignOut,onSave,onRetry,onResolveConflict,describeMatch,getConnected,mountPanel=mountSharedPicksPanel}={}){
 const doc=headerContainer?.ownerDocument;
 if(!doc?.createElement||panelContainer?.ownerDocument!==doc||headerContainer===panelContainer||typeof mountPanel!=='function')throw TypeError('Distinct header and editor containers in the same document are required.');
 const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const header=make('div',undefined,'catimba-shared-account'),identity=make('strong',undefined,'catimba-shared-account__name'),button=make('button','Entrar com Google','catimba-shared-account__button'),status=make('span',undefined,'catimba-shared-account__status');
 header.setAttribute('aria-label','Acesso dos apresentadores');button.type='button';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 identity.hidden=true;header.append(identity,button,status);headerContainer.append(header);
 const editor=make('section',undefined,'catimba-shared-editor'),heading=make('h3','Meus palpites','catimba-shared-editor__title'),body=make('div');
 editor.hidden=true;editor.setAttribute('aria-label','Salvar meus palpites');editor.append(heading,body);panelContainer.append(editor);
 // The tested panel keeps the bound save/retry/conflict payloads and ACK proof.
 // Its duplicated sign-in header never becomes part of the public interface.
 let detail;try{detail=mountPanel(body,{onSave,onRetry,onResolveConflict,describeMatch});}catch(error){header.remove();editor.remove();throw error;}
 let disposed=false,current={account:{state:'checking'},sync:null},authAction=null,lastVerified='',actionEpoch=0;
 const retired=new Set();
 const binding=who=>who?.state==='verified'&&who.serverVerified===true&&Object.hasOwn(people,who.identityId)&&typeof who.sessionId==='string'&&who.sessionId?JSON.stringify([who.identityId,who.sessionId]):'';
 function hideDuplicates(){
  for(const name of ['shared-picks__header','shared-picks__account']){
   const node=detail.element?.querySelector?.('.'+name);if(node)node.hidden=true;
  }
 }
 function paint(){
  if(disposed)return;
  const who=current.account||{},verifiedKey=binding(who),verified=Boolean(verifiedKey&&!retired.has(verifiedKey)),state=verified?'verified':who.state==='verified'?'checking':who.state;
  let connected=false;try{connected=typeof getConnected==='function'&&getConnected()===true;}catch{}
  const signOut=verified||state==='unassigned'||state==='error'&&connected,busy=Boolean(authAction)||['checking','authorizing'].includes(state);
  identity.textContent=verified?people[who.identityId]:'';identity.hidden=!verified;
  button.textContent=authAction==='signout'?'Saindo…':authAction==='signin'||state==='authorizing'?'Entrando…':state==='checking'?'Conferindo…':signOut?'Sair':'Entrar com Google';
  button.setAttribute('aria-label',signOut?'Sair da conta':state==='checking'?'Conferindo conta Google':'Entrar com Google');
  button.disabled=busy||typeof(signOut?onSignOut:onSignIn)!=='function';button.dataset.action=signOut?'signout':'signin';
  status.textContent=state==='unassigned'?'Sua conta não tem acesso de edição.':state==='error'?'Não foi possível conferir o acesso.':'';status.hidden=!status.textContent;
  header.dataset.account=state||'checking';editor.hidden=!verified;
  const account={state:verified?'verified':state,identityId:verified?who.identityId:'',sessionId:verified?who.sessionId:'',serverVerified:verified};
  detail.render({...current,account,sync:verified?current.sync:null});hideDuplicates();
 }
 function requestAuth(){
  if(disposed||button.disabled)return;
  const kind=button.dataset.action,callback=kind==='signout'?onSignOut:onSignIn;if(typeof callback!=='function')return;
  const epoch=++actionEpoch;authAction=kind;
  if(kind==='signout'){const old=binding(current.account);if(old)retired.add(old);current={account:{state:'checking'},sync:null};}
  paint();
  if(disposed||actionEpoch!==epoch)return;
  // This call is deliberately synchronous inside the click stack. Promise
  // settlement only releases a pending action; it never grants an identity.
  let task;try{task=callback({actionId:`integrated-auth-${++actionSerial}`,...(kind==='signin'?{provider:'google'}:{})});}catch{task=Promise.reject(Error('auth-action-failed'));}
  Promise.resolve(task).catch(()=>{if(!disposed&&actionEpoch===epoch){authAction=null;current={account:{state:'error'},sync:null};paint();}});
 }
 button.addEventListener('click',requestAuth);
 function render(model){
  if(disposed)return;const next=model&&typeof model==='object'?model:{account:{state:'checking'}},nextKey=binding(next.account);
  if(lastVerified&&lastVerified!==nextKey)retired.add(lastVerified);
  if(next.account?.state!==current.account?.state||nextKey!==binding(current.account)){authAction=null;actionEpoch++;}
  lastVerified=nextKey;current=next;paint();
 }
 function destroy(){if(disposed)return;disposed=true;actionEpoch++;button.removeEventListener('click',requestAuth);current={account:{state:'checking'},sync:null};retired.clear();detail.destroy();header.textContent='';editor.textContent='';header.remove();editor.remove();}
 paint();return{header,editor,render,destroy};
}

/** One portal entry, SDK-free. It never restores local authoring or grants roles. */
export function mountIntegratedSharedPicks({app,loadService,roomId,fixtureIds,headerContainer,panelContainer,storage,describeMatch,describePendingRound,createIntegration=createSharedPicksIntegration,createDraftStore=createSharedPicksDraftStore,mountPanel=mountIntegratedAccountPanel,invalidatePreparedBackup}={}){
 const hooks=app?.getSharedPicksHooks?.();
 if(!methods(hooks,['getSelection','getCanonicalFixtures','subscribeSelection','installSharedPolicy','updateSharedPolicy','removeSharedPolicy','getBackupStatus'])||typeof loadService!=='function'||typeof roomId!=='string'||!/^[a-z][a-z0-9-]{0,79}$/.test(roomId)||!Array.isArray(fixtureIds)||!fixtureIds.length||fixtureIds.length>10000||new Set(fixtureIds).size!==fixtureIds.length||fixtureIds.some(id=>!canonical(id))||!headerContainer?.ownerDocument||panelContainer?.ownerDocument!==headerContainer.ownerDocument||headerContainer===panelContainer||[createIntegration,createDraftStore,mountPanel].some(fn=>typeof fn!=='function')||invalidatePreparedBackup!==undefined&&typeof invalidatePreparedBackup!=='function')throw TypeError('Existing app, prepared loader, fixed room/catalog and portal containers are required.');
 if(storage!==null&&storage!==undefined&&!methods(storage,['getItem','setItem']))throw TypeError('Draft storage must be explicit or null.');
 if(entries.has(app))throw Error('integrated-shared-picks-already-mounted');
 const ids=Object.freeze([...fixtureIds]),doc=headerContainer.ownerDocument,element=doc.createElement('span'),retry=doc.createElement('button');element.className='catimba-shared-account__loading';element.textContent='Conferindo acesso…';element.setAttribute('role','status');retry.type='button';retry.className='catimba-shared-account__button';retry.textContent='Tentar novamente';retry.hidden=true;
 let disposed=false,phase='loading',reason='',bridge=null,panel=null,request=0,task=null,serviceSession=null,panelFailure=false;
 // Close the edit window synchronously, including while service initialization
 // is delayed or fails. Destroy/error deliberately leave this policy in place.
 const blocked=()=>false,placeholder=hooks.installSharedPolicy({fixtureIds:[...ids],publicSharedOnly:true,canEdit:blocked,onDraft:()=>({ok:false,code:'readonly'})});
 const readonly=()=>({contextId:'integrated-loader',status:'checking',participantId:'',canEdit:false,hasServerSnapshot:false,confirmedPredictions:{},ownDrafts:[]});
 if(hooks.updateSharedPolicy(placeholder,readonly())!==true)throw Error('readonly-policy-unavailable');
 headerContainer.append(element,retry);
 const getView=()=>{let value;try{if(!disposed)value=bridge?.getView();}catch{}return{phase,reason,disposed,roomId,accountState:value?.auth?.state||'checking',signInReady:value?.signInReady===true,hasServerSnapshot:value?.core?.hasServerSnapshot===true};};
 const emptyPanel=()=>({render(){},destroy(){}});
 function facade(target,callbacks){
  if(disposed)return emptyPanel();panel?.destroy();
  let mounted;try{mounted=mountPanel({headerContainer,panelContainer,...callbacks,getConnected:()=>serviceSession?.getSignInStatus?.()?.connected===true});}catch{panelFailure=true;return emptyPanel();}
  if(disposed){mounted.destroy();return emptyPanel();}panel=mounted;return panel;
 }
 const guardedHooks={
  getSelection:(...args)=>hooks.getSelection(...args),getCanonicalFixtures:(...args)=>hooks.getCanonicalFixtures(...args),subscribeSelection:(...args)=>hooks.subscribeSelection(...args),
  installSharedPolicy:policy=>hooks.installSharedPolicy({...policy,publicSharedOnly:true,canEdit:payload=>!disposed&&!panelFailure&&policy.canEdit(payload),onDraft:payload=>disposed||panelFailure?{ok:false,code:'readonly'}:policy.onDraft(payload)}),
  updateSharedPolicy:(lease,view)=>hooks.updateSharedPolicy(lease,disposed||panelFailure?readonly():view),removeSharedPolicy:(...args)=>hooks.removeSharedPolicy(...args)
 };
 function preparationFeedback(result,epoch,candidate){
  if(disposed||request!==epoch||bridge!==candidate)return;
  const ready=result?.ok===true;reason=ready?'':'auth-not-prepared';element.hidden=ready;element.textContent=ready?'':'Não foi possível preparar a entrada Google.';retry.hidden=ready;retry.disabled=false;retry.textContent='Preparar entrada';retry.dataset.action='prepare';
 }
 function retryLoad(){
  if(disposed)return Promise.resolve({ok:false,code:'entry-disposed'});if(task)return task;if(bridge)return Promise.resolve({ok:phase==='mounted',...(phase==='mounted'?{}:{code:'entry-reload-required'}),...getView()});
  phase='loading';reason='';element.hidden=false;element.textContent='Conferindo acesso…';retry.hidden=true;retry.disabled=false;retry.textContent='Tentar novamente';retry.dataset.action='service';const epoch=++request;
  task=Promise.resolve().then(()=>{
   if(disposed||request!==epoch)throw Error('entry-disposed');
   if(hooks.updateSharedPolicy(placeholder,readonly())!==true)throw Error('policy-replaced');
   invalidatePreparedBackup?.();
   if(disposed||request!==epoch)throw Error('entry-disposed');
   return loadService({roomId,fixtureIds:[...ids]});
  }).then(async service=>{
   if(disposed||request!==epoch)return{ok:false,code:'entry-disposed'};
   if(!methods(service?.session,['prepareSignIn','getSignInStatus','subscribeIdentity','signIn','signOut'])||!methods(service?.provider,['load','subscribe','commit']))throw Error('service-unavailable');
   // A delayed loader must not replace a newer policy installed meanwhile.
   if(hooks.updateSharedPolicy(placeholder,readonly())!==true)throw Error('policy-replaced');
   if(disposed||request!==epoch)return{ok:false,code:'entry-disposed'};
   const draftStore=storage?createDraftStore({storage}):undefined;serviceSession=service.session;
   const candidate=createIntegration({appHooks:guardedHooks,session:service.session,provider:service.provider,fixtureIds:[...ids],roomId,draftStore,container:panelContainer,mountPanel:facade,describeMatch,describePendingRound});bridge=candidate;
   if(disposed||request!==epoch){candidate.destroy();panel?.destroy();return{ok:false,code:'entry-disposed'};}
   if(panelFailure){candidate.destroy();panel?.destroy();throw Error('panel-unavailable');}
   // The existing bridge deduplicates this with its initial preparation. This
   // only prepares persistence; a separate click remains necessary for Google.
   void Promise.resolve(candidate.prepareSignIn()).then(value=>preparationFeedback(value,epoch,candidate),()=>preparationFeedback({ok:false},epoch,candidate));
   await candidate.ready;
   if(disposed||request!==epoch)return{ok:false,code:'entry-disposed'};
   phase='mounted';preparationFeedback({ok:candidate.getView().signInReady===true},epoch,candidate);return{ok:true,...getView()};
  }).catch(error=>{if(disposed||request!==epoch)return{ok:false,code:'entry-disposed'};phase='unavailable';reason=error?.message==='policy-replaced'?'policy-replaced':bridge?'entry-reload-required':'service-unavailable';if(bridge){bridge.destroy();panel?.destroy();}element.hidden=false;element.textContent=reason==='entry-reload-required'?'Recarregue o portal para conferir o acesso.':'Acesso indisponível.';retry.hidden=reason!=='service-unavailable';return{ok:false,code:reason,...getView()};}).finally(()=>{if(request===epoch)task=null;});
  return task;
 }
 function prepareSignIn(){
  if(disposed)return Promise.resolve({ok:false,code:'entry-disposed'});if(!bridge||phase==='unavailable')return Promise.resolve({ok:false,code:'service-unavailable'});
  const epoch=request,candidate=bridge;retry.disabled=true;element.hidden=false;element.textContent='Preparando entrada…';
  let pending;try{pending=candidate.prepareSignIn();}catch{pending=Promise.resolve({ok:false,code:'auth-not-prepared'});}
  return Promise.resolve(pending).then(value=>{preparationFeedback(value,epoch,candidate);return value;},()=>{const value={ok:false,code:'auth-not-prepared'};preparationFeedback(value,epoch,candidate);return value;});
 }
 function onRetry(){if(retry.dataset.action==='prepare')void prepareSignIn();else void retryLoad();}retry.addEventListener('click',onRetry);
 function destroy(){if(disposed)return;disposed=true;request++;phase='closed';bridge?.destroy();panel?.destroy();retry.removeEventListener('click',onRetry);element.textContent='';element.remove();retry.remove();entries.delete(app);}
 const entry={ready:null,getView,retryLoad,prepareSignIn,destroy};entries.set(app,entry);entry.ready=retryLoad();return entry;
}
