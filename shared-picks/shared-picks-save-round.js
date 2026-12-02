/** Pure round-save coordinator. No DOM, SDK, network or implicit storage. */
const clone=value=>JSON.parse(JSON.stringify(value));
const sameScore=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&a[0]===b[0]&&a[1]===b[1];
const sharedScore=score=>Array.isArray(score)&&score.length===2&&score.every(n=>n===null||Number.isInteger(n)&&n>=0&&n<=99)&&((score[0]===null)===(score[1]===null));
const sameIds=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every(id=>b.includes(id));

/**
 * getScope() => {token,roomId,uid,participantId,competition,season,round,matchIds}.
 * token changes on every Auth/session or selection epoch, including A -> B -> A.
 * matchIds is the full selected round, independent of the card search filter.
 */
export function createRoundSaveController({client,maxPatches,getScope}={}){
 if(!client||['getView','subscribe','save','retry'].some(name=>typeof client[name]!=='function')||typeof getScope!=='function')throw new TypeError('A core client and scope reader are required.');
 if(maxPatches===undefined)maxPatches=client.getView().maxPatches;
 if(!Number.isInteger(maxPatches)||maxPatches<1||maxPatches>100)throw new TypeError('The batch ceiling must be an integer from 1 to 100.');
 const listeners=new Set();let job=null,serial=0,lock=null,destroyed=false;
 function scope(){
  let value;try{value=getScope();}catch{return null;}
  if(!value||typeof value!=='object'||!['token','roomId','uid','participantId','competition','season','round'].every(key=>typeof value[key]==='string'&&value[key].length>0)||!Array.isArray(value.matchIds)||new Set(value.matchIds).size!==value.matchIds.length||value.matchIds.some(id=>typeof id!=='string'||!id))return null;
  return {token:value.token,roomId:value.roomId,uid:value.uid,participantId:value.participantId,competition:value.competition,season:value.season,round:value.round,matchIds:[...value.matchIds]};
 }
 function equalScope(a,b){return Boolean(a&&b&&['token','roomId','uid','participantId','competition','season','round'].every(key=>a[key]===b[key])&&a.matchIds.length===b.matchIds.length&&a.matchIds.every((id,index)=>id===b.matchIds[index]));}
 function identityMatches(selected,view){return Boolean(selected&&view.roomId===selected.roomId&&view.identity?.uid===selected.uid&&view.identity?.participantId===selected.participantId);}
 function contextMatches(target,view=client.getView()){return equalScope(target.scope,scope())&&identityMatches(target.scope,view);}
 function current(target){return !destroyed&&job===target&&!target.cancelled;}
 function newJob(selected,kind='round',captured=[]){return {id:++serial,kind,scope:selected,captured,confirmed:[],deferred:[],attempted:[],batch:[],retryPending:null,recovered:[],phase:'saving',code:null,cancelled:false,awaitingCore:false,completedBatches:0,incomplete:[]};}
 function abort(target,code='scope-changed'){
  if(!target||target.cancelled)return;target.cancelled=true;target.phase='cancelled';target.code=code;target.batch=[];lock=null;
 }
 function ensureContext(target){if(!current(target))return false;if(!contextMatches(target)){abort(target);return false;}return true;}
 function matchingDraft(view,entry){const value=view.drafts.find(draft=>draft.matchId===entry.matchId);return value&&value.generation===entry.generation&&sameScore(value.score,entry.score)&&!value.conflict;}
 function pendingMatches(view,pending){return Boolean(view.pending&&pending&&view.pending.mutationId===pending.mutationId&&sameIds(view.pending.matchIds,pending.matchIds));}
 function pendingOutside(view,selected){return view.pending?.matchIds.filter(id=>!selected?.matchIds.includes(id))||[];}
 function getView(){
  const core=client.getView(),selected=scope(),valid=identityMatches(selected,core),active=job&&contextMatches(job,core),visible=new Set(selected?.matchIds||[]),drafts=core.drafts||[];
  const ownedPending=active&&!job.cancelled&&pendingMatches(core,job.retryPending),outside=pendingOutside(core,selected),busy=lock!==null;
  const captured=job?.kind==='round'?job.captured:null,confirmed=job?.confirmed||[],remaining=captured?captured.filter(entry=>!confirmed.includes(entry.matchId)).map(entry=>entry.matchId):null;
  const newer=active&&captured?drafts.filter(draft=>visible.has(draft.matchId)&&(!captured.some(entry=>entry.matchId===draft.matchId)||captured.some(entry=>entry.matchId===draft.matchId&&(entry.generation!==draft.generation||!sameScore(entry.score,draft.score))))).map(draft=>draft.matchId):[];
  const phase=destroyed?'destroyed':job&&(job.cancelled||job.scope&&!active&&!['blocked','error'].includes(job.phase))?'cancelled':job?.phase||'idle';
  const savedOnline=Boolean(valid&&active&&!job.cancelled&&['complete','recovered'].includes(phase)&&core.saveStatus==='saved');
  let message='Pronto para salvar os meus palpites desta rodada.';
  if(phase==='saving')message=`${confirmed.length} de ${captured?.length||0} palpites da edição inicial confirmados. Enviando em lotes de até ${Math.min(maxPatches,core.maxPatches)}; a rodada não é uma transação única.`;
  else if(phase==='recovering')message='Confirmando envio anterior; o progresso da rodada antiga não foi reconstruído.';
  else if(phase==='recovered')message=`Envio anterior confirmado (${job.recovered.length} partidas). O progresso da rodada antiga não foi reconstruído.`;
  else if(phase==='cancelled')message='Continuação cancelada. Um lote já enviado ainda pode ser confirmado pelo servidor.';
  else if(phase==='retry-required')message=captured?`${confirmed.length} de ${captured.length} confirmados; ${remaining.length} pendentes da edição inicial. Confirme novamente o mesmo envio pendente.`:'Envio anterior ainda sem confirmação; repetir usa o mesmo pedido.';
  else if(phase==='complete'||phase==='partial')message=`${confirmed.length} de ${captured.length} palpites da edição inicial confirmados; ${remaining.length} pendentes.${newer.length?' Há edições novas para outro clique.':''}`;
  else if(phase==='blocked'||phase==='error')message=job?.code==='incomplete-score'?'Complete os dois placares das partidas indicadas antes de salvar.':`Não foi possível iniciar ou concluir o envio: ${job?.code||'indisponível'}.`;
  if(savedOnline)message='Salvo online.';
  return {operationId:job?.id??null,scopeToken:job?.scope?.token??null,phase,settled:Boolean(job&&!busy&&!job.awaitingCore&&['complete','partial','blocked','error','cancelled','recovered','destroyed'].includes(phase)),partial:captured?confirmed.length>0&&(remaining.length>0||newer.length>0):null,cancelled:phase==='cancelled',awaitingCore:Boolean(job?.awaitingCore),code:job?.code||null,kind:job?.kind||null,scope:job?.scope?clone(job.scope):null,capturedCount:captured?.length??null,confirmedCount:captured?confirmed.length:null,remainingCount:remaining?.length??null,capturedMatchIds:captured?.map(entry=>entry.matchId)||[],confirmedMatchIds:[...confirmed],remainingMatchIds:remaining,deferredMatchIds:[...(job?.deferred||[])],incompleteMatchIds:[...(job?.incomplete||[])],newerDraftMatchIds:newer,recoveredMatchIds:[...(job?.recovered||[])],completedBatches:job?.completedBatches||0,batchMatchIds:[...(job?.batch||[])],pendingMatchIds:[...(core.pending?.matchIds||[])],outsidePendingMatchIds:outside,currentScopeDraftCount:drafts.filter(draft=>visible.has(draft.matchId)).length,outsideScopeDraftCount:drafts.filter(draft=>!visible.has(draft.matchId)).length,coreSaveStatus:core.saveStatus,corePending:core.pending?clone(core.pending):null,canSaySavedOnline:savedOnline,canSave:!destroyed&&!busy&&valid&&core.hasServerSnapshot&&!core.pending,canRetry:!destroyed&&!busy&&valid&&ownedPending&&!core.pending.inFlight,canRecoverPending:!destroyed&&!busy&&valid&&core.hasServerSnapshot&&Boolean(core.pending)&&!core.pending.inFlight&&!ownedPending&&!outside.length,recoveryLabel:'Confirmar envio anterior',busy,message};
 }
 function emit(){const view=getView();for(const listener of listeners)try{listener(clone(view));}catch{/* Presentation observers cannot break core operations. */}}
 function blocked(selected,code,extra={}){job=newJob(selected,'round',[]);job.phase='blocked';job.code=code;Object.assign(job,extra);emit();return {ok:false,code,...(extra.incomplete?{matchIds:[...extra.incomplete]}:{})};}
 function acquire(){if(destroyed)return null;if(lock!==null)return null;const token=++serial;lock=token;return token;}
 function release(token){if(lock===token)lock=null;}
 function resultFor(target,ok,code){return {ok,code,confirmedMatchIds:[...target.confirmed],remainingMatchIds:target.kind==='round'?target.captured.filter(entry=>!target.confirmed.includes(entry.matchId)).map(entry=>entry.matchId):null};}
 function markResult(target,batch,result,expectedPending){
  if(!ensureContext(target))return resultFor(target,false,'scope-changed');
  const core=client.getView();target.batch=[];
  if(result?.ok===true&&result.code==='server-saved'){
   target.retryPending=null;target.completedBatches++;
   if(target.kind==='recovery'){target.recovered=[...batch];target.phase='recovered';target.code=null;}
   else for(const id of batch)if(!target.confirmed.includes(id))target.confirmed.push(id);
   return null;
  }
  target.code=result?.code||'operation-unconfirmed';
  if(pendingMatches(core,expectedPending)){
   target.retryPending={mutationId:core.pending.mutationId,matchIds:[...batch]};target.phase='retry-required';
  }else{target.retryPending=null;target.phase=target.confirmed.length?'partial':'error';}
  return resultFor(target,false,target.code);
 }
 async function drive(target){
  while(ensureContext(target)){
   const before=client.getView();if(before.pending){target.phase='retry-required';target.code='unexpected-pending';return resultFor(target,false,target.code);}
   const limit=Math.min(maxPatches,before.maxPatches);if(!Number.isInteger(limit)||limit<1){target.phase='error';target.code='invalid-batch-limit';return resultFor(target,false,target.code);}
   const chosen=[];
   for(const entry of target.captured){
    if(target.attempted.includes(entry.matchId)||target.deferred.includes(entry.matchId))continue;
    if(!matchingDraft(before,entry)){target.deferred.push(entry.matchId);continue;}
    chosen.push(entry);if(chosen.length===limit)break;
   }
   if(!chosen.length){target.phase=target.confirmed.length===target.captured.length?'complete':'partial';target.code=target.phase==='partial'?'newer-edits-pending':null;return resultFor(target,target.phase==='complete',target.code||'round-captured-edition-confirmed');}
   target.phase='saving';target.batch=chosen.map(entry=>entry.matchId);emit();
   if(!ensureContext(target))break;
   // Observers run synchronously. Check again after presentation and directly before save.
   const fresh=client.getView(),batch=[];
   if(fresh.pending){target.phase='error';target.code='unexpected-pending';return resultFor(target,false,target.code);}
   for(const entry of chosen)if(matchingDraft(fresh,entry))batch.push(entry.matchId);else if(!target.deferred.includes(entry.matchId))target.deferred.push(entry.matchId);
   if(!batch.length){target.batch=[];continue;}
   target.batch=[...batch];target.attempted.push(...batch);
   let result,expectedPending=null;target.awaitingCore=true;try{const sending=client.save(batch),pending=client.getView().pending;if(pending&&sameIds(pending.matchIds,batch))expectedPending={mutationId:pending.mutationId,matchIds:[...batch]};result=await sending;}catch{result={ok:false,code:'operation-unconfirmed'};}finally{target.awaitingCore=false;}
   const stopped=markResult(target,batch,result,expectedPending);if(stopped)return stopped;
  }
  return resultFor(target,false,'scope-changed');
 }
 async function saveVisibleRound(){
  const token=acquire();if(token===null)return {ok:false,code:destroyed?'destroyed':'busy'};
  try{
   const selected=scope(),core=client.getView();
   if(!selected||!identityMatches(selected,core))return blocked(selected,core.identity?'scope-mismatch':'readonly');
   if(!core.hasServerSnapshot)return blocked(selected,'server-not-loaded');
   if(core.pending){if(job&&!job.cancelled&&contextMatches(job,core)&&pendingMatches(core,job.retryPending))return {ok:false,code:'retry-required'};const outside=pendingOutside(core,selected);return {...blocked(selected,outside.length?'pending-outside-scope':'recover-pending'),matchIds:outside.length?outside:[...core.pending.matchIds]};}
   const drafts=new Map(core.drafts.map(draft=>[draft.matchId,draft])),captured=[],incomplete=[];
   for(const id of selected.matchIds){const draft=drafts.get(id);if(!draft)continue;if(!sharedScore(draft.score)){incomplete.push(id);continue;}captured.push({matchId:id,score:[...draft.score],generation:draft.generation});}
   if(incomplete.length)return blocked(selected,'incomplete-score',{incomplete});
   if(!captured.length)return blocked(selected,'nothing-to-save');
   if(captured.some(entry=>drafts.get(entry.matchId).conflict))return blocked(selected,'conflict');
   const target=job=newJob(selected,'round',captured);return await drive(target);
  }finally{release(token);emit();}
 }
 async function retry(){
  const token=acquire();if(token===null)return {ok:false,code:destroyed?'destroyed':'busy'};
  try{
   const target=job,core=client.getView();
   if(!target||target.cancelled||!target.retryPending)return {ok:false,code:'no-owned-pending'};
   if(!ensureContext(target))return {ok:false,code:'scope-changed'};
   if(!pendingMatches(core,target.retryPending)){target.phase=target.confirmed.length?'partial':'error';target.code='pending-changed';return resultFor(target,false,target.code);}
   if(core.pending.inFlight)return {ok:false,code:'already-saving'};
   const expectedPending=clone(target.retryPending),batch=[...expectedPending.matchIds];target.phase=target.kind==='recovery'?'recovering':'saving';target.batch=[...batch];emit();
   if(!ensureContext(target))return resultFor(target,false,'scope-changed');
   const before=client.getView();if(!pendingMatches(before,expectedPending)||before.pending.inFlight){target.phase='retry-required';target.code='pending-changed';target.batch=[];return resultFor(target,false,target.code);}
   // No draft replacement and no new mutation: core owns the exact original envelope.
   let result;target.awaitingCore=true;try{result=await client.retry();}catch{result={ok:false,code:'operation-unconfirmed'};}finally{target.awaitingCore=false;}
   const stopped=markResult(target,batch,result,expectedPending);if(stopped)return stopped;
   if(target.kind==='recovery')return {ok:true,code:'previous-send-confirmed',recoveredMatchIds:[...target.recovered]};
   return await drive(target);
  }finally{release(token);emit();}
 }
 async function recoverPending(){
  const token=acquire();if(token===null)return {ok:false,code:destroyed?'destroyed':'busy'};
  try{
   const selected=scope(),core=client.getView();
   if(!selected||!identityMatches(selected,core))return {ok:false,code:core.identity?'scope-mismatch':'readonly'};
   if(!core.hasServerSnapshot)return {ok:false,code:'server-not-loaded'};
   if(!core.pending)return {ok:false,code:'nothing-to-recover'};
   const outside=pendingOutside(core,selected);if(outside.length)return {ok:false,code:'pending-outside-scope',matchIds:outside};
   if(core.pending.inFlight)return {ok:false,code:'already-saving'};
   if(job&&!job.cancelled&&contextMatches(job,core)&&pendingMatches(core,job.retryPending))return {ok:false,code:'owned-pending-use-retry'};
   const target=job=newJob(selected,'recovery');target.phase='recovering';target.retryPending={mutationId:core.pending.mutationId,matchIds:[...core.pending.matchIds]};target.batch=[...core.pending.matchIds];emit();
   if(!ensureContext(target))return {ok:false,code:'scope-changed'};
   const before=client.getView();if(!pendingMatches(before,target.retryPending)||before.pending.inFlight){target.phase='error';target.code='pending-changed';target.batch=[];return {ok:false,code:'pending-changed'};}
   const expectedPending=clone(target.retryPending);let result;target.awaitingCore=true;try{result=await client.retry();}catch{result={ok:false,code:'operation-unconfirmed'};}finally{target.awaitingCore=false;}
   const stopped=markResult(target,[...expectedPending.matchIds],result,expectedPending);if(stopped)return stopped;
   return {ok:true,code:'previous-send-confirmed',recoveredMatchIds:[...target.recovered]};
  }finally{release(token);emit();}
 }
 function cancel(){if(destroyed)return;abort(job,'cancelled');emit();}
 const stop=client.subscribe(()=>{if(job&&!job.cancelled&&!contextMatches(job))abort(job);emit();});
 if(typeof stop!=='function')throw new TypeError('Core subscription must return cleanup.');
 function subscribe(listener){if(typeof listener!=='function')throw new TypeError('A listener function is required.');listeners.add(listener);try{listener(getView());}catch{}return ()=>listeners.delete(listener);}
 function destroy(){if(destroyed)return;abort(job,'destroyed');destroyed=true;stop();listeners.clear();lock=null;}
 return {subscribe,getView,saveVisibleRound,retry,recoverPending,cancel,destroy};
}
