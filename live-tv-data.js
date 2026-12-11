import {normalizeMatchEvents,normalizeMatchLineups} from './live-match-data.js?v=j1';
import {COMPETITIONS,COMPETITION_BY_ID,seasonDateMatches} from './competition-config.js?v=d1207';
import {resolveTeamRegion,resolveTeamUF} from './football-regions.js?v=20261130-regioes';

const extra=[
  {id:'serie-b',label:'Brasileirão Série B',league:'bra.2',region:'Brasil',seasonMode:'calendar'},
  {id:'serie-c',label:'Brasileirão Série C',league:'bra.3',region:'Brasil',seasonMode:'calendar'},
  {id:'serie-d',label:'Brasileirão Série D',league:'bra.4',region:'Brasil',seasonMode:'calendar'}
];
export const TV_COMPETITIONS=Object.freeze([...COMPETITIONS.slice(0,1),...extra.filter(item=>!COMPETITIONS.some(config=>config.league===item.league)),...COMPETITIONS.slice(1)]);
const configs=new Map(TV_COMPETITIONS.map(config=>[config.id,config]));
const TTL=60_000,memory=new Map(),flights=new Map();
const statDefinitions=[
  ['possessionPct','Posse de bola','%',['possessionPct','possessionPercentage','ballPossession']],
  ['totalShots','Finalizações','',['totalShots','shots']],
  ['shotsOnTarget','Finalizações no alvo','',['shotsOnTarget','shotsOnGoal']],
  ['wonCorners','Escanteios','',['wonCorners','cornerKicks','corners']],
  ['foulsCommitted','Faltas','',['foulsCommitted','fouls']],
  ['yellowCards','Cartões amarelos','',['yellowCards']],
  ['redCards','Cartões vermelhos','',['redCards']],
  ['saves','Defesas','',['saves']],
  ['offsides','Impedimentos','',['offsides']]
];
const clean=(value,max=140)=>typeof value==='string'?value.trim().slice(0,max):'';
const id=value=>/^\d{1,25}$/.test(String(value??''))?String(value):null;
function number(value,max=999){if(value&&typeof value==='object')value=value.value??value.displayValue;if(typeof value==='string'&&/^\d+(?:[.,]\d+)?%?$/.test(value.trim()))value=Number(value.trim().replace('%','').replace(',','.'));return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=max?value:null;}
function score(value){const valueNumber=number(value);return Number.isInteger(valueNumber)?valueNumber:null;}
export function validTVDate(value){if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(value))return false;const date=new Date(`${value}T12:00:00Z`);return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;}
export function tvBrazilDate(value=Date.now()){try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));}catch{return '';}}
function safeSource(value,fallback){try{const url=new URL(value);if(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&/(^|\.)espn\.(com|com\.br)$/.test(url.hostname))return url.href;}catch{}return fallback;}
function team(raw){const teamId=id(raw?.id),name=clean(raw?.displayName||raw?.name);if(!teamId||!name)return null;const identity={provider:'espn',id:teamId,espnId:teamId,name,address:raw.venue?.address};return {...identity,logoUrl:`https://a.espncdn.com/i/teamlogos/soccer/500/${teamId}.png`,uf:resolveTeamUF(identity),region:resolveTeamRegion(identity)};}
function status(status){const state=['pre','in','post'].includes(status?.type?.state)?status.type.state:'unavailable',name=String(status?.type?.name||'');const text=/CANCEL/i.test(name)?'Cancelado':/POSTPON/i.test(name)?'Adiado':/SUSPEND|DELAY|ABANDON/i.test(name)?'Interrompido':state==='post'?'Encerrado':/HALFTIME|HALF_TIME/i.test(name)?'Intervalo':state==='pre'?'Agendado':state==='in'?'Ao vivo':'Aguardando a fonte';return {state,statusText:text,completed:state==='post'&&status.type.completed===true,clock:['in','post'].includes(state)?clean(status.displayClock,24):''};}
function statistics(home,away,active){const read=(person,names,unit)=>{const matches=(Array.isArray(person?.statistics)?person.statistics:[]).filter(stat=>names.includes(stat?.name));if(!active||matches.length!==1)return null;const found=number(matches[0].value??matches[0].displayValue,unit==='%'?100:999);return unit==='%'||Number.isInteger(found)?found:null;};return statDefinitions.map(([key,label,unit,names])=>({key,label,unit,home:read(home,names,unit),away:read(away,names,unit)}));}
function attendance(value){const count=number(value,1_000_000);return Number.isInteger(count)&&count>0?count:null;}
function dateMatchesSeason(config,season,kickoff){return COMPETITION_BY_ID[config.id]?seasonDateMatches(config.id,season,kickoff):new Date(kickoff).getUTCFullYear()===Number(season);}

export function normalizeTVSchedule(payload,{competition,date},now=Date.now()){
  const config=configs.get(competition);if(!config?.league||!validTVDate(date))throw Error('Seleção inválida.');
  const leagues=(Array.isArray(payload?.leagues)?payload.leagues:[]).filter(league=>league?.slug===config.league);if(leagues.length!==1||!Array.isArray(payload.events)||payload.events.length>200)throw Error('A fonte não confirmou o campeonato.');
  const games=[],seen=new Set();
  for(const event of payload.events){
    const eventId=id(event?.id),kickoff=clean(event?.date,50),season=String(event?.season?.year??'');
    if(!eventId||seen.has(eventId)||!Number.isFinite(Date.parse(kickoff))||tvBrazilDate(kickoff)!==date||!/^20\d{2}$/.test(season)||!dateMatchesSeason(config,season,kickoff))continue;
    const contests=(Array.isArray(event.competitions)?event.competitions:[]).filter(contest=>String(contest?.id)===eventId&&Array.isArray(contest.competitors)&&contest.competitors.length===2);if(contests.length!==1)continue;
    const contest=contests[0],homes=contest.competitors.filter(person=>person?.homeAway==='home'),aways=contest.competitors.filter(person=>person?.homeAway==='away');if(homes.length!==1||aways.length!==1)continue;
    const home=team(homes[0].team),away=team(aways[0].team);if(!home||!away||home.id===away.id)continue;
    const state=status(contest.status||event.status),active=['in','post'].includes(state.state),sourceUrl=safeSource(event.links?.find(link=>link.rel?.includes('summary'))?.href,`https://www.espn.com.br/futebol/partida/_/jogoId/${eventId}`);
    games.push({id:`${competition}:${season}:espn:${eventId}`,eventId,competition,season,kickoff,home:home.name,away:away.name,homeTeam:home,awayTeam:away,homeScore:active?score(homes[0].score):null,awayScore:active?score(aways[0].score):null,...state,stadium:clean(contest.venue?.fullName)||'Estádio não informado',sourceUrl,stats:statistics(homes[0],aways[0],active),attendance:attendance(contest.attendance),grossRevenue:null,currency:null});seen.add(eventId);
  }
  games.sort((a,b)=>({in:0,pre:1,post:2,unavailable:3}[a.state]-{in:0,pre:1,post:2,unavailable:3}[b.state])||Date.parse(a.kickoff)-Date.parse(b.kickoff));
  const availableDates=[...new Set((Array.isArray(leagues[0].calendar)?leagues[0].calendar:[]).map(tvBrazilDate).filter(validTVDate))].sort();
  return {version:1,competition,date,games,availableDates,fetchedAt:new Date(now).toISOString(),stale:false,available:true,message:games.length?'':'A fonte não informou jogos deste campeonato nesta data.',sourceUrl:`https://www.espn.com.br/futebol/placar/_/liga/${config.league}/data/${date.replaceAll('-','')}`};
}

async function readJSON(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12_000);try{const response=await fetch(url,{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('Fonte indisponível.');return await response.json();}finally{clearTimeout(timer);}}
export async function fetchTVSchedule({competition='brasileirao',date=tvBrazilDate(),force=false}={}){
  if(competition==='all'){
    if(!validTVDate(date))throw Error('Seleção inválida.');
    const sources=TV_COMPETITIONS.filter(c=>c.league),results=new Array(sources.length);let next=0;
    await Promise.all(Array.from({length:Math.min(4,sources.length)},async()=>{while(next<sources.length){const i=next++;results[i]=await fetchTVSchedule({competition:sources[i].id,date,force});}}));
    const unique=new Map();for(const result of results)for(const game of result.games)unique.set(game.eventId,game);
    const games=[...unique.values()].sort((a,b)=>({in:0,pre:1,post:2,unavailable:3}[a.state]-{in:0,pre:1,post:2,unavailable:3}[b.state])||Date.parse(a.kickoff)-Date.parse(b.kickoff));
    const available=results.filter(r=>r.available),partial=available.length<sources.length||results.some(r=>r.stale);
    return {competition,date,games,availableDates:[...new Set(results.flatMap(r=>r.availableDates||[]))].sort(),available:available.length>0,stale:results.some(r=>r.stale),fetchedAt:new Date().toISOString(),partial,message:`${games.length} jogo${games.length===1?'':'s'} nos campeonatos acompanhados.${partial?' Algumas competições estão indisponíveis nesta consulta.':''}`};
  }
  const config=configs.get(competition);if(!config||!validTVDate(date))throw Error('Seleção inválida.');
  if(!config.league)return {competition,date,games:[],availableDates:[],fetchedAt:null,stale:false,available:false,message:'A federação ainda não oferece dados compatíveis com este painel. Consulte a fonte oficial.',sourceUrl:config.officialUrl||''};
  const key=`schedule:${competition}:${date}`,cached=memory.get(key);if(!force&&cached&&Date.now()-Date.parse(cached.fetchedAt)<TTL)return cached;if(flights.has(key))return flights.get(key);
  const task=(async()=>{try{const payload=await readJSON(`https://site.api.espn.com/apis/site/v2/sports/soccer/${config.league}/scoreboard?dates=${date.replaceAll('-','')}&limit=100`),data=normalizeTVSchedule(payload,{competition,date});memory.set(key,data);return data;}catch{if(cached)return {...cached,stale:true,message:'Sem conexão com a fonte. Exibindo a última consulta desta data.'};return {competition,date,games:[],availableDates:[],fetchedAt:null,stale:false,available:false,message:'Não foi possível consultar os jogos agora. A próxima consulta será automática.',sourceUrl:`https://www.espn.com.br/futebol/placar/_/liga/${config.league}/data/${date.replaceAll('-','')}`};}finally{flights.delete(key);}})();flights.set(key,task);return task;
}

export function normalizeTVMatch(payload,fixture,now=Date.now()){
  const config=configs.get(fixture?.competition),eventId=id(fixture?.eventId),header=payload?.header;
  if(!config?.league||!eventId||String(header?.id)!==eventId||String(header.season?.year)!==fixture.season||(header.league?.slug&&header.league.slug!==config.league))throw Error('Identidade da partida não confirmada.');
  const contests=(Array.isArray(header.competitions)?header.competitions:[]).filter(game=>String(game?.id)===eventId);if(contests.length!==1)throw Error('Partida ambígua.');
  const contest=contests[0];if(Date.parse(contest.date)!==Date.parse(fixture.kickoff)||!Array.isArray(contest.competitors)||contest.competitors.length!==2)throw Error('Data não confirmada.');
  const homes=contest.competitors.filter(person=>String(person.team?.id??person.id)===fixture.homeTeam?.id&&person.homeAway==='home'),aways=contest.competitors.filter(person=>String(person.team?.id??person.id)===fixture.awayTeam?.id&&person.homeAway==='away');if(homes.length!==1||aways.length!==1||homes[0]===aways[0])throw Error('Equipes não confirmadas.');
  const state=status(contest.status),active=['in','post'].includes(state.state),box=Array.isArray(payload.boxscore?.teams)?payload.boxscore.teams:[];
  const side=person=>{const found=box.filter(row=>String(row?.team?.id)===String(person.team?.id??person.id));return found.length===1?found[0]:null;};
  const home={id:fixture.homeTeam.id,name:fixture.home},away={id:fixture.awayTeam.id,name:fixture.away},lineups=normalizeMatchLineups(payload,home,away,active);
  const matchEvents=active?normalizeMatchEvents(payload.keyEvents,home,away,lineups):[];
  return {...fixture,...state,lineups,matchEvents,period:Number.isInteger(contest.status?.period)&&contest.status.period>0&&contest.status.period<=10?contest.status.period:null,eventsComplete:Array.isArray(payload.keyEvents)&&payload.keyEvents.length<=300,homeScore:active?score(homes[0].score):null,awayScore:active?score(aways[0].score):null,stats:statistics(side(homes[0]),side(aways[0]),active),attendance:attendance(payload.gameInfo?.attendance)??attendance(contest.attendance)??fixture.attendance??null,grossRevenue:null,currency:null,fetchedAt:new Date(now).toISOString(),stale:false,sourceUrl:safeSource(header.links?.find(link=>link.rel?.includes('summary'))?.href,fixture.sourceUrl)};
}

export async function fetchTVMatch(fixture,{force=false}={}){
  const config=configs.get(fixture?.competition),eventId=id(fixture?.eventId);if(!config?.league||!eventId||!fixture.homeTeam?.id||!fixture.awayTeam?.id)throw Error('Partida inválida.');
  const signature=JSON.stringify([fixture.id,fixture.kickoff,fixture.homeTeam.id,fixture.awayTeam.id]),key=`match:${signature}`,cached=memory.get(key);
  if(!force&&cached&&Date.now()-Date.parse(cached.fetchedAt)<TTL)return cached;if(flights.has(key))return flights.get(key);
  const task=(async()=>{try{const payload=await readJSON(`https://site.api.espn.com/apis/site/v2/sports/soccer/${config.league}/summary?event=${eventId}`),data=normalizeTVMatch(payload,fixture);memory.set(key,data);return data;}catch{return cached?{...cached,stale:true}:{...fixture,stale:true,fetchedAt:null,error:'Estatísticas detalhadas indisponíveis nesta consulta.'};}finally{flights.delete(key);}})();flights.set(key,task);return task;
}

export function filterTVGames(games,{region='',state=''}={}){return (Array.isArray(games)?games:[]).filter(game=>(!region||game.homeTeam?.region===region||game.awayTeam?.region===region)&&(!state||game.state===state));}
