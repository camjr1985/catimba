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
async function main(){
 const output=path.resolve(__dirname,'..','audience-data.json');
 let previous={};try{previous=JSON.parse(fs.readFileSync(output,'utf8'));}catch{}
 const rows=await Promise.all(channels.map(async channel=>{try{const response=await fetch(`https://www.youtube.com/@${channel.handle}/about?hl=pt`,{headers:{'User-Agent':'Mozilla/5.0 (compatible; CatimbaAudience/1.0)'},signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error('Fonte indisponível');const html=await response.text();if(html.length>5000000)throw Error('Resposta inválida');return parseChannel(html,channel);}catch(error){const old=previous.channels?.find(row=>row.channelId===channel.channelId);return {...channel,...old,sourceUrl:`https://www.youtube.com/@${channel.handle}`,sourceName:'YouTube',error:String(error.message).slice(0,150),subscriberCountText:old?.subscriberCountText||null,checkedAt:old?.checkedAt||null};}}));
 const result={version:1,updatedAt:new Date().toISOString(),visits:{provider:'CounterAPI.com',startedAt:'2026-11-30',namespace:'camjr1985.github.io',key:'catimba-visits-since-20261130',sourceUrl:'https://counterapi.com/',scope:'Uma visita por sessão do navegador'},channels:rows};
 fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
 console.log(rows.map(row=>`${row.handle}: ${row.subscriberCountText||'indisponível'}${row.error?' (última consulta falhou)':''}`).join('\n'));
}
module.exports={parseChannel};
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
