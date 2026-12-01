'use strict';
// Cloud runner only. Real portal/candidate/bootstrap/bridge/core/UI; synthetic
// session/provider, no SDK, credentials, real accounts or external requests.
const {test,expect}=require('@playwright/test');
const h=require('./app-shared-picks.browser-harness.cjs');
const EXPECTED_CANDIDATE_SHA256='2df53b2a4cad9eb6e02ee25b99a9e7c91fb5fbc31b64c4220d2cb25ff890f99d';
const EXPERIENCE='#real-experience-panel';
const status=page=>page.locator(EXPERIENCE+' .shared-picks__status');
const localButton=page=>page.locator(EXPERIENCE).getByRole('button',{name:'Usar palpites locais deste navegador',exact:true});
const sharedButton=page=>page.locator(EXPERIENCE).getByRole('button',{name:'Palpites compartilhados',exact:true});

async function open(page,context,{includeGuest=false}={}){
 expect(h.CANDIDATE_SHA256).toBe(EXPECTED_CANDIDATE_SHA256);
 const run=await h.installTransport(context,page,{includeGuest});
 run.initial=await h.bootCandidate(page);
 await expect(page.locator('body')).toHaveAttribute('data-site-section','picks');
 await expect(page.locator('#games article')).toHaveCount(10);
 await expect(h.score(page)).toHaveValue('77');
 if(includeGuest)await expect(h.score(page,'guest-qa-local')).toHaveValue('66');
 expect(run.initial.before).toEqual(run.fixture.entries);
 return run;
}
async function mount(page,{deferred=false,storageMode='local'}={}){
 await page.addStyleTag({url:'/qa/shared-picks-development/ui/shared-picks-ui.css'});
 return page.evaluate(async({deferred,storageMode})=>{
  const {mountIsolatedSharedQA}=await import('/qa/shared-picks-development/ui/cloud-harness.js?factory=1');
  const {mountSharedPicksExperience}=await import('/qa/shared-picks-development/ui/shared-picks-bootstrap.js');
  const app=globalThis.__candidateQA.app,hooks=globalThis.__candidateQA.hooks;
  const fixtures=hooks.getCanonicalFixtures({competition:'brasileirao',season:'2026'});
  const runtime=await mountIsolatedSharedQA({appHooks:hooks,fixtures,runtimeOnly:true});
  if(runtime.bridge!==null)throw Error('runtimeOnly must not create another bridge or policy');
  const container=document.createElement('div');container.id='real-experience-panel';document.getElementById('predictions-section').prepend(container);
  let resolveService;const serviceReady=new Promise(resolve=>{resolveService=resolve;});
  const qa={runtime,loads:0,resolveService:()=>resolveService({session:runtime.session,provider:runtime.provider})};
  const storage=storageMode==='memory'?null:storageMode==='quota'?{getItem:key=>localStorage.getItem(key),setItem(){throw Error('Synthetic quota failure');}}:localStorage;
  const experience=mountSharedPicksExperience(container,{app,roomId:'qa-shared',fixtureIds:runtime.fixtureIds,storage,
   loadService(){qa.loads++;return deferred?serviceReady:{session:runtime.session,provider:runtime.provider};}});
  qa.experience=experience;qa.ready=experience.ready;globalThis.__experienceQA=qa;
  const input=document.querySelector('#games input[data-match-id="brasileirao:2026:cbf:371"][data-participant-id="carlinhos"][data-score-index="0"]');
  return{view:experience.getView(),loads:qa.loads,placeholder:{hidden:input.hidden,disabled:input.disabled,value:input.value},backupStatus:hooks.getBackupStatus(),storageMode};
 },{deferred,storageMode});
}
async function ready(page){await expect.poll(()=>page.evaluate(()=>globalThis.__experienceQA.experience.getView().phase)).toBe('ready');}
async function verify(page,person='carlinhos'){
 await page.evaluate(person=>globalThis.__experienceQA.runtime.auth('ready',person),person);
 await expect(h.score(page,person)).toBeVisible();await expect(h.score(page,person)).toBeEnabled();
}
async function pair(page,values,person='carlinhos'){
 await h.score(page,person).fill(String(values[0]));await h.score(page,person,1).fill(String(values[1]));await h.score(page,person,1).press('Tab');
}
async function preserve(page,run){const current=await h.inspect(page);expect(current.localEntries).toEqual(run.initial.before);expect(current.localState).toEqual(run.initial.localState);return current;}
function transportHealthy(run){expect(run.transport.appRequests).toEqual([h.APP_URL]);expect(run.transport.assetErrors).toEqual([]);expect(run.transport.pageErrors).toEqual([]);}
async function atExperience(page,info,label){await page.locator(EXPERIENCE).evaluate(node=>node.scrollIntoView({block:'start'}));await h.screenshot(page,info,label);}
async function layout(page,width){
 await page.setViewportSize({width,height:width===1280?900:844});
 const measured=await page.locator(EXPERIENCE).evaluate(root=>({width:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
  controls:[...root.querySelectorAll('.shared-picks-experience__modes button')].map(node=>{const box=node.getBoundingClientRect();return{text:node.textContent,left:box.left,right:box.right,top:box.top,width:box.width,height:box.height,scroll:node.scrollWidth,client:node.clientWidth};})}));
 expect(measured.scroll,`Document overflow at${width}`).toBeLessThanOrEqual(measured.client+1);
 for(const button of measured.controls){expect(button.left).toBeGreaterThanOrEqual(-1);expect(button.right).toBeLessThanOrEqual(measured.client+1);expect(button.height).toBeGreaterThanOrEqual(44);expect(button.width).toBeGreaterThanOrEqual(44);expect(button.scroll).toBeLessThanOrEqual(button.client+1);}
 if(width===390)expect(Math.abs(measured.controls[0].top-measured.controls[1].top),'The compact mode controls fit one row at390px').toBeLessThanOrEqual(1);
 return measured;
}

test('real experience placeholder exits locally before loader resolves then saves explicitly and restores every local guest',async({page,context,browser},info)=>{
 const run=await open(page,context,{includeGuest:true});
 try{
  const immediate=await mount(page,{deferred:true});
  expect(immediate.loads).toBe(0);expect(immediate.placeholder).toEqual({hidden:true,disabled:true,value:''});expect(immediate.backupStatus).toEqual({sharedAuthoringUnsupported:true});
  await expect.poll(()=>page.evaluate(()=>globalThis.__experienceQA.loads)).toBe(1);
  await localButton(page).click();await expect(h.score(page)).toHaveValue('77');await expect(h.score(page,'guest-qa-local')).toHaveValue('66');
  const firstEpoch=await page.evaluate(()=>globalThis.__experienceQA.experience.getView().epoch);
  await page.evaluate(async()=>{globalThis.__experienceQA.resolveService();await globalThis.__experienceQA.ready;});
  expect(await page.evaluate(()=>globalThis.__experienceQA.experience.getView().mode)).toBe('local');
  await expect(page.locator(EXPERIENCE+' .shared-picks')).toHaveCount(0);
  await sharedButton(page).click();await ready(page);
  expect(await page.evaluate(()=>globalThis.__experienceQA.experience.getView().epoch)).toBeGreaterThan(firstEpoch);
  await page.locator(EXPERIENCE).getByRole('button',{name:'Entrar com Google',exact:true}).click();
  await expect(h.score(page)).toBeVisible();await expect(h.score(page)).toBeEnabled();await expect(h.score(page)).toHaveValue('');
  expect(await page.evaluate(()=>globalThis.__experienceQA.runtime.signInPrepared)).toBe(true);
  await expect(h.score(page,'tiba')).toBeHidden();await expect(h.score(page,'tiba')).toBeDisabled();
  await pair(page,[0,2]);expect(await page.evaluate(()=>globalThis.__experienceQA.runtime.calls.length)).toBe(0);
  await page.locator(EXPERIENCE).getByRole('button',{name:'Salvar meus palpites',exact:true}).click();
  await expect(status(page)).toHaveAttribute('data-state','confirmed');
  const sent=await page.evaluate(()=>globalThis.__experienceQA.runtime.calls);
  expect(sent).toHaveLength(1);expect(sent[0].patches.map(row=>({matchId:row.matchId,score:row.score}))).toEqual([{matchId:h.GAME_ID,score:[0,2]}]);
  const layouts=[];
  for(const width of[390,1280,320,180]){layouts.push(await layout(page,width));await atExperience(page,info,`experience-confirmed-${width}`);}
  await page.setViewportSize({width:390,height:844});
  await page.locator('#central-navigation details > summary').click();await page.locator('#competition').selectOption('copa-brasil');
  await expect(page.locator('#round')).toHaveValue('final');await expect(page.locator('#games article')).toHaveCount(1);
  const finalId='copa-brasil:2026:final:gremio-palmeiras';await expect(h.score(page,'guest-qa-local',0,finalId)).toHaveCount(0);
  await localButton(page).click();
  await expect(h.score(page,'guest-qa-local',0,finalId)).toBeVisible();await expect(h.score(page,'guest-qa-local',0,finalId)).toBeEnabled();
  await expect(page.locator('#games input')).toHaveCount(6);
  await expect(page.locator(EXPERIENCE+' .shared-picks-experience__status')).toContainText('sem envio');
  await preserve(page,run);transportHealthy(run);
  expect(await page.evaluate(()=>globalThis.__experienceQA.loads)).toBe(1);
  await atExperience(page,info,'experience-local-guest-final-390');
  await h.attachEvidence(info,run.transport,{browserVersion:browser.version(),integration:'Real experience/bootstrap/app/hooks/core/UI; synthetic Auth/provider.',immediate,layouts,sent,guestRestored:true,authorDataPreserved:true});
 }catch(error){await h.attachEvidence(info,run.transport,{failed:true,error:error.message,experience:await page.evaluate(()=>globalThis.__experienceQA?.experience.getView()).catch(()=>null)});throw error;}
});

test('real experience retains memory and quota drafts across identities and retries an old pending envelope only explicitly',async({browser},info)=>{
 for(const storageMode of['quota','memory']){
  const context=await browser.newContext({baseURL:h.ORIGIN,viewport:{width:390,height:844},locale:'pt-BR',timezoneId:'Europe/Lisbon'}),page=await context.newPage();
  await context.tracing.start({screenshots:true,snapshots:true,sources:true});let failed=false;
  let run;
  try{
   run=await open(page,context);
   await mount(page,{storageMode});await ready(page);await verify(page);
   await pair(page,[7,2]);await expect(status(page)).not.toHaveAttribute('data-state','confirmed');
   await expect(page.locator(EXPERIENCE+' .shared-picks__local')).toContainText('ainda não foi confirmada');
   await verify(page,'tiba');await expect(h.score(page,'tiba')).toHaveValue('');await expect(h.score(page,'carlinhos')).toBeHidden();
   await localButton(page).click();await expect(h.score(page)).toHaveValue('77');
   await page.evaluate(()=>globalThis.__experienceQA.runtime.auth('checking'));
   await sharedButton(page).click();await ready(page);await expect(h.score(page)).toBeHidden();
   await expect(page.locator(EXPERIENCE+' .shared-picks__private')).toBeHidden();
   await verify(page);await expect(h.score(page)).toHaveValue('7');await expect(h.score(page,'carlinhos',1)).toHaveValue('2');
   expect(await page.evaluate(()=>globalThis.__experienceQA.runtime.calls.length)).toBe(0);
   expect(await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('catimba:shared-picks:drafts:v1:')))).toEqual([]);
   await page.evaluate(()=>globalThis.__experienceQA.runtime.hold());
   await page.locator(EXPERIENCE).getByRole('button',{name:'Salvar meus palpites',exact:true}).click();
   await expect.poll(()=>page.evaluate(()=>globalThis.__experienceQA.runtime.calls.length)).toBe(1);
   const original=await page.evaluate(()=>globalThis.__experienceQA.runtime.calls[0]);
   await expect(status(page)).not.toHaveAttribute('data-state','confirmed');
   await localButton(page).click();await sharedButton(page).click();await ready(page);
   await expect(h.score(page)).toHaveValue('7');await expect(status(page)).not.toHaveAttribute('data-state','confirmed');
   expect(await page.evaluate(()=>globalThis.__experienceQA.runtime.calls.length)).toBe(1);
   await atExperience(page,info,`experience-${storageMode}-old-pending-390`);
   await page.evaluate(()=>globalThis.__experienceQA.runtime.release());
   const retry=page.locator(EXPERIENCE).getByRole('button',{name:'Conferir envio',exact:true});
   await expect(retry).toBeVisible();await expect(retry).toBeEnabled();
   await expect(status(page)).not.toHaveAttribute('data-state','confirmed');
   expect(await page.evaluate(()=>globalThis.__experienceQA.runtime.calls.length)).toBe(1);
   await retry.click();await expect(status(page)).toContainText('Envio anterior confirmado');
   await expect(status(page)).not.toHaveAttribute('data-state','confirmed');
   const calls=await page.evaluate(()=>globalThis.__experienceQA.runtime.calls);
   expect(calls).toHaveLength(2);expect(calls[1]).toEqual(original);
   const records=await page.evaluate(()=>globalThis.__experienceQA.runtime.records);
   expect(records).toHaveLength(1);expect(records[0]).toMatchObject({participantId:'carlinhos',matchId:h.GAME_ID,score:[7,2],revision:1});
   await layout(page,390);await atExperience(page,info,`experience-${storageMode}-recovered-390`);
   await layout(page,1280);await atExperience(page,info,`experience-${storageMode}-recovered-1280`);
   await preserve(page,run);transportHealthy(run);
   const publicView=await page.evaluate(()=>globalThis.__experienceQA.experience.getView());
   expect(Object.keys(publicView)).toEqual(['mode','phase','epoch','reason','hasIntegration','destroyed']);
   await h.attachEvidence(info,run.transport,{browserVersion:browser.version(),integration:'Real experience/bootstrap/app/core/UI with synthetic Auth/provider.',storageMode,calls,records,publicView,authorDataPreserved:true,retryWasExplicit:true});
  }catch(error){failed=true;await h.attachEvidence(info,run?.transport||{},{failed:true,error:error.message,storageMode,experience:await page.evaluate(()=>globalThis.__experienceQA?.experience.getView()).catch(()=>null)});throw error;}
  finally{if(failed){const filename=info.outputPath(`experience-${storageMode}-trace.zip`);await context.tracing.stop({path:filename});await info.attach(`experience-${storageMode}-trace`,{path:filename,contentType:'application/zip'});}else await context.tracing.stop();await context.close();}
 }
});
