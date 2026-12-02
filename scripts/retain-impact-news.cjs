#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {validateNews,readJSON,serialize,MAX_NEWS}=require('./build-reading-edition.cjs');
const WEEK=7*86400000;
const key=value=>{const url=new URL(value);url.search='';url.hash='';return url.href;};
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
function validateCuration(policy){
 if(!object(policy)||policy.version!==1||!Array.isArray(policy.items)||policy.items.length>50)throw Error('Curadoria inválida.');
 const seen=new Set();for(const row of policy.items){
  if(!object(row)||Object.keys(row).some(k=>!['expiresAt','news'].includes(k))||!Number.isFinite(Date.parse(row.expiresAt)))throw Error('Validade da curadoria inválida.');
  const item=row.news;validateNews({version:1,maxItems:1800,updatedAt:row.expiresAt,items:[item]});
  if(!Array.isArray(item.clubIds)||item.clubIds.length>20||item.clubIds.some(id=>typeof id!=='string'||!id||id.length>100)||typeof item.id!=='string'||item.id.length>2000)throw Error('Identificação da matéria inválida.');
  if(item.imageUrl){let image;try{image=new URL(item.imageUrl);}catch{throw Error('Imagem de curadoria inválida.');}if(image.protocol!=='https:'||image.hostname!=='s2-ge.glbimg.com'||image.username||image.password||image.port||typeof item.imageCredit!=='string'||!item.imageCredit.trim())throw Error('Imagem e crédito da curadoria inválidos.');}
  if(seen.has(key(item.url)))throw Error('Curadoria duplicada.');seen.add(key(item.url));
  const interval=Date.parse(row.expiresAt)-Date.parse(item.publishedAt);if(interval<=0||interval>WEEK)throw Error('Curadoria fora da semana.');
 }
 return policy;
}
async function retainImpactNews(current,previous,policy,{now=Date.now()}={}){
 validateNews(current);validateNews(previous);validateCuration(policy);if(!Number.isFinite(now))throw Error('Relógio inválido.');
 const {isImportantImpact,scoreNewsImpact}=await import(pathToFileURL(path.resolve(__dirname,'../news-impact.js')).href);
 const eligible=item=>{const stamp=Date.parse(item.publishedAt);return Number.isFinite(stamp)&&stamp>=now-WEEK&&stamp<=now+300000;};
 const selected=new Map(),stats={current:current.items.length,addedFromPrevious:0,addedFromCuration:0,enrichedImages:0,expiredOrFuture:0,trimmed:0};
 for(const item of current.items){if(eligible(item))selected.set(key(item.url),item);else stats.expiredOrFuture++;}
 for(const item of previous.items){if(!eligible(item)||!isImportantImpact(item,{now})||selected.has(key(item.url)))continue;selected.set(key(item.url),item);stats.addedFromPrevious++;}
 for(const row of policy.items){const item=row.news;if(now>=Date.parse(row.expiresAt)||!eligible(item))continue;const prior=selected.get(key(item.url));if(prior){if(item.imageUrl&&(!prior.imageUrl||!prior.imageCredit||/cr[eé]dito n[aã]o informado/i.test(prior.imageCredit))){selected.set(key(item.url),{...prior,imageUrl:item.imageUrl,imageCredit:item.imageCredit});stats.enrichedImages++;}continue;}selected.set(key(item.url),item);stats.addedFromCuration++;}
 let items=[...selected.values()];
 if(items.length>MAX_NEWS){items.sort((a,b)=>Number(isImportantImpact(b,{now}))-Number(isImportantImpact(a,{now}))||scoreNewsImpact(b,{now})-scoreNewsImpact(a,{now})||Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||key(a.url).localeCompare(key(b.url)));stats.trimmed=items.length-MAX_NEWS;items=items.slice(0,MAX_NEWS);}
 items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||key(a.url).localeCompare(key(b.url)));
 const news={...current,items};validateNews(news);return{news,stats:{...stats,output:items.length}};
}
function parseArgs(args){const result={news:'news-data.json',previous:'output/news-feed-baseline/news-data.json',curation:'news-curation-data.json',output:null};const seen=new Set();for(let i=0;i<args.length;i++){const arg=args[i];if(!['--news','--previous','--curation','--output'].includes(arg)||seen.has(arg)||!args[i+1]||args[i+1].startsWith('--'))throw Error('Opções: --news --previous --curation --output.');seen.add(arg);result[arg.slice(2)]=args[++i];}result.output||=result.news;return result;}
async function main(args=process.argv.slice(2)){
 const options=parseArgs(args);if(path.resolve(options.previous)===path.resolve(options.output)||path.resolve(options.curation)===path.resolve(options.output))throw Error('A saída não pode substituir a origem ou a curadoria.');
 const {news,stats}=await retainImpactNews(readJSON(options.news),readJSON(options.previous),readJSON(options.curation));
 const text=serialize(news);if(Buffer.byteLength(text)>4000000)throw Error('Seleção excessiva.');fs.writeFileSync(options.output,text,'utf8');console.log(JSON.stringify({retention:stats,publicationDatesPreserved:true,usesAI:false}));
}
module.exports={retainImpactNews,validateCuration,parseArgs,main};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
