'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit runtime source is required.');
require(path.join(process.env.CATIMBA_SOURCE_DIR,'qa/remote-only.cjs'))();
const {test,expect}=require('@playwright/test');
const h=require('./integrated-portal-harness.cjs');
const HEADER='#account-access',PANEL='#shared-picks-panel';
const game=index=>`brasileirao:2026:cbf:${371+index}`;
async function open(page,context,options={}){
 const run=await h.install(context,page,options);run.initial=await h.boot(page,run);
 await expect(page.locator('body')).toHaveAttribute('data-picks-mode','shared');
 await expect.poll(()=>page.evaluate(()=>globalThis.__integratedAppQA.hooks.getPublicModeStatus().hasServerSnapshot)).toBe(true);
 return run;
}
async function preserve(page,run){const value=await h.inspect(page,run);expect(value.entries).toEqual(run.data.entries);expect(value.state).toEqual(run.initial.state);return value;}
function healthy(run){expect(run.transport.pageErrors).toEqual([]);expect(run.transport.assetErrors).toEqual([]);expect([...new Set(run.transport.appRequests)]).toEqual([run.appURL]);expect(new Set(run.transport.serviceRequests).size).toBe(1);expect(run.transport.blocked.some(r=>/gstatic\.com\/firebasejs/.test(r.url))).toBe(false);}
async function records(page){return page.evaluate(()=>globalThis.__integratedServiceQA.state.records);}
async function calls(page){return page.evaluate(()=>globalThis.__integratedServiceQA.state.calls);}
async function login(page,person='carlinhos'){
 await page.evaluate(person=>globalThis.__integratedServiceQA.nextSignIn(person),person);
 await page.locator(HEADER).getByRole('button',{name:'Entrar com Google',exact:true}).click();
 await expect(h.score(page,person)).toBeVisible();await expect(h.score(page,person)).toBeEnabled();
 await expect(page.locator(HEADER+' .catimba-shared-account__name')).toHaveText(person==='carlinhos'?'Carlinhos':'Tiba');
}
async function pair(page,values,person='carlinhos',id=h.GAME){for(const[side,value]of values.entries())await h.score(page,person,side,id).fill(value===null?'':String(value));await h.score(page,person,1,id).press('Tab');}
async function editControl(page,id,value){
 const control=page.locator('#'+id);if(!await control.isVisible()){const details=page.locator('.central-navigation-disclosure');if(!await details.evaluate(el=>el.open))await details.locator(':scope>summary').click();}
 await control.selectOption(value);
}
async function evidence(page,info,run,label){const current=await preserve(page,run);healthy(run);await h.attach(info,label,{scope:'Actual portal, app, hooks, core, bridge, presenter and UI; only shared service substituted.',transport:run.transport,serviceSha256:run.serviceSha256,appURL:run.appURL,state:current});}
async function geometry(page){
 const g=await page.evaluate(()=>{
  const rows=[];for(const el of document.querySelectorAll('.portal-header .portal-wordmark a,.portal-header .site-sections-links a')){const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode()){if(!node.textContent.trim())continue;const r=document.createRange();r.selectNodeContents(node);rows.push({text:node.textContent.trim(),lines:new Set([...r.getClientRects()].filter(r=>r.width>0).map(r=>Math.round(r.top))).size});}}
  const controls=[...document.querySelectorAll('.portal-header .portal-wordmark a,.portal-header .portal-search,#account-access button,.portal-header .site-sections-links a')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden').map(el=>{const r=el.getBoundingClientRect();return{text:el.textContent,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,scroll:el.scrollWidth,client:el.clientWidth};});
  return{viewport:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,rows,controls};
 });
 expect(g.scroll).toBeLessThanOrEqual(g.client+1);for(const row of g.rows)expect(row.lines,row.text).toBe(1);
 for(const row of g.controls){expect(row.left,row.text).toBeGreaterThanOrEqual(-1);expect(row.right,row.text).toBeLessThanOrEqual(g.client+1);expect(row.height,row.text).toBeGreaterThanOrEqual(44);expect(row.scroll,row.text).toBeLessThanOrEqual(row.client+1);}
 for(let i=0;i<g.controls.length;i++)for(let j=i+1;j<g.controls.length;j++){const a=g.controls[i],b=g.controls[j],width=Math.min(a.right,b.right)-Math.max(a.left,b.left),height=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);expect(width>1&&height>1,`Header overlap: ${a.text} / ${b.text}`).toBe(false);}
 return g;
}
test.beforeEach(async({browser},info)=>{await h.attach(info,'environment',{browser:info.project.name,version:browser.version(),sourceRef:process.env.CUX_SOURCE_REF,runtimeRef:process.env.CUX_RUNTIME_REF,platform:process.platform,noRealGoogleFirebaseCounter:true});});

test('visitante vê dez palpites Tiba, Carlinhos vazio e nenhuma autoria local ou escrita',async({page,context},info)=>{
 const run=await open(page,context);await expect(page.locator('#games>article')).toHaveCount(10);await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);
 await expect(page.locator(PANEL+' .catimba-shared-editor')).toBeHidden();await expect(page.locator('#guest-form')).toBeHidden();await expect(page.locator('#title-picks')).toBeHidden();
 const carlinhos=page.locator('.prediction-confrontation-card--1'),tiba=page.locator('.prediction-confrontation-card--2');await expect(carlinhos).toContainText('ainda não publicou');await expect(carlinhos.locator('tbody tr')).toHaveCount(0);await expect(tiba).toContainText(/10 palpite/);
 expect(await calls(page)).toHaveLength(0);expect(await page.evaluate(()=>document.body.innerText)).not.toContain('LEGACY_PRIVATE');expect((await records(page)).filter(r=>r.participantId==='tiba')).toHaveLength(10);
 await page.evaluate(()=>scrollTo(0,0));await h.screenshot(page,info,'public-header-390');await h.screenshot(page,info,'public-comparison-390',page.locator('.prediction-confrontation'));await evidence(page,info,run,'public-confirmed-only');
});

test('preparo rejeitado tem retry sem popup e novo clique Google permanece síncrono',async({page,context},info)=>{
 const run=await open(page,context,{prepFailures:1});await expect(page.locator(HEADER)).toContainText('Não foi possível preparar');expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.popupCalls)).toBe(0);
 await page.locator(HEADER).getByRole('button',{name:'Preparar entrada',exact:true}).click();await expect(page.locator(HEADER).getByRole('button',{name:'Entrar com Google',exact:true})).toBeEnabled();expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.popupCalls)).toBe(0);expect(await calls(page)).toHaveLength(0);
 await login(page);const stats=await page.evaluate(()=>globalThis.__integratedServiceQA.stats);expect(stats.prepareCalls).toBeGreaterThanOrEqual(2);expect(stats.popupCalls).toBe(1);expect(stats.popupStacks[0]).toMatch(/requestAuth/);expect(stats.popupStacks[0]).toMatch(/onSignIn/);
 await h.screenshot(page,info,'prepared-google-header-390',page.locator(HEADER));await evidence(page,info,run,'prepared-gesture');
});

test('Google sem vínculo mantém unassigned e oferece Sair sem liberar editor',async({page,context},info)=>{
 const run=await open(page,context,{nextSignIn:'unassigned'});await page.locator(HEADER).getByRole('button',{name:'Entrar com Google',exact:true}).click();await expect(page.locator(HEADER)).toContainText('Sua conta não tem acesso de edição');await expect(page.locator(PANEL+' .catimba-shared-editor')).toBeHidden();await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);expect(await calls(page)).toHaveLength(0);
 await h.screenshot(page,info,'unassigned-390',page.locator(HEADER));await page.locator(HEADER).getByRole('button',{name:'Sair',exact:false}).click();await expect(page.locator(HEADER).getByRole('button',{name:'Entrar com Google',exact:true})).toBeEnabled();expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.signoutCalls)).toBe(1);await evidence(page,info,run,'unassigned-signout');
});

test('conta autorizada edita só os próprios campos e callbacks locais de convidado/final não alteram autoria',async({page,context},info)=>{
 const run=await open(page,context);await login(page);await expect(h.score(page,'tiba')).toBeHidden();await expect(page.locator('#games input[data-participant-id="guest-qa-local"]')).toHaveCount(0);await pair(page,[4,2]);expect(await calls(page)).toHaveLength(0);
 await page.evaluate(()=>{const other=document.querySelector('#games input[data-participant-id="tiba"]');if(other){other.hidden=false;other.disabled=false;other.value='55';other.dispatchEvent(new Event('input',{bubbles:true}));other.dispatchEvent(new Event('change',{bubbles:true}));}const guest=document.getElementById('guest-name');if(guest)guest.value='UNAUTHORIZED_GUEST';document.getElementById('guest-form')?.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));});
 expect(await calls(page)).toHaveLength(0);expect((await records(page)).find(r=>r.participantId==='tiba'&&r.matchId===h.GAME).score).toEqual([0,0]);await editControl(page,'competition','copa-brasil');await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);await expect(page.locator('#title-picks')).toBeHidden();
 await page.evaluate(()=>{const final=document.querySelector('#title-picks input');if(final){final.disabled=false;final.hidden=false;final.value='44';final.dispatchEvent(new Event('input',{bubbles:true}));final.dispatchEvent(new Event('change',{bubbles:true}));}});expect(await calls(page)).toHaveLength(0);await evidence(page,info,run,'owner-only-local-paths-blocked');
});

test('Salvar envia os dez próprios placares em4+4+2 e confirma apenas após ACK',async({page,context},info)=>{
 const run=await open(page,context);await login(page);for(let i=0;i<10;i++)await pair(page,[i%3,(i+1)%2],'carlinhos',game(i));expect(await calls(page)).toHaveLength(0);await page.locator(PANEL).getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(h.status(page)).toHaveAttribute('data-state','confirmed');
 const sent=await calls(page);expect(sent.map(row=>row.patches.length)).toEqual([4,4,2]);expect(sent.every(row=>row.participantId==='carlinhos')).toBe(true);expect(sent.flatMap(row=>row.patches.map(p=>p.matchId))).toEqual(Array.from({length:10},(_,i)=>game(i)));expect(sent[0].patches[0].score[0]).toBe(0);expect((await records(page)).filter(r=>r.participantId==='carlinhos')).toHaveLength(10);
 await h.screenshot(page,info,'save-confirmed-390',page.locator(PANEL));await evidence(page,info,run,'save-four-four-two');
});

test('realtime de outro participante preserva nó, foco, caret e rascunho próprio em digitação',async({page,context},info)=>{
 const run=await open(page,context);await login(page);const input=h.score(page);await input.fill('12');await input.evaluate(el=>{el.focus();el.setSelectionRange(1,1);globalThis.__integratedHeldInput=el;});
 await page.evaluate(id=>globalThis.__integratedServiceQA.remote('tiba',id,[5,4]),h.GAME);await expect.poll(()=>page.evaluate(()=>globalThis.__integratedAppQA.hooks.getPublicModeStatus().hasServerSnapshot)).toBe(true);
 const state=await input.evaluate(el=>({same:el===globalThis.__integratedHeldInput,focused:document.activeElement===el,caret:el.selectionStart,value:el.value}));expect(state).toEqual({same:true,focused:true,caret:1,value:'12'});expect(await calls(page)).toHaveLength(0);await expect(h.status(page)).not.toHaveAttribute('data-state','confirmed');
 const away=h.score(page,'carlinhos',1),returnLink=page.locator('.central-return');
 await expect(away).toBeVisible();await expect(returnLink).toBeVisible();
 const [homeBox,awayBox,returnBox]=await Promise.all([input.boundingBox(),away.boundingBox(),returnLink.boundingBox()]);
 expect(returnBox,'The areas/menu link must retain a real visible rectangle').not.toBeNull();
 for(const [label,box]of [['home',homeBox],['away',awayBox]]){
  expect(box,`The ${label} score input must retain a real visible rectangle`).not.toBeNull();
  const overlapWidth=Math.min(box.x+box.width,returnBox.x+returnBox.width)-Math.max(box.x,returnBox.x);
  const overlapHeight=Math.min(box.y+box.height,returnBox.y+returnBox.height)-Math.max(box.y,returnBox.y);
  expect(overlapWidth>0&&overlapHeight>0,`The areas/menu link must not cover the ${label} score input`).toBe(false);
 }
 const afterGeometry=await input.evaluate(el=>({same:el===globalThis.__integratedHeldInput,focused:document.activeElement===el,caret:el.selectionStart,value:el.value}));expect(afterGeometry).toEqual(state);
 await h.attach(info,'realtime-control-geometry',{home:homeBox,away:awayBox,areasMenu:returnBox});
 await h.screenshot(page,info,'realtime-caret-390');await h.attach(info,'caret',state);await evidence(page,info,run,'realtime-no-remount');
});

test('troca A→B durante ACK pendente mascara privados e não envia os lotes seguintes',async({page,context},info)=>{
 const run=await open(page,context);await login(page);for(let i=0;i<10;i++)await pair(page,[9,8],'carlinhos',game(i));await page.evaluate(()=>globalThis.__integratedServiceQA.holdAckAt(1));await page.locator(PANEL).getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect.poll(async()=> (await calls(page)).length).toBe(1);
 const masked=await page.evaluate(()=>{globalThis.__integratedServiceQA.auth('checking');return{mode:globalThis.__integratedAppQA.hooks.getPublicModeStatus(),editorHidden:document.querySelector('#shared-picks-panel .catimba-shared-editor')?.hidden};});expect(masked.mode.participantId).toBe('');expect(masked.editorHidden).toBe(true);
 await page.evaluate(()=>globalThis.__integratedServiceQA.auth('ready','tiba'));await expect(h.score(page,'tiba')).toBeEnabled();await expect(h.score(page,'tiba')).not.toHaveValue('9');await expect(h.score(page,'carlinhos')).toBeHidden();await page.evaluate(()=>globalThis.__integratedServiceQA.releaseAck());await expect.poll(async()=> (await calls(page)).length).toBe(1);await expect(h.status(page)).not.toHaveAttribute('data-state','confirmed');
 await page.locator(HEADER).getByRole('button',{name:'Sair',exact:false}).click();await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);await h.screenshot(page,info,'switch-pending-public-390');await evidence(page,info,run,'switch-no-next-batch');
});

test('ACK perdido repete exatamente o envelope original sem duplicar placar',async({page,context},info)=>{
 const run=await open(page,context);await login(page);await pair(page,[0,2]);await page.evaluate(()=>globalThis.__integratedServiceQA.loseAckAt(1));await page.locator(PANEL).getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(page.locator(PANEL).getByRole('button',{name:'Conferir envio',exact:true})).toBeEnabled();await expect(h.status(page)).not.toHaveAttribute('data-state','confirmed');const first=(await calls(page))[0];
 await page.locator(PANEL).getByRole('button',{name:'Conferir envio',exact:true}).click();await expect(h.status(page)).toHaveAttribute('data-state','confirmed');const sent=await calls(page);expect(sent).toHaveLength(2);expect(sent[1]).toEqual(first);expect((await records(page)).filter(r=>r.participantId==='carlinhos'&&r.matchId===h.GAME)).toHaveLength(1);await evidence(page,info,run,'lost-ack-exact-retry');
});

test('reload conserva rascunho e pending privado sem reenviar até gesto explícito',async({page,context},info)=>{
 const run=await open(page,context);await login(page);await pair(page,[1,0]);await pair(page,[2,1],'carlinhos',game(1));await page.evaluate(()=>globalThis.__integratedServiceQA.loseAckAt(1));await page.locator(PANEL).getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect(page.locator(PANEL).getByRole('button',{name:'Conferir envio',exact:true})).toBeEnabled();const first=(await calls(page))[0];await pair(page,[7,2],'carlinhos',game(2));
 const before=await h.inspect(page,run);expect(Object.keys(before.drafts)).toHaveLength(1);expect(Object.values(before.drafts)[0]).toContain(first.mutationId);await page.reload({waitUntil:'domcontentloaded'});await h.boot(page,run,null);await expect(h.score(page,'carlinhos',0,game(2))).toHaveValue('7');expect(await calls(page)).toHaveLength(1);
 await page.locator(PANEL).getByRole('button',{name:'Conferir envio',exact:true}).click();await expect(h.status(page)).toContainText('Envio anterior confirmado');const sent=await calls(page);expect(sent).toHaveLength(2);expect(sent[1]).toEqual(first);expect((await records(page)).some(r=>r.participantId==='carlinhos'&&r.matchId===game(2))).toBe(false);await expect(h.score(page,'carlinhos',0,game(2))).toHaveValue('7');await expect(h.status(page)).not.toHaveAttribute('data-state','confirmed');await evidence(page,info,run,'reload-private-pending');
});

test('rodada38 não entra no envio da37 e competição não provisionada permanece readonly',async({page,context},info)=>{
 const run=await open(page,context);await login(page);await pair(page,[9,1]);await editControl(page,'round','37');const id37='brasileirao:2026:cbf:361';await expect(h.score(page,'carlinhos',0,id37)).toBeEnabled();await pair(page,[3,1],'carlinhos',id37);await page.locator(PANEL).getByRole('button',{name:'Salvar meus palpites',exact:true}).click();await expect.poll(async()=> (await calls(page)).length).toBe(1);expect((await calls(page))[0].patches.map(row=>row.matchId)).toEqual([id37]);
 await editControl(page,'round','38');await expect(h.score(page)).toHaveValue('9');await editControl(page,'competition','copa-brasil');await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);await expect(h.status(page)).toContainText(/somente.*Brasileirão 2026|não está disponível/);expect(await calls(page)).toHaveLength(1);await evidence(page,info,run,'scope-round-competition');
});

test('erro de sessão conectada bloqueia edição e permite Sair sem apagar drafts',async({page,context},info)=>{
 const run=await open(page,context);await login(page);await pair(page,[6,3]);await page.evaluate(()=>globalThis.__integratedServiceQA.auth('error'));await expect(page.locator(PANEL+' .catimba-shared-editor')).toBeHidden();await expect(page.locator(HEADER)).toContainText('Não foi possível conferir o acesso');await expect(page.locator(HEADER).getByRole('button',{name:'Sair',exact:false})).toBeEnabled();expect(await calls(page)).toHaveLength(0);
 await page.locator(HEADER).getByRole('button',{name:'Sair',exact:false}).click();await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);const snapshot=await h.inspect(page,run);expect(Object.values(snapshot.drafts)[0]).toContain('6');expect(Object.values(snapshot.drafts)[0]).toContain('3');await evidence(page,info,run,'connected-error-readonly');
});

test('header, comparação pública e editor ficam legíveis em seis larguras e duas paletas',async({page,context},info)=>{
 const run=await open(page,context),measurements=[];
 for(const palette of ['default','alternate']){
  if(palette==='alternate')await page.addStyleTag({content:':root{--catimba-background:#151515;--catimba-surface:#202020;--catimba-surface-alt:#2b2b2b;--catimba-text:#fafafa;--catimba-muted:#ccc;--catimba-border:#888;--catimba-divider:#555;--catimba-action:#fafafa;--catimba-action-text:#111;--catimba-focus:#ffe24a;--catimba-selected:#fafafa;--catimba-selected-text:#111;--catimba-selected-muted:#444}'});
  for(const width of[180,240,320,390,768,1280]){await page.setViewportSize({width,height:900});await page.evaluate(()=>scrollTo(0,0));measurements.push({palette,phase:'public',width,...await geometry(page)});if([180,240,390,1280].includes(width))await h.screenshot(page,info,`${palette}-header-${width}`);if([390,1280].includes(width))await h.screenshot(page,info,`${palette}-comparison-${width}`,page.locator('.prediction-confrontation'));}
  await page.locator('.portal-header .site-sections-links a[data-site-area="news"]').click();await page.setViewportSize({width:320,height:568});await page.evaluate(()=>scrollTo(0,0));const headline=await page.locator('.news-room .news-headline').first().evaluate(el=>({top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom}));expect(headline.top).toBeGreaterThanOrEqual(0);expect(headline.bottom).toBeLessThanOrEqual(568);measurements.push({palette,phase:'news-first-viewport',headline});await page.locator('.portal-header .site-sections-links a[data-site-area="picks"]').click();await login(page);
  for(const width of[180,240,320,390,768,1280]){await page.setViewportSize({width,height:900});measurements.push({palette,phase:'owner',width,...await geometry(page)});if([390,1280].includes(width))await h.screenshot(page,info,`${palette}-editor-${width}`,page.locator(PANEL));}
  await page.locator(HEADER).getByRole('button',{name:'Sair',exact:false}).click();await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);
 }
 await h.attach(info,'geometry-matrix',measurements);await evidence(page,info,run,'responsive-two-palettes');
});

test('diagnóstico de acesso registra somente código sanitizado e mantém edição bloqueada',async({page,context},info)=>{
 const diagnostics=[],captures=[];
 const allowed=[new Set(['[Catimba acesso]']),new Set(['signin','identity-observer','signout']),new Set(['auth/popup-blocked','firestore/permission-denied','unknown']),new Set(['TypeError','Error'])];
 const sensitive=/SYNTHETIC_DIAG_SECRET_|qa-diagnostic-private@example\.test/;
 page.on('console',message=>{
  if(message.type()!=='warning'||!message.text().startsWith('[Catimba acesso]'))return;
  const capture=(async()=>{
   const args=message.args(),types=[],values=[];let leaked=false;
   for(let index=0;index<args.length;index++){
    const type=await args[index].evaluate(value=>typeof value);types.push(type);
    if(type!=='string'){values.push('[non-string withheld]');continue;}
    const value=await args[index].jsonValue();leaked ||= sensitive.test(value);
    values.push(allowed[index]?.has(value)?value:'[unrecognized string withheld]');
   }
   diagnostics.push({count:args.length,types,values,leaked});
  })();captures.push(capture);
 });
 const run=await open(page,context),ownerPanel=page.locator(PANEL+' .catimba-shared-editor');
 async function warning(index,expected){
  await expect.poll(()=>diagnostics.length).toBe(index+1);await Promise.all(captures);
  const observed=diagnostics[index];expect(observed.count).toBe(4);expect(observed.types).toEqual(['string','string','string','string']);expect(observed.values).toEqual(expected);expect(observed.leaked).toBe(false);
  await expect(ownerPanel).toBeHidden();await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);expect(await calls(page)).toHaveLength(0);
  expect(await page.evaluate(()=>/SYNTHETIC_DIAG_SECRET_|qa-diagnostic-private@example\.test/.test(document.body.innerText))).toBe(false);await preserve(page,run);
 }
 expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.popupCalls)).toBe(0);
 await page.evaluate(()=>globalThis.__integratedServiceQA.failNextAccess('signin','sync','known'));
 await page.locator(HEADER).getByRole('button',{name:'Entrar com Google',exact:true}).click();
 await warning(0,['[Catimba acesso]','signin','auth/popup-blocked','TypeError']);
 expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.popupCalls)).toBe(1);
 await page.reload({waitUntil:'domcontentloaded'});await h.boot(page,run,null);await login(page);await pair(page,[4,2]);expect(await calls(page)).toHaveLength(0);
 await page.evaluate(()=>globalThis.__integratedServiceQA.failIdentityObserver('unknown'));
 await warning(1,['[Catimba acesso]','identity-observer','unknown','Error']);
 await expect(page.locator(HEADER).getByRole('button',{name:'Sair',exact:false})).toBeEnabled();
 await page.evaluate(()=>globalThis.__integratedServiceQA.failNextAccess('signout','async','known'));
 await page.locator(HEADER).getByRole('button',{name:'Sair',exact:false}).click();
 await warning(2,['[Catimba acesso]','signout','firestore/permission-denied','TypeError']);
 expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.popupCalls)).toBe(2);
 await page.locator(HEADER).getByRole('button',{name:'Sair',exact:false}).click();await expect(page.locator(HEADER).getByRole('button',{name:'Entrar com Google',exact:true})).toBeEnabled();
 await expect(ownerPanel).toBeHidden();await expect(page.locator('#games input:visible')).toHaveCount(0);expect(await calls(page)).toHaveLength(0);await Promise.all(captures);expect(diagnostics).toHaveLength(3);
 await h.attach(info,'sanitized-access-diagnostics',diagnostics);await h.screenshot(page,info,'diagnostic-readonly-390',page.locator(HEADER));await evidence(page,info,run,'sanitized-access-diagnostics-readonly');
});

test('popup Google aguarda interação humana além do timeout de rede',async({page,context},info)=>{
 const adapterRequests=[];page.on('request',request=>{if(new URL(request.url()).pathname==='/shared-picks/firebase-adapter.js')adapterRequests.push(request.url());});
 const run=await open(page,context),ownerPanel=page.locator(PANEL+' .catimba-shared-editor');
 await expect(ownerPanel).toBeHidden();await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);
 expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.popupCalls)).toBe(0);
 const declared=await page.evaluate(async()=>{
  const manifest=await fetch('/site-version.json',{cache:'no-store'}).then(response=>{if(!response.ok)throw Error('Missing runtime manifest.');return response.json();});
  const revision=manifest.moduleVersions?.['shared-picks/firebase-adapter.js'];
  if(typeof revision!=='string'||!revision)throw Error('The adapter revision must be declared by the real runtime.');
  const url=new URL('/shared-picks/firebase-adapter.js',location.origin);url.searchParams.set('v',revision);
  const {createFirebaseGoogleSession}=await import(url.href);
  if(typeof createFirebaseGoogleSession!=='function')throw Error('The real Google session factory is required.');
  const timeoutMs=100,syntheticUid='qa_popup_human_20261202',syntheticEmail='qa-popup-human@example.test';
  const user={uid:syntheticUid,email:syntheticEmail,emailVerified:true,providerData:[{providerId:'google.com',email:syntheticEmail}]};
  const auth={currentUser:null,authStateReady:()=>Promise.resolve()},db={};
  const stats={prepared:false,popupCalls:0,popupInClick:true,configured:true,bindingReads:0,tokenReads:0,writes:0,openedFences:0,closedFences:0};
  let clickActive=false,popupControl=null,networkControl=null,bindingMode='ready',phase='human',humanCode='not-started',identityConfirmed=false;
  let networkCode='not-started',networkReadStarted=false,networkDurationAtLeastTimeout=false,cancelCode='not-started',cancelError=null,cancelErrorPreserved=false,cancelBindingUntouched=false;
  const snapshot=()=>({exists:()=>true,data:()=>({participantId:'carlinhos',active:true}),metadata:{fromCache:false,hasPendingWrites:false}});
  const forbiddenWrite=()=>{++stats.writes;return Promise.reject(Object.assign(new Error('Synthetic write denied.'),{code:'permission-denied'}));};
  const sdk={
   browserLocalPersistence:Object.freeze({synthetic:true}),
   setPersistence:()=>{stats.prepared=true;return Promise.resolve();},
   GoogleAuthProvider:class{setCustomParameters(value){stats.configured &&= value?.prompt==='select_account'&&Object.keys(value).length===1;}},
   signInWithPopup:(candidateAuth,provider)=>{
    ++stats.popupCalls;stats.popupInClick &&= clickActive;stats.configured &&= candidateAuth===auth&&provider instanceof sdk.GoogleAuthProvider;
    return new Promise((resolve,reject)=>{popupControl={resolve,reject};});
   },
   onIdTokenChanged:(candidateAuth,next)=>{
    stats.configured &&= candidateAuth===auth;++stats.openedFences;let active=true;
    queueMicrotask(()=>{if(active)next(auth.currentUser);});
    return()=>{if(active){active=false;++stats.closedFences;}};
   },
   getIdTokenResult:candidateUser=>{
    ++stats.tokenReads;stats.configured &&= candidateUser===user;
    return Promise.resolve({claims:{sub:syntheticUid,email:syntheticEmail,email_verified:true,firebase:{sign_in_provider:'google.com'}}});
   },
   doc:(candidateDb,collection,email)=>{stats.configured &&= candidateDb===db&&collection==='privateGoogleMembers'&&email===syntheticEmail;return Object.freeze({synthetic:true});},
   getDocFromServer:()=>{
    ++stats.bindingReads;
    if(bindingMode==='pending'){networkReadStarted=true;return new Promise(resolve=>{networkControl=resolve;});}
    return Promise.resolve(snapshot());
   },
   signOut:()=>{auth.currentUser=null;return Promise.resolve();},
   setDoc:forbiddenWrite,updateDoc:forbiddenWrite,deleteDoc:forbiddenWrite,addDoc:forbiddenWrite,runTransaction:forbiddenWrite
  };
  const session=createFirebaseGoogleSession({sdk,auth,db,timeoutMs});
  const button=document.createElement('button');button.id='qa-popup-human-click';button.type='button';button.textContent='Executar popup sintético (QA)';button.disabled=true;
  button.addEventListener('click',()=>{
   const current=phase;if(current==='human')humanCode='pending';else cancelCode='pending';
   clickActive=true;
   const attempt=session.signIn();
   clickActive=false;
   attempt.then(identity=>{
    if(current==='human'){identityConfirmed=identity?.uid===syntheticUid&&identity?.participantId==='carlinhos';humanCode=identityConfirmed?'resolved':'unexpected-identity';}
    else cancelCode='unexpected-resolution';
   },error=>{
    const code=error?.code;
    const safe=['provider-timeout','auth/popup-closed-by-user'].includes(code)?code:'unknown';
    if(current==='human')humanCode=safe;
    else{cancelCode=safe;cancelErrorPreserved=error===cancelError;cancelBindingUntouched=stats.bindingReads===2;}
   });
  });
  document.querySelector('#account-access').append(button);
  globalThis.__popupHumanQA=Object.freeze({
   view:()=>({
    prepared:stats.prepared&&session.getSignInStatus().canSignIn===true,
    popupCode:humanCode,popupCalledInClick:stats.popupInClick,popupAttemptedOnce:stats.popupCalls===1,
    bindingUnread:stats.bindingReads===0,oneBindingRead:stats.bindingReads===1,oneTokenRead:stats.tokenReads===1,
    identityConfirmed,networkCode,networkReadStarted,networkDurationAtLeastTimeout,
    cancelCode,cancelErrorPreserved,cancelBindingUntouched,popupAttemptsExactlyTwo:stats.popupCalls===2,
    noWrites:stats.writes===0,sdkConfigured:stats.configured,fencesClosed:stats.closedFences===stats.openedFences
   }),
   resolveHuman:()=>{if(!popupControl)throw Error('Missing synthetic popup.');auth.currentUser=user;popupControl.resolve({user});},
   beginNetwork:()=>{
    bindingMode='pending';networkCode='pending';const start=performance.now();
    session.getIdentity().then(()=>{networkCode='unexpected-resolution';},error=>{
     networkCode=error?.code==='provider-timeout'?'provider-timeout':'unknown';networkDurationAtLeastTimeout=performance.now()-start>=timeoutMs-1;
    });
   },
   releaseNetwork:()=>{if(networkControl)networkControl(snapshot());bindingMode='ready';},
   beginCancellation:()=>{phase='cancel';auth.currentUser=null;popupControl=null;},
   cancelPopup:()=>{if(!popupControl)throw Error('Missing synthetic popup.');cancelError=Object.assign(new Error('Synthetic user cancellation.'),{code:'auth/popup-closed-by-user'});popupControl.reject(cancelError);},
   cleanup:()=>{button.remove();if(networkControl)networkControl(snapshot());}
  });
  await session.prepareSignIn();button.disabled=!session.getSignInStatus().canSignIn;
  return{manifestRevisionPresent:true,realFactoryImported:true,declaredUrl:url.href};
 });
 expect(declared.manifestRevisionPresent).toBe(true);expect(declared.realFactoryImported).toBe(true);
 const view=()=>page.evaluate(()=>globalThis.__popupHumanQA.view());
 const button=page.locator('#qa-popup-human-click');await expect(button).toBeEnabled();
 expect((await view()).prepared).toBe(true);expect((await view()).bindingUnread).toBe(true);
 await button.click();await page.waitForTimeout(350);
 const waiting=await view();expect(waiting.popupCode).toBe('pending');expect(waiting.popupCalledInClick).toBe(true);expect(waiting.popupAttemptedOnce).toBe(true);expect(waiting.bindingUnread).toBe(true);expect(waiting.identityConfirmed).toBe(false);expect(waiting.noWrites).toBe(true);
 await page.evaluate(()=>globalThis.__popupHumanQA.resolveHuman());
 await expect.poll(async()=>(await view()).popupCode).toBe('resolved');
 const accepted=await view();expect(accepted.identityConfirmed).toBe(true);expect(accepted.oneBindingRead).toBe(true);expect(accepted.oneTokenRead).toBe(true);expect(accepted.sdkConfigured).toBe(true);expect(accepted.fencesClosed).toBe(true);
 await page.evaluate(()=>globalThis.__popupHumanQA.beginNetwork());
 await expect.poll(async()=>(await view()).networkReadStarted).toBe(true);
 await expect.poll(async()=>(await view()).networkCode).toBe('provider-timeout');
 const network=await view();expect(network.networkDurationAtLeastTimeout).toBe(true);expect(network.fencesClosed).toBe(true);expect(network.noWrites).toBe(true);
 await page.evaluate(()=>{globalThis.__popupHumanQA.releaseNetwork();globalThis.__popupHumanQA.beginCancellation();});
 await button.click();await expect.poll(async()=>(await view()).cancelCode).toBe('pending');
 await page.evaluate(()=>globalThis.__popupHumanQA.cancelPopup());
 await expect.poll(async()=>(await view()).cancelCode).toBe('auth/popup-closed-by-user');
 const cancelled=await view();expect(cancelled.cancelErrorPreserved).toBe(true);expect(cancelled.cancelBindingUntouched).toBe(true);expect(cancelled.popupAttemptsExactlyTwo).toBe(true);expect(cancelled.popupCalledInClick).toBe(true);expect(cancelled.noWrites).toBe(true);
 await page.evaluate(()=>globalThis.__popupHumanQA.cleanup());
 await expect(ownerPanel).toBeHidden();await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);expect(await calls(page)).toHaveLength(0);
 expect(await page.evaluate(()=>globalThis.__integratedServiceQA.stats.popupCalls)).toBe(0);await preserve(page,run);healthy(run);
 expect(adapterRequests).toContain(declared.declaredUrl);
 await h.attach(info,'real-adapter-human-popup-proof',{
  manifestRevisionPresent:declared.manifestRevisionPresent,realFactoryImported:declared.realFactoryImported,
  popupPendingBeyondNetworkTimeout:waiting.popupCode==='pending'&&waiting.bindingUnread&&!waiting.identityConfirmed,
  popupCalledSynchronouslyInClick:waiting.popupCalledInClick&&cancelled.popupCalledInClick,
  identityConfirmedOnlyAfterPopupResolution:accepted.identityConfirmed&&accepted.oneBindingRead&&accepted.oneTokenRead,
  bindingNetworkTimeoutCode:network.networkCode,bindingNetworkTimeoutPreserved:network.networkDurationAtLeastTimeout&&network.fencesClosed,
  sdkCancellationCode:cancelled.cancelCode,sdkCancellationErrorPreserved:cancelled.cancelErrorPreserved,
  cancellationDidNotReadBinding:cancelled.cancelBindingUntouched,noWrites:cancelled.noWrites,portalGuestReadonly:true,stateV2Preserved:true,
  syntheticSdkOnly:true,realGoogleInteractionExercised:false
 });
});
