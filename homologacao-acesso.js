export const FIREBASE_AUTH_PROBE_VERSION='13.4.0';
export const AUTH_PROBE_ORIGIN='https://catimbafutebol.com.br';
const FIREBASE_CONFIG=Object.freeze({
 apiKey:'AIzaSyD8k1sJFsRPAMoMPT39YBEaXApw1i0mNWo',
 authDomain:'catimba-futebol.firebaseapp.com',
 projectId:'catimba-futebol',
 appId:'1:788672529850:web:5781844286528ee8b58983'
});

/** Importing this module never loads Firebase. Only an explicit prepare does. */
export async function loadAuthProbeSdk(){
 const base=`https://www.gstatic.com/firebasejs/${FIREBASE_AUTH_PROBE_VERSION}`;
 const modules=await Promise.all([import(`${base}/firebase-app.js`),import(`${base}/firebase-auth.js`)]);
 return Object.assign({},...modules);
}
const REQUIRED=['initializeApp','initializeAuth','setPersistence','onAuthStateChanged','signInWithPopup','GoogleAuthProvider','signOut'];
// Reusing the SDK after a destroyed probe could inherit an outstanding popup.
// This named Auth instance is created at most once per SDK/page lifetime.
const initializedAuthFactories=new WeakSet();
const EMAIL_LIMIT=254;
const MESSAGE=Object.freeze({
 idle:'Prepare o acesso. O login serve apenas para registrar sua conta Google no Catimba; a edição dos palpites continua bloqueada.',
 preparing:'Preparando uma sessão temporária. Aguarde para abrir o Google.',
 ready:'Preparação concluída. Use Entrar com Google para registrar seu primeiro acesso.',
 'signed-in':'Acesso Google concluído. A conta aguarda validação administrativa; nenhuma coluna foi liberada e nenhum palpite foi enviado.',
 'signing-in':'Conclua o acesso na janela do Google. Nenhum palpite será enviado.',
 'signing-out':'Encerrando a sessão temporária do Catimba.',
 'signed-out':'Sessão do Catimba encerrada. Sua conta Google e seus palpites não foram alterados.',
 'origin-blocked':'Esta página de homologação só funciona no endereço oficial seguro do Catimba.',
 'prepare-timeout':'A preparação ainda não terminou. Aguarde ou volte ao Catimba; não há login automático.',
 'popup-timeout':'O Google ainda não concluiu o acesso. Não abra outro acesso: feche a janela do Google ou aguarde. Você também pode voltar ao Catimba.',
 'signout-timeout':'A saída ainda não foi confirmada. Aguarde ou feche esta página; esta sessão é mantida apenas em memória.',
 'popup-closed':'A janela do Google foi fechada. Nenhum acesso foi confirmado; você pode tentar novamente.',
 'popup-blocked':'O navegador bloqueou a janela do Google. Permita a janela para este site e tente novamente.',
 'network-error':'A conexão com o Google não foi concluída. Verifique a rede e tente novamente.',
 'configuration-error':'O acesso não está disponível nesta configuração. Volte ao Catimba e informe a equipe.',
 'account-unconfirmed':'O acesso não pôde ser confirmado como uma conta Google verificada. Nenhuma coluna foi liberada.',
 'signout-error':'Não foi possível confirmar a saída. Tente Sair da sessão novamente ou feche esta página.',
 'auth-state-error':'Não foi possível confirmar a sessão. Nenhuma coluna foi liberada; encerre a sessão ou volte ao Catimba.',
 'prepare-error':'Não foi possível preparar o acesso. Você pode tentar novamente; nenhum palpite foi alterado.',
 destroyed:'Esta página de acesso foi encerrada. Volte ao Catimba e reabra o link se precisar acessar novamente.'
});
const validEmail=email=>typeof email==='string'&&email.length>0&&email.length<=EMAIL_LIMIT&&!/[\u0000-\u0020\u007f]/.test(email)&&email.includes('@');
function verifiedGoogleUser(user){
 return Boolean(user)&&typeof user.uid==='string'&&user.uid.length>0&&user.uid.length<=128
  &&validEmail(user.email)&&user.emailVerified===true&&Array.isArray(user.providerData)
  &&user.providerData.some(provider=>provider?.providerId==='google.com'&&typeof provider.email==='string'&&provider.email.toLowerCase()===user.email.toLowerCase());
}
function errorCode(error,kind){
 const code=typeof error?.code==='string'?error.code:'';
 if(kind==='signout')return'signout-error';
 if(code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request')return'popup-closed';
 if(code==='auth/popup-blocked')return'popup-blocked';
 if(code==='auth/network-request-failed')return'network-error';
 if(['auth/unauthorized-domain','auth/operation-not-allowed','auth/invalid-api-key','auth/app-not-authorized','auth/invalid-oauth-client-id','auth/operation-not-supported-in-this-environment'].includes(code))return'configuration-error';
 return kind==='prepare'?'prepare-error':'account-unconfirmed';
}

/** No Firestore, participant assignment or application-storage access exists here. */
export function createAuthProbe({origin=globalThis.location?.origin,loadSdk=loadAuthProbeSdk,timeoutMs=30_000,setTimer=globalThis.setTimeout,clearTimer=globalThis.clearTimeout}={}){
 if(typeof loadSdk!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>120_000||typeof setTimer!=='function'||typeof clearTimer!=='function')throw TypeError('Invalid Auth probe options.');
 const allowed=origin===AUTH_PROBE_ORIGIN;
 let state=allowed?'idle':'origin-blocked',sdk=null,auth=null,unsub=null,operation=null,alive=true,identity=null,prepared=false,initializationFailed=false,authFault=false;
 const listeners=new Set();
 function view(){
  const active=alive&&allowed,busy=Boolean(operation);
  return Object.freeze({state,message:MESSAGE[state],email:state==='signed-in'?identity?.email||null:null,
   busy,canPrepare:active&&!busy&&!prepared&&!initializationFailed&&!authFault,canSignIn:active&&!busy&&prepared&&!authFault&&Boolean(auth)&&!auth.currentUser&&['ready','signed-out','popup-closed','popup-blocked','network-error','account-unconfirmed'].includes(state),
   canSignOut:active&&!busy&&Boolean(auth?.currentUser),temporary:true});
 }
 function emit(){const next=view();for(const listener of [...listeners])try{listener(next);}catch{/* A view callback cannot alter authentication. */}}
 function move(next){if(!alive)return;state=next;emit();}
 function reserve(kind,next){const ticket={kind,timer:null};operation=ticket;move(next);return ticket;}
 function failed(ticket,error){
  if(!alive||operation!==ticket)return{ok:false,code:'destroyed'};
  clearTimer(ticket.timer);operation=null;
  move(authFault?'auth-state-error':initializationFailed?'configuration-error':errorCode(error,ticket.kind));return{ok:false,code:state};
 }
 function watch(task,ticket,success){
  const {kind}=ticket;
  if(!alive||operation!==ticket)return Promise.resolve(task).then(()=>({ok:false,code:'destroyed'}),()=>({ok:false,code:'destroyed'}));
  const timedState=kind==='prepare'?'prepare-timeout':kind==='signin'?'popup-timeout':'signout-timeout';
  ticket.timer=setTimer(()=>{if(alive&&operation===ticket)move(timedState);},timeoutMs);
  // Timeout changes only the message. Firebase cannot cancel a popup/import;
  // keep it single-flight until it actually settles, with navigation available.
  return Promise.resolve(task).then(result=>{
   if(!alive||operation!==ticket)return{ok:false,code:'destroyed'};
   clearTimer(ticket.timer);
   try{const resultValue=success(result);if(alive&&operation===ticket){operation=null;emit();}return resultValue;}catch(error){
    return failed(ticket,error);
   }
  },error=>failed(ticket,error));
 }
 function prepare(){
  if(!alive)return Promise.resolve({ok:false,code:'destroyed'});
  if(!allowed)return Promise.resolve({ok:false,code:'origin-blocked'});
  if(operation)return Promise.resolve({ok:false,code:'busy'});
  if(initializationFailed)return Promise.resolve({ok:false,code:'configuration-error'});
  if(authFault)return Promise.resolve({ok:false,code:'auth-state-error'});
  if(prepared)return Promise.resolve({ok:true,code:'already-prepared'});
  const ticket=reserve('prepare','preparing');
  const task=Promise.resolve().then(()=>{if(!alive||operation!==ticket)throw Error('disposed');return sdk||loadSdk();}).then(loaded=>{
   if(!alive)throw Error('disposed');
   if(!loaded||REQUIRED.some(name=>typeof loaded[name]!=='function')||!loaded.inMemoryPersistence||!loaded.browserPopupRedirectResolver)throw TypeError('Invalid Auth SDK.');
   sdk=loaded;
   if(!auth){
    // A partial initialization is not retried under another name or persistence.
    // A fresh page is required if the SDK cannot create this memory-only Auth.
    try{
     if(initializedAuthFactories.has(sdk.initializeApp))throw Error('Auth probe already initialized on this page.');
     initializedAuthFactories.add(sdk.initializeApp);
     const app=sdk.initializeApp({...FIREBASE_CONFIG},'catimba-auth-homologacao');
     auth=sdk.initializeAuth(app,{persistence:sdk.inMemoryPersistence,popupRedirectResolver:sdk.browserPopupRedirectResolver});
     if(!auth)throw TypeError('Invalid Auth instance.');
    }catch(error){initializationFailed=true;throw error;}
   }
   return sdk.setPersistence(auth,sdk.inMemoryPersistence);
  });
  return watch(task,ticket,()=>{
   if(!alive)return{ok:false,code:'destroyed'};
   // This named instance starts with memory persistence; no previous app login
   // or local Catimba state is restored or used to assign an identity.
   if(auth.currentUser){identity=null;move('account-unconfirmed');return{ok:false,code:state};}
   try{
    unsub=sdk.onAuthStateChanged(auth,user=>{
     if(!alive)return;
     if(!user){identity=null;if(!operation&&state==='signed-in')move('signed-out');}
     else if(identity&&(identity.uid!==user.uid||identity.email!==user.email||!verifiedGoogleUser(user))){authFault=true;identity=null;move('auth-state-error');}
    },()=>{if(alive){authFault=true;identity=null;move('auth-state-error');}});
    if(typeof unsub!=='function')throw TypeError('Invalid Auth observer.');
   }catch(error){authFault=true;identity=null;throw error;}
   if(authFault){move('auth-state-error');return{ok:false,code:state};}
   prepared=true;move('ready');return{ok:true,code:'ready'};
  });
 }
 function signIn(){
  if(!alive)return Promise.resolve({ok:false,code:'destroyed'});
  if(!allowed)return Promise.resolve({ok:false,code:'origin-blocked'});
  if(operation)return Promise.resolve({ok:false,code:'busy'});
  if(!prepared||authFault||!auth||!sdk||!['ready','signed-out','popup-closed','popup-blocked','network-error','account-unconfirmed'].includes(state)||auth.currentUser)return Promise.resolve({ok:false,code:'not-ready'});
  identity=null;const ticket=reserve('signin','signing-in');
  if(!alive||operation!==ticket)return Promise.resolve({ok:false,code:'destroyed'});
  let task;
  try{
   const provider=new sdk.GoogleAuthProvider();
   provider.setCustomParameters?.({prompt:'select_account'});
   // Deliberately BEFORE any await/microtask: retain the user's click gesture.
   task=sdk.signInWithPopup(auth,provider);
  }catch(error){return Promise.resolve(failed(ticket,error));}
  return watch(task,ticket,result=>{
   const user=result?.user,current=auth.currentUser;
   if(authFault){identity=null;move('auth-state-error');return{ok:false,code:state};}
   if(!verifiedGoogleUser(user)||!verifiedGoogleUser(current)||current.uid!==user.uid||current.email.toLowerCase()!==user.email.toLowerCase()){identity=null;move('account-unconfirmed');return{ok:false,code:state};}
   identity={uid:current.uid,email:current.email};move('signed-in');return{ok:true,code:'signed-in'};
  });
 }
 function signOut(){
  if(!alive)return Promise.resolve({ok:false,code:'destroyed'});
  if(operation)return Promise.resolve({ok:false,code:'busy'});
  if(!allowed||!auth||!sdk)return Promise.resolve({ok:false,code:'not-ready'});
  identity=null;const ticket=reserve('signout','signing-out');let task;
  if(!alive||operation!==ticket)return Promise.resolve({ok:false,code:'destroyed'});
  try{task=sdk.signOut(auth);}catch(error){return Promise.resolve(failed(ticket,error));}
  return watch(task,ticket,()=>{
   if(auth.currentUser){move('signout-error');return{ok:false,code:state};}
   move('signed-out');return{ok:true,code:'signed-out'};
  });
 }
 return Object.freeze({prepare,signIn,signOut,getView:view,subscribe(listener){
  if(typeof listener!=='function')throw TypeError('Invalid view listener.');
  if(!alive)return()=>{};listeners.add(listener);try{listener(view());}catch{}return()=>listeners.delete(listener);
 },destroy(){
  if(!alive)return;alive=false;identity=null;if(operation)clearTimer(operation.timer);operation=null;
  try{unsub?.();}catch{}unsub=null;state='destroyed';emit();listeners.clear();
 }});
}
