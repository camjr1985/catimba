'use strict';
const fs=require('node:fs'),path=require('node:path');
if(!process.env.CATIMBA_SOURCE_DIR||!process.env.CUX_ARTIFACTS_DIR)throw Error('Explicit source and artifacts required.');
require(path.join(process.env.CATIMBA_SOURCE_DIR,'qa/remote-only.cjs'))();
const {test,expect}=require('@playwright/test');
const {OFFICIAL_WIDGET}=require('./season-team-fixtures.cjs');
test('Widget oficial: uma leitura real, disponibilidade e temporada documentadas',async({page},info)=>{
 const report={kind:'official-widget-real-probe',source:OFFICIAL_WIDGET,sourceEvidence:'Official Sofascore Brasileirão2026 article dated2026-08-25 links this325/87678/rating iframe',requestedSeason:'2026',requestedSeasonId:87678,network:'normal browser; zero route interception; no alternate identity or API',http:[],requestFailures:[],consoleErrors:[],pageErrors:[],renderVerified:false,seasonTextVisible:false,objectiveFailure:null};
 page.on('response',response=>{const url=new URL(response.url());if(url.hostname==='widgets.sofascore.com')report.http.push({path:url.pathname,status:response.status(),mainDocument:response.request().resourceType()==='document'});});
 page.on('requestfailed',request=>{const url=new URL(request.url());report.requestFailures.push({host:url.hostname,path:url.pathname,error:request.failure()?.errorText||'unknown'});});
 page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text().slice(0,250));});
 page.on('pageerror',error=>report.pageErrors.push(error.message.slice(0,250)));
 const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'widget-real');fs.mkdirSync(dir,{recursive:true});
 try{
  await page.goto('/qa/season-team-widget-real.html',{waitUntil:'domcontentloaded'});
  await expect(page.locator('iframe')).toHaveAttribute('src',OFFICIAL_WIDGET);
  const iframe=page.frameLocator('iframe');
  await expect(iframe.locator('body')).toBeVisible({timeout:30000});
  await expect.poll(async()=>{try{return(await iframe.locator('body').innerText()).trim().length;}catch{return 0;}},{timeout:20000}).toBeGreaterThan(30);
  const text=await iframe.locator('body').innerText();
  const status=report.http.find(row=>row.mainDocument)?.status;
  report.httpStatus=status??null;report.seasonTextVisible=/\b2026\b/.test(text);report.ratingLikeVisible=/\b[3-9][.,]\d{1,2}\b/.test(text);report.headingVisible=/top players|melhores jogadores|rating|sofascore|nota/i.test(text);report.blockedText=/access denied|forbidden|captcha|verify you are human|challenge|not available|temporarily unavailable/i.test(text);
  if(status!==200)report.objectiveFailure='Official iframe did not return HTTP200.';
  else if(report.blockedText)report.objectiveFailure='Official iframe displayed an access/challenge/unavailable response.';
  else if(!report.ratingLikeVisible||!report.headingVisible)report.objectiveFailure='Official iframe did not expose a visible rating ranking.';
  else report.renderVerified=true;
 }catch(error){report.objectiveFailure='Official iframe inaccessible in normal Chromium: '+String(error.message||error).split('\n')[0].slice(0,200);}
 for(const width of [1280,390]){await page.setViewportSize({width,height:1000});const file=path.join(dir,'official-widget-'+width+'.png');await page.screenshot({path:file,fullPage:false});await info.attach('official-widget-'+width,{path:file,contentType:'image/png'});}
 report.finishedAt=new Date().toISOString();fs.writeFileSync(path.join(dir,'availability.json'),JSON.stringify(report,null,2)+'\n');await info.attach('availability.json',{body:Buffer.from(JSON.stringify(report,null,2)),contentType:'application/json'});
 // A source block is a real objective failure, never an expected failure or a synthetic pass.
 expect(report.objectiveFailure,JSON.stringify({http:report.http,failure:report.objectiveFailure})).toBeNull();
 expect(report.renderVerified).toBe(true);
});
