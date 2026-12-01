import {COMPETITION_BY_ID,competitionSeasonLabel,seasonDateMatches} from './competition-config.js?v=20261130-todas-series';
import {createClubNewsButton} from './club-news-link.js?v=20261201-tabelas-1';
import {officialBrazilSeriesUrl} from './official-football-sources.js?v=20261130-todas-series';
import {fetchStateStandings,fetchAvailableStateEditions,stateTableSource} from './state-championship-standings.js?v=20261130-qualidade';
import {createStandingDetails,captureStandingDetails,restoreStandingDetails} from './standings-details.js?v=20261201-tabelas-1';
const CONFIG=COMPETITION_BY_ID;
const UF_CODES=new Set(Object.values(CONFIG).map(config=>config.uf).filter(Boolean));
const TTL=180_000,memory=new Map(),inFlight=new Map();
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const plain=(value,max=120)=>typeof value==='string'?value.trim().slice(0,max):'';
const yearOf=value=>value&&typeof value==='object'?value.year:value;
const STAT_FIELDS={points:['points'],played:['gamesPlayed'],wins:['wins'],draws:['ties','draws'],losses:['losses'],goalsFor:['pointsFor','goalsFor'],goalsAgainst:['pointsAgainst','goalsAgainst'],goalDifference:['pointDifferential','goalDifference']};

function cbfSource(value,competition,season){
  const registered=officialBrazilSeriesUrl(competition,season);if(!registered)return null;
  try{
    const url=new URL(value),base=new URL(registered);
    const path=base.pathname.replace(/\/$/,'');
    if(url.protocol!=='https:'||url.hostname!==base.hostname||url.port||url.username||url.password||url.search||url.hash)return null;
    if(url.pathname===path||url.pathname===path+'/'||new RegExp('^'+path+'/[0-9]{1,10}/?$').test(url.pathname))return url.href;
  }catch{}return null;
}

/** A bounded copy of identified CBF phase tables; no title is inferred from a phase leader. */
export function normalizeOfficialBrazilStandings(payload,{competition,season,now=Date.now()}={}){
  season=String(season??'');const config=CONFIG[competition];
  if(!config?.division||payload?.version!==1||!Array.isArray(payload.competitions)||payload.competitions.length>12
    ||!Number.isFinite(Date.parse(payload.updatedAt))||Date.parse(payload.updatedAt)>now+300000)return null;
  const matches=payload.competitions.filter(entry=>entry?.competition===competition&&String(entry.season)===season);
  if(matches.length!==1)return null;
  const entry=matches[0],sourceUrl=cbfSource(entry.sourceUrl,competition,season),fetchedAt=Date.parse(entry.fetchedAt);
  if(!sourceUrl||!Number.isFinite(fetchedAt)||fetchedAt>now+300000||!Array.isArray(entry.phases)||entry.phases.length>32)return null;
  const tables=[],phases=[],phaseIds=new Set();let count=0;
  for(const phase of entry.phases){
    if(!phase||!/^\d{1,10}$/.test(String(phase.id))||!['tables','knockout'].includes(phase.kind)||!plain(phase.name)
      ||phaseIds.has(String(phase.id))||!cbfSource(phase.sourceUrl,competition,season)||!Array.isArray(phase.tables)||phase.tables.length>64)return null;
    phaseIds.add(String(phase.id));phases.push({id:String(phase.id),name:plain(phase.name),kind:phase.kind,sourceUrl:phase.sourceUrl});
    if(phase.kind==='knockout'){if(phase.tables.length)return null;continue;}
    for(const group of phase.tables){
      if(!group||!plain(group.name)||!Array.isArray(group.rows)||!group.rows.length||group.rows.length>128)return null;
      const link=cbfSource(group.sourceUrl||phase.sourceUrl,competition,season);if(!link)return null;
      const ids=new Set(),ranks=new Set(),rows=[];
      for(const raw of group.rows){
        const teamId=String(raw?.teamId??''),teamName=plain(raw?.teamName),rank=integer(raw?.rank);
        if(!/^\d{1,25}$/.test(teamId)||!teamName||ids.has(teamId)||!rank||rank>128||ranks.has(rank)||!UF_CODES.has(raw.uf))return null;
        ids.add(teamId);ranks.add(rank);
        const row={teamId,teamName,teamProvider:'cbf',uf:raw.uf,rank,qualified:false,qualification:''};
        for(const field of Object.keys(STAT_FIELDS)){
          const value=integer(raw[field],{signed:['points','goalDifference'].includes(field)});if(value===null)return null;row[field]=value;
        }
        if(row.played!==row.wins+row.draws+row.losses||row.goalDifference!==row.goalsFor-row.goalsAgainst)return null;
        rows.push(row);if(++count>4096)return null;
      }
      rows.sort((a,b)=>a.rank-b.rank);
      const name=phase.name===group.name?plain(phase.name):`${plain(phase.name,60)} · ${plain(group.name,55)}`;
      tables.push({name,sourceUrl:link,phaseId:String(phase.id),rows});
    }
  }
  if(!tables.length)return null;
  return {...base(competition,season,config),kind:'tables',tables,phases,sourceUrl,fetchedAt:new Date(fetchedAt).toISOString(),stale:true,
    officialSnapshot:true,sourceName:'CBF',message:'Cópia das tabelas de fase publicadas pela CBF. As fases e os grupos aparecem separados; confira a data da consulta e a fonte oficial.'};
}

/** The public JSON is generated from official pages; requested URLs never come from visitors. */
export async function fetchOfficialBrazilStandings({competition,season,signal}={}){
  if(!CONFIG[competition]?.division||!officialBrazilSeriesUrl(competition,season))return null;
  try{
    const bounded=signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000);
    const candidates=await Promise.allSettled(['./official-standings-data.json','https://raw.githubusercontent.com/camjr1985/catimba/codex/football-feed/official-standings-data.json'].map(async url=>{
      const response=await fetch(url,{cache:'no-store',signal:bounded});if(!response.ok)return null;
      return normalizeOfficialBrazilStandings(await response.json(),{competition,season});
    }));
    return candidates.filter(result=>result.status==='fulfilled'&&result.value).map(result=>result.value).sort((a,b)=>Date.parse(b.fetchedAt)-Date.parse(a.fetchedAt))[0]||null;
  }catch{return null;}
}

function integer(value,{signed=false}={}){
  if(typeof value==='string'){
    value=value.trim();if(!/^[+-]?\d+$/.test(value))return null;value=Number(value);
  }
  return Number.isInteger(value)&&value>=(signed?-9999:0)&&value<=9999?value:null;
}
function groupName(value){return plain(value)||'Classificação';}
function translated(value){return groupName(value).replace(/^Group\s+/i,'Grupo ').replace(/^League Phase$/i,'Fase de liga').replace(/^Overall$/i,'Classificação geral');}
function source(config,season){if(!config.league)return config.standingsBySeason?.[season]||config.standingsUrl||config.officialUrl||'';return config.knockout?`https://www.espn.com.br/futebol/calendario/_/liga/${config.league}`:`https://www.espn.com.br/futebol/classificacao/_/liga/${config.league}/temporada/${season}`;}
function base(competition,season,config){return {competition,season,seasonLabel:competitionSeasonLabel(competition,season),label:config?.label||'Campeonato',kind:'unavailable',tables:[],champion:null,honours:[],finalClassification:[],completed:false,sourceUrl:config?source(config,season):'',fetchedAt:null,stale:false,message:'A fonte ainda não forneceu uma tabela confirmada para este campeonato e temporada.'};}
function qualificationText(value){
  const label=plain(value,180);
  const labels={'Champions League':'Champions League','Champions League qualifying':'Eliminatórias da Champions League','Europa League':'Europa League','Europa League qualifying':'Eliminatórias da Europa League','Conference League qualifying':'Eliminatórias da Conference League','Conference League':'Conference League','Relegation':'Rebaixamento','Relegation playoff':'Play-off de rebaixamento','Qualifies for round of 16':'Oitavas de final','Advance to Round of 32':'Fase de 32','Advance to Round of 16':'Oitavas de final','Qualifies for knockout round playoffs':'Play-offs da fase eliminatória','Qualifies for knockout phase play-offs':'Play-offs da fase eliminatória','CONMEBOL Libertadores':'Libertadores','CONMEBOL Sudamericana':'Sul-Americana'};
  return labels[label]||label.replace(/Conference League Playoff Round/gi,'Play-offs da Conference League').replace(/Champions League (?:Playoff Round|Qualifying)/gi,'Eliminatórias da Champions League');
}

function normalizePayload(payload,competition,season,config){
  if(!payload||typeof payload!=='object'||String(yearOf(payload.season))!==season)throw Error('Temporada não confirmada.');
  const slugs=[payload.slug,payload.league?.slug].filter(value=>typeof value==='string');
  if(slugs.some(value=>value!==config.league))throw Error('Campeonato não confirmado.');
  const identities=[payload.name,payload.abbreviation,payload.league?.name].map(normalize).filter(Boolean);
  if(identities.length&&!identities.some(name=>config.names.includes(name)))throw Error('Campeonato não confirmado.');
  if(!identities.length&&!slugs.length)throw Error('Identidade da fonte ausente.');
  const tables=[],visited=new Set();
  function collect(node,depth=0){
    if(!node||typeof node!=='object'||visited.has(node)||depth>8)return;
    visited.add(node);
    const table=node.standings||((Array.isArray(node.entries))?node:null);
    if(table&&Array.isArray(table.entries)&&table.entries.length){
      if(table.season!==undefined&&String(yearOf(table.season))!==season)throw Error('Grupo de outra temporada.');
      if(table.entries.length>128||tables.length>=64)throw Error('Tabela fora do limite.');
      const ids=new Set();
      const rows=table.entries.map(entry=>{
        const teamId=String(entry?.team?.id??''),teamName=plain(entry?.team?.displayName||entry?.team?.name);
        if(!/^\d{1,25}$/.test(teamId)||!teamName||ids.has(teamId))throw Error('Equipe não confirmada.');
        ids.add(teamId);
        const stats=Array.isArray(entry.stats)?entry.stats:[];
        function stat(names,signed=false){const matches=stats.filter(item=>names.includes(item?.name));return matches.length===1?integer(matches[0].value??matches[0].displayValue,{signed}):null;}
        const rank=stat(['rank']);
        const qualified=stat(['advanced'])===1;
        const address=entry.team?.address||{},uf=[entry.team?.uf,address.state,address.stateProvince,address.stateCode].find(value=>typeof value==='string'&&UF_CODES.has(value.toUpperCase()));
        const row={teamId,teamName,uf:uf?uf.toUpperCase():null,rank:rank>0?rank:null,qualified,qualification:qualificationText(entry.note?.description)|| (qualified?'Classificado na fase informada pela fonte':'')};
        for(const [field,names] of Object.entries(STAT_FIELDS))row[field]=stat(names,['points','goalDifference'].includes(field));
        return row;
      }).sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity));
      tables.push({name:translated(node.name||table.displayName||table.name),rows});
    }
    for(const child of Array.isArray(node.children)?node.children:[])collect(child,depth+1);
  }
  collect(payload);
  const data=base(competition,season,config);data.fetchedAt=new Date().toISOString();
  if(tables.length){data.kind='tables';data.tables=tables;data.message=tables.length>1?'Classificação por grupos informada pela fonte.':'Classificação informada pela fonte.';}
  else if(config.knockout){data.kind='knockout';data.message='Competição em fases eliminatórias. Consulte os confrontos e resultados; não há tabela de pontos para exibir.';}
  // A completed round-robin table is evidence of a title. An in-progress leader is never a champion here.
  const end=Date.parse(payload.season?.endDate),rows=tables.length===1?tables[0].rows:[];
  if(config.format==='league'&&rows.length>=8&&rows.length<=32&&Number.isFinite(end)&&end<Date.now()
    &&rows.every(row=>row.played===2*(rows.length-1))&&rows.filter(row=>row.rank===1).length===1){
    const winner=rows.find(row=>row.rank===1);data.completed=true;
    data.champion={teamId:winner.teamId,teamName:winner.teamName,sourceUrl:data.sourceUrl,confirmedAt:data.fetchedAt,method:'final-standings'};
  }
  return data;
}

function finalStage(competition,slug){
  if(competition==='carioca')return slug==='taca-guanabara---final'?'Final do Carioca':null;
  if(competition==='argentina')return slug==='apertura---final'?'Apertura':slug==='clausura---final'?'Clausura':null;
  return /^(final|finals)$/.test(slug)?'Final':null;
}
function confirmedFinals(payloads,competition,season,config){
  const events=new Map();
  for(const payload of payloads){
    if(!Array.isArray(payload?.leagues)||payload.leagues.filter(league=>league?.slug===config.league).length!==1
      ||!Array.isArray(payload.events)||payload.events.length>1000)continue;
    for(const event of payload.events){
      const id=String(event?.id??'');
      if(!/^\d{1,25}$/.test(id)||String(event.season?.year)!==season||!seasonDateMatches(competition,season,event.date))continue;
      const stage=finalStage(competition,String(event.season?.slug||''));
      if(stage)events.set(id,{event,stage});
    }
  }
  const stages=new Map();for(const item of events.values()){const group=stages.get(item.stage)||[];group.push(item);stages.set(item.stage,group);}
  const honours=[];
  for(const [stage,items] of stages){
    items.sort((a,b)=>Date.parse(a.event.date)-Date.parse(b.event.date));
    const event=items.at(-1).event,id=String(event.id);
    const contests=(Array.isArray(event.competitions)?event.competitions:[]).filter(contest=>String(contest?.id)===id);
    if(contests.length!==1)continue;const contest=contests[0],status=contest.status?.type||event.status?.type;
    if(status?.completed!==true||status.state!=='post'||(event.status?.type&&(event.status.type.completed!==true||event.status.type.state!=='post'))||Date.parse(event.date)>Date.now()+300_000)continue;
    const teams=Array.isArray(contest.competitors)?contest.competitors:[];
    if(teams.length!==2||teams.filter(team=>team?.homeAway==='home').length!==1||teams.filter(team=>team?.homeAway==='away').length!==1)continue;
    if(teams.some(team=>!/^\d{1,25}$/.test(String(team?.team?.id??''))||!plain(team.team?.displayName||team.team?.name)))continue;
    if(String(teams[0].team.id)===String(teams[1].team.id))continue;
    const series=contest.series;
    let winnerId;
    if(series){
      if(series.completed!==true||!Array.isArray(series.competitors))continue;
      const winners=series.competitors.filter(team=>team.winner===true);if(winners.length!==1)continue;winnerId=String(winners[0].id);
    }else{
      if(items.length!==1||/\b(?:1st|2nd)\s+leg\b/i.test((contest.notes||[]).map(note=>note?.text||'').join(' ')))continue;
      const winners=teams.filter(team=>team.winner===true);if(winners.length!==1)continue;winnerId=String(winners[0].team.id);
    }
    const winner=teams.find(team=>String(team.team.id)===winnerId),runner=teams.find(team=>String(team.team.id)!==winnerId);
    if(!winner||!runner)continue;
    const home=teams.find(team=>team.homeAway==='home'),away=teams.find(team=>team.homeAway==='away');
    const score=team=>integer(typeof team.score==='object'?team.score?.value:team.score);
    const homeScore=score(home),awayScore=score(away);if(homeScore===null||awayScore===null)continue;
    const sourceUrl=`https://www.espn.com.br/futebol/partida/_/jogoId/${id}`;
    const resultText=`${plain(home.team.displayName||home.team.name)} ${homeScore} × ${awayScore} ${plain(away.team.displayName||away.team.name)}${status.name==='STATUS_FINAL_PEN'?' · pênaltis':status.name==='STATUS_FINAL_AET'?' · após prorrogação':''}`;
    honours.push({stage,teamId:winnerId,teamName:plain(winner.team.displayName||winner.team.name),runnerId:String(runner.team.id),runnerName:plain(runner.team.displayName||runner.team.name),sourceUrl,confirmedAt:new Date().toISOString(),decidedAt:event.date,resultText,method:'final-result'});
  }
  honours.sort((a,b)=>Date.parse(a.decidedAt)-Date.parse(b.decidedAt));
  return honours;
}
async function readFinals(competition,season,config,signal){
  const years=config.seasonMode==='split'?[season,String(Number(season)+1)]:[season];
  const results=await Promise.allSettled(years.map(async year=>{
    const response=await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${config.league}/scoreboard?dates=${year}&limit=1000`,{signal,cache:'no-store'});
    if(!response.ok)throw Error('Fonte dos confrontos indisponível.');return response.json();
  }));
  return confirmedFinals(results.filter(result=>result.status==='fulfilled').map(result=>result.value),competition,season,config);
}
function applyHonours(data,honours,competition){
  data.honours=honours;
  // Apertura and Clausura are separate titles, not a single annual Argentine champion.
  if(honours.length===1&&competition!=='argentina'){data.champion={...honours[0]};data.completed=true;}
  data.finalClassification=honours.flatMap(title=>[
    {rank:1,teamId:title.teamId,teamName:title.teamName,qualification:'Campeão',stage:title.stage},
    {rank:2,teamId:title.runnerId,teamName:title.runnerName,qualification:'Vice-campeão',stage:title.stage}
  ]);
  if(honours.length&&data.kind==='unavailable'){data.kind='knockout';data.message='A fonte confirmou a decisão. A classificação da final aparece abaixo; a tabela de pontos não está disponível.';}
  return data;
}
function validCache(value,competition,season,config){
  const data=value?.data;
  if(value?.version!==2||data?.competition!==competition||data.season!==season||data.label!==config.label||
    (data.officialSnapshot===true?!cbfSource(data.sourceUrl,competition,season):data.sourceUrl!==source(config,season))
    ||!Number.isFinite(Date.parse(data.fetchedAt))||Date.parse(data.fetchedAt)>Date.now()+300_000||!['tables','knockout'].includes(data.kind)
    ||typeof data.message!=='string'||data.message.length>500||!Array.isArray(data.tables)||data.tables.length>64
    ||typeof data.completed!=='boolean'||!Array.isArray(data.honours)||data.honours.length>4||!Array.isArray(data.finalClassification)||data.finalClassification.length>8)return false;
  if(value.checkedAt!==undefined&&(!Number.isFinite(Date.parse(value.checkedAt))||Date.parse(value.checkedAt)>Date.now()+300000))return false;
  if(data.officialSnapshot===true&&(!Array.isArray(data.phases)||data.phases.length>32||!data.phases.every(phase=>/^\d{1,10}$/.test(phase?.id)&&typeof phase.name==='string'&&phase.name.length<=120&&['tables','knockout'].includes(phase.kind)&&cbfSource(phase.sourceUrl,competition,season))))return false;
  const titleValid=title=>/^\d{1,25}$/.test(title?.teamId)&&typeof title.teamName==='string'&&title.teamName.length>0&&title.teamName.length<=120&&/^https:\/\/www\.espn\.com\.br\/futebol\/(?:partida|classificacao)\//.test(title.sourceUrl)&&Number.isFinite(Date.parse(title.confirmedAt));
  if(data.champion!==null&&!titleValid(data.champion))return false;
  if(!data.honours.every(title=>titleValid(title)&&typeof title.stage==='string'&&title.stage.length<=120&&typeof title.runnerName==='string'&&title.runnerName.length<=120&&/^\d{1,25}$/.test(title.runnerId)&&typeof title.resultText==='string'&&title.resultText.length<=400))return false;
  if(!data.finalClassification.every(row=>[1,2].includes(row?.rank)&&/^\d{1,25}$/.test(row.teamId)&&typeof row.teamName==='string'&&row.teamName.length<=120&&['Campeão','Vice-campeão'].includes(row.qualification)&&typeof row.stage==='string'&&row.stage.length<=120))return false;
  if(data.kind==='knockout')return ['cup','mixed'].includes(config.format)&&data.tables.length===0;
  return data.tables.length>0&&data.tables.every(group=>{
    if(typeof group?.name!=='string'||group.name.length>120||!Array.isArray(group.rows)||!group.rows.length||group.rows.length>128)return false;
    if(data.officialSnapshot===true&&(!cbfSource(group.sourceUrl,competition,season)||!/^\d{1,10}$/.test(group.phaseId)))return false;
    const ids=new Set();return group.rows.every(row=>{
      if(typeof row?.teamId!=='string'||!/^\d{1,25}$/.test(row.teamId)||ids.has(row.teamId)||typeof row.teamName!=='string'||!row.teamName.trim()||row.teamName.length>120)return false;
      ids.add(row.teamId);
      return (data.officialSnapshot!==true||(row.teamProvider==='cbf'&&UF_CODES.has(row.uf)))&&(row.uf===undefined||row.uf===null||UF_CODES.has(row.uf))&&(row.teamProvider===undefined||row.teamProvider==='cbf')&&typeof row.qualification==='string'&&row.qualification.length<=180&&typeof row.qualified==='boolean'&&(row.rank===null||(integer(row.rank)===row.rank&&row.rank>0))&&Object.keys(STAT_FIELDS).every(field=>row[field]===null||integer(row[field],{signed:['points','goalDifference'].includes(field)})===row[field]);
    });
  });
}

/** Read-only league-specific standings. It never reads or modifies prediction state. */
export async function fetchChampionshipStandings({competition,season,force=false}={}){
  season=String(season??'');const config=CONFIG[competition];
  if(!config||!/^20\d{2}$/.test(season))return {...base(competition,season,config),message:'Escolha um campeonato e uma temporada válidos.'};
  let availableEditions=[];
  if(config.scope==='state'){
    const state=await fetchStateStandings({competition,season,force});if(state)return {...state,label:config.label};
    availableEditions=(await fetchAvailableStateEditions({competition})).filter(edition=>edition.season!==season);
  }
  if(!config.league)return {...base(competition,season,config),availableEditions,officialOnly:true,sourceName:config.sourceName||'Federação estadual',message:availableEditions.length?`A edição ${season} não está nesta cópia. A fonte já publicou ${availableEditions.map(edition=>edition.seasonLabel).join(' e ')}; abra a edição disponível abaixo.`:`A tabela de ${config.label} ${season} pode ser consultada na federação. A cópia interna ainda não está disponível; abra a fonte oficial abaixo.`};
  const key=`catimba:championship-standings:v2:${config.league}:${season}`;
  let cached=memory.get(key);
  if(!cached){try{cached=JSON.parse(globalThis.localStorage?.getItem(key)||'null');}catch{}}
  if(!validCache(cached,competition,season,config))cached=null;
  if(cached)memory.set(key,cached);
  const age=cached?Date.now()-Date.parse(cached.checkedAt||cached.data.fetchedAt):Infinity;
  if(!force&&age>=0&&age<TTL)return {...cached.data,stale:cached.data.officialSnapshot===true};
  if(inFlight.has(key))return inFlight.get(key);
  const task=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18_000);
    try{
      // Start the official copy before an ESPN timeout can cancel its fallback request.
      const officialTask=config.division?fetchOfficialBrazilStandings({competition,season,signal:controller.signal}):Promise.resolve(null);
      const tableTask=(async()=>{
        const response=await fetch(`https://site.web.api.espn.com/apis/v2/sports/soccer/${config.league}/standings?season=${season}`,{signal:controller.signal,cache:'no-store'});
        if(!response.ok)throw Error('Fonte indisponível.');return normalizePayload(await response.json(),competition,season,config);
      })();
      const results=await Promise.allSettled([tableTask,config.format==='cup'||config.finalDecidesTitle===true?readFinals(competition,season,config,controller.signal):Promise.resolve([])]);
      let data=results[0].status==='fulfilled'?results[0].value:base(competition,season,config);
      const honours=results[1].status==='fulfilled'?results[1].value:[];
      if(data.kind==='unavailable'&&config.division){const official=await officialTask;if(official)data=official;}
      if(data.kind==='unavailable'&&cached)data={...cached.data,stale:true,message:'Não foi possível atualizar a tabela agora. Exibindo a última cópia guardada deste campeonato e temporada.'};
      applyHonours(data,honours.length?honours:cached?.data?.honours||[],competition);
      if(data.kind==='unavailable')throw Error('Fonte indisponível.');
      if(!data.fetchedAt)data.fetchedAt=new Date().toISOString();
      if(data.kind!=='unavailable'){
        const entry={version:2,data,checkedAt:new Date().toISOString()};memory.set(key,entry);
        try{globalThis.localStorage?.setItem(key,JSON.stringify(entry));}catch{}
      }
      return data;
    }catch{
      if(cached)return {...cached.data,stale:true,message:'Não foi possível atualizar a fonte agora. Exibindo a última cópia guardada deste campeonato e temporada.'};
      return {...base(competition,season,config),availableEditions,message:availableEditions.length?`A edição ${season} não está nesta cópia. Há outra edição publicada, identificada abaixo.`:`Não foi possível consultar uma tabela confirmada de ${config.label} ${season} agora. Tente atualizar ou confira a fonte.`};
    }finally{clearTimeout(timer);}
  })();
  inFlight.set(key,task);try{return await task;}finally{inFlight.delete(key);}
}

/** Renders groups independently; Brazilian Série A qualification zones are never applied. */
export function renderChampionshipStandings(container,data){
  const document=container.ownerDocument;
  const previousDetails=captureStandingDetails(container);
  const make=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const identify=(node,row)=>{node.dataset.teamId=String(row.teamId||'');node.dataset.teamName=row.teamName||'';if(UF_CODES.has(row.uf))node.dataset.teamUf=row.uf;if(['cbf','ge'].includes(row.teamProvider))node.dataset.teamProvider=row.teamProvider;};
  const teamCell=(row,champion=false)=>{const cell=make('th',undefined,'standings-team');cell.scope='row';const button=createClubNewsButton(document,row.teamName,{provider:row.teamProvider||'espn',teamId:row.teamId,uf:row.uf});cell.append(button||make('span',row.teamName,'standings-team-name'));if(champion){const mark=make('span','🏆','standings-champion-mark');mark.setAttribute('role','img');mark.setAttribute('aria-label','Campeão');cell.append(mark);}return cell;};
  const root=make('div',undefined,'generic-standings');
  const message=make('p',data?.message||'Aguardando a fonte.','muted');message.setAttribute('role','status');root.append(message);
  if(CONFIG[data?.competition]?.scope==='state'&&Array.isArray(data?.availableEditions))for(const edition of data.availableEditions.slice(0,3)){
    if(!/^20\d{2}$/.test(edition?.season)||edition.season===data.season||!plain(edition.editionName)||!plain(edition.seasonLabel))continue;
    const button=make('button',`Ver edição ${edition.seasonLabel} disponível`);button.type='button';button.dataset.competition=data.competition;button.dataset.season=edition.season;
    button.addEventListener('click',()=>document.dispatchEvent(new CustomEvent('catimba:competition',{detail:{competition:data.competition,season:edition.season}})));root.append(button);
  }
  if((data?.officialSnapshot||data?.stateSnapshot)&&Array.isArray(data.phases)){
    const details=make('details'),summary=make('summary',data.stateSnapshot?'Fases e confrontos na fonte':'Fases e confrontos na fonte oficial'),list=make('ul');details.append(summary);
    for(const phase of data.phases){const url=data.stateSnapshot?stateTableSource(phase.sourceUrl,data.competition):cbfSource(phase.sourceUrl,data.competition,data.season);if(!url)continue;const item=make('li'),link=make('a',`${phase.name} · ${phase.kind==='knockout'?'confrontos eliminatórios':'fase com classificação'}`);link.href=url;link.target='_blank';link.rel='noopener noreferrer';item.append(link);list.append(item);}
    details.append(list);root.append(details);
  }
  const honours=data?.honours?.length?data.honours:data?.champion?[data.champion]:[];
  for(const title of honours){
    const card=make('div',undefined,'champion-section generic-standings__champion');
    card.append(make('h4',`🏆 ${title.stage&&title.stage!=='Final'?`Campeão · ${title.stage}`:'Campeão confirmado'}: ${title.teamName}`));
    if(title.resultText)card.append(make('p',`Jogo decisivo: ${title.resultText}`));
    const link=make('a','Conferir o título na fonte');link.href=title.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';card.append(link);root.append(card);
  }
  if(data?.completed)root.append(make('p','Competição encerrada. O campeão está confirmado pela decisão ou pela classificação final da fonte.','muted'));
  if(data?.finalClassification?.length){
    const table=make('table',undefined,'standings-table championship-table championship-table--final'),head=make('thead'),headers=make('tr');table.append(make('caption',`${data.label} ${data.seasonLabel||data.season} · classificação da final`,'standings-caption'));
    for(const [label,className] of [['Pos.','standings-rank'],['Time','standings-team'],['Fase','standings-phase'],['Classificação','standings-status']]){const th=make('th',label,className);th.scope='col';headers.append(th);}head.append(headers);table.append(head);
    const body=make('tbody');for(const row of data.finalClassification){const tr=make('tr');identify(tr,row);tr.append(make('td',String(row.rank),'standings-rank'),teamCell(row,row.rank===1),make('td',row.stage,'standings-phase'),make('td',row.qualification,'standings-status'));body.append(tr);}table.append(body);
    const scroll=make('div',undefined,'table-scroll standings-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Classificação final: deslize ou use as setas para ver todas as colunas');scroll.append(table);root.append(scroll);
  }
  const groupRows=[];
  if(data?.kind==='tables'&&data.tables.some(group=>group.rows.some(row=>row.qualification||row.qualified))){
    const label=make('label',undefined,'generic-standings__filter'),filter=make('input');filter.type='checkbox';
    label.append(filter,make('span',' Mostrar somente classificados e zonas da fonte'));
    filter.addEventListener('change',()=>{for(const {node,row} of groupRows)node.hidden=filter.checked&&!row.qualified&&!row.qualification;});root.append(label);
  }
  if(data?.kind==='tables')for(const [groupIndex,group] of (data.tables||[]).entries()){
    const scroll=make('div',undefined,'table-scroll standings-scroll'),table=make('table',undefined,'standings-table championship-table');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label',`${data.label} · ${group.name}: deslize ou use as setas para ver todas as colunas`);
    const details=createStandingDetails(document);
    table.append(make('caption',`${data.label} ${data.seasonLabel||data.season} · ${group.name}`,'standings-caption'));
    const phaseUrl=data.officialSnapshot===true?cbfSource(group.sourceUrl,data.competition,data.season):null;
    if(phaseUrl){const link=make('a','Conferir esta fase na CBF');link.href=phaseUrl;link.target='_blank';link.rel='noopener noreferrer';root.append(link);}
    const head=make('thead'),headers=make('tr');
    for(const [label,title] of [['Pos.','Posição'],['Time','Clube'],['Pts','Pontos'],['J','Jogos'],['V','Vitórias'],['E','Empates'],['D','Derrotas'],['GP','Gols pró'],['GC','Gols contra'],['SG','Saldo de gols'],['Situação','Classificação ou destino informado pela fonte']]){const className=label==='Pos.'?'standings-rank':label==='Time'?'standings-team':label==='Situação'?'standings-status':`standings-stat${label==='Pts'?' standings-points':''}`;const th=make('th',label,className);th.scope='col';th.title=title;headers.append(th);}head.append(headers);table.append(head);
    const body=make('tbody');
    for(const row of group.rows){
      const tr=make('tr'),destination=row.qualification?(row.qualified||data.completed?'':'Zona: ')+row.qualification:'—';
      identify(tr,row);
      tr.append(make('td',row.rank===null||row.rank===undefined?'—':String(row.rank),'standings-rank'),teamCell(row,data.champion?.teamId===row.teamId));
      for(const [key,value] of [['points',row.points],['played',row.played],['wins',row.wins],['draws',row.draws],['losses',row.losses],['goalsFor',row.goalsFor],['goalsAgainst',row.goalsAgainst],['goalDifference',row.goalDifference]])tr.append(make('td',value===null||value===undefined?'—':String(value),`standings-stat${key==='points'?' standings-points':''}`));
      const situation=make('td',undefined,'standings-status');situation.append(row.qualification||row.qualified?details.createButton({key:[data.competition,data.season,group.phaseId||group.name,groupIndex,row.teamProvider||'espn',row.teamId].join(':'),teamName:row.teamName,context:`${data.label} ${data.seasonLabel||data.season} · ${group.name}`,paragraphs:[row.qualification?destination:'Classificado na fase informada pela fonte.']}):make('span','—'));tr.append(situation);
      groupRows.push({node:tr,row});body.append(tr);
    }
    table.append(body);scroll.append(table);root.append(scroll,details.element);
  }
  if(data?.tables?.some(group=>group.rows.some(row=>row.qualification)))root.append(make('p','Classificados e destinos seguem as indicações da fonte. Nas competições em andamento, as zonas de classificação podem mudar.','muted'));
  if(data?.stateSnapshot&&data.matches?.length){
    const details=make('details'),summary=make('summary','Confrontos publicados por fase'),list=make('ul');details.append(summary);
    for(const match of data.matches){const score=match.state==='PAST'&&match.homeScore!==null&&match.awayScore!==null?`${match.homeScore} × ${match.awayScore}`:'×';list.append(make('li',`${match.phase} · ${match.date.split('-').reverse().join('/')} · ${match.home} ${score} ${match.away}`));}
    details.append(list);root.append(details);
  }
  if(data?.fetchedAt&&Number.isFinite(Date.parse(data.fetchedAt))){const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(data.fetchedAt));root.append(make('p',`${data.stale?'Cópia consultada':'Última consulta'}: ${date} (Lisboa).`,'muted'));}
  try{
    const url=new URL(data?.sourceUrl);
    const config=CONFIG[data?.competition],official=config&&!config.league&&url.href===source(config,data.season),cbf=data.officialSnapshot===true&&cbfSource(url.href,data.competition,data.season),state=data.stateSnapshot===true&&stateTableSource(url.href,data.competition);
    if((url.protocol==='https:'&&url.hostname==='www.espn.com.br')||(official&&['https:','http:'].includes(url.protocol))||cbf||state){
      const link=make('a',state?'Conferir tabela e edição no ge':cbf?'Consultar classificação oficial na CBF':official?`Consultar tabela oficial · ${config.sourceName||'federação estadual'}`:data?.kind==='knockout'?'Conferir confrontos e resultados na ESPN':'Conferir classificação na ESPN');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';root.append(link);
      if(state&&config?.officialUrl){const federation=new URL(config.officialUrl);if(federation.protocol==='https:'&&!federation.username&&!federation.password&&!federation.port){const officialLink=make('a',`Consultar federação · ${config.sourceName}`);officialLink.href=federation.href;officialLink.target='_blank';officialLink.rel='noopener noreferrer';root.append(make('p'));root.append(officialLink);}}
    }
  }catch{}
  container.replaceChildren(root);restoreStandingDetails(container,previousDetails);return root;
}
export const mountGenericStandings=renderChampionshipStandings;
