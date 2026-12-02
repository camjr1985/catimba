'use strict';
const{test,expect}=require('@playwright/test');
const h=require('./news-context-harness.cjs');
const sorted=values=>[...values].sort();
async function selected(page,id,label){
 await expect.poll(()=>new URL(page.url()).searchParams.get('clube')||'').toBe(id);
 await expect(page.locator('.news-results-heading')).toHaveText('Últimas do '+label);
 await expect(page.locator('.news-featured > h3')).toHaveText('Destaques · '+label);
 await expect(page.locator('#club-selection > summary')).toContainText(label);
}
async function choose(page,name){
 const picker=page.locator('#club-selection');
 if(!await picker.evaluate(node=>node.open))await picker.locator(':scope > summary').click();
 await picker.getByRole('searchbox',{name:'Buscar clube',exact:true}).fill(name);
 await picker.getByRole('button',{name:'Notícias do '+name,exact:true}).click();
 await expect(picker).not.toHaveAttribute('open','');
}
async function contextProof(page,ids,{featuredIds=ids.slice(0,3),gridIds=[]}={}){
 const proof=await page.evaluate(()=>{
  const root=document.querySelector('.news-room'),featured=root.querySelector('.news-featured'),picker=document.querySelector('#club-selection'),heading=root.querySelector('.news-results-heading'),count=root.querySelector('.news-count'),list=root.querySelector('.news-grid'),toolbar=root.querySelector('.news-toolbar'),more=root.querySelector('.news-more');
  const before=(a,b)=>Boolean(a&&b&&(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING));
  const cards=[...root.querySelectorAll('article.news-card')];
  const auxiliaries=['.portal-audience','#brand-ad-slot','.news-club-shortcuts'].map(selector=>{const node=root.querySelector(selector);return{selector,present:Boolean(node),featuredBefore:before(featured,node),listBefore:before(list,node),moreBefore:before(more,node)};});
  return{home:document.body.dataset.newsHome,ids:cards.map(node=>node.dataset.newsId),featuredIds:[...featured.querySelectorAll('article.news-card')].map(node=>node.dataset.newsId),gridIds:[...list.querySelectorAll('article.news-card')].map(node=>node.dataset.newsId),pickerBeforeHeading:before(picker,heading),toolbarBeforeHeading:before(toolbar,heading),headingImmediatelyAfterToolbar:toolbar.nextElementSibling===heading,resultsGap:heading.getBoundingClientRect().top-toolbar.getBoundingClientRect().bottom,consecutiveResults:heading.nextElementSibling===count&&count.nextElementSibling===featured&&featured.nextElementSibling===list&&list.nextElementSibling===more,auxiliaries,headingBeforeCount:before(heading,count),countBeforeFeatured:before(count,featured),featuredBeforeList:before(featured,list),featuredBeforePicker:before(featured,picker),featuredVisible:!featured.hidden,heading:heading.textContent,count:count.textContent};
 });
 expect(proof.home).toBe('false');expect(proof.ids).toHaveLength(ids.length);expect(new Set(proof.ids).size).toBe(ids.length);expect(sorted(proof.ids)).toEqual(sorted(ids));expect(sorted(proof.featuredIds)).toEqual(sorted(featuredIds));expect(sorted(proof.gridIds)).toEqual(sorted(gridIds));
 expect(proof.pickerBeforeHeading).toBe(true);expect(proof.toolbarBeforeHeading).toBe(true);expect(proof.headingBeforeCount).toBe(true);expect(proof.countBeforeFeatured).toBe(true);expect(proof.featuredBeforeList).toBe(true);expect(proof.featuredBeforePicker).toBe(false);expect(proof.featuredVisible).toBe(true);
 expect(proof.headingImmediatelyAfterToolbar).toBe(true);expect(proof.consecutiveResults).toBe(true);expect(proof.resultsGap).toBeGreaterThanOrEqual(-1);expect(proof.resultsGap).toBeLessThanOrEqual(32);
 for(const auxiliary of proof.auxiliaries){expect(auxiliary.present).toBe(true);expect(auxiliary.featuredBefore).toBe(true);expect(auxiliary.listBefore).toBe(true);expect(auxiliary.moreBefore).toBe(true);}
 return proof;
}
async function geometry(page){
 const value=await page.evaluate(()=>{
  const width=document.documentElement.clientWidth,scrollWidth=document.documentElement.scrollWidth;
  const nodes=[...document.querySelectorAll('.news-room,.news-featured,.news-results-heading,.news-toolbar,.news-card,.news-actions,.news-actions>*')].filter(node=>{const style=getComputedStyle(node),r=node.getBoundingClientRect();return style.display!=='none'&&style.visibility!=='hidden'&&r.width>0&&r.height>0;});
  return{width,scrollWidth,bad:nodes.map(node=>{const r=node.getBoundingClientRect();return{tag:node.tagName,cls:node.className,left:r.left,right:r.right,width:r.width};}).filter(r=>r.left< -1||r.right>width+1)};
 });
 expect(value.scrollWidth).toBeLessThanOrEqual(value.width+1);expect(value.bad).toEqual([]);return value;
}
async function homeProof(page){
 await expect.poll(()=>new URL(page.url()).searchParams.get('clube')||'').toBe('');
 await expect(page.locator('body')).toHaveAttribute('data-news-home','true');
 await page.evaluate(()=>window.scrollTo(0,0));
 const value=await page.evaluate(()=>{
  const root=document.querySelector('.news-room'),featured=root.querySelector('.news-featured'),picker=document.querySelector('#club-selection'),heading=root.querySelector('.news-results-heading'),coverage=root.querySelector('.news-coverage'),lead=featured.querySelector('.news-card--lead'),r=lead.getBoundingClientRect();
  const before=(a,b)=>Boolean(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);
  return{homeOrder:[...root.children].map(node=>({tag:node.tagName,id:node.id,className:node.className})),coverageBeforeFeatured:before(coverage,featured),featuredBeforePicker:before(featured,picker),featuredBeforeResults:before(featured,heading),lead:{top:r.top,bottom:r.bottom},viewport:innerHeight,featuredIds:[...featured.querySelectorAll('article.news-card')].map(node=>node.dataset.newsId)};
 });
 expect(value.coverageBeforeFeatured).toBe(true);expect(value.featuredBeforePicker).toBe(true);expect(value.featuredBeforeResults).toBe(true);expect(value.featuredIds).toHaveLength(3);expect(value.lead.top).toBeGreaterThanOrEqual(0);expect(value.lead.top).toBeLessThan(value.viewport-44);return value;
}
async function skipLinkProof(page){
 const value=await page.evaluate(()=>{
  const node=document.querySelector('.skip-link');if(!node)throw Error('Missing skip link.');
  const active=document.activeElement,style=getComputedStyle(node),r=node.getBoundingClientRect();
  return{activeElement:active?{tag:active.tagName,id:active.id,className:active.className}:null,activeIsSkip:active===node,matchesFocus:node.matches(':focus'),position:style.position,transform:style.transform,display:style.display,visibility:style.visibility,rect:{top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight},scroll:{x:scrollX,y:scrollY}};
 });
 expect(value.activeIsSkip).toBe(value.matchesFocus);
 // Observe the actual DOM and viewport. Never blur, hide, restyle or focus the
 // link: an unexpected visible link must fail instead of being masked.
 if(!value.matchesFocus)expect(value.rect.bottom).toBeLessThanOrEqual(0);
 return value;
}
test('Club news retains one context across old cache repair, selection, history and clear',async({context,page},info)=>{
 const run=await h.install(context,page),evidence={};
 try{
  await h.boot(page,run);
  await expect.poll(()=>run.transport.freshRequests.length).toBe(2);
  expect(run.transport.freshRequests.every(row=>row.held&&!row.fulfilled)).toBe(true);
  const before=await h.inspect(page,run);expect(before.entries).toEqual(run.data.preservedEntries);expect(before.state).toEqual(run.initial.state);expect(before.cache.updatedAt).toEqual(run.data.old.updatedAt);expect(before.cache.normalizationRevision).toBeUndefined();expect(before.cache.items.filter(row=>run.data.ids.central.includes(row.id)&&row.clubIds?.includes(h.CENTRAL))).toHaveLength(0);evidence.before=before;evidence.initialHome=await homeProof(page);
  // An actual picker click creates hasInteracted and a URL/history entry while
  // both same-edition HTTP sources are still held. No programmatic route seam.
  await choose(page,'Flamengo');await selected(page,'flamengo','Flamengo');
  evidence.flamengoBeforeFresh=await contextProof(page,run.data.ids.flamengoFeatured);await expect(page.locator('.news-count')).toContainText('4 notícias');await expect(page.getByRole('button',{name:'Ver mais notícias',exact:true})).toBeVisible();
  expect(run.transport.freshRequests.every(row=>!row.fulfilled)).toBe(true);
  run.controls.releaseFresh();
  await expect.poll(async()=>{const value=await h.inspect(page,run);return value.cache?.items.filter(row=>run.data.ids.central.includes(row.id)&&row.clubIds?.includes(h.CENTRAL)).length||0;}).toBe(2);
  await expect(page.locator('.news-update-available')).toBeHidden();
  const repaired=await h.inspect(page,run);expect(repaired.cache.updatedAt).toBe(run.data.old.updatedAt);expect(repaired.cache.normalizationRevision).toBe(2);expect(repaired.cache.items).toHaveLength(run.data.old.items.length);expect(repaired.entries).toEqual(run.data.preservedEntries);expect(repaired.state).toEqual(before.state);expect(run.transport.freshRequests.every(row=>row.fulfilled)).toBe(true);
  await selected(page,'flamengo','Flamengo');evidence.flamengoAfterFresh=await contextProof(page,run.data.ids.flamengoFeatured);evidence.flamengoInitialGeometry390=await geometry(page);
  // Exercise the real candidate normalizer with raw regional provenance. NBA
  // and ex-club syndication are explicitly negative, not merely hidden by limit.
  evidence.normalization=await page.evaluate(({fresh,central,nba,exClub})=>{const news=globalThis.__newsContextQA.news,data=news.normalizeNews(fresh);return{central:news.filterNews(data.items,{clubId:central}).map(row=>row.id),flamengo:news.filterNews(data.items,{clubId:'flamengo'}).map(row=>row.id),nba:data.items.find(row=>row.id===nba)?.clubIds,exClub:data.items.find(row=>row.id===exClub)?.clubIds};},{fresh:run.data.fresh,central:h.CENTRAL,nba:run.data.ids.nba,exClub:run.data.ids.exClub});
  expect(sorted(evidence.normalization.central)).toEqual(sorted(run.data.ids.central));expect(sorted(evidence.normalization.flamengo)).toEqual(sorted(run.data.ids.flamengo));expect(evidence.normalization.nba).toEqual([]);expect(evidence.normalization.exClub).toEqual([]);
  await page.getByRole('button',{name:'Ver mais notícias',exact:true}).click();
  const expanded={featuredIds:run.data.ids.flamengoFeatured,gridIds:[run.data.ids.flamengoMore]};
  evidence.flamengoExpanded=await contextProof(page,run.data.ids.flamengo,expanded);await expect(page.locator('.news-count')).toContainText('Mostrando 4');await expect(page.locator('.news-grid article.news-card')).toHaveCount(1);await expect(page.locator('.news-grid article.news-card .news-headline')).toHaveText('Flamengo confirma o próximo treino');evidence.flamengoGeometry390=await geometry(page);
  await page.locator('.news-results-heading').scrollIntoViewIfNeeded();evidence.skip390Before=await skipLinkProof(page);await h.screenshot(page,info,'flamengo-390-viewport-before');
  await h.screenshot(page,info,'flamengo-390',page.locator('.news-room'));
  evidence.skip390After=await skipLinkProof(page);await h.screenshot(page,info,'flamengo-390-viewport-after');
  await page.setViewportSize({width:1280,height:900});await selected(page,'flamengo','Flamengo');await contextProof(page,run.data.ids.flamengo,expanded);evidence.flamengoGeometry1280=await geometry(page);
  await page.locator('.news-results-heading').scrollIntoViewIfNeeded();evidence.skip1280Before=await skipLinkProof(page);await h.screenshot(page,info,'flamengo-1280-viewport-before');
  await h.screenshot(page,info,'flamengo-1280',page.locator('.news-room'));
  evidence.skip1280After=await skipLinkProof(page);await h.screenshot(page,info,'flamengo-1280-viewport-after');
  await page.setViewportSize({width:390,height:844});
  await choose(page,'Central de Caruaru');await selected(page,h.CENTRAL,'Central de Caruaru');evidence.central=await contextProof(page,run.data.ids.central);evidence.centralGeometry=await geometry(page);await expect(page.locator('.news-count')).toContainText('2 notícias');
  await page.locator('.news-results-heading').scrollIntoViewIfNeeded();await h.screenshot(page,info,'central-390');
  await page.goBack({waitUntil:'domcontentloaded'});await selected(page,'flamengo','Flamengo');evidence.back=await contextProof(page,run.data.ids.flamengo,expanded);
  await page.goForward({waitUntil:'domcontentloaded'});await selected(page,h.CENTRAL,'Central de Caruaru');evidence.forward=await contextProof(page,run.data.ids.central);
  await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();evidence.clearHome=await homeProof(page);for(const field of ['coverageBeforeFeatured','featuredBeforePicker','featuredBeforeResults'])expect(evidence.clearHome[field]).toBe(evidence.initialHome[field]);expect(evidence.clearHome.homeOrder).toEqual(evidence.initialHome.homeOrder);evidence.clearGeometry390=await geometry(page);await h.screenshot(page,info,'clear-home-390');
  await page.setViewportSize({width:1280,height:900});evidence.clearGeometry1280=await geometry(page);
  const final=await h.inspect(page,run);evidence.final=final;
  expect(final.entries).toEqual(run.data.preservedEntries);expect(final.state).toEqual(before.state);expect(final.service.auth).toEqual(before.service.auth);expect(final.service.records).toEqual(before.service.records);expect(final.service.receipts).toEqual([]);expect(final.service.calls).toEqual([]);expect(final.service.stats.popupCalls).toBe(0);expect(final.service.stats.signoutCalls).toBe(0);
  expect(run.transport.writes).toEqual([]);expect(run.transport.pageErrors).toEqual([]);expect(run.transport.assetErrors).toEqual([]);expect([...new Set(run.transport.appRequests)]).toEqual([run.appURL]);expect(run.transport.appRequests).toHaveLength(1);expect([...new Set(run.transport.newsRequests)]).toEqual([run.newsURL]);expect(run.transport.newsRequests).toHaveLength(1);expect(new Set(run.transport.serviceRequests).size).toBe(1);
 }finally{await h.attach(info,'news-context-evidence',{...evidence,transport:run.transport,singletons:{app:run.appURL,news:run.newsURL},serviceSha256:run.serviceSha256});}
});
