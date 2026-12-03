const fs=require('node:fs'),path=require('node:path'),source=require('../scripts/update-jornal-expresso.cjs');
const directory=process.env.JORNAL_SOURCE_ARTIFACTS||'JornalSourceArtifacts';fs.mkdirSync(directory,{recursive:true});
const allowed=new Set(['og:url','og:title','datePublished','uploadDate','startDate','isLiveBroadcast','title','description','name','videoId','twitter:title','twitter:description','isFamilyFriendly']);
function attrs(tag){const result={};for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)){const key=m[1].toLowerCase();(result[key]??=[]).push((m[2]??m[3]).replace(/&quot;/g,'"').replace(/&amp;/g,'&'));}return result;}
async function main(){
 const seed=JSON.parse(fs.readFileSync('jornal-expresso-data.json','utf8')),id=seed.video.id,url=source.videoUrls(id).watchUrl;
 const response=await source.fetchOfficial(url),clean=response.body.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,''),selected=[],duplicates=[];
 for(const tag of clean.matchAll(/<meta\b[^>]*>/gi)){const a=attrs(tag[0]),key=a.property?.[0]||a.itemprop?.[0]||a.name?.[0];if(allowed.has(key))selected.push({key,content:(a.content||[]).map(x=>x.slice(0,250))});for(const [name,values]of Object.entries(a))if(values.length>1)duplicates.push({key:allowed.has(key)?key:'other-meta',attribute:name,count:values.length});}
 for(const tag of response.body.matchAll(/<script\b[^>]*>/gi)){const a=attrs(tag[0]);for(const[name,values]of Object.entries(a))if(values.length>1)duplicates.push({key:'script',attribute:name,count:values.length});}
 let verified=false,reason=null;try{source.verifyWatch(response.body,seed.video,Date.now());verified=true;}catch(error){reason=/^[a-z-]+$/.test(error.code||'')?error.code:'unknown';}
 const oembed=await source.fetchOfficial(source.oembedUrl(id));let oembedVerified=false;try{source.verifyOembed(JSON.parse(oembed.body),seed.video);oembedVerified=true;}catch{}
 const canonical=[...clean.matchAll(/<link\b[^>]*>/gi)].map(m=>attrs(m[0])).filter(a=>(a.rel||[]).some(x=>x.toLowerCase().split(/\s+/).includes('canonical'))).map(a=>(a.href||[]).map(x=>x.slice(0,250)));
 const collected=await source.collect({previous:seed});
 const report={checkedAt:new Date().toISOString(),id,status:response.status,contentType:response.headers['content-type'],bytes:Buffer.byteLength(response.body),pageTitle:clean.match(/<title[^>]*>([^<]{0,250})<\/title>/i)?.[1]||null,selected,canonical,duplicateAttributes:duplicates,verified,reason,oembedStatus:oembed.status,oembedVerified,collection:{changed:collected.changed,reason:collected.reason,watchMode:collected.watchMode,videoId:collected.snapshot?.video?.id,publishedAt:collected.snapshot?.video?.publishedAt,updatedAt:collected.snapshot?.updatedAt},usedAI:false,externalWrites:false};
 fs.writeFileSync(path.join(directory,'source-check.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(!['updated','unchanged'].includes(collected.reason))throw Object.assign(Error('Collection not verified'),{code:'collection-not-verified'});
}
main().catch(error=>{console.error('Public source check failed: '+(error.code&&/^[a-z-]+$/.test(error.code)?error.code:'network'));process.exitCode=1;});

