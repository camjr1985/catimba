const assert=require('node:assert/strict');
const storage=new Map([['catimba:v2','private picks unchanged']]);
global.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
const clone=value=>JSON.parse(JSON.stringify(value));
const entry=(id,name,values)=>({team:{id,displayName:name},stats:Object.entries(values).map(([name,value])=>({name,value}))});
const rows=()=>[
 entry('2029','Palmeiras',{rank:1,points:4,gamesPlayed:2,wins:1,ties:1,losses:0,pointsFor:2,pointsAgainst:1,pointDifferential:1}),
 entry('8','Estudiantes',{rank:2,points:0,gamesPlayed:2,wins:0,ties:0,losses:2,pointDifferential:-3})
];
const source=(name='CONMEBOL Libertadores',year=2026)=>({name,season:{year},children:[{name:'Group A',standings:{season:year,entries:rows()}}]});
let supplied=source(),calls=0,sequence=0;
const emptyCalendar=()=>({ok:true,json:async()=>({leagues:[],events:[]})});
global.fetch=async url=>{if(url.includes('/scoreboard?'))return emptyCalendar();calls++;return {ok:true,json:async()=>clone(supplied)}};
const fresh=()=>import('./championship-standings.js?qa='+sequence++);
const clear=()=>{for(const key of storage.keys())if(key!=='catimba:v2')storage.delete(key);};
const options={competition:'libertadores',season:'2026',force:true};

(async()=>{
 let api=await fresh();let data=await api.fetchChampionshipStandings(options);
 assert.equal(data.kind,'tables');assert.equal(data.tables.length,1);assert.equal(data.tables[0].name,'Grupo A');
 assert.equal(data.tables[0].rows[1].points,0);assert.equal(data.tables[0].rows[1].goalsFor,null);assert.equal(data.tables[0].rows[1].goalDifference,-3);
 assert.equal(data.tables[0].rows[0].draws,1);assert.match(data.sourceUrl,/conmebol\.libertadores\/temporada\/2026/);
 console.log('OK source-shaped groups, exact zero, missing values and negative goal difference');

 for(const change of [p=>p.season.year=2025,p=>p.name='Campeonato Carioca',p=>p.league={slug:'bra.1'},p=>p.children[0].standings.season=2025,p=>p.children[0].standings.entries.push(clone(p.children[0].standings.entries[0]))]){
  clear();supplied=source();change(supplied);api=await fresh();data=await api.fetchChampionshipStandings(options);assert.equal(data.kind,'unavailable');assert.equal(data.tables.length,0);
 }
 console.log('OK wrong season, league, group season and duplicate team are withheld');

 clear();supplied=source('Brazilian Campeonato Carioca');supplied.children.push({name:'Group B',standings:{season:2026,entries:[entry('819','Flamengo',{rank:1,points:3})]}});
 api=await fresh();data=await api.fetchChampionshipStandings({...options,competition:'carioca'});assert.equal(data.tables.length,2);assert.equal(data.tables[1].name,'Grupo B');
 clear();supplied=source('Brazilian Campeonato Paulista');supplied.children[0].name='League Phase';api=await fresh();data=await api.fetchChampionshipStandings({...options,competition:'paulista'});assert.equal(data.tables[0].name,'Fase de liga');
 console.log('OK Carioca groups remain separate and Paulista league phase is named independently');

 clear();supplied={name:'Copa do Brasil',season:{year:2026}};api=await fresh();data=await api.fetchChampionshipStandings({...options,competition:'copa-brasil'});
 assert.equal(data.kind,'knockout');assert.equal(data.tables.length,0);assert.match(data.message,/fases eliminatórias/);assert.match(data.sourceUrl,/calendario/);
 clear();supplied={name:'CONMEBOL Libertadores',season:{year:2027}};api=await fresh();data=await api.fetchChampionshipStandings({...options,season:2027});assert.equal(data.kind,'unavailable');assert.equal(data.tables.length,0);
 console.log('OK knockout cup does not become a league table and future empty season stays empty');

 clear();supplied=source();api=await fresh();calls=0;const initial=await api.fetchChampionshipStandings(options);await api.fetchChampionshipStandings({...options,force:false});assert.equal(calls,1);
 global.fetch=async()=>{throw Error('offline')};data=await api.fetchChampionshipStandings(options);assert.equal(data.stale,true);assert.equal(data.fetchedAt,initial.fetchedAt);
 data=await api.fetchChampionshipStandings({...options,competition:'carioca'});assert.equal(data.kind,'unavailable');assert.equal(data.tables.length,0);
 assert.equal(storage.get('catimba:v2'),'private picks unchanged');assert.ok([...storage.keys()].every(key=>key==='catimba:v2'||key.startsWith('catimba:championship-standings:v2:')));
 console.log('OK independent cache, offline last-copy label and private picks preserved');

 clear();api=await fresh();let resolve;calls=0;global.fetch=url=>{if(url.includes('/scoreboard?'))return Promise.resolve(emptyCalendar());calls++;return new Promise(done=>{resolve=()=>done({ok:true,json:async()=>source()});});};
 const first=api.fetchChampionshipStandings(options),second=api.fetchChampionshipStandings(options);resolve();await Promise.all([first,second]);assert.equal(calls,1);
 data=await api.fetchChampionshipStandings({...options,competition:'arbitrary/endpoint'});assert.equal(data.kind,'unavailable');assert.equal(calls,1);
 console.log('OK concurrent queries coalesce and unsupported competition never triggers arbitrary fetch');
 console.log('Championship standings QA aprovado: 6 grupos.');
})().catch(error=>{console.error(error);process.exitCode=1;});
