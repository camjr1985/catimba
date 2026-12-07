'use strict';
const assert=require('node:assert/strict');
const clone=value=>JSON.parse(JSON.stringify(value));
const store=new Map([['catimba:v2','private picks'],['catimba:shared-drafts:v1:private','private draft']]);
global.localStorage={getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)};
const league='fifa.intercontinental_cup',selection={competition:'intercontinental',season:'2026'};
const rows=[
  ['401909659','2026-08-26T18:00Z','first-round','Al Ahli','8346','Auckland FC','22344'],
  ['401913270','2026-09-19T13:00Z','second-round','Mamelodi Sundowns','7084','Al Ahli','8346'],
  ['401931552','2026-12-09T17:00Z','second-round','Palmeiras','2029','Toluca','223'],
  ['401931575','2026-12-12T17:00Z','playoff','TBD Home','131556','Mamelodi Sundowns','7084'],
  ['401931554','2026-12-16T16:00Z','final','Paris Saint-Germain','160','TBD Away','131554']
];
const event=row=>({id:row[0],date:row[1],season:{year:2026,slug:row[2]},status:{type:{state:'pre',completed:false}},competitions:[{id:row[0],venue:{fullName:'Estádio da fonte'},status:{type:{state:'pre',completed:false}},competitors:[{homeAway:'home',team:{id:row[4],displayName:row[3]},score:'0'},{homeAway:'away',team:{id:row[6],displayName:row[5]},score:'0'}]}]});
const payload=()=>({leagues:[{id:'22902',slug:league,name:'FIFA Intercontinental Cup'}],events:rows.map(event)});
const calendar=()=>import('./competition-calendar.js?intercontinental-qa='+Math.random());
(async()=>{
  const config=await import('./competition-config.js'),definition=config.COMPETITION_BY_ID.intercontinental;
  assert.equal(definition.league,league);assert.equal(definition.region,'Mundo');assert.equal(definition.knockout,true);assert.equal(definition.format,'cup');assert.equal(definition.seasonMode,'calendar');
  assert.equal(config.COMPETITIONS.filter(item=>item.league===league).length,1);assert.ok(!config.COMPETITIONS.some(item=>item.league==='fifa.intercontinental.cup'));
  assert.equal(config.COMPETITION_BY_ID['copa-do-mundo'].league,'fifa.world');assert.equal(config.COMPETITION_BY_ID['copa-brasil'].league,'bra.copa_do_brazil');
  assert.ok(config.seasonDateMatches('intercontinental','2026','2026-12-09T17:00Z'));assert.equal(config.seasonDateMatches('intercontinental','2027','2026-12-09T17:00Z'),false);
  console.log('PASS annual FIFA identity; India tournament excluded; World Cup and Copa do Brasil preserved.');

  let requests=[];global.fetch=async url=>{requests.push(String(url));return {ok:true,json:async()=>clone(payload())};};
  let api=await calendar(),result=await api.fetchCompetitionCalendar(selection);
  assert.equal(result.fixtures.length,5);assert.deepEqual(result.fixtures.map(game=>game.eventId),rows.map(row=>row[0]));
  assert.equal(requests.length,1);assert.match(requests[0],/fifa\.intercontinental_cup\/scoreboard\?dates=2026&limit=1000$/);
  assert.equal(result.fixtures[2].kickoff,'2026-12-09T17:00Z');assert.equal(result.fixtures[2].roundLabel,'Segunda fase');
  assert.equal(result.fixtures[1].roundLabel,'Segunda fase','The shared source slug is not fabricated as Derby of the Americas for both fixtures');
  assert.equal(result.fixtures[3].round,'phase:playoff');assert.equal(result.fixtures[3].roundLabel,'Copa Challenger');assert.equal(result.fixtures[4].round,'final');
  console.log('PASS full-season calendar reuses source IDs/date/ordering; shared second-round slug and Challenger are labelled honestly.');

  const pendingHome=result.fixtures[3],pendingAway=result.fixtures[4],before=clone(result.fixtures);
  assert.deepEqual(config.competitionParticipantDisplay(pendingHome,'home'),{label:'Vencedor do Dérbi das Américas',pending:true});
  assert.deepEqual(config.competitionParticipantDisplay(pendingAway,'away'),{label:'Vencedor da Copa Challenger',pending:true});
  assert.deepEqual(config.competitionParticipantDisplay(pendingHome,'away'),{label:'Mamelodi Sundowns',pending:false});
  assert.deepEqual(config.competitionParticipantDisplay({...pendingHome,round:'unknown'},'home'),{label:'Time a definir',pending:true});
  assert.deepEqual(result.fixtures,before);assert.equal(pendingHome.home,'TBD Home');assert.equal(pendingAway.away,'TBD Away');
  console.log('PASS TBD presentation is separate from unchanged source identity; no guessed team or winner.');

  assert.deepEqual(config.competitionParticipantDisplay({competition:'copa-brasil',round:'final',home:'TBD Home'},'home'),{label:'TBD Home',pending:false});
  assert.deepEqual(config.competitionParticipantDisplay({...pendingHome,home:'TBD United'},'home'),{label:'TBD United',pending:false});
  assert.deepEqual(config.competitionParticipantDisplay(pendingHome,'other'),{label:'Time não informado',pending:true});
  console.log('PASS placeholders are exact and isolated to the annual Intercontinental; ordinary names and other cups are unchanged.');

  const tv=await import('./live-tv-data.js');const tvResult=tv.normalizeTVSchedule(payload(),{competition:'intercontinental',date:'2026-12-09'});
  assert.equal(tvResult.games.length,1);assert.equal(tvResult.games[0].eventId,'401931552');assert.equal(tvResult.games[0].homeTeam.id,'2029');assert.equal(tvResult.games[0].awayTeam.id,'223');
  assert.equal(tvResult.games[0].homeScore,null);assert.equal(tvResult.games[0].awayScore,null);
  assert.throws(()=>tv.normalizeTVSchedule({...payload(),leagues:[{slug:'fifa.intercontinental.cup'}]},{competition:'intercontinental',date:'2026-12-09'}));
  console.log('PASS existing matchday schedule accepts the annual league, exact teams and date; pregame scores remain unknown and India is rejected.');

  global.fetch=async url=>({ok:true,json:async()=>String(url).includes('/standings?')?{name:'FIFA Intercontinental Cup',season:{year:2026}}:clone(payload())});
  const standings=await import('./championship-standings.js');const table=await standings.fetchChampionshipStandings(selection);
  assert.equal(table.kind,'knockout');assert.equal(table.tables.length,0);assert.equal(table.champion,null);assert.equal(table.completed,false);
  console.log('PASS existing table motor presents knockout format, with no manufactured points table or premature champion.');

  for(const key of [...store.keys()])if(key.startsWith('catimba:competition-calendar:'))store.delete(key);
  global.fetch=async()=>({ok:true,json:async()=>({...payload(),leagues:[{slug:'fifa.intercontinental.cup'}]})});api=await calendar();result=await api.fetchCompetitionCalendar(selection);assert.equal(result.fixtures.length,0);assert.equal(result.fetchedAt,null);
  global.fetch=async()=>({ok:true,json:async()=>payload()});api=await calendar();result=await api.fetchCompetitionCalendar({...selection,season:'2027'});assert.equal(result.fixtures.length,0);assert.equal(result.fetchedAt,null);
  console.log('PASS wrong league and reflected season are withheld from calendars.');

  assert.equal(store.get('catimba:v2'),'private picks');assert.equal(store.get('catimba:shared-drafts:v1:private'),'private draft');
  console.log('PASS public calendar/standings caches never modify authoring data.');
  console.log('Intercontinental QA aprovado: 8 grupos.');
})().catch(error=>{console.error(error);process.exitCode=1;});
