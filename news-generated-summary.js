export const NEWS_SUMMARY_METHOD='catimba-local-summary-v1';
export const NEWS_SUMMARY_MODEL='Qwen/Qwen2.5-7B-Instruct-GGUF';
export const NEWS_SUMMARY_REVISION='bb5d59e06d9551d752d08b292a50eb208b07ab1f';
const allowed=new Set(['url','paragraphs','summaryMethod','sourceTitle','sourcePublishedAt','sourceContentSha256','modelId','modelRevision','generatedAt']);
export function validGeneratedNewsSummary(row,{now=Date.now(),item=null}={}){
 if(!row||row.summaryMethod!==NEWS_SUMMARY_METHOD||row.modelId!==NEWS_SUMMARY_MODEL||row.modelRevision!==NEWS_SUMMARY_REVISION||Object.keys(row).some(k=>!allowed.has(k))||!/^[a-f0-9]{64}$/.test(row.sourceContentSha256||'')||typeof row.sourceTitle!=='string'||!row.sourceTitle.trim()||row.sourceTitle.length>350)return false;
 try{const u=new URL(row.url);if(u.protocol!=='https:'||u.hostname!=='ge.globo.com'||u.username||u.password||u.port||u.search||u.hash||!/^\/[a-z0-9/-]+\/noticia\/20\d\d\/\d\d\/\d\d\/[a-z0-9-]+\.ghtml$/.test(u.pathname))return false;}catch{return false;}
 const publication=Date.parse(row.sourcePublishedAt),generated=Date.parse(row.generatedAt);if(!Number.isFinite(publication)||!Number.isFinite(generated)||publication>generated||generated>now+300000)return false;
 if(!Array.isArray(row.paragraphs)||!row.paragraphs.length||row.paragraphs.length>2||row.paragraphs.some(p=>typeof p!=='string'||!p.trim()||p.length>1600||!/[.!?]["”]?$/.test(p.trim())||/[<>\u0000-\u001f]|\b(?:Carlinhos|Tiba|Tibério)\b/i.test(p)))return false;
 const words=row.paragraphs.join(' ').trim().split(/\s+/u).length;if(words<25||words>110)return false;
 return !item||item.url===row.url&&item.title===row.sourceTitle&&Date.parse(item.publishedAt)===publication;
}
