#!/usr/bin/env node
'use strict';
// Apply the same publication-clock policy used by the reader. No network or AI.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const {validateNews,readJSON,serialize}=require('./build-reading-edition.cjs');
const ZONES=Object.freeze({'America/Sao_Paulo':'Brasília','Europe/Lisbon':'Lisboa','America/New_York':'Nova York'});
async function enrichNewsContext(news){
 validateNews(news);const {resolveNewsTimeZone}=await import(pathToFileURL(path.resolve(__dirname,'../news-time.js')).href),counts={};
 const items=news.items.map(item=>{const input={...item};delete input.displayTimeZone;delete input.displayTimeZoneLabel;const zone=resolveNewsTimeZone(input);assert.equal(ZONES[zone.timeZone],zone.label,'Canonical publication-clock pair');counts[zone.timeZone]=(counts[zone.timeZone]||0)+1;return{...item,displayTimeZone:zone.timeZone,displayTimeZoneLabel:zone.label};});
 const output={...news,timePolicyVersion:1,items};validateNews(output);assert.equal(output.updatedAt,news.updatedAt);assert.equal(output.items.length,news.items.length);for(let i=0;i<items.length;i++){assert.equal(items[i].publishedAt,news.items[i].publishedAt);assert.equal(items[i].url,news.items[i].url);}return{news:output,stats:{items:items.length,zones:counts,publishedAtPreserved:true,usesAI:false}};
}
function parseArgs(args){let news='news-data.json',output=null;const seen=new Set();for(let i=0;i<args.length;i++){const arg=args[i];if(!['--news','--output'].includes(arg)||seen.has(arg)||!args[i+1]||args[i+1].startsWith('--'))throw Error('Opções: --news caminho --output caminho.');seen.add(arg);if(arg==='--news')news=args[++i];else output=args[++i];}return{news,output:output||news};}
async function main(args=process.argv.slice(2)){const options=parseArgs(args),result=await enrichNewsContext(readJSON(options.news)),text=serialize(result.news);if(Buffer.byteLength(text)>4000000)throw Error('Seleção excessiva.');fs.writeFileSync(options.output,text,'utf8');console.log(JSON.stringify(result.stats));}
module.exports={enrichNewsContext,parseArgs,main,ZONES};if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
