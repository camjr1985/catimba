'use strict';
const path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR)throw Error('Explicit runtime source is required.');
require(path.join(process.env.CATIMBA_SOURCE_DIR,'qa/remote-only.cjs'))();
const {test,expect}=require('@playwright/test');
const h=require('./pitch-identity-harness.cjs');
const ROOM='#table-matchday-room',PITCH=ROOM+' .table-matchday__pitches',SELECT=ROOM+' .table-matchday__select',REFRESH=ROOM+' .table-matchday__refresh',GRAPHIC=PITCH+' .match-pitches__graphic';
const ALTERNATE=':root{--catimba-background:#151515;--catimba-surface:#202020;--catimba-surface-alt:#2b2b2b;--catimba-text:#fafafa;--catimba-muted:#ccc;--catimba-border:#888;--catimba-divider:#555;--catimba-action:#fafafa;--catimba-action-text:#111;--catimba-focus:#ffe24a;--catimba-selected:#fafafa;--catimba-selected-text:#111;--catimba-selected-muted:#444}';
const player=(page,side=0,index=0)=>page.locator(`${PITCH} [data-team-index="${side}"][data-player-index="${index}"]`);
const handle=(page,side=0,index=0)=>player(page,side,index).locator('button');
async function open(page,context,{width=1280,broken=false}={}){
 await page.setViewportSize({width,height:900});const run=await h.install(context,page);if(broken)run.controls.crestFailure(run.data.matches[0].homeClub.espnId);
 await h.boot(page,run);await expect(page.locator('body')).toHaveAttribute('data-site-section','tables');await expect(page.locator('#standings table.standings-table tbody tr')).toHaveCount(20);
 await expect(page.locator('#table-matchday-open')).toBeVisible();await expect(page.locator('#table-matchday-open')).toContainText('(10)');await page.locator('#table-matchday-open').click();
 await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(22);await expect(page.locator(REFRESH)).toBeEnabled();await expect(page.locator(PITCH+' .match-pitches__club-crest[data-logo-state="loaded"]')).toHaveCount(broken?1:2);if(broken)await expect(page.locator(PITCH+' .match-pitches__club-crest[data-logo-state="fallback"]')).toHaveCount(1);await expect.poll(()=>page.evaluate(()=>globalThis.__integratedAppQA.hooks.getPublicModeStatus().hasServerSnapshot)).toBe(true);return run;
}
async function preserve(page,run){
 const current=await h.inspect(page,run);expect(current.entries).toEqual(run.data.entries);expect(current.state).toEqual(run.initial.state);expect(current.service.calls).toEqual([]);expect(current.service.auth.status).toBe('signed-out');expect(current.service.stats.popupCalls).toBe(0);
 await expect(page.locator('#games input:visible:enabled')).toHaveCount(0);expect(run.transport.pageErrors).toEqual([]);expect(run.transport.assetErrors).toEqual([]);expect(run.transport.appRequests).toEqual([run.appURL]);expect(new Set(run.transport.serviceRequests).size).toBe(1);expect(run.transport.blocked.some(row=>!['GET','HEAD'].includes(row.method))).toBe(false);expect(run.transport.blocked.some(row=>/gstatic\.com\/firebasejs/.test(row.url))).toBe(false);return current;
}
async function select(page,match){await page.locator(SELECT).selectOption(String(match.eventId));await expect(page.locator(ROOM+' .table-matchday__title')).toHaveText(match.home+' × '+match.away);await expect(page.locator(REFRESH)).toBeEnabled();await expect(page.locator(PITCH+' .match-pitches__player')).toHaveCount(22);}
async function identities(page){return page.locator(PITCH).evaluate(root=>{
 const rect=node=>{const r=node.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
 const disk=node=>{const s=getComputedStyle(node);return{primary:s.getPropertyValue('--disk-primary').trim(),secondary:s.getPropertyValue('--disk-secondary').trim(),pattern:s.getPropertyValue('--disk-pattern').trim(),image:s.backgroundImage,shadow:s.boxShadow,border:s.borderColor,width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height,images:node.querySelectorAll('img').length};};
 const banner=root.querySelector('.match-pitches__banner');return{images:root.querySelectorAll('img').length,buttonImages:root.querySelectorAll('.match-pitches__button img').length,diskImages:root.querySelectorAll('.match-pitches__disk img').length,banner:rect(banner),
  headers:[...root.querySelectorAll('.match-pitches__club-header')].map(node=>{const crest=node.querySelector('.match-pitches__club-crest'),img=node.querySelector('img'),name=node.querySelector('.match-pitches__club-name'),range=document.createRange();range.selectNodeContents(name);const nameLines=new Set([...range.getClientRects()].filter(r=>r.width&&r.height).map(r=>Math.round(r.top))).size;return{name:name.textContent,nameLines,box:rect(node),parts:[...node.children].map(rect),crest:crest?{state:crest.getAttribute('data-logo-state'),hidden:crest.getAttribute('aria-hidden'),fallback:crest.querySelector('.match-pitches__club-crest-fallback').textContent}:null,img:img?{src:img.getAttribute('src'),alt:img.alt,draggable:img.draggable,hidden:img.hidden,loaded:img.complete&&img.naturalWidth>0,filter:getComputedStyle(img).filter,fit:getComputedStyle(img).objectFit,box:rect(img)}:null};}),
  halves:[...root.querySelectorAll('.match-pitches__half')].map(node=>({className:node.className,outfield:disk(node.querySelector('.match-pitches__disk:not(.match-pitches__disk--goalkeeper)')),goalkeeper:disk(node.querySelector('.match-pitches__disk--goalkeeper'))}))};
 });}
function color(value){if(/^#[a-f\d]{3}$/i.test(value))return [...value.slice(1)].map(n=>parseInt(n+n,16));if(/^#[a-f\d]{6}$/i.test(value))return value.slice(1).match(/../g).map(n=>parseInt(n,16));return(value.match(/[\d.]+/g)||[]).map(Number).slice(0,3);}
function assertIdentity(value,match,{broken=false}={}){
 expect(value.images).toBe(2);expect(value.buttonImages).toBe(0);expect(value.diskImages).toBe(0);expect(value.headers).toHaveLength(2);expect(value.halves).toHaveLength(2);
 for(let side=0;side<2;side++){
  const record=side?match.awayClub:match.homeClub,expectedName=side?match.away:match.home,header=value.headers[side],half=value.halves[side];expect(header.name).toBe(expectedName);if(/^[\p{L}\p{M}]+$/u.test(header.name))expect(header.nameLines,'A one-word club name remains on one line beside its crest: '+header.name).toBe(1);expect(half.className).toContain('match-pitches__team--'+record.id);
  expect(header.crest.hidden).toBe('true');expect(header.img.src).toBe(`https://a.espncdn.com/i/teamlogos/soccer/500/${record.espnId}.png`);expect(header.img.alt).toBe('');expect(header.img.draggable).toBe(false);expect(header.img.fit).toBe('contain');expect(header.img.filter).toBe('none');
  expect(header.crest.state).toBe(broken&&side===0?'fallback':'loaded');if(broken&&side===0){expect(header.img.hidden).toBe(true);expect(header.crest.fallback.trim().length).toBeGreaterThan(0);}else{expect(header.img.loaded).toBe(true);expect(header.img.box.width).toBeGreaterThan(0);}
  for(const part of header.parts){expect(part.left).toBeGreaterThanOrEqual(header.box.left-1);expect(part.right).toBeLessThanOrEqual(header.box.right+1);expect(part.top).toBeGreaterThanOrEqual(value.banner.top-1);expect(part.bottom,'The crest, club name and coach remain inside the header').toBeLessThanOrEqual(value.banner.bottom+1);}
  expect(half.outfield.image).toContain('radial-gradient');expect(half.outfield.image).not.toContain('url(');expect(half.outfield.shadow).not.toBe('none');expect(half.outfield.width).toBeGreaterThanOrEqual(38);expect(half.outfield.height).toBeGreaterThanOrEqual(38);expect(half.goalkeeper.image+half.goalkeeper.border).not.toBe(half.outfield.image+half.outfield.border);
  const primary=color(half.outfield.primary),secondary=color(half.outfield.secondary);expect(primary).toHaveLength(3);expect(secondary).toHaveLength(3);
  if(record.id==='flamengo'||record.id==='athletico-pr'){expect(primary[0]).toBeGreaterThan(120);expect(primary[1]).toBeLessThan(90);expect(primary[2]).toBeLessThan(90);expect(Math.max(...secondary)).toBeLessThan(70);expect(half.outfield.pattern).toMatch(record.id==='flamengo'?/repeating-linear-gradient\(0deg/:/repeating-linear-gradient\(90deg/);}
  if(record.id==='cruzeiro'){expect(primary[2]).toBeGreaterThan(primary[0]);expect(primary[2]).toBeGreaterThan(primary[1]);expect(half.outfield.pattern).not.toContain('repeating-linear-gradient');}
  if(record.id==='palmeiras'){expect(primary[1]).toBeGreaterThan(primary[0]);expect(primary[1]).toBeGreaterThan(primary[2]);expect(half.outfield.pattern).not.toContain('repeating-linear-gradient');}
 }
}
async function names(page,side){return(await page.locator(`${PITCH} .match-pitches__player[data-team-index="${side}"] .match-pitches__player-name`).allTextContents()).sort();}
async function position(page){return player(page).evaluate(node=>({x:node.style.getPropertyValue('--player-x'),y:node.style.getPropertyValue('--player-y')}));}
async function drag(page){const button=handle(page);await button.scrollIntoViewIfNeeded();const box=await button.boundingBox();expect(box).not.toBeNull();const x=box.x+box.width/2,y=box.y+Math.min(18,box.height/2);await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+30,y+14,{steps:6});await page.mouse.up();}
async function attach(page,run,info,label,extra={}){const current=await preserve(page,run);await h.attach(info,label,{scope:'Actual portal, app, panel and club renderer; synthetic public sports transport, crests and guest service only.',appURL:run.appURL,seedSha256:run.data.seedSha256,serviceSha256:run.serviceSha256,transport:run.transport,current,...extra});}
test.beforeEach(async({browser},info)=>{await h.attach(info,'environment',{browser:info.project.name,version:browser.version(),sourceRef:process.env.CUX_SOURCE_REF,runtimeRef:process.env.CUX_RUNTIME_REF,platform:process.platform,noRealGoogleFirebaseCounter:true,syntheticReportingPlayersAndCrests:true});});

test('vinte clubes mantêm escudos só nos cabeçalhos e botões brilhantes com cores, listras e goleiros distintos',async({page,context},info)=>{
 const run=await open(page,context),seen=new Set(),records=[],captured=new Set();
 for(const match of run.data.matches){
  await select(page,match);await expect(page.locator(PITCH+' .match-pitches__club-crest[data-logo-state="loaded"]')).toHaveCount(2);const value=await identities(page);assertIdentity(value,match);records.push({eventId:match.eventId,...value});
  for(let side=0;side<2;side++){seen.add((side?match.awayClub:match.homeClub).id);expect(await names(page,side)).toEqual(match.teams[side].players.map(p=>p.name).sort());}
  const highlight=[match.homeClub.id,match.awayClub.id].find(id=>['flamengo','athletico-pr','cruzeiro','palmeiras'].includes(id));if(highlight&&!captured.has(highlight)){captured.add(highlight);await h.screenshot(page,info,'club-'+highlight+'-1280',page.locator(GRAPHIC));}
 }
 expect(seen.size).toBe(20);expect([...captured].sort()).toEqual(['athletico-pr','cruzeiro','flamengo','palmeiras']);await attach(page,run,info,'twenty-club-identity',{clubs:[...seen].sort(),records});
});

test('falha de escudo preserva o nome; teclado, arraste e ampliação não alteram autoria nem palpites',async({page,context},info)=>{
 const run=await open(page,context,{width:390,broken:true}),match=run.data.matches[0];await expect(page.locator(PITCH+' .match-pitches__club-crest[data-logo-state="fallback"]')).toHaveCount(1);await expect(page.locator(PITCH+' .match-pitches__club-crest[data-logo-state="loaded"]')).toHaveCount(1);
 const before=await preserve(page,run),identity=await identities(page);assertIdentity(identity,match,{broken:true});const original=await position(page);await handle(page).focus();await expect(handle(page)).toHaveAttribute('aria-keyshortcuts','ArrowLeft ArrowRight ArrowUp ArrowDown');await handle(page).press('ArrowRight');await expect.poll(()=>position(page)).not.toEqual(original);const afterKey=await position(page);await drag(page);await expect.poll(()=>position(page)).not.toEqual(afterKey);await expect(page.locator(PITCH+' .match-pitches__graphic-tools-status')).toContainText('salvo neste navegador');
 const toggle=page.locator(GRAPHIC+' .match-pitches__graphic-tools .match-pitches__action').first();await toggle.click();await expect.poll(()=>page.locator(GRAPHIC).evaluate(node=>document.fullscreenElement===node||node.classList.contains('match-pitches__graphic--expanded'))).toBe(true);await toggle.click();await expect.poll(()=>page.locator(GRAPHIC).evaluate(node=>Boolean(document.fullscreenElement)||node.classList.contains('match-pitches__graphic--expanded'))).toBe(false);
 const after=await preserve(page,run),changed=[...new Set([...Object.keys(before.storage),...Object.keys(after.storage)])].filter(key=>before.storage[key]!==after.storage[key]),authorChanges=changed.filter(key=>!/^catimba:(?:live-match:v1:|scoreboard:|standings:|championship-standings:)/.test(key));expect(authorChanges).toHaveLength(1);expect(authorChanges[0]).toMatch(/^catimba:table-matchday-layout:v1:/);for(let side=0;side<2;side++)expect(await names(page,side)).toEqual(match.teams[side].players.map(p=>p.name).sort());expect(run.transport.crests.some(row=>row.failed&&row.id===String(match.homeClub.espnId))).toBe(true);
 await h.screenshot(page,info,'fallback-and-local-drag-390',page.locator(GRAPHIC));await attach(page,run,info,'fallback-keyboard-drag-fullscreen',{identity,changedAuthoringKeys:authorChanges});
});

test('cinco larguras e duas paletas preservam cores, cabeçalhos, toque e indicador único do seletor',async({page,context},info)=>{
 const run=await open(page,context),match=run.data.matches.find(row=>[row.homeClub.id,row.awayClub.id].includes('internacional'));await select(page,match);const measurements=[];
 for(const palette of ['default','alternate']){
  if(palette==='alternate')await page.addStyleTag({content:ALTERNATE});
  for(const width of [240,320,390,768,1280]){
   await page.setViewportSize({width,height:900});await page.locator(GRAPHIC).scrollIntoViewIfNeeded();const value=await page.locator(PITCH).evaluate(root=>{
    const r=node=>{const b=node.getBoundingClientRect();return{left:b.left,right:b.right,width:b.width,height:b.height};},select=getComputedStyle(document.querySelector('.table-matchday__select'));
    return{width:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,overflow:[getComputedStyle(document.documentElement).overflowX,getComputedStyle(document.body).overflowX],pitch:r(root),select:{appearance:select.appearance,repeat:select.backgroundRepeat,image:select.backgroundImage},targets:[...document.querySelectorAll('.table-matchday :is(button,select,summary)')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').map(n=>({label:n.getAttribute('aria-label')||n.textContent.slice(0,70),...r(n),client:n.clientWidth,scroll:n.scrollWidth,tool:Boolean(n.closest('.match-pitches__graphic-tools'))})),local:[...root.querySelectorAll('.match-pitches__scroll')].map(n=>({client:n.clientWidth,scroll:n.scrollWidth,overflow:getComputedStyle(n).overflowX})),cards:[...root.querySelectorAll('.match-pitches__team')].map(n=>({...r(n),client:n.clientWidth,scroll:n.scrollWidth})),background:getComputedStyle(root.querySelector('.match-pitches__team')).backgroundColor};
   });
   expect(value.scroll).toBeLessThanOrEqual(value.client+1);expect(value.pitch.left).toBeGreaterThanOrEqual(-1);expect(value.pitch.right).toBeLessThanOrEqual(value.client+1);for(const overflow of value.overflow)expect(['hidden','clip']).not.toContain(overflow);expect(value.select.appearance).toBe('none');expect(value.select.repeat).toBe('no-repeat');expect((value.select.image.match(/url\(/g)||[]).length).toBe(1);
   for(const target of value.targets){expect(target.width,'Touch width '+target.label).toBeGreaterThanOrEqual(44);expect(target.height,'Touch height '+target.label).toBeGreaterThanOrEqual(44);if(target.tool)expect(target.scroll,'Entire graphic control label '+target.label).toBeLessThanOrEqual(target.client+1);}for(const local of value.local){expect(['auto','scroll']).toContain(local.overflow);expect(local.client).toBeGreaterThan(0);}for(const card of value.cards){expect(card.right).toBeLessThanOrEqual(value.client+1);expect(card.left).toBeGreaterThanOrEqual(-1);expect(card.scroll).toBeLessThanOrEqual(card.client+1);}
   const identity=await identities(page);assertIdentity(identity,match);measurements.push({palette,...value,identity});
   if([240,390,1280].includes(width))await h.screenshot(page,info,palette+'-'+width,page.locator(GRAPHIC));
  }
 }
 expect(measurements.find(row=>row.palette==='default').background).not.toBe(measurements.find(row=>row.palette==='alternate').background);await attach(page,run,info,'responsive-club-identity',{measurements});
});
