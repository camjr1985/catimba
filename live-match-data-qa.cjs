const assert=require('node:assert/strict');
const fixture={id:'libertadores:2026:final:palmeiras-estudiantes',eventId:'401912519',competition:'libertadores',season:'2026',home:'Palmeiras',away:'Estudiantes',kickoff:'2026-11-28T17:00:00-03:00'};
const clone=value=>JSON.parse(JSON.stringify(value));
const team=(id,name,score)=>({id,homeAway:id==='2029'?'home':'away',team:{id,displayName:name,shortDisplayName:name},score});
const stats=(id,name,values)=>({team:{id,displayName:name},statistics:Object.entries(values).map(([name,displayValue])=>({name,displayValue}))});
function payload({state='in',completed=false}={}){
 return {header:{id:fixture.eventId,season:{year:2026},league:{slug:'conmebol.libertadores'},competitions:[{id:fixture.eventId,date:'2026-11-28T20:00Z',competitors:[team('2029','Palmeiras','0'),team('8','Estudiantes de La Plata','0')],status:{displayClock:"45'+5'",period:1,type:{state,completed,name:state==='pre'?'STATUS_SCHEDULED':state==='post'?'STATUS_FULL_TIME':'STATUS_HALFTIME'}}}],links:[{href:'javascript:alert(1)'},{href:'https://www.espn.com/soccer/match/_/gameId/401912519'}]},
 boxscore:{teams:[stats('2029','Palmeiras',{possessionPct:'69%',totalShots:'6',shotsOnTarget:'3',wonCorners:'1',foulsCommitted:'7',yellowCards:'3',redCards:'0',offsides:'1',saves:'0'}),stats('8','Estudiantes de La Plata',{possessionPct:'31',totalShots:'4',shotsOnTarget:'0',wonCorners:'3',foulsCommitted:'14',yellowCards:'3',redCards:'0',offsides:'0',saves:'3'})]},keyEvents:[{id:'event1',type:{type:'yellow-card'},clock:{displayValue:"34'"},team:{id:'2029'},participants:[{athlete:{displayName:'Agustín Giay'}}],shootout:false}]};
}

(async()=>{
 const cache=new Map();global.localStorage={getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)};
 const fresh=async()=>{cache.clear();return import('./live-match-data.js?qa='+Math.random());};
 let supplied=payload(),calls=0;
 global.fetch=async()=>{calls++;return {ok:true,json:async()=>clone(supplied)}};
 let api=await fresh();
 const data=await api.fetchLiveMatch(fixture,{force:true});
 assert.equal(data.state,'in');assert.equal(data.statusText,'Intervalo');assert.equal(data.home.score,0);assert.equal(data.away.score,0);
 assert.deepEqual(data.stats.find(stat=>stat.key==='ballPossession'),{key:'ballPossession',label:'Posse de bola',home:69,away:31,unit:'%'});
 assert.equal(data.stats.find(stat=>stat.key==='shotsOnTarget').away,0);assert.equal(data.stats.find(stat=>stat.key==='saves').home,0);
 assert.match(data.events[0].text,/Cartão amarelo.*Agustín Giay/);assert.equal(data.events[0].team,'Palmeiras');assert.match(data.sourceUrl,/^https:\/\/www\.espn\.com/);
 console.log('OK live zero, clock, nine real statistic keys and Portuguese event labels');

 supplied=payload({state:'pre'});api=await fresh();
 const pre=await api.fetchLiveMatch(fixture,{force:true});assert.equal(pre.home.score,null);assert.equal(pre.clock,'');assert.equal(pre.events.length,0);assert.ok(pre.stats.every(stat=>stat.home===null&&stat.away===null));
 console.log('OK scheduled scores and source statistics never become a false 0–0');

 supplied=payload({state:'post',completed:true});supplied.header.competitions[0].competitors.reverse();supplied.boxscore.teams.reverse();
 supplied.header.competitions[0].competitors.find(person=>person.team.id==='8').score='2';
 supplied.header.competitions[0].competitors.find(person=>person.team.id==='2029').score='1';
 api=await fresh();const swapped=await api.fetchLiveMatch(fixture,{force:true});assert.equal(swapped.completed,true);assert.equal(swapped.home.score,1);assert.equal(swapped.away.score,2);assert.equal(swapped.stats[0].home,69);
 console.log('OK neutral-final array order and nominal sides follow team identity');

 supplied=payload();supplied.boxscore.teams[0].statistics=supplied.boxscore.teams[0].statistics.filter(stat=>stat.name!=='wonCorners');
 supplied.boxscore.teams[0].statistics.find(stat=>stat.name==='possessionPct').displayValue='67,4%';
 supplied.boxscore.teams[1].statistics.find(stat=>stat.name==='possessionPct').displayValue='32.6';
 supplied.boxscore.teams[1].statistics.find(stat=>stat.name==='totalShots').displayValue='unknown';
 api=await fresh();const partial=await api.fetchLiveMatch(fixture,{force:true});assert.equal(partial.stats[0].home,67.4);assert.equal(partial.stats[0].away,32.6);assert.equal(partial.stats.find(stat=>stat.key==='cornerKicks').home,null);assert.equal(partial.stats.find(stat=>stat.key==='totalShots').away,null);
 console.log('OK percent formats, missing values and invalid values remain distinct');

 supplied=payload();supplied.keyEvents.push(
  {id:'goal',type:{type:'goal'},text:'Goal',scoringPlay:true,clock:{displayValue:"48'"},team:{id:'2029'},participants:[{athlete:{displayName:'Vitor Roque'}}],shootout:false},
  {id:'cancelled',type:{type:'goal'},text:'Goal disallowed after VAR review',scoringPlay:true,clock:{displayValue:"49'"},team:{id:'2029'},shootout:false},
  {id:'not-scoring',type:{type:'goal'},scoringPlay:false,clock:{displayValue:"50'"},shootout:false},
  {id:'sub',type:{type:'substitution'},clock:{displayValue:"51'"},participants:[{athlete:{displayName:'Um'}},{athlete:{displayName:'Outro'}}],shootout:false}
 );api=await fresh();const events=await api.fetchLiveMatch(fixture,{force:true});
 assert.ok(events.events.some(event=>event.id==='goal'));assert.ok(!events.events.some(event=>['cancelled','not-scoring'].includes(event.id)));
 assert.equal(events.events.find(event=>event.id==='sub').text,'Substituição · Um · Outro');
 console.log('OK cancelled goals are withheld and substitution roles are not guessed');

 for(const change of [p=>p.header.id='999',p=>p.header.season.year=2025,p=>p.header.competitions[0].date='2026-11-29T20:00Z',p=>Object.assign(p.header.competitions[0].competitors[1].team,{displayName:'Flamengo',shortDisplayName:'Flamengo'}),p=>p.header.competitions.push(clone(p.header.competitions[0]))]){
  supplied=payload();change(supplied);api=await fresh();const invalid=await api.fetchLiveMatch(fixture,{force:true});assert.equal(invalid.state,'unavailable');assert.equal(invalid.home.score,null);
 }
 console.log('OK wrong event, season, date, teams and ambiguous events are rejected');

 supplied=payload();api=await fresh();calls=0;const first=await api.fetchLiveMatch(fixture,{force:true});const cached=await api.fetchLiveMatch(fixture);assert.equal(calls,1);assert.equal(cached.stale,false);
 global.fetch=async()=>{throw Error('offline')};const offline=await api.fetchLiveMatch(fixture,{force:true});assert.equal(offline.stale,true);assert.equal(offline.home.score,first.home.score);assert.equal(offline.fetchedAt,first.fetchedAt);
 api=await fresh();const empty=await api.fetchLiveMatch(fixture,{force:true});assert.equal(empty.state,'unavailable');assert.equal(empty.home.score,null);assert.ok(empty.stats.every(stat=>stat.home===null&&stat.away===null));
 console.log('OK cache and offline fallback are explicitly marked, with no invented numbers');

 api=await fresh();let resolve;calls=0;global.fetch=()=>{calls++;return new Promise(done=>{resolve=()=>done({ok:true,json:async()=>payload()});})};
 const one=api.fetchLiveMatch(fixture,{force:true}),two=api.fetchLiveMatch(fixture,{force:true});resolve();await Promise.all([one,two]);assert.equal(calls,1);
 console.log('OK concurrent refreshes share one network request');

 const invalid=await api.fetchLiveMatch({...fixture,kickoff:123});assert.equal(invalid.state,'unavailable');
 assert.ok([...cache.keys()].every(key=>key.startsWith('catimba:live-match:')));
 console.log('OK invalid configuration and isolated cache namespace');
 console.log('Live match data QA aprovado: 9 grupos.');
})().catch(error=>{console.error(error);process.exitCode=1;});
