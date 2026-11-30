const assert=require('node:assert/strict');
const clone=value=>JSON.parse(JSON.stringify(value));
const stored=new Map([['catimba:v2','private predictions stay untouched']]);
global.localStorage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)};
let sequence=0;
const fresh=module=>import(`./${module}?world-qa=${sequence++}`);
const competitor=(side,id,name,score)=>({homeAway:side,team:{id,displayName:name},score:String(score),winner:score===2});
const event=(id,date,year)=>({id,date,season:{year,slug:`${year}-${String(year+1).slice(-2)}-english-premier-league`},
  status:{type:{state:'post',completed:true,name:'STATUS_FULL_TIME',detail:'Full Time'},period:2},
  competitions:[{id,date,status:{type:{state:'post',completed:true,name:'STATUS_FULL_TIME',detail:'Full Time'},period:2},
    competitors:[competitor('home','1','Home Club',2),competitor('away','2','Away Club',1)]}]});
const payload=events=>({leagues:[{slug:'eng.1',season:{year:2026}}],events});

(async()=>{
 let calls=[];
 global.fetch=async url=>{calls.push(String(url));return {ok:true,json:async()=>clone(payload(String(url).includes('dates=2026')?[
   event('101','2026-01-10T20:00Z',2025),event('102','2026-08-22T20:00Z',2026),event('bad-date','2026-02-22T20:00Z',2026)
 ]:[event('103','2027-01-10T20:00Z',2026),event('104','2027-08-22T20:00Z',2027)]))};};
 let api=await fresh('competition-calendar.js');
 let result=await api.fetchCompetitionCalendar({competition:'premier-league',season:'2026',force:true});
 assert.deepEqual(result.fixtures.map(game=>game.eventId),['102','103']);
 assert.equal(result.fixtures[1].season,'2026');assert.equal(result.fixtures[1].kickoff,'2027-01-10T20:00Z');
 assert.ok(calls.some(url=>url.includes('dates=2026')));assert.ok(calls.some(url=>url.includes('dates=2027')));
 assert.equal(result.fixtures[0].id,'premier-league:2026:espn:102');
 global.fetch=async()=>{throw Error('offline');};
 result=await api.fetchCompetitionCalendar({competition:'premier-league',season:'2026',force:true});
 assert.equal(result.stale,true);assert.equal(result.fixtures.length,2);
 console.log('OK European season spans two source years; adjacent seasons and out-of-window fixtures stay out; offline copy is preserved');

 global.fetch=async url=>({ok:true,json:async()=>payload([event('201','2026-05-10T20:00Z',2025)])});
 api=await fresh('competition-calendar.js');
 result=await api.fetchCompetitionCalendar({competition:'premier-league',season:'2025',force:true});
 assert.equal(result.fixtures.length,1);assert.equal(result.fixtures[0].season,'2025');
 console.log('OK completed 2025/26 season accepts its own events despite the current league header');

 const fixture={id:'premier-league:2026:espn:301',eventId:'301',competition:'premier-league',season:'2026',home:'Home Club',away:'Away Club',kickoff:'2027-01-11T01:30Z'};
 calls=[];
 global.fetch=async url=>{calls.push(String(url));return {ok:true,json:async()=>payload([event('301',fixture.kickoff,2026)])};};
 api=await fresh('match-results.js');
 result=await api.fetchMatchResults([fixture],{force:true});
 assert.match(calls[0],/eng\.1\/scoreboard\?dates=20270110/);
 assert.deepEqual(result.results[fixture.id].regulationScore,[2,1]);
 assert.equal(result.results[fixture.id].eventId,'301');
 global.fetch=async()=>({ok:true,json:async()=>payload([event('302',fixture.kickoff,2026)])});
 result=await api.fetchMatchResults([fixture],{force:true});
 assert.equal(result.results[fixture.id].state,'unavailable');
 console.log('OK late-UTC games are requested and matched on the Brazil day; a different event ID cannot replace the selected game');

 global.fetch=async url=>({ok:true,json:async()=>({header:{id:'301',season:{year:2026},league:{slug:'eng.1'},
   competitions:[{id:'301',date:fixture.kickoff,status:{type:{state:'post',completed:true,name:'STATUS_FULL_TIME'}},
     competitors:[competitor('home','1','Home Club',2),competitor('away','2','Away Club',1)]}]}})});
 api=await fresh('live-match-data.js');
 result=await api.fetchLiveMatch(fixture,{force:true});
 assert.equal(result.completed,true);assert.equal(result.home.score,2);assert.equal(result.away.score,1);
 const wrongSeason=await api.fetchLiveMatch({...fixture,id:'premier-league:2027:espn:301',season:'2027'},{force:true});
 assert.equal(wrongSeason.state,'unavailable');
 assert.equal(stored.get('catimba:v2'),'private predictions stay untouched');
 console.log('OK player/score endpoint accepts the selected split season and rejects another season without changing private predictions');
})().catch(error=>{console.error(error);process.exitCode=1;});
