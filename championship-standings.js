import {COMPETITION_BY_ID,competitionSeasonLabel,seasonDateMatches} from './competition-config.js?v=20261130-mundo';
import {createClubNewsButton} from './club-news-link.js?v=20261130-clubes';
const CONFIG=COMPETITION_BY_ID;
const TTL=180_000,memory=new Map(),inFlight=new Map();
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const plain=(value,max=120)=>typeof value==='string'?value.trim().slice(0,max):'';
const yearOf=value=>value&&typeof value==='object'?value.year:value;
const STAT_FIELDS={points:['points'],played:['gamesPlayed'],wins:['wins'],draws:['ties','draws'],losses:['losses'],goalsFor:['pointsFor','goalsFor'],goalsAgainst:['pointsAgainst','goalsAgainst'],goalDifference:['pointDifferential','goalDifference']};

function integer(value,{signed=false}={}){
  if(typeof value==='string'){
    value=value.trim();if(!/^[+-]?\d+$/.test(value))return null;value=Number(value);
  }
  return Number.isInteger(value)&&value>=(signed?-9999:0)&&value<=9999?value:null;
}
function groupName(value){return plain(value)||'Classificação';}
function translated(value){return groupName(value).replace(/^Group\s+/i,'Grupo ').replace(/^League Phase$/i,'Fase de liga').replace(/^Overall$/i,'Classificação geral');}
function source(config,season){return config.knockout?`https://www.espn.com.br/futebol/calendario/_/liga/${config.league}`:`https://www.espn.com.br/futebol/classificacao/_/liga/${config.league}/temporada/${season}`;}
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
        const row={teamId,teamName,rank:rank>0?rank:null,qualified,qualification:qualificationText(entry.note?.description)|| (qualified?'Classificado na fase informada pela fonte':'')};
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
  if(value?.version!==2||data?.competition!==competition||data.season!==season||data.label!==config.label||data.sourceUrl!==source(config,season)
    ||!Number.isFinite(Date.parse(data.fetchedAt))||Date.parse(data.fetchedAt)>Date.now()+300_000||!['tables','knockout'].includes(data.kind)
    ||typeof data.message!=='string'||data.message.length>500||!Array.isArray(data.tables)||data.tables.length>64
    ||typeof data.completed!=='boolean'||!Array.isArray(data.honours)||data.honours.length>4||!Array.isArray(data.finalClassification)||data.finalClassification.length>8)return false;
  const titleValid=title=>/^\d{1,25}$/.test(title?.teamId)&&typeof title.teamName==='string'&&title.teamName.length>0&&title.teamName.length<=120&&/^https:\/\/www\.espn\.com\.br\/futebol\/(?:partida|classificacao)\//.test(title.sourceUrl)&&Number.isFinite(Date.parse(title.confirmedAt));
  if(data.champion!==null&&!titleValid(data.champion))return false;
  if(!data.honours.every(title=>titleValid(title)&&typeof title.stage==='string'&&title.stage.length<=120&&typeof title.runnerName==='string'&&title.runnerName.length<=120&&/^\d{1,25}$/.test(title.runnerId)&&typeof title.resultText==='string'&&title.resultText.length<=400))return false;
  if(!data.finalClassification.every(row=>[1,2].includes(row?.rank)&&/^\d{1,25}$/.test(row.teamId)&&typeof row.teamName==='string'&&row.teamName.length<=120&&['Campeão','Vice-campeão'].includes(row.qualification)&&typeof row.stage==='string'&&row.stage.length<=120))return false;
  if(data.kind==='knockout')return config.format==='cup'&&data.tables.length===0;
  return data.tables.length>0&&data.tables.every(group=>{
    if(typeof group?.name!=='string'||group.name.length>120||!Array.isArray(group.rows)||!group.rows.length||group.rows.length>128)return false;
    const ids=new Set();return group.rows.every(row=>{
      if(typeof row?.teamId!=='string'||!/^\d{1,25}$/.test(row.teamId)||ids.has(row.teamId)||typeof row.teamName!=='string'||!row.teamName.trim()||row.teamName.length>120)return false;
      ids.add(row.teamId);
      return typeof row.qualification==='string'&&row.qualification.length<=180&&typeof row.qualified==='boolean'&&(row.rank===null||(integer(row.rank)===row.rank&&row.rank>0))&&Object.keys(STAT_FIELDS).every(field=>row[field]===null||integer(row[field],{signed:['points','goalDifference'].includes(field)})===row[field]);
    });
  });
}

/** Read-only league-specific standings. It never reads or modifies prediction state. */
export async function fetchChampionshipStandings({competition,season,force=false}={}){
  season=String(season??'');const config=CONFIG[competition];
  if(!config||!/^20\d{2}$/.test(season))return {...base(competition,season,config),message:'Escolha um campeonato e uma temporada válidos.'};
  const key=`catimba:championship-standings:v2:${config.league}:${season}`;
  let cached=memory.get(key);
  if(!cached){try{cached=JSON.parse(globalThis.localStorage?.getItem(key)||'null');}catch{}}
  if(!validCache(cached,competition,season,config))cached=null;
  if(cached)memory.set(key,cached);
  const age=cached?Date.now()-Date.parse(cached.data.fetchedAt):Infinity;
  if(!force&&age>=0&&age<TTL)return {...cached.data,stale:false};
  if(inFlight.has(key))return inFlight.get(key);
  const task=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18_000);
    try{
      const tableTask=(async()=>{
        const response=await fetch(`https://site.web.api.espn.com/apis/v2/sports/soccer/${config.league}/standings?season=${season}`,{signal:controller.signal,cache:'no-store'});
        if(!response.ok)throw Error('Fonte indisponível.');return normalizePayload(await response.json(),competition,season,config);
      })();
      const results=await Promise.allSettled([tableTask,config.format==='cup'?readFinals(competition,season,config,controller.signal):Promise.resolve([])]);
      let data=results[0].status==='fulfilled'?results[0].value:base(competition,season,config);
      const honours=results[1].status==='fulfilled'?results[1].value:[];
      if(data.kind==='unavailable'&&cached)data={...cached.data,stale:true,message:'Não foi possível atualizar a tabela agora. Exibindo a última cópia guardada deste campeonato e temporada.'};
      applyHonours(data,honours.length?honours:cached?.data?.honours||[],competition);
      if(data.kind==='unavailable')throw Error('Fonte indisponível.');
      if(!data.fetchedAt)data.fetchedAt=new Date().toISOString();
      if(data.kind!=='unavailable'){
        const entry={version:2,data};memory.set(key,entry);
        try{globalThis.localStorage?.setItem(key,JSON.stringify(entry));}catch{}
      }
      return data;
    }catch{
      if(cached)return {...cached.data,stale:true,message:'Não foi possível atualizar a fonte agora. Exibindo a última cópia guardada deste campeonato e temporada.'};
      return {...base(competition,season,config),message:`Não foi possível consultar uma tabela confirmada de ${config.label} ${season} agora. Tente atualizar ou confira a fonte.`};
    }finally{clearTimeout(timer);}
  })();
  inFlight.set(key,task);try{return await task;}finally{inFlight.delete(key);}
}

/** Renders groups independently; Brazilian Série A qualification zones are never applied. */
export function renderChampionshipStandings(container,data){
  const document=container.ownerDocument;
  const make=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('div',undefined,'generic-standings');
  const message=make('p',data?.message||'Aguardando a fonte.','muted');message.setAttribute('role','status');root.append(message);
  const honours=data?.honours?.length?data.honours:data?.champion?[data.champion]:[];
  for(const title of honours){
    const card=make('div',undefined,'champion-section generic-standings__champion');
    card.append(make('h4',`🏆 ${title.stage&&title.stage!=='Final'?`Campeão · ${title.stage}`:'Campeão confirmado'}: ${title.teamName}`));
    if(title.resultText)card.append(make('p',`Jogo decisivo: ${title.resultText}`));
    const link=make('a','Conferir o título na fonte');link.href=title.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';card.append(link);root.append(card);
  }
  if(data?.completed)root.append(make('p','Competição encerrada. O campeão está confirmado pela decisão ou pela classificação final da fonte.','muted'));
  if(data?.finalClassification?.length){
    const table=make('table'),head=make('thead'),headers=make('tr');table.append(make('caption',`${data.label} ${data.seasonLabel||data.season} · classificação da final`));
    for(const label of ['Pos.','Time','Fase','Classificação']){const th=make('th',label);th.scope='col';headers.append(th);}head.append(headers);table.append(head);
    const body=make('tbody');for(const row of data.finalClassification){const tr=make('tr');for(const value of [row.rank,`${row.rank===1?'🏆 ':''}${row.teamName}`,row.stage,row.qualification])tr.append(make('td',String(value)));const button=createClubNewsButton(document,row.teamName);if(button){tr.children[1].replaceChildren(button);if(row.rank===1)tr.children[1].append(make('span','🏆'));}body.append(tr);}table.append(body);
    const scroll=make('div',undefined,'table-scroll');scroll.append(table);root.append(scroll);
  }
  const groupRows=[];
  if(data?.kind==='tables'&&data.tables.some(group=>group.rows.some(row=>row.qualification||row.qualified))){
    const label=make('label',undefined,'generic-standings__filter'),filter=make('input');filter.type='checkbox';
    label.append(filter,make('span',' Mostrar somente classificados e zonas da fonte'));
    filter.addEventListener('change',()=>{for(const {node,row} of groupRows)node.hidden=filter.checked&&!row.qualified&&!row.qualification;});root.append(label);
  }
  if(data?.kind==='tables')for(const group of data.tables||[]){
    const scroll=make('div',undefined,'table-scroll'),table=make('table');
    table.append(make('caption',`${data.label} ${data.seasonLabel||data.season} · ${group.name}`));
    const head=make('thead'),headers=make('tr');
    for(const label of ['Pos.','Time','Pts','J','V','E','D','GP','GC','SG','Classificação / destino']){const th=make('th',label);th.scope='col';headers.append(th);}head.append(headers);table.append(head);
    const body=make('tbody');
    for(const row of group.rows){
      const tr=make('tr'),destination=row.qualification?(row.qualified||data.completed?'':'Zona: ')+row.qualification:'—';
      for(const value of [row.rank,`${data.champion?.teamId===row.teamId?'🏆 ':''}${row.teamName}`,row.points,row.played,row.wins,row.draws,row.losses,row.goalsFor,row.goalsAgainst,row.goalDifference,destination])tr.append(make('td',value===null||value===undefined?'—':String(value)));
      const button=createClubNewsButton(document,row.teamName);if(button){tr.children[1].replaceChildren(button);if(data.champion?.teamId===row.teamId)tr.children[1].append(make('span','🏆'));}
      groupRows.push({node:tr,row});body.append(tr);
    }
    table.append(body);scroll.append(table);root.append(scroll);
  }
  if(data?.tables?.some(group=>group.rows.some(row=>row.qualification)))root.append(make('p','Classificados e destinos seguem as indicações da fonte. Nas competições em andamento, as zonas de classificação podem mudar.','muted'));
  if(data?.fetchedAt&&Number.isFinite(Date.parse(data.fetchedAt))){const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(data.fetchedAt));root.append(make('p',`${data.stale?'Cópia consultada':'Última consulta'}: ${date} (Lisboa).`,'muted'));}
  try{
    const url=new URL(data?.sourceUrl);
    if(url.protocol==='https:'&&url.hostname==='www.espn.com.br'){
      const link=make('a',data?.kind==='knockout'?'Conferir confrontos e resultados na ESPN':'Conferir classificação na ESPN');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';root.append(link);
    }
  }catch{}
  container.replaceChildren(root);return root;
}
export const mountGenericStandings=renderChampionshipStandings;
