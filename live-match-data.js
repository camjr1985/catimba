import { COMPETITION_BY_ID,seasonDateMatches } from './competition-config.js?v=d1207';
const CACHE_TTL = 30_000;
const memory = new Map();
const inFlight = new Map();
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');
const teamKey = value => {
  const key=normalize(value);
  if(['palmeiras','sepalmeiras','pal'].includes(key))return 'palmeiras';
  if(['estudiantes','estudiantesdelaplata','estudianteslp','est'].includes(key))return 'estudiantes';
  const aliases=[
    ['atleticomg','atleticomineiro','clubatleticomineiro','cam'],
    ['athleticopr','athleticoparanaense','atleticoparanaense','cap'],
    ['vascodagama','vasco','crvascodagama','vas'],
    ['redbullbragantino','rbbragantino','bragantino','rbb'],
    ['gremio','gremioportoalegre','gre'],['saopaulo','saopaulofc','sao'],
    ['flamengo','crflamengo','fla'],['chapecoense','achapecoense','cha'],
    ['corinthians','sccorinthianspaulista','cor'],['internacional','scinternacional','int'],
    ['botafogo','botafogofr','bot'],['fluminense','fluminensefc','flu'],
    ['cruzeiro','cruzeiroec','cru'],['coritiba','coritibafc','cfc'],['mirassol','mirassolfc','mir'],
    ['bahia','ecbahia','bah'],['vitoria','ecvitoria','vit'],['santos','santosfc','san'],['remo','clubedoremo']
  ];
  const group=aliases.find(names=>names.includes(key));if(group)return group[0];
  return key;
};
const DEFINITIONS = [
  {key:'ballPossession',label:'Posse de bola',names:['possessionPct','possessionPercentage','ballPossession'],unit:'%'},
  {key:'totalShots',label:'Finalizações',names:['totalShots','shots']},
  {key:'shotsOnTarget',label:'Finalizações no alvo',names:['shotsOnTarget','shotsOnGoal']},
  {key:'cornerKicks',label:'Escanteios',names:['wonCorners','cornerKicks','corners']},
  {key:'foulsCommitted',label:'Faltas cometidas',names:['foulsCommitted','fouls']},
  {key:'yellowCards',label:'Cartões amarelos',names:['yellowCards']},
  {key:'redCards',label:'Cartões vermelhos',names:['redCards']},
  {key:'offsides',label:'Impedimentos',names:['offsides']},
  {key:'saves',label:'Defesas',names:['saves']}
];
const PLAYER_DEFINITIONS = [
  {key:'totalGoals',label:'Gols'},
  {key:'goalAssists',label:'Assistências'},
  {key:'totalShots',label:'Finalizações'},
  {key:'shotsOnTarget',label:'Finalizações no alvo'},
  {key:'foulsCommitted',label:'Faltas cometidas'},
  {key:'foulsSuffered',label:'Faltas sofridas'},
  {key:'yellowCards',label:'Cartões amarelos'},
  {key:'redCards',label:'Cartões vermelhos'},
  {key:'offsides',label:'Impedimentos'},
  {key:'saves',label:'Defesas'}
];
const PLAYER_POSITIONS = {
  G:'Goleiro',GK:'Goleiro',CD:'Zagueiro','CD-L':'Zagueiro pela esquerda','CD-R':'Zagueiro pela direita',
  D:'Defensor',LD:'Lateral esquerdo',RD:'Lateral direito',LB:'Lateral esquerdo',RB:'Lateral direito',
  M:'Meio-campista',CM:'Meio-campista','CM-L':'Meio-campista pela esquerda','CM-R':'Meio-campista pela direita',
  LM:'Meio-campista pela esquerda',RM:'Meio-campista pela direita',DM:'Volante',AM:'Meia ofensivo',
  F:'Atacante',CF:'Centroavante','CF-L':'Atacante pela esquerda','CF-R':'Atacante pela direita',
  LF:'Atacante pela esquerda',RF:'Atacante pela direita',SUB:'Reserva'
};
const emptyStats = () => DEFINITIONS.map(({key,label,unit})=>({key,label,home:null,away:null,...(unit?{unit}:{})}));
const pairNames = team => [team?.displayName,team?.shortDisplayName,team?.name,team?.abbreviation]
  .filter(name=>typeof name==='string'&&name.trim()).map(teamKey);

function numberValue(value,{integer=false,percent=false}={}) {
  if(value&&typeof value==='object')value=value.value??value.displayValue;
  if(typeof value==='string') {
    value=value.trim();
    if(!value||!/^\d+(?:[.,]\d+)?\s*%?$/.test(value))return null;
    value=value.replace(/\s*%$/,'').replace(',','.');
  }
  if(typeof value!=='number'&&typeof value!=='string')return null;
  const number=Number(value);
  return Number.isFinite(number)&&number>=0&&number<=(percent?100:999)
    &&(!integer||Number.isInteger(number))?number:null;
}

function dateInBrazil(value) {
  if(!Number.isFinite(Date.parse(value)))return '';
  const parts=new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(new Date(value));
  const part=key=>parts.find(item=>item.type===key)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function fixtureConfig(fixture) {
  const eventId=String(fixture?.eventId??'');
  const league=COMPETITION_BY_ID[fixture?.competition]?.league;
  if(typeof fixture?.id!=='string'||!fixture.id||!league
    ||!/^\d+$/.test(eventId)||!/^\d{4}$/.test(String(fixture.season))||typeof fixture.kickoff!=='string'
    ||!Number.isFinite(Date.parse(fixture.kickoff))||!seasonDateMatches(fixture.competition,fixture.season,fixture.kickoff)
    ||typeof fixture.home!=='string'||typeof fixture.away!=='string'
    ||!teamKey(fixture.home)||!teamKey(fixture.away)||teamKey(fixture.home)===teamKey(fixture.away))return null;
  return {eventId,league,signature:JSON.stringify([fixture.id,eventId,fixture.season,fixture.kickoff,teamKey(fixture.home),teamKey(fixture.away),String(fixture.homeTeam?.id||''),String(fixture.awayTeam?.id||'')]),
    key:`catimba:live-match:v1:${league}:${eventId}`};
}

function safeSource(header,eventId) {
  for(const link of [...(header?.links||[]),...(header?.linksv4||[])]){
    try{
      const url=new URL(link.href);
      if(url.protocol==='https:'&&/(^|\.)espn\.(com|com\.br)$/i.test(url.hostname)
        &&url.pathname.includes(`/gameId/${eventId}`))return url.href;
    }catch{}
  }
  return `https://www.espn.com.br/futebol/partida/_/jogoId/${eventId}`;
}

function unavailable(fixture,eventId,error) {
  return {fixtureId:fixture?.id||'',state:'unavailable',completed:false,
    home:{name:fixture?.home||'Palmeiras',score:null},away:{name:fixture?.away||'Estudiantes',score:null},
    clock:'',period:null,statusText:'Aguardando a fonte',stats:emptyStats(),events:[],
    sourceUrl:eventId?safeSource(null,eventId):'',fetchedAt:null,stale:false,error};
}

function statusText(status,state) {
  const name=String(status.type?.name||'');
  if(/CANCEL/i.test(name))return 'Jogo cancelado';
  if(/POSTPON/i.test(name))return 'Jogo adiado';
  if(/ABANDON/i.test(name))return 'Jogo abandonado';
  if(/SUSPEND|DELAY/i.test(name))return 'Jogo interrompido';
  if(state==='post')return 'Encerrado';
  if(/HALFTIME|HALF_TIME/i.test(name))return Number(status.period)>2?'Intervalo da prorrogação':'Intervalo';
  if(/PENALT|SHOOTOUT/i.test(name)||Number(status.period)===5)return 'Disputa de pênaltis';
  if(state==='pre')return 'Agendado';
  if(Number(status.period)===1)return '1º tempo';
  if(Number(status.period)===2)return '2º tempo';
  if(Number(status.period)>=3)return 'Prorrogação';
  return state==='in'?'Ao vivo':'Aguardando a fonte';
}

function statistic(team,definition) {
  const matches=(Array.isArray(team?.statistics)?team.statistics:[])
    .filter(stat=>definition.names.includes(stat.name));
  if(matches.length!==1)return null;
  const stat=matches[0];
  return numberValue(stat.value??stat.displayValue,{integer:definition.unit!=='%',percent:definition.unit==='%'});
}

function rosterFor(payload,person,name,active) {
  const id=String(person.team?.id??person.id??'');
  const matches=(Array.isArray(payload.rosters)?payload.rosters:[])
    .filter(roster=>String(roster?.team?.id??'')===id&&pairNames(roster.team).includes(teamKey(name)));
  if(matches.length!==1||!Array.isArray(matches[0].roster)||matches[0].roster.length>60)return null;
  const roster=matches[0],players=[],ids=new Set();
  for(const row of roster.roster){
    const athlete=row?.athlete,playerId=String(athlete?.id??'');
    const playerName=typeof athlete?.displayName==='string'?athlete.displayName.trim():'';
    if(!/^\d+$/.test(playerId)||!playerName||typeof row.starter!=='boolean')continue;
    if(ids.has(playerId))return null;
    ids.add(playerId);
    const sourceStats=Array.isArray(row.stats)?row.stats:[];
    const stats=PLAYER_DEFINITIONS.map(({key,label})=>{
      const found=sourceStats.filter(stat=>stat?.name===key);
      return {key,label,value:active&&found.length===1?numberValue(found[0].value??found[0].displayValue,{integer:true}):null};
    });
    const jersey=String(row.jersey??'');
    const code=typeof row.position?.abbreviation==='string'?row.position.abbreviation.slice(0,20):'';
    const place=numberValue(row.formationPlace,{integer:true});
    const redCards=stats.find(stat=>stat.key==='redCards').value;
    const flags=typeof row.subbedIn==='boolean'&&typeof row.subbedOut==='boolean';
    // `active` in the source also marks unused substitutes; only explicit match flags identify participation.
    const onField=active&&flags?(!(row.starter||row.subbedIn)||row.subbedOut?false:redCards===null?null:redCards===0):null;
    players.push({id:playerId,name:playerName.slice(0,100),number:/^\d{1,3}$/.test(jersey)?jersey:null,
      position:PLAYER_POSITIONS[code]||'Posição não informada',positionCode:code,starter:row.starter,onField,
      fieldPosition:row.starter&&place!==null&&place>=1&&place<=11?place:null,
      subbedIn:flags?row.subbedIn:null,subbedOut:flags?row.subbedOut:null,stats});
  }
  if(!players.length)return null;
  const formation=typeof roster.formation==='string'&&/^\d(?:-\d){1,5}$/.test(roster.formation)?roster.formation:null;
  return {name,formation,coach:null,players};
}

/** Called only after the parent summary has passed event/date/team identity guards. */
export function normalizeMatchLineups(payload,home,away,active){
  const lineups={home:rosterFor(payload,{team:{id:home.id}},home.name,active),away:rosterFor(payload,{team:{id:away.id}},away.name,active)};
  if(active)for(const event of Array.isArray(payload.keyEvents)?payload.keyEvents.slice(0,300):[]){
    if(event?.type?.type!=='substitution'||event.shootout===true)continue;
    const side=String(event.team?.id)===String(home.id)?'home':String(event.team?.id)===String(away.id)?'away':null;
    const players=side?lineups[side]?.players:[];
    const pair=(Array.isArray(event.participants)?event.participants:[]).map(p=>players?.find(row=>row.id===String(p.athlete?.id)));
    if(pair.length!==2||pair.some(p=>!p)||pair[0].id===pair[1].id)continue;
    const candidates=[pair,[pair[1],pair[0]]].filter(([incoming,outgoing])=>incoming.subbedIn===true&&outgoing.subbedOut===true);
    // Neither participant order nor the English event text assigns a role.
    if(candidates.length===1){const [incoming,outgoing]=candidates[0];if(!incoming.replacesId)incoming.replacesId=outgoing.id;}
  }
  return lineups;
}

function eventList(events,home,away,lineups) {
  if(!Array.isArray(events))return [];
  const labels={goal:'Gol','own-goal':'Gol contra','penalty---scored':'Gol de pênalti',
    'yellow-card':'Cartão amarelo','red-card':'Cartão vermelho','yellow-red-card':'Segundo amarelo',
    substitution:'Substituição',halftime:'Fim do primeiro tempo','end-regular-time':'Fim dos 90 minutos'};
  const seen=new Set(),list=[];
  for(const event of events){
    const type=String(event?.type?.type||''),label=labels[type]||(/^goal---/.test(type)?'Gol':'');
    const id=String(event?.id??'');
    if(!label||!id||id.length>100||seen.has(id)||event.shootout===true)continue;
    const goal=/^(goal(?:---.*)?|own-goal|penalty---scored)$/.test(type);
    if(goal&&(event.scoringPlay!==true||/disallow|cancel|review|no.goal/i.test(`${type} ${event.text||''}`)))continue;
    seen.add(id);
    const teamId=String(event.team?.id??'');
    const team=teamId&&teamId===String(home.id)?home.name:teamId&&teamId===String(away.id)?away.name:null;
    const side=teamId===String(home.id)?'home':teamId===String(away.id)?'away':null;
    const roster=side?lineups?.[side]?.players:[];
    const participants=(Array.isArray(event.participants)?event.participants:[]).slice(0,4).flatMap(person=>{
      const name=typeof person.athlete?.displayName==='string'?person.athlete.displayName.trim().slice(0,100):'';
      const athleteId=String(person.athlete?.id??''),player=roster?.find(row=>row.id===athleteId);
      return name?[{id:/^\d{1,25}$/.test(athleteId)?athleteId:null,name:player?.name||name,rosterMatched:Boolean(player),...(player?.number?{number:player.number}:{}),...(player?.replacesId?{replacesId:player.replacesId}:{})}]:[];
    });
    const shirt=person=>`${person.number?'#'+person.number+' ':''}${person.name}`;
    const incoming=type==='substitution'&&participants.length===2?participants.find(p=>p.replacesId===participants.find(other=>other!==p)?.id):null;
    const outgoing=incoming?participants.find(p=>p!==incoming):null;
    if(incoming){incoming.role='in';outgoing.role='out';}
    const detail=incoming?`Entra ${shirt(incoming)} · sai ${shirt(outgoing)}`:participants.map(shirt).join(' · ');
    list.push({id,minute:typeof event.clock?.displayValue==='string'?event.clock.displayValue.slice(0,24):'',
      text:detail?`${label} · ${detail}`:label,type,label,scoring:goal,
      teamId:team?teamId:null,participants,...(team?{team}:{})});
  }
  return list.slice(-300);
}

function normalizeSummary(payload,fixture,config) {
  const header=payload?.header;
  if(String(header?.id)!==config.eventId||Number(header.season?.year)!==Number(fixture.season)
    ||(header.league?.slug&&header.league.slug!==config.league))throw Error('Identidade da partida não confirmada.');
  const competitions=(Array.isArray(header.competitions)?header.competitions:[])
    .filter(game=>String(game.id)===config.eventId);
  if(competitions.length!==1)throw Error('Partida não localizada de forma única.');
  const game=competitions[0];
  if(Date.parse(game.date)!==Date.parse(fixture.kickoff)||!Array.isArray(game.competitors)||game.competitors.length!==2)
    throw Error('Data ou participantes não confirmados.');
  const findTeam=name=>game.competitors.filter(person=>pairNames(person.team).includes(teamKey(name)));
  const homes=findTeam(fixture.home),aways=findTeam(fixture.away);
  if(homes.length!==1||aways.length!==1||homes[0]===aways[0])throw Error('Equipes não confirmadas.');
  const home=homes[0],away=aways[0],status=game.status||{},type=status.type||{};
  if((fixture.homeTeam?.id&&String(home.team?.id??home.id)!==String(fixture.homeTeam.id))
    ||(fixture.awayTeam?.id&&String(away.team?.id??away.id)!==String(fixture.awayTeam.id)))throw Error('IDs das equipes não confirmados.');
  const state=['pre','in','post'].includes(type.state)?type.state:'unavailable';
  const active=state==='in'||state==='post';
  const bodyTeams=Array.isArray(payload.boxscore?.teams)?payload.boxscore.teams:[];
  function boxFor(person){
    const id=String(person.team?.id??person.id??'');
    const matches=bodyTeams.filter(team=>String(team.team?.id??'')===id&&pairNames(team.team)
      .some(name=>pairNames(person.team).includes(name)));
    return matches.length===1?matches[0]:null;
  }
  const homeBox=boxFor(home),awayBox=boxFor(away);
  const lineups=normalizeMatchLineups(payload,{id:home.team?.id??home.id,name:fixture.home},{id:away.team?.id??away.id,name:fixture.away},active);
  const matchEvents=active?eventList(payload.keyEvents,{id:home.team?.id??home.id,name:fixture.home},
    {id:away.team?.id??away.id,name:fixture.away},lineups):[];
  const side=(person,name)=>({name,score:active?numberValue(person.score,{integer:true}):null,
    ...(active&&numberValue(person.shootoutScore??person.shootOutScore,{integer:true})!==null
      ?{shootoutScore:numberValue(person.shootoutScore??person.shootOutScore,{integer:true})}:{})});
  return {fixtureId:fixture.id,
    sourceIdentity:{eventId:config.eventId,season:String(header.season.year),kickoff:new Date(game.date).toISOString(),
      homeTeamId:String(home.team?.id??home.id??''),awayTeamId:String(away.team?.id??away.id??''),
      homeAwayValid:home.homeAway==='home'&&away.homeAway==='away'},
    state,completed:state==='post'&&type.completed===true,
    home:side(home,fixture.home),away:side(away,fixture.away),
    clock:active&&typeof status.displayClock==='string'?status.displayClock.slice(0,24):'',
    period:active&&Number.isInteger(status.period)&&status.period>=0&&status.period<=10?status.period:null,
    statusText:statusText(status,state),
    stats:DEFINITIONS.map(definition=>({key:definition.key,label:definition.label,
      home:active?statistic(homeBox,definition):null,away:active?statistic(awayBox,definition):null,
      ...(definition.unit?{unit:definition.unit}:{})})),
    events:matchEvents.slice(-8).reverse().map(({id,minute,text,team})=>({id,minute,text,...(team?{team}:{})})),
    matchEvents,eventsComplete:Array.isArray(payload.keyEvents)&&payload.keyEvents.length<=300,
    lineups,
    sourceUrl:safeSource(header,config.eventId),fetchedAt:new Date().toISOString(),stale:false,error:''};
}

function validCached(data,fixture) {
  return data&&data.fixtureId===fixture.id&&['pre','in','post','unavailable'].includes(data.state)
    &&typeof data.completed==='boolean'&&data.home?.name===fixture.home&&data.away?.name===fixture.away
    &&[data.home.score,data.away.score].every(value=>value===null||numberValue(value,{integer:true})===value)
    &&Array.isArray(data.stats)&&data.stats.length===DEFINITIONS.length
    &&data.stats.every((stat,index)=>stat.key===DEFINITIONS[index].key&&stat.label===DEFINITIONS[index].label
      &&stat.unit===DEFINITIONS[index].unit
      &&[stat.home,stat.away].every(value=>value===null||numberValue(value,{percent:stat.unit==='%',integer:stat.unit!=='%'})===value))
    &&Number.isFinite(Date.parse(data.fetchedAt))&&typeof data.sourceUrl==='string'
    &&typeof data.clock==='string'&&typeof data.statusText==='string'&&Array.isArray(data.events)&&data.events.length<=8
    &&data.events.every(event=>typeof event?.id==='string'&&typeof event.minute==='string'&&typeof event.text==='string'
      &&(event.team===undefined||typeof event.team==='string'))
    &&(data.matchEvents===undefined||(typeof data.eventsComplete==='boolean'&&Array.isArray(data.matchEvents)&&data.matchEvents.length<=300
      &&data.matchEvents.every(event=>event&&typeof event.id==='string'&&event.id.length<=100&&typeof event.type==='string'&&typeof event.label==='string'
        &&typeof event.minute==='string'&&typeof event.text==='string'&&typeof event.scoring==='boolean'
        &&(event.teamId===null||/^\d{1,25}$/.test(event.teamId))&&Array.isArray(event.participants)&&event.participants.length<=4
        &&event.participants.every(person=>person&&(person.id===null||/^\d{1,25}$/.test(person.id))&&typeof person.name==='string'
          &&person.name.length<=100&&typeof person.rosterMatched==='boolean'))))
    &&validCachedLineups(data.lineups,fixture);
}

function validCachedLineups(lineups,fixture) {
  // Existing versions did not store lineups; they remain usable until the next automatic refresh.
  if(lineups===undefined)return true;
  if(!lineups||typeof lineups!=='object')return false;
  return [['home',fixture.home],['away',fixture.away]].every(([side,name])=>{
    const lineup=lineups[side];
    if(lineup===null)return true;
    if(!lineup||lineup.name!==name||(lineup.formation!==null
      &&(typeof lineup.formation!=='string'||!/^\d(?:-\d){1,5}$/.test(lineup.formation)))
      ||lineup.coach!==null||!Array.isArray(lineup.players)||!lineup.players.length||lineup.players.length>60)return false;
    const ids=new Set();
    return lineup.players.every(player=>{
      if(!player||typeof player.id!=='string'||!/^\d+$/.test(player.id)||ids.has(player.id)
        ||typeof player.name!=='string'||!player.name.trim()||player.name.length>100
        ||(player.number!==null&&(typeof player.number!=='string'||!/^\d{1,3}$/.test(player.number)))
        ||typeof player.position!=='string'||player.position.length>100||typeof player.positionCode!=='string'||player.positionCode.length>20
        ||typeof player.starter!=='boolean'||![true,false,null].includes(player.onField)
        ||(player.fieldPosition!==null&&(!Number.isInteger(player.fieldPosition)||player.fieldPosition<1||player.fieldPosition>11))
        ||!Array.isArray(player.stats)||player.stats.length!==PLAYER_DEFINITIONS.length)return false;
      ids.add(player.id);
      return player.stats.every((stat,index)=>stat?.key===PLAYER_DEFINITIONS[index].key
        &&stat.label===PLAYER_DEFINITIONS[index].label&&(stat.value===null||numberValue(stat.value,{integer:true})===stat.value));
    });
  });
}

/** Read-only, identity-checked live data. It never writes picks or scoring state. */
export async function fetchLiveMatch(fixture,{force=false}={}) {
  const config=fixtureConfig(fixture);
  if(!config)return unavailable(fixture,null,'Calendário ainda não configurado para as estatísticas.');
  let cached=memory.get(config.key);
  if(!cached){try{cached=JSON.parse(globalThis.localStorage?.getItem(config.key)||'null');}catch{}}
  if(!cached||cached.version!==1||cached.signature!==config.signature||!validCached(cached.data,fixture)
    ||Date.parse(cached.data.fetchedAt)>Date.now()+300_000)cached=null;
  if(cached)memory.set(config.key,cached);
  const age=cached?Date.now()-Date.parse(cached.data.fetchedAt):Infinity;
  if(!force&&age>=0&&age<CACHE_TTL)return {...cached.data,stale:false,error:''};
  const flightKey=`${config.key}:${config.signature}`;
  if(inFlight.has(flightKey))return inFlight.get(flightKey);
  const task=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12_000);
    try{
      const response=await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${config.league}/summary?event=${config.eventId}`,
        {signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error('A fonte não respondeu.');
      const data=normalizeSummary(await response.json(),fixture,config);
      const value={version:1,signature:config.signature,data};memory.set(config.key,value);
      try{globalThis.localStorage?.setItem(config.key,JSON.stringify(value));}catch{}
      return data;
    }catch{
      if(cached)return {...cached.data,stale:true,error:'Não foi possível atualizar agora. Exibindo a última consulta guardada.'};
      return unavailable(fixture,config.eventId,'Estatísticas indisponíveis agora. Nova tentativa automática em instantes.');
    }finally{clearTimeout(timer);}
  })();
  inFlight.set(flightKey,task);
  try{return await task;}finally{if(inFlight.get(flightKey)===task)inFlight.delete(flightKey);}
}

export {eventList as normalizeMatchEvents};
