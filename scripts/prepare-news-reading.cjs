const fs=require('node:fs');
const {validateNews,validateEditorial,readJSON,serialize,buildEdition,mergeGeneratedEditorial,sourceKey}=require('./build-reading-edition.cjs');
const {completeNewsExcerpt}=require('../news-excerpt.js'),{validGeneratedNewsSummary}=require('../news-generated-summary.js');
function prepareReading(news,editorial,drafts){
 const merged=mergeGeneratedEditorial(editorial,drafts,news),own=new Map(validateEditorial(merged).map(x=>[sourceKey(x.url),x]));
 const ready=item=>{const row=own.get(sourceKey(item.url));return Boolean(row&&(!row.summaryMethod||validGeneratedNewsSummary(row,{item}))||completeNewsExcerpt(item.sourceBrief,25));};
 const selected={...news,items:news.items.filter(ready)};validateNews(selected);return{news:selected,editorial:buildEdition(selected,merged),stats:{collected:news.items.length,publishedWithReading:selected.items.length,waitingForReading:news.items.length-selected.items.length,generated:drafts.items.length}};
}
function main(){const result=prepareReading(readJSON('news-data.json'),readJSON('news-editorial-data.json'),readJSON('output/news-generated-summaries.json'));fs.writeFileSync('news-data.json',serialize(result.news));fs.writeFileSync('news-editorial-data.json',serialize(result.editorial));console.log(JSON.stringify(result.stats));}
module.exports={prepareReading};if(require.main===module)try{main();}catch(e){console.error(e.message);process.exitCode=1;}
