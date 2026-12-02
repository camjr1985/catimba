import {SHARED_PICKS_CONFIG} from './shared-picks-config.js?v=20261202-palpites-1';
import {loadPinnedFirebaseSdk,initializeCatimbaFirebase} from './firebase-sdk-loader.js?v=20261202-google-popup-1';

const failure=code=>Object.assign(new Error(code),{code});
const methods=(value,names)=>Boolean(value)&&names.every(name=>typeof value[name]==='function');

/** Public WEB configuration only. Preparing this factory never loads the SDK. */
export function createSharedPicksServiceLoader({config,loadSdk=loadPinnedFirebaseSdk,initialize=initializeCatimbaFirebase}={}){
 if(!config||typeof config.enabled!=='boolean'||typeof config.roomId!=='string'||!Array.isArray(config.fixtureIds)||config.fixtureIds.length!==20||new Set(config.fixtureIds).size!==20||config.fixtureIds.some(id=>!/^brasileirao:2026:cbf:\d+$/.test(id))||typeof loadSdk!=='function'||typeof initialize!=='function')throw TypeError('A fixed public room/catalog and explicit activation are required.');
 const allowed=['apiKey','authDomain','projectId','appId'];
 if(!config.firebaseConfig||Object.keys(config.firebaseConfig).some(key=>!allowed.includes(key))||allowed.some(key=>typeof config.firebaseConfig[key]!=='string'||!config.firebaseConfig[key]))throw TypeError('Only public Firebase WEB configuration is accepted.');
 const enabled=config.enabled,roomId=config.roomId,ids=Object.freeze([...config.fixtureIds]),firebaseConfig=Object.freeze({...config.firebaseConfig});
 let service=null,pending=null;
 return function loadService(selection={}){
  if(selection.roomId!==roomId||!Array.isArray(selection.fixtureIds)||selection.fixtureIds.length!==ids.length||selection.fixtureIds.some((id,i)=>id!==ids[i]))return Promise.reject(failure('unsupported-room-catalog'));
  if(!enabled)return Promise.reject(failure('shared-service-disabled'));
  if(service)return Promise.resolve(service);if(pending)return pending;
  pending=Promise.resolve().then(()=>loadSdk()).then(sdk=>initialize({sdk,firebaseConfig:{...firebaseConfig},fixtureIds:[...ids],timeoutMs:15000})).then(value=>{
   if(!methods(value?.session,['prepareSignIn','getSignInStatus','getIdentity','subscribeIdentity','signIn','signOut'])||!methods(value?.provider,['load','subscribe','commit'])||value.provider.maxPatches!==4)throw failure('invalid-shared-service');
   service=Object.freeze({session:value.session,provider:value.provider});return service;
  }).finally(()=>{pending=null;});
  return pending;
 };
}

export const loadIntegratedSharedService=createSharedPicksServiceLoader({config:SHARED_PICKS_CONFIG});
