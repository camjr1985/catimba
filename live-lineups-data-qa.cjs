const assert=require('node:assert/strict');
const fixture={id:'libertadores:2026:final:palmeiras-estudiantes',eventId:'401912519',competition:'libertadores',season:'2026',home:'Palmeiras',away:'Estudiantes',kickoff:'2026-11-28T17:00:00-03:00'};
const clone=value=>JSON.parse(JSON.stringify(value));
const player=(id,name,extra={})=>({athlete:{id,displayName:name},starter:true,jersey:'1',position:{abbreviation:'G'},formationPlace:'1',subbedIn:false,subbedOut:false,
 stats:[{name:'totalGoals',value:0},{name:'yellowCards',value:0},{name:'redCards',value:0},{name:'saves',value:0}],...extra});
function payload(){
 const team=(id,displayName)=>({team:{id,displayName},score:'0'});
 return {header:{id:fixture.eventId,season:{year:2026},league:{slug:'conmebol.libertadores'},competitions:[{id:fixture.eventId,date:'2026-11-28T20:00Z',competitors:[team('2029','Palmeiras'),team('8','Estudiantes de La Plata')],status:{type:{state:'in',name:'STATUS_IN_PROGRESS'},period:2,displayClock:"63'"}}]},
 rosters:[{team:{id:'2029',displayName:'Palmeiras'},formation:'3-4-2-1',roster:[player('1','Goleiro'),player('2','Saiu',{jersey:'22',position:{abbreviation:'LM'},formationPlace:'3',subbedOut:true}),player('3','Entrou',{starter:false,jersey:'56',position:{abbreviation:'SUB'},formationPlace:'0',subbedIn:true}),player('4','Banco',{starter:false,jersey:'9',position:{abbreviation:'SUB'},formationPlace:'0'})]},
 {team:{id:'8',displayName:'Estudiantes de La Plata'},formation:'3-4-3',roster:[player('5','Muslera',{jersey:'16'})]}]};
}

(async()=>{
 const cache=new Map();global.localStorage={getItem:key=>cache.get(key)??null,setItem:(key,value)=>cache.set(key,value)};
 let supplied=payload(),requests=0;
 global.fetch=async()=>{requests++;return {ok:true,json:async()=>clone(supplied)}};
 const fresh=async(clear=true)=>{if(clear)cache.clear();return import('./live-match-data.js?lineupsqa='+Math.random())};
 let api=await fresh(),data=await api.fetchLiveMatch(fixture,{force:true});
 assert.equal(data.lineups.home.name,'Palmeiras');assert.equal(data.lineups.away.name,'Estudiantes');assert.equal(data.lineups.home.coach,null);
 assert.equal(data.lineups.home.formation,'3-4-2-1');assert.equal(data.lineups.away.players[0].number,'16');
 assert.deepEqual(data.lineups.home.players.map(player=>player.onField),[true,false,true,false]);
 assert.equal(data.lineups.home.players[2].fieldPosition,null);assert.equal(data.lineups.home.players[1].fieldPosition,3);
 assert.equal(data.lineups.home.players[0].stats.find(stat=>stat.key==='saves').value,0);
 assert.equal(data.lineups.home.players[0].stats.find(stat=>stat.key==='goalAssists').value,null);
 console.log('OK exact team identity, source shirts, substitutions, zero versus missing, and no invented coach');

 supplied=payload();supplied.rosters.reverse();api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});
 assert.equal(data.lineups.home.players[0].name,'Goleiro');assert.equal(data.lineups.away.players[0].name,'Muslera');
 supplied.rosters[0].team.id='999';api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});assert.equal(data.lineups.away,null);assert.ok(data.lineups.home);
 supplied=payload();supplied.rosters.push(clone(supplied.rosters[0]));api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});assert.equal(data.lineups.home,null);
 console.log('OK reversed rosters and mismatched or ambiguous roster identity');

 supplied=payload();const goalie=supplied.rosters[0].roster[0];goalie.jersey='unknown';goalie.formationPlace='99';goalie.stats.find(stat=>stat.name==='saves').value='bad';delete goalie.subbedOut;
 api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});assert.equal(data.lineups.home.players[0].number,null);assert.equal(data.lineups.home.players[0].fieldPosition,null);assert.equal(data.lineups.home.players[0].onField,null);assert.equal(data.lineups.home.players[0].stats.find(stat=>stat.key==='saves').value,null);
 supplied=payload();supplied.rosters[0].roster[0].stats.find(stat=>stat.name==='redCards').value=1;api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});assert.equal(data.lineups.home.players[0].onField,false);
 supplied=payload();supplied.rosters[0].roster.push(clone(supplied.rosters[0].roster[0]));api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});assert.equal(data.lineups.home,null);
 console.log('OK malformed numbers, missing participation flags, dismissal and duplicate athlete identity');

 supplied=payload();supplied.header.competitions[0].status.type.state='pre';api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});assert.ok(data.lineups.home.players.every(player=>player.onField===null&&player.stats.every(stat=>stat.value===null)));
 console.log('OK pre-game rosters do not claim current participation or zero statistics');

 supplied=payload();api=await fresh();data=await api.fetchLiveMatch(fixture,{force:true});
 const key=[...cache.keys()][0],oldCache=JSON.parse(cache.get(key));delete oldCache.data.lineups;cache.set(key,JSON.stringify(oldCache));requests=0;
 api=await fresh(false);data=await api.fetchLiveMatch(fixture);assert.equal(requests,0);assert.equal(data.lineups,undefined);
 const brokenCache=JSON.parse(cache.get(key));brokenCache.data.lineups={home:{name:'Other'},away:null};cache.set(key,JSON.stringify(brokenCache));
 api=await fresh(false);data=await api.fetchLiveMatch(fixture);assert.equal(requests,1);assert.equal(data.lineups.home.name,'Palmeiras');
 global.fetch=async()=>{throw Error('offline')};data=await api.fetchLiveMatch(fixture,{force:true});assert.equal(data.stale,true);assert.equal(data.lineups.home.players[2].number,'56');
 assert.ok([...cache.keys()].every(key=>key.startsWith('catimba:live-match:')));
 console.log('OK legacy cache compatibility, malformed cache rejection, roster offline fallback and isolated namespace');
 console.log('Live lineups data QA aprovado: 5 grupos.');
})().catch(error=>{console.error(error);process.exitCode=1;});
