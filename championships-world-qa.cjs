const assert=require('node:assert/strict');
const store=new Map([['catimba:v2','private picks stay untouched']]);
global.localStorage={getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)};
let serial=0,requests=[];
const fresh=()=>import('./championship-standings.js?world='+serial++);
const copy=value=>JSON.parse(JSON.stringify(value));
const stats=(played=12,rank=1)=>Object.entries({rank,points:40-rank,gamesPlayed:played,wins:8,ties:2,losses:2,pointsFor:24,pointsAgainst:12,pointDifferential:12,advanced:0}).map(([name,value])=>({name,value}));
const leagueRows=(played=12)=>Array.from({length:20},(_,index)=>({team:{id:String(index+100),displayName:'Team '+(index+1)},note:index<4?{description:'Champions League'}:undefined,stats:stats(played,index+1)}));
const table=(name,year,rows=leagueRows(),endDate=`${Number(year)+1}-06-01T03:59Z`)=>({name,season:{year,startDate:year+'-06-01T04:00Z',endDate},children:[{name:'League Phase',standings:{season:year,entries:rows}}]});
const finals=(league,year,events)=>({leagues:[{slug:league,season:{year}}],events});
const finalEvent=({id='12345',year=2026,date=year+'-03-08T21:00Z',slug='final',winner='100',series,status='post'}={})=>({id,date,season:{year,slug},status:{type:{completed:status==='post',state:status,name:'STATUS_FULL_TIME'}},competitions:[{id,status:{type:{completed:status==='post',state:status,name:'STATUS_FULL_TIME'}},series,competitors:[{homeAway:'home',score:'1',winner:winner==='100',team:{id:'100',displayName:'Team 1'}},{homeAway:'away',score:'0',winner:winner==='101',team:{id:'101',displayName:'Team 2'}}]}]});
function supply(standing,calendars={}){
  requests=[];for(const key of store.keys())if(key!=='catimba:v2')store.delete(key);
  global.fetch=async url=>{requests.push(url);const payload=url.includes('/standings?')?standing:calendars[/dates=(\d{4})/.exec(url)?.[1]]||{leagues:[],events:[]};return {ok:true,json:async()=>copy(payload)};};
}
(async()=>{
  const {COMPETITIONS,COMPETITION_BY_ID,competitionSeasonLabel,seasonDateMatches}=await import('./competition-config.js');
  assert.equal(COMPETITIONS.length,56);assert.equal(COMPETITIONS[0].id,'brasileirao');assert.equal(new Set(COMPETITIONS.map(value=>value.id)).size,56);
  assert.equal(COMPETITION_BY_ID['conference-league'].league,'uefa.europa.conf');
  assert.equal(competitionSeasonLabel('premier-league',2026),'2026/27');assert.equal(competitionSeasonLabel('brasileirao',2026),'2026');
  assert.equal(seasonDateMatches('champions-league',2025,'2026-05-30T19:00Z'),true);assert.equal(seasonDateMatches('champions-league',2026,'2026-05-30T19:00Z'),false);
  assert.equal(seasonDateMatches('brasileirao',2026,'2027-01-02T19:00Z'),false);
  console.log('OK 56 unique competitions, Brasileirão first and split-season boundaries');

  supply(table('English Premier League',2026));let api=await fresh(),data=await api.fetchChampionshipStandings({competition:'premier-league',season:2026});
  assert.equal(data.tables[0].rows.length,20);assert.equal(data.champion,null);assert.equal(data.completed,false);assert.equal(data.tables[0].rows[0].qualification,'Champions League');assert.equal(data.tables[0].rows[0].qualified,false);
  assert.equal(data.seasonLabel,'2026/27');assert.equal(requests.length,1);
  supply(table('English Premier League',2025,leagueRows(38)));api=await fresh();data=await api.fetchChampionshipStandings({competition:'premier-league',season:2025});
  assert.equal(data.completed,true);assert.equal(data.champion.teamName,'Team 1');assert.equal(data.champion.method,'final-standings');
  const incomplete=leagueRows(38);incomplete[19].stats.find(stat=>stat.name==='gamesPlayed').value=37;
  supply(table('English Premier League',2025,incomplete));api=await fresh();data=await api.fetchChampionshipStandings({competition:'premier-league',season:2025});assert.equal(data.champion,null);
  console.log('OK current leaders never receive trophies; only complete ended round-robin standings do');

  const palTable=table('CONMEBOL Libertadores',2026,leagueRows(6),'2027-01-01T04:59Z');palTable.children[0].standings.entries[0].stats.find(stat=>stat.name==='advanced').value=1;
  supply(palTable,{2026:finals('conmebol.libertadores',2026,[finalEvent()])});api=await fresh();data=await api.fetchChampionshipStandings({competition:'libertadores',season:2026});
  assert.equal(data.champion.teamId,'100');assert.equal(data.completed,true);assert.equal(data.finalClassification[1].rank,2);assert.equal(data.tables[0].rows[0].qualified,true);
  assert.match(data.champion.sourceUrl,/jogoId\/12345/);assert.equal(data.champion.method,'final-result');
  console.log('OK confirmed cup final, runner-up and source-qualified group entries');

  for(const changed of [event=>event.status.type.completed=false,event=>event.competitions[0].status.type.state='pre',event=>event.season.year=2025,event=>event.competitions[0].id='bad',event=>event.competitions[0].competitors[1].winner=true,event=>event.competitions[0].competitors[0].score='bad']){
    const event=finalEvent();changed(event);supply(palTable,{2026:finals('conmebol.libertadores',2026,[event])});api=await fresh();data=await api.fetchChampionshipStandings({competition:'libertadores',season:2026});assert.equal(data.champion,null);
  }
  console.log('OK incomplete status, wrong season/event, ambiguous winner and invalid score cannot award a title');

  const series={completed:false,totalCompetitions:2,competitors:[{id:'100',winner:false},{id:'101',winner:false}]};
  const first=finalEvent({id:'11',slug:'finals',series});
  supply(table('Brazilian Campeonato Paulista',2026),{2026:finals('bra.camp.paulista',2026,[first])});api=await fresh();data=await api.fetchChampionshipStandings({competition:'paulista',season:2026});assert.equal(data.champion,null);
  const second=finalEvent({id:'12',slug:'finals',date:'2026-03-09T21:00Z',winner:'101',series:{completed:true,totalCompetitions:2,competitors:[{id:'100',winner:true,aggregateScore:3},{id:'101',winner:false,aggregateScore:2}]}});
  supply(table('Brazilian Campeonato Paulista',2026),{2026:finals('bra.camp.paulista',2026,[first,second])});api=await fresh();data=await api.fetchChampionshipStandings({competition:'paulista',season:2026});assert.equal(data.champion.teamId,'100');
  console.log('OK two-legged final requires a completed series and uses the aggregate winner');

  supply(table('UEFA Champions League',2025,leagueRows(8)),{2025:finals('uefa.champions',2026,[]),2026:finals('uefa.champions',2026,[finalEvent({year:2025,date:'2026-05-30T19:00Z'})])});
  api=await fresh();data=await api.fetchChampionshipStandings({competition:'champions-league',season:2025});assert.equal(data.champion.teamId,'100');assert.equal(requests.length,3);assert.equal(data.seasonLabel,'2025/26');
  supply(table('Argentine Liga Profesional de Fútbol',2026),{2026:finals('arg.1',2026,[finalEvent({slug:'apertura---final'})])});api=await fresh();data=await api.fetchChampionshipStandings({competition:'argentina',season:2026});assert.equal(data.champion,null);assert.equal(data.completed,false);assert.equal(data.honours[0].stage,'Apertura');
  assert.equal(store.get('catimba:v2'),'private picks stay untouched');
  console.log('OK split-year final identity and Argentine phase titles stay separate');
  console.log('World standings QA aprovado: 6 grupos.');
})().catch(error=>{console.error(error);process.exitCode=1;});
