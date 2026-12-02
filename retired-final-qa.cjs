const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const app=fs.readFileSync('app.js','utf8');
const prefix=app.replace(/^import .*;\r?\n/gm,'').split('let state=loadState();')[0];
const one=name=>app.match(new RegExp('^function '+name+'\\([^\\n]*$','m'))[0];
const between=(name,next)=>app.slice(app.indexOf('function '+name+'('),app.indexOf('function '+next+'('));
const sharedFunction=name=>{const single=app.match(new RegExp('^function '+name+'\\([^\\n]*\\}\\s*$','m'))?.[0],found=single||app.match(new RegExp('^function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'))?.[0];assert.ok(found,'Missing real shared dependency '+name);return found;};
function all(node){return [node,...node.children.flatMap(child=>typeof child==='string'?[]:all(child))];}
class Element {
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentNode=null;this.attributes=new Map();this.dataset={};this.listeners=new Map();this.value='';this.hidden=false;this.open=false;this.className='';this.ownText='';this.validity={valid:true};this.isConnected=true;this.selectionStart=this.selectionEnd=0;
  this.classList={add:name=>{const list=new Set(this.className.split(/\s+/).filter(Boolean));list.add(name);this.className=[...list].join(' ');},toggle:(name,enabled)=>{const list=new Set(this.className.split(/\s+/).filter(Boolean));if(enabled)list.add(name);else list.delete(name);this.className=[...list].join(' ');}};}
 set textContent(value){this.ownText=String(value);this.children=[];}
 get textContent(){return this.ownText+this.children.map(child=>typeof child==='string'?child:child.textContent).join('');}
 get options(){return this.children.filter(child=>child.tagName==='OPTION');}
 append(...children){for(const child of children){if(typeof child!=='string'){if(child.parentNode){const old=child.parentNode.children;old.splice(old.indexOf(child),1);}child.parentNode=this;}this.children.push(child);}}
 replaceChildren(...children){this.children.forEach(child=>{if(typeof child!=='string')child.parentNode=null;});this.children=[];this.ownText='';this.append(...children);}
 setAttribute(name,value){this.attributes.set(name,String(value));}
 getAttribute(name){return this.attributes.get(name)??null;}
 removeAttribute(name){this.attributes.delete(name);}
 addEventListener(name,handler){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(handler);}
 removeEventListener(name,handler){this.listeners.get(name)?.delete(handler);}
 setCustomValidity(value){this.validity={valid:!value};}
 setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
 select(){this.setSelectionRange(0,this.value.length);}
 insertAdjacentElement(position,node){assert.equal(position,'afterend');const index=this.parentNode.children.indexOf(this);this.parentNode.children.splice(index+1,0,node);node.parentNode=this.parentNode;}
 querySelectorAll(selector){if(selector==='input')return all(this).filter(node=>node.tagName==='INPUT');if(selector.startsWith('.'))return all(this).filter(node=>node.className.split(/\s+/).includes(selector.slice(1)));return [];}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
function visibleText(node){if(node.hidden)return '';const children=node.tagName==='DETAILS'&&!node.open?node.children.filter(child=>child.tagName==='SUMMARY'):node.children;return node.ownText+children.map(child=>typeof child==='string'?child:visibleText(child)).join('');}
const ids=new Map();
const doc={activeElement:null,createElement(tag){return new Element(tag,this);},createTextNode(text){return String(text);},getElementById(id){if(!ids.has(id)){const node=this.createElement('div');node.id=id;ids.set(id,node);}return ids.get(id);},querySelectorAll(selector){if(selector==='[data-official-match]')return [...ids.values()].flatMap(all).filter(node=>node.dataset?.officialMatch);return [];}};
const deepFreeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(deepFreeze);}return value;};

(async()=>{
 const {mountTitlePicks}=await import('./title-picks.js');
 const {automaticScore}=await import('./prediction-scoring.js');
 global.document=doc;
 const storage=new Map([['catimba:v2','historical-data'],['catimba','legacy-data'],['catimba:backup:original','original-backup']]);
 global.localStorage={getItem:key=>storage.get(key)??null,setItem:()=>{throw Error('Rendering must not write private storage.');},removeItem:()=>{throw Error('Rendering must not remove stored records.');}};
 const beforeStorage=JSON.stringify([...storage]);
 const scoreCalls=[];
 // This fixture deliberately tests the local retirement contract. Its scoreRow
 // double records calls; shared patching still executes the real loop, while
 // its separate mode notice is outside the retired-final component's scope.
 const context=vm.createContext({publicSharedOnly:false,sharedPolicy:null,sharedPolicyEpoch:0,sharedVisibleGamesFingerprint:'',sharedSelectionRevision:0,sharedSelectionFingerprint:'',sharedSelectionListeners:new Set(),document:doc,console,Intl,URL,automaticScore,mountTitlePicks,sharedModeNotice(){},
  renderRanking(){},refreshScorePreviews(){},persist(){throw Error('A read-only render must not persist.');},
  scoreRow(game,person){scoreCalls.push([game.id,person.id]);const field=doc.createElement('input');field.dataset.matchId=game.id;return field;},
  matchExplorer:null,titlePicksView:null,scoreControls:new WeakMap(),officialResults:{},lastReplicaSavedAt:''});
 const functions=[...['canonicalSharedFixtures','sharedSelection','notifySharedSelection','predictionParticipants','confirmedPredictionSource','publicVisibleFixtures','publicGamesFingerprint','patchSharedPredictionInputs','sharedEditToken'].map(sharedFunction),one('element'),one('currentFixtures'),one('dateLabel'),one('retiredPrediction'),app.match(/^function renderSaveSummary\([^\n]*[\s\S]*?\r?\n\}/m)[0],
  between('renderChampions','renderGames'),between('renderGames','renderPitch'),between('boardFinals','finalResultText'),
  between('finalResultText','renderTitlePicks'),between('renderTitlePicks','boardRoundFixtures'),between('renderOfficialBlocks','renderBoardResults')].join('\n');
 vm.runInContext(prefix+'\n'+functions+'\nglobalThis.qa={fixtures,blankState,retiredPrediction,renderChampions,renderGames,boardFinals,renderTitlePicks};',context);
 const qa=context.qa,lib=qa.fixtures.find(game=>game.competition==='libertadores'),cup=qa.fixtures.find(game=>game.competition==='copa-brasil');
 assert.equal(qa.retiredPrediction(lib),true);assert.equal(qa.retiredPrediction(cup),false);
 const future={...lib,id:'libertadores:2027:test:final',season:'2027',kickoff:'2027-11-27T17:00:00-03:00'};
 const semifinal={...lib,id:'libertadores:2026:test:semi',round:'semifinal'};
 qa.fixtures.push(future,semifinal);
 assert.equal(qa.retiredPrediction(future),false);assert.equal(qa.retiredPrediction(semifinal),false);
 assert.equal(qa.retiredPrediction({...lib,competition:'copa-brasil'}),false);
 console.log('OK retirement matches only Libertadores 2026 final; future seasons and other stages/cups stay open');

 const state=JSON.parse(JSON.stringify(qa.blankState()));
 state.champions={carlinhos:'Palmeiras',tiba:'Estudiantes'};
 state.tournamentChampions={'libertadores:2026':{carlinhos:'Palmeiras',tiba:'Estudiantes'},'copa-brasil:2026':{carlinhos:'Grêmio',tiba:'Palmeiras'}};
 state.predictions[lib.id]={carlinhos:[1,0],tiba:[0,2]};state.predictions[cup.id]={carlinhos:[2,1],tiba:[0,0]};
 state.predictions[future.id]={carlinhos:[2,0],tiba:[1,1]};state.results[lib.id]=[1,0];state.results[cup.id]=[3,1];
 const beforeState=JSON.stringify(state);context.state=deepFreeze(state);
 context.officialResults[lib.id]={completed:true,regulationConfirmed:true,regulationScore:[1,0],homeScore:1,awayScore:0,officialText:'Encerrado · Palmeiras 1 × 0 Estudiantes',winner:'Palmeiras',winnerText:'Campeão: Palmeiras',sourceUrl:'https://www.espn.com.br/futebol/partida/_/jogoId/401912519'};
 doc.getElementById('competition').value='libertadores';doc.getElementById('season').value='2026';doc.getElementById('round').value='final';doc.getElementById('standings-season').value='2026';doc.getElementById('search').value='';
 qa.renderGames();
 assert.match(doc.getElementById('prediction-save-detail').textContent,/Carlinhos: 0\/20 palpites completos/);assert.match(doc.getElementById('prediction-save-detail').textContent,/Tiba: 0\/20 palpites completos/);
 assert.equal(scoreCalls.length,0);assert.equal(doc.getElementById('games').querySelectorAll('input').length,0);
 assert.match(doc.getElementById('games').textContent,/Final encerrada/);assert.match(doc.getElementById('games').textContent,/Palmeiras 1 × 0 Estudiantes/);
 const gated=all(doc.getElementById('games')).find(node=>node.className==='retired-final-details');assert.ok(gated);assert.equal(gated.tagName,'DETAILS');assert.equal(gated.open,false);
 assert.doesNotMatch(visibleText(doc.getElementById('games')),/Palmeiras 1 × 0 Estudiantes/);
 gated.open=true;assert.match(visibleText(doc.getElementById('games')),/Palmeiras 1 × 0 Estudiantes/);gated.open=false;
 assert.equal(doc.getElementById('champion-section').hidden,true);assert.equal(doc.getElementById('champion-picks').children.length,0);
 assert.equal(JSON.stringify(state),beforeState);assert.equal(JSON.stringify([...storage]),beforeStorage);
 console.log('OK final match form has no score/champion inputs and its real result remains behind closed details');

 const finals=qa.boardFinals();const closed=finals.find(game=>game.id===lib.id),open=finals.find(game=>game.id===cup.id);
 assert.equal(closed.predictionClosed,true);assert.equal(open.predictionClosed,false);assert.equal(closed.completed,true);assert.equal(closed.predictions,state.predictions[lib.id]);
 qa.renderTitlePicks();
 const titleRoot=doc.getElementById('title-picks');let nodes=all(titleRoot),selects=nodes.filter(node=>node.tagName==='SELECT'),inputs=nodes.filter(node=>node.tagName==='INPUT');
 assert.ok(!selects.some(node=>node.dataset.competitionKey==='libertadores:2026'));
 assert.ok(selects.some(node=>node.dataset.competitionKey==='copa-brasil:2026'));
 assert.ok(!inputs.some(node=>node.dataset.fixtureId===lib.id));assert.equal(inputs.filter(node=>node.dataset.fixtureId===cup.id).length,4);
 const official=nodes.find(node=>node.className==='title-picks__official'&&node.dataset.fixtureId===lib.id);
 assert.equal(official,undefined);assert.doesNotMatch(titleRoot.textContent,/Resultado real · Libertadores/);assert.doesNotMatch(titleRoot.textContent,/Palmeiras 1 × 0 Estudiantes/);
 const cupOfficial=nodes.find(node=>node.className==='title-picks__official'&&node.dataset.fixtureId===cup.id);assert.ok(cupOfficial);
 assert.equal(context.titlePicksView.setScore('carlinhos',lib.id,0,9),false);assert.equal(context.titlePicksView.setPick('carlinhos','libertadores:2026','Estudiantes'),false);
 assert.equal(context.titlePicksView.setScore('carlinhos',cup.id,0,2),true);
 assert.equal(context.titlePicksView.updateOfficialResults([{...closed,officialText:'Resultado real mantido',winnerText:'Campeão: Palmeiras'}]),0);
 assert.equal(context.titlePicksView.updateOfficialResults([{...open,officialText:'Resultado da Copa do Brasil preservado'}]),1);
 assert.match(cupOfficial.textContent,/Resultado da Copa do Brasil preservado/);
 assert.equal(JSON.stringify(state),beforeState);assert.equal(JSON.stringify([...storage]),beforeStorage);
 console.log('OK title-picks omits Libertadores picks and result from the main screen, keeping Copa do Brasil picks/results');

 const finalPanel=doc.createElement('div');finalPanel.className='live-match';finalPanel.append(doc.createTextNode('Palmeiras 1 × 0 Estudiantes · estatísticas e campinho'));
 doc.getElementById('live-match-panel').append(finalPanel);doc.getElementById('final-preview').append(doc.createTextNode('Campinhos originais da final'));
 const archiveSource=app.slice(app.indexOf("const archive=element('details');"),app.indexOf('centralNavigation=mountCentralNavigation('));
 vm.runInContext(archiveSource+'\nglobalThis.qaArchive=archive;',context);
 const archive=context.qaArchive;assert.equal(archive.open,false);assert.ok(archive.children.includes(finalPanel));assert.ok(archive.children.includes(doc.getElementById('final-preview')));
 assert.doesNotMatch(visibleText(doc.getElementById('live-match-panel')),/Palmeiras 1 × 0 Estudiantes|Campinhos originais/);
 archive.open=true;assert.match(visibleText(doc.getElementById('live-match-panel')),/Palmeiras 1 × 0 Estudiantes/);assert.match(visibleText(doc.getElementById('live-match-panel')),/Campinhos originais/);archive.open=false;
 context.pendingLiveMatch=null;context.liveMatchView=null;context.centralNavigation={setFinalStatus(){}};
 vm.runInContext(between('applyLiveMatch','refreshLiveMatch').replace(/\basync\s*$/,'')+'\nglobalThis.qaApplyLiveMatch=applyLiveMatch;',context);
 context.qaApplyLiveMatch({completed:true,home:{name:'Palmeiras',score:1},away:{name:'Estudiantes',score:0}});
 assert.doesNotMatch(doc.getElementById('final-archive-summary').textContent,/1\s*[×x]\s*0|Palmeiras|Estudiantes/);
 assert.match(doc.getElementById('final-archive-summary').textContent,/ver detalhes/);
 assert.equal(JSON.stringify(state),beforeState);assert.equal(JSON.stringify([...storage]),beforeStorage);
 console.log('OK actual app archive moves the result and campinhos behind closed details, with no score in its summary');

 doc.getElementById('competition').value='copa-brasil';scoreCalls.length=0;qa.renderGames();assert.equal(scoreCalls.length,2);
 doc.getElementById('competition').value='libertadores';doc.getElementById('season').value='2027';doc.getElementById('standings-season').value='2027';scoreCalls.length=0;qa.renderGames();assert.equal(scoreCalls.length,2);
 qa.renderTitlePicks();nodes=all(titleRoot);
 assert.equal(nodes.filter(node=>node.tagName==='INPUT'&&node.dataset.fixtureId===future.id).length,4);
 assert.ok(nodes.some(node=>node.tagName==='SELECT'&&node.dataset.competitionKey==='libertadores:2027'));
 doc.getElementById('season').value='2026';doc.getElementById('round').value='semifinal';scoreCalls.length=0;qa.renderGames();assert.equal(scoreCalls.length,2);
 assert.equal(JSON.stringify(state),beforeState);assert.equal(JSON.stringify([...storage]),beforeStorage);
 console.log('OK Copa do Brasil, Libertadores 2027 and Libertadores non-final score forms remain available; no saved data/backups change');
})().catch(error=>{console.error(error);process.exitCode=1;});
