'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const SIX=6*3600000,FORTY_EIGHT=48*3600000;
function validateSelection(news,edition,{now=Date.now(),allowedClubIds,primaryClubIds,isSportingException}={}){
 if(!Number.isFinite(now)||!Array.isArray(news?.items)||!Array.isArray(edition?.highlights)||!Array.isArray(edition?.regions)||!Array.isArray(edition?.recentItems)||!Array.isArray(allowedClubIds)||!allowedClubIds.length||!Array.isArray(primaryClubIds)||!primaryClubIds.length||typeof isSportingException!=='function')throw Error('home-validation-context');
 const allowed=new Set(allowedClubIds),primary=new Set(primaryClubIds),source=new Map(news.items.map(x=>[x.url,x])),seen=new Set();let count=0;
 const inspect=(item,role)=>{const original=source.get(item?.url);if(!original||JSON.stringify(original)!==JSON.stringify(item))throw Error('home-source-mismatch');const age=now-Date.parse(item.publishedAt);if(!Number.isFinite(age)||age<0)throw Error('home-date-invalid');if(!(item.clubIds||[]).some(id=>allowed.has(id)))throw Error('home-club-not-allowed');if(role!=='region'&&!(item.clubIds||[]).some(id=>primary.has(id)))throw Error('home-club-not-primary');if(age>SIX&&!(role==='highlight'&&age<=FORTY_EIGHT&&isSportingException(item)))throw Error('home-story-not-current');if(seen.has(item.url))throw Error('home-duplicate');seen.add(item.url);count++;};
 if(edition.highlights.length>4)throw Error('home-highlight-limit');for(const item of edition.highlights)inspect(item,'highlight');for(const group of edition.regions){if(!Array.isArray(group.items))throw Error('home-region-invalid');for(const item of group.items)inspect(item,'region');}for(const item of edition.recentItems)if(!seen.has(item.url))inspect(item,'latest');
 return{ok:true,checkedAt:new Date(now).toISOString(),visibleEligible:count,highlights:edition.highlights.map(x=>({url:x.url,title:x.title,publishedAt:x.publishedAt})),regions:edition.regions.map(x=>({id:x.id,count:x.items.length})),empty:count===0};
}
async function main(){
 const root=path.resolve(__dirname,'..'),news=JSON.parse(fs.readFileSync(path.join(root,'news-data.json'),'utf8')),{validateNews}=require(path.join(root,'scripts/build-reading-edition.cjs'));validateNews(news);
 const home=await import(pathToFileURL(path.join(root,'news-home.js')).href),impact=await import(pathToFileURL(path.join(root,'news-impact.js')).href),now=Date.now(),before=JSON.stringify(news),edition=home.selectHomeEdition(news.items,{now,direct:true});
 const report=validateSelection(news,edition,{now,allowedClubIds:home.DIRECT_HOME_CLUB_IDS,primaryClubIds:home.PRIMARY_HOME_CLUB_IDS,isSportingException:item=>{const info=impact.getNewsImpact(item,{now});return info.current&&!info.lowPriority&&(info.postRoundKind==='champion'||impact.isContinentalPreparation(item,{now})||home.isCurrentHomeRunnerUp(item,{now}));}});
 if(JSON.stringify(news)!==before)throw Error('home-source-was-mutated');fs.mkdirSync(path.join(root,'output'),{recursive:true});fs.writeFileSync(path.join(root,'output/home-selection-validation.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));return report;
}
module.exports={validateSelection,main};if(require.main===module)main().catch(error=>{console.error('Validação da capa falhou: '+error.message);process.exitCode=1;});
