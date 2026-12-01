const assert=require('node:assert/strict');
(async()=>{
 const {presentSharedPicks}=await import('./shared-picks-presenter.js');
 const match='brasileirao:2026:cbf:901001',other='brasileirao:2026:cbf:901002';
 const base=()=>{
  const auth={state:'verified',identity:{uid:'google-carlinhos',participantId:'carlinhos'},sessionId:'auth-1',serverVerified:true,email:'own@example.test'};
  const selection={id:'brasileirao:2026:38',token:'auth-1/selection-1',roomId:'brasileirao-2026',competition:'brasileirao',season:'2026',round:'38',label:'38ª rodada',matchIds:[match],provisioned:true};
  const core={roomId:selection.roomId,identity:{...auth.identity},hasServerSnapshot:true,connection:'online',saveStatus:'draft',draftPersistence:'persisted',predictions:{[match]:{carlinhos:[1,1],tiba:[0,2]}},drafts:[{matchId:match,generation:1,score:[0,0],conflict:null}],pending:null};
  const operation={scope:{...selection,participantId:'carlinhos',uid:auth.identity.uid},scopeToken:selection.token,operationId:1,kind:'round',phase:'idle',settled:false,busy:false,coreSaveStatus:'draft',canSaySavedOnline:false,canSave:true,canRetry:false,canRecoverPending:false,capturedCount:1,confirmedCount:0,remainingCount:1};
  return{auth,selection,core,operation};
 };
 let tests=0;
 function check(name,run){run();tests++;console.log('PASS '+name);}
 check('drafts never enter the confirmed table; zero is retained',()=>{
  const input=base(),view=presentSharedPicks(input);assert.deepEqual(view.confirmedPredictions[match],{carlinhos:[1,1],tiba:[0,2]});assert.deepEqual(view.ownDrafts[0].score,[0,0]);assert.equal(view.model.sync.pendingVisible,1);assert.equal(view.canEdit,true);assert.equal(view.canSave,true);
  view.confirmedPredictions[match].carlinhos[0]=99;view.ownDrafts[0].score[0]=99;assert.equal(input.core.predictions[match].carlinhos[0],1);assert.equal(input.core.drafts[0].score[0],0);
 });
 check('signed-out, checking, error and unassigned hide all prior private context',()=>{
  for(const state of ['signed-out','checking','error','unassigned']){const input=base();input.auth.state=state;const view=presentSharedPicks(input);assert.equal(view.model.sync,null);assert.deepEqual(view.ownDrafts,[]);assert.deepEqual(view.confirmedPredictions,{});assert.equal(view.canEdit,false);assert.equal(view.model.account.email,undefined);}
 });
 check('a different UID cannot inherit even the same participant private bucket',()=>{const input=base();input.auth.identity.uid='different-google-account';assert.equal(presentSharedPicks(input).model.sync,null);});
 check('verified role requires a server binding and a fresh session epoch',()=>{
  for(const change of [i=>i.auth.serverVerified=false,i=>i.auth.sessionId='',i=>i.auth.identity.participantId='guest']){const input=base();change(input);const view=presentSharedPicks(input);assert.equal(view.model.account.state,'checking');assert.equal(view.model.sync,null);}
 });
 check('public snapshots remain readonly and do not synthesize private drafts',()=>{const input=base();input.auth.state='signed-out';input.core.identity=null;input.core.drafts=[];const view=presentSharedPicks(input);assert.deepEqual(view.confirmedPredictions[match].tiba,[0,2]);assert.equal(view.canEdit,false);assert.equal(view.model.sync,null);});
 check('unsupported competitions, rooms and duplicate catalog IDs cannot enable editing',()=>{
  for(const change of [i=>i.selection.competition='champions-league',i=>i.selection.season='2027',i=>i.selection.provisioned=false,i=>i.selection.roomId='other-room',i=>i.selection.matchIds=[match,match]]){const input=base();change(input);assert.equal(presentSharedPicks(input).canEdit,false);}
 });
 check('unprovisioned and empty rounds explicitly report availability without pretending account loading',()=>{for(const change of [i=>i.selection.provisioned=false,i=>i.selection.matchIds=[]]){const input=base();change(input);const view=presentSharedPicks(input);assert.equal(view.model.account.state,'verified');assert.equal(view.model.round.provisioned,false);assert.equal(view.model.sync,null);assert.equal(view.canEdit,false);assert.equal(view.canSave,false);}});
 check('a current completed ACK group plus core saved authorizes confirmed presentation',()=>{
  const input=base();input.core.drafts=[];input.core.saveStatus='saved';Object.assign(input.operation,{phase:'complete',settled:true,coreSaveStatus:'saved',canSaySavedOnline:true,confirmedCount:1,remainingCount:0});
  const view=presentSharedPicks(input);assert.equal(view.model.sync.phase,'confirmed');assert.equal(view.model.sync.ack.serverConfirmed,true);assert.equal(view.model.sync.ack.draftRevision,view.model.sync.draftRevision);
 });
 check('old scope, incomplete ACK, new draft, offline or unloaded baseline never earns confirmed',()=>{
  for(const change of [i=>i.operation.scopeToken='old-epoch',i=>i.operation.scope.uid='other-uid',i=>i.operation.confirmedCount=0,i=>i.operation.settled=false,i=>i.operation.canSaySavedOnline=false,i=>i.core.connection='error',i=>i.core.hasServerSnapshot=false,i=>i.core.drafts=[{matchId:match,generation:2,score:[2,0]}],i=>i.core.saveStatus='draft']){
   const input=base();input.core.drafts=[];input.core.saveStatus='saved';Object.assign(input.operation,{phase:'complete',settled:true,coreSaveStatus:'saved',canSaySavedOnline:true,confirmedCount:1,remainingCount:0});change(input);const view=presentSharedPicks(input);assert.notEqual(view.model.sync.phase,'confirmed');assert.equal(view.model.sync.ack,null);
  }
 });
 check('outside drafts remain visible as other pending and block generic success',()=>{const input=base();input.core.drafts.push({matchId:other,generation:1,score:[3,2]});const view=presentSharedPicks(input);assert.equal(view.model.sync.pendingOther,1);assert.equal(view.model.sync.pendingVisible,1);});
 check('a conflict only outside the round does not block saving this safe selection',()=>{const input=base();input.core.saveStatus='conflict';input.core.drafts.push({matchId:other,generation:1,score:[3,2],conflict:{remote:{revision:2,score:[1,1]}}});const view=presentSharedPicks(input);assert.equal(view.model.sync.phase,'pending');assert.equal(view.model.sync.coreSaveStatus,'conflict');assert.equal(view.model.sync.canSaveCurrentRound,true);assert.equal(view.model.sync.pendingOther,1);});
 check('baseline loading disables save and fixing partial scores removes stale validation error',()=>{const input=base();input.core.hasServerSnapshot=false;assert.equal(presentSharedPicks(input).model.sync.canSaveCurrentRound,false);input.core.hasServerSnapshot=true;input.core.drafts[0].score=[0,null];Object.assign(input.operation,{phase:'blocked',code:'incomplete-score',settled:true});assert.equal(presentSharedPicks(input).model.sync.phase,'error');input.core.drafts[0].score=[0,0];assert.equal(presentSharedPicks(input).model.sync.phase,'pending');});
 check('a new visible draft clears a stale nothing-to-save error',()=>{const input=base();input.core.drafts=[];Object.assign(input.operation,{phase:'blocked',code:'nothing-to-save',settled:true});assert.equal(presentSharedPicks(input).model.sync.phase,'error');input.core.drafts=[{matchId:match,generation:2,score:[1,0]}];assert.equal(presentSharedPicks(input).model.sync.phase,'pending');});
 check('pending outside the round asks explicit navigation and disables current retry/save',()=>{
  const input=base();input.core.pending={mutationId:'old-envelope',matchIds:[other],inFlight:false};input.describePendingRound=()=>'37ª rodada';Object.assign(input.operation,{canRetry:true,canRecoverPending:true});const view=presentSharedPicks(input);assert.equal(view.model.sync.pendingOutsideRound,true);assert.equal(view.model.sync.pendingRoundLabel,'37ª rodada');assert.equal(view.canSave,false);assert.equal(view.canRetry,false);assert.equal(view.canRecoverPending,false);
 });
 check('retry requires a real pending envelope, a server baseline and the current operation',()=>{const input=base();input.operation.canRetry=true;assert.equal(presentSharedPicks(input).model.sync.canRetryCurrentRound,false);input.core.pending={mutationId:'pending-1',matchIds:[match],inFlight:false};assert.equal(presentSharedPicks(input).model.sync.canRetryCurrentRound,true);input.core.hasServerSnapshot=false;assert.equal(presentSharedPicks(input).model.sync.canRetryCurrentRound,false);});
 check('recovery never invents the previous group progress or success ACK',()=>{const input=base();input.core.drafts=[];input.core.saveStatus='saved';Object.assign(input.operation,{kind:'recovery',phase:'recovered',settled:true,coreSaveStatus:'saved',canSaySavedOnline:true});const view=presentSharedPicks(input);assert.equal(view.model.sync.phase,'recovered');assert.equal(view.model.sync.progress,null);assert.equal(view.model.sync.ack,null);});
 check('conflicts carry only the own visible identity/session/round and real zero scores',()=>{const input=base();input.core.drafts[0].conflict={remote:{revision:3,score:[0,2]}};input.describeMatch=()=>'<b>Mandante × visitante</b>';const c=presentSharedPicks(input).model.sync.conflicts[0];assert.equal(c.identityId,'carlinhos');assert.equal(c.roundId,input.selection.id);assert.deepEqual(c.local,[0,0]);assert.deepEqual(c.saved,[0,2]);assert.equal(c.label,'<b>Mandante × visitante</b>');});
 check('draft durability is never inferred from memory or a failed write',()=>{for(const persistence of ['memory-only','failed']){const input=base();input.core.draftPersistence=persistence;assert.equal(presentSharedPicks(input).model.sync.localPersisted,false);}});
 console.log(`${tests}/${tests} presenter scenarios passed. No backend, browser or production source changed.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
