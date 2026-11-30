// Only public, registered competition pages are fetched. Provider IDs remain namespaced.
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const ROOT=path.resolve(__dirname,'..'),MAX_BYTES=3_500_000;
const iso=()=>new Date().toISOString();
const clean=(value,max=120)=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,max):'';
const numeric=value=>/^\d{1,25}$/.test(String(value??''))?String(value):null;
const integer=(value,signed=false)=>Number.isInteger(value)&&value>=(signed?-9999:0)&&value<=9999?value:null;
function logo(value){try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='s.sde.globo.com'&&url.pathname.startsWith('/media/organizations/')&&!url.username&&!url.password&&!url.port?url.href:null;}catch{return null;}}
function team(raw,source,edition,season,fetchedAt){
 const geId=numeric(raw?.id),name=clean(raw?.popularName||raw?.name);if(raw?.__typename!=='Team'||!geId||!name)return null;
 return {provider:'ge',geId,name,fullName:clean(raw.name),uf:source.uf,ufSource:'state-federation-affiliation',competition:source.id,stateDivision:source.stateDivision,season,seasonLabel:edition.name,editionId:String(edition.id),editionSlug:edition.slug,sourceName:'ge',sourceUrl:source.sourceUrl,fetchedAt,logoUrl:logo(raw.badge),slug:clean(raw.slug)};
}
function parsePage(html,source,fetchedAt=iso()){
 const matched=html.match(/<script\s+id="tabela-context"\s+type="application\/json">([\s\S]*?)<\/script>/);if(!matched)throw Error('Public table context absent.');
 const context=JSON.parse(matched[1]),standings=context.getStandingData?.body?.standings,edition=standings?.championshipEdition,resource=context.getTableResource?.body?.resource;
 if(context.getStandingData?.status!==200||context.routerUrl!==source.sourceUrl||!edition||!numeric(edition.id)||resource?.edicaoId!==edition.id||!clean(edition.name)||!clean(edition.slug)||!Array.isArray(standings.multisportStandings)||standings.multisportStandings.length>32)throw Error('Competition edition not confirmed.');
 const years=[...edition.name.matchAll(/\b20\d{2}\b/g)].map(value=>value[0]);if(!years.length||new Set(years).size>2)throw Error('Edition year absent.');
 const season=years[0],seasonLabel=years.length===2?`${years[0]}/${years[1]}`:season,clubs=new Map(),phases=[],matches=new Map();
 const addTeam=raw=>{const item=team(raw,source,edition,season,fetchedAt);if(item)clubs.set(item.geId,item);return item;};
 const walk=node=>{if(!node||typeof node!=='object')return;addTeam(node);if(node.match&&typeof node.match==='object')addMatch(node.match);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(walk):walk(value);};
 const addMatch=raw=>{
  const home=addTeam(raw.firstContestant),away=addTeam(raw.secondContestant),id=numeric(raw.id),date=raw.startDate;
  if(!id||!home||!away||home.geId===away.geId||!/^20\d{2}-\d{2}-\d{2}$/.test(date||''))return;
  const homeScore=integer(raw.scoreboard?.home),awayScore=integer(raw.scoreboard?.away),state=['PAST','PRESENT','FUTURE'].includes(raw.moment)?raw.moment:null;
  matches.set(id,{id,provider:'ge',date,time:/^\d{2}:\d{2}:\d{2}$/.test(raw.startHour||'')?raw.startHour:null,homeId:home.geId,home:home.name,awayId:away.geId,away:away.name,homeScore,awayScore,state,phase:clean(raw.phase?.name),venue:clean(raw.location?.popularName||raw.location?.name)});
 };
 for(const value of standings.multisportStandings){
  const phase=value.phase,id=numeric(phase?.id);if(!id||!clean(phase.name)||!Array.isArray(value.standing))throw Error('Invalid phase.');
  const tables=[];
  for(const group of value.standing){
   walk(group);
   const ratings=group.ratings||group.standings;if(!Array.isArray(ratings)||!ratings.length)continue;
   if(ratings.length>128)throw Error('Too many rows.');
   const rows=ratings.map(raw=>{
    const member=addTeam(raw.contestant?.contestantData),stats=Object.fromEntries((raw.standingColumns||[]).map(column=>[column.slug,column.value]));if(!member)throw Error('Invalid team.');
    const row={teamId:member.geId,teamProvider:'ge',teamName:member.name,uf:source.uf,logoUrl:member.logoUrl,rank:integer(raw.order),qualified:false,qualification:clean(raw.classificationRange?.name,180)};
    for(const [field,slug] of Object.entries({points:'pontos',played:'jogos',wins:'vitorias',draws:'empates',losses:'derrotas',goalsFor:'gols-pro',goalsAgainst:'gols-contra',goalDifference:'saldo-de-gols'}))row[field]=integer(stats[slug],['points','goalDifference'].includes(field));
    if(!row.rank||Object.values(row).some(value=>value===undefined)||['points','played','wins','draws','losses','goalsFor','goalsAgainst','goalDifference'].some(key=>row[key]===null)||row.played!==row.wins+row.draws+row.losses||row.goalDifference!==row.goalsFor-row.goalsAgainst)throw Error('Inconsistent statistics.');
    return row;
   });
   // The publisher repeats a tied order before kickoff. A zero-game team has no sporting rank.
   if(rows.every(row=>row.played===0))for(const row of rows)row.rank=null;
   if(new Set(rows.map(row=>row.teamId)).size!==rows.length||rows.some(row=>row.rank!==null)&&new Set(rows.map(row=>row.rank)).size!==rows.length)throw Error('Duplicate row.');
   tables.push({name:clean(group.name)||clean(phase.name),sourceUrl:source.sourceUrl,rows:rows.sort((a,b)=>a.rank-b.rank)});
  }
  phases.push({id,name:clean(phase.name),kind:tables.length?'tables':'knockout',current:phase.actual===true,sourceUrl:source.sourceUrl,tables});
 }
 walk(context.getMatchListData?.body);
 if(!clubs.size||!phases.length)throw Error('No state participants.');
 return {competition:{competition:source.id,uf:source.uf,label:source.label,stateDivision:source.stateDivision,season,seasonLabel,editionName:clean(edition.name),editionId:String(edition.id),editionSlug:clean(edition.slug),provider:'ge',sourceName:'ge',sourceUrl:source.sourceUrl,fetchedAt,phases,matches:[...matches.values()]},clubs:[...clubs.values()]};
}
function legacyContext(html){
 const match=html.match(/const classificacao = ([\s\S]*?);\s*<\/script>/),uuid=html.match(/tUUID:\s*"([0-9a-f-]{36})"/i)?.[1];
 if(!match||!uuid)throw Error('Public table context absent.');
 const data=JSON.parse(match[1]);if(!clean(data.edicao?.nome)||!Array.isArray(data.fases_navegacao)||data.fases_navegacao.length>32||!data.fases_navegacao.length)throw Error('Legacy edition absent.');
 return {data,uuid};
}
function legacyPhase(raw,source,{uuid,editionName,phaseName},fetchedAt=iso()){
 if(raw?.edicao?.nome!==editionName||!clean(raw.fase?.slug))throw Error('Different legacy edition.');
 const years=[...editionName.matchAll(/\b20\d{2}\b/g)].map(value=>value[0]),season=years[0];if(!season)throw Error('Edition year absent.');
 const edition={id:`legacy:${uuid}:${season}`,name:editionName,slug:`legacy:${uuid}:${season}`},clubs=new Map(),matches=new Map(),tables=[];
 const addTeam=raw=>{const item=team({__typename:'Team',id:raw?.equipe_id||raw?.id,popularName:raw?.nome_popular,name:raw?.nome,slug:raw?.slug,badge:raw?.escudo},source,edition,season,fetchedAt);if(item)clubs.set(item.geId,item);return item;};
 const seen=new Set();
 function walk(node){
  if(!node||typeof node!=='object'||seen.has(node))return;seen.add(node);
  if(numeric(node.equipe_id)||numeric(node.id)&&clean(node.nome_popular)&&!node.equipes)addTeam(node);
  if(Array.isArray(node.classificacao)&&node.classificacao.length){
   const ranges=new Map((node.faixas_classificacao||raw.faixas_classificacao||[]).map(value=>[value.cor,clean(value.nome,180)]));
   const rows=node.classificacao.map(value=>{
    const member=addTeam(value);if(!member)throw Error('Legacy team absent.');
    const row={teamId:member.geId,teamProvider:'ge',teamName:member.name,uf:source.uf,logoUrl:member.logoUrl,rank:integer(value.ordem),qualified:false,qualification:ranges.get(value.faixa_classificacao_cor)||''};
    for(const [field,key] of Object.entries({points:'pontos',played:'jogos',wins:'vitorias',draws:'empates',losses:'derrotas',goalsFor:'gols_pro',goalsAgainst:'gols_contra',goalDifference:'saldo_gols'}))row[field]=integer(value[key],['points','goalDifference'].includes(field));
    if(!row.rank||['points','played','wins','draws','losses','goalsFor','goalsAgainst','goalDifference'].some(key=>row[key]===null)||row.played!==row.wins+row.draws+row.losses||row.goalDifference!==row.goalsFor-row.goalsAgainst)throw Error('Legacy statistics inconsistent.');
    return row;
   });
   if(rows.length>128||new Set(rows.map(row=>row.teamId)).size!==rows.length||new Set(rows.map(row=>row.rank)).size!==rows.length)throw Error('Duplicate legacy row.');
   tables.push({name:clean(node.nome||node.nome_grupo)||phaseName,sourceUrl:source.sourceUrl,rows:rows.sort((a,b)=>a.rank-b.rank)});
  }
  if(node.equipes){
   const home=addTeam(node.equipes.mandante),away=addTeam(node.equipes.visitante),id=numeric(node.id);
   if(id&&home&&away&&/^20\d{2}-\d{2}-\d{2}$/.test(node.data_realizacao||''))matches.set(id,{id,provider:'ge',date:node.data_realizacao,time:/^\d{2}:\d{2}$/.test(node.hora_realizacao||'')?node.hora_realizacao:null,homeId:home.geId,home:home.name,awayId:away.geId,away:away.name,homeScore:integer(node.placar_oficial_mandante),awayScore:integer(node.placar_oficial_visitante),state:node.transmissao?.broadcast?.id==='ENCERRADA'?'PAST':node.jogo_ja_comecou?'PRESENT':'FUTURE',phase:phaseName,venue:clean(node.sede?.nome_popular)});
  }
  for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(walk):walk(value);
 }
 walk(raw);
 return {phase:{id:raw.fase.slug,name:phaseName,kind:tables.length?'tables':'knockout',current:false,sourceUrl:source.sourceUrl,tables},clubs:[...clubs.values()],matches:[...matches.values()],season,edition};
}
async function collectLegacy(html,source){
 const {data,uuid}=legacyContext(html),fetchedAt=iso(),editionName=data.edicao.nome,phases=[],clubs=new Map(),matches=new Map();
 const replies=await Promise.allSettled(data.fases_navegacao.map(async nav=>{
  if(!/^[a-z0-9-]{1,140}$/.test(nav.slug)||!clean(nav.nome))throw Error('Invalid registered phase slug.');
  let raw=data;
  if(nav.slug!==data.fase.slug){
   const endpoint=`https://api.globoesporte.globo.com/tabela/${uuid}/fase/${nav.slug}/classificacao/`,response=await fetch(endpoint,{signal:AbortSignal.timeout(20000)});
   if(!response.ok||response.url!==endpoint)throw Error('Legacy phase unavailable.');const body=await response.text();if(Buffer.byteLength(body)>MAX_BYTES)throw Error('Legacy source too large.');raw=JSON.parse(body);
  }
  const parsed=legacyPhase(raw,source,{uuid,editionName,phaseName:nav.nome},fetchedAt);parsed.phase.current=nav.atual===true;return parsed;
 }));
 let season,edition;
 for(const reply of replies)if(reply.status==='fulfilled'){const value=reply.value;phases.push(value.phase);season=value.season;edition=value.edition;for(const c of value.clubs)clubs.set(c.geId,c);for(const m of value.matches)matches.set(m.id,m);}
 if(!phases.length||!clubs.size)throw Error('No valid legacy phases.');
 return {competition:{competition:source.id,uf:source.uf,label:source.label,stateDivision:source.stateDivision,season,seasonLabel:season,editionName,editionId:edition.id,editionSlug:edition.slug,provider:'ge',sourceName:'ge',sourceUrl:source.sourceUrl,fetchedAt,phases,matches:[...matches.values()]},clubs:[...clubs.values()]};
}
async function collect(source){
 const response=await fetch(source.sourceUrl,{headers:{'User-Agent':'CatimbaFootball/1.0 (+https://camjr1985.github.io/catimba/)'},signal:AbortSignal.timeout(25000)});
 if(!response.ok||response.url!==source.sourceUrl)throw Error(`Source unavailable (${response.status}).`);
 const html=await response.text();if(Buffer.byteLength(html)>MAX_BYTES)throw Error('Source too large.');
 const result=await(html.includes('id="tabela-context"')?parsePage(html,source):collectLegacy(html,source));
 if(source.id==='pernambucano'){
  const evidence=JSON.parse(await fs.readFile(path.join(ROOT,'state-membership-evidence.json'),'utf8'));
  if(evidence.version===1&&evidence.competition===source.id&&evidence.season===result.competition.season&&evidence.seasonLabel===result.competition.seasonLabel){
   for(const record of evidence.members){
    const anchor=[...html.matchAll(/<a href="([^"]+)" title="([^"]+)"[^>]*data-id-equipe-sde="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].find(match=>match[3]===record.geId&&match[2]===record.name);
    if(!anchor)continue;
    const badge=anchor[4].match(/data-src="([^"]+)"/)?.[1],edition={id:result.competition.editionId,name:result.competition.editionName,slug:result.competition.editionSlug};
    const member=team({__typename:'Team',id:record.geId,popularName:record.name,badge},source,edition,result.competition.season,result.competition.fetchedAt);
    if(member&&!result.clubs.some(club=>club.geId===member.geId))result.clubs.push({...member,membershipSourceName:evidence.sourceName,membershipSourceUrl:evidence.sourceUrl,membershipPhase:evidence.phase});
   }
  }
 }
 return result;
}
async function main(){
 const {STATE_COMPETITION_SOURCES}=await import(pathToFileURL(path.join(ROOT,'state-competition-sources.js')));
 const old=async file=>{try{return JSON.parse(await fs.readFile(path.join(ROOT,file),'utf8'));}catch{return {};}};
 const previous=await old('state-tables-data.json'),previousClubs=await old('state-clubs-data.json'),competitions=[],clubs=[],errors=[];
 for(let index=0;index<STATE_COMPETITION_SOURCES.length;index+=6){
  const chunk=STATE_COMPETITION_SOURCES.slice(index,index+6),results=await Promise.allSettled(chunk.map(collect));
  for(let offset=0;offset<results.length;offset++){
   const result=results[offset],source=chunk[offset];
   if(result.status==='fulfilled'){competitions.push(result.value.competition);clubs.push(...result.value.clubs);}
   else{errors.push({competition:source.id,message:result.reason.message});for(const item of previous.competitions||[])if(item.competition===source.id)competitions.push({...item,stale:true});clubs.push(...(previousClubs.clubs||[]).filter(item=>item.competition===source.id));}
  }
 }
 if(!competitions.length)throw Error('No valid state table; existing files preserved.');
 // Keep already observed editions when the publisher advances its landing page to next year.
 const validOld=item=>STATE_COMPETITION_SOURCES.some(source=>source.id===item.competition)&&/^202[567]$/.test(item.season);
 const competitionMap=new Map([...(previous.competitions||[]).filter(validOld),...competitions].map(item=>[`${item.competition}:${item.season}`,item]));
 const clubMap=new Map([...(previousClubs.clubs||[]).filter(validOld),...clubs].map(item=>[`${item.competition}:${item.season}:${item.geId}`,item]));
 const updatedAt=iso();
 for(const [file,data] of Object.entries({'state-tables-data.json':{version:1,updatedAt,competitions:[...competitionMap.values()]},'state-clubs-data.json':{version:1,updatedAt,clubs:[...clubMap.values()]}}))await fs.writeFile(path.join(ROOT,file),JSON.stringify(data,null,2)+'\n');
 console.log(JSON.stringify({updatedAt,competitions:competitions.map(item=>({id:item.competition,edition:item.editionName,clubs:new Set(item.phases.flatMap(p=>p.tables.flatMap(t=>t.rows.map(r=>r.teamId)))) .size,phases:item.phases.length})),memberships:clubs.length,uniqueClubs:new Set(clubs.map(c=>c.geId)).size,errors}));
}
module.exports={parsePage,legacyContext,legacyPhase,logo};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
