'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const SOURCE=process.env.CATIMBA_AUTH_PROBE_SOURCE_DIR?path.resolve(process.env.CATIMBA_AUTH_PROBE_SOURCE_DIR):__dirname;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const person=(changes={})=>({uid:'synthetic-private-uid',email:'synthetic@example.invalid',emailVerified:true,providerData:[{providerId:'google.com',email:'synthetic@example.invalid'}],...changes});
function fixture(create,options={}){
 const calls={load:0,initializeApp:0,initializeAuth:0,persistence:0,observer:0,popup:0,signout:0,unsub:0,provider:0},timers=new Map();let seq=0,next,error;
 const auth={currentUser:null},memory={type:'NONE'},resolver={resolver:true};
 const sdk={
  inMemoryPersistence:memory,browserPopupRedirectResolver:resolver,
  initializeApp(config,name){calls.initializeApp++;assert.deepEqual(Object.keys(config).sort(),['apiKey','appId','authDomain','projectId']);assert.equal(config.projectId,'catimba-futebol');assert.equal(config.authDomain,'catimba-futebol.firebaseapp.com');assert.equal(name,'catimba-auth-homologacao');options.onInitializeApp?.();return{app:true};},
  initializeAuth(app,settings){calls.initializeAuth++;assert.equal(settings.persistence,memory);assert.equal(settings.popupRedirectResolver,resolver);if(options.initError)throw Error('init');return auth;},
  setPersistence(received,persistence){calls.persistence++;assert.equal(received,auth);assert.equal(persistence,memory);return options.persist?options.persist():Promise.resolve();},
  onAuthStateChanged(received,onNext,onError){calls.observer++;assert.equal(received,auth);if(options.observerThrow)throw Error('observer');next=onNext;error=onError;onNext(auth.currentUser);return()=>{calls.unsub++;};},
  GoogleAuthProvider:class{constructor(){calls.provider++;}setCustomParameters(value){assert.deepEqual(value,{prompt:'select_account'});}},
  signInWithPopup(received,provider){calls.popup++;assert.equal(received,auth);assert.ok(provider);return options.popup?options.popup():Promise.resolve({user:auth.currentUser=person()});},
  signOut(received){calls.signout++;assert.equal(received,auth);if(options.signout)return options.signout();auth.currentUser=null;next?.(null);return Promise.resolve();}
 };
 let probe;probe=create({origin:options.origin??'https://catimbafutebol.com.br',timeoutMs:100,
  loadSdk(){calls.load++;if(options.load)return options.load(sdk);return Promise.resolve(sdk);},
  setTimer(fn){const id=++seq;timers.set(id,fn);return id;},clearTimer(id){timers.delete(id);}});
 return{probe,sdk,auth,calls,timers,next:()=>next,error:()=>error,fireTimers(){for(const fn of[...timers.values()])fn();}};
}
(async()=>{
 const {createAuthProbe:create,AUTH_PROBE_ORIGIN,FIREBASE_AUTH_PROBE_VERSION}=await import(pathToFileURL(path.join(SOURCE,'homologacao-acesso.js')).href);
 let count=0;async function test(name,fn){await fn();count++;console.log('PASS '+name);}
 await test('module and construction are inert; only official HTTPS apex is admitted',async()=>{
  assert.equal(AUTH_PROBE_ORIGIN,'https://catimbafutebol.com.br');assert.equal(FIREBASE_AUTH_PROBE_VERSION,'13.4.0');
  const h=fixture(create);assert.equal(h.calls.load,0);assert.equal(h.probe.getView().canPrepare,true);h.probe.destroy();
  for(const origin of['http://catimbafutebol.com.br','https://www.catimbafutebol.com.br','https://catimbafutebol.com.br.evil.invalid','https://camjr1985.github.io','null','https://localhost','https://catimbafutebol.com.br:8443']){
   const bad=fixture(create,{origin});assert.equal(bad.probe.getView().state,'origin-blocked');assert.equal((await bad.probe.prepare()).code,'origin-blocked');assert.equal((await bad.probe.signIn()).code,'origin-blocked');assert.equal(bad.calls.load,0);bad.probe.destroy();
  }
 });
 await test('memory-only initialization precedes awaited persistence and no popup is automatic',async()=>{
  const gate=deferred(),h=fixture(create,{persist:()=>gate.promise});const preparing=h.probe.prepare();assert.equal(h.probe.getView().busy,true);assert.equal(h.probe.getView().canSignIn,false);await tick();
  assert.equal(h.calls.initializeAuth,1);assert.equal(h.calls.persistence,1);assert.equal((await h.probe.signIn()).code,'busy');assert.equal(h.calls.popup,0);gate.resolve();assert.equal((await preparing).code,'ready');assert.equal(h.probe.getView().canSignIn,true);assert.equal(h.calls.popup,0);h.probe.destroy();
 });
 await test('popup starts synchronously in signIn call and verifies only current Google user',async()=>{
  const h=fixture(create);await h.probe.prepare();const signing=h.probe.signIn();assert.equal(h.calls.popup,1);assert.equal(h.probe.getView().state,'signing-in');assert.equal((await signing).code,'signed-in');
  const view=h.probe.getView();assert.equal(view.email,'synthetic@example.invalid');assert.equal(view.canSignIn,false);assert.equal(view.canSignOut,true);assert.equal(JSON.stringify(view).includes('synthetic-private-uid'),false);assert.equal(view.message.includes('nenhum palpite'),true);h.probe.destroy();
 });
 await test('repeated prepare/click/signout cannot create concurrent operations',async()=>{
  const gate=deferred(),h=fixture(create,{popup:()=>gate.promise});const p=h.probe.prepare();assert.equal((await h.probe.prepare()).code,'busy');await p;
  const s=h.probe.signIn();assert.equal((await h.probe.signIn()).code,'busy');assert.equal((await h.probe.prepare()).code,'busy');assert.equal((await h.probe.signOut()).code,'busy');assert.equal(h.calls.popup,1);
  h.auth.currentUser=person();gate.resolve({user:h.auth.currentUser});await s;assert.equal((await h.probe.prepare()).code,'already-prepared');h.probe.destroy();
 });
 await test('soft popup timeout holds the same operation; its eventual success is honest',async()=>{
  const gate=deferred(),h=fixture(create,{popup:()=>gate.promise});await h.probe.prepare();const p=h.probe.signIn();h.fireTimers();assert.equal(h.probe.getView().state,'popup-timeout');assert.equal(h.probe.getView().busy,true);
  assert.equal((await h.probe.signIn()).code,'busy');assert.equal(h.calls.popup,1);h.auth.currentUser=person();gate.resolve({user:h.auth.currentUser});assert.equal((await p).code,'signed-in');assert.equal(h.probe.getView().email,person().email);h.probe.destroy();
 });
 await test('soft prepare timeout never opens Google and eventual ready requires a new click',async()=>{
  const gate=deferred(),h=fixture(create,{load:()=>gate.promise});const p=h.probe.prepare();await tick();h.fireTimers();assert.equal(h.probe.getView().state,'prepare-timeout');assert.equal((await h.probe.prepare()).code,'busy');gate.resolve(h.sdk);assert.equal((await p).code,'ready');assert.equal(h.calls.popup,0);h.probe.destroy();
 });
 await test('popup closed, blocked, network and configuration failures are sanitized',async()=>{
  const cases=[['auth/popup-closed-by-user','popup-closed',true],['auth/cancelled-popup-request','popup-closed',true],['auth/popup-blocked','popup-blocked',true],['auth/network-request-failed','network-error',true],['auth/unauthorized-domain','configuration-error',false],['auth/operation-not-allowed','configuration-error',false]];
  for(const[code,state,retry]of cases){const h=fixture(create,{popup:()=>Promise.reject({code,message:'SENSITIVE_TOKEN_DO_NOT_RENDER'})});await h.probe.prepare();assert.equal((await h.probe.signIn()).code,state);assert.equal(h.probe.getView().canSignIn,retry);assert.equal(JSON.stringify(h.probe.getView()).includes('SENSITIVE_TOKEN'),false);assert.equal(h.probe.getView().email,null);h.probe.destroy();}
 });
 await test('synchronous SDK popup errors are sanitized without leaking exceptions',async()=>{
  const h=fixture(create,{popup(){throw{code:'auth/popup-blocked',message:'private'};}});await h.probe.prepare();assert.equal((await h.probe.signIn()).code,'popup-blocked');assert.equal(h.probe.getView().busy,false);h.probe.destroy();
 });
 await test('missing verification, wrong provider or changed current user never confirms access',async()=>{
  const values=[person({emailVerified:false}),person({email:null}),person({uid:''}),person({providerData:[]}),person({providerData:[{providerId:'google.com',email:'another@example.invalid'}]})];
  for(const user of values){const h=fixture(create,{popup(){h.auth.currentUser=user;return Promise.resolve({user});}});await h.probe.prepare();assert.equal((await h.probe.signIn()).code,'account-unconfirmed');assert.equal(h.probe.getView().email,null);assert.equal(h.probe.getView().canSignOut,true);h.probe.destroy();}
  const h=fixture(create,{popup:()=>Promise.resolve({user:person()})});await h.probe.prepare();assert.equal((await h.probe.signIn()).code,'account-unconfirmed');h.probe.destroy();
  for(const current of[person({email:'changed@example.invalid'}),person({emailVerified:false})]){const g=fixture(create,{popup(){g.auth.currentUser=current;return Promise.resolve({user:person()});}});await g.probe.prepare();assert.equal((await g.probe.signIn()).code,'account-unconfirmed');assert.equal(g.probe.getView().email,null);g.probe.destroy();}
 });
 await test('successful signout hides own email synchronously and clears only this Auth session',async()=>{
  const gate=deferred(),h=fixture(create,{signout:()=>gate.promise});await h.probe.prepare();await h.probe.signIn();const p=h.probe.signOut();assert.equal(h.probe.getView().email,null);assert.equal(h.probe.getView().state,'signing-out');assert.equal(h.calls.signout,1);h.auth.currentUser=null;gate.resolve();assert.equal((await p).code,'signed-out');assert.equal(h.probe.getView().canSignIn,true);h.probe.destroy();
 });
 await test('failed or timed-out signout never claims signed out before currentUser is null',async()=>{
  const h=fixture(create,{signout:()=>Promise.reject({code:'private',message:'private'})});await h.probe.prepare();await h.probe.signIn();assert.equal((await h.probe.signOut()).code,'signout-error');assert.equal(h.probe.getView().email,null);assert.equal(h.probe.getView().canSignOut,true);h.probe.destroy();
  const gate=deferred(),g=fixture(create,{signout:()=>gate.promise});await g.probe.prepare();await g.probe.signIn();const p=g.probe.signOut();g.fireTimers();assert.equal(g.probe.getView().state,'signout-timeout');assert.equal((await g.probe.signOut()).code,'busy');gate.resolve();assert.equal((await p).code,'signout-error');g.probe.destroy();
 });
 await test('a persistence failure never enables login and retries the same memory Auth',async()=>{
  let first=true;const h=fixture(create,{persist(){if(first){first=false;return Promise.reject({code:'auth/network-request-failed'});}return Promise.resolve();}});assert.equal((await h.probe.prepare()).ok,false);assert.equal(h.probe.getView().canSignIn,false);assert.equal(h.probe.getView().canPrepare,true);assert.equal((await h.probe.prepare()).code,'ready');assert.equal(h.calls.initializeApp,1);assert.equal(h.calls.initializeAuth,1);assert.equal(h.calls.persistence,2);h.probe.destroy();
 });
 await test('SDK import failure can retry without initializing any Auth before import completes',async()=>{
  let first=true;const h=fixture(create,{load(sdk){if(first){first=false;return Promise.reject(Error('private'));}return sdk;}});assert.equal((await h.probe.prepare()).code,'prepare-error');assert.equal(h.calls.initializeApp,0);assert.equal((await h.probe.prepare()).code,'ready');assert.equal(h.calls.load,2);h.probe.destroy();
 });
 await test('partial initialization error is terminal for this page, not another app/name retry',async()=>{
  const h=fixture(create,{initError:true});assert.equal((await h.probe.prepare()).code,'configuration-error');assert.equal(h.probe.getView().canPrepare,false);assert.equal(h.probe.getView().canSignIn,false);assert.equal((await h.probe.prepare()).code,'configuration-error');assert.equal(h.calls.initializeApp,1);h.probe.destroy();
 });
 await test('observer setup throws are caught; no unhandled rejection or enabled sign-in follows',async()=>{
  const h=fixture(create,{observerThrow:true});assert.equal((await h.probe.prepare()).code,'auth-state-error');assert.equal(h.probe.getView().canSignIn,false);assert.equal(h.probe.getView().canPrepare,false);assert.equal((await h.probe.prepare()).code,'auth-state-error');assert.equal(h.calls.observer,1);h.probe.destroy();
 });
 await test('observer fault during popup prevents later success from overriding the identity barrier',async()=>{
  const gate=deferred(),h=fixture(create,{popup:()=>gate.promise});await h.probe.prepare();const p=h.probe.signIn();h.error()({code:'auth/network-request-failed'});assert.equal(h.probe.getView().state,'auth-state-error');h.auth.currentUser=person();gate.resolve({user:h.auth.currentUser});assert.equal((await p).code,'auth-state-error');assert.equal(h.probe.getView().email,null);assert.equal(h.probe.getView().canSignIn,false);assert.equal((await h.probe.prepare()).code,'auth-state-error');h.probe.destroy();
 });
 await test('account replacement or lost verified Google metadata immediately hides email',async()=>{
  for(const replacement of[person({uid:'different'}),person({email:'changed@example.invalid'}),person({emailVerified:false})]){const h=fixture(create);await h.probe.prepare();await h.probe.signIn();h.auth.currentUser=replacement;h.next()(replacement);assert.equal(h.probe.getView().state,'auth-state-error');assert.equal(h.probe.getView().email,null);h.probe.destroy();}
 });
 await test('auth signed-out notification removes the visible identity without new network writes',async()=>{
  const h=fixture(create);await h.probe.prepare();await h.probe.signIn();h.auth.currentUser=null;h.next()(null);assert.equal(h.probe.getView().state,'signed-out');assert.equal(h.probe.getView().email,null);assert.equal(h.calls.signout,0);h.probe.destroy();
 });
 await test('listener reentrancy cannot duplicate prepare, popup or signout',async()=>{
  const h=fixture(create),nested=[];h.probe.subscribe(view=>{if(view.state==='preparing')nested.push(h.probe.prepare());if(view.state==='signing-in')nested.push(h.probe.signIn());if(view.state==='signing-out')nested.push(h.probe.signOut());});await h.probe.prepare();await h.probe.signIn();await h.probe.signOut();assert.equal(h.calls.initializeApp,1);assert.equal(h.calls.popup,1);assert.equal(h.calls.signout,1);assert.ok((await Promise.all(nested)).every(item=>item.code==='busy'));h.probe.destroy();
 });
 await test('listener destruction before setup prevents SDK import, and before popup prevents its launch',async()=>{
  const h=fixture(create);h.probe.subscribe(view=>{if(view.state==='preparing')h.probe.destroy();});await h.probe.prepare();assert.equal(h.calls.load,0);
  const g=fixture(create);await g.probe.prepare();g.probe.subscribe(view=>{if(view.state==='signing-in')g.probe.destroy();});assert.equal((await g.probe.signIn()).code,'destroyed');assert.equal(g.calls.popup,0);
 });
 await test('destroy notifies disabled terminal view and blocks all late operation/observer emissions',async()=>{
  const gate=deferred(),h=fixture(create,{popup:()=>gate.promise}),views=[];h.probe.subscribe(view=>views.push(view));await h.probe.prepare();const p=h.probe.signIn();h.probe.destroy();const after=views.length;assert.equal(views.at(-1).state,'destroyed');assert.equal(views.at(-1).canSignIn,false);assert.equal(h.timers.size,0);h.auth.currentUser=person();gate.resolve({user:h.auth.currentUser});assert.equal((await p).code,'destroyed');h.next()(h.auth.currentUser);assert.equal(views.length,after);assert.equal(h.probe.getView().email,null);assert.equal(h.calls.unsub,1);assert.equal((await h.probe.signIn()).code,'destroyed');
 });
 await test('destroy during import prevents initializeAuth even when that import later resolves',async()=>{
  const gate=deferred(),h=fixture(create,{load:()=>gate.promise});const p=h.probe.prepare();await tick();h.probe.destroy();gate.resolve(h.sdk);assert.equal((await p).code,'destroyed');assert.equal(h.calls.initializeApp,0);
 });
 await test('a second factory cannot reuse this named Auth SDK/page after destroy or pending popup',async()=>{
  const gate=deferred(),h=fixture(create,{popup:()=>gate.promise});await h.probe.prepare();const p=h.probe.signIn();h.probe.destroy();const another=create({origin:AUTH_PROBE_ORIGIN,loadSdk:()=>h.sdk,timeoutMs:100});assert.equal((await another.prepare()).code,'configuration-error');assert.equal(h.calls.initializeApp,1);assert.equal(h.calls.popup,1);gate.reject({code:'auth/popup-closed-by-user'});await p;another.destroy();
 });
 await test('view callbacks cannot inject HTML, log tokens or change authentication through errors',async()=>{
  const h=fixture(create);h.probe.subscribe(()=>{throw Error('listener-private');});await h.probe.prepare();assert.equal((await h.probe.signIn()).code,'signed-in');const view=h.probe.getView();assert.ok(Object.isFrozen(view));assert.equal('uid'in view,false);assert.equal('token'in view,false);h.probe.destroy();
 });
 await test('invalid options fail before any SDK or timer effect',()=>{
  for(const options of[{loadSdk:null},{timeoutMs:0},{timeoutMs:121000},{setTimer:null},{clearTimer:null}])assert.throws(()=>create(options),TypeError);
 });
 await test('static page uses safe rendering, no private identities, scripts or other app storage access',()=>{
  const html=fs.readFileSync(path.join(SOURCE,'homologacao-acesso.html'),'utf8'),page=fs.readFileSync(path.join(SOURCE,'homologacao-acesso-page.js'),'utf8'),source=fs.readFileSync(path.join(SOURCE,'homologacao-acesso.js'),'utf8');
  assert.match(html,/name="robots" content="noindex,nofollow"/);assert.match(html,/name="referrer" content="no-referrer"/);assert.match(html,/id="signin"[^>]+disabled/);assert.match(page,/status\.textContent/);assert.match(page,/account\.textContent/);assert.doesNotMatch(page,/innerHTML|console\.|localStorage|sessionStorage|indexedDB|fetch\(/);assert.doesNotMatch(source,/firebase-firestore|browserLocalPersistence|getAuth\(|getIdToken|console\.|localStorage|sessionStorage|indexedDB/);assert.doesNotMatch(html+page+source,/@gmail\.com|privateMembers|signInWithRedirect/);
 });
 console.log(`${count}/${count} Auth-only Node contracts passed. No Firebase, Google, browser or production calls were made.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
