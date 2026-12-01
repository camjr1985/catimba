/** Presentation only. No auth SDK, network, storage or permission decisions. */
const IDENTITIES=Object.freeze({carlinhos:'Carlinhos',tiba:'Tiba'});
const PHASES=new Set(['idle','pending','saving','confirmed','recovered','offline','retry-pending','conflict','error']);
let sequence=0;
const text=(value,max=500)=>typeof value==='string'?value.slice(0,max):'';
const key=value=>typeof value==='string'&&value.length>0&&value.length<=200?value:'';
const revision=value=>typeof value==='string'?(value.length>0&&value.length<=50000?value:''):Number.isSafeInteger(value)&&value>=0?String(value):'';
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=10000?value:null;
const supportedCompetition=round=>round.competitionId==='brasileirao'&&round.season==='2026';
const supportedRound=round=>supportedCompetition(round)&&round.provisioned!==false;
const binding=value=>value?JSON.stringify([value.identityId,value.sessionId,value.roundId]):'';
const accountBinding=account=>account?.state==='verified'?JSON.stringify([account.identityId,account.sessionId]):'';
const score=value=>Number.isInteger(value)&&value>=0&&value<=99?String(value):'—';
const pair=value=>Array.isArray(value)?`${score(value[0])} × ${score(value[1])}`:'Não informado';
const pendingRoundMessage=sync=>sync?.pendingRoundLabel?`Selecione a ${sync.pendingRoundLabel} para confirmar o envio anterior.`:'Selecione a rodada do envio anterior para confirmar seu resultado.';
function normalize(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))input={};
  const raw=input.account||{},verified=raw.state==='verified'&&raw.serverVerified===true&&Object.hasOwn(IDENTITIES,raw.identityId)&&key(raw.sessionId);
  const account={state:verified?'verified':['signed-out','authorizing','checking','error','unassigned'].includes(raw.state)?raw.state:'unassigned',identityId:verified?raw.identityId:'',sessionId:verified?raw.sessionId:'',email:text(raw.email,250)};
  const round={id:key(input.round?.id),label:text(input.round?.label,250),competitionLabel:text(input.round?.competitionLabel,250),competitionId:key(input.round?.competitionId),season:String(input.round?.season||''),provisioned:input.round?.provisioned===false?false:undefined};
  const source=input.sync;
  if(!verified||!round.id||!source||source.identityId!==account.identityId||source.sessionId!==account.sessionId||source.roundId!==round.id)return {account,round,sync:null};
  const sync={identityId:account.identityId,sessionId:account.sessionId,roundId:round.id,phase:PHASES.has(source.phase)?source.phase:'error',coreSaveStatus:text(source.coreSaveStatus,50),canSaveCurrentRound:source.canSaveCurrentRound===true,canRetryCurrentRound:source.canRetryCurrentRound===true,pendingVisible:count(source.pendingVisible),pendingOther:count(source.pendingOther),pendingOutsideRound:source.pendingOutsideRound===true,pendingRoundLabel:text(source.pendingRoundLabel,250),draftRevision:revision(source.draftRevision),requestId:key(source.requestId),actionId:key(source.actionId),operationId:key(source.operationId),operationSettled:source.operationSettled===true,localPersisted:source.localPersisted===true,errorCode:text(source.errorCode,100),ack:null,progress:null,conflicts:[],invalidConflicts:false};
  const progress=source.progress;
  if(progress&&[progress.confirmed,progress.total,progress.pending].every(value=>count(value)!==null)&&progress.confirmed+progress.pending===progress.total)sync.progress={confirmed:progress.confirmed,total:progress.total,pending:progress.pending};
  if(sync.phase==='idle'&&sync.pendingVisible>0)sync.phase='pending';
  const ack=source.ack;
  if(ack&&ack.identityId===sync.identityId&&ack.sessionId===sync.sessionId&&ack.roundId===sync.roundId)sync.ack={serverConfirmed:ack.serverConfirmed===true,identityId:ack.identityId,sessionId:ack.sessionId,roundId:ack.roundId,operationId:key(ack.operationId),draftRevision:revision(ack.draftRevision),confirmedAt:text(ack.confirmedAt,80)};
  if(sync.phase==='recovered'){sync.progress=null;sync.ack=null;sync.operationId='';sync.operationSettled=true;}
  if(source.conflicts!==undefined){
    if(!Array.isArray(source.conflicts)||source.conflicts.length>100)sync.invalidConflicts=true;
    else{
      const seen=new Set();
      for(const row of source.conflicts){
        if(!row||!key(row.id)||seen.has(row.id)||!key(row.matchId)||row.identityId!==sync.identityId||row.sessionId!==sync.sessionId||row.roundId!==sync.roundId){sync.invalidConflicts=true;continue;}
        seen.add(row.id);sync.conflicts.push({id:row.id,matchId:row.matchId,label:text(row.label,350),identityId:row.identityId,sessionId:row.sessionId,roundId:row.roundId,local:pair(row.local),saved:pair(row.saved),serverRevision:revision(row.serverRevision)});
      }
    }
  }
  return {account,round,sync};
}
function groupConfirmed(sync){
  const ack=sync?.ack;
  return sync?.phase==='confirmed'&&!sync.pendingOutsideRound&&sync.pendingVisible===0&&sync.operationSettled&&Boolean(sync.operationId)&&sync.progress?.total>0&&sync.progress.pending===0&&sync.progress.confirmed===sync.progress.total&&Boolean(sync.draftRevision)&&ack?.serverConfirmed===true&&ack.operationId===sync.operationId&&ack.draftRevision===sync.draftRevision;
}
const confirmed=sync=>groupConfirmed(sync)&&sync.coreSaveStatus==='saved'&&sync.pendingOther===0;
const signature=sync=>JSON.stringify([sync?.phase,sync?.coreSaveStatus,sync?.draftRevision,sync?.requestId,sync?.actionId,sync?.operationId,sync?.operationSettled,sync?.progress,sync?.pendingVisible,sync?.pendingOutsideRound,sync?.ack,sync?.conflicts]);

/**
 * Returns {element, render(model), destroy()}. Callbacks request work only;
 * only a subsequent, correctly bound server-acknowledged model shows success.
 */
export function mountSharedPicksPanel(container,{onSignIn,onSignOut,onSave,onRetry,onResolveConflict,describeMatch}={}){
  const doc=container?.ownerDocument;
  if(!container||!doc?.createElement)throw new TypeError('A DOM container is required.');
  const callbacks={signin:onSignIn,signout:onSignOut,save:onSave,retry:onRetry,resolve:onResolveConflict};
  const make=(tag,value,className)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=value;if(className)node.className=className;return node;};
  const setText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const root=make('section',undefined,'shared-picks');root.setAttribute('aria-label','Meus palpites compartilhados');
  const header=make('div',undefined,'shared-picks__header'),titles=make('div'),heading=make('h3','Meus palpites'),intro=make('p','Entre com Google e salve somente os seus palpites.');titles.append(heading,intro);
  const authButton=make('button','Entrar com Google','shared-picks__account-action');authButton.type='button';header.append(titles,authButton);
  const account=make('div',undefined,'shared-picks__account'),identity=make('strong'),email=make('span');account.append(identity,email);
  const status=make('p',undefined,'shared-picks__status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.setAttribute('aria-atomic','true');
  const scope=make('div',undefined,'shared-picks__scope'),roundLabel=make('p'),scopeNote=make('p','Somente seus palpites desta rodada.');scope.append(roundLabel,scopeNote);
  const details=make('div',undefined,'shared-picks__private');
  const metrics=make('dl',undefined,'shared-picks__metrics'),visibleMetric=make('div'),otherMetric=make('div'),visibleCount=make('dd'),otherCount=make('dd');
  visibleMetric.append(make('dt','Pendentes nesta rodada'),visibleCount);otherMetric.append(make('dt','Pendentes em outras rodadas'),otherCount);metrics.append(visibleMetric,otherMetric);
  const outside=make('p',undefined,'shared-picks__outside'),localNote=make('p',undefined,'shared-picks__local'),confirmation=make('p',undefined,'shared-picks__confirmation');
  const progressBox=make('div',undefined,'shared-picks__progress'),progressText=make('p'),progressBar=make('progress');progressBar.setAttribute('aria-label','Palpites confirmados neste envio');progressBox.append(progressText,progressBar);
  const actions=make('div',undefined,'shared-picks__actions'),saveButton=make('button','Salvar meus palpites'),retryButton=make('button','Conferir envio','shared-picks__secondary');saveButton.type=retryButton.type='button';actions.append(saveButton,retryButton);
  const conflictSection=make('section',undefined,'shared-picks__conflicts'),conflictHeading=make('h4','Confira os palpites em conflito'),conflictNote=make('p','Manter meu palpite deixa essa versão pendente para o próximo salvamento. Usar salvo descarta somente este rascunho.'),conflictList=make('div');conflictSection.append(conflictHeading,conflictNote,conflictList);
  details.append(metrics,progressBox,outside,localNote,confirmation,actions,conflictSection);root.append(header,account,status,scope,details);container.append(root);
  const listeners=[],rows=new Map(),retiredSessions=new Map();let disposed=false,current=normalize({account:{state:'signed-out'}}),activeAction=null,localError='',lastBinding='',epoch=0;
  const listen=(node,type,handler)=>{node.addEventListener(type,handler);listeners.push([node,type,handler]);};
  const clearRows=()=>{for(const row of rows.values()){row.keep.removeEventListener('click',row.keepHandler);row.saved.removeEventListener('click',row.savedHandler);row.element.textContent='';row.element.remove();}rows.clear();};
  const masked=()=>retiredSessions.has(accountBinding(current.account));
  const authorized=()=>current.account.state==='verified'&&!masked();
  const context=()=>({identityId:current.account.identityId,sessionId:current.account.sessionId,roundId:current.round.id,draftRevision:current.sync?.draftRevision||'',pendingRequestId:current.sync?.requestId||''});
  const inFlight=()=>Boolean(activeAction&&!activeAction.awaiting);
  function showStatus(message,state='neutral'){setText(status,message);status.dataset.state=state;root.dataset.state=state;}
  function conflictRows(sync){
    const wanted=new Set(sync.conflicts.map(row=>row.id));
    for(const [id,row]of rows)if(!wanted.has(id)){row.keep.removeEventListener('click',row.keepHandler);row.saved.removeEventListener('click',row.savedHandler);row.element.textContent='';row.element.remove();rows.delete(id);}
    for(const conflict of sync.conflicts){
      let row=rows.get(conflict.id);
      if(!row){
        const element=make('div',undefined,'shared-picks__conflict'),title=make('h5'),values=make('dl'),local=make('div'),savedValue=make('div'),localScore=make('dd'),savedScore=make('dd');local.append(make('dt','Meu palpite neste navegador'),localScore);savedValue.append(make('dt','Palpite salvo na conta'),savedScore);values.append(local,savedValue);
        const choices=make('div',undefined,'shared-picks__choices'),keep=make('button','Manter meu palpite'),saved=make('button','Usar palpite salvo','shared-picks__secondary');keep.type=saved.type='button';choices.append(keep,saved);element.append(title,values,choices);element.setAttribute('role','group');
        const choose=choice=>{const live=current.sync?.conflicts.find(value=>value.id===conflict.id);if(!authorized()||!live||activeAction||current.sync?.phase!=='conflict'||current.sync.invalidConflicts||current.sync.pendingOutsideRound)return;void invoke('resolve',{...context(),conflictId:live.id,matchId:live.matchId,serverRevision:live.serverRevision,choice});};
        row={element,title,localScore,savedScore,keep,saved,keepHandler:()=>choose('keep-local'),savedHandler:()=>choose('use-remote')};keep.addEventListener('click',row.keepHandler);saved.addEventListener('click',row.savedHandler);rows.set(conflict.id,row);conflictList.append(element);
      }
      let label=conflict.label;
      if(typeof describeMatch==='function'){try{label=text(describeMatch(conflict.matchId),350)||label;}catch{}}
      label=label||'Partida desta rodada';setText(row.title,label);row.element.setAttribute('aria-label',`Conflito: ${label}`);setText(row.localScore,conflict.local);setText(row.savedScore,conflict.saved);
      const disabled=Boolean(activeAction)||typeof callbacks.resolve!=='function'||sync.invalidConflicts||sync.pendingOutsideRound;
      row.keep.disabled=row.saved.disabled=disabled;
    }
  }
  function paint(){
    if(disposed)return;
    const {account:who,round,sync}=current,allowed=authorized(),authBusy=activeAction&&['signin','signout'].includes(activeAction.kind);
    root.dataset.account=allowed?'verified':who.state;intro.hidden=allowed;
    account.hidden=who.state==='signed-out'&&!authBusy||masked();details.hidden=!allowed||!sync||!supportedRound(round);scope.hidden=!allowed;
    setText(identity,allowed?`Conta confirmada: ${IDENTITIES[who.identityId]}`:who.state==='unassigned'?'Conta sem associação':'');setText(email,who.email);email.hidden=!who.email;
    setText(roundLabel,[round.label||'Rodada não informada',round.competitionLabel].filter(Boolean).join(' · '));
    const signOut=allowed||['unassigned','checking','error'].includes(who.state)&&!masked();authButton.dataset.action=signOut?'signout':'signin';
    authButton.className=`shared-picks__account-action${signOut?' shared-picks__secondary':''}`;
    setText(intro,allowed?'Você pode salvar apenas os seus palpites.':'Entre com Google e salve somente os seus palpites.');
    setText(authButton,authBusy?(activeAction.kind==='signout'?'Saindo da conta…':'Autorizando…'):signOut?'Sair da conta':'Entrar com Google');authButton.disabled=Boolean(authBusy)||who.state==='authorizing'||typeof callbacks[signOut?'signout':'signin']!=='function';
    if(!allowed||!sync||!supportedRound(round)){
      setText(visibleCount,'');setText(otherCount,'');setText(outside,'');setText(localNote,'');setText(confirmation,'');setText(progressText,'');progressBar.value=0;progressBar.max=1;progressBox.hidden=true;confirmation.hidden=true;conflictSection.hidden=true;clearRows();saveButton.disabled=true;retryButton.disabled=true;
      if(authBusy)showStatus(activeAction.kind==='signout'?'A saída da conta ainda não foi confirmada.':'Confirmando sua conta do Google…','pending');
      else if(localError==='signin')showStatus('Não foi possível entrar com Google. Tente novamente.','warning');
      else if(localError==='signout')showStatus('Não foi possível confirmar a saída. Entre novamente para conferir a conta.','warning');
      else if(masked())showStatus('Esta sessão precisa ser conferida novamente antes de mostrar os palpites.','warning');
      else if(who.state==='authorizing')showStatus('Confirmando sua conta do Google…','pending');
      else if(who.state==='checking')showStatus('Conferindo a associação desta conta…','pending');
      else if(who.state==='error')showStatus('Não foi possível verificar esta conta.','warning');
      else if(who.state==='unassigned')showStatus('Esta conta ainda não está associada a Carlinhos ou Tiba.','warning');
      else if(allowed&&sync?.pendingOutsideRound)showStatus(pendingRoundMessage(sync),'warning');
      else if(allowed&&!supportedCompetition(round))showStatus('O salvamento compartilhado está disponível somente para o Brasileirão 2026.','warning');
      else if(allowed&&round.provisioned===false)showStatus('Esta rodada ainda não está disponível para salvar online. Seus palpites locais continuam guardados.','warning');
      else if(allowed)showStatus('Conferindo os palpites desta conta e desta rodada…','pending');
      else showStatus(typeof callbacks.signin==='function'?'Entre com Google para salvar os seus palpites.':'A entrada compartilhada ainda não está disponível.');
      return;
    }
    setText(visibleCount,sync.pendingVisible===null?'Não informado':String(sync.pendingVisible));setText(otherCount,sync.pendingOther===null?'Não informado':String(sync.pendingOther));
    outside.hidden=sync.pendingOther===0;
    setText(outside,sync.pendingOther===null?'As pendências de outras rodadas ainda não foram conferidas.':sync.pendingOther>0?`Há ${sync.pendingOther} pendência${sync.pendingOther===1?'':'s'} em outras rodadas. Abra cada rodada para salvá-las.`:'');
    setText(localNote,sync.localPersisted?'Cópia guardada neste navegador.':'A cópia neste navegador ainda não foi confirmada. Mantenha esta página aberta até conferir seus palpites.');
    const acknowledged=confirmed(sync),groupAcknowledged=groupConfirmed(sync),waiting=Boolean(activeAction)||sync.phase==='saving'||sync.phase==='retry-pending'||sync.phase==='confirmed'&&!groupAcknowledged||Boolean(sync.operationId)&&!sync.operationSettled;
    progressBox.hidden=!sync.progress||sync.progress.total===0;
    setText(progressText,sync.progress?`${sync.progress.confirmed} de ${sync.progress.total} confirmados · ${sync.progress.pending} pendentes neste envio.`:'');
    progressBar.max=sync.progress?.total||1;progressBar.value=sync.progress?.confirmed||0;
    confirmation.hidden=!acknowledged;
    setText(confirmation,acknowledged?(Number.isFinite(Date.parse(sync.ack.confirmedAt))?`Confirmado em ${new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(sync.ack.confirmedAt))}.`:'Confirmação recebida para esta rodada.'):'');
    const needsReview=sync.phase==='conflict'||sync.invalidConflicts;
    conflictSection.hidden=!needsReview;conflictRows(needsReview?sync:{...sync,conflicts:[]});
    saveButton.disabled=waiting||needsReview||sync.pendingOutsideRound||['offline','error'].includes(sync.phase)||!sync.canSaveCurrentRound||sync.pendingVisible===null||sync.pendingVisible===0||!sync.draftRevision||typeof callbacks.save!=='function';
    setText(saveButton,inFlight()&&activeAction.kind!=='resolve'?'Salvando…':'Salvar meus palpites');
    retryButton.hidden=!(waiting||['offline','error'].includes(sync.phase)||sync.invalidConflicts||sync.pendingOutsideRound);retryButton.disabled=inFlight()||sync.pendingOutsideRound||!sync.canRetryCurrentRound||typeof callbacks.retry!=='function';
    setText(retryButton,sync.phase==='offline'?'Verificar conexão':'Conferir envio');
    if(sync.pendingOutsideRound)showStatus(pendingRoundMessage(sync),'warning');
    else if(activeAction)showStatus(activeAction.kind==='resolve'?(activeAction.failed?'Não foi possível aplicar a escolha. Confira o conflito novamente.':inFlight()?'Aplicando sua escolha ao rascunho…':'Aguardando a atualização do conflito.'):inFlight()?'Enviando seus palpites. Aguarde a confirmação.':activeAction.failed?'Não foi possível conferir o envio. A confirmação continua pendente.':'Envio solicitado. Aguardando confirmação.','pending');
    else if(sync.invalidConflicts)showStatus('Não foi possível conferir todos os conflitos desta rodada.','warning');
    else if(needsReview)showStatus('Há versões diferentes dos seus palpites. Confira antes de salvar.','warning');
    else if(acknowledged)showStatus('Os seus palpites desta rodada foram confirmados pelo servidor.','confirmed');
    else if(groupAcknowledged)showStatus('Este envio foi confirmado. Confira as pendências das outras rodadas.','pending');
    else if(sync.phase==='recovered')showStatus('Envio anterior confirmado. Confira os palpites que ainda precisam ser salvos.');
    else if(sync.phase==='offline')showStatus('Sem conexão. O envio dos seus palpites ainda não foi confirmado.','warning');
    else if(sync.phase==='error')showStatus(['permission-denied','forbidden'].includes(sync.errorCode)?'Esta conta não tem permissão para salvar estes palpites.':sync.errorCode==='incomplete-score'?'Complete os dois lados dos placares desta rodada antes de salvar.':'Não foi possível confirmar o envio. Confira o status antes de tentar novamente.','warning');
    else if(waiting)showStatus(sync.progress&&sync.progress.confirmed>0?`${sync.progress.confirmed} de ${sync.progress.total} confirmados. O restante do envio ainda está pendente.`:'O envio ainda não foi confirmado. Confira o status antes de reenviar.','pending');
    else if(sync.phase==='idle'&&!sync.canSaveCurrentRound&&sync.pendingVisible>0)showStatus('Conferindo esta rodada antes de liberar o salvamento…','pending');
    else if(sync.pendingVisible===null)showStatus('As pendências desta rodada ainda não foram conferidas.','pending');
    else if(sync.pendingVisible>0)showStatus(`${sync.pendingVisible} palpite${sync.pendingVisible===1?'':'s'} desta rodada aguarda${sync.pendingVisible===1?'':'m'} envio.`,'pending');
    else showStatus('Não há novos palpites para enviar nesta rodada.');
  }
  async function invoke(kind,payload={}){
    if(disposed||inFlight()&&kind!=='signout'||typeof callbacks[kind]!=='function')return;
    const token=++epoch,actionId=`shared-ui-${++sequence}`;
    if(kind==='signout'){const old=accountBinding(current.account);if(old)retiredSessions.set(old,'signout');current.sync=null;clearRows();}
    activeAction={kind,token,actionId,awaiting:false,failed:false,baseline:signature(current.sync)};localError='';paint();
    try{
      await callbacks[kind]({...payload,actionId,...(kind==='signin'?{provider:'google'}:{})});
      if(disposed||activeAction?.token!==token)return;
      activeAction.awaiting=true;paint(); // Callback resolution is never an ACK.
    }catch{
      if(disposed||activeAction?.token!==token)return;
      if(['signin','signout'].includes(kind)){localError=kind;activeAction=null;}
      else{activeAction.awaiting=true;activeAction.failed=true;}
      paint();
    }
  }
  listen(authButton,'click',()=>{if(authButton.disabled)return;const kind=authButton.dataset.action;if(kind==='signout')void invoke(kind,context());else void invoke('signin');});
  listen(saveButton,'click',()=>{if(!saveButton.disabled&&authorized()&&current.sync)void invoke('save',context());});
  listen(retryButton,'click',()=>{if(!retryButton.disabled&&authorized()&&current.sync)void invoke('retry',context());});
  function render(model){
    if(disposed)return;
    const next=normalize(model),nextAccount=accountBinding(next.account),nextBinding=next.sync?binding(next.sync):nextAccount;
    const previousAccount=accountBinding(current.account);
    if(previousAccount&&previousAccount!==nextAccount&&!retiredSessions.has(previousAccount))retiredSessions.set(previousAccount,'verification');
    if(activeAction&&['signin','signout'].includes(activeAction.kind)&&next.account.state!==current.account.state)activeAction=null;
    if(nextBinding!==lastBinding){activeAction=null;localError='';epoch++;clearRows();lastBinding=nextBinding;}
    if(retiredSessions.has(nextAccount))next.sync=null;
    if(activeAction&&next.sync&&(!['signin','signout'].includes(activeAction.kind))){
      const terminal=['offline','retry-pending','conflict','error','recovered'].includes(next.sync.phase);
      const compatibleCorrelation=!next.sync.actionId||next.sync.actionId===activeAction.actionId;
      const localChoiceApplied=compatibleCorrelation&&activeAction.kind==='resolve'&&['pending','idle'].includes(next.sync.phase)&&signature(next.sync)!==activeAction.baseline;
      const correlatedSettled=next.sync.operationSettled&&Boolean(next.sync.actionId)&&next.sync.actionId===activeAction.actionId;
      if(groupConfirmed(next.sync)||localChoiceApplied||correlatedSettled||compatibleCorrelation&&terminal&&(signature(next.sync)!==activeAction.baseline||next.sync.actionId===activeAction.actionId))activeAction=null;
    }
    current=next;paint();
  }
  function destroy(){if(disposed)return;disposed=true;epoch++;activeAction=null;current=normalize({account:{state:'signed-out'}});clearRows();retiredSessions.clear();for(const [node,type,handler]of listeners)node.removeEventListener(type,handler);root.textContent='';root.remove();}
  paint();return {element:root,render,destroy};
}
