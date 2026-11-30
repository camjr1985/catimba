/* Public CBF snapshots for static hosting. No credentials or player records are retained. */
const fs=require('node:fs/promises');
const path=require('node:path');
const BASE='https://www.cbf.com.br';
const SERIES=[['brasileirao','a'],['brasileirao-b','b'],['brasileirao-c','c'],['brasileirao-d','d']];
const UFS=new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));
const MAX_BYTES=8_000_000;
const clean=value=>typeof value==='string'?value.trim().slice(0,180):'';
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
  try{const url=new URL(value);return url.protocol==='https:'&&url.hostname==='conteudo.cbf.com.br'&&!url.port&&!url.username&&!url.password&&new RegExp(`^/sumulas/${season}/[0-9]+b\\.pdf$`).test(url.pathname)?url.href:null;}catch{return null;}
}
function parseDocuments(payload,{competition,season,sourceUrl,fetchedAt,clubs=[]}){
  const byId=new Map(clubs.map(club=>[club.cbfId,club]));const items=[];
  if(!Array.isArray(payload?.jogos))return items;
  for(const group of payload.jogos)for(const game of Array.isArray(group?.jogo)?group.jogo:[]){
    const id=String(game?.id_jogo??''),home=clean(game.mandante?.nome),away=clean(game.visitante?.nome),date=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(clean(game.data));
    if(!/^\d+$/.test(id)||!home||!away||home===away||!date||date[3]!==season)continue;
    const matchDate=`${date[3]}-${date[2]}-${date[1]}`;
    const dateStamp=Date.parse(`${matchDate}T12:00:00Z`);if(!Number.isFinite(dateStamp)||new Date(dateStamp).toISOString().slice(0,10)!==matchDate)continue;
    const documents=(Array.isArray(game.documentos)?game.documentos:[]).filter(doc=>clean(doc.title)==='Boletim Financeiro').map(doc=>financeDocument(doc.url,season)).filter(Boolean);
    if(documents.length!==1)continue;
    items.push({competition,season,cbfMatchId:id,cbfMatchNumber:clean(game.num_jogo),home,away,homeUF:byId.get(String(game.mandante?.id))?.uf||null,awayUF:byId.get(String(game.visitante?.id))?.uf||null,matchDate,time:/^\d{2}:\d{2}$/.test(clean(game.hora))?clean(game.hora):null,documentUrl:documents[0],sourceName:'CBF',sourceUrl,fetchedAt,totalAttendance:null,paidAttendance:null,grossRevenueBRL:null,financialStatus:'document-link-only'});
  }
  return items;
}
async function readPublic(url){
  const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='www.cbf.com.br')throw Error('Unrecognized official source.');
  const response=await fetch(url,{headers:{'User-Agent':'CatimbaFootball/1.0 (+https://camjr1985.github.io/catimba/)','Accept':'application/json,text/html'},signal:AbortSignal.timeout(20000)});
  if(!response.ok||new URL(response.url).hostname!==parsed.hostname)throw Error(`Official source unavailable (${response.status}).`);
  const data=await response.text();if(Buffer.byteLength(data)>MAX_BYTES)throw Error('Official response exceeds limit.');return data;
}
async function collectCompetition(competition,division,season){
  const url=sourceUrl(division,season),fetchedAt=iso(),parsed=parsePage(await readPublic(url),{division,season,url});
  const phases=[];for(const phase of parsed.phases){
    const current=phase.id===parsed.metadata.phase?.fase_id,phaseUrl=`${url}/${phase.id}`;
    try{
      const data=current?parsed:parsePage(await readPublic(phaseUrl),{division,season,url:phaseUrl});
      if(data.metadata.competitionId!==parsed.metadata.competitionId||data.metadata.phase?.fase_id!==phase.id)throw Error('Different phase returned.');
      phases.push({id:phase.id,name:phase.name,kind:data.tables.length?'tables':phase.type==='eliminacao'?'knockout':'unavailable',sourceUrl:phaseUrl,tables:data.tables.map(table=>({...table,sourceUrl:phaseUrl}))});
    }catch{phases.push({id:phase.id,name:phase.name,kind:'unavailable',sourceUrl:phaseUrl,tables:[],error:'Não foi possível consultar esta fase agora.'});}
  }
  const clubsUrl=`${BASE}/futebol-brasileiro/times/campeonato-brasileiro/serie-${division}/${season}`;
  let clubs=[];try{clubs=parseClubs(await readPublic(clubsUrl),{competition,season,url:clubsUrl});}catch{}
  const currentPhase=parsed.phases.find(p=>p.id===parsed.metadata.phase?.fase_id);const documents=[];
  if(currentPhase?.rounds){for(const round of [...new Set([currentPhase.rounds,Math.max(1,currentPhase.rounds-1)])]){
    try{const endpoint=`${BASE}/api/cbf/jogos/campeonato/${parsed.metadata.competitionId}/rodada/${round}/fase/${currentPhase.id}`;
      documents.push(...parseDocuments(JSON.parse(await readPublic(endpoint)),{competition,season,sourceUrl:url,fetchedAt,clubs}));}catch{}
  }}
  return {competition:{competition,season,label:`Brasileirão Série ${division.toUpperCase()}`,provider:'cbf',sourceUrl:url,fetchedAt,currentPhaseId:parsed.metadata.phase?.fase_id||null,phases},clubs,documents};
}
async function main(){
  const root=path.resolve(__dirname,'..'),seasons=process.argv.slice(2).length?process.argv.slice(2):[String(new Date().getUTCFullYear())];
  if(!seasons.every(year=>/^202[567]$/.test(year)))throw Error('Unsupported season.');
  const previous=async file=>{try{return JSON.parse(await fs.readFile(path.join(root,file),'utf8'));}catch{return {};}};
  const old=await previous('official-standings-data.json'),oldClubs=await previous('official-clubs-data.json'),oldDocuments=await previous('official-borderos-data.json');
  const competitions=[],clubs=[],documents=[];const results=await Promise.allSettled(SERIES.flatMap(([competition,division])=>seasons.map(season=>collectCompetition(competition,division,season))));
  for(const result of results){if(result.status==='fulfilled'){competitions.push(result.value.competition);clubs.push(...result.value.clubs);documents.push(...result.value.documents);}}
  for(const item of Array.isArray(old.competitions)?old.competitions:[])if(seasons.includes(item.season)&&SERIES.some(([id])=>id===item.competition)&&!competitions.some(next=>next.competition===item.competition&&next.season===item.season))competitions.push({...item,stale:true,error:'Fonte oficial indisponível; última consulta preservada.'});
  if(!competitions.length)throw Error('No valid CBF competitions available; originals preserved.');
  const clubMap=new Map([...(Array.isArray(oldClubs.clubs)?oldClubs.clubs:[]),...clubs].filter(club=>seasons.includes(club.season)).map(club=>[`${club.season}:${club.competition}:${club.cbfId}`,club]));
  const docMap=new Map([...(Array.isArray(oldDocuments.items)?oldDocuments.items:[]),...documents].filter(item=>seasons.includes(item.season)&&financeDocument(item.documentUrl,item.season)).map(item=>[`${item.season}:${item.competition}:${item.cbfMatchId}`,item]));
  const updatedAt=iso();const outputs={'official-standings-data.json':{version:1,updatedAt,competitions},'official-clubs-data.json':{version:1,updatedAt,clubs:[...clubMap.values()]},'official-borderos-data.json':{version:1,updatedAt,items:[...docMap.values()]}};
  for(const [file,data] of Object.entries(outputs))await fs.writeFile(path.join(root,file),JSON.stringify(data,null,2)+'\n');
  console.log(JSON.stringify({updatedAt,competitions:competitions.map(item=>({competition:item.competition,season:item.season,phases:item.phases.map(p=>({name:p.name,kind:p.kind,teams:p.tables.reduce((sum,t)=>sum+t.rows.length,0)}))})),clubs:clubMap.size,documents:docMap.size}));
}
module.exports={rscValues,parsePage,parseClubs,parseDocuments,financeDocument,sourceUrl};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
