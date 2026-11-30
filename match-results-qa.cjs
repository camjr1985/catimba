const assert = require('node:assert/strict');
const storage = new Map();
global.localStorage = { getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value) };
let sequence = 910000000, requests, response;

function setup({state = 'post', completed = true, status = 'STATUS_FINAL_PEN',
  scores = [3, 3], period = 5, reverse = false} = {}) {
  const id = String(++sequence);
  const people = [
    {id:'2029', homeAway:'home', team:{id:'2029',displayName:'Palmeiras'},score:String(scores[0]),winner:completed},
    {id:'8', homeAway:'away', team:{id:'8',displayName:'Estudiantes'},score:String(scores[1]),winner:false}
  ];
  if (/PEN/.test(status)) people.forEach((person,index) => { person.shootoutScore = index ? 3 : 5; });
  const event = {id, season:{year:2026}, date:'2026-11-28T20:00Z',
    status:{period, type:{name:status,state,completed,detail:status}},
    competitions:[{competitors:reverse ? people.reverse() : people}]};
  const fixture = {id:`libertadores:2026:final:qa-${id}`,competition:'libertadores',season:'2026',round:'final',
    home:'Palmeiras',away:'Estudiantes',kickoff:'2026-11-28T17:00:00-03:00'};
  const summary = {format:{regulation:{periods:2,clock:2700}},
    header:{id,season:{year:2026},competitions:[{id,date:event.date,status:{type:{completed:true,name:status}},
      competitors:structuredClone(people)}]},keyEvents:[]};
  response = {event,summary};requests = [];
  global.fetch = async url => {
    requests.push(String(url));
    if (String(url).includes('/summary?')) {
      if (response.failSummary) throw new Error('offline detail');
      return {ok:true,json:async()=>structuredClone(response.summary)};
    }
    if (response.failScoreboard) throw new Error('offline feed');
    return {ok:true,json:async()=>({events:[structuredClone(response.event)]})};
  };
  return {fixture,event,summary};
}

function goals(summary, entries, {marker=true} = {}) {
  summary.keyEvents = entries.map(([team,period,type='goal'],index)=>({id:`goal-${index}`,
    type:{type},team:{id:team},period:{number:period},scoringPlay:true,shootout:false}));
  if (marker) summary.keyEvents.push({id:'end-90',type:{type:'end-regular-time'},period:{number:2},
    scoringPlay:false,shootout:false});
}
const standardGoals = [['2029',1],['2029',1],['8',2],['8',2],['2029',4],['8',4]];

(async()=>{
  const {fetchMatchResults} = await import('./match-results.js');
  const check = async fixture => {
    const data = await fetchMatchResults([fixture],{force:true});
    return {data,result:data.results[fixture.id]};
  };
  let test = setup({state:'pre',completed:false,status:'STATUS_SCHEDULED',scores:[0,0],period:0});
  let answer = await check(test.fixture);
  assert.equal(answer.result.homeScore,null);assert.equal(answer.result.regulationScore,null);
  assert.equal(answer.result.regulationConfirmed,false);assert.equal(answer.result.winner,null);
  assert.equal(requests.length,1);console.log('OK scheduled zero is not an automatic result');

  test = setup({status:'STATUS_FULL_TIME',scores:[2,0],period:2});answer=await check(test.fixture);
  assert.deepEqual(answer.result.regulationScore,[2,0]);assert.equal(answer.result.regulationConfirmed,true);
  assert.equal(requests.length,1);console.log('OK confirmed full time needs no summary');

  test = setup();goals(test.summary,standardGoals);answer=await check(test.fixture);
  assert.deepEqual(answer.result.regulationScore,[2,2]);assert.equal(answer.result.homeScore,3);
  assert.equal(answer.result.winner,'Palmeiras');assert.match(answer.result.officialText,/Pênaltis: 5 × 3/);
  await check(test.fixture);assert.equal(requests.filter(url=>url.includes('/summary?')).length,1);
  console.log('OK penalties keep total/shootout separate and cache the confirmed 90 minutes');

  test = setup({status:'STATUS_FINAL_AET',scores:[2,1],period:4});
  goals(test.summary,[['2029',1],['8',2],['2029',3]]);answer=await check(test.fixture);
  assert.deepEqual(answer.result.regulationScore,[1,1]);assert.equal(answer.result.homeScore,2);
  console.log('OK extra-time goals never enter the 90-minute result');

  test = setup({scores:[0,0]});goals(test.summary,[]);answer=await check(test.fixture);
  assert.deepEqual(answer.result.regulationScore,[0,0]);assert.equal(answer.result.regulationConfirmed,true);
  console.log('OK a verified 0–0 is distinct from an unknown score');

  test = setup({scores:[1,0],reverse:true});goals(test.summary,[['2029',2]]);
  test.summary.header.competitions[0].competitors.reverse();answer=await check(test.fixture);
  assert.deepEqual(answer.result.regulationScore,[1,0]);assert.equal(answer.result.winner,'Palmeiras');
  console.log('OK neutral-final sides and array order are matched by identity');

  test = setup({status:'STATUS_FINAL_AET',scores:[2,1],period:4});
  goals(test.summary,[['2029',1],['8',2,'own-goal'],['2029',3]]);answer=await check(test.fixture);
  assert.deepEqual(answer.result.regulationScore,[1,1]);
  console.log('OK own-goal team is the beneficiary, verified against full totals');

  for(const mutate of [
    summary=>{summary.keyEvents=summary.keyEvents.filter(play=>play.type.type!=='end-regular-time');},
    summary=>{summary.keyEvents[0].period={};},
    summary=>{summary.keyEvents[0].type.type='goal---disallowed';},
    summary=>{summary.keyEvents[0].text='Goal cancelled by VAR';},
    summary=>{summary.keyEvents[0].team.id='unknown';},
    summary=>{summary.keyEvents[0].id=summary.keyEvents[1].id;},
    summary=>{summary.keyEvents.pop();summary.keyEvents.pop();},
    summary=>{summary.header.season.year=2025;},
    summary=>{summary.header.id='wrong';},
    summary=>{summary.header.competitions[0].date='2026-11-27T20:00Z';},
    summary=>{summary.header.competitions[0].competitors[0].score='9';},
    summary=>{summary.format.regulation.clock=2400;},
    summary=>{summary.keyEvents=[];summary.header.competitions[0].competitors.forEach(p=>{p.linescores=[{displayValue:'2'},{displayValue:'0'}];});}
  ]){
    test=setup();goals(test.summary,standardGoals);mutate(test.summary);answer=await check(test.fixture);
    assert.equal(answer.result.regulationScore,null);assert.equal(answer.result.regulationConfirmed,false);
    assert.equal(answer.result.regulationPending,true);assert.ok(answer.data.errors.length);
  }
  console.log('OK missing/ambiguous periods, VAR, duplicates, incomplete totals and mismatched summaries fail closed');

  test=setup();goals(test.summary,standardGoals);
  test.summary.keyEvents.push({id:'shootout',scoringPlay:true,shootout:true,period:{number:5},team:{id:'2029'},type:{type:'penalty---scored'}});
  answer=await check(test.fixture);assert.deepEqual(answer.result.regulationScore,[2,2]);
  console.log('OK shootout attempts are excluded explicitly');

  test=setup();goals(test.summary,standardGoals);await check(test.fixture);
  response.event.competitions[0].competitors[0].score='4';
  response.summary.header.competitions[0].competitors[0].score='4';
  response.summary.keyEvents.push({id:'correction',scoringPlay:true,shootout:false,period:{number:4},team:{id:'2029'},type:{type:'goal'}});
  answer=await check(test.fixture);assert.deepEqual(answer.result.regulationScore,[2,2]);
  assert.equal(requests.filter(url=>url.includes('/summary?')).length,2);
  console.log('OK changed source totals invalidate the detail cache');

  test=setup();goals(test.summary,standardGoals);
  let releaseOld, beganFirst;
  const oldGate=new Promise(resolve=>{releaseOld=resolve;});
  const firstStarted=new Promise(resolve=>{beganFirst=resolve;});
  let summaryCalls=0;
  global.fetch=async url=>{
    if(!String(url).includes('/summary?'))return {ok:true,json:async()=>({events:[structuredClone(response.event)]})};
    const snapshot=structuredClone(response.summary), call=++summaryCalls;
    if(call===1)beganFirst();
    return {ok:true,json:async()=>{if(call===1)await oldGate;return snapshot;}};
  };
  const oldRead=check(test.fixture);await firstStarted;
  response.event.competitions[0].competitors[0].score='4';
  response.summary.header.competitions[0].competitors[0].score='4';
  response.summary.keyEvents.push({id:'new-source-goal',scoringPlay:true,shootout:false,period:{number:2},team:{id:'2029'},type:{type:'goal'}});
  let timeout;
  try{
    answer=await Promise.race([check(test.fixture),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error('Changed source shared an outdated in-flight summary')),500);})]);
    assert.deepEqual(answer.result.regulationScore,[3,2]);assert.equal(summaryCalls,2);
  }finally{clearTimeout(timeout);releaseOld();await oldRead;}
  console.log('OK concurrent source corrections never reuse an earlier in-flight detail');

  test=setup();goals(test.summary,standardGoals);await check(test.fixture);
  const now=Date.now;Date.now=()=>now()+16*60*1000;response.failSummary=true;
  try{answer=await check(test.fixture);assert.deepEqual(answer.result.regulationScore,[2,2]);assert.equal(answer.result.regulationStale,true);}
  finally{Date.now=now;}
  console.log('OK a failed detail refresh preserves only the matching confirmed cached score');

  test=setup();response.failSummary=true;answer=await check(test.fixture);
  assert.equal(answer.result.regulationScore,null);assert.equal(answer.result.regulationConfirmed,false);
  console.log('OK detail failure without confirmation never invents 90 minutes');

  for(const status of ['STATUS_CANCELED','STATUS_ABANDONED','STATUS_SUSPENDED','STATUS_AWARDED']){
    test=setup({status,period:2,scores:[1,0]});answer=await check(test.fixture);
    assert.equal(answer.result.regulationConfirmed,false);assert.equal(answer.result.winner,null);assert.equal(requests.length,1);
  }
  console.log('OK cancelled, interrupted and awarded games do not produce points or a champion');
  console.log('Automatic match results QA passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
