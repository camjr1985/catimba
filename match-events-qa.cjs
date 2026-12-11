const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const clone = value => JSON.parse(JSON.stringify(value));
const tick = () => new Promise(resolve => setImmediate(resolve));
const tests = [];
const test = (label,run) => tests.push([label,run]);
const fixture = {id:'copa-brasil:2026:espn:401913106',eventId:'401913106',competition:'copa-brasil',season:'2026',kickoff:'2026-12-06T19:00:00Z',home:'Grêmio',away:'Palmeiras',homeTeam:{id:'6273'},awayTeam:{id:'2029'}};
const payload = JSON.parse(fs.readFileSync(path.join(__dirname,'qa/fixtures/espn-match-events-401913106.json'),'utf8'));
const cache = new Map();
globalThis.localStorage = {getItem:key=>cache.get(key)||null,setItem:(key,value)=>cache.set(key,value)};

// Reuse the shipped, interaction-capable DOM fixture rather than a second renderer implementation.
const domSource = fs.readFileSync(path.join(__dirname,'match-pitches-layout-qa.cjs'),'utf8');
const domClass = domSource.slice(domSource.indexOf('class Element {'),domSource.indexOf('\nconst copy ='));
function documentFixture() {
  const context = vm.createContext({console,Intl,URL,Map,Set,performance:{now:()=>1000}});
  vm.runInContext(domClass+'\nglobalThis.Element=Element;',context);
  const document = {nodes:[],activeElement:null,fullscreenElement:null,fieldWidth:1000,visibilityState:'visible',listeners:new Map(),
    createElement(tag){return new context.Element(tag,this);},createTextNode(text){const node=this.createElement('#text');node.textContent=text;return node;},
    addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);},
    removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);},dispatch(type){for(const fn of this.listeners.get(type)||[])fn({target:this});},exitFullscreen(){this.fullscreenElement=null;return Promise.resolve();}};
  document.root=document.createElement('main');
  const frames=new Map();let sequence=0;
  Object.assign(context,{document,requestAnimationFrame(fn){const id=++sequence;frames.set(id,fn);return id;},cancelAnimationFrame(id){frames.delete(id);}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'match-pitches.js'),'utf8').replace(/export function /g,'function ')+'\nglobalThis.exports={mountMatchPitches,mountMatchEvents};',context);
  return {document,context,frames,...context.exports};
}
function pitchHarness(teams,state,opts={}) {
  const doc=documentFixture(),view=doc.mountMatchPitches(doc.document.root,teams,{layoutOnly:true,eventId:fixture.eventId,matchState:state,...opts});
  const item=(index=0,side=0)=>view.querySelector(`[data-team-index="${side}"][data-player-index="${index}"]`);
  return {...doc,view,item,button:(index=0,side=0)=>item(index,side)?.querySelector('button')};
}

(async()=>{
  const {fetchLiveMatch}=await import(pathToFileURL(path.join(__dirname,'live-match-data.js')).href);
  const data=await import(pathToFileURL(path.join(__dirname,'table-matchday-data.js')).href);
  const {competitionParticipantDisplay}=await import(pathToFileURL(path.join(__dirname,'competition-config.js')).href);
  let fetchCalls=0,supplied=clone(payload);
  globalThis.fetch=async()=>{fetchCalls++;return{ok:true,json:async()=>clone(supplied)}};
  const normalized=await fetchLiveMatch(fixture,{force:true}),state=data.selectMatchState(fixture,normalized);
  const teams=data.selectMatchLineups(fixture,normalized,null,'2026-12-06').map((team,index)=>({...team,espnId:index===0?'6273':'2029'}));

  test('real ESPN response keeps all20typed events and legacy latest8',()=>{
    assert.equal(normalized.matchEvents.length,20);assert.equal(normalized.events.length,8);assert.equal(normalized.eventsComplete,true);
    for(const id of ['56174149','56174561','56177435'])assert.ok(normalized.matchEvents.some(row=>row.id===id));
    assert.ok(!normalized.events.some(row=>row.id==='56174149'));
    assert.equal(normalized.matchEvents.filter(row=>row.scoring).length,3);
  });
  test('event participants match own team roster by numeric ID',()=>{
    for(const event of normalized.matchEvents){assert.ok(['6273','2029'].includes(event.teamId));for(const person of event.participants){assert.match(person.id,/^\d+$/);assert.equal(person.rosterMatched,true);assert.ok(normalized.lineups[event.teamId==='6273'?'home':'away'].players.some(row=>row.id===person.id));}}
    const sub=normalized.matchEvents.find(row=>row.type==='substitution');assert.equal(sub.participants.length,2);
    const incoming=sub.participants.find(p=>p.role==='in'),outgoing=sub.participants.find(p=>p.role==='out');assert.ok(incoming&&outgoing);
    const roster=normalized.lineups[sub.teamId==='6273'?'home':'away'].players;assert.equal(roster.find(p=>p.id===incoming.id).subbedIn,true);assert.equal(roster.find(p=>p.id===outgoing.id).subbedOut,true);assert.equal(incoming.replacesId,outgoing.id);assert.match(sub.text,/Entra #.*Gustavo Martins · sai #.*Wálter Kannemann/);
  });
  test('real stats preserve yellow6 red2 fouls7/18 with no guessed zeros',()=>{
    for(const [key,home,away] of [['yellowCards',2,4],['redCards',1,1],['foulsCommitted',7,18]]){const row=state.stats.find(stat=>stat.key===key);assert.equal(row.home,home);assert.equal(row.away,away);}
    const pre=clone(normalized);pre.state='pre';const upcoming=data.selectMatchState(fixture,pre);assert.equal(upcoming.home.score,null);assert.ok(upcoming.stats.every(row=>row.home===null&&row.away===null));assert.equal(upcoming.events.length,0);
  });
  test('state rejects wrong fixture event instant season sides and homeAway',()=>{
    for(const patch of [{eventId:'0'},{season:'2025'},{homeTeamId:'2029'},{awayTeamId:'6273'},{kickoff:'2026-12-06T20:00:00Z'},{homeAwayValid:false}]){const bad=clone(normalized);Object.assign(bad.sourceIdentity,patch);assert.equal(data.selectMatchState(fixture,bad),null);}
    assert.equal(data.selectMatchState({...fixture,id:'another-event'},normalized),null);
    const stale=clone(normalized);stale.stale=true;assert.equal(data.selectMatchState(fixture,stale).stale,true);
  });
  test('timeline shows early goals and all named substitutions with source status',()=>{
    const h=documentFixture(),panel=h.mountMatchEvents(h.document.root,{fixture});assert.equal(panel.update(state),true);
    const text=h.document.root.textContent;assert.match(text,/José Manuel López/);assert.match(text,/Jhon Arias/);assert.match(text,/Wallace/);assert.match(text,/Substituição/);assert.match(text,/Wálter Kannemann/);assert.match(text,/Grêmio 1 × 2 Palmeiras/);assert.match(text,/Lances informados \(20\)/);
    assert.equal(h.document.root.querySelectorAll('li').length,20);assert.equal(h.document.root.querySelector('a').href,normalized.sourceUrl);panel.destroy();assert.equal(h.document.root.children.length,0);
  });
  test('match status works without any roster; missing stats use dash',()=>{
    const sparse=clone(normalized);sparse.lineups={home:null,away:null};sparse.stats=sparse.stats.map(stat=>({...stat,home:null,away:null}));const h=documentFixture(),panel=h.mountMatchEvents(h.document.root,{fixture});panel.update(data.selectMatchState(fixture,sparse));
    assert.match(h.document.root.textContent,/Grêmio 1 × 2 Palmeiras/);assert.ok(h.document.root.querySelectorAll('td').every(cell=>cell.textContent==='—'));panel.destroy();
  });
  test('badges use roster ID and show goals/cards only on confirmed XI',()=>{
    const h=pitchHarness(teams,state),index=teams[1].players.findIndex(row=>row.id==='311743');assert.ok(index>=0);assert.match(h.button(index,1).textContent,/G 1/);assert.match(h.button(index,1).getAttribute('aria-label'),/Gols: 1/);
    const yellow=teams[0].players.findIndex(row=>row.id==='146109');assert.match(h.button(yellow,0).textContent,/CA 1/);assert.match(h.button(yellow,0).textContent,/CV 1/);h.button(yellow,0).fire('click',{detail:0});assert.match(h.view.textContent,/Faltas cometidas:/);assert.match(h.view.textContent,/Fora do campo segundo a fonte/);
    assert.match(h.view.textContent,/G = gols; CA = cartão amarelo/);h.view.destroy();
    for(const patch of [ts=>ts.forEach(row=>row.status='probable'),ts=>ts[1].espnId='999',ts=>ts[1].players[index].id='999']){const changed=clone(teams);patch(changed);const p=pitchHarness(changed,state);assert.equal(p.button(index,1).querySelector('.match-pitches__live-badges').textContent,'');p.view.destroy();}
  });
  test('live updates retain focused player node and local layout payload excludes stats',async()=>{
    const saved=[],before=clone(teams),h=pitchHarness(teams,state,{onLayoutSave(...args){saved.push(clone(args));return true;}});
    h.button().fire('keydown',{key:'ArrowRight'});await tick();const button=h.button(),item=h.item(),x=item.style.getPropertyValue('--player-x');button.focus();
    const next=clone(state);next.players.home[0].stats.find(row=>row.key==='yellowCards').value=1;assert.equal(h.view.updateMatchState(next),true);
    assert.equal(h.button(),button);assert.equal(h.document.activeElement,button);assert.equal(h.item().style.getPropertyValue('--player-x'),x);assert.match(button.textContent,/CA 1/);assert.equal(saved.length,1);
    assert.ok(saved[0][1].players.every(row=>!('stats'in row)&&!('id'in row)));assert.deepEqual(teams,before);h.view.destroy();
  });
  test('stale or foreign-event state cannot leave confident player badges',()=>{
    const h=pitchHarness(teams,state);const stale={...state,stale:true};h.view.updateMatchState(stale);assert.ok(h.view.querySelectorAll('.match-pitches__live-badges').every(node=>node.hidden));
    assert.equal(h.view.updateMatchState({...state,eventId:'999'}),false);assert.ok(h.view.querySelectorAll('.match-pitches__live-badges').every(node=>node.hidden));h.view.destroy();
  });
  test('timeline refresh retains disclosure and keyboard focus; stale date is explicit',()=>{
    const h=documentFixture(),panel=h.mountMatchEvents(h.document.root,{fixture});panel.update({...state,fetchedAt:'2026-12-06T22:15:00Z'});const disclosure=h.document.root.querySelectorAll('details')[1],summary=disclosure.querySelector('summary');disclosure.open=true;summary.focus();
    panel.update({...state,stale:true,fetchedAt:'2026-12-06T22:15:00Z'});assert.equal(disclosure.open,true);assert.equal(h.document.activeElement,summary);assert.match(h.document.root.textContent,/Sem atualização: última consulta guardada/);assert.match(h.document.root.textContent,/06\/12\/2026, 19:15/);panel.destroy();
  });
  test('goal cancelled/review/non-scoring/shootout never becomes scored event',async()=>{
    supplied=clone(payload);supplied.keyEvents.push(...[
      {id:'cancelled',text:'Goal disallowed after VAR review',scoringPlay:true},
      {id:'not-scoring',text:'Goal',scoringPlay:false},
      {id:'review',text:'Goal under review',scoringPlay:true},
      {id:'shootout',text:'Goal',scoringPlay:true,shootout:true}
    ].map(row=>({type:{type:'goal'},team:{id:'6273'},participants:[],...row})));
    const result=await fetchLiveMatch({...fixture,id:fixture.id+':negative'},{force:true});assert.ok(result.matchEvents.every(row=>!['cancelled','not-scoring','review','shootout'].includes(row.id)));
  });
  test('own goal retains its distinct label; participant order does not invent roles',async()=>{
    supplied=clone(payload);supplied.keyEvents.push({id:'own',type:{type:'own-goal'},text:'Own goal',scoringPlay:true,team:{id:'6273'},clock:{displayValue:"90'+2'"},participants:[{athlete:{id:'146109',displayName:'Wálter Kannemann'}}]});
    const result=await fetchLiveMatch({...fixture,id:fixture.id+':own'},{force:true});const own=result.matchEvents.find(row=>row.id==='own');assert.equal(own.label,'Gol contra');assert.equal(own.type,'own-goal');assert.equal(own.scoring,true);
  });
  test('structured history has a bounded300event tail and explicit incompleteness',async()=>{
    supplied=clone(payload);supplied.keyEvents=Array.from({length:301},(_,i)=>({...clone(payload.keyEvents[0]),id:'event-'+i}));
    const result=await fetchLiveMatch({...fixture,id:fixture.id+':limit'},{force:true});assert.equal(result.matchEvents.length,300);assert.equal(result.eventsComplete,false);assert.equal(result.events.length,8);
  });
  test('source summary rejects same-name IDs or kickoff swapped inside same day',async()=>{
    for(const mutate of [p=>p.header.competitions[0].competitors[0].team.id='999',p=>p.header.competitions[0].date='2026-12-06T20:00Z']){supplied=clone(payload);mutate(supplied);const result=await fetchLiveMatch({...fixture,id:fixture.id+':wrong'+Math.random()},{force:true});assert.equal(result.state,'unavailable');}
  });

  // Controller tests are synthetic: only call routing/lifecycle, not a claim that this Copa fixture belongs to another competition.
  globalThis.document=documentFixture().document;
  globalThis.__matchdayDeps={fetchTVSchedule:async()=>{},tvBrazilDate:data.brazilDate,fetchLiveMatch:async()=>{},mountMatchPitches:()=>{},mountMatchEvents:()=>({update(){},destroy(){}}),competitionParticipantDisplay,...data};
  const panelSource=fs.readFileSync(path.join(__dirname,'table-matchday.js'),'utf8').replace(/^import .*;\r?\n/gm,'');
  const controller=await import('data:text/javascript;base64,'+Buffer.from('const {fetchTVSchedule,tvBrazilDate,fetchLiveMatch,mountMatchPitches,mountMatchEvents,loadProbableLineups,selectMatchLineups,selectMatchState,competitionParticipantDisplay,matchTimes,readLayout,saveLayout,brazilDate}=globalThis.__matchdayDeps;\n'+panelSource).toString('base64'));
  function controllerHarness(gamePatch={}) {
    const doc=documentFixture().document;globalThis.document=doc;const game={...clone(fixture),competition:'intercontinental',id:'intercontinental:2026:synthetic:401913106',...gamePatch};
    let agenda=0,details=0,probables=0,mounts=0,updates=0,interacting=false,options;
    const container=doc.createElement('div');doc.root.append(container);let current=clone(normalized);current.fixtureId=game.id;
    const api=controller.mountTableMatchday(container,{now:()=>Date.parse('2026-12-06T21:00Z'),fetchSchedule:async()=>{agenda++;return{competition:game.competition,date:'2026-12-06',games:[game]};},fetchMatch:async()=>{details++;return current;},loadProbables:async()=>{probables++;throw Error('Brasil loader must not run');},mountEvents:()=>({update(){},destroy(){}}),mountPitch:(host,teams,opts)=>{mounts++;options=opts;return{isInteracting:()=>interacting,updateMatchState(){updates++;},destroy(){}};}});
    const context={active:true,competition:'intercontinental',season:'2026',date:'2026-12-06'};
    return{doc,api,context,game,container,get counts(){return{agenda,details,probables,mounts,updates};},interact(value){interacting=value;options?.onInteractionChange(value);},changeState(){current=clone(current);current.stats[0].home++;}};
  }
  test('Intercontinental same-day active opens; Brasil probable loader never runs',async()=>{
    const h=controllerHarness();try{h.api.setContext(h.context);await tick();assert.equal(h.counts.agenda,1);assert.equal(h.counts.details,0);h.api.open();await tick();assert.equal(h.counts.details,1);assert.equal(h.counts.probables,0);assert.equal(h.counts.mounts,1);}finally{h.api.destroy();}
  });
  test('Copa do Brasil uses the real fixture and no Brasileirão probable request',async()=>{
    const h=controllerHarness({competition:'copa-brasil',id:fixture.id});try{h.context.competition='copa-brasil';h.api.setContext(h.context);await tick();h.api.open();await tick();assert.equal(h.counts.details,1);assert.equal(h.counts.probables,0);assert.equal(h.counts.mounts,1);}finally{h.api.destroy();}
  });
  test('Intercontinental TBD participant never fetches summary or mounts a campinho',async()=>{
    const h=controllerHarness({away:'TBD',awayTeam:{id:'0'}});try{h.api.setContext(h.context);await tick();h.api.open();await tick();assert.equal(h.counts.details,0);assert.equal(h.counts.probables,0);assert.equal(h.counts.mounts,0);assert.match(h.container.textContent,/Participantes a definir/);assert.doesNotMatch(h.container.textContent,/× TBD/);}finally{h.api.destroy();}
  });
  test('inactive and hidden contexts issue zero own summary requests',async()=>{
    for(const mode of ['inactive','hidden','wrong-season']){const h=controllerHarness();try{if(mode==='hidden')h.doc.visibilityState='hidden';h.api.setContext({...h.context,...(mode==='inactive'?{active:false}:mode==='wrong-season'?{season:'2025'}:{})});h.api.open();await tick();assert.equal(h.counts.details,0);assert.equal(h.counts.agenda,0);}finally{h.api.destroy();}}
  });
  test('stats-only update reuses pitch and waits until active drag is released',async()=>{
    const h=controllerHarness();try{h.api.setContext(h.context);await tick();h.api.open();await tick();const initial=h.counts.mounts;h.interact(true);h.changeState();await h.api.refresh({force:true});assert.equal(h.counts.mounts,initial);assert.equal(h.counts.updates,0);h.interact(false);await tick();assert.equal(h.counts.mounts,initial);assert.ok(h.counts.updates>=1);}finally{h.api.destroy();}
  });
  let passed=0;
  for(const [label,run] of tests){try{await run();passed++;console.log(`ok ${passed} - ${label}`);}catch(error){console.error(`FAIL ${label}: ${error.stack}`);process.exitCode=1;}}
  assert.ok(fetchCalls>=1);console.log(`${passed}/${tests.length} match events checks passed; all transport is fixture-based.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
