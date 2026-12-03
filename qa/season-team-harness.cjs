'use strict';
const fs=require('node:fs'),path=require('node:path');
const {OFFICIAL_WIDGET,initialRecords}=require('./season-team-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765';
const root=()=>fs.realpathSync(process.env.CATIMBA_SOURCE_DIR);
async function install(context,page,{records=initialRecords(),signInAs='carlinhos'}={}){
 require(path.join(root(),'qa/remote-only.cjs'))();
 const observed={pageErrors:[],consoleErrors:[],blocked:[],externalAttempted:[],entryRequests:0,productionAuthRequests:[]};
 page.on('pageerror',error=>observed.pageErrors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')observed.consoleErrors.push(message.text());});
 await context.addInitScript(seed=>{window.__seasonTeamSeed=seed;localStorage.setItem('catimba:v2','synthetic-legacy-picks-preserve');localStorage.setItem('qa-unrelated-marker','preserve');},{records,signInAs});
 const bootstrap=`import {mountSeasonTeamPage} from './season-team-page.js?v=20261203-selecao-1';import {createSeasonTeamFake} from './qa/season-team-fake-service.js';const fake=createSeasonTeamFake(window.__seasonTeamSeed);window.__seasonTeamQA=fake.controls;window.__seasonTeamPage=mountSeasonTeamPage({document,session:fake.session,provider:fake.provider,storage:null,candidates:[],widgetUrl:${JSON.stringify(OFFICIAL_WIDGET)}});await window.__seasonTeamPage.ready;window.__seasonTeamQA.ready=true;`;
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),same=url.origin===ORIGIN;
  if(!['GET','HEAD'].includes(request.method())){observed.blocked.push({host:url.hostname,path:url.pathname,method:request.method()});return route.abort('blockedbyclient');}
  if(same&&url.pathname==='/selecao-campeonato.js'){observed.entryRequests++;return route.fulfill({contentType:'text/javascript; charset=utf-8',body:bootstrap});}
  if(url.hostname==='widgets.sofascore.com'){
   // Synthetic UI test only: the separate real-widget suite has zero routes.
   return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="pt-BR"><title>Fixture de widget</title><body><p>Widget sintético para testar apenas o layout do Catimba.</p></body></html>'});
  }
  if(!same){observed.externalAttempted.push({host:url.hostname,path:url.pathname,method:request.method()});if(/firebase|googleapis|gstatic|identitytoolkit|securetoken/.test(url.hostname))observed.productionAuthRequests.push(url.hostname);return route.abort('blockedbyclient');}
  return route.fallback();
 });
 await page.goto('/selecao-campeonato.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__seasonTeamQA?.ready===true);
 return observed;
}
async function snapshot(page){return page.evaluate(()=>({view:window.__seasonTeamPage.getView(),service:window.__seasonTeamQA.snapshot(),legacy:localStorage.getItem('catimba:v2'),unrelated:localStorage.getItem('qa-unrelated-marker')}));}
async function capture(page,info,label){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'synthetic','visuals');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,info.project.name+'-'+label+'.png');await page.screenshot({path:file,fullPage:false,animations:'disabled'});await info.attach(label,{path:file,contentType:'image/png'});}
async function attach(info,label,value){await info.attach(label+'.json',{body:Buffer.from(JSON.stringify(value,null,2)),contentType:'application/json'});}
async function geometry(page){return page.evaluate(()=>({viewport:{width:innerWidth,height:innerHeight},scrollWidth:document.documentElement.scrollWidth,focused:document.activeElement?.getAttribute('data-season-name')??document.activeElement?.id??null,pitches:[...document.querySelectorAll('[data-season-pitch]')].map(element=>{const box=element.getBoundingClientRect();return{x:box.x,y:box.y,width:box.width,height:box.height,scrollWidth:element.scrollWidth};})}));}
module.exports={install,snapshot,capture,attach,geometry,ORIGIN};
