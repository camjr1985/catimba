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
class Element{
 constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.attributes={};this.dataset={};this.listeners={};this.style={};this.className='';this.ownText='';this.hidden=false;}
 get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected;}
 set textContent(value){for(const node of this.children)node.parentElement=null;this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(node=>node.textContent??'').join('');}
 append(...nodes){for(const node of nodes){node.parentElement=this;this.children.push(node);}}replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
 setAttribute(name,value){this.attributes[name]=String(value);}addEventListener(name,listener){this.listeners[name]=listener;}
 focus(options){this.ownerDocument.activeElement=this;this.focusOptions=options;}
 contains(node){return this===node||this.children.some(child=>child.contains(node));}
 querySelectorAll(selector){return walk(this).slice(1).filter(node=>selector.startsWith('.')?node.className.split(/\s+/).includes(selector.slice(1)):node.tagName===selector.toUpperCase());}
}
const walk=node=>[node,...node.children.flatMap(walk)];
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(freeze);}return value;};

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
 const events=[],document={createElement(tag){return new Element(tag,this);},dispatchEvent(event){events.push(event);}},container=document.createElement('div');document.body=document.createElement('body');document.body.append(container);document.activeElement=document.body;
 const snapshot=await first,renderData=freeze({...clone(snapshot),tables:[{name:'Grupo A',rows:[{...clone(snapshot.tables[0].rows[0]),qualification:'Libertadores',qualified:true},clone(snapshot.tables[0].rows[1])]},{name:'Grupo B',rows:[{teamId:'819',teamName:'Flamengo',rank:1,points:0,played:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,goalDifference:0,qualification:'',qualified:false}]}]}),before=JSON.stringify(renderData);
 api.renderChampionshipStandings(container,renderData);
 const tables=walk(container).filter(node=>node.tagName==='TABLE');assert.equal(tables.length,2);assert.ok(tables.every(node=>node.className==='standings-table championship-table'));
 assert.deepEqual(tables.map(table=>table.children[0].textContent),['Libertadores 2026 · Grupo A','Libertadores 2026 · Grupo B']);
 const table=tables[0],headers=walk(table).filter(node=>node.tagName==='TH'&&node.scope==='col');assert.equal(headers.length,11);assert.deepEqual(headers.map(node=>node.textContent),['Pos.','Time','Pts','J','V','E','D','GP','GC','SG','Situação']);assert.equal(headers[2].title,'Pontos');
 assert.deepEqual(headers.map(node=>node.className),['standings-rank','standings-team','standings-stat standings-points',...Array(7).fill('standings-stat'),'standings-status'],'Fixed table layout uses the first row: headers must carry the actual column widths');
 const body=table.children.find(node=>node.tagName==='TBODY'),renderRows=body.children;assert.equal(renderRows[0].children[1].tagName,'TH');assert.equal(renderRows[0].children[1].scope,'row');assert.equal(renderRows[0].children[1].className,'standings-team');assert.equal(renderRows[0].children[2].className,'standings-stat standings-points');assert.equal(renderRows[0].children[2].textContent,'4');assert.equal(renderRows[1].children[2].textContent,'0');assert.equal(renderRows[1].children[7].textContent,'—');assert.equal(renderRows[1].children[9].textContent,'-3');assert.equal(renderRows[0].children.at(-1).textContent,'Detalhes');assert.equal(renderRows[1].children.at(-1).textContent,'—');
 const scrolls=walk(container).filter(node=>node.className==='table-scroll standings-scroll');assert.equal(scrolls.length,2);assert.ok(scrolls.every(node=>node.tabIndex===0&&node.attributes.role==='region'));
 const clubButton=walk(renderRows[0]).find(node=>node.className==='team-news-link');assert.equal(clubButton.dataset.clubNews,'palmeiras');clubButton.listeners.click();assert.equal(events.at(-1).detail.clubId,'palmeiras');
 const filter=walk(container).find(node=>node.tagName==='INPUT'&&node.type==='checkbox');filter.checked=true;filter.listeners.change();assert.equal(renderRows[0].hidden,false);assert.equal(renderRows[1].hidden,true);filter.checked=false;filter.listeners.change();assert.equal(renderRows[1].hidden,false);assert.equal(JSON.stringify(renderData),before);
 const panels=walk(container).filter(node=>node.className==='standing-details-panel');assert.equal(panels.length,2);assert.ok(panels.every(node=>node.hidden));assert.equal(document.activeElement,document.body,'Rendering never focuses a details panel');
 const detailButton=walk(renderRows[0]).find(node=>node.className==='standing-details-button');assert.equal(detailButton.attributes['aria-controls'],panels[0].id);detailButton.listeners.click();assert.equal(panels[0].hidden,false);assert.equal(panels[1].hidden,true);assert.equal(document.activeElement,panels[0]);assert.ok(panels[0].textContent.includes('Libertadores'));assert.equal(detailButton.attributes['aria-expanded'],'true');assert.ok(!walk(panels[0]).some(node=>node.tagName==='A'),'Details stay inside the table view');
 const back=walk(panels[0]).find(node=>node.className==='standing-details-close');back.listeners.click();assert.equal(panels[0].hidden,true);assert.equal(document.activeElement,detailButton);assert.equal(detailButton.attributes['aria-expanded'],'false');
 detailButton.listeners.click();const refreshed=clone(renderData);refreshed.tables[0].rows[0].qualification='Libertadores 2027 · fase de grupos';api.renderChampionshipStandings(container,freeze(refreshed));const restoredPanel=walk(container).find(node=>node.className==='standing-details-panel'&&!node.hidden);assert.ok(restoredPanel);assert.ok(restoredPanel.textContent.includes('Libertadores 2027 · fase de grupos'),'A source refresh restores the selected team with its new details');assert.equal(document.activeElement,restoredPanel);assert.deepEqual(restoredPanel.focusOptions,{preventScroll:true});
 const finalData=freeze({kind:'knockout',label:'Copa do Brasil',season:'2026',completed:true,finalClassification:[{rank:1,teamName:'Palmeiras',stage:'Final',qualification:'Campeão'},{rank:2,teamName:'Grêmio',stage:'Final',qualification:'Vice-campeão'}]});api.renderChampionshipStandings(container,finalData);
 const finalTable=walk(container).find(node=>node.tagName==='TABLE');assert.ok(finalTable.className.includes('championship-table--final'));assert.equal(walk(finalTable).filter(node=>node.tagName==='TH'&&node.scope==='row').length,2);assert.ok(walk(finalTable).some(node=>node.className==='standings-champion-mark'&&node.attributes['aria-label']==='Campeão'));
 assert.deepEqual(walk(finalTable).filter(node=>node.tagName==='TH'&&node.scope==='col').map(node=>node.className),['standings-rank','standings-team','standings-phase','standings-status'],'The final classification also defines widths in its first row');
 assert.equal(storage.get('catimba:v2'),'private picks unchanged');
 console.log('OK compact table hooks, column/row semantics, independent groups, exact stats, qualification details/focus/refresh, accessible local scrolling and original club actions without mutating data');
 console.log('Championship standings QA aprovado: 7 grupos.');
})().catch(error=>{console.error(error);process.exitCode=1;});
