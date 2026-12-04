'use strict';
const {test,expect}=require('@playwright/test'),h=require('./news-refresh-harness.cjs');
test('Capa atual e Jornal da manhã: dados imutáveis, três recentes e player somente por clique',async({context,page},info)=>{
 const run=await h.install(context,page),evidence={scope:'Actual runtime index/news selector/Jornal module. Immutable real news and editorial data, runtime Jornal seed, official poster fixture, synthetic Auth/counters/player document. No real browser services or writes.',clock:run.sourceClock,fixtures:run.fixtureManifest};
 const jornal=page.locator('#jornal-expresso'),poster=jornal.locator('[data-jornal-expresso-poster]'),headline=jornal.locator('[data-jornal-expresso-headline]'),watch=jornal.locator('[data-jornal-expresso-youtube]'),play=jornal.locator('[data-jornal-expresso-play]'),close=jornal.locator('[data-jornal-expresso-close]'),frame=jornal.locator('iframe'),featured=page.locator('.news-featured'),cards=page.locator('.news-featured-list > article.news-card');
 const noOverflow=async()=>{const value=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));expect(value.scrollWidth).toBeLessThanOrEqual(value.viewport+1);return value;};
 const rect=async locator=>locator.evaluate(node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,viewport:document.documentElement.clientWidth,text:node.textContent,display:getComputedStyle(node).display};});
 const assertJornal=async()=>{
  await expect(jornal).toBeVisible();await expect(headline).toHaveText(h.TITLE);await expect(watch).toHaveAttribute('href',h.WATCH);await expect(poster).toHaveAttribute('src',h.POSTER);
  await expect.poll(()=>poster.evaluate(node=>node.complete&&node.naturalWidth>0)).toBe(true);
  const image=await poster.evaluate(node=>({width:node.naturalWidth,height:node.naturalHeight,complete:node.complete}));expect(image.width).toBe(320);expect(image.height).toBe(180);
  const box=await rect(jornal),title=await rect(headline);expect(box.width).toBeGreaterThan(0);expect(box.right).toBeLessThanOrEqual(box.viewport+1);expect(title.width).toBeGreaterThan(0);expect(title.right).toBeLessThanOrEqual(title.viewport+1);
  return{box,title,image,overflow:await noOverflow()};
 };
 const assertCover=async()=>{
  await expect(cards).toHaveCount(4);const rows=[];
  for(let index=0;index<4;index++){
   const card=cards.nth(index),expected=run.expected[index];await expect(card).toHaveAttribute('data-news-id',expected.id);await expect(card.locator('time')).toHaveAttribute('datetime',expected.publishedAt);
   const title=card.locator('.news-headline');await title.scrollIntoViewIfNeeded();await expect(title).toBeVisible();const box=await rect(title);expect(box.text.trim().length).toBeGreaterThan(0);expect(box.height).toBeGreaterThan(0);expect(box.width).toBeGreaterThan(0);expect(box.x).toBeGreaterThanOrEqual(-1);expect(box.right).toBeLessThanOrEqual(box.viewport+1);
   const source=run.news.items.find(row=>row.url===expected.url);expect(source).toBeTruthy();expect(Date.parse(expected.publishedAt)).toBe(Date.parse(source.publishedAt));
   const published=Date.parse(expected.publishedAt);expect(published).toBeLessThanOrEqual(run.testNow);
   if(index<3)expect(published).toBeGreaterThanOrEqual(run.testNow-12*3600000);
   else{expect(published).toBeLessThan(run.testNow-12*3600000);expect(published).toBeGreaterThanOrEqual(run.testNow-48*3600000);expect(expected.impact.current).toBe(true);expect(expected.impact.lowPriority).toBe(false);expect(expected.impact.importance).toBeGreaterThanOrEqual(80);}
   rows.push({...expected,originalPublishedAt:source.publishedAt,headline:box});
  }
  expect(new Set(rows.map(row=>row.id)).size).toBe(4);return{rows,overflow:await noOverflow()};
 };
 try{
  await page.goto('/?secao=news',{waitUntil:'domcontentloaded'});await expect(jornal).toBeVisible();await expect(cards).toHaveCount(4);
  await expect.poll(()=>cards.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-news-id')))).toEqual(run.expected.map(row=>row.id));
  await expect.poll(()=>Boolean(run.transport.jornalResponses.find(row=>row.kind==='local'&&row.id===h.VIDEO))).toBe(true);
  await expect.poll(()=>Boolean(run.transport.jornalResponses.find(row=>row.kind==='remote'&&row.id==='LA5RKz6Tk0c'))).toBe(true);
  await expect.poll(()=>page.evaluate(()=>Boolean(window.__integratedServiceQA))).toBe(true);
  evidence.initial=await h.inspect(page);expect(evidence.initial.entries).toEqual(run.markers);expect(evidence.initial.now).toBe(run.testNow);expect(evidence.initial.iframeCount).toBe(0);expect(run.transport.playerRequests).toHaveLength(0);
  evidence.jornalByWidth={};evidence.coverByWidth={};
  for(const width of[1280,390]){
   await page.setViewportSize({width,height:width===1280?1000:844});await jornal.evaluate(node=>node.scrollIntoView({block:'start'}));evidence.jornalByWidth[width]=await assertJornal();await h.capture(page,info,'jornal-manha-'+width);
   evidence.coverByWidth[width]=await assertCover();await featured.evaluate(node=>node.scrollIntoView({block:'start'}));await expect(cards.first().locator('.news-headline')).toBeVisible();await h.capture(page,info,'capa-recente-'+width);
  }
  // The actual loader sees the runtime seed and an older valid remote edition.
  // An old response must not replace the new morning headline or poster.
  await jornal.evaluate(node=>node.scrollIntoView({block:'start'}));await assertJornal();await expect(frame).toHaveCount(0);await expect(play).toBeVisible();expect(run.transport.playerRequests).toHaveLength(0);
  await play.click();await expect(frame).toHaveCount(1);await expect(frame).toHaveAttribute('src',h.EMBED);await expect(frame).not.toHaveAttribute('src',/autoplay/);await expect(close).toBeVisible();
  await expect.poll(()=>run.transport.playerRequests.filter(row=>row.type==='document').length).toBe(1);expect(run.transport.playerRequests.find(row=>row.type==='document').url).toBe(h.EMBED);
  await close.click();await expect(frame).toHaveCount(0);await assertJornal();evidence.player={beforeClick:0,afterClick:1,afterClose:0,url:h.EMBED,realPlayback:false};
  evidence.final=await h.inspect(page);expect(evidence.final.entries).toEqual(run.markers);expect(evidence.final.iframeCount).toBe(0);expect(evidence.final.service.calls).toHaveLength(0);expect(evidence.final.service.stats.popupCalls).toBe(0);expect(evidence.final.service.stats.signoutCalls).toBe(0);
  expect(run.transport.writes).toEqual([]);expect(run.transport.authRequests).toEqual([]);expect(run.transport.assetErrors).toEqual([]);expect(run.transport.pageErrors).toEqual([]);
  expect(run.transport.counterRequests.length).toBeGreaterThan(0);expect(run.transport.counterRequests.every(row=>row.readOnly==='true'&&row.method==='GET')).toBe(true);
  expect(run.transport.posterRequests.length).toBeGreaterThan(0);expect(new Set(run.transport.modules.news).size).toBe(1);expect(new Set(run.transport.modules.home).size).toBe(1);expect(new Set(run.transport.modules.jornal).size).toBe(1);expect(new Set(run.transport.modules.jornalData).size).toBe(1);
  evidence.transport=run.transport;evidence.result={ok:true,firstThreeWithin12Hours:true,fourthValidPriorWithin48Hours:true,sourceDatesPreserved:true,officialJornalPoster:true,olderRemoteDidNotDowngrade:true,framesRequireClick:true,markersPreserved:true,networkWrites:0,realAuth:false,realNewsPhotos:false};await h.attach(info,'news-refresh-proof',evidence);
 }catch(error){evidence.transport=run.transport;evidence.failure={name:error.name,message:error.message};try{evidence.final=await h.inspect(page);}catch{}await h.attach(info,'news-refresh-failure',evidence);throw error;}
});
