import {mountSharedPicksExperience} from './shared-picks-bootstrap.js';

const entries=new WeakMap();
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
function exactData(value,keys){
 if(!plain(value))throw TypeError('Invalid shared picks staging configuration.');
 const descriptors=Object.getOwnPropertyDescriptors(value),names=Reflect.ownKeys(descriptors);
 if(names.length!==keys.length||names.some(name=>typeof name!=='string'||!keys.includes(name)||!Object.hasOwn(descriptors[name],'value')))throw TypeError('Invalid shared picks staging configuration.');
 return Object.fromEntries(keys.map(key=>[key,descriptors[key].value]));
}
function snapshotConfig(value){
 const config=exactData(value,['version','enabled','roomId','fixtureIds','firebase']);
 const firebase=exactData(config.firebase,['apiKey','authDomain','projectId','appId']);
 if(config.version!==1||typeof config.enabled!=='boolean'||config.roomId!=='brasileirao-2026'||!Array.isArray(config.fixtureIds)||config.fixtureIds.length!==20)throw TypeError('Invalid shared picks staging configuration.');
 const descriptors=Object.getOwnPropertyDescriptors(config.fixtureIds);
 if(Reflect.ownKeys(descriptors).length!==21||Array.from({length:20},(_,index)=>String(index)).some(key=>!Object.hasOwn(descriptors[key]||{},'value')))throw TypeError('Invalid shared picks staging configuration.');
 const ids=Array.from({length:20},(_,index)=>descriptors[index].value),expected=new Set(Array.from({length:20},(_,index)=>`brasileirao:2026:cbf:${361+index}`));
 if(new Set(ids).size!==20||ids.some(id=>!expected.has(id))||firebase.projectId!=='catimba-futebol'||firebase.authDomain!=='catimba-futebol.firebaseapp.com'||typeof firebase.apiKey!=='string'||!/^AIza[A-Za-z0-9_-]{20,100}$/.test(firebase.apiKey)||typeof firebase.appId!=='string'||!/^1:\d{1,20}:web:[a-f0-9]{12,64}$/i.test(firebase.appId))throw TypeError('Invalid shared picks staging configuration.');
 return Object.freeze({...config,fixtureIds:Object.freeze(ids),firebase:Object.freeze({...firebase})});
}
const methods=(value,names)=>Boolean(value)&&names.every(name=>typeof value[name]==='function');

/** Inactive by default. Import/construction never mounts UI, reads storage or loads Firebase. */
export function createSharedPicksStagingEntry({config,app,container,storage,document:providedDocument,mountExperience=mountSharedPicksExperience,loadFirebaseModule=()=>import('../firebase/firebase-sdk-loader.js'),canChangeMode,invalidatePreparedBackup}={}){
 const closed=snapshotConfig(config);
 if(!app||!['object','function'].includes(typeof app)||!container||typeof mountExperience!=='function'||typeof loadFirebaseModule!=='function')throw TypeError('Existing app, container and prepared factories are required.');
 if(entries.has(app))throw Error('shared-staging-entry-already-created');
 const registration={};entries.set(app,registration);
 let experience=null,mountTicket=null,disposed=false,epoch=0,activation=null,moduleTask=null,sdkTask=null,service=null,initAttempted=false,initFailed=false,phase='inactive',code=closed.enabled?'not-active':'feature-disabled',lastLoadFailure=false;
 const outcome=(ok,nextCode)=>({ok,code:nextCode});
 function mode(){if(!experience)return'not-started';try{const current=experience.getView().mode;return['local','shared'].includes(current)?current:'unknown';}catch{return'unknown';}}
 function experienceEpoch(){if(!experience)return null;try{const view=experience.getView();return view?.mode==='shared'&&Number.isSafeInteger(view.epoch)&&view.epoch>=0?view.epoch:null;}catch{return null;}}
 function current(token){return!disposed&&closed.enabled&&token===epoch&&experienceEpoch()!==null;}
 function requireCurrent(token,requestedEpoch,ticket){if(ticket!==mountTicket||ticket?.valid!==true||!Number.isSafeInteger(requestedEpoch)||requestedEpoch<0||!current(token)||requestedEpoch!==experienceEpoch())throw Error('stale-staging-entry');}
 function contextValid(context){try{const supplied=exactData(context,['roomId','fixtureIds']);return supplied.roomId===closed.roomId&&Array.isArray(supplied.fixtureIds)&&supplied.fixtureIds.length===closed.fixtureIds.length&&supplied.fixtureIds.every((id,index)=>id===closed.fixtureIds[index]);}catch{return false;}}
 function loadModule(){
  if(!moduleTask)moduleTask=Promise.resolve().then(()=>loadFirebaseModule()).then(module=>{if(!methods(module,['loadPinnedFirebaseSdk','initializeCatimbaFirebase']))throw Error('invalid-loader');return module;}).catch(error=>{moduleTask=null;throw error;});
  return moduleTask;
 }
 function loadSdk(module){
  if(!sdkTask)sdkTask=Promise.resolve().then(()=>module.loadPinnedFirebaseSdk()).catch(error=>{sdkTask=null;throw error;});
  return sdkTask;
 }
 async function loadService(context,ticket){
  const token=epoch,requestedEpoch=experienceEpoch();
  if(!closed.enabled||!contextValid(context)){lastLoadFailure=true;throw Error('invalid-staging-context');}
  requireCurrent(token,requestedEpoch,ticket);
  if(initFailed)throw Error('staging-initialization-failed');
  if(service)return service;
  let module,sdk;
  try{module=await loadModule();requireCurrent(token,requestedEpoch,ticket);sdk=await loadSdk(module);requireCurrent(token,requestedEpoch,ticket);}
  catch(error){if(current(token))lastLoadFailure=true;throw error;}
  if(initFailed)throw Error('staging-initialization-failed');
  if(!initAttempted){
   initAttempted=true;
   try{
    const initialized=module.initializeCatimbaFirebase({firebaseConfig:closed.firebase,sdk,fixtureIds:closed.fixtureIds});
    if(initialized&&typeof initialized.then==='function'){void Promise.resolve(initialized).catch(()=>{});throw Error('unexpected-async-initialization');}
    if(!methods(initialized?.session,['prepareSignIn','getSignInStatus','subscribeIdentity','signIn','signOut'])||!methods(initialized?.provider,['load','subscribe','commit']))throw Error('invalid-initialized-service');
    service={session:initialized.session,provider:initialized.provider};
   }catch{initFailed=true;throw Error('staging-initialization-failed');}
  }
  requireCurrent(token,requestedEpoch,ticket);lastLoadFailure=false;return service;
 }
 function activate(){
  if(disposed)return Promise.resolve(outcome(false,'destroyed'));
  if(!closed.enabled)return Promise.resolve(outcome(false,'feature-disabled'));
  if(activation)return activation;
  let settle;const pending=new Promise(resolve=>{settle=resolve;});activation=pending;
  const finish=result=>{settle(result);if(activation===pending)activation=null;return pending;};
  const token=++epoch;phase='activating';code='preparing-experience';let preparation,mounted,accepted=false,ownTicket=null;
  try{
   if(!experience){
    // The real bootstrap installs readonly synchronously before invoking the
    // supplied loadService. It receives the SAME app, never another app import.
    ownTicket={valid:true};mountTicket=ownTicket;
    mounted=mountExperience(container,{app,roomId:closed.roomId,fixtureIds:closed.fixtureIds,storage,document:providedDocument,loadService:context=>loadService(context,ownTicket),canChangeMode,invalidatePreparedBackup});
    if(!methods(mounted,['enterSharedMode','useLocalMode','getView','destroy']))throw Error('invalid-experience');
    accepted=true;
    if(disposed||epoch!==token){mounted.destroy();return finish(outcome(false,'stale-entry'));}
    experience=mounted;preparation=mounted.ready;
   }else preparation=experience.enterSharedMode();
  }catch{if(ownTicket){ownTicket.valid=false;if(mountTicket===ownTicket)mountTicket=null;}if(!accepted&&mounted)try{mounted.destroy?.();}catch{}if(!disposed&&epoch===token){++epoch;phase='error';code='experience-unavailable';}return finish(outcome(false,disposed?'destroyed':'experience-unavailable'));}
  const preparationEpoch=experienceEpoch();
  const task=Promise.resolve(preparation).then(result=>{
   if(disposed||epoch!==token)return outcome(false,'stale-entry');
   if(result?.ok!==true||!current(token)||preparationEpoch===null||preparationEpoch!==experienceEpoch()){phase='error';code=initFailed?'initialization-failed':lastLoadFailure?'service-unavailable':'activation-blocked';return outcome(false,code);}
   phase='ready';code='experience-ready';return outcome(true,code);
  },()=>{if(disposed||epoch!==token)return outcome(false,'stale-entry');phase='error';code=initFailed?'initialization-failed':'service-unavailable';return outcome(false,code);});
  void task.then(finish);return pending;
 }
 function useLocalMode(){
  if(disposed)return outcome(false,'destroyed');if(!experience)return outcome(false,'not-active');
  try{const result=experience.useLocalMode();if(result?.ok===true&&result.mode==='local'){++epoch;activation=null;phase='local';code='local-mode';return outcome(true,code);}}
  catch{}return outcome(false,'local-mode-not-confirmed');
 }
 return{activate,useLocalMode,getState:()=>({enabled:closed.enabled,phase,code,mode:mode(),hasExperience:Boolean(experience),destroyed:disposed}),destroy(){
  if(disposed)return;disposed=true;++epoch;if(mountTicket)mountTicket.valid=false;mountTicket=null;activation=null;phase='destroyed';code='destroyed';try{experience?.destroy();}catch{}experience=null;
  if(entries.get(app)===registration)entries.delete(app);
 }};
}
