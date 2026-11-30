const assert=require('node:assert/strict');
const clone=value=>JSON.parse(JSON.stringify(value));
const stores=new Map();
global.localStorage={getItem:key=>stores.get(key)||null,setItem:(key,value)=>stores.set(key,value)};
const config={competition:'carioca',season:'2026'};
function event(id,date='2026-01-11T21:00Z',slug='taca-guanabara'){
  return {id,date,season:{year:2026,slug},links:[{href:`https://www.espn.com/soccer/match/_/gameId/${id}`}],
    competitions:[{id,venue:{fullName:'Estádio da fonte'},competitors:[
      {homeAway:'away',team:{id:'2',displayName:'Visitante'}},
      {homeAway:'home',team:{id:'1',displayName:'Mandante'}}]}]};
}
const payload=events=>({leagues:[{slug:'bra.camp.carioca',season:{year:2026}}],events});
const fresh=()=>import('./competition-calendar.js?qa='+Math.random());
let response=payload([event('123')]),requests=[];
global.fetch=async url=>{requests.push(String(url));return {ok:true,json:async()=>clone(response)}};
(async()=>{
 let api=await fresh(),result=await api.fetchCompetitionCalendar(config);
 assert.equal(result.fixtures.length,1);assert.match(requests[0],/dates=2026&limit=1000$/);
 assert.equal(result.fixtures[0].home,'Mandante');assert.equal(result.fixtures[0].away,'Visitante');
 assert.equal(result.fixtures[0].id,'carioca:2026:espn:123');assert.equal(result.fixtures[0].round,'phase:taca-guanabara');assert.equal(result.fixtures[0].roundLabel,'Taça Guanabara');
 assert.equal(result.fixtures[0].sourceUrl,'https://www.espn.com/soccer/match/_/gameId/123');
 result.fixtures[0].home='Caller edit';const second=await api.fetchCompetitionCalendar(config);assert.equal(second.fixtures[0].home,'Mandante');assert.equal(requests.length,1);
 console.log('OK full-season API contract, source orientation, phase labels, cache and detached caller edits');

 stores.clear();api=await fresh();response=payload([event('125','2026-03-09T01:30Z','unknown-source-phase'),event('124','2026-03-08T21:00Z','finals'),event('124','2026-03-08T21:00Z','finals')]);
 result=await api.fetchCompetitionCalendar(config);
 assert.equal(result.fixtures.length,2);assert.equal(result.fixtures[0].eventId,'124');assert.equal(result.fixtures[0].round,'final');
 assert.equal(result.fixtures[1].round,'date:2026-03-08');assert.equal(result.fixtures[1].roundLabel,'Jogos de 08/03/2026');
 console.log('OK duplicate event IDs, chronological order, finals and Brazil-date fallback');

 for(const mutate of [p=>p.leagues[0].slug='bra.1',p=>p.events[0].season.year=2025,p=>p.events[0].date='2025-01-11T21:00Z',p=>p.events[0].competitions[0].competitors[0].homeAway='home',p=>p.events[0].competitions[0].competitors[0].team.id='1']){
   stores.clear();api=await fresh();response=payload([event('123')]);mutate(response);
   result=await api.fetchCompetitionCalendar(config);assert.equal(result.fixtures.length,0);
 }
 stores.clear();api=await fresh();response=payload([event('123')]);result=await api.fetchCompetitionCalendar({...config,season:'2027'});assert.equal(result.fixtures.length,0);assert.equal(result.fetchedAt,null);
 console.log('OK wrong league/year, reflected 2027 calendar, ambiguous teams and wrong dates are withheld');

 stores.clear();api=await fresh();response={leagues:[{slug:'bra.1',season:{year:2026}}],events:[{...event('732591','2025-03-29T21:30Z','2025-brasileiro-serie-a'),season:{year:2025,slug:'2025-brasileiro-serie-a'}}]};
 result=await api.fetchCompetitionCalendar({competition:'brasileirao',season:'2025'});
 assert.equal(result.fixtures.length,1);assert.equal(result.fixtures[0].season,'2025');assert.equal(result.fixtures[0].eventId,'732591');
 stores.clear();api=await fresh();result=await api.fetchCompetitionCalendar({competition:'brasileirao',season:'2027'});
 assert.equal(result.fixtures.length,0);assert.equal(result.fetchedAt,null);
 stores.clear();api=await fresh();response.events=[];result=await api.fetchCompetitionCalendar({competition:'brasileirao',season:'2027'});
 assert.equal(result.fixtures.length,0);assert.match(result.error,/ainda não disponibilizou jogos/);
 console.log('OK historical Brazilian events override the current league header; reflected events and genuinely empty future calendars stay empty');

 stores.clear();api=await fresh();response=payload([event('123')]);const known=await api.fetchCompetitionCalendar(config);
 global.fetch=async()=>{throw Error('offline')};result=await api.fetchCompetitionCalendar({...config,force:true});assert.equal(result.stale,true);assert.equal(result.fetchedAt,known.fetchedAt);assert.equal(result.fixtures[0].eventId,'123');
 const keys=[...stores.keys()];assert.ok(keys.every(key=>key.startsWith('catimba:competition-calendar:')));
 stores.set('catimba:v2','private picks');
 for(const key of keys){const value=JSON.parse(stores.get(key));value.sourceUrl='https://example.com/phishing';stores.set(key,JSON.stringify(value));}
 api=await fresh();result=await api.fetchCompetitionCalendar({...config,force:true});assert.equal(result.fixtures.length,0);assert.equal(stores.get('catimba:v2'),'private picks');
 console.log('OK marked offline cache, forged provenance rejection and private history isolation');

 stores.clear();api=await fresh();let resolve;requests=[];global.fetch=url=>{requests.push(url);return new Promise(done=>{resolve=()=>done({ok:true,json:async()=>payload([event('123')])});});};
 const one=api.fetchCompetitionCalendar(config),two=api.fetchCompetitionCalendar(config);resolve();await Promise.all([one,two]);assert.equal(requests.length,1);
 const invalid=await api.fetchCompetitionCalendar({...config,season:'x'});assert.equal(invalid.fixtures.length,0);
 console.log('OK concurrent source requests coalesce and unsupported configuration stays empty');
 console.log('Competition calendar QA aprovado: 6 grupos.');
})().catch(error=>{console.error(error);process.exitCode=1;});
