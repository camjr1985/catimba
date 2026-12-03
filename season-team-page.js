import {SEASON_TEAM_PEOPLE,SEASON_TEAM_FORMATIONS,emptySeasonDraft,seasonTeamSlots,seasonSelection,validSeasonIdentity,seasonSnapshot,seasonDraftChanged,createSeasonDraftStore,newSeasonMutation,seasonErrorText} from './season-team-core.js?v=20261203-selecao-1';

export const SOFASCORE_SEASON_WIDGET='https://widgets.sofascore.com/embed/unique-tournament/325/season/87678/topPlayers?numberOfTopPlayers=10&seasonPeriodType=overall&showCompetitionLogo=true&sortBy=rating&widgetTheme=light&widgetTitle=Top+players';
const clone=v=>JSON.parse(JSON.stringify(v));
const people=Object.keys(SEASON_TEAM_PEOPLE);
const clean=v=>v.trim().replace(/\s+/gu,' ');
const methods=(v,names)=>v&&names.every(k=>typeof v[k]==='function');

/** A separate selection page. The injected provider owns all server writes. */
export function mountSeasonTeamPage({document:doc=globalThis.document,session=null,provider=null,storage=null,candidates=[],widgetUrl=SOFASCORE_SEASON_WIDGET}={}){
 if(!doc?.createElement||!doc.getElementById('season-team-app')||!doc.getElementById('season-account'))throw TypeError('Selection page containers required.');
 const win=doc.defaultView||globalThis,root=doc.getElementById('season-team-app'),accountRoot=doc.getElementById('season-account');
 const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
 const listen=(node,type,handler)=>{node.addEventListener(type,handler);stops.push(()=>node.removeEventListener(type,handler));};
 const store=createSeasonDraftStore(storage),drafts=new Map(),stops=[];
 let hasSession=methods(session,['prepareSignIn','getSignInStatus','getIdentity','subscribeIdentity','signIn','signOut']);
 let hasProvider=methods(provider,['load','subscribe','save']);
 let destroyed=false,identity=null,authState=hasSession?'checking':'error',authEpoch=0,signInReady=false,authAction='',viewed='carlinhos',userChosePerson=false,lastVerifiedKey='';
 let records={carlinhos:null,tiba:null},serverReady=false,providerError=false,loadEpoch=0,busy=false,saveEpoch=0,notice='',noticeKind='',storageWarning=false,activePanel='rankings';
 const candidateRows=(Array.isArray(candidates)?candidates:[]).filter(v=>v&&typeof v.name==='string'&&typeof v.club==='string'&&v.name.length<=60&&v.club.length<=80).slice(0,1000);
 const mutation=()=>newSeasonMutation(win.crypto);
 const sameSelection=(a,b)=>a?.formation===b?.formation&&Array.isArray(a?.players)&&Array.isArray(b?.players)&&a.players.length===11&&b.players.length===11&&a.players.every((p,i)=>p.name===b.players[i].name&&p.club===b.players[i].club);
 const owner=()=>identity?.participantId===viewed;
 const identityKey=v=>v?`${v.uid}/${v.participantId}`:'';
 const draftKey=v=>`${v.uid}/${v.participantId}`;
 const getDraft=()=>identity?drafts.get(draftKey(identity)):null;
 function ensureDraft(){
  if(!identity)return null;const key=draftKey(identity);
  if(!drafts.has(key)){const stored=store.read(identity);storageWarning=stored.durable!==true;drafts.set(key,stored.draft||emptySeasonDraft(records[identity.participantId]));}
  return drafts.get(key);
 }
 function persistDraft(){const draft=getDraft();if(!identity||!draft)return;storageWarning=!store.write(identity,draft);}
 function conflictFor(draft=getDraft()){
  if(!identity||!draft)return false;const saved=records[identity.participantId],revision=saved?.revision||0;
  return revision!==draft.baseRevision&&saved?.mutationId!==draft.pending?.mutationId;
 }
 const editable=()=>!destroyed&&authState==='verified'&&validSeasonIdentity(identity)&&owner()&&serverReady&&!providerError;
 const getView=()=>({authState,participantId:identity?.participantId||'',viewedParticipant:viewed,pending:Boolean(getDraft()?.pending),busy,canEdit:editable(),dirty:Boolean(getDraft()&&identity&&seasonDraftChanged(getDraft(),records[identity.participantId])),conflict:conflictFor(),serverReady});

 const account=make('div',undefined,'season-account'),accountName=make('strong'),accountButton=make('button','Conferindo…'),accountStatus=make('span',undefined,'season-account__status');
 accountButton.id='season-account-button';accountButton.type='button';accountStatus.id='season-account-status';accountStatus.setAttribute('role','status');accountStatus.setAttribute('aria-live','polite');account.append(accountName,accountButton,accountStatus);accountRoot.replaceChildren(account);
 const tabs=make('div',undefined,'season-tabs');tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Destaques e seleções do campeonato');
 const tabButtons={},panels={};
 for(const [id,label]of [['rankings','Destaques Sofascore'],['selections','Seleções Catimba']]){const button=make('button',label);button.type='button';button.dataset.seasonPanelTab=id;button.id=`season-tab-${id}`;button.setAttribute('role','tab');button.setAttribute('aria-controls',`season-panel-${id}`);tabButtons[id]=button;tabs.append(button);listen(button,'click',()=>setPanel(id));listen(button,'keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?'rankings':event.key==='End'?'selections':id==='rankings'?'selections':'rankings';setPanel(next);tabButtons[next].focus();});}
 const columns=make('div',undefined,'season-columns');
 for(const id of ['rankings','selections']){const section=make('section',undefined,'season-panel');section.id=`season-panel-${id}`;section.setAttribute('aria-labelledby',id==='rankings'?'season-ratings-title':'season-selections-title');panels[id]=section;columns.append(section);}
 const rankTitle=make('h2','Melhores nas notas');rankTitle.id='season-ratings-title';
 const rankIntro=make('p','Brasileirão Série A 2026 · classificação por Nota Sofascore.','season-panel__intro');
 const frame=make('iframe',undefined,'season-widget');frame.title='Melhores jogadores do Brasileirão 2026 por Nota Sofascore';frame.loading='lazy';frame.referrerPolicy='no-referrer';frame.setAttribute('allow','fullscreen');frame.dataset.seasonWidget='';
 const attribution=make('p',undefined,'season-source');attribution.append('Dados e critérios: ');const sofa=make('a','Sofascore');sofa.href='https://www.sofascore.com/pt/torneio/futebol/brazil/brasileirao-serie-a/325';sofa.target='_blank';sofa.rel='noopener noreferrer';attribution.append(sofa);
 const fallback=make('p',undefined,'season-widget-help');fallback.append('Se o painel não aparecer, ');const sourceLink=make('a','consulte os destaques no Sofascore');sourceLink.href=sofa.href;sourceLink.target='_blank';sourceLink.rel='noopener noreferrer';fallback.append(sourceLink,'. As notas e a seleção dos apresentadores são avaliações independentes.');
 panels.rankings.append(rankTitle,rankIntro,frame,attribution,fallback);
 try{const source=new URL(widgetUrl);if(source.origin!=='https://widgets.sofascore.com'||source.pathname!=='/embed/unique-tournament/325/season/87678/topPlayers')throw Error('invalid-widget');frame.src=source.href;}catch{frame.hidden=true;fallback.prepend('O painel está indisponível. ');}

 const selectionTitle=make('h2','A seleção do Catimba');selectionTitle.id='season-selections-title';
 const selectionIntro=make('p','Carlinhos e Tiba escolhem os onze do campeonato. Cada um salva a sua seleção.','season-panel__intro');
 const peopleGroup=make('div',undefined,'season-people');peopleGroup.setAttribute('role','group');peopleGroup.setAttribute('aria-label','Seleção de quem?');const personButtons={};
 for(const id of people){const button=make('button',SEASON_TEAM_PEOPLE[id]);button.type='button';button.dataset.teamPerson=id;personButtons[id]=button;peopleGroup.append(button);listen(button,'click',()=>{if(busy)return;userChosePerson=true;viewed=id;notice='';render();});}
 const heading=make('div',undefined,'season-selection-heading'),ownerHeading=make('h3'),formationReadout=make('span');ownerHeading.id='season-owner';heading.append(ownerHeading,formationReadout);
 const status=make('p',undefined,'season-status');status.dataset.seasonStatus='';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const confirmed=make('p',undefined,'season-confirmed');
 const pitch=make('div',undefined,'season-pitch');pitch.dataset.seasonPitch='';pitch.setAttribute('role','group');pitch.setAttribute('aria-label','Seleção do campeonato no campinho');
 const caption=make('p','Toque em um jogador do seu campinho para editar o nome abaixo.','season-pitch-caption');
 const readonlyList=make('ol',undefined,'season-readonly-list');readonlyList.setAttribute('aria-label','Jogadores da seleção publicada');
 const form=make('form'),toolbar=make('div',undefined,'season-toolbar'),formationLabel=make('label','Formação'),formation=make('select');formation.dataset.seasonFormation='';formation.id='season-formation';
 for(const shape of Object.keys(SEASON_TEAM_FORMATIONS)){const option=make('option',shape);option.value=shape;formation.append(option);}formationLabel.append(formation);toolbar.append(formationLabel);
 const list=make('ol',undefined,'season-edit-list'),inputs=[],clubInputs=[],positionLabels=[];
 const suggestions=make('datalist');suggestions.id='season-player-suggestions';
 for(const row of candidateRows){const option=make('option');option.value=row.name;option.label=row.club;suggestions.append(option);}
 for(let index=0;index<11;index++){
  const row=make('li',undefined,'season-edit-row'),number=make('span',String(index+1),'season-edit-row__slot'),nameLabel=make('label'),nameText=make('span'),name=make('input'),clubLabel=make('label','Clube'),club=make('input');
  positionLabels.push(nameText);nameLabel.append(nameText,name);name.type='text';name.maxLength=60;name.autocomplete='off';name.dataset.seasonName=String(index);name.id=`season-player-${index}`;name.setAttribute('list',suggestions.id);club.type='text';club.maxLength=80;club.autocomplete='off';club.dataset.seasonClub=String(index);club.id=`season-club-${index}`;clubLabel.append(club);inputs.push(name);clubInputs.push(club);row.append(number,nameLabel,clubLabel);list.append(row);
  listen(name,'input',()=>editPlayer(index,'name',name.value));listen(club,'input',()=>editPlayer(index,'club',club.value));
  listen(name,'change',()=>{if(!editable()||busy||getDraft()?.pending)return;const matches=candidateRows.filter(v=>v.name.toLocaleLowerCase('pt-BR')===clean(name.value).toLocaleLowerCase('pt-BR'));if(matches.length===1){club.value=matches[0].club;editPlayer(index,'club',club.value);}});
 }
 const draftNote=make('p',undefined,'season-note'),saveRow=make('div',undefined,'season-save-row'),save=make('button','Salvar minha seleção','season-button');save.type='submit';save.dataset.seasonSave='';saveRow.append(save);
 const conflict=make('div',undefined,'season-conflict'),conflictText=make('p','A seleção online mudou desde o início do seu rascunho. Escolha como continuar.'),conflictActions=make('div');
 for(const [choice,label]of [['remote','Usar seleção publicada'],['local','Manter meu rascunho']]){const button=make('button',label);button.type='button';button.dataset.seasonConflict=choice;conflictActions.append(button);listen(button,'click',()=>resolveConflict(choice));}conflict.append(conflictText,conflictActions);
 form.append(toolbar,list,suggestions,draftNote,conflict,saveRow);
 const suggestionsNote=make('p','Digite o nome e o clube. As sugestões usam prévias já publicadas no Catimba; não são a seleção do Sofascore.','season-note');form.insertBefore?.(suggestionsNote,toolbar);
 const reload=make('button','Atualizar seleções','season-button season-button--secondary');reload.type='button';reload.dataset.seasonReload='';listen(reload,'click',()=>{if(!hasProvider){win.location?.reload?.();return;}void reloadRecords();});
 const explain=make('p','Somente Carlinhos e Tiba podem editar, cada um com a sua conta Google. Visitantes acompanham as seleções já publicadas.','season-note');
 panels.selections.append(selectionTitle,selectionIntro,peopleGroup,heading,status,confirmed,pitch,caption,readonlyList,form,reload,explain);root.replaceChildren(tabs,columns);

 function setPanel(id){activePanel=id;for(const key of ['rankings','selections']){tabButtons[key].setAttribute('aria-selected',String(key===id));tabButtons[key].tabIndex=key===id?0:-1;panels[key].dataset.active=String(key===id);}}
 function showPitch(selection,isEditable){
  const slots=seasonTeamSlots(selection.formation),rows=[];
  for(let row=3;row>=0;row--){const line=make('div',undefined,'season-pitch__row');for(const slot of slots.filter(v=>v.row===row)){
   const player=selection.players[slot.index],name=player.name||slot.label,node=make(isEditable?'button':'div',undefined,`season-player${slot.row===0?' season-player--gk':''}`);if(isEditable){node.type='button';node.setAttribute('aria-label',`Editar ${slot.label}: ${name}`);node.addEventListener('click',()=>{inputs[slot.index].focus();inputs[slot.index].scrollIntoView?.({block:'center',behavior:'smooth'});});}else node.setAttribute('aria-label',`${slot.label}: ${name}${player.club?', '+player.club:''}`);
   const disc=make('span',String(slot.index+1),'season-player__disc');disc.setAttribute('aria-hidden','true');node.append(disc,make('span',name,'season-player__name'));if(player.club)node.append(make('span',player.club,'season-player__club'));line.append(node);
  }rows.push(line);}pitch.replaceChildren(...rows);
 }
 function accountPaint(){
  let connected=false;try{connected=hasSession&&session.getSignInStatus().connected===true;}catch{}
  const signedIn=Boolean(identity)||authState==='unassigned'||authState==='error'&&connected;
  accountName.textContent=identity?SEASON_TEAM_PEOPLE[identity.participantId]:'';accountName.hidden=!identity;
  accountButton.textContent=authAction==='signout'?'Saindo…':authAction==='signin'?'Entrando…':authState==='checking'?'Conferindo…':signedIn?'Sair':!signInReady?'Preparar entrada':'Entrar com Google';
  accountButton.dataset.action=signedIn?'signout':signInReady?'signin':'prepare';accountButton.disabled=!hasSession||Boolean(authAction)||authState==='checking';
  accountStatus.textContent=authState==='unassigned'?'Sua conta não tem acesso de edição.':authState==='error'?'Não foi possível conferir o acesso.':'';accountStatus.hidden=!accountStatus.textContent;
 }
 function render(){
  if(destroyed)return;accountPaint();const draft=identity?ensureDraft():null,saved=records[viewed],canEdit=editable(),ownDraft=canEdit?draft:null,selection=ownDraft||emptySeasonDraft(saved),dirty=Boolean(ownDraft&&seasonDraftChanged(ownDraft,saved)),hasConflict=canEdit&&conflictFor(ownDraft),hasPending=Boolean(ownDraft?.pending);
  ownerHeading.textContent=`Seleção de ${SEASON_TEAM_PEOPLE[viewed]}`;formationReadout.textContent=selection.formation;for(const id of people){personButtons[id].setAttribute('aria-pressed',String(id===viewed));personButtons[id].disabled=busy;}
  form.hidden=!canEdit;readonlyList.hidden=canEdit;caption.hidden=!canEdit;formation.disabled=busy||hasPending;formation.value=selection.formation;
  const slots=seasonTeamSlots(selection.formation);
  for(let i=0;i<11;i++){positionLabels[i].textContent=slots[i].label;inputs[i].setAttribute('aria-label',`${slots[i].label}: nome do jogador`);clubInputs[i].setAttribute('aria-label',`${slots[i].label}: clube`);inputs[i].disabled=clubInputs[i].disabled=!canEdit||busy||hasPending;if(!canEdit||doc.activeElement!==inputs[i])inputs[i].value=canEdit?selection.players[i].name:'';if(!canEdit||doc.activeElement!==clubInputs[i])clubInputs[i].value=canEdit?selection.players[i].club:'';}
  showPitch(selection,canEdit&&!busy&&!hasPending);
  readonlyList.replaceChildren(...(saved?saved.players:[]).map((player,index)=>{const item=make('li');item.append(make('strong',`${index+1}. ${player.name}`),make('span',player.club));return item;}));
  confirmed.textContent=saved?`Publicada em ${new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(saved.updatedAt))} (Brasília).${dirty?' O campinho mostra seu rascunho.':''}`:'Nenhuma seleção publicada por este apresentador.';
  draftNote.textContent=hasPending?'Pedido de envio pendente. Confira ou repita o mesmo pedido antes de editar.':storageWarning?'Rascunho apenas nesta aba. Use Salvar minha seleção para publicar.':'Editar cria um rascunho neste navegador. Só Salvar minha seleção publica para todos.';
  conflict.hidden=!hasConflict||busy;save.disabled=!canEdit||busy||hasConflict||(!dirty&&!hasPending);save.textContent=busy?'Conferindo envio…':hasPending?'Conferir e tentar salvar':'Salvar minha seleção';reload.disabled=busy;reload.textContent=hasProvider?'Atualizar seleções':'Recarregar acesso';
  status.dataset.saveState=busy?'saving':hasConflict?'conflict':hasPending?'pending':dirty?'draft':saved?'saved':'empty';status.className=`season-status${noticeKind?' season-status--'+noticeKind:''}`;
  status.textContent=notice||(providerError?'Sem conexão com o serviço. A última seleção confirmada continua visível.':!serverReady?'Consultando seleções publicadas…':canEdit?(hasConflict?seasonErrorText('conflict'):hasPending?'O envio ainda precisa de confirmação.':dirty?'Meu rascunho · ainda não publicado.':saved?'Seleção confirmada online.':'Monte os onze e salve a sua seleção.'):authState==='verified'?'Esta é a seleção publicada do outro apresentador.':'Entre com a conta de Carlinhos ou Tiba para montar a sua seleção.');
 }
 function editPlayer(index,key,value){
  if(!editable()||busy)return;const draft=getDraft();if(!draft||draft.pending)return;draft.players[index][key]=value;draft.generation++;notice='';noticeKind='';persistDraft();render();
 }
 listen(formation,'change',()=>{if(!editable()||busy||getDraft()?.pending)return;const draft=getDraft();draft.formation=formation.value;draft.generation++;notice='';noticeKind='';persistDraft();render();});
 function reconcileOwn(){
  if(!identity)return;const draft=ensureDraft(),saved=records[identity.participantId];
  if(draft.pending&&saved?.mutationId===draft.pending.mutationId&&saved.revision===draft.pending.expectedRevision+1){if(!sameSelection(saved,draft.pending)){providerError=true;notice=seasonErrorText('invalid-server-data');noticeKind='error';return;}drafts.set(draftKey(identity),emptySeasonDraft(saved));store.clear(identity);if(!busy){notice='Seleção confirmada online.';noticeKind='success';}return;}
  if(!draft.pending&&(draft.generation===0||!seasonDraftChanged(draft,saved))&&draft.baseRevision!==(saved?.revision||0)){drafts.set(draftKey(identity),emptySeasonDraft(saved));store.clear(identity);}
 }
 function acceptRecords(value){const incoming=seasonSnapshot(value),next={};for(const id of people){const before=records[id],after=incoming[id];if(before&&(!after||after.revision<before.revision)){next[id]=before;continue;}if(before&&after&&before.revision===after.revision&&(before.mutationId!==after.mutationId||!sameSelection(before,after)))throw Object.assign(Error('invalid-server-data'),{code:'invalid-server-data'});next[id]=after;}records=next;serverReady=true;providerError=false;reconcileOwn();render();}
 async function reloadRecords(){
  const epoch=++loadEpoch;if(!hasProvider){providerError=true;notice='As seleções online estão indisponíveis agora.';noticeKind='error';render();return {ok:false};}
  try{const value=await provider.load();if(!destroyed&&epoch===loadEpoch){acceptRecords(value);if(noticeKind==='error'){notice='';noticeKind='';render();}}return{ok:true};}catch{if(!destroyed&&epoch===loadEpoch){providerError=true;notice='Não foi possível atualizar as seleções. Tente novamente.';noticeKind='error';render();}return{ok:false};}
 }
 function barrier(state){authEpoch++;saveEpoch++;identity=null;authState=state;authAction='';busy=false;storageWarning=false;notice='';noticeKind='';render();}
 function resolveConflict(choice){
  if(!editable()||busy)return;const draft=getDraft();if(!conflictFor(draft))return;
  if(choice==='remote'){drafts.set(draftKey(identity),emptySeasonDraft(records[viewed]));store.clear(identity);notice='Seleção publicada carregada.';noticeKind='';}
  else{draft.baseRevision=records[viewed]?.revision||0;draft.pending=null;draft.generation++;persistDraft();notice='Rascunho mantido. Salve para publicar a sua escolha.';noticeKind='';}render();
 }
 async function saveSelection(event){
  event?.preventDefault();if(!editable()||busy||conflictFor())return;
  const draft=getDraft(),captured={...identity},key=draftKey(captured),epoch=++saveEpoch,auth=authEpoch;
  try{if(!draft.pending){const value=seasonSelection(draft.formation,draft.players);draft.formation=value.formation;draft.players=value.players;draft.pending={...value,expectedRevision:draft.baseRevision,mutationId:mutation(),generation:draft.generation};persistDraft();}}
  catch(error){notice=seasonErrorText(error?.code);noticeKind='error';render();return;}
  const pending=clone(draft.pending);busy=true;notice='';noticeKind='';render();
  const current=()=>!destroyed&&epoch===saveEpoch&&auth===authEpoch&&identityKey(identity)===identityKey(captured);
  try{
   const result=await provider.save({identity:captured,expectedRevision:pending.expectedRevision,mutationId:pending.mutationId,formation:pending.formation,players:clone(pending.players)});
   if(!current())return;const validated=seasonSnapshot({...records,[captured.participantId]:result?.record});
   if(result?.ok!==true||result.record.mutationId!==pending.mutationId||result.record.revision!==pending.expectedRevision+1||!sameSelection(result.record,pending))throw Object.assign(Error('unconfirmed'),{code:'invalid-server-data'});
   const newer=records[captured.participantId]?.revision>result.record.revision;
   if(newer){const retained=drafts.get(key)||draft;retained.pending=null;retained.baseRevision=result.record.revision;retained.generation++;store.write(captured,retained);notice='Seu envio foi confirmado, mas uma versão mais recente já foi publicada. Confira antes de continuar.';noticeKind='';}
   else{records=validated;serverReady=true;providerError=false;drafts.set(key,emptySeasonDraft(result.record));store.clear(captured);notice='Seleção salva online para todos.';noticeKind='success';}
  }catch(error){if(!current())return;notice=seasonErrorText(error?.code);noticeKind='error';if(error?.code==='conflict'){await reloadRecords();}else if(['forbidden','session-changed'].includes(error?.code)){barrier('error');notice=seasonErrorText(error.code);noticeKind='error';}}
  finally{if(current()){busy=false;render();}}
 }
 listen(form,'submit',event=>{void saveSelection(event);});
 async function prepare(){
  if(!hasSession)return{ok:false};signInReady=false;accountButton.disabled=true;const epoch=authEpoch;
  try{await session.prepareSignIn();if(destroyed)return{ok:false};const status=session.getSignInStatus();signInReady=status?.status==='ready'&&status.canSignIn===true;if(epoch===authEpoch||authState!=='checking')render();return{ok:signInReady};}catch{if(!destroyed){signInReady=false;render();}return{ok:false};}
 }
 listen(accountButton,'click',()=>{
  if(accountButton.disabled||!hasSession)return;const kind=accountButton.dataset.action;if(kind==='prepare'){void prepare();return;}
  const action=++authEpoch;saveEpoch++;identity=null;busy=false;authAction=kind;authState=kind==='signin'?'authorizing':'checking';notice='';render();
  // Keep the popup in this click stack; never await preparation before calling it.
  let task;try{task=kind==='signin'?session.signIn():session.signOut();}catch{task=Promise.reject(Error('auth-action-failed'));}
  Promise.resolve(task).then(()=>{if(!destroyed&&action===authEpoch){authAction='';render();}},()=>{if(!destroyed&&action===authEpoch)barrier('error');});
 });
 function startServices(){if(hasSession){
  try{const stop=session.subscribeIdentity(value=>{
   if(destroyed)return;if(value===null){if(authState!=='unassigned')barrier('signed-out');else render();return;}
   if(!validSeasonIdentity(value)){barrier('error');return;}authEpoch++;saveEpoch++;busy=false;authAction='';identity={uid:value.uid,participantId:value.participantId};authState='verified';if(!userChosePerson||lastVerifiedKey!==identityKey(identity)){viewed=identity.participantId;userChosePerson=false;}lastVerifiedKey=identityKey(identity);ensureDraft();reconcileOwn();render();
  },()=>{if(!destroyed)barrier('error');},value=>{if(destroyed)return;if(value?.status==='ready')return;if(['checking','signed-out','unassigned'].includes(value?.status))barrier(value.status);else barrier('error');});if(typeof stop==='function')stops.push(stop);else barrier('error');}catch{barrier('error');}
 }
 if(hasProvider){try{const stop=provider.subscribe(value=>{if(!destroyed){try{acceptRecords(value);}catch{providerError=true;notice=seasonErrorText('invalid-server-data');noticeKind='error';render();}}},()=>{if(!destroyed){providerError=true;notice='Sem conexão com o serviço. A última seleção confirmada continua visível.';noticeKind='error';render();}});if(typeof stop==='function')stops.push(stop);}catch{providerError=true;}}
 return Promise.all([prepare(),reloadRecords()]).then(()=>getView());}
 const beforeUnload=event=>{const unsent=[...drafts].some(([key,draft])=>draft.pending||seasonDraftChanged(draft,records[key.slice(key.lastIndexOf('/')+1)]));if(unsent){event.preventDefault();event.returnValue='';}};listen(win,'beforeunload',beforeUnload);
 function attachService(value){if(destroyed||hasSession||hasProvider||!methods(value?.session,['prepareSignIn','getSignInStatus','getIdentity','subscribeIdentity','signIn','signOut'])||!methods(value?.provider,['load','subscribe','save']))throw TypeError('An unmounted prepared service is required.');session=value.session;provider=value.provider;hasSession=true;hasProvider=true;notice='';noticeKind='';barrier('checking');return startServices();}
 function setServiceUnavailable(){if(destroyed||hasSession||hasProvider)return false;providerError=true;authState='error';notice='O acesso às seleções está indisponível agora. Use Recarregar acesso para tentar novamente.';noticeKind='error';render();return true;}
 function setCandidates(value){if(destroyed||!Array.isArray(value))return;candidateRows.splice(0,candidateRows.length,...value.filter(v=>v&&typeof v.name==='string'&&typeof v.club==='string'&&v.name.length<=60&&v.club.length<=80).slice(0,1000));suggestions.replaceChildren(...candidateRows.map(row=>{const option=make('option');option.value=row.name;option.label=row.club;return option;}));}
 setPanel(activePanel);render();const ready=hasSession||hasProvider?startServices():Promise.resolve(getView());
 function destroy(){if(destroyed)return;destroyed=true;authEpoch++;saveEpoch++;loadEpoch++;identity=null;for(const stop of stops.splice(0))try{stop();}catch{}root.replaceChildren();accountRoot.replaceChildren();drafts.clear();}
 return{ready,getView,attachService,setServiceUnavailable,setCandidates,destroy};
}
