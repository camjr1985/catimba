const assert=require('node:assert/strict');
const clone=value=>JSON.parse(JSON.stringify(value));
const storage=new Map([['catimba:v2','private picks unchanged'],['catimba:recovery:123','private recovery unchanged']]);
global.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
let requests=[],sequence=0;
const fresh=()=>import('./championship-standings.js?brazil='+sequence++);
const entry=(i,played=38)=>({team:{id:String(100+i),displayName:'Clube '+i,address:i===0?{state:'BA'}:undefined},stats:Object.entries({rank:i+1,points:90-i,gamesPlayed:played,wins:20,ties:10,losses:8,pointsFor:50,pointsAgainst:30,pointDifferential:20}).map(([name,value])=>({name,value}))});
const table=(name,league,rows=Array.from({length:20},(_,i)=>entry(i)))=>({name,slug:league,season:{year:2026,endDate:'2026-01-01T00:00:00Z'},children:[{name:'Group A',standings:{season:2026,entries:rows}}]});
function supply(payload,league,events=[]){
  requests=[];for(const key of [...storage.keys()])if(!key.startsWith('catimba:v2')&&!key.startsWith('catimba:recovery:'))storage.delete(key);
  global.fetch=async url=>{requests.push(String(url));return {ok:true,json:async()=>clone(String(url).includes('/standings?')?payload:{leagues:[{slug:league}],events})};};
}
class Element{
  constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.dataset={};this.style={};this.attributes={};this.ownText='';}
  set textContent(value){this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(child=>child.textContent||'').join('');}
  append(...children){this.children.push(...children);}replaceChildren(...children){this.children=children;this.ownText='';}setAttribute(key,value){this.attributes[key]=String(value);}addEventListener(){}
}
const descendants=node=>[node,...node.children.filter(child=>child instanceof Element).flatMap(descendants)];

(async()=>{
  const {COMPETITIONS,COMPETITION_BY_ID}=await import('./competition-config.js');
  const {BRAZIL_FEDERATIONS}=await import('./official-football-sources.js');
  const {STATE_REGIONS}=await import('./football-regions.js');
  const {fetchCompetitionCalendar}=await import('./competition-calendar.js');
  const states=COMPETITIONS.filter(config=>config.scope==='state'&&config.stateDivision==='Principal'),lowerStates=COMPETITIONS.filter(config=>config.scope==='state'&&config.stateDivision!=='Principal'),brazil=COMPETITIONS.filter(config=>config.region==='Brasil');
  assert.equal(COMPETITIONS.length,56);assert.equal(brazil.length,42);assert.equal(states.length,27);assert.equal(new Set(states.map(state=>state.uf)).size,27);
  assert.deepEqual(lowerStates.map(config=>config.id).sort(),['paulista-a2','paulista-a3','paulista-a4','paulista-segunda-divisao','carioca-a2','catarinense-segunda-divisao','goiano-segunda-divisao','mineiro-modulo-2','mineiro-segunda-divisao','paranaense-serie-b'].sort());
  assert.deepEqual(states.map(state=>state.uf).sort(),Object.keys(STATE_REGIONS).sort());
  assert.deepEqual(COMPETITIONS.slice(0,4).map(config=>config.league),['bra.1','bra.2','bra.3','bra.4']);
  assert.equal(COMPETITION_BY_ID.carioca.uf,'RJ');assert.equal(COMPETITION_BY_ID.paulista.uf,'SP');
  for(const state of states){const federation=BRAZIL_FEDERATIONS.find(row=>row.uf===state.uf);assert.equal(state.brRegion,STATE_REGIONS[state.uf]);assert.equal(state.officialUrl,federation.officialUrl);assert.ok(Object.isFrozen(state));assert.ok(Object.isFrozen(state.names));}
  assert.deepEqual(states.filter(state=>state.league).map(state=>state.uf).sort(),['MG','RJ','RS','SP']);
  for(const id of ['libertadores','sul-americana','argentina','premier-league','la-liga','liga-portugal','serie-a-italiana','bundesliga','ligue-1','champions-league','europa-league','conference-league','copa-do-mundo'])assert.ok(COMPETITION_BY_ID[id]);
  console.log('OK all four national divisions and exactly twenty-seven state championships are registered; original international IDs and regional identities remain intact');

  requests=[];global.fetch=async url=>{requests.push(url);throw Error('No network expected');};
  const document={createElement(tag){return new Element(tag,this);}},container=document.createElement('div');
  const api=await fresh();
  for(const state of states.filter(config=>!config.league)){
    const data=await api.fetchChampionshipStandings({competition:state.id,season:'2026'});
    assert.equal(data.kind,'unavailable');assert.equal(data.officialOnly,true);assert.equal(data.tables.length,0);assert.equal(data.champion,null);
    assert.equal(data.sourceUrl,state.standingsBySeason?.['2026']||state.standingsUrl);
    api.renderChampionshipStandings(container,data);const links=descendants(container).filter(node=>node.tagName==='A');assert.equal(links.length,1);assert.equal(links[0].href,data.sourceUrl);assert.match(links[0].textContent,/oficial/);
    const calendar=await fetchCompetitionCalendar({competition:state.id,season:'2026'});assert.equal(calendar.officialOnly,true);assert.equal(calendar.fixtures.length,0);assert.equal(calendar.sourceUrl,data.sourceUrl);
  }
  assert.ok(requests.every(url=>['./state-tables-data.json','https://raw.githubusercontent.com/camjr1985/catimba/codex/football-feed/state-tables-data.json'].includes(String(url))),'Only the verified state snapshot may be consulted; no unconfirmed or undefined sports API endpoint.');assert.equal(storage.size,2);
  console.log('OK the twenty-three states without a confirmed API show their registered official federation/edition link, without invented tables, undefined endpoints or private-storage writes');

  for(const [id,league,name] of [['brasileirao-b','bra.2','Brazilian Serie B'],['brasileirao-c','bra.3','Brazilian Serie C'],['brasileirao-d','bra.4','Brazilian Serie D']]){
    supply(table(name,league),league);const api=await fresh(),data=await api.fetchChampionshipStandings({competition:id,season:'2026'});
    assert.equal(data.kind,'tables');assert.equal(data.champion,null);assert.equal(data.completed,false);assert.equal(data.tables[0].rows[0].uf,'BA');assert.ok(requests.filter(url=>!url.endsWith('official-standings-data.json')).every(url=>url.includes('/'+league+'/')));
    if(id==='brasileirao-b')assert.equal(requests.filter(url=>url.includes('/standings?')).length,1);
    api.renderChampionshipStandings(container,data);const rows=descendants(container).filter(node=>node.dataset.teamId);assert.equal(rows[0].dataset.teamName,'Clube 0');assert.equal(rows[0].dataset.teamUf,'BA');
  }
  console.log('OK source-confirmed B/C/D standings keep each format separate; thirty-eight played matches never manufacture a lower-division title and table rows expose confirmed club identities');

  const final={id:'777',date:'2026-10-20T19:00:00Z',season:{year:2026,slug:'final'},status:{type:{completed:true,state:'post',name:'STATUS_FULL_TIME'}},competitions:[{id:'777',status:{type:{completed:true,state:'post',name:'STATUS_FULL_TIME'}},competitors:[{homeAway:'home',score:'2',winner:true,team:{id:'100',displayName:'Campeão confirmado'}},{homeAway:'away',score:'0',winner:false,team:{id:'101',displayName:'Vice confirmado'}}]}]};
  for(const [id,league,name] of [['brasileirao-c','bra.3','Brazilian Serie C'],['brasileirao-d','bra.4','Brazilian Serie D']]){
    const payload=table(name,league,[entry(0,6),entry(1,6)]);payload.children.push({name:'Group B',standings:{season:2026,entries:[entry(2,6),entry(3,6)]}});
    supply(payload,league,[final]);const data=await (await fresh()).fetchChampionshipStandings({competition:id,season:'2026'});assert.equal(data.tables.length,2);assert.equal(data.tables[1].name,'Grupo B');assert.equal(data.champion.teamName,'Campeão confirmado');assert.equal(data.champion.method,'final-result');assert.equal(data.finalClassification[1].qualification,'Vice-campeão');
  }
  console.log('OK C/D groups stay independent and a title requires a completed identified final from that division and season');

  for(const [id,league,name] of [['mineiro','bra.camp.mineiro','Brazilian Campeonato Mineiro'],['gaucho','bra.camp.gaucho','Brazilian Campeonato Gaucho']]){
    supply(table(name,league,[entry(0,3),entry(1,3)]),league);const data=await (await fresh()).fetchChampionshipStandings({competition:id,season:'2026'});assert.equal(data.kind,'tables');assert.equal(data.tables.length,1);assert.equal(data.champion,null);
  }
  assert.equal(storage.get('catimba:v2'),'private picks unchanged');assert.equal(storage.get('catimba:recovery:123'),'private recovery unchanged');
  console.log('OK the verified Mineiro/Gaúcho publisher names load correctly and every operation preserves private picks and recovery copies');

  const snapshotTime=new Date(Date.now()-60000).toISOString();
  const snapshot={version:1,updatedAt:snapshotTime,competitions:[{competition:'brasileirao-b',season:'2026',sourceUrl:'https://www.cbf.com.br/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-b/2026',fetchedAt:snapshotTime,phases:[{id:'2009',name:'1ª Fase',kind:'tables',sourceUrl:'https://www.cbf.com.br/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-b/2026/2009',tables:[{name:'Classificação geral',rows:[{teamId:'819',teamName:'Clube da Bahia na fonte CBF',uf:'BA',rank:1,points:70,played:38,wins:20,draws:10,losses:8,goalsFor:50,goalsAgainst:30,goalDifference:20}]}]},{id:'2010',name:'Outra fase',kind:'knockout',sourceUrl:'https://www.cbf.com.br/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-b/2026/2010',tables:[]}]}]};
  const normalizer=(await fresh()).normalizeOfficialBrazilStandings;
  const normalized=normalizer(snapshot,{competition:'brasileirao-b',season:'2026'});assert.equal(normalized.kind,'tables');assert.equal(normalized.officialSnapshot,true);assert.equal(normalized.stale,true);assert.equal(normalized.champion,null);assert.equal(normalized.tables[0].rows[0].teamProvider,'cbf');assert.equal(normalized.tables[0].rows[0].uf,'BA');assert.equal(normalized.tables.length,1);assert.match(normalized.tables[0].name,/1ª Fase/);
  for(const change of [p=>p.competitions[0].season='2027',p=>p.competitions.push(clone(p.competitions[0])),p=>p.updatedAt=new Date(Date.now()+600000).toISOString(),p=>p.competitions[0].sourceUrl=p.competitions[0].sourceUrl.replace('serie-b','serie-a'),p=>p.competitions[0].phases[0].sourceUrl='https://www.cbf.com.br.evil.example/phase',p=>p.competitions[0].phases[0].tables[0].rows[0].uf='XX',p=>p.competitions[0].phases[0].tables[0].rows[0].played=37,p=>p.competitions[0].phases[0].tables[0].rows[0].goalDifference=999,p=>p.competitions[0].phases[0].tables[0].rows.push(clone(p.competitions[0].phases[0].tables[0].rows[0]))]){
    const forged=clone(snapshot);change(forged);assert.equal(normalizer(forged,{competition:'brasileirao-b',season:'2026'}),null);
  }
  api.renderChampionshipStandings(container,normalized);const cbfRows=descendants(container).filter(node=>node.dataset.teamId);assert.equal(cbfRows[0].dataset.teamProvider,'cbf');assert.equal(cbfRows[0].dataset.teamUf,'BA');assert.match(container.textContent,/Cópia consultada/);
  console.log('OK official CBF copies keep provenance, phases, club UF and query date; reflected seasons, forged source links, duplicate identities and inconsistent match/goal totals are rejected without awarding a phase title');

  for(const key of [...storage.keys()])if(!key.startsWith('catimba:v2')&&!key.startsWith('catimba:recovery:'))storage.delete(key);
  const newer=clone(snapshot);newer.updatedAt=newer.competitions[0].fetchedAt=new Date(Date.now()-1000).toISOString();requests=[];
  global.fetch=async url=>{requests.push(String(url));if(String(url).includes('official-standings-data.json'))return {ok:true,json:async()=>clone(String(url).startsWith('https:')?newer:snapshot)};throw Error('ESPN offline');};
  const fallbackApi=await fresh(),fallback=await fallbackApi.fetchChampionshipStandings({competition:'brasileirao-b',season:'2026',force:true});assert.equal(fallback.kind,'tables');assert.equal(fallback.officialSnapshot,true);assert.equal(fallback.fetchedAt,newer.competitions[0].fetchedAt);assert.equal(fallback.stale,true);const firstRequests=requests.length;
  const cached=await fallbackApi.fetchChampionshipStandings({competition:'brasileirao-b',season:'2026'});assert.equal(cached.officialSnapshot,true);assert.equal(cached.stale,true);assert.equal(requests.length,firstRequests);
  const future=await fallbackApi.fetchOfficialBrazilStandings({competition:'brasileirao-b',season:'2027'});assert.equal(future,null);
  assert.equal(storage.get('catimba:v2'),'private picks unchanged');assert.equal(storage.get('catimba:recovery:123'),'private recovery unchanged');
  console.log('OK unavailable ESPN uses the newer validated local/raw official copy, cached snapshots stay labelled copies and an unpublished future year remains empty');
})().catch(error=>{console.error(error);process.exitCode=1;});
