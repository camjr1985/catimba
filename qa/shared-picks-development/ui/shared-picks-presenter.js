/** Presentation adapter only. No Auth, SDK, storage, network or remote writes. */
const people=new Set(['carlinhos','tiba']);
const accountStates=new Set(['signed-out','authorizing','checking','error','unassigned','verified']);
const text=value=>typeof value==='string'?value:'';
const copy=value=>JSON.parse(JSON.stringify(value));
const ids=value=>Array.isArray(value)?value.filter(id=>typeof id==='string'):[];
const count=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const pair=value=>Array.isArray(value)&&value.length===2&&value.every(n=>n===null||Number.isInteger(n)&&n>=0&&n<=99);

/**
 * auth is normalized by the trusted session bridge, never by a participant picker.
 * selection is a catalogued round; provisioned means all its IDs are supported.
 * operation is the exact round-controller getView(), not a save() return value.
 */
export function presentSharedPicks({auth={},selection={},core={},operation={},actionId='',describeMatch,describePendingRound}={}){
 const matchIds=ids(selection.matchIds),unique=new Set(matchIds);
 const roundId=text(selection.id)||[selection.competition,selection.season,selection.round].map(text).join(':');
 const selectionValid=Boolean(text(selection.token)&&text(selection.roomId)&&matchIds.length&&unique.size===matchIds.length&&text(selection.competition)&&text(selection.season)&&text(selection.round));
 const supported=selectionValid&&selection.provisioned===true&&selection.competition==='brasileirao'&&selection.season==='2026';
 const identity=auth.identity;
 const verified=auth.state==='verified'&&auth.serverVerified===true&&people.has(identity?.participantId)&&text(identity?.uid)&&text(auth.sessionId);
 const account={state:accountStates.has(auth.state)?auth.state:'error',identityId:verified?identity.participantId:'',sessionId:verified?auth.sessionId:'',serverVerified:Boolean(verified)};
 if(auth.state==='verified'&&!verified)account.state='checking';
 if(verified&&text(auth.email))account.email=auth.email;
 const sameRoom=selectionValid&&core.roomId===selection.roomId;
 const owns=Boolean(verified&&sameRoom&&core.identity?.uid===identity.uid&&core.identity.participantId===identity.participantId);
 const publicView=supported&&sameRoom&&core.hasServerSnapshot===true&&(owns||core.identity===null);
 const model={account,round:{id:roundId,competitionId:text(selection.competition),season:text(selection.season),label:text(selection.label),competitionLabel:text(selection.competitionLabel),provisioned:supported},sync:null};
 const confirmedPredictions=publicView?copy(core.predictions||{}):{};
 if(!owns||!supported)return{model,confirmedPredictions,ownDrafts:[],canEdit:false,canSave:false,canRetry:false,canRecoverPending:false};

 const drafts=Array.isArray(core.drafts)?core.drafts:[],visible=drafts.filter(row=>unique.has(row.matchId));
 const outside=drafts.length-visible.length,pending=core.pending||null,pendingIds=ids(pending?.matchIds);
 const pendingOutside=pendingIds.some(id=>!unique.has(id));
 // This is an opaque local presentation token. Removing a draft after its ACK
 // changes the token; the proof below is only formed from a completed controller.
 const draftRevision=JSON.stringify(visible.map(row=>[row.matchId,row.generation,row.score,row.conflict?.remote?.revision??null]).sort((a,b)=>a[0].localeCompare(b[0])));
 const opScope=operation.scope;
 const opCurrent=Boolean(supported&&opScope&&operation.scopeToken===selection.token&&opScope.token===selection.token&&opScope.roomId===selection.roomId&&opScope.uid===identity.uid&&opScope.participantId===identity.participantId&&opScope.competition===selection.competition&&opScope.season===selection.season&&opScope.round===selection.round&&Array.isArray(opScope.matchIds)&&opScope.matchIds.length===matchIds.length&&opScope.matchIds.every((id,index)=>id===matchIds[index]));
 const completeGroup=opCurrent&&core.hasServerSnapshot===true&&core.connection==='online'&&operation.kind==='round'&&operation.phase==='complete'&&operation.settled===true&&operation.canSaySavedOnline===true&&core.saveStatus==='saved'&&operation.coreSaveStatus==='saved'&&!pending&&visible.length===0&&outside===0&&count(operation.capturedCount)>0&&operation.confirmedCount===operation.capturedCount&&operation.remainingCount===0;
 const conflicts=visible.filter(row=>row.conflict).map(row=>{
  let label='';try{label=text(describeMatch?.(row.matchId));}catch{}
  return{id:row.matchId,matchId:row.matchId,identityId:identity.participantId,sessionId:auth.sessionId,roundId,label,local:pair(row.score)?[...row.score]:[null,null],saved:pair(row.conflict?.remote?.score)?[...row.conflict.remote.score]:[null,null],serverRevision:row.conflict?.remote?.revision??0};
 });
 const incomplete=visible.some(row=>!pair(row.score)||(row.score[0]===null)!==(row.score[1]===null));
 const changedAfterFailure=operation.code==='incomplete-score'?!incomplete:operation.code==='nothing-to-save'?visible.length>0:Array.isArray(operation.newerDraftMatchIds)&&operation.newerDraftMatchIds.some(id=>unique.has(id));
 const operationError=opCurrent&&['error','blocked'].includes(operation.phase)&&!changedAfterFailure;
 let phase='idle';
 if(conflicts.length)phase='conflict';
 else if(pending&&!pending.inFlight)phase='retry-pending';
 else if(pending?.inFlight||core.saveStatus==='saving'||opCurrent&&operation.busy)phase='saving';
 else if(core.connection==='error')phase='offline';
 else if(completeGroup)phase='confirmed';
 else if(opCurrent&&operation.kind==='recovery'&&operation.phase==='recovered'&&operation.settled===true)phase='recovered';
 else if(operationError)phase='error';
 else if(visible.length||outside)phase='pending';
 else if(core.connection==='loading'||core.hasServerSnapshot!==true)phase='idle';
 let progress=null;
 if(opCurrent&&operation.kind==='round'&&count(operation.capturedCount)!==null&&count(operation.confirmedCount)!==null&&count(operation.remainingCount)!==null&&operation.confirmedCount+operation.remainingCount===operation.capturedCount){
  progress={confirmed:operation.confirmedCount,total:operation.capturedCount,pending:operation.remainingCount};
 }
 let pendingRoundLabel='';
 if(pendingOutside){try{pendingRoundLabel=text(describePendingRound?.([...pendingIds]));}catch{}}
 const actionable=Boolean(supported&&core.hasServerSnapshot===true&&!pendingOutside);
 const canSave=actionable&&core.connection==='online'&&!pending&&operation.canSave===true&&visible.length>0&&conflicts.length===0;
 const canRetry=actionable&&Boolean(pending)&&!pending.inFlight&&opCurrent&&operation.canRetry===true;
 const canRecoverPending=actionable&&Boolean(pending)&&!pending.inFlight&&operation.canRecoverPending===true;
 const sync={identityId:identity.participantId,sessionId:auth.sessionId,roundId,phase,coreSaveStatus:text(core.saveStatus),pendingVisible:visible.length,pendingOther:outside,draftRevision,localPersisted:core.draftPersistence==='persisted',requestId:text(pending?.mutationId),actionId:text(actionId),operationId:opCurrent&&operation.operationId!==null&&operation.operationId!==undefined?String(operation.operationId):'',operationSettled:opCurrent?operation.settled===true:!pending&&!operation.busy,progress,ack:null,conflicts,pendingOutsideRound:pendingOutside,pendingRoundLabel,canSaveCurrentRound:canSave,canRetryCurrentRound:canRetry||canRecoverPending,errorCode:opCurrent?text(operation.code):text(core.error)};
 if(completeGroup)sync.ack={serverConfirmed:true,identityId:identity.participantId,sessionId:auth.sessionId,roundId,operationId:sync.operationId,draftRevision};
 model.sync=sync;
 return{model,confirmedPredictions,ownDrafts:copy(visible),canEdit:supported,canSave,canRetry,canRecoverPending};
}
