import { COMPETITION_BY_ID,seasonDateMatches } from './competition-config.js?v=d1207';
const TTL=180_000,MAX_EVENTS=1000;
const cache=new Map(),inFlight=new Map();
const LABELS={
  final:'Final',finals:'Final',semifinals:'Semifinais','semi-finals':'Semifinais',
  quarterfinals:'Quartas de final','quarter-finals':'Quartas de final',
  'round-of-16':'Oitavas de final','group-stage':'Fase de grupos','league-phase':'Fase de liga',
  'taca-guanabara':'Taça Guanabara','taca-rio':'Taça Rio',
  'first-round':'Primeira fase','second-round':'Segunda fase','third-round':'Terceira fase',
  'fourth-round':'Quarta fase','fifth-round':'Quinta fase',
  'qualifying-first-round':'Primeira fase preliminar','qualifying-second-round':'Segunda fase preliminar',
  'qualifying-third-round':'Terceira fase preliminar'
};
const text=value=>typeof value==='string'?value.trim().slice(0,140):'';

function configuration(competition,season){
  const definition=COMPETITION_BY_ID[competition],league=definition?.league,year=String(season??'');
  if(!definition||!/^202[567]$/.test(year))return null;
  return {competition,season:year,league,key:`catimba:competition-calendar:v1:${league}:${year}`,
    seasonMode:definition.seasonMode,
    sourceUrl:league?`https://www.espn.com.br/futebol/placar/_/liga/${league}/data/${year}0101`:definition.standingsBySeason?.[year]||definition.standingsUrl||definition.officialUrl||''};
}

function sourceLink(links,fallback){
  for(const link of Array.isArray(links)?links:[]){
    try{const url=new URL(link?.href);if(url.protocol==='https:'&&/(^|\.)espn\.(com|com\.br)$/i.test(url.hostname))return url.href;}catch{}
  }
  return fallback;
}

function brazilDay(value){
  const parts=new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
  const part=name=>parts.find(item=>item.type===name)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function phase(event,kickoff,config){
  const slug=text(event.season?.slug).toLowerCase();
  if(config.competition==='intercontinental'&&slug==='playoff')return {round:'phase:playoff',roundLabel:'Copa Challenger'};
  if(LABELS[slug])return {round:['final','finals'].includes(slug)?'final':`phase:${slug}`,roundLabel:LABELS[slug]};
  const week=event.week?.number;
  if(Number.isInteger(week)&&week>0&&week<=100)return {round:String(week),roundLabel:`${week}ª rodada`};
  const day=brazilDay(kickoff),[year,month,date]=day.split('-');
  return {round:`date:${day}`,roundLabel:`Jogos de ${date}/${month}/${year}`};
}

function fixtureFrom(event,config){
  const id=String(event?.id??'');
  const kickoff=typeof event?.date==='string'?event.date:'';
  if(!/^\d{1,25}$/.test(id)||Number(event?.season?.year)!==Number(config.season)
    ||!/^\d{4}-\d{2}-\d{2}T/.test(kickoff)||!seasonDateMatches(config.competition,config.season,kickoff)
    ||!Number.isFinite(Date.parse(kickoff)))return null;
  const contests=(Array.isArray(event.competitions)?event.competitions:[])
    .filter(contest=>String(contest?.id)===id&&Array.isArray(contest.competitors)&&contest.competitors.length===2);
  if(contests.length!==1)return null;
  const contest=contests[0],homes=contest.competitors.filter(team=>team?.homeAway==='home'),aways=contest.competitors.filter(team=>team?.homeAway==='away');
  if(homes.length!==1||aways.length!==1)return null;
  const home=text(homes[0].team?.displayName||homes[0].team?.name),away=text(aways[0].team?.displayName||aways[0].team?.name);
  const homeId=String(homes[0].team?.id??''),awayId=String(aways[0].team?.id??'');
  if(!home||!away||home.toLocaleLowerCase('pt-BR')===away.toLocaleLowerCase('pt-BR')
    ||!/^\d+$/.test(homeId)||!/^\d+$/.test(awayId)||homeId===awayId)return null;
  return {id:`${config.competition}:${config.season}:espn:${id}`,eventId:id,
    competition:config.competition,season:config.season,...phase(event,kickoff,config),
    home,away,kickoff,stadium:text(contest.venue?.fullName||event.venue?.displayName)||'Estádio não informado pela fonte',
    sourceUrl:sourceLink([...(Array.isArray(event.links)?event.links:[]),...(Array.isArray(contest.links)?contest.links:[])],`https://www.espn.com.br/futebol/partida/_/jogoId/${id}`)};
}

function normalize(payload,config){
  const leagues=(Array.isArray(payload?.leagues)?payload.leagues:[]).filter(league=>league?.slug===config.league);
  // The league header describes the current season, including on historical requests.
  // The requested season is established by each event's own year and date window.
  if(leagues.length!==1)throw Error('A fonte não confirmou o campeonato deste calendário.');
  if(!Array.isArray(payload.events)||payload.events.length>MAX_EVENTS*2)throw Error('Calendário inválido ou grande demais.');
  const fixtures=[],ids=new Set();let rejected=0;
  for(const event of payload.events){
    // A calendar-year request includes both European seasons. Keep the source's season identity.
    if(Number(event?.season?.year)!==Number(config.season))continue;
    const fixture=fixtureFrom(event,config);
    if(!fixture){rejected++;continue;}
    if(ids.has(fixture.eventId))continue;
    ids.add(fixture.eventId);fixtures.push(fixture);
  }
  if(payload.events.length&&!payload.events.some(event=>Number(event?.season?.year)===Number(config.season)))throw Error('A fonte não confirmou jogos desta temporada.');
  fixtures.sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff)||a.home.localeCompare(b.home,'pt-BR'));
  const messages=[];
  if(payload.truncated)messages.push('A fonte atingiu o limite da consulta; o calendário pode estar incompleto.');
  if(rejected)messages.push(`${rejected} partida${rejected===1?' foi descartada':'s foram descartadas'} por identificação incompleta.`);
  if(!fixtures.length)messages.push('A fonte ainda não disponibilizou jogos confirmados desta temporada.');
  return {...config,fixtures,fetchedAt:new Date().toISOString(),stale:false,error:messages.join(' ')};
}

function validFixture(fixture,config){
  if(!fixture||fixture.competition!==config.competition||fixture.season!==config.season
    ||!/^\d{1,25}$/.test(fixture.eventId)||fixture.id!==`${config.competition}:${config.season}:espn:${fixture.eventId}`
    ||typeof fixture.kickoff!=='string'||!seasonDateMatches(config.competition,config.season,fixture.kickoff)||!Number.isFinite(Date.parse(fixture.kickoff))
    ||typeof fixture.round!=='string'||!fixture.round||fixture.round.length>100
    ||typeof fixture.roundLabel!=='string'||!fixture.roundLabel||fixture.roundLabel.length>140
    ||typeof fixture.home!=='string'||!fixture.home||fixture.home.length>140||typeof fixture.away!=='string'||!fixture.away||fixture.away.length>140
    ||fixture.home===fixture.away||typeof fixture.stadium!=='string'||fixture.stadium.length>140)return false;
  return sourceLink([{href:fixture.sourceUrl}],null)===fixture.sourceUrl;
}

function readSaved(config){
  let value=cache.get(config.key);
  if(!value){try{const raw=globalThis.localStorage?.getItem(config.key);if(raw&&raw.length<=2_000_000)value=JSON.parse(raw);}catch{}}
  if(!value||value.version!==1||value.competition!==config.competition||value.season!==config.season||value.league!==config.league
    ||value.sourceUrl!==config.sourceUrl||typeof value.error!=='string'||value.error.length>1000
    ||!Number.isFinite(Date.parse(value.fetchedAt))||Date.parse(value.fetchedAt)>Date.now()+300_000
    ||!Array.isArray(value.fixtures)||value.fixtures.length>MAX_EVENTS||!value.fixtures.every(fixture=>validFixture(fixture,config))
    ||new Set(value.fixtures.map(fixture=>fixture.eventId)).size!==value.fixtures.length)return null;
  cache.set(config.key,value);return value;
}

const copy=value=>({...value,fixtures:value.fixtures.map(fixture=>({...fixture}))});

/** Public source fixtures only; no prediction, result or participant storage is touched. */
export async function fetchCompetitionCalendar({competition,season,force=false}={}){
  const config=configuration(competition,season);
  if(!config)return {competition,season:String(season??''),fixtures:[],fetchedAt:null,stale:false,error:'Campeonato ou temporada não configurado.',sourceUrl:''};
  if(!config.league)return {...config,fixtures:[],fetchedAt:null,stale:false,officialOnly:true,error:'O calendário deste estadual pode ser consultado na federação. A cópia interna ainda não está disponível.'};
  const saved=readSaved(config),age=saved?Date.now()-Date.parse(saved.fetchedAt):Infinity;
  if(!force&&age>=0&&age<TTL)return copy({...saved,stale:false});
  if(inFlight.has(config.key))return inFlight.get(config.key).then(copy);
  const task=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15_000);
    try{
      // ESPN's four-digit dates parameter is a calendar year, even for a split season.
      // Read both years, then validate every event's own season and date window.
      const years=config.seasonMode==='split'?[Number(config.season),Number(config.season)+1]:[Number(config.season)];
      const parts=await Promise.all(years.map(async year=>{
        const response=await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${config.league}/scoreboard?dates=${year}&limit=${MAX_EVENTS}`,
          {cache:'no-store',signal:controller.signal});
        if(!response.ok)throw Error('A fonte do calendário não respondeu.');
        const payload=await response.json();
        const leagues=(Array.isArray(payload?.leagues)?payload.leagues:[]).filter(league=>league?.slug===config.league);
        if(leagues.length!==1||!Array.isArray(payload.events)||payload.events.length>MAX_EVENTS)throw Error('Calendário sem identidade válida.');
        return payload;
      }));
      const payload={leagues:parts[0].leagues,events:parts.flatMap(part=>part.events),truncated:parts.some(part=>part.events.length===MAX_EVENTS)};
      const result=normalize(payload,config),stored={...result,version:1};cache.set(config.key,stored);
      try{globalThis.localStorage?.setItem(config.key,JSON.stringify(stored));}catch{}
      return result;
    }catch{
      if(saved)return {...saved,stale:true,error:'Não foi possível atualizar o calendário. Exibindo a última consulta guardada.'};
      return {...config,fixtures:[],fetchedAt:null,stale:true,error:'A fonte não disponibilizou um calendário válido desta temporada. Tente atualizar depois.'};
    }finally{clearTimeout(timer);}
  })();
  inFlight.set(config.key,task);
  try{return copy(await task);}finally{inFlight.delete(config.key);}
}
