/* Public CBF snapshots for static hosting. No credentials or player records are retained. */
const fs=require('node:fs/promises');
const path=require('node:path');
const BASE='https://www.cbf.com.br';
const SERIES=[['brasileirao','a'],['brasileirao-b','b'],['brasileirao-c','c'],['brasileirao-d','d']];
const UFS=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
const MAX_BYTES=8_000_000;
const MAX_PHASE_ROUNDS=64;
const clean=value=>typeof value==='string'?value.trim().slice(0,180):'';
const errorMessage=error=>clean(`${error?.message||'Fonte indisponível'}${error?.cause?.code?` [${error.cause.code}]`:''}`);
const iso=()=>new Date().toISOString();
function sourceUrl(division,season){return `${BASE}/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-${division}/${season}`;}
function rscValues(html){
  if(typeof html!=='string'||html.length>MAX_BYTES)throw Error('Invalid public page.');
  const chunks=[];
  for(const match of html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)/g)){
    try{const value=JSON.parse(match[1]);if(typeof value[1]==='string')chunks.push(value[1]);}catch{}
  }
  const values=[];
  for(const line of chunks.join('').split('\n')){
    const payload=/^[0-9a-f]+:(.*)$/i.exec(line)?.[1];
    if(!payload||!['[','{'].includes(payload[0]))continue;
    try{values.push(JSON.parse(payload));}catch{}
  }
  return values;
}
function walk(value,visit,depth=0){
  if(!value||typeof value!=='object'||depth>70)return;
  if(!Array.isArray(value))visit(value);
  for(const child of Object.values(value))walk(child,visit,depth+1);
}
function integer(value,{signed=false}={}){
  if(typeof value==='string'&&/^-?\d+$/.test(value))value=Number(value);
  return Number.isInteger(value)&&value>=(signed?-9999:0)&&value<=9999?value:null;
}
function parsePage(html,{division,season,url}){
  const values=rscValues(html);let metadata=null;const tables=[],keys=new Set();
  for(const value of values)walk(value,node=>{
    const m=node.competitionData;
    if(m&&m.year===season&&m.championship==='Campeonato Brasileiro'&&m.category===`Série ${division.toUpperCase()}`&&/^\d+$/.test(m.competitionId))metadata=m;
    if(!Array.isArray(node.data)||!node.data.length||!node.data.every(row=>row&&typeof row==='object'&&Object.hasOwn(row,'cod_time')))return;
    const rows=[],ids=new Set();
    for(const row of node.data){
      const id=String(row.cod_time??''),name=clean(row.time),uf=clean(row.uf_time);
      if(!/^\d+$/.test(id)||!name||!UFS.has(uf)||ids.has(id))return;ids.add(id);
      const normalized={teamId:id,teamName:name,uf,teamProvider:'cbf',rank:integer(row.posicao),points:integer(row.pontos,{signed:true}),played:integer(row.jogos),wins:integer(row.vitorias),draws:integer(row.empates),losses:integer(row.derrotas),goalsFor:integer(row.gols_pro),goalsAgainst:integer(row.gols_contra),goalDifference:integer(row.gols_saldo,{signed:true})};
      if(!normalized.rank||['points','played','wins','draws','losses','goalsFor','goalsAgainst','goalDifference'].some(key=>normalized[key]===null))return;
      if(normalized.played!==normalized.wins+normalized.draws+normalized.losses||normalized.goalsFor-normalized.goalsAgainst!==normalized.goalDifference)return;
      rows.push(normalized);
    }
    const name=clean(node.title)||'Classificação',key=JSON.stringify([name,rows]);
    if(!keys.has(key)){keys.add(key);tables.push({name,sourceUrl:url,rows});}
  });
  if(!metadata)throw Error('The CBF page did not confirm competition and season.');
  const phases=[metadata.phase,...(Array.isArray(metadata.phasesList)?metadata.phasesList:[])].filter(p=>p&&typeof p==='object'&&/^\d+$/.test(p.fase_id));
  return {metadata,tables,phases:[...new Map(phases.map(p=>[p.fase_id,{id:p.fase_id,name:clean(p.fase_nome),type:p.fase_tipo,rounds:integer(p.rodadas_qtd)}])).values()]};
}
function parseClubs(html,{competition,season,url}){
  const found=new Map();
  for(const value of rscValues(html))walk(value,node=>{
    if(!/^\d+$/.test(String(node.time_id??''))||!clean(node.nome_popular)||!UFS.has(node.time_uf))return;
    const club={cbfId:String(node.time_id),name:clean(node.nome_popular),fullName:clean(node.nome_completo),uf:node.time_uf,competition,season,sourceUrl:url};
    if(typeof node.escudo==='string'&&/^https:\/\/conteudo\.cbf\.com\.br\/clubes\/\d+\/escudo\.(?:jpg|png)$/.test(node.escudo))club.logoUrl=node.escudo;
    found.set(club.cbfId,club);
  });
  if(!found.size)throw Error('No identified clubs in the CBF page.');
  return [...found.values()];
}
function financeDocument(value,season){
  try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='conteudo.cbf.com.br'&&!url.port&&!url.username&&!url.password&&!url.search&&!url.hash&&new RegExp(`^/sumulas/${season}/[0-9]+b\\.pdf$`).test(url.pathname)?url.href:null;}catch{return null;}
}
function parseDocuments(payload,{competition,season,sourceUrl,fetchedAt,clubs=[],phaseId=null,round=null,discoveryUrl=null}){
  const byId=new Map(clubs.map(club=>[club.cbfId,club]));const items=[];
  if(!Array.isArray(payload?.jogos))return items;
  for(const group of payload.jogos)for(const game of Array.isArray(group?.jogo)?group.jogo:[]){
    const id=String(game?.id_jogo??''),home=clean(game.mandante?.nome),away=clean(game.visitante?.nome),date=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean(game.data));
    if(!/^\d+$/.test(id)||!home||!away||home===away||!date||date[3]!==season)continue;
    const matchDate=`${date[3]}-${date[2]}-${date[1]}`;
    const dateStamp=Date.parse(`${matchDate}T12:00:00Z`);if(!Number.isFinite(dateStamp)||new Date(dateStamp).toISOString().slice(0,10)!==matchDate)continue;
    const documents=(Array.isArray(game.documentos)?game.documentos:[]).filter(doc=>clean(doc.title)==='Boletim Financeiro').map(doc=>financeDocument(doc.url,season)).filter(Boolean);
    if(documents.length!==1)continue;
    items.push({competition,season,cbfMatchId:id,cbfMatchNumber:clean(game.num_jogo),home,away,homeCbfId:/^\d+$/.test(String(game.mandante?.id))?String(game.mandante.id):null,awayCbfId:/^\d+$/.test(String(game.visitante?.id))?String(game.visitante.id):null,homeUF:byId.get(String(game.mandante?.id))?.uf||null,awayUF:byId.get(String(game.visitante?.id))?.uf||null,matchDate,time:/^\d{2}:\d{2}$/.test(clean(game.hora))?clean(game.hora):null,documentUrl:documents[0],sourceName:'CBF',sourceUrl,fetchedAt,phaseId,round,discoveryUrl,totalAttendance:null,paidAttendance:null,grossRevenueBRL:null,financialStatus:'document-link-only'});
  }
  return items;
}
function createLimiter(limit=6){
  let active=0;const queue=[];
  const next=()=>{while(active<limit&&queue.length){const {task,resolve,reject}=queue.shift();active++;Promise.resolve().then(task).then(resolve,reject).finally(()=>{active--;next();});}};
  return task=>new Promise((resolve,reject)=>{queue.push({task,resolve,reject});next();});
}
const limitPublic=createLimiter(6);
async function readPublicNow(url){
  const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='www.cbf.com.br')throw Error('Unrecognized official source.');
  for(let attempt=0;attempt<3;attempt++){
    try{
      const response=await fetch(url,{headers:{'User-Agent':'CatimbaFootball/1.0 (+https://camjr1985.github.io/catimba/)','Accept':'application/json,text/html'},signal:AbortSignal.timeout(20000)});
      if(!response.ok||new URL(response.url).hostname!==parsed.hostname){const error=Error(`Official source unavailable (HTTP ${response.status}).`);error.status=response.status;throw error;}
      const data=await response.text();if(Buffer.byteLength(data)>MAX_BYTES)throw Error('Official response exceeds limit.');return data;
    }catch(error){if(attempt===2||error.status&&error.status<500&&error.status!==429)throw error;await new Promise(resolve=>setTimeout(resolve,[1000,3000][attempt]));}
  }
}
const readPublic=url=>limitPublic(()=>readPublicNow(url));
async function collectCompetition(competition,division,season,{read=readPublic,previousClubs=[],previousDocuments=[],previousCoverage=null,previousUpdatedAt=null,now=Date.now()}={}){
  const url=sourceUrl(division,season),fetchedAt=iso(),parsed=parsePage(await read(url),{division,season,url});
  const confirmed=new Map();
  const phases=await Promise.all(parsed.phases.slice(0,32).map(async phase=>{
    const current=phase.id===parsed.metadata.phase?.fase_id,phaseUrl=`${url}/${phase.id}`;
    try{
      const data=current?parsed:parsePage(await read(phaseUrl),{division,season,url:phaseUrl});
      if(data.metadata.competitionId!==parsed.metadata.competitionId||data.metadata.phase?.fase_id!==phase.id)throw Error('Different phase returned.');
      const documented=data.phases.find(row=>row.id===phase.id);
      if(documented?.rounds>0&&documented.rounds<=MAX_PHASE_ROUNDS)confirmed.set(phase.id,{...phase,rounds:documented.rounds,sourceUrl:phaseUrl});
      return {id:phase.id,name:phase.name,kind:data.tables.length?'tables':phase.type==='eliminacao'?'knockout':'unavailable',sourceUrl:phaseUrl,tables:data.tables.map(table=>({...table,sourceUrl:phaseUrl}))};
    }catch{return {id:phase.id,name:phase.name,kind:'unavailable',sourceUrl:phaseUrl,tables:[],error:'Não foi possível consultar esta fase agora.'};}
  }));
  const clubsUrl=`${BASE}/futebol-brasileiro/times/campeonato-brasileiro/serie-${division}/${season}`;
  let clubs=[];try{clubs=parseClubs(await read(clubsUrl),{competition,season,url:clubsUrl});}catch{}
  const clubIdentities=[...previousClubs.filter(club=>club.competition===competition&&club.season===season),...clubs];
  const documents=[],coverage=phases.map(phase=>({phaseId:phase.id,phaseName:phase.name,roundsExpected:confirmed.get(phase.id)?.rounds||0,roundsFetched:0,roundsReused:0,documents:0,failedRounds:[],roundResults:[],available:confirmed.has(phase.id)}));
  await Promise.all([...confirmed.values()].flatMap(phase=>Array.from({length:phase.rounds},(_,index)=>({phase,round:index+1}))).map(async({phase,round})=>{
    const status=coverage.find(row=>row.phaseId===phase.id),endpoint=`${BASE}/api/cbf/jogos/campeonato/${parsed.metadata.competitionId}/rodada/${round}/fase/${phase.id}`;
    const previousPhase=previousCoverage?.phases?.find(row=>row.phaseId===phase.id);
    let previousRound=previousPhase?.roundResults?.find(row=>row.round===round);
    if(!previousRound&&previousPhase?.available&&!previousPhase.failedRounds?.includes(round)&&round<=previousPhase.roundsExpected){
      const oldRound=previousDocuments.filter(doc=>doc.phaseId===phase.id&&doc.round===round);
      previousRound={round,checkedAt:previousUpdatedAt,available:true,documents:oldRound.length,lastMatchDate:oldRound.map(doc=>doc.matchDate).sort().at(-1)||null};
    }
    const recentMatch=Date.parse(previousRound?.lastMatchDate)>=now-3*86400000;
    const previousTime=Date.parse(previousRound?.checkedAt),ttl=previousRound?.documents&&!recentMatch?6*3600000:30*60000;
    if(previousRound?.available&&Number.isFinite(previousTime)&&previousTime<=now&&now-previousTime<ttl){status.roundsFetched++;status.roundsReused++;status.documents+=previousRound.documents||0;status.roundResults.push({...previousRound});return;}
    try{
      const payload=JSON.parse(await read(endpoint));if(!Array.isArray(payload?.jogos))throw Error('Invalid official round.');
      const fresh=parseDocuments(payload,{competition,season,sourceUrl:phase.sourceUrl,fetchedAt,clubs:clubIdentities,phaseId:phase.id,round,discoveryUrl:endpoint});
      documents.push(...fresh);status.roundsFetched++;status.documents+=fresh.length;status.roundResults.push({round,checkedAt:iso(),available:true,documents:fresh.length,lastMatchDate:fresh.map(doc=>doc.matchDate).sort().at(-1)||null});
    }catch(error){status.failedRounds.push(round);status.roundResults.push({round,checkedAt:iso(),available:false,documents:0,error:errorMessage(error)});}
  }));
  coverage.forEach(row=>{row.failedRounds.sort((a,b)=>a-b);row.roundResults.sort((a,b)=>a.round-b.round);});
  documents.sort((a,b)=>a.matchDate.localeCompare(b.matchDate)||a.cbfMatchId.localeCompare(b.cbfMatchId));
  return {competition:{competition,season,label:`Brasileirão Série ${division.toUpperCase()}`,provider:'cbf',sourceUrl:url,fetchedAt,currentPhaseId:parsed.metadata.phase?.fase_id||null,phases,documentCoverage:{scope:'all-documented-phase-rounds',phases:coverage}},clubs,documents};
}
function mergeDocuments(previous,fresh){
  const found=new Map();
  for(const item of [...previous,...fresh]){
    if(!item||!SERIES.some(([id])=>id===item.competition)||!/^202[567]$/.test(String(item.season))||!/^\d+$/.test(String(item.cbfMatchId))||!financeDocument(item.documentUrl,item.season))continue;
    const key=`${item.season}:${item.competition}:${item.cbfMatchId}`,old=found.get(key);let next={...item};
    if(old?.documentUrl===next.documentUrl){
      for(const field of ['homeUF','awayUF','homeCbfId','awayCbfId'])if(!next[field]&&old[field])next[field]=old[field];
      // Discovery refreshes link metadata, not the PDF-attempt cooldown.
      for(const field of ['financialCheckedAt','financialCheckStatus'])if(old[field]!==undefined&&next[field]===undefined)next[field]=old[field];
      if(['verified-official-pdf','parsed-official-pdf'].includes(old.financialStatus)&&!['verified-official-pdf','parsed-official-pdf'].includes(next.financialStatus)){
        for(const field of ['totalAttendance','paidAttendance','grossRevenueBRL','grossRevenue','netRevenue','currency','ticketsSold','stadiumCapacity','matchCapacity','financialStatus','evidencePage','evidencePages','evidenceNote','financialCheckedAt','financialFetchedAt','financialCheckStatus','financialPdfSha256','parserVersion'])if(old[field]!==undefined)next[field]=old[field];
      }
    }
    found.set(key,next);
  }
  return [...found.values()].sort((a,b)=>a.season.localeCompare(b.season)||a.competition.localeCompare(b.competition)||a.matchDate.localeCompare(b.matchDate)||a.cbfMatchId.localeCompare(b.cbfMatchId));
}
async function main(){
  const args=process.argv.slice(2),documentsOnly=args.includes('--documents-only'),requested=args.filter(arg=>arg!=='--documents-only');
  const root=path.resolve(__dirname,'..'),seasons=requested.length?requested:[String(new Date().getUTCFullYear())];
  if(!seasons.every(year=>/^202[567]$/.test(year)))throw Error('Unsupported season.');
  const previous=async file=>{try{return JSON.parse(await fs.readFile(path.join(root,file),'utf8'));}catch{return {};}};
  const old=await previous('official-standings-data.json'),oldClubs=await previous('official-clubs-data.json'),oldDocuments=await previous('official-borderos-data.json');
  const competitions=[],clubs=[],documents=[],results=[],failedCompetitions=[];
  // Keep competition/season batches sequential; each batch still uses at most six public requests.
  for(const [competition,division] of SERIES)for(const season of seasons){
    try{const value=await collectCompetition(competition,division,season,{previousClubs:Array.isArray(oldClubs.clubs)?oldClubs.clubs:[],previousDocuments:(Array.isArray(oldDocuments.items)?oldDocuments.items:[]).filter(item=>item.competition===competition&&item.season===season),previousCoverage:oldDocuments.coverage?.find(row=>row.competition===competition&&row.season===season),previousUpdatedAt:oldDocuments.updatedAt});results.push({status:'fulfilled',value});console.error(`${competition} ${season}: ${value.documents.length} documentos consultados.`);}
    catch(error){failedCompetitions.push({competition,season,sourceUrl:sourceUrl(division,season),available:false,error:errorMessage(error)});console.error(`${competition} ${season}: ${errorMessage(error)}; cópia anterior preservada.`);}
  }
  for(const result of results){if(result.status==='fulfilled'){competitions.push(result.value.competition);clubs.push(...result.value.clubs);documents.push(...result.value.documents);}}
  for(const item of Array.isArray(old.competitions)?old.competitions:[])if(seasons.includes(item.season)&&SERIES.some(([id])=>id===item.competition)&&!competitions.some(next=>next.competition===item.competition&&next.season===item.season))competitions.push({...item,stale:true,error:'Fonte oficial indisponível; última consulta preservada.'});
  if(!competitions.length)throw Error('No valid CBF competitions available; originals preserved.');
  const clubMap=new Map([...(Array.isArray(oldClubs.clubs)?oldClubs.clubs:[]),...clubs].filter(club=>seasons.includes(club.season)).map(club=>[`${club.season}:${club.competition}:${club.cbfId}`,club]));
  const items=mergeDocuments(Array.isArray(oldDocuments.items)?oldDocuments.items:[],documents);
  const updatedAt=iso(),outputs={};
  if(results.length)outputs['official-borderos-data.json']={version:1,updatedAt,coverage:competitions.map(item=>({competition:item.competition,season:item.season,sourceUrl:item.sourceUrl,...(item.documentCoverage||oldDocuments.coverage?.find(row=>row.competition===item.competition&&row.season===item.season))})),unavailableCompetitions:failedCompetitions,items};
  else console.error('Nenhuma consulta nova à CBF foi possível. O JSON de documentos permanece intacto.');
  if(!documentsOnly){outputs['official-standings-data.json']={version:1,updatedAt,competitions};outputs['official-clubs-data.json']={version:1,updatedAt,clubs:[...clubMap.values()]};}
  for(const [file,data] of Object.entries(outputs)){const temporary=path.join(root,file+'.tmp');await fs.writeFile(temporary,JSON.stringify(data,null,2)+'\n');await fs.rename(temporary,path.join(root,file));}
  console.log(JSON.stringify({updatedAt,documentsOnly,competitions:competitions.map(item=>({competition:item.competition,season:item.season,phases:item.phases.map(p=>({name:p.name,kind:p.kind,teams:p.tables.reduce((sum,t)=>sum+t.rows.length,0)})),documentCoverage:item.documentCoverage})),clubs:clubMap.size,documents:items.length}));
}
module.exports={rscValues,parsePage,parseClubs,parseDocuments,financeDocument,sourceUrl,createLimiter,collectCompetition,mergeDocuments};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
