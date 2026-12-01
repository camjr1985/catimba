'use strict';
const fs=require('node:fs'),path=require('node:path');
const ROOT=fs.realpathSync(process.env.CATIMBA_SOURCE_DIR||path.resolve(__dirname,'../../..'));
require(path.join(ROOT,'qa/remote-only.cjs'))();
const {test,expect}=require('@playwright/test');
const ORIGIN='https://catimbafutebol.com.br';
const FILES=['homologacao-acesso.html','homologacao-acesso.js','homologacao-acesso-page.js','homologacao-acesso.css'];
const sdkApp=`export function initializeApp(config,name){const q=window.__authQa;q.initialized.push({config,name});return{name};}`;
const sdkAuth=`
export const inMemoryPersistence={kind:'memory'};
export const browserPopupRedirectResolver={kind:'popup'};
export function initializeAuth(app,options){const q=window.__authQa;q.auth={currentUser:null};q.options=options;return q.auth;}
export async function setPersistence(auth,persistence){const q=window.__authQa;q.persistence.push(persistence.kind);await Promise.resolve();q.prepared=true;}
export function onAuthStateChanged(auth,callback,error){window.__authQa.observer=callback;window.__authQa.stateError=error;queueMicrotask(()=>callback(auth.currentUser));return()=>{window.__authQa.observer=null;};}
export class GoogleAuthProvider{setCustomParameters(value){window.__authQa.params=value;}}
export function signInWithPopup(auth,provider){const q=window.__authQa;q.signins.push({prepared:q.prepared,active:navigator.userActivation.isActive});
 if(q.mode==='blocked')return Promise.reject({code:'auth/popup-blocked',message:'PRIVATE TOKEN MUST NOT APPEAR'});
 if(q.mode==='closed')return Promise.reject({code:'auth/popup-closed-by-user'});
 if(q.mode==='held')return new Promise((resolve,reject)=>{q.resolveSignin=resolve;q.rejectSignin=reject;});
 const user={uid:'synthetic-uid',email:'synthetic@example.test',emailVerified:q.mode!=='unverified',providerData:[{providerId:'google.com',email:'synthetic@example.test'}]};auth.currentUser=user;q.observer?.(user);return Promise.resolve({user});}
export async function signOut(auth){const q=window.__authQa;q.signouts++;auth.currentUser=null;q.observer?.(null);}
`;
async function install(page,origin=ORIGIN){
 const observed={sdk:[],blocked:[],errors:[]};
 page.on('pageerror',error=>observed.errors.push(error.message));
 await page.addInitScript(()=>{
  window.__authQa={initialized:[],persistence:[],signins:[],signouts:0,mode:'success'};
  localStorage.setItem('catimba:v2','synthetic-picks-preserve');localStorage.setItem('other-project:marker','unrelated-preserve');
 });
 await page.context().route('**/*',route=>{
  const url=new URL(route.request().url()),name=url.pathname.slice(1);
  if(url.origin===origin&&name==='qa-blank.html')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html lang="pt-BR"><title>Isolated fixture</title><body>Isolated fixture</body></html>'});
  if(url.origin===origin&&FILES.includes(name))return route.fulfill({status:200,contentType:name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(path.join(ROOT,name))});
  if(url.href==='https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'){observed.sdk.push(url.href);return route.fulfill({status:200,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:sdkApp});}
  if(url.href==='https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'){observed.sdk.push(url.href);return route.fulfill({status:200,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:sdkAuth});}
  observed.blocked.push({host:url.hostname,path:url.pathname,method:route.request().method()});return route.abort('blockedbyclient');
 });
 await page.goto(origin+'/homologacao-acesso.html');
 await expect(page.locator('#status')).not.toHaveText('Prepare o acesso para continuar.');
 return observed;
}
async function screenshot(page,info,name){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});await page.screenshot({path:path.join(dir,info.project.name+'-'+name+'.png'),fullPage:true});}
async function preserved(page){expect(await page.evaluate(()=>[localStorage.getItem('catimba:v2'),localStorage.getItem('other-project:marker')])).toEqual(['synthetic-picks-preserve','unrelated-preserve']);}

test('Auth-only: inerte, memória, clique Google síncrono e leitura fluida',async({page},info)=>{
 const observed=await install(page);
 expect(observed.sdk).toEqual([]);await expect(page.locator('#signin')).toBeDisabled();
 await expect(page.locator('meta[name=robots]')).toHaveAttribute('content','noindex,nofollow');
 await expect(page.locator('meta[name=referrer]')).toHaveAttribute('content','no-referrer');
 await page.keyboard.press('Tab');await expect(page.locator('.skip')).toBeFocused();
 await page.keyboard.press('Enter');await expect(page.locator('main')).toBeFocused();
 await page.getByRole('button',{name:'Preparar acesso',exact:true}).click();
 await expect(page.locator('#signin')).toBeEnabled();expect(observed.sdk).toHaveLength(2);
 expect(await page.evaluate(()=>({init:window.__authQa.initialized.length,options:window.__authQa.options,persistence:window.__authQa.persistence}))).toEqual({init:1,options:{persistence:{kind:'memory'},popupRedirectResolver:{kind:'popup'}},persistence:['memory']});
 await page.getByRole('button',{name:'Entrar com Google',exact:true}).click();
 await expect(page.locator('#account')).toHaveText('Conta usada neste acesso: synthetic@example.test');
 await expect(page.locator('#status')).toContainText('aguarda validação administrativa');
 expect(await page.evaluate(()=>window.__authQa.signins)).toEqual([{prepared:true,active:true}]);
 expect(await page.evaluate(()=>window.__authQa.params)).toEqual({prompt:'select_account'});
 for(const width of [240,320,390,1280,3840]){
  await page.setViewportSize({width,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(await page.locator('#signout').evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}))).toMatchObject({height:expect.any(Number)});
  const size=await page.locator('#signout').boundingBox();expect(size.width).toBeGreaterThanOrEqual(44);expect(size.height).toBeGreaterThanOrEqual(44);
  await screenshot(page,info,'signed-in-'+width);
 }
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{document.documentElement.style.fontSize='200%';document.body.style.zoom='2';});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await screenshot(page,info,'zoom-text-200');
 await page.getByRole('button',{name:'Sair da sessão',exact:true}).click();await expect(page.locator('#account')).toBeHidden();await expect(page.locator('#status')).toContainText('encerrada');
 await preserved(page);expect(observed.blocked).toEqual([]);expect(observed.errors).toEqual([]);
});

test('Auth-only: bloqueio/cancelamento, conta não verificada e timeout sem segundo popup',async({page},info)=>{
 const observed=await install(page);await page.locator('#prepare').click();await expect(page.locator('#signin')).toBeEnabled();
 await page.evaluate(()=>window.__authQa.mode='blocked');await page.locator('#signin').click();await expect(page.locator('#status')).toContainText('bloqueou');
 await expect(page.locator('body')).not.toContainText('PRIVATE TOKEN');
 await page.evaluate(()=>window.__authQa.mode='closed');await page.locator('#signin').click();await expect(page.locator('#status')).toContainText('fechada');
 await page.evaluate(()=>window.__authQa.mode='unverified');await page.locator('#signin').click();await expect(page.locator('#status')).toContainText('não pôde ser confirmado');await expect(page.locator('#account')).toBeHidden();
 await page.locator('#signout').click();await expect(page.locator('#signin')).toBeEnabled();
 await screenshot(page,info,'unverified-recovered');await preserved(page);
 // A fresh document removes the first page controller, like closing that page;
 // no second controller may share its pending named Auth instance.
 await page.goto(ORIGIN+'/qa-blank.html');
 const result=await page.evaluate(async()=>{
  const {createAuthProbe}=await import('./homologacao-acesso.js');
  const sdk=Object.assign({},await import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),await import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'));
  const c=createAuthProbe({loadSdk:()=>sdk,timeoutMs:100});await c.prepare();window.__authQa.mode='held';
  const pending=c.signIn();await new Promise(resolve=>setTimeout(resolve,150));const held=c.getView();const second=await c.signIn();
  window.__authQa.rejectSignin({code:'auth/popup-closed-by-user'});await pending;const settled=c.getView();c.destroy();
  return{held,second,settled,after:c.getView()};
 });
 expect(result.held).toMatchObject({state:'popup-timeout',busy:true,canSignIn:false});expect(result.second).toEqual({ok:false,code:'busy'});expect(result.settled.state).toBe('popup-closed');expect(result.after.state).toBe('destroyed');
 await preserved(page);expect(observed.blocked).toEqual([]);expect(observed.errors).toEqual([]);
});

test('Auth-only: origem de preview não abre SDK ou autenticação',async({page},info)=>{
 const observed=await install(page,'https://preview.example.test');
 await expect(page.locator('#status')).toContainText('endereço oficial seguro');
 await expect(page.locator('#prepare')).toBeDisabled();await expect(page.locator('#signin')).toBeDisabled();await expect(page.locator('#signout')).toBeDisabled();
 await screenshot(page,info,'wrong-origin');await preserved(page);expect(observed.sdk).toEqual([]);expect(observed.blocked).toEqual([]);expect(observed.errors).toEqual([]);
});
