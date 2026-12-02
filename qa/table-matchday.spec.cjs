'use strict';
const path=require('node:path'),fs=require('node:fs');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit runtime source is required.');
require(path.join(process.env.CATIMBA_SOURCE_DIR,'qa/remote-only.cjs'))();
const {test,expect}=require('@playwright/test');
const h=require('./table-matchday-harness.cjs');
const ROOM='#table-matchday-room',DETAIL=ROOM+' .table-matchday__detail',PITCH=ROOM+' .table-matchday__pitches',SELECT=ROOM+' .table-matchday__select',REFRESH=ROOM+' .table-matchday__refresh';
const CREDIT='© 2026 Digital Agile Technology · Carlos Alexandre Marques Junior',CREDIT_HREF='https://digitalagiletechnology.com/';
const ALTERNATE_PALETTE=':root{--catimba-background:#151515;--catimba-surface:#202020;--catimba-surface-alt:#2b2b2b;--catimba-text:#fafafa;--catimba-muted:#ccc;--catimba-border:#888;--catimba-divider:#555;--catimba-action:#fafafa;--catimba-action-text:#111;--catimba-focus:#ffe24a;--catimba-selected:#fafafa;--catimba-selected-text:#111;--catimba-selected-muted:#444}';
const player=(page,team=0,index=0)=>page.locator(`${PITCH} .match-pitches__player[data-team-index="${team}"][data-player-index="${index}"]`);
const handle=(page,team=0,index=0)=>player(page,team,index).locator('button');
const card=(page,index)=>page.locator(PITCH+' .match-pitches__team').nth(index);
async function open(page,context){
 const run=await h.install(context,page);await h.boot(page,run);
 await expect(page.locator('body')).toHaveAttribute('data-site-section','tables');
 await expect(page.locator('#standings table.standings-table tbody tr')).toHaveCount(20);
 await expect(page.locator('#table-matchday-open')).toContainText('(10)');
 await expect(page.locator('#table-matchday-open')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>globalThis.__integratedAppQA.hooks.getPublicModeStatus().hasServerSnapshot)).toBe(true);
 return run;
}
async function expand(page){await page.locator('#table-matchday-open').click();await expect(page.locator(ROOM+' details.table-matchday')).toHaveAttribute('open','');await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(22);await expect(page.locator(REFRESH)).toBeEnabled();}
async function preserve(page,run){
 const current=await h.inspect(page,run);expect(current.entries).toEqual(run.data.entries);expect(current.state).toEqual(run.initial.state);
 expect(current.service.calls).toEqual([]);expect(current.service.auth.status).toBe('signed-out');expect(current.service.stats.popupCalls).toBe(0);
 await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);
 return current;
}
function healthy(run){
 expect(run.transport.pageErrors).toEqual([]);expect(run.transport.assetErrors).toEqual([]);expect(run.transport.appRequests).toEqual([run.appURL]);
 expect(new Set(run.transport.serviceRequests).size).toBe(1);expect(run.transport.blocked.some(row=>row.method!=='GET'&&row.method!=='HEAD')).toBe(false);
 expect(run.transport.blocked.some(row=>/gstatic\.com\/firebasejs/.test(row.url))).toBe(false);
}
async function evidence(page,info,run,label,extra={}){
 const current=await preserve(page,run);healthy(run);await h.attach(info,label,{scope:'Actual published portal/app + real matchday panel/data/renderer. Synthetic guest service, fixtures and transport only.',appURL:run.appURL,seedSha256:run.data.seedSha256,serviceSha256:run.serviceSha256,transport:run.transport,current,...extra});
}
async function area(page,name){await page.locator(`.portal-header .site-sections-links a[data-site-area="${name}"]`).click();await expect(page.locator('body')).toHaveAttribute('data-site-section',name);}
async function selection(page,id,value){
 const control=page.locator('#'+id);if(!await control.isVisible()){const menu=page.locator(['standings-season','standings-view'].includes(id)?'.standings-options':'.central-navigation-disclosure');if(!await menu.evaluate(node=>node.open))await menu.locator(':scope>summary').click();}
 await expect(control).toBeVisible();await control.selectOption(value);
}
async function refresh(page){await page.locator(REFRESH).click();await expect(page.locator(REFRESH)).toBeEnabled();}
async function position(page,team=0,index=0){return player(page,team,index).evaluate(node=>({x:node.style.getPropertyValue('--player-x'),y:node.style.getPropertyValue('--player-y')}));}
async function drag(page,{dx=28,dy=12}={}){
 const control=handle(page);await control.scrollIntoViewIfNeeded();const box=await control.boundingBox();expect(box).not.toBeNull();
 const start={x:box.x+box.width/2,y:box.y+Math.min(18,box.height/2)};await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(start.x+dx,start.y+dy,{steps:6});return{start,end:{x:start.x+dx,y:start.y+dy}};
}
async function geometry(page){return page.evaluate(()=>{
 const room=document.querySelector('#table-matchday-room'),box=room.getBoundingClientRect();
 const targets=[...document.querySelectorAll('#table-matchday-open,.table-matchday :is(button,select,summary)')].filter(node=>node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden').map(node=>{const r=node.getBoundingClientRect();return{label:node.getAttribute('aria-label')||node.textContent.trim().slice(0,90),width:r.width,height:r.height,localField:Boolean(node.closest('.match-pitches__scroll')),graphicTool:Boolean(node.closest('.match-pitches__graphic-tools')),client:node.clientWidth,scroll:node.scrollWidth};});
 const local=[...room.querySelectorAll('.match-pitches__scroll')].map(node=>({client:node.clientWidth,scroll:node.scrollWidth,overflow:getComputedStyle(node).overflowX}));
 const plain=[...room.querySelectorAll('.table-matchday__controls,.table-matchday__game-button,.match-pitches__team')].map(node=>{const r=node.getBoundingClientRect();return{label:node.className,left:r.left,right:r.right,width:r.width,client:node.clientWidth,scroll:node.scrollWidth};});
 const selectStyle=getComputedStyle(room.querySelector('.table-matchday__select'));
 return{width:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,rootOverflow:[getComputedStyle(document.documentElement).overflowX,getComputedStyle(document.body).overflowX],room:{left:box.left,right:box.right,width:box.width,color:getComputedStyle(room.querySelector('.table-matchday')).color,background:getComputedStyle(room.querySelector('.table-matchday')).backgroundColor},selectStyle:{appearance:selectStyle.appearance,backgroundRepeat:selectStyle.backgroundRepeat,backgroundImage:selectStyle.backgroundImage},targets,local,plain};
});}
function assertGeometry(value){
 expect(value.selectStyle.appearance,'The game selector uses one custom arrow without a duplicate native indicator').toBe('none');expect(value.selectStyle.backgroundRepeat).toBe('no-repeat');expect((value.selectStyle.backgroundImage.match(/url\(/g)||[]).length).toBe(1);
 expect(value.scroll,'The document must not hide a global horizontal overflow').toBeLessThanOrEqual(value.client+1);for(const overflow of value.rootOverflow)expect(['hidden','clip'],'Do not mask the document overflow').not.toContain(overflow);expect(value.room.left).toBeGreaterThanOrEqual(-1);expect(value.room.right).toBeLessThanOrEqual(value.client+1);
 for(const row of value.targets){expect(row.width,'44px touch width: '+row.label).toBeGreaterThanOrEqual(44);expect(row.height,'44px touch height: '+row.label).toBeGreaterThanOrEqual(44);if(row.graphicTool)expect(row.scroll,'The complete graphic control label remains inside its button: '+row.label).toBeLessThanOrEqual(row.client+1);}
 for(const row of value.plain){expect(row.left,row.label).toBeGreaterThanOrEqual(-1);expect(row.right,row.label).toBeLessThanOrEqual(value.client+1);expect(row.scroll,row.label).toBeLessThanOrEqual(row.client+1);}
 for(const local of value.local){expect(['auto','scroll'], 'The broad pitch may scroll only inside its own wrapper').toContain(local.overflow);expect(local.client).toBeGreaterThan(0);}
}
async function credit(page){
 const anchor=page.locator('.site-credit>a');await expect(anchor).toHaveCount(1);await anchor.scrollIntoViewIfNeeded();
 const value=await anchor.evaluate(node=>{
  const box=node.getBoundingClientRect(),walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);let text,last=null;
  const lines=new Set();while(text=walker.nextNode()){const range=document.createRange();range.selectNodeContents(text);for(const r of range.getClientRects())if(r.width&&r.height)lines.add(Math.round(r.top));if(text.textContent.includes('Junior'))last=text;}
  let tailInside=false,tailHit=false;if(last){tailInside=last.parentElement.closest('a')===node;const start=last.textContent.lastIndexOf('Junior'),range=document.createRange();range.setStart(last,start);range.setEnd(last,start+'Junior'.length);const rect=[...range.getClientRects()].filter(r=>r.width&&r.height).at(-1);if(rect)tailHit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)?.closest('a')===node;}
  const rgb=color=>(color.match(/[\d.]+/g)||[]).map(Number);let parent=node,bg=[];while(parent){bg=rgb(getComputedStyle(parent).backgroundColor);if(bg.length>=3&&(bg.length===3||bg[3]>0))break;parent=parent.parentElement;}const fg=rgb(getComputedStyle(node).color),lum=values=>values.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0),contrast=bg.length>=3&&fg.length>=3?(Math.max(lum(fg),lum(bg))+.05)/(Math.min(lum(fg),lum(bg))+.05):0;
  return{text:node.textContent,containerText:node.parentElement.textContent,href:node.getAttribute('href'),target:node.getAttribute('target'),height:box.height,left:box.left,right:box.right,width:box.width,scroll:node.scrollWidth,client:node.clientWidth,documentScroll:document.documentElement.scrollWidth,documentClient:document.documentElement.clientWidth,lines:lines.size,tailInside,tailHit,contrast,url:location.href};
 });
 expect(value.text).toBe(CREDIT);expect(value.containerText).toBe(CREDIT);expect(value.href).toBe(CREDIT_HREF);expect(value.target).toBe('_blank');expect(value.height).toBeGreaterThanOrEqual(44);expect(value.left).toBeGreaterThanOrEqual(-1);expect(value.right).toBeLessThanOrEqual(value.documentClient+1);expect(value.scroll).toBeLessThanOrEqual(value.client+1);expect(value.documentScroll).toBeLessThanOrEqual(value.documentClient+1);expect(value.tailInside).toBe(true);expect(value.tailHit,'The last word of the full name remains inside the same clickable anchor').toBe(true);
 if(page.viewportSize().width<=390)expect(value.lines,'The complete line may wrap rather than overflow on a small viewport').toBeGreaterThan(1);
 expect(value.contrast,'The full authorship line has readable contrast on its actual background').toBeGreaterThanOrEqual(4.5);
 return value;
}
test.beforeEach(async({browser},info)=>{await h.attach(info,'environment',{browser:info.project.name,version:browser.version(),sourceRef:process.env.CUX_SOURCE_REF,runtimeRef:process.env.CUX_RUNTIME_REF,platform:process.platform,noRealGoogleFirebaseCounter:true,syntheticPlayersCoachesAndReporting:true});});

test('classificação vem primeiro; agenda de hoje abre dez jogos e dois XI prováveis com ajustes apenas locais',async({page,context},info)=>{
 const run=await open(page,context),first=run.data.matches[0];
 await page.evaluate(()=>scrollTo(0,0));
 const firstView=await page.evaluate(()=>{
  const table=document.querySelector('#standings table.standings-table'),room=document.querySelector('#table-matchday-room'),head=table.querySelector('thead').getBoundingClientRect();
  return{viewport:innerHeight,tableHead:{top:head.top,bottom:head.bottom},afterStandings:Boolean(document.querySelector('#standings').compareDocumentPosition(room)&Node.DOCUMENT_POSITION_FOLLOWING),outsideStandings:!document.querySelector('#standings').contains(room),disclosure:room.querySelector('details').open};
 });
 expect(firstView.afterStandings).toBe(true);expect(firstView.outsideStandings).toBe(true);expect(firstView.disclosure).toBe(false);expect(firstView.tableHead.top).toBeGreaterThanOrEqual(0);expect(firstView.tableHead.bottom,'The first classification header remains in the first 390px mobile viewport').toBeLessThanOrEqual(firstView.viewport);
 expect(await page.locator('#standings').evaluate(node=>Boolean(node.compareDocumentPosition(document.querySelector('#zone-legend'))&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
 await h.screenshot(page,info,'classification-first-390');await expand(page);
 await expect(page.locator(SELECT+' option')).toHaveCount(10);await expect(page.locator(ROOM+' .table-matchday__game-button')).toHaveCount(10);await expect(page.locator(PITCH+' .match-pitches__half')).toHaveCount(2);await expect(page.locator(PITCH+' .match-pitches__team')).toHaveCount(2);
 await expect(page.locator(DETAIL+' .table-matchday__detail-status')).toContainText(/02\/12[^.]*21:30[^.]*BR/);await expect(page.locator(DETAIL+' .table-matchday__detail-status')).toContainText(/03\/12[^.]*00:30[^.]*PT/);
 for(let side=0;side<2;side++){
  await expect(page.locator(`${PITCH} [data-team-index="${side}"]`)).toHaveCount(11);await expect(card(page,side).locator('.match-pitches__note')).toContainText('Escalação provável');
  await expect(card(page,side).locator('.match-pitches__sources')).toContainText('02/12/2026');await expect(card(page,side).locator('.match-pitches__source-link')).toHaveAttribute('href',first.teams[side].sourceUrl);
  await expect(card(page,side)).toContainText(first.teams[side].coach);await expect(card(page,side)).toContainText(first.teams[side].players[1].alternatives[0]);await expect(card(page,side)).toContainText('fixture sintética');
 }
 await expect(page.locator(PITCH+' .match-pitches__editor input')).toHaveCount(0);await expect(page.locator(PITCH+' .match-pitches__select')).toHaveCount(0);
 const before=await preserve(page,run),original=await position(page);await handle(page).focus();await handle(page).press('ArrowRight');
 await expect.poll(()=>position(page)).not.toEqual(original);await expect(page.locator(PITCH+' .match-pitches__graphic-tools-status')).toContainText('salvo neste navegador');
 const afterKey=await position(page);await drag(page);await page.mouse.up();await expect.poll(()=>position(page)).not.toEqual(afterKey);
 await expect(page.locator(PITCH+' .match-pitches__graphic-tools-status')).toContainText('salvo neste navegador');
 const after=await preserve(page,run),changed=Object.keys(after.storage).filter(key=>before.storage[key]!==after.storage[key]),authorChanges=changed.filter(key=>!/^catimba:(?:live-match:v1:|scoreboard:|standings:|championship-standings:)/.test(key));expect(authorChanges).toHaveLength(1);expect(authorChanges[0]).toMatch(/^catimba:table-matchday-layout:v1:/);
 const saved=JSON.parse(after.storage[authorChanges[0]]);expect(saved.version).toBe(1);expect(saved.lineup.players.map(row=>row.name)).toEqual(first.teams[0].players.map(row=>row.name));expect(saved.lineup.formation).toBe(first.teams[0].formation);
 await h.screenshot(page,info,'probables-and-local-drag',page.locator(DETAIL));await evidence(page,info,run,'first-table-probables-local-only',{firstView,changedKeys:changed,positionBefore:original,positionAfter:await position(page)});
});

test('XI ESPN completo prevalece por lado; identidade parcial ou divergente não confirma e resposta atrasada não troca o jogo atual',async({page,context},info)=>{
 const run=await open(page,context),[a,b,c]=run.data.matches;run.controls.summary(a.eventId,'confirmed-home');await expand(page);
 await expect(card(page,0).locator('.match-pitches__note')).toContainText('Escalação inicial confirmada');await expect(card(page,0).locator('.match-pitches__source-link')).toHaveText('ESPN');
 await expect(card(page,0)).toContainText('Não informado pela fonte');await expect(card(page,0)).not.toContainText(a.teams[0].coach);await expect(card(page,0)).not.toContainText(a.teams[0].players[0].name);
 const espn=run.data.summary(a.eventId,'confirmed-home').rosters[0].roster.map(row=>row.athlete.displayName);expect((await page.locator(PITCH+' [data-team-index="0"] .match-pitches__player-name').allTextContents()).sort()).toEqual(espn.sort());
 await expect(card(page,1).locator('.match-pitches__note')).toContainText('Escalação provável');await expect(card(page,1)).toContainText(a.teams[1].coach);await h.screenshot(page,info,'espn-one-side-probable-other',page.locator(DETAIL));
 const rejected=[];
 for(const mode of ['partial','wrong-event','wrong-team-ids','wrong-home-away','wrong-kickoff']){
  run.controls.summary(a.eventId,'confirmed-home');await refresh(page);await expect(card(page,0).locator('.match-pitches__note')).toContainText('Escalação inicial confirmada');
  run.controls.summary(a.eventId,mode);const count=run.transport.summaries.length;await refresh(page);await expect.poll(()=>run.transport.summaries.length).toBeGreaterThan(count);
  await expect(card(page,0).locator('.match-pitches__note')).toContainText('Escalação provável');await expect(player(page,0,0).locator('.match-pitches__player-name')).toHaveText(a.teams[0].players[0].name);rejected.push({mode,teamStatus:await card(page,0).locator('.match-pitches__note').textContent()});
 }
 run.controls.hold(b.eventId);await page.locator(SELECT).selectOption(String(b.eventId));await expect.poll(()=>run.transport.summaries.some(row=>row.id===String(b.eventId)&&row.held)).toBe(true);
 await page.locator(SELECT).selectOption(String(c.eventId));await expect(page.locator(DETAIL+' .table-matchday__title')).toHaveText(c.home+' × '+c.away);await expect(player(page,0,0).locator('.match-pitches__player-name')).toHaveText(c.teams[0].players[0].name);
 run.controls.release(b.eventId);await page.waitForTimeout(100);await expect(page.locator(DETAIL+' .table-matchday__title')).toHaveText(c.home+' × '+c.away);await expect(page.locator(PITCH)).not.toContainText('QA XI ESPN '+b.home);
 run.controls.summary(c.eventId,'json-error');run.controls.failProbables();const previousNames=await page.locator(PITCH+' .match-pitches__player-name').allTextContents();await refresh(page);
 await expect(page.locator(DETAIL+' .table-matchday__detail-status')).toContainText('Mantida a última prévia válida desta data');expect(await page.locator(PITCH+' .match-pitches__player-name').allTextContents()).toEqual(previousNames);await expect(card(page,0).locator('.match-pitches__sources')).toContainText('02/12/2026');await expect(card(page,0).locator('.match-pitches__note')).toContainText('Escalação provável');
 await h.screenshot(page,info,'dated-copy-after-malformed-json',page.locator(DETAIL));await evidence(page,info,run,'confirmed-identity-race-stale',{rejected,currentEventId:String(c.eventId)});
});

test('outras áreas, campeonato e ano suspendem o painel; a virada de Brasília remove a escalação de ontem',async({page,context},info)=>{
 const run=await open(page,context);await expand(page);expect(run.transport.schedules.length).toBeGreaterThan(0);expect((await h.calls(page)).some(row=>row.source==='table-matchday-data.js')).toBe(true);
 const inactive=[];
 async function paused(label){await expect(page.locator(ROOM)).toBeHidden();await expect(page.locator('#table-matchday-open')).toBeHidden();const before=(await h.calls(page)).length;await page.clock.fastForward(61000);await page.waitForTimeout(80);expect((await h.calls(page)).length,'No matchday transport while '+label).toBe(before);inactive.push(label);await preserve(page,run);}
 await area(page,'picks');await paused('picks');await area(page,'tables');await expect(page.locator('#table-matchday-open')).toBeVisible();
 await selection(page,'competition','paulista');await paused('paulista');await selection(page,'competition','brasileirao');await expect(page.locator('#table-matchday-open')).toBeVisible();
 await selection(page,'standings-season','2025');await paused('2025');await selection(page,'standings-season','2026');await expect(page.locator('#table-matchday-open')).toBeVisible();
 await area(page,'picks');await page.clock.setSystemTime(new Date('2026-12-03T02:59:40Z'));await area(page,'tables');await expect(page.locator('#table-matchday-open')).toContainText('(10)');
 await page.locator('#table-matchday-open').click();await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(22);await page.clock.fastForward(25000);
 await expect(page.locator(SELECT+' option')).toHaveCount(0);await expect(page.locator(ROOM+' .table-matchday__game-button')).toHaveCount(0);await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(0);await expect(page.locator(ROOM+' .table-matchday__status')).toContainText(/Sem jogos|não informou jogos/);
 expect(run.transport.schedules.some(row=>row.date==='20261203')).toBe(true);await h.screenshot(page,info,'brazil-rollover-cleared',page.locator(ROOM));await evidence(page,info,run,'inactive-and-rollover',{inactive});
});

test('cinco larguras e duas paletas preservam toque e leitura; atualização durante arraste mantém os nós ativos',async({page,context},info)=>{
 const run=await open(page,context);await expand(page);const measurements=[],credits=[];
 for(const palette of ['default','alternate']){
  if(palette==='alternate')await page.addStyleTag({content:ALTERNATE_PALETTE});
  for(const width of [240,320,390,768,1280]){
   await page.setViewportSize({width,height:900});await page.locator(DETAIL).scrollIntoViewIfNeeded();const value=await geometry(page);assertGeometry(value);measurements.push({palette,...value});
   if([240,390,1280].includes(width))await h.screenshot(page,info,palette+'-'+width,page.locator(DETAIL));
   if(palette==='default'&&width===390){
    await h.screenshot(page,info,'single-game-selector-390',page.locator(ROOM+' .table-matchday__controls'));
    await page.locator(DETAIL).scrollIntoViewIfNeeded();const skip=await page.locator('.skip-link').evaluate(node=>{const r=node.getBoundingClientRect();return{focused:node===document.activeElement,top:r.top,bottom:r.bottom,transform:getComputedStyle(node).transform,activeTag:document.activeElement?.tagName};});
    if(!skip.focused)expect(skip.bottom,'The skip link stays outside the real viewport until focused').toBeLessThanOrEqual(0);await h.attach(info,'skip-link-viewport-diagnostic',skip);await h.screenshot(page,info,'detail-real-viewport-390');
   }
   credits.push({palette,width,...await credit(page)});if(palette==='default'&&width===390&&info.project.name==='chromium')await h.screenshot(page,info,'footer-credit-390');
  }
 }
 expect(measurements.find(row=>row.palette==='default').room.background).not.toBe(measurements.find(row=>row.palette==='alternate').room.background);
 await page.setViewportSize({width:390,height:844});await handle(page).scrollIntoViewIfNeeded();await player(page).evaluate(node=>{globalThis.__matchdayHeldPlayer=node;globalThis.__matchdayHeldField=node.closest('.match-pitches__field');});
 await drag(page,{dx:34,dy:15});const during=await position(page);const oldCount=run.transport.probables.length;run.controls.revise(1);await page.clock.fastForward(301000);
 await expect.poll(()=>run.transport.probables.length).toBeGreaterThan(oldCount);await expect.poll(()=>page.evaluate(()=>globalThis.__tableMatchdayFetchQA.filter(row=>row.source==='table-matchday-data.js').at(-1)?.bodyReady===true)).toBe(true);await page.waitForTimeout(100);await expect(page.locator(REFRESH)).toBeEnabled();
 const held=await player(page).evaluate(node=>({sameNode:node===globalThis.__matchdayHeldPlayer,sameField:node.closest('.match-pitches__field')===globalThis.__matchdayHeldField,dragging:node.classList.contains('match-pitches__player--dragging')}));expect(held).toEqual({sameNode:true,sameField:true,dragging:true});expect(await position(page)).toEqual(during);
 await page.mouse.up();await expect(card(page,0)).toContainText('QA atualização de nota 1');
 expect(await position(page)).toEqual(during);const saved=await preserve(page,run),layouts=Object.entries(saved.storage).filter(([key])=>key.startsWith(h.LAYOUT_PREFIX));expect(layouts).toHaveLength(1);const local=JSON.parse(layouts[0][1]);expect(local.lineup.players[0].x).toBe(parseFloat(during.x));expect(local.lineup.players[0].y).toBe(parseFloat(during.y));
 await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(22);await h.screenshot(page,info,'drag-refresh-local-preserved',page.locator(DETAIL));await evidence(page,info,run,'responsive-and-active-drag',{measurements,credits,held,position:during});
 // Standalone pages deliberately do not boot/import the sports app.
 const newsRoot=path.join(process.env.CATIMBA_SOURCE_DIR,'noticias'),slug=fs.readdirSync(newsRoot).filter(name=>fs.existsSync(path.join(newsRoot,name,'index.html'))).sort()[0];expect(slug).toBeTruthy();
 const documents=[];await page.setViewportSize({width:390,height:844});
 for(const route of ['/cronica-carlinhos.html','/noticias/'+encodeURIComponent(slug)+'/']){
  await page.goto(route,{waitUntil:'domcontentloaded'});expect(new URL(page.url()).origin).toBe(h.ORIGIN);
  for(const palette of ['default','alternate']){if(palette==='alternate')await page.addStyleTag({content:ALTERNATE_PALETTE});documents.push({route,palette,...await credit(page)});}
  const local=await page.evaluate(keys=>({entries:Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)])),service:JSON.parse(sessionStorage.getItem('qa-integrated-service-state-v1'))}),Object.keys(run.data.entries));expect(local.entries).toEqual(run.data.entries);expect(local.service.calls).toEqual([]);expect(local.service.auth.status).toBe('signed-out');expect(local.service.stats.popupCalls).toBe(0);
 }
 healthy(run);await h.attach(info,'full-credit-standalone-pages',{documents,expectedText:CREDIT,expectedHref:CREDIT_HREF,externalSiteOpened:false});
});
