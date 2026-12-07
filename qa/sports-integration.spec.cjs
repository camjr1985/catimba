'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit source required');
require(path.join(process.env.CATIMBA_SOURCE_DIR,'qa/remote-only.cjs'))();
const {test,expect}=require('@playwright/test'),h=require('./sports-integration-harness.cjs');
const ROOM='#table-matchday-room',PITCH=ROOM+' .table-matchday__pitches',LIVE=ROOM+' .match-pitches__match-live',REFRESH=ROOM+' .table-matchday__refresh';
async function phase(browser,clock,width){
 const context=await browser.newContext({viewport:{width,height:900},locale:'pt-BR',timezoneId:'Europe/Lisbon',serviceWorkers:'block'}),page=await context.newPage(),run=await h.install(context,page,{clock});
 await h.boot(page,run);await expect(page.locator('body')).toHaveAttribute('data-site-section','tables');await expect(page.locator('#standings table').first().locator(':scope > tbody > tr')).toHaveCount(20);
 return{context,page,run};
}
async function competition(page,id){
 if(id==='intercontinental'){
  const disclosure=page.locator('.competition-navigation__catalog');await disclosure.locator('summary').click();
  await page.getByRole('searchbox',{name:'Buscar campeonato'}).fill('Intercontinental');
 }
 await page.locator(`.competition-navigation [data-competition="${id}"]`).first().click();
 await expect(page.locator('#competition')).toHaveValue(id);await expect(page.locator('#standings-title')).toContainText(id==='intercontinental'?'Intercontinental':'Copa do Brasil');
}
async function preserve(page,run){
 const current=await h.inspect(page,run);expect(current.entries).toEqual(run.initial.entries);expect(current.entries).toEqual(run.data.entries);expect(current.state).toEqual(run.initial.state);
 expect(current.service.calls).toEqual([]);expect(current.service.auth.status).toBe('signed-out');expect(current.service.stats.popupCalls).toBe(0);
 expect(run.transport.pageErrors).toEqual([]);expect(run.transport.assetErrors).toEqual([]);expect(run.transport.appRequests).toEqual([run.appURL]);expect(new Set(run.transport.serviceRequests).size).toBe(1);
 expect(run.transport.blocked.some(row=>!['GET','HEAD'].includes(row.method))).toBe(false);expect(run.transport.blocked.some(row=>/gstatic\.com\/firebasejs/.test(row.url))).toBe(false);
 await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);return current;
}
async function geometry(page){return page.evaluate(()=>({width:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,overflow:[getComputedStyle(document.documentElement).overflowX,getComputedStyle(document.body).overflowX],viewport:{height:innerHeight},targets:[...document.querySelectorAll('#table-matchday-room :is(button,select,summary)')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').map(n=>({label:n.getAttribute('aria-label')||n.textContent.slice(0,70),width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height}))}));}
function assertGeometry(value){expect(value.scroll).toBeLessThanOrEqual(value.client+1);for(const overflow of value.overflow)expect(['hidden','clip']).not.toContain(overflow);for(const target of value.targets){expect(target.width,'Touch width '+target.label).toBeGreaterThanOrEqual(44);expect(target.height,'Touch height '+target.label).toBeGreaterThanOrEqual(44);}}
test('Intercontinental, Copa do Brasil e campinhos mantêm fonte real, eventos, legenda, foco e autoria',async({browser},info)=>{
 const evidence={browser:info.project.name,version:browser.version(),runtimeRef:process.env.CUX_RUNTIME_REF,sourceRef:process.env.CUX_SOURCE_REF,scope:'Actual app/router/ESPN loaders/pitches. Captured factual source payloads retain original competition/date/athlete IDs. Auth/news/crests/counters are synthetic or blocked. No production writes.',phases:[]};
 {
  const{context,page,run}=await phase(browser,'2026-12-07T13:00:00Z',390);
  try{
   await competition(page,'intercontinental');
   await expect(page.locator('#standings-title')).toContainText('Fases e confrontos');
   // The root's public knockout section must keep the actual next fixture and unresolved winners visible.
   const knockout=page.locator('#intercontinental-calendar');await expect(knockout.locator('tbody tr')).toHaveCount(5);await expect(knockout).toContainText('Toluca');await expect(knockout).toContainText('09/12');await expect(knockout).toContainText('Vencedor do Dérbi das Américas');await expect(knockout).toContainText('Vencedor da Copa Challenger');
   await expect(knockout).not.toContainText('TBD Home');await expect(knockout).not.toContainText('TBD Away');
   await h.screenshot(page,info,'intercontinental-agenda-390',knockout);const current=await preserve(page,run);const rect=await geometry(page);assertGeometry(rect);
   evidence.phases.push({clock:run.data.clock,kind:'actual-current-calendar',transport:run.transport,current,geometry:rect,fixtureHashes:run.data.hashes});
  }finally{await context.close();}
 }
 {
  const{context,page,run}=await phase(browser,'2026-12-09T13:00:00Z',1280);
  try{
   await competition(page,'intercontinental');await expect(page.locator('#table-matchday-open')).toBeVisible();await page.locator('#table-matchday-open').click();
   await expect(page.locator(ROOM+' .table-matchday__title')).toHaveText('Palmeiras × Toluca');await expect(page.locator(ROOM)).toContainText('14:00');await expect(page.locator(ROOM)).toContainText('17:00');
   await expect(page.locator(REFRESH)).toBeEnabled();await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(0);await expect(page.locator(ROOM)).toContainText('Escalações ainda não informadas');
   expect(run.transport.probables).toEqual([]);expect(run.transport.summaries.some(row=>row.id==='401931552')).toBe(true);
   await h.screenshot(page,info,'intercontinental-pregame-1280',page.locator(ROOM));const current=await preserve(page,run);const rect=await geometry(page);assertGeometry(rect);
   evidence.phases.push({clock:run.data.clock,kind:'future-date-pregame-no-invented-XI',transport:run.transport,current,geometry:rect});
  }finally{await context.close();}
 }
 {
  const{context,page,run}=await phase(browser,'2026-12-06T22:00:00Z',390);
  try{
   await competition(page,'copa-brasil');await expect(page.locator('#table-matchday-open')).toBeVisible();await page.locator('#table-matchday-open').click();
   await expect(page.locator(ROOM+' .table-matchday__title')).toHaveText('Grêmio × Palmeiras');await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(22);await expect(page.locator(REFRESH)).toBeEnabled();
   await expect(page.locator(LIVE+' .match-pitches__live-score')).toHaveText('Grêmio 1 × 2 Palmeiras');
   await page.locator(LIVE+' summary').filter({hasText:'Estatísticas do jogo'}).click();await page.locator(LIVE+' summary').filter({hasText:'Lances informados'}).click();
   await expect(page.locator(LIVE+' .match-pitches__live-event')).toHaveCount(20);await expect(page.locator(LIVE)).toContainText('José Manuel López');await expect(page.locator(LIVE)).toContainText('Jhon Arias');await expect(page.locator(LIVE)).toContainText('Wallace');await expect(page.locator(LIVE)).toContainText('Cartão amarelo');
   await expect(page.locator(LIVE+' .match-pitches__live-stats')).toContainText('Faltas cometidas');
   await expect(page.locator(PITCH+' .match-pitches__live-legend')).toBeVisible();expect(await page.locator(PITCH+' .match-pitches__live-legend').evaluate(n=>getComputedStyle(n).color)).toBe('rgb(255, 255, 255)');expect(await page.locator(LIVE+' .match-pitches__live-stats th').first().evaluate(n=>getComputedStyle(n).whiteSpace)).toBe('normal');await expect(page.locator(PITCH+' .match-pitches__live-legend')).toContainText('CA = cartão amarelo');await expect(page.locator(PITCH+' .match-pitches__live-legend')).toContainText('XI inicial');
   await expect(page.locator(PITCH+' .match-pitches__live-badge--goal')).toHaveCount(3);await expect(page.locator(PITCH+' .match-pitches__live-badge--yellow').first()).toBeVisible();
   const player=page.locator(PITCH+' button.match-pitches__button').filter({hasText:'Kannemann'}).first();await expect(player).toHaveAttribute('aria-label',/Faltas cometidas:/);await player.click();await expect(page.locator(PITCH+' .match-pitches__status').filter({hasText:'Kannemann'})).toContainText('Faltas cometidas:');
   const item=player.locator('..'),position=()=>item.evaluate(node=>({x:node.style.getPropertyValue('--player-x'),y:node.style.getPropertyValue('--player-y')}));
   await player.focus();const start=await position();await player.press('ArrowRight');await expect.poll(position).not.toEqual(start);const changed=await position();const calls=(await h.calls(page)).length;
   await page.clock.fastForward(60001);await expect.poll(async()=>(await h.calls(page)).length).toBeGreaterThan(calls);await expect(page.locator(REFRESH)).toBeEnabled();expect(await position()).toEqual(changed);await expect(player).toBeFocused();
   const box=await player.boundingBox();expect(box).not.toBeNull();await page.mouse.move(box.x+box.width/2,box.y+Math.min(18,box.height/2));await page.mouse.down();await page.mouse.move(box.x+box.width/2+24,box.y+Math.min(18,box.height/2)+12,{steps:6});await page.mouse.up();await expect.poll(position).not.toEqual(changed);
   await h.screenshot(page,info,'cup-events-and-pitch-390',page.locator(ROOM));let rect=await geometry(page);assertGeometry(rect);
   await page.setViewportSize({width:1280,height:900});await h.screenshot(page,info,'cup-events-and-pitch-1280',page.locator(ROOM));const desktop=await geometry(page);assertGeometry(desktop);
   const active=await preserve(page,run);expect(run.transport.probables).toEqual([]);
   await page.locator('[data-site-area="news"]').click();await expect(page.locator('body')).toHaveAttribute('data-site-section','news');const before=(await h.calls(page)).length;await page.clock.fastForward(120001);expect((await h.calls(page)).length).toBe(before);
   const current=await preserve(page,run);evidence.phases.push({clock:run.data.clock,kind:'actual-final-source-events-and-athlete-IDs',transport:run.transport,current,active,geometry:rect,desktop,inactivePanelOwnRequests:0,dragSavedOnlyLocally:true});
  }finally{await context.close();}
 }
 await h.attach(info,'sports-integration-evidence',evidence);
});
