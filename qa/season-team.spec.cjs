'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit source required.');
require(path.join(process.env.CATIMBA_SOURCE_DIR,'qa/remote-only.cjs'))();
const {test,expect}=require('@playwright/test');
const h=require('./season-team-harness.cjs');
const f=require('./season-team-fixtures.cjs');
const name=(page,index)=>page.locator(`[data-season-name="${index}"]`);
const club=(page,index)=>page.locator(`[data-season-club="${index}"]`);
const save=page=>page.locator('[data-season-save]');
async function selections(page){await page.locator('[data-season-panel-tab="selections"]').click();}
async function login(page,person='carlinhos'){
 if(person==='carlinhos'){await expect(page.locator('#season-account-button')).toHaveText('Entrar com Google');await page.locator('#season-account-button').click();}
 else await page.evaluate(person=>window.__seasonTeamQA.setIdentity(person),person);
 await expect.poll(()=>page.evaluate(()=>window.__seasonTeamPage.getView().participantId)).toBe(person);
 await selections(page);await expect(name(page,0)).toBeVisible();
}
async function preserved(page,observed){
 const snapshot=await h.snapshot(page);expect(snapshot.legacy).toBe('synthetic-legacy-picks-preserve');expect(snapshot.unrelated).toBe('preserve');
 expect(observed.productionAuthRequests).toEqual([]);expect(observed.externalAttempted).toEqual([]);expect(observed.blocked).toEqual([]);expect(observed.pageErrors).toEqual([]);expect(observed.consoleErrors).toEqual([]);expect(observed.entryRequests).toBe(1);return snapshot;
}
async function layout(page,info,label){
 const evidence=[];
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});await page.locator('[data-season-pitch]').scrollIntoViewIfNeeded();
  const geometry=await h.geometry(page);evidence.push(geometry);expect(geometry.scrollWidth).toBeLessThanOrEqual(width);
  expect(geometry.pitches).toHaveLength(1);expect(geometry.pitches[0].width).toBeGreaterThan(200);expect(geometry.pitches[0].x).toBeGreaterThanOrEqual(0);expect(geometry.pitches[0].x+geometry.pitches[0].width).toBeLessThanOrEqual(width+1);
  await h.capture(page,info,label+'-'+width);
 }
 await h.attach(info,label+'-geometry',evidence);
}

test('Visitante lê as duas seleções publicadas, sem editor ou escrita',async({context,page},info)=>{
 const observed=await h.install(context,page);
 await expect(page.locator('h1')).toHaveText('Seleção do campeonato');
 await page.keyboard.press('Tab');await expect(page.locator('.season-skip')).toBeFocused();await page.keyboard.press('Enter');await expect(page.locator('#season-main')).toBeFocused();
 await page.locator('[data-season-panel-tab="rankings"]').focus();await page.keyboard.press('ArrowRight');await expect(page.locator('[data-season-panel-tab="selections"]')).toBeFocused();
 await expect(page.locator('[data-season-panel-tab="selections"]')).toHaveAttribute('aria-selected','true');
 await expect(page.locator('[data-season-name]:visible')).toHaveCount(0);await expect(save(page)).toBeHidden();
 await expect(page.locator('[data-season-pitch] .season-player__name')).toHaveCount(11);await expect(page.locator('[data-season-pitch]')).toContainText('Carlos QA Goleiro');
 await expect(page.locator('[data-season-pitch] button')).toHaveCount(0);
 await page.locator('[data-team-person="tiba"]').click();await expect(page.locator('[data-season-pitch]')).toContainText('Tiba QA Goleiro');await expect(name(page,0)).toBeHidden();
 await layout(page,info,'guest-tiba');
 const snapshot=await preserved(page,observed);expect(snapshot.service.saveCalls).toEqual([]);expect(snapshot.view.canEdit).toBe(false);await h.attach(info,'guest-state',snapshot);
});

test('Coluna própria: onze nomes, formação, falha conservada e confirmação por ACK',async({context,page},info)=>{
 const records={carlinhos:null,tiba:f.record('tiba','Tiba QA')},observed=await h.install(context,page,{records});
 await login(page);await expect(page.locator('[data-season-name]:visible')).toHaveCount(11);await expect(save(page)).toBeDisabled();
 for(let index=0;index<10;index++){await name(page,index).fill('Escolha Carlos QA '+(index+1));await club(page,index).fill('Clube QA '+(index+1));}
 await save(page).click();await expect(page.locator('[data-season-status]')).toContainText('Preencha os onze nomes');expect((await h.snapshot(page)).service.saveCalls).toEqual([]);
 await name(page,10).fill('Escolha Carlos QA 11');await club(page,10).fill('Clube QA 11');await page.locator('[data-season-formation]').selectOption('4-4-2');
 await expect(page.locator('[data-season-pitch] .season-player__name')).toHaveCount(11);
 await page.evaluate(()=>window.__seasonTeamQA.setSaveMode('failure'));await save(page).click();
 await expect(page.locator('[data-season-status]')).toHaveAttribute('data-save-state','pending');await expect(save(page)).toHaveText('Conferir e tentar salvar');
 await expect(page.locator('[data-season-status]')).not.toContainText('salva online para todos');await expect(name(page,0)).toBeDisabled();await h.capture(page,info,'own-failure-pending-390');
 const pending=await h.snapshot(page);expect(pending.service.records.carlinhos).toBeNull();expect(pending.service.saveCalls).toHaveLength(1);
 await page.evaluate(()=>window.__seasonTeamQA.setSaveMode('success'));await save(page).click();
 await expect(page.locator('[data-season-status]')).toHaveAttribute('data-save-state','saved');await expect(page.locator('[data-season-status]')).toContainText('salva online para todos');await expect(save(page)).toBeDisabled();
 const saved=await h.snapshot(page);expect(saved.service.saveCalls).toHaveLength(2);expect(saved.service.saveCalls[1]).toEqual(saved.service.saveCalls[0]);
 expect(saved.service.records.carlinhos).toMatchObject({participantId:'carlinhos',formation:'4-4-2',revision:1,players:Array.from({length:11},(_,index)=>({name:'Escolha Carlos QA '+(index+1),club:'Clube QA '+(index+1)}))});
 expect(saved.service.records.tiba).toEqual(records.tiba);expect(saved.view).toMatchObject({participantId:'carlinhos',pending:false,busy:false,dirty:false,canEdit:true});
 await layout(page,info,'own-ack');
 await page.locator('[data-team-person="tiba"]').click();await expect(name(page,0)).toBeHidden();await expect(save(page)).toBeHidden();await expect(page.locator('[data-season-pitch]')).toContainText('Tiba QA Goleiro');
 await preserved(page,observed);await h.attach(info,'own-ack-state',saved);
});

test('Troca de conta bloqueia rascunho anterior e ACK tardio não troca o editor; teclado e resize',async({context,page},info)=>{
 const observed=await h.install(context,page);await login(page);
 await name(page,0).fill('Escolha enviada Carlos QA');await page.evaluate(()=>window.__seasonTeamQA.setSaveMode('held'));await save(page).click();await expect(page.locator('[data-season-status]')).toHaveAttribute('data-save-state','saving');
 await page.evaluate(()=>window.__seasonTeamQA.checking());await expect(page.locator('[data-season-name]:visible')).toHaveCount(0);await expect(save(page)).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>window.__seasonTeamPage.getView().participantId)).toBe('');
 await page.evaluate(()=>window.__seasonTeamQA.finishIdentity('tiba'));await expect(name(page,0)).toHaveValue('Tiba QA Goleiro');await expect(name(page,0)).toBeEnabled();
 await page.evaluate(()=>window.__seasonTeamQA.releaseSave());await expect(name(page,0)).toHaveValue('Tiba QA Goleiro');await expect.poll(()=>page.evaluate(()=>window.__seasonTeamPage.getView().participantId)).toBe('tiba');
 await expect(page.locator('[data-season-status]')).not.toContainText('Seleção salva online para todos');
 await page.locator('[data-season-formation]').selectOption('3-5-2');await name(page,0).fill('Escolha própria Tiba QA');
 await page.getByRole('button',{name:/^Editar Goleiro:/}).focus();await page.keyboard.press('Enter');await expect(name(page,0)).toBeFocused();
 await page.keyboard.press('ControlOrMeta+A');await page.keyboard.type('Escolha Tiba teclado QA');await expect(name(page,0)).toHaveValue('Escolha Tiba teclado QA');
 for(let index=1;index<11;index++)await expect(name(page,index)).toHaveValue('Tiba QA '+f.ROLE_NAMES[index]);
 await layout(page,info,'auth-switch-keyboard');
 await expect(name(page,0)).toHaveValue('Escolha Tiba teclado QA');
 const snapshot=await preserved(page,observed);expect(snapshot.view).toMatchObject({participantId:'tiba',viewedParticipant:'tiba',dirty:true,canEdit:true,pending:false,busy:false});expect(snapshot.service.saveCalls).toHaveLength(1);expect(snapshot.service.saveCalls[0].identity.participantId).toBe('carlinhos');expect(snapshot.service.records.tiba.revision).toBe(1);await h.attach(info,'auth-switch-state',snapshot);
});
