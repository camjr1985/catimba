const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('app.js','utf8');
const extract=name=>{const match=source.match(new RegExp('(?:async )?function '+name+'\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'));if(!match)throw Error('Missing '+name);return match[0];};
const helper=name=>{const single=source.match(new RegExp('^function '+name+'\\([^\\n]*\\}\\s*$','m'))?.[0],found=single||source.match(new RegExp('^function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'))?.[0];assert.ok(found,'Missing real shared dependency '+name);return found;};
const clone=value=>JSON.parse(JSON.stringify(value));
const empty=()=>({version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null});
const stores=new Map(),storage={get length(){return stores.size;},key:i=>[...stores.keys()][i]??null,getItem:key=>stores.get(key)??null,setItem:(key,value)=>stores.set(key,value),removeItem:key=>stores.delete(key)};
const valid=state=>state?.version===2&&Array.isArray(state.participants)&&state.predictions&&state.results;
(async()=>{
  const {createPredictionStorage}=await import('./prediction-storage.js');
  const {recoverMissing}=await import('./history-data.js');
  const fixtures=Array.from({length:20},(_,i)=>({id:`brasileirao:2026:cbf:${361+i}`,competition:'brasileirao',season:'2026',round:i<10?'37':'38'}));
  const old=empty();for(const game of fixtures)old.predictions[game.id]={carlinhos:[2,0],tiba:[1,1]};old.updatedAt=new Date(Date.now()-60000).toISOString();
  let release,readStarted=false;
  const replica={async read(){readStarted=true;return new Promise(resolve=>{release=()=>resolve({ok:true,records:[{id:'prior-copy',raw:JSON.stringify(old),savedAt:Date.now()-60000}]});});},async write(){return {ok:true};}};
  const controller=createPredictionStorage({storage,replica,validate:valid});
  const inputs=fixtures.flatMap(game=>['carlinhos','tiba'].flatMap(person=>[0,1].map(index=>({value:'',dataset:{matchId:game.id,participantId:person,scoreIndex:String(index)},classList:{contains:name=>name==='catimba-score-input'},closest:()=>null,parentNode:{children:[],append(node){this.children.push(node);}}}))));
  const scoreControls=new WeakMap(inputs.map(input=>[input,{setValue:value=>{input.value=value===null?'':String(value);}}]));
  const nodes=new Map();const node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false,querySelectorAll:()=>inputs});return nodes.get(id);};
  // This suite exercises legacy local persistence. Shared-only authoring is
  // covered separately by the real hooks/integrated-service contracts.
  const context={publicSharedOnly:false,sharedPolicy:null,sharedPolicyEpoch:0,sharedSelectionRevision:0,sharedComposing:new Set(),sharedReadouts:new WeakMap(),console,setTimeout,clearTimeout,Date,fixtures,state:empty(),predictionStorage:controller,historySources:[],historyWarnings:[],lastReplicaSavedAt:'',latestStandingsTables:[],officialViewsPending:false,pendingLiveMatch:null,standingsRenderPending:false,scorePreviewTimer:null,pendingRecoveredForms:false,scoreControls,
    document:{activeElement:inputs[0],querySelectorAll:()=>inputs,createElement(){return{attributes:{},setAttribute(name,value){this.attributes[name]=String(value);}};}},$:node,completePair:value=>Array.isArray(value)&&value.length===2&&value.every(Number.isInteger),validateState:valid,recoverMissing,sharedModeNotice(){},
    dateLabel:value=>value,syncLegacyFixture(){},renderSavedHistory(){},renderPitch(){},renderMatchPitches(){},renderTitlePicks(){},renderComparisonPeople(){},renderStandings(){},renderRanking(){},renderBoardResults(){},applyOfficialViews(){},applyLiveMatch(){},titlePicksView:{setScore(){}},
    renderGames(){for(const input of inputs){const pair=context.state.predictions[input.dataset.matchId]?.[input.dataset.participantId];input.value=pair?.[Number(input.dataset.scoreIndex)]??'';}}
  };
  // The actual patch is part of recovery/blur behavior; only its unrelated
  // mode-notice component is a no-op in this local-persistence fixture.
  vm.createContext(context);vm.runInContext(['sharedEditToken','displayedPredictionPair','confirmedPredictionSource','hasPublicPrediction','element','patchSharedPredictionInputs'].map(helper).join('\n')+'\n'+['persist','renderSaveSummary','restoreAdditionalPredictions','refreshScorePreviews'].map(extract).join('\n'),context);
  for(const input of inputs)input.dataset.sharedEditToken=vm.runInContext('sharedEditToken()',context);
  const hydration=vm.runInContext('restoreAdditionalPredictions()',context);
  await Promise.resolve();await Promise.resolve();assert.equal(readStarted,true);
  // The user begins typing before the asynchronous backup opens.
  context.state.predictions[fixtures[0].id]={carlinhos:[9,9]};inputs[0].value='9';inputs[1].value='9';assert.equal(vm.runInContext('persist()',context),true);
  release();await hydration;
  assert.equal(Object.keys(context.state.predictions).length,20);assert.deepEqual(clone(context.state.predictions[fixtures[0].id].carlinhos),[9,9]);
  context.document.activeElement=null;vm.runInContext('refreshScorePreviews()',context);await new Promise(resolve=>setTimeout(resolve,160));
  const wrong=inputs.filter(input=>String(input.value)!==String(context.state.predictions[input.dataset.matchId]?.[input.dataset.participantId]?.[Number(input.dataset.scoreIndex)]??''));
  assert.equal(wrong.length,0,'After IndexedDB recovery and score blur, recovered picks must also appear in the existing score inputs; otherwise the user sees blanks and may unknowingly overwrite them.');
  console.log('OK asynchronous recovery preserves a score being edited and mirrors all recovered fields after it leaves focus');
})().catch(error=>{console.error(error);process.exitCode=1;});
