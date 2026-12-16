const fs=require('node:fs');
const path=require('node:path');
const channels=[{handle:'resenhaesportesmais',channelId:'UC1PWCYHFa-T7z7SuWGU8ENw',name:'Resenha Esportes+'},{handle:'tibacast',channelId:'UCx-W-a8cwn3ejV_BtELyABQ',name:'TIBA CAST'}];
function parseChannel(html,expected){
 const match=/(?:var\s+)?ytInitialData\s*=\s*(\{.*?\});\s*<\/script>/s.exec(html);
 if(!match)throw Error('Dados públicos do YouTube indisponíveis');
 const data=JSON.parse(match[1]),meta=data.metadata?.channelMetadataRenderer;
 if(meta?.externalId!==expected.channelId)throw Error('Identidade do canal não confere');
 const matches=[];
 const identity=url=>{try{const parsed=new URL(url);return /^(?:www\.)?youtube\.com$/.test(parsed.hostname)&&[('/@'+expected.handle).toLowerCase(),'/channel/'+expected.channelId].includes(parsed.pathname.toLowerCase().startsWith('/@')?parsed.pathname.toLowerCase():parsed.pathname);}catch{return false;}};
 function walk(value){if(!value||typeof value!=='object')return;if(typeof value.subscriberCountText==='string'&&identity(value.canonicalChannelUrl))matches.push(value.subscriberCountText);Object.values(value).forEach(walk);}
 walk(data);
 const count=[...new Set(matches.map(text=>text.replace(/\s+/g,' ').trim()))];
 if(count.length!==1||!/^\d[\d., ]*\s*(?:mil|mi|milh[oõ]es|[KMB])?\s*(?:inscritos?|subscribers?)$/i.test(count[0]))throw Error('Contagem pública de inscritos não encontrada');
 return {...expected,name:meta.title,sourceUrl:`https://www.youtube.com/@${expected.handle}`,sourceName:'YouTube',subscriberCountText:count[0],approximate:/mil|mi\b|[KMB]\s/i.test(count[0]),checkedAt:new Date().toISOString(),error:null};
}
async function collectVisits({fetcher=globalThis.fetch,previous=null,now=Date.now()}={}){
 const {PUBLIC_VISITS,parsePublicVisitCount,validVisitSnapshot,registeredVisitTotal}=await import('../audience-counter-config.js');
 const old=previous?.visits?.lastKnown,backup=validVisitSnapshot(old,now)?old:null;
 const visits={provider:PUBLIC_VISITS.provider,startedAt:PUBLIC_VISITS.startedAt,key:PUBLIC_VISITS.key,sourceUrl:'https://countapi.mileshilliard.com/',scope:'Uma visita por sessão do navegador',legacy:{...PUBLIC_VISITS.legacy}};
 try{
  const response=await fetcher(PUBLIC_VISITS.readUrl,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error(response.status===404?'Aguardando primeira visita':'Contador indisponível');
  const value=parsePublicVisitCount(await response.json());if(backup&&value<backup.value)throw Error('Contagem inferior ao histórico');
  visits.lastKnown={version:1,counter:PUBLIC_VISITS.readUrl,value,checkedAt:new Date(now).toISOString()};
 }catch(error){if(backup)visits.lastKnown=backup;visits.error=String(error.message).slice(0,100);}
 if(visits.lastKnown)visits.recordedTotal={value:registeredVisitTotal(visits.lastKnown.value),startedAt:PUBLIC_VISITS.legacy.startedAt,checkedAt:visits.lastKnown.checkedAt,partial:true,gap:{from:PUBLIC_VISITS.legacy.checkedAt,to:PUBLIC_VISITS.startedAt}};
 return visits;
}
async function main(){
 const output=path.resolve(__dirname,'..','audience-data.json');
 let previous={};try{previous=JSON.parse(fs.readFileSync(output,'utf8'));}catch{}
 const rows=await Promise.all(channels.map(async channel=>{try{const response=await fetch(`https://www.youtube.com/@${channel.handle}/about?hl=pt`,{headers:{'User-Agent':'Mozilla/5.0 (compatible; CatimbaAudience/1.0)'},signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Fonte indisponível');const html=await response.text();if(html.length>5000000)throw Error('Resposta inválida');return parseChannel(html,channel);}catch(error){const old=previous.channels?.find(row=>row.channelId===channel.channelId);return {...channel,...old,sourceUrl:`https://www.youtube.com/@${channel.handle}`,sourceName:'YouTube',error:String(error.message).slice(0,150),subscriberCountText:old?.subscriberCountText||null,checkedAt:old?.checkedAt||null};}}));
 const visits=await collectVisits({previous});
 const result={version:1,updatedAt:new Date().toISOString(),visits,channels:rows};
 fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
 console.log(rows.map(row=>`${row.handle}: ${row.subscriberCountText||'indisponível'}${row.error?' (última consulta falhou)':''}`).join('\n'));
}
module.exports={parseChannel,collectVisits};
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
