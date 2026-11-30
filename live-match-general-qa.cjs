const assert=require('node:assert/strict');
const fixture={id:'brasileirao:2026:cbf:363',eventId:'123456',competition:'brasileirao',season:'2026',home:'São Paulo',away:'Remo',kickoff:'2026-11-26T20:00:00-03:00'};
const clone=value=>JSON.parse(JSON.stringify(value));
function payload(){return {header:{id:fixture.eventId,season:{year:2026},league:{slug:'bra.1'},competitions:[{id:fixture.eventId,date:fixture.kickoff,competitors:[{team:{id:'1',displayName:'São Paulo FC',abbreviation:'SAO'},score:'2'},{team:{id:'2',displayName:'Clube do Remo'},score:'0'}],status:{type:{state:'post',completed:true,name:'STATUS_FULL_TIME'},period:2,displayClock:"90'"}}]},rosters:[{team:{id:'1',displayName:'São Paulo FC'},roster:[{athlete:{id:'3',displayName:'Jogador do São Paulo'},starter:true,jersey:'10',position:{abbreviation:'M'},subbedIn:false,subbedOut:false,formationPlace:'5',stats:[{name:'totalGoals',value:2},{name:'redCards',value:0}]}]}]};}
(async()=>{
 const cache=new Map();global.localStorage={getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)};
 let supplied=payload(),url='';global.fetch=async target=>{url=target;return {ok:true,json:async()=>clone(supplied)}};
 const {fetchLiveMatch}=await import('./live-match-data.js?generalqa='+Date.now());
 const br=await fetchLiveMatch(fixture,{force:true});assert.match(url,/\/bra\.1\/summary\?event=123456$/);assert.equal(br.home.score,2);assert.equal(br.away.score,0);assert.equal(br.lineups.home.players[0].number,'10');assert.equal(br.lineups.home.name,'São Paulo');
 assert.ok([...cache.keys()].includes('catimba:live-match:v1:bra.1:123456'));
 console.log('OK other competition endpoint, Brazilian team aliases, roster identity and isolated league cache');
 supplied.header.league.slug='conmebol.libertadores';const invalid=await fetchLiveMatch({...fixture,id:'brasileirao:2026:cbf:other'},{force:true});assert.equal(invalid.state,'unavailable');
 console.log('OK another league in the response cannot be shown as the selected championship');
 for(const [competition,slug] of [['copa-brasil','bra.copa_do_brazil'],['carioca','bra.camp.carioca'],['paulista','bra.camp.paulista']]){supplied=payload();supplied.header.league.slug=slug;const data=await fetchLiveMatch({...fixture,id:competition+':2026:qa',competition},{force:true});assert.equal(data.state,'post');assert.ok(url.includes('/'+slug+'/summary?'));}
 const unknown=await fetchLiveMatch({...fixture,competition:'unconfigured'});assert.equal(unknown.state,'unavailable');
 console.log('OK Copa do Brasil and state competitions use explicit configured sources; unknown competitions fail closed');
})().catch(error=>{console.error(error);process.exitCode=1});
