'use strict';
const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const URL='/qa/shared-picks-development/ui/cloud-harness.html';
async function open(page){
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.context().route('**/*',route=>new globalThis.URL(route.request().url()).origin==='http://127.0.0.1:8765'?route.continue():route.abort('blockedbyclient'));
 await page.goto(URL);await expect.poll(()=>page.evaluate(()=>window.qa?.ready===true)).toBe(true);return errors;
}
const own=(page,person='carlinhos')=>page.locator(`.qa-person[data-participant="${person}"] input`);
async function login(page,person='carlinhos'){await page.evaluate(person=>window.qa.auth('ready',person),person);await expect(own(page,person).first()).toBeEnabled();}
async function pair(page,index=0,score=['0','2'],person='carlinhos'){
 const inputs=own(page,person);await inputs.nth(index*2).fill(score[0]);await inputs.nth(index*2).press('Tab');await inputs.nth(index*2+1).fill(score[1]);await inputs.nth(index*2+1).press('Tab');
}
async function fillRound(page){for(let i=0;i<10;i++)await pair(page,i,[String(i%4),'0']);}
const status=page=>page.locator('.shared-picks__status');
async function shot(page,info,label){const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});await page.screenshot({path:path.join(dir,`${info.project.name}-shared-${label}.png`),fullPage:true});}
async function noOverflow(page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);}

test('Google button prepares before gesture and exposes only the verified participant',async({page},info)=>{
 const errors=await open(page);await expect(own(page).first()).toBeDisabled();await page.getByRole('button',{name:'Entrar com Google',exact:true}).click();await expect(own(page).first()).toBeEnabled();expect(await page.evaluate(()=>qa.signInPrepared)).toBe(true);await expect(own(page,'tiba').first()).toBeDisabled();await pair(page);await expect(status(page)).toContainText('aguarda');expect(await page.evaluate(()=>qa.calls.length)).toBe(0);await expect(page.locator('.qa-person[data-participant="carlinhos"] output').first()).toHaveText('Sem palpite confirmado');expect((await page.locator('.shared-picks').boundingBox()).height).toBeLessThanOrEqual(560);await shot(page,info,'own-draft-390');expect(errors).toEqual([]);
});

test('one click saves ten original drafts as4+4+2 and shows success only after every ACK',async({page},info)=>{
 const errors=await open(page);await login(page);await fillRound(page);await page.evaluate(()=>qa.holdAt(2));await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect.poll(()=>page.evaluate(()=>qa.calls.length)).toBe(2);await expect(page.locator('.shared-picks__progress')).toContainText('4 de 10');await expect(status(page)).not.toHaveAttribute('data-state','confirmed');await shot(page,info,'progress-390');await page.evaluate(()=>qa.release());await expect(status(page)).toHaveAttribute('data-state','confirmed');expect(await page.evaluate(()=>qa.calls.map(row=>row.patches.length))).toEqual([4,4,2]);expect(await page.evaluate(()=>qa.records.length)).toBe(10);await shot(page,info,'confirmed-390');expect(errors).toEqual([]);
});

test('lost third ACK retries exactly the final two and never republishes confirmed batches',async({page},info)=>{
 const errors=await open(page);await login(page);await fillRound(page);await page.evaluate(()=>qa.loseAckAt(3));await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(page.getByRole('button',{name:'Conferir envio',exact:true})).toBeEnabled();await expect(status(page)).not.toHaveAttribute('data-state','confirmed');await shot(page,info,'uncertain-390');await page.getByRole('button',{name:'Conferir envio',exact:true}).click();await expect(status(page)).toHaveAttribute('data-state','confirmed');const calls=await page.evaluate(()=>qa.calls);expect(calls.map(row=>row.patches.length)).toEqual([4,4,2,2]);expect(calls[3]).toEqual(calls[2]);expect(await page.evaluate(()=>qa.records.every(row=>row.revision===1))).toBe(true);expect(errors).toEqual([]);
});

test('Auth checking immediately hides drafts and late ACK never belongs to the next account',async({page},info)=>{
 const errors=await open(page);await login(page);await pair(page,0,['7','2']);await page.evaluate(()=>qa.hold());await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect.poll(()=>page.evaluate(()=>qa.calls.length)).toBe(1);await page.evaluate(()=>qa.auth('checking'));await expect(own(page).first()).toBeDisabled();await expect(own(page).first()).toHaveValue('');await expect(page.locator('.shared-picks__private')).toBeHidden();await page.evaluate(()=>{qa.auth('ready','tiba');qa.release();});await expect(own(page,'tiba').first()).toBeEnabled();await expect(own(page).first()).toBeDisabled();await expect(status(page)).not.toHaveAttribute('data-state','confirmed');await shot(page,info,'account-tiba-390');expect(await page.evaluate(()=>qa.bridge.getView().auth.identity.participantId)).toBe('tiba');expect(errors).toEqual([]);
});

test('partial score remains local and prevents every remote write',async({page})=>{
 const errors=await open(page);await login(page);await pair(page,0,['0','']);await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(status(page)).toContainText('Complete os dois lados');expect(await page.evaluate(()=>qa.calls.length)).toBe(0);await pair(page,0,['0','0']);await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(status(page)).toHaveAttribute('data-state','confirmed');expect(await page.evaluate(()=>qa.records[0].score)).toEqual([0,0]);expect(errors).toEqual([]);
});

test('remote conflict requires an explicit choice and does not auto publish it',async({page},info)=>{
 const errors=await open(page);await login(page);await pair(page,0,['1','0']);await page.evaluate(()=>qa.remote('carlinhos',0,[3,2]));await expect(page.getByRole('heading',{name:'Confira os palpites em conflito'})).toBeVisible();await expect(page.getByRole('button',{name:'Salvar meus palpites',exact:true})).toBeDisabled();await shot(page,info,'conflict-390');await page.getByRole('button',{name:'Manter meu palpite',exact:true}).click();await expect(page.getByRole('button',{name:'Salvar meus palpites',exact:true})).toBeEnabled();expect(await page.evaluate(()=>qa.calls.length)).toBe(0);await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(status(page)).toHaveAttribute('data-state','confirmed');expect(await page.evaluate(()=>qa.records[0].score)).toEqual([1,0]);expect(errors).toEqual([]);
});

test('round switch saves only visible IDs, preserves the other drafts and changes epoch on A to B to A',async({page})=>{
 const errors=await open(page);await login(page);await pair(page,0,['4','0']);const first=await page.evaluate(()=>qa.bridge.getView().selection.token);await page.evaluate(()=>qa.chooseRound('37'));await pair(page,0,['2','0']);await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect.poll(()=>page.evaluate(()=>qa.records.length)).toBe(1);expect(await page.evaluate(()=>qa.calls[0].patches[0].matchId)).toBe('brasileirao:2026:cbf:901011');await expect(status(page)).not.toHaveAttribute('data-state','confirmed');await page.evaluate(()=>qa.chooseRound('38'));await expect(own(page).first()).toHaveValue('4');expect(await page.evaluate(()=>qa.bridge.getView().selection.token)).not.toBe(first);expect(errors).toEqual([]);
});

test('an unprovisioned empty round cannot edit or send any fixture',async({page})=>{
 const errors=await open(page);await login(page);await pair(page,0,['1','0']);await page.evaluate(()=>qa.chooseRound('999'));await expect(page.locator('.qa-game')).toHaveCount(0);expect(await page.evaluate(()=>qa.bridge.getView().presentation.canEdit)).toBe(false);const save=page.locator('.shared-picks__actions button').first();await expect(save).toBeDisabled();await expect(save).toBeHidden();await expect(status(page)).toContainText('Esta rodada ainda não está disponível');await save.evaluate(node=>{node.disabled=false;node.dispatchEvent(new MouseEvent('click',{bubbles:true}));});expect(await page.evaluate(()=>qa.calls.length)).toBe(0);await page.evaluate(()=>qa.chooseRound('38'));await expect(own(page).first()).toHaveValue('1');expect(errors).toEqual([]);
});

test('reload restores a pending envelope; recovery does not invent an original round success',async({page},info)=>{
 const errors=await open(page);await login(page);await pair(page,0,['0','2']);await page.evaluate(()=>qa.loseAckAt(1));await page.getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(page.getByRole('button',{name:'Conferir envio',exact:true})).toBeEnabled();const request=await page.evaluate(()=>qa.calls[0]);await page.reload();await expect.poll(()=>page.evaluate(()=>qa?.ready)).toBe(true);await login(page);await page.getByRole('button',{name:'Conferir envio',exact:true}).click();await expect(status(page)).toContainText('Envio anterior confirmado');expect(await page.evaluate(()=>qa.calls[0])).toEqual(request);await expect(status(page)).not.toHaveAttribute('data-state','confirmed');await shot(page,info,'recovered-390');expect(errors).toEqual([]);
});

for(const width of [180,320,390,1280])test(`responsive layout${width} follows theme tokens without horizontal overflow`,async({page},info)=>{
 await page.setViewportSize({width,height:844});const errors=await open(page);await login(page);await pair(page);await noOverflow(page);await page.evaluate(()=>{document.documentElement.style.setProperty('--catimba-surface','#fbfdff');document.documentElement.style.setProperty('--catimba-text','#18202a');document.documentElement.style.setProperty('--catimba-action','#203044');});expect(await page.locator('.shared-picks').evaluate(node=>getComputedStyle(node).backgroundColor)).toBe('rgb(251, 253, 255)');expect(await page.locator('.shared-picks').evaluate(node=>getComputedStyle(node).color)).toBe('rgb(24, 32, 42)');await noOverflow(page);await page.evaluate(()=>qa.remote('carlinhos',0,[3,2]));await expect(page.getByRole('heading',{name:'Confira os palpites em conflito'})).toBeVisible();await noOverflow(page);for(const box of await page.locator('.shared-picks button:visible').evaluateAll(nodes=>nodes.map(node=>({height:node.getBoundingClientRect().height,scroll:node.scrollWidth,width:node.clientWidth})))){expect(box.height).toBeGreaterThanOrEqual(44);expect(box.scroll).toBeLessThanOrEqual(box.width+1);}await shot(page,info,`conflict-${width}-theme`);expect(errors).toEqual([]);
});
