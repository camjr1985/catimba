const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const app=fs.readFileSync('app.js','utf8');
const prefix=app.replace(/^import .*;\r?\n/gm,'').split('let state=loadState();')[0];
const one=name=>app.match(new RegExp('^function '+name+'\\([^\\n]*$','m'))[0];
const between=(name,next)=>app.slice(app.indexOf('function '+name+'('),app.indexOf('function '+next+'(')).replace(/\basync\s*$/,'');
const sharedFunction=name=>{const single=app.match(new RegExp('^function '+name+'\\([^\\n]*\\}\\s*$','m'))?.[0],found=single||app.match(new RegExp('^function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'))?.[0];assert.ok(found,'Missing real shared dependency '+name);return found;};
const deepFreeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(deepFreeze);}return value;};
class Element{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.attributes={};this.dataset={};this.listeners={};this.style={};this._value='';this.hidden=false;this.ownText='';this.className='';this.scrolled=false;this.classList={contains:name=>this.className.split(/\s+/).includes(name),toggle:(name,active)=>{const values=new Set(this.className.split(/\s+/).filter(Boolean));if(active)values.add(name);else values.delete(name);this.className=[...values].join(' ');}};}
 set value(value){value=String(value);this._value=this.tagName==='SELECT'&&!this.options.some(option=>option.value===value)?'':value;}get value(){return this._value;}
 set textContent(value){this.ownText=String(value);this.children=[];}
 get textContent(){return this.ownText+this.children.map(child=>child.textContent??String(child)).join('');}
 get options(){return descendants(this).slice(1).filter(node=>node.tagName==='OPTION');}
 get selectedOptions(){return this.options.filter(node=>node.value===this.value);}
 append(...nodes){this.children.push(...nodes);if(this.tagName==='SELECT'&&!this.options.some(option=>option.value===this._value))this._value=this.options[0]?.value||'';}
 replaceChildren(...nodes){this.ownText='';this.children=[...nodes];if(this.tagName==='SELECT')this._value=this.options[0]?.value||'';}
 setAttribute(name,value){this.attributes[name]=String(value);}
 getAttribute(name){return this.attributes[name]??null;}
 removeAttribute(name){delete this.attributes[name];}
 addEventListener(name,fn){this.listeners[name]=fn;}
 scrollIntoView(){this.scrolled=true;}
 querySelectorAll(selector){if(selector==='tbody tr')return descendants(this).filter(node=>node.tagName==='TBODY').flatMap(node=>node.children.filter(child=>child.tagName==='TR'));return descendants(this).slice(1).filter(node=>selector==='table'?node.tagName==='TABLE':selector==='[data-club-news]'?Object.hasOwn(node.dataset,'clubNews'):selector.startsWith('#')?node.id===selector.slice(1):selector==='select'?node.tagName==='SELECT':selector==='details'?node.tagName==='DETAILS':selector.startsWith('.')?node.className.split(/\s+/).includes(selector.slice(1)):selector==='[data-standings-shortcut]'?Object.hasOwn(node.dataset,'standingsShortcut'):false);}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
function descendants(node){return [node,...node.children.filter(child=>child instanceof Element).flatMap(descendants)];}

(async()=>{
 const {projectStandings}=await import('./standings-projection.js');
 const {projectZones}=await import('./standings-zones.js');
 const {COMPETITIONS,COMPETITION_BY_ID,competitionSeasonLabel}=await import('./competition-config.js');
 const {mountCentralNavigation}=await import('./central-navigation.js');
 const {navigateArea}=await import('./news-routing.js');
 const {createClubNewsButton}=await import('./club-news-link.js');
 const {getNewsClub,findNewsClub}=await import('./news-clubs.js');const {resolveTeamRegion,resolveTeamUF,resolveTeamCity,knownFootballCities,STATE_NAMES,STATE_REGIONS,REGIONS:BRAZIL_REGIONS}=await import('./football-regions.js');
 const ids=new Map(),allButtons=[];
 const doc={listeners:{},createElement(tag){return new Element(tag,this);},getElementById(id){if(!ids.has(id)){const node=this.createElement('div');node.id=id;ids.set(id,node);}return ids.get(id);},querySelectorAll(selector){return selector==='[data-standings-shortcut]'?allButtons:[];},addEventListener(name,listener){(this.listeners[name]??=[]).push(listener);}};
 doc.body=doc.createElement('body');
 function select(id,values,value){const node=doc.createElement('select');node.id=id;for(const text of values){const option=doc.createElement('option');option.value=text;option.setAttribute('value',text);option.textContent=text;node.append(option);}node.value=value;ids.set(id,node);return node;}
 select('competition',['brasileirao','premier-league'],'premier-league');select('season',['2025','2026','2027'],'2025');select('standings-season',['2025','2026','2027'],'2025');
 select('competition-area',['','Brasil','América do Sul','Europa','Mundo'],'Europa');select('competition-region',['',...Object.keys(BRAZIL_REGIONS)],'');select('competition-state',[''],'');select('competition-city',[''],'');
 select('standings-view',['real','projection','comparison','confrontation'],'real');select('comparison-person',['carlinhos','tiba'],'carlinhos');select('round',['37','38'],'38');
 for(let group=0;group<2;group++)for(const value of ['real','carlinhos','tiba']){const button=doc.createElement('button');button.dataset.standingsShortcut=value;allButtons.push(button);}
 const storage=new Map([['catimba:v2','saved-private-predictions'],['catimba','old-data'],['catimba:backup:before','backup']]);const originalStorage=JSON.stringify([...storage]);
 const localStorage={getItem:key=>storage.get(key)??null,setItem(){throw Error('Shortcuts must not write storage');},removeItem(){throw Error('Shortcuts must not remove storage');}};
 const calls={selection:0,table:0,refresh:0,exit:0,active:[]};
 const location={href:'https://camjr1985.github.io/catimba/'};
 const routingView={location,history:{replaceState(_state,_title,url){location.href=new URL(url).href;},pushState(_state,_title,url){location.href=new URL(url).href;}},addEventListener(){}};
 // Keep the legacy navigation fixture explicit, but execute the actual new
 // selection observer and data-source helpers rather than swallowing calls.
 const context=vm.createContext({publicSharedOnly:false,sharedPolicy:null,sharedSelectionRevision:0,sharedSelectionFingerprint:'',sharedSelectionListeners:new Set(),document:doc,console,Intl,URL,localStorage,COMPETITIONS,COMPETITION_BY_ID,STATE_NAMES,STATE_REGIONS,knownFootballCities,competitionSeasonLabel,projectStandings,projectZones,createClubNewsButton,resolveTeamRegion,resolveTeamUF,resolveTeamCity,getNewsClub,findNewsClub,BRAZIL_REGIONS,
  siteSection:'tables',siteNavigation:null,tableMatchdayController:null,selectedClubContext:null,location,history:routingView.history,navigateArea:section=>navigateArea(section,{view:routingView}),
  brazilChampion:()=>null,confirmedBrazilDestinations:()=>({}),standingsRenderPending:false,
  centralNavigation:{setActive:key=>calls.active.push(key),refresh(){}},broadcastController:{exit(){calls.exit++;}},
  setRecordingMode(active){doc.body.classList.toggle('is-recording-mode',active);},
  renderRounds(){},renderGames(){},renderTitlePicks(){},renderBoardResults(){},renderSavedHistory(){},refreshOfficialResults(){},hasUnloadedSavedFixtures:()=>false,
  refreshStandings(){calls.refresh++;},ensureCalendar(){throw Error('Existing BR fixtures must not require a calendar');}});
 Object.assign(context,await import('./standings-details.js'));
 const functions=[...['canonicalSharedFixtures','sharedSelection','notifySharedSelection','predictionParticipants','confirmedPredictionSource'].map(sharedFunction),one('element'),between('renderStandings','refreshStandings'),between('navigateCentral','syncPredictionShortcuts'),between('syncPredictionShortcuts','hasUnloadedSavedFixtures'),between('changeCurrentSelection','syncSeasonLabels'),between('syncSeasonLabels','configureCompetitions'),between('configureCompetitions','applyRegionalTableFilter'),app.match(/^function applyRegionalTableFilter\([^\n]*[\s\S]*?\r?\n\}/m)[0]].join('\n');
 vm.runInContext((prefix+'\n'+functions).replace(/^export /gm,'')+'\nglobalThis.qa={fixtures,blankState,navigateCentral,syncPredictionShortcuts,renderStandings};',context);
 const qa=context.qa,state=JSON.parse(JSON.stringify(qa.blankState())),fixture=qa.fixtures.find(game=>game.round==='38'&&game.home==='Flamengo');
 const originalState=JSON.stringify(state);context.state=deepFreeze(state);context.officialResults={};context.latestStandingsTables=[];
 qa.navigateCentral('brasileirao-carlinhos');
 assert.equal(doc.getElementById('competition').value,'brasileirao');assert.equal(doc.getElementById('season').value,'2026');assert.equal(doc.getElementById('standings-season').value,'2026');
 assert.equal(doc.getElementById('competition-area').value,'Brasil');assert.equal(doc.getElementById('competition').options.length,COMPETITIONS.filter(competition=>competition.region==='Brasil').length);
 for(const id of ['brasileirao-b','brasileirao-c','brasileirao-d','paulista-a2','paulista-a3','paulista-a4'])assert.ok(doc.getElementById('competition').options.some(option=>option.value===id));
 assert.equal(doc.getElementById('standings-view').value,'projection');assert.equal(doc.getElementById('comparison-person').value,'carlinhos');assert.equal(calls.refresh,1);assert.equal(doc.getElementById('standings-switcher').scrolled,true);
 assert.ok(allButtons.filter(b=>b.dataset.standingsShortcut==='carlinhos').every(b=>b.getAttribute('aria-pressed')==='true'));
 assert.ok(allButtons.filter(b=>b.dataset.standingsShortcut!=='carlinhos').every(b=>b.getAttribute('aria-pressed')==='false'));
 qa.navigateCentral('brasileirao-tiba');assert.equal(doc.getElementById('comparison-person').value,'tiba');assert.equal(doc.getElementById('standings-view').value,'projection');assert.equal(calls.refresh,2);
 qa.navigateCentral('brasileirao-real');assert.equal(doc.getElementById('standings-view').value,'real');assert.ok(allButtons.filter(b=>b.dataset.standingsShortcut==='real').every(b=>b.getAttribute('aria-pressed')==='true'));
 assert.equal(JSON.stringify(state),originalState);assert.equal(JSON.stringify([...storage]),originalStorage);
 console.log('OK each shortcut restores BR 2026 and the correct participant/view from another championship, synchronizes both groups and leaves private storage untouched');

 const makeEntry=(teamName,rank,points,played)=>({team:{displayName:teamName},stats:Object.entries({rank,points,gamesPlayed:played,wins:rank===1?24:5,ties:9,losses:rank===1?4:23,pointDifferential:rank===1?43:-37,pointsFor:rank===1?76:20,pointsAgainst:rank===1?33:57}).map(([name,value])=>({name,value}))});
 const tables=[{entries:[makeEntry('Flamengo',1,81,37),makeEntry('Chapecoense',2,24,37)]}];context.latestStandingsTables=tables;
 qa.navigateCentral('brasileirao-carlinhos');
 assert.match(doc.getElementById('standings-title').textContent,/Tabela dos palpites · Carlinhos · 2026/);assert.equal(doc.getElementById('comparison-person-label').hidden,false);
 assert.match(doc.getElementById('standings').textContent,/Nenhum placar completo de Carlinhos foi encontrado/);assert.match(doc.getElementById('standings').textContent,/permanecem iguais aos da tabela real/);
 assert.equal(JSON.stringify(state),originalState);assert.equal(JSON.stringify([...storage]),originalStorage);
 console.log('OK an empty participant scenario is labelled explicitly and does not masquerade as recovered historical predictions');

 const saved=JSON.parse(JSON.stringify(state));saved.predictions[fixture.id]={carlinhos:[0,0],tiba:[2,0]};const originalSaved=JSON.stringify(saved);context.state=deepFreeze(saved);context.officialResults={[fixture.id]:{state:'pre',completed:false}};
 qa.navigateCentral('brasileirao-carlinhos');const carlinhosText=doc.getElementById('standings').textContent;
 assert.doesNotMatch(carlinhosText,/Nenhum placar completo/);assert.match(doc.getElementById('comparison-status').textContent,/1 palpite aplicado/);
 qa.navigateCentral('brasileirao-tiba');const tibaText=doc.getElementById('standings').textContent;
 assert.match(doc.getElementById('standings-title').textContent,/Tabela dos palpites · Tiba/);assert.notEqual(carlinhosText,tibaText);
 qa.navigateCentral('brasileirao-real');assert.match(doc.getElementById('standings-title').textContent,/Classificação real/);assert.equal(doc.getElementById('comparison-person-label').hidden,true);assert.equal(doc.getElementById('comparison-status').hidden,true);
 const tableHeaders=()=>descendants(doc.getElementById('standings')).filter(node=>node.tagName==='TH'&&node.scope==='col').map(node=>node.className);
 assert.deepEqual(tableHeaders(),['standings-rank','standings-team','standings-stat standings-points',...Array(5).fill('standings-stat'),'standings-status'],'Fixed table layout needs column widths on the first row, not only body cells');
 assert.equal(JSON.stringify(saved),originalSaved);assert.equal(JSON.stringify([...storage]),originalStorage);
 console.log('OK saved Carlinhos/Tiba scores produce distinct scenarios and the real table remains separate without mutating predictions');

 doc.getElementById('standings-view').value='comparison';qa.syncPredictionShortcuts();qa.renderStandings(tables);assert.ok(allButtons.every(button=>button.getAttribute('aria-pressed')==='false'));
 assert.deepEqual(tableHeaders(),['standings-team','standings-rank','standings-stat','standings-stat standings-points','standings-stat standings-points','standings-stat','standings-status','standings-status'],'Comparison defines its distinct first-row widths without changing the saved values');
 doc.getElementById('competition-area').value='Europa';vm.runInContext('configureCompetitions()',context);doc.getElementById('competition').value='premier-league';qa.syncPredictionShortcuts();assert.equal(doc.getElementById('standings-switcher').hidden,true);assert.ok(allButtons.every(button=>button.getAttribute('aria-pressed')==='false'));
 qa.navigateCentral('history');assert.equal(doc.getElementById('saved-history-title').scrolled,true);assert.equal(doc.getElementById('prediction-history-details').open,true);assert.equal(doc.getElementById('competition').value,'brasileirao');assert.equal(doc.getElementById('standings-view').value,'confrontation');assert.equal(new URL(location.href).searchParams.get('secao'),'picks');
 assert.equal(JSON.stringify(saved),originalSaved);assert.equal(JSON.stringify([...storage]),originalStorage);
 console.log('OK unrelated championships clear shortcut states and the history route opens saved Brasileirão records in the Palpites area without altering any scores');

 const filters=doc.createElement('div');for(const id of ['competition','season','round'])filters.append(doc.getElementById(id));const container=doc.createElement('div'),requests=[];
 mountCentralNavigation({container,filters,onNavigate:(key,selection)=>requests.push({key,selection})});
 const navigationButtons=descendants(container).filter(node=>node.tagName==='BUTTON');
 for(const key of ['real','carlinhos','tiba'])navigationButtons.find(node=>node.dataset.standingsShortcut===key).listeners.click();
 navigationButtons.find(node=>node.textContent==='Ver palpites guardados').listeners.click();
 assert.deepEqual(requests.map(item=>item.key),['brasileirao-real','brasileirao-carlinhos','brasileirao-tiba','history']);assert.equal(filters,descendants(container).find(node=>node===filters));
 assert.equal(JSON.stringify(saved),originalSaved);assert.equal(JSON.stringify([...storage]),originalStorage);
 console.log('OK the actual Central buttons dispatch each dedicated action and reuse existing filters without writing saved records');
})().catch(error=>{console.error(error);process.exitCode=1;});
