const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {validateNews,validateEditorial,readJSON}=require('./build-reading-edition.cjs');
async function selectSummaryTargets(news,editorial,{now=Date.now(),limit=4}={}){
 if(!Number.isInteger(limit)||limit<1||limit>6)throw Error('Lote deve conter de uma a seis matérias.');
 validateNews(news);const own=validateEditorial(editorial),byUrl=new Map(own.map(x=>[x.url,x])),home=await import(pathToFileURL(path.resolve(__dirname,'../news-home.js')).href),edition=home.selectHomeEdition(news.items,{now,direct:true}),ordered=[...edition.highlights,...edition.regions.flatMap(x=>x.items),...edition.recentItems,...news.items],seen=new Set(),pending=[];
 for(const item of ordered){if(seen.has(item.url))continue;seen.add(item.url);const previous=byUrl.get(item.url);if(previous&&!previous.summaryMethod)continue;if(previous?.sourceTitle===item.title&&Date.parse(previous.sourcePublishedAt)===Date.parse(item.publishedAt))continue;if(item.sourceId!=='ge'||!item.url.includes('/noticia/')||!['futebol','palmeiras'].includes(item.topic)||now-Date.parse(item.publishedAt)>7*24*3600000||Date.parse(item.publishedAt)>now)continue;pending.push({url:item.url,title:item.title,publishedAt:item.publishedAt});}
 const priority=pending.slice(0,Math.min(2,limit)),rest=pending.slice(priority.length),slots=limit-priority.length,rotation=[],rows=[],cycle=Math.floor(now/(20*60000));
 if(slots&&rest.length){const start=cycle%rest.length;for(let i=0;i<Math.min(slots,rest.length);i++)rotation.push(rest[(start+i)%rest.length]);if(priority.length===2&&cycle%2)priority.reverse();}
 for(let i=0;i<Math.max(priority.length,rotation.length);i++){if(priority[i])rows.push(priority[i]);if(rotation[i])rows.push(rotation[i]);}
 return rows;
}
async function main(){const rows=await selectSummaryTargets(readJSON('news-data.json'),readJSON('news-editorial-data.json'));fs.mkdirSync('output',{recursive:true});fs.writeFileSync('output/news-summary-targets.json',JSON.stringify(rows,null,2)+'\n');fs.writeFileSync('output/news-generated-summaries.json',JSON.stringify({version:1,items:[]})+'\n');if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'has_targets='+String(rows.length>0)+'\n');console.log(JSON.stringify({summaryTargets:rows.length,urls:rows.map(x=>x.url)}));}
module.exports={selectSummaryTargets};if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
