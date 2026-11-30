const assert=require('node:assert/strict');
const fs=require('node:fs');
const clone=value=>JSON.parse(JSON.stringify(value));
(async()=>{
 const {normalizeStateStandings}=await import('./state-championship-standings.js');
 const {STATE_COMPETITION_SOURCES}=await import('./state-competition-sources.js');
 const payload=JSON.parse(fs.readFileSync('state-tables-data.json','utf8')),clubs=JSON.parse(fs.readFileSync('state-clubs-data.json','utf8'));
 const now=Math.max(Date.now(),Date.parse(payload.updatedAt)+1000);
 assert.equal(new Set(STATE_COMPETITION_SOURCES.filter(row=>row.stateDivision==='Principal').map(row=>row.uf)).size,27);
 assert.equal(new Set(payload.competitions.map(row=>row.competition)).size,37);
 for(const entry of payload.competitions){
  const result=normalizeStateStandings(payload,{competition:entry.competition,season:entry.season,now});assert.ok(result,entry.competition);
  assert.equal(result.champion,null);assert.equal(result.completed,false);assert.equal(result.seasonLabel,entry.seasonLabel);
  assert.ok(result.tables.every(group=>group.rows.every(row=>row.teamProvider==='ge')));
  assert.equal(normalizeStateStandings(payload,{competition:entry.competition,season:'2099',now}),null);
 }
 console.log('OK 27 estados, 10 divisões inferiores, fases reais e temporadas isoladas.');
 const options={competition:'paulista-a2',season:'2026',now};
 const mutate=change=>{const p=clone(payload),entry=p.competitions.find(x=>x.competition===options.competition);change(entry,p);assert.equal(normalizeStateStandings(p,options),null);};
 for(const change of [entry=>entry.sourceUrl='https://evil.example/',entry=>entry.editionName='Campeonato Paulista Série A2 2027',entry=>entry.editionId='legacy:wrong:2026',entry=>entry.phases[0].tables[0].rows[0].teamProvider='espn',entry=>entry.phases[0].tables[0].rows[0].played++,entry=>entry.phases[0].tables[0].rows.push(clone(entry.phases[0].tables[0].rows[0]))])mutate(change);
 const pe=normalizeStateStandings(payload,{competition:'pernambucano',season:'2026',now});assert.equal(pe.seasonLabel,'2026/2027');
 const ba=normalizeStateStandings(payload,{competition:'baiano',season:'2027',now});assert.ok(ba.tables[0].rows.every(row=>row.rank===null&&row.played===0));
 for(const id of ['paulista-a2','paulista-a3','paulista-a4'])assert.equal(new Set(clubs.clubs.filter(row=>row.competition===id).map(row=>row.geId)).size,16);
 assert.ok(clubs.clubs.length>=400);assert.ok(clubs.clubs.every(row=>row.provider==='ge'&&row.sourceName==='ge'&&row.sourceUrl===STATE_COMPETITION_SOURCES.find(source=>source.id===row.competition)?.sourceUrl));
 console.log('OK rejeição de origem/edição/IDs/estatísticas trocadas; PE 2026/2027, pré-temporada sem posição e 16 times em cada Paulista A2/A3/A4.');
 const {fetchChampionshipStandings,renderChampionshipStandings}=await import('./championship-standings.js?state-edition-navigation');
 global.fetch=async url=>{assert.match(String(url),/state-tables-data\.json$/);return {ok:true,json:async()=>clone(payload)};};
 const unavailable=await fetchChampionshipStandings({competition:'baiano',season:'2026',force:true});assert.equal(unavailable.season,'2026');assert.equal(unavailable.kind,'unavailable');assert.equal(unavailable.tables.length,0);assert.deepEqual(unavailable.availableEditions.map(edition=>edition.season),['2027']);
 class Element{
  constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.listeners={};this.dataset={};this.ownText='';}
  set textContent(value){this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(child=>child.textContent||'').join('');}
  append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=[];this.ownText='';this.append(...nodes);}setAttribute(){}addEventListener(name,handler){this.listeners[name]=handler;}
 }
 const events=[],document={createElement(tag){return new Element(tag,this);},dispatchEvent(event){events.push(event);}},container=document.createElement('div');renderChampionshipStandings(container,unavailable);
 const walk=node=>[node,...node.children.flatMap(walk)],button=walk(container).find(node=>node.tagName==='BUTTON');assert.equal(button.textContent,'Ver edição 2027 disponível');button.listeners.click();assert.equal(events[0].type,'catimba:competition');assert.deepEqual(events[0].detail,{competition:'baiano',season:'2027'});
 const published=await fetchChampionshipStandings({competition:'baiano',season:'2027'});assert.equal(published.kind,'tables');assert.equal(published.season,'2027');assert.equal(published.seasonLabel,'2027');assert.equal(unavailable.season,'2026');
 console.log('OK missing 2026 edition offers a 2027 navigation button; clicking dispatches the exact competition/year and never relabels source data.');
})().catch(error=>{console.error(error);process.exitCode=1;});
