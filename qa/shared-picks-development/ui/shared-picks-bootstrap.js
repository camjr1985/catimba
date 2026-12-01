import {createSharedPicksIntegration} from './shared-picks-integration.js';
import {createSharedPicksDraftStore} from './shared-picks-draft-store.js';
import {createSharedPicksClient} from '../core/shared-picks-core.js';

const experiences=new WeakMap();
const canonical=id=>typeof id==='string'&&/^brasileirao:2026:(?:cbf|espn):\d{1,25}$/.test(id);
const methods=(object,names)=>Boolean(object)&&names.every(name=>typeof object[name]==='function');

/** Staging only. The caller supplies the existing app and an external SDK loader. */
export function mountSharedPicksExperience(container,{app,loadService,roomId,fixtureIds,storage,document:providedDocument,canChangeMode,invalidatePreparedBackup,createIntegration=createSharedPicksIntegration,createDraftStore=createSharedPicksDraftStore}={}){
 if(!container||!methods(app,['getSharedPicksHooks'])||typeof loadService!=='function'||typeof roomId!=='string'||!/^[a-z][a-z0-9-]{0,79}$/.test(roomId)||!Array.isArray(fixtureIds)||!fixtureIds.length||fixtureIds.length>10000||new Set(fixtureIds).size!==fixtureIds.length||!fixtureIds.every(canonical)||typeof createIntegration!=='function'||typeof createDraftStore!=='function'||canChangeMode!==undefined&&typeof canChangeMode!=='function'||invalidatePreparedBackup!==undefined&&typeof invalidatePreparedBackup!=='function')throw TypeError('Existing app, fixed room/catalog and explicit service loader are required.');
 if(experiences.has(app))throw Error('shared-experience-already-mounted');
 const hooks=app.getSharedPicksHooks();
 if(!methods(hooks,['getSelection','getCanonicalFixtures','subscribeSelection','installSharedPolicy','updateSharedPolicy','removeSharedPolicy','getBackupStatus']))throw TypeError('Shared app hooks are required.');
 const doc=providedDocument||container.ownerDocument;
 if(!doc||typeof doc.createElement!=='function'||typeof doc.querySelectorAll!=='function')throw TypeError('The real owner document is required.');
 const ids=Object.freeze([...fixtureIds]),composing=new Set();
 let mode='local',phase='idle',reason='',epoch=0,disposed=false,changing=false,lostLease=false,placeholder=null,constructionLease=null,bridge=null,task=null,service=null,serviceTask=null,privateCore=null,clientFacade=null,draftStore;
 const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const root=make('section',undefined,'shared-picks-experience'),heading=make('h3','Modo dos palpites');
 heading.style.cssText='margin:0;font-size:16px;line-height:1.3';
 const controls=make('div',undefined,'shared-picks-experience__modes'),sharedButton=make('button','Compartilhados'),localButton=make('button','Neste navegador');
 sharedButton.setAttribute('aria-label','Palpites compartilhados');localButton.setAttribute('aria-label','Usar palpites locais deste navegador');
 controls.setAttribute('role','group');controls.setAttribute('aria-label','Modo dos palpites');
 controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;min-width:0';
 for(const button of [sharedButton,localButton]){button.type='button';button.style.cssText='flex:1 1 auto;min-height:44px;min-width:0;max-width:100%;padding:10px 12px;font-size:14px;white-space:normal;overflow-wrap:anywhere;border:1px solid var(--catimba-border,#aaa)';}
 const status=make('p',undefined,'shared-picks-experience__status'),panel=make('div',undefined,'shared-picks-experience__panel');
 status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 status.style.cssText='margin:0;font-size:14px;line-height:1.4';
 root.style.cssText='display:grid;gap:8px;min-width:0;max-width:100%;margin:12px 0;padding:12px;overflow-wrap:anywhere';
 controls.append(sharedButton,localButton);root.append(heading,controls,status,panel);container.append(root);
 function paint(){
  for(const [button,selected]of [[sharedButton,mode==='shared'],[localButton,mode==='local']]){button.setAttribute('aria-pressed',String(selected));button.style.background=selected?'var(--catimba-selected,#111)':'var(--catimba-surface,#fff)';button.style.color=selected?'var(--catimba-selected-text,#fff)':'var(--catimba-text,#111)';button.disabled=disposed;}
  root.dataset.mode=mode;root.dataset.phase=phase;panel.hidden=mode!=='shared';
  const messages={composition:'Conclua a composição do texto antes de trocar de modo. O conteúdo permanece no campo.',
   'backup-busy':'Aguarde a conferência ou restauração do backup antes de trocar de modo.',
   'backup-reload':'Recarregue o portal para conferir os dados importados antes de trocar de modo.',
   'backup-prepared':'Cancele a preparação ou seleção antiga do backup antes de trocar de modo.',
   'mode-denied':'A troca de modo ainda não foi liberada. Conclua a operação pendente.',
   'guard-unavailable':'Não foi possível conferir se a troca de modo está liberada. Nenhum modo foi alterado.',
   'policy-replaced':'Outra política substituiu esta experiência. A saída local não foi confirmada.',
   'service-unavailable':'Não foi possível preparar o modo compartilhado. Você pode tentar novamente ou usar os palpites locais.',
   'policy-unavailable':'Não foi possível instalar o modo compartilhado com segurança.'};
  status.textContent=reason&&messages[reason]?messages[reason]:mode==='local'?'Locais: ficam neste navegador, sem envio.':phase==='loading'?'Conferindo o modo compartilhado…':phase==='ready'?'Compartilhados: envio somente ao salvar.':'Compartilhados indisponíveis. Você pode usar os locais.';
 }
 function backupState(){
  let busy=false,reload=false,prepared=false;
  for(const migration of doc.querySelectorAll('.domain-migration')){
   busy ||= migration.getAttribute('aria-busy')==='true';
   // These are the published migration UI's actual classes and button labels.
   // No private internal flag or invented data attribute is assumed.
   for(const button of migration.querySelectorAll('.domain-migration__import .domain-migration__actions button'))if(!button.hidden&&/^Recarregar (?:com os dados importados|para conferir)$/.test(button.textContent.trim()))reload=true;
   for(const preview of migration.querySelectorAll('.domain-migration__preview'))if(!preview.hidden)prepared=true;
   for(const input of migration.querySelectorAll('input[type="file"]'))if(input.files?.length||input.value)prepared=true;
  }
  return{busy,reload,prepared};
 }
 function hasComposition(){for(const field of composing)if(field.isConnected!==false)return true;return false;}
 function guard(target){
  try{
   if(hasComposition())return'composition';
   let backup=backupState();if(backup.busy)return'backup-busy';if(backup.reload)return'backup-reload';
   const context=Object.freeze({from:mode,to:target,phase,epoch});
   const accepts=callback=>{const value=callback(context);if(value&&typeof value.then==='function')void Promise.resolve(value).catch(()=>{});return value===true;};
   if(canChangeMode&&!accepts(canChangeMode))return'mode-denied';
   if(backup.prepared){if(!invalidatePreparedBackup||!accepts(invalidatePreparedBackup))return'backup-prepared';backup=backupState();if(backup.busy)return'backup-busy';if(backup.reload)return'backup-reload';if(backup.prepared)return'backup-prepared';}
   if(hasComposition())return'composition';backup=backupState();
   if(backup.busy)return'backup-busy';if(backup.reload)return'backup-reload';if(backup.prepared)return'backup-prepared';
   return'';
  }catch{return'guard-unavailable';}
 }
 const result=(ok,code)=>({ok,mode,code});
 function deny(code){reason=code;paint();return result(false,code);}
 function validService(value){return methods(value?.session,['prepareSignIn','getSignInStatus','subscribeIdentity','signIn','signOut'])&&methods(value?.provider,['load','subscribe','commit']);}
 function obtainService(){
  if(service)return Promise.resolve(service);
  if(!serviceTask)serviceTask=Promise.resolve().then(()=>loadService(Object.freeze({roomId,fixtureIds:[...ids]}))).then(value=>{if(!validService(value))throw Error('invalid-shared-service');service={session:value.session,provider:value.provider};return service;}).finally(()=>{serviceTask=null;});
  return serviceTask;
 }
 const active=token=>!disposed&&mode==='shared'&&epoch===token;
 function privateClient(options){
  if(options.provider!==service.provider||options.draftStore!==draftStore||options.fixtureIds.length!==ids.length||options.fixtureIds.some((id,index)=>id!==ids[index]))throw Error('shared-core-configuration-changed');
  if(!privateCore){
   privateCore=createSharedPicksClient(options);
   const observers=new Set();let signature='';
   const publish=()=>{const current=privateCore.getView(),next=JSON.stringify(current);if(next===signature)return;signature=next;for(const listener of [...observers])try{listener(privateCore.getView());}catch{}};
   privateCore.subscribe(publish);
   clientFacade={};
   for(const name of ['open','setIdentity','setDraft','resolveConflict','getView','close'])clientFacade[name]=(...args)=>privateCore[name](...args);
   for(const name of ['save','retry'])clientFacade[name]=(...args)=>Promise.resolve(privateCore[name](...args)).finally(publish);
   clientFacade.subscribe=listener=>{if(typeof listener!=='function')throw TypeError('A client listener is required.');observers.add(listener);try{listener(privateCore.getView());}catch{}return()=>observers.delete(listener);};
   // A previous epoch's ACK changes only its retained pending bucket. The
   // frozen core intentionally does not emit that old view. Re-read the CURRENT
   // view at settlement so a new bridge sees retry-required, never old success.
  }
  return clientFacade;
 }
 function trackedHooks(){
  const forwarded={};
  for(const name of ['getSelection','getCanonicalFixtures','subscribeSelection','updateSharedPolicy','removeSharedPolicy','getBackupStatus'])forwarded[name]=(...args)=>hooks[name](...args);
  forwarded.installSharedPolicy=options=>{const lease=hooks.installSharedPolicy(options);constructionLease=lease;placeholder=null;return lease;};
  return forwarded;
 }
 function enterSharedMode(){
  if(disposed)return Promise.resolve(result(false,'destroyed'));
  if(changing)return Promise.resolve(result(false,'mode-changing'));
  if(lostLease)return Promise.resolve(deny('policy-replaced'));
  if(mode==='shared'&&(phase==='loading'||phase==='ready'))return task||Promise.resolve(result(true,'already-shared'));
  changing=true;const guardedEpoch=epoch,denied=guard('shared');
  if(disposed||epoch!==guardedEpoch){changing=false;return Promise.resolve(result(false,disposed?'destroyed':'stale-experience'));}
  if(denied){changing=false;return Promise.resolve(deny(denied));}
  const token=++epoch;let next;
  try{next=hooks.installSharedPolicy({fixtureIds:[],canEdit:()=>false,onDraft:()=>({ok:false,code:'readonly'})});}
  catch{changing=false;return Promise.resolve(deny('policy-unavailable'));}
  const previous=bridge;bridge=null;placeholder=next;constructionLease=null;mode='shared';phase='loading';reason='';
  try{previous?.destroy();}catch{}paint();changing=false;
  task=obtainService().then(async loaded=>{
   if(!active(token))return result(false,'stale-experience');
   if(draftStore===undefined&&storage!==undefined&&storage!==null)draftStore=createDraftStore({storage});
   let mounted;
   try{mounted=createIntegration({appHooks:trackedHooks(),session:loaded.session,provider:loaded.provider,fixtureIds:[...ids],roomId,draftStore,container:panel,createClient:privateClient});}
   catch(error){throw error;}
   if(!methods(mounted,['getView','leaveSharedMode','destroy'])){try{mounted?.destroy?.();}catch{}throw Error('invalid-shared-integration');}
   if(!active(token)){try{mounted.destroy();}catch{}return result(false,'stale-experience');}
   bridge=mounted;constructionLease=null;placeholder=null;
   await mounted.ready;
   if(!active(token))return result(false,'stale-experience');
   phase='ready';reason='';paint();return result(true,'shared-ready');
  }).catch(()=>{if(!active(token))return result(false,'stale-experience');phase='error';reason='service-unavailable';paint();return result(false,'service-unavailable');});
  return task;
 }
 function useLocalMode(){
  if(disposed)return result(false,'destroyed');if(changing)return result(false,'mode-changing');
  if(mode==='local'){reason='';paint();return result(true,'already-local');}
  changing=true;const guardedEpoch=epoch,denied=guard('local');
  if(disposed||epoch!==guardedEpoch){changing=false;return result(false,disposed?'destroyed':'stale-experience');}
  if(denied){changing=false;return deny(denied);}
  ++epoch;let left=false;
  try{
   if(bridge){const outcome=bridge.leaveSharedMode();left=outcome?.ok===true&&outcome.mode==='local';}
   else{const lease=constructionLease||placeholder;left=Boolean(lease)&&hooks.removeSharedPolicy(lease)===true;}
  }catch{left=false;}
  if(!left){lostLease=true;phase='error';changing=false;return deny('policy-replaced');}
  bridge=null;placeholder=null;constructionLease=null;mode='local';phase='idle';reason='';changing=false;paint();return result(true,'local-ready');
 }
 const started=event=>{if(/^(?:INPUT|TEXTAREA)$/.test(event.target?.tagName||'')&&(event.type==='compositionstart'||event.isComposing))composing.add(event.target);};
 const ended=event=>composing.delete(event.target);
 doc.addEventListener('compositionstart',started,true);doc.addEventListener('beforeinput',started,true);doc.addEventListener('compositionend',ended,true);
 const sharedClick=()=>{void enterSharedMode();},localClick=()=>{useLocalMode();};
 sharedButton.addEventListener('click',sharedClick);localButton.addEventListener('click',localClick);
 experiences.set(app,root);paint();const ready=enterSharedMode();
 return{element:root,ready,enterSharedMode,useLocalMode,getView:()=>({mode,phase,epoch,reason,hasIntegration:Boolean(bridge),destroyed:disposed}),destroy(){
  if(disposed)return;disposed=true;++epoch;try{bridge?.destroy();}catch{}bridge=null;
  // Cleanup never removes a shared policy. An explicit local choice owns that.
  doc.removeEventListener('compositionstart',started,true);doc.removeEventListener('beforeinput',started,true);doc.removeEventListener('compositionend',ended,true);composing.clear();
  sharedButton.removeEventListener('click',sharedClick);localButton.removeEventListener('click',localClick);experiences.delete(app);root.remove();
 }};
}
