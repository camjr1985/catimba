/** Explicit, local migration UI. The service owns validation, storage and rollback. */
const DEFAULT_FILE_LIMIT=160_000_000;
const count=value=>Number.isSafeInteger(value)&&value>=0?new Intl.NumberFormat('pt-BR').format(value):'Não informado';
const reasons=Object.freeze({
  'unsupported-origin':'Abra o Catimba no endereço de origem autorizado para preparar a migração.',
  'pending-fields':'Conclua as edições abertas. Salve os rascunhos e feche os editores antes de preparar o backup.',
  'primary-choice-required':'O arquivo contém valores abertos e uma gravação diferente. Escolha qual estado principal deseja restaurar.',
  'stored-primary-absent':'O arquivo não contém uma gravação principal. Confira a opção de valores abertos na origem.',
  'conflicts':'Este navegador já contém dados diferentes. Confira os conflitos antes de escolher uma substituição.',
  'incomplete-backup':'Esta cópia está incompleta. Guarde-a para recuperação; ela não libera a migração de domínio.',
  'destination-backup-incomplete':'Não foi possível preparar uma cópia completa deste navegador. A restauração não foi confirmada.',
  'concurrent-change':'Os dados mudaram durante a conferência. Prepare uma nova cópia antes de continuar.',
  'backup-too-large':'O arquivo ultrapassa o limite permitido para a migração.',
  'busy':'Já há uma restauração em andamento. Aguarde a conferência.',
  'archive-write-failed':'Não foi possível guardar a cópia anterior. A restauração não foi confirmada.',
  'archive-verification-failed':'A cópia anterior não pôde ser conferida. A restauração não foi confirmada.',
  'import-verification-failed':'A gravação não pôde ser conferida. A migração não está confirmada.',
  'local-verification-failed':'O navegador não confirmou a gravação. A migração não está confirmada.',
});
const reasonText=reason=>Object.hasOwn(reasons,reason)?reasons[reason]:'Não foi possível concluir esta operação. Os dados precisam ser conferidos antes da troca de domínio.';
const warningText=warning=>{
  if(warning==='pending-fields')return reasonText(warning);
  if(warning==='unknown-catimba-keys')return 'Há registros do Catimba ainda não reconhecidos. Esta cópia precisa de revisão.';
  if(warning==='invalid-records-archived-not-activated')return 'Há registros guardados para revisão que não foram ativados.';
  if(warning==='concurrent-change')return reasonText(warning);
  if(/^(?:predictions|archives)-/.test(warning))return 'Uma das coleções de recuperação não pôde ser lida. Esta cópia não é completa.';
  if(/memory|runtime|flush|storage|consistency|timeout/.test(warning||''))return 'Nem todas as fontes deste navegador puderam ser conferidas. Esta cópia não é completa.';
  return 'Há uma pendência na conferência dos dados. A migração ainda não está liberada.';
};
const conflictText=key=>key==='catimba:v2'?'Palpites e campinhos':key==='catimba'?'Histórico legado':key?.startsWith('catimba:news-editorial:')?'Rascunhos das notícias':key?.startsWith('catimba:news-featured:')?'Destaques das notícias':key?.startsWith('catimba:news-club:')?'Clube preferido':key?.startsWith('catimba:live-pitch-positions:')?'Posições do campinho ao vivo':'Cópias e registros de recuperação';
const unrecognizedNames=result=>[result?.summary?.unrecognizedLocalStorageKeys,result?.unrecognizedLocalStorageKeys,result?.backup?.unrecognizedLocalStorageKeys].find(Array.isArray)?.filter(name=>typeof name==='string')||[];
function originText(value){try{const url=new globalThis.URL(value);return url.origin+(url.pathname==='/'?'/':url.pathname);}catch{return 'Origem não informada';}}
function dateText(value){const time=Date.parse(value);return Number.isFinite(time)?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(time):'Data não informada';}

export function mountDomainMigration(container,{createService,origin,document:providedDocument,URL:providedURL,Blob:providedBlob,maxFileBytes=DEFAULT_FILE_LIMIT}={}){
  if(!container||typeof createService!=='function')throw new TypeError('A migration container and service factory are required.');
  const doc=providedDocument||container.ownerDocument,view=doc?.defaultView||globalThis;
  if(!doc?.createElement)throw new TypeError('A document is required.');
  const urlApi=providedURL||view.URL||globalThis.URL,BlobType=providedBlob||view.Blob||globalThis.Blob;
  const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('details',undefined,'domain-migration'),toggle=make('summary','Migração de domínio e backup completo');
  const content=make('div',undefined,'domain-migration__content'),heading=make('h3','Guarde seus dados antes de mudar de endereço');
  const intro=make('p','Prepare o arquivo neste navegador e restaure-o no novo endereço. O backup inclui palpites, rascunhos guardados, campinhos e cópias de recuperação disponíveis.');
  const saveNotice=make('p','Conclua as edições abertas. Salve os rascunhos e feche os editores antes de preparar o backup. O botão Exportar histórico continua disponível para o arquivo antigo de palpites.','domain-migration__notice');
  let actualOrigin=origin;try{actualOrigin??=view.location?.href;}catch{}
  const currentOrigin=make('p',`Origem deste navegador: ${originText(actualOrigin)}`,'domain-migration__origin');
  const status=make('p','Nenhum backup foi preparado nesta tela.','domain-migration__status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.setAttribute('aria-atomic','true');status.tabIndex=-1;
  const warnings=make('ul',undefined,'domain-migration__warnings');warnings.hidden=true;
  const exportSection=make('section',undefined,'domain-migration__export'),exportTitle=make('h4','1. Preparar e baixar');
  const prepareButton=make('button','Preparar backup deste navegador'),downloadButton=make('button','Baixar backup'),exportPreview=make('div',undefined,'domain-migration__preview');
  prepareButton.type=downloadButton.type='button';downloadButton.hidden=true;exportPreview.hidden=true;
  const exportActions=make('div',undefined,'domain-migration__actions');exportActions.append(prepareButton,downloadButton);exportSection.append(exportTitle,exportActions,exportPreview);
  const importSection=make('section',undefined,'domain-migration__import'),importTitle=make('h4','2. Conferir e restaurar no destino');
  const fileLabel=make('label','Arquivo de migração do Catimba'),fileInput=make('input');fileInput.type='file';fileInput.accept='.json,application/json';fileInput.setAttribute('aria-label','Selecionar backup de migração');fileLabel.append(fileInput);
  const importPreview=make('div',undefined,'domain-migration__preview');importPreview.hidden=true;
  const primaryLabel=make('label','Estado principal a restaurar'),primary=make('select');primary.setAttribute('aria-label','Estado principal a restaurar');
  for(const [value,text] of [['','Escolha uma opção'],['memory','Valores abertos no navegador de origem'],['stored','Última gravação no navegador de origem']]){const option=make('option',text);option.value=value;primary.append(option);}primaryLabel.append(primary);primaryLabel.hidden=true;
  const conflictBox=make('div',undefined,'domain-migration__conflicts'),conflictList=make('ul'),replaceLabel=make('label',undefined,'domain-migration__replace'),replace=make('input');replace.type='checkbox';replace.setAttribute('aria-label','Autorizar substituição dos dados em conflito');
  replaceLabel.append(replace,make('span','Substituir os dados em conflito deste navegador pelos do arquivo. A versão anterior deve ser guardada e conferida antes da gravação.'));conflictBox.append(make('p','Há dados diferentes neste navegador:'),conflictList,replaceLabel);conflictBox.hidden=true;
  const importButton=make('button','Restaurar neste navegador'),cancelButton=make('button','Cancelar seleção'),reloadButton=make('button','Recarregar com os dados importados');
  importButton.type=cancelButton.type=reloadButton.type='button';importButton.disabled=true;cancelButton.hidden=true;reloadButton.hidden=true;
  const importActions=make('div',undefined,'domain-migration__actions');importActions.append(importButton,cancelButton,reloadButton);
  importSection.append(importTitle,make('p','Feche outras abas que estejam editando o Catimba durante a restauração.'),fileLabel,importPreview,primaryLabel,conflictBox,importActions);
  content.append(heading,intro,saveNotice,currentOrigin,status,warnings,exportSection,importSection);root.append(toggle,content);container.append(root);

  let servicePromise=null,prepared=null,selection=null,busy=false,busyKind='',disposed=false,generation=0,reloadRequired=false,activeReader=null,persistentLock=false,locked=false,lockObserver=null;
  const objectURLs=new Set(),timers=new Set(),listeners=[],outsideLocks=new Map(),fallbackLocks=new Map();
  const listen=(node,type,handler)=>{node.addEventListener(type,handler);listeners.push([node,type,handler]);};
  const setStatus=(text,kind='info',focus=false)=>{status.textContent=text;status.dataset.state=kind;if(focus)status.focus?.();};
  const showWarnings=values=>{warnings.replaceChildren();const messages=[...new Set((Array.isArray(values)?values:[]).map(warningText))];for(const text of messages)warnings.append(make('li',text));warnings.hidden=!messages.length;};
  const getService=()=>{if(!servicePromise)servicePromise=Promise.resolve().then(createService).then(service=>{if(!service||!['exportBackup','inspectBackup','importBackup'].every(key=>typeof service[key]==='function'))throw Error('service-unavailable');return service;}).catch(error=>{servicePromise=null;throw error;});return servicePromise;};
  const guardTypes=['beforeinput','keydown','pointerdown','click','submit','focusin'];
  function guardOutside(event){
    if(!locked||root.contains(event.target))return;
    // Keep browser reload available even when an incomplete restore needs review.
    if(event.type==='keydown'&&(event.key==='F5'||(event.ctrlKey||event.metaKey)&&String(event.key).toLowerCase()==='r'))return;
    event.preventDefault?.();event.stopImmediatePropagation?.();if(event.type==='focusin')status.focus?.();
  }
  function applyOutsideLock(){
    if(!locked||disposed)return;
    // Lock sibling branches, not a one-time list of controls: replacement children
    // inherit inert while the engine refreshes results or a route is rendered.
    let branch=root;
    while(branch?.parentNode){
      const parent=branch.parentNode;
      for(const sibling of Array.from(parent.children||[]))if(sibling!==branch&&!['SCRIPT','STYLE','LINK','META'].includes(sibling.tagName)){
        if('inert' in sibling){if(!outsideLocks.has(sibling)){outsideLocks.set(sibling,sibling.inert);sibling.inert=true;}}
        else for(const field of Array.from(doc.querySelectorAll?.('button,input,select,textarea')||[]))if(sibling.contains(field)&&!field.disabled){if(!fallbackLocks.has(field))fallbackLocks.set(field,field.disabled);field.disabled=true;}
      }
      if(parent===doc.body)break;branch=parent;
    }
  }
  function lockOutside(lock){
    if(lock){
      if(!locked){locked=true;for(const type of guardTypes)doc.addEventListener?.(type,guardOutside,true);if(typeof view.MutationObserver==='function'){lockObserver=new view.MutationObserver(applyOutsideLock);lockObserver.observe(doc.body,{childList:true,subtree:true});}}
      applyOutsideLock();
    }else{
      locked=false;lockObserver?.disconnect();lockObserver=null;for(const type of guardTypes)doc.removeEventListener?.(type,guardOutside,true);
      for(const [branch,previous] of outsideLocks)branch.inert=previous;outsideLocks.clear();for(const [field,previous] of fallbackLocks)field.disabled=previous;fallbackLocks.clear();
    }
  }
  function controls(){
    prepareButton.disabled=busy||reloadRequired;downloadButton.disabled=busy||reloadRequired;
    fileInput.disabled=busy||reloadRequired;primary.disabled=busy||reloadRequired;replace.disabled=busy||reloadRequired;
    importButton.disabled=busy||reloadRequired||!selection||selection.complete!==true||(!primaryLabel.hidden&&!primary.value);
    cancelButton.disabled=reloadRequired||busy&&busyKind==='import';reloadButton.disabled=busy;
    importButton.textContent=replace.checked&&!conflictBox.hidden?'Confirmar substituição':'Restaurar neste navegador';
  }
  function setBusy(value,kind=''){
    busy=value;busyKind=value?kind:'';root.setAttribute('aria-busy',String(value));
    lockOutside(persistentLock||value&&kind==='import');controls();
  }
  function preview(target,summary,complete,names=[]){
    target.replaceChildren();target.hidden=false;
    const source=summary?.source;target.append(make('p',`Origem do arquivo: ${originText(source?.origin?(source.origin+(source.path||'/')):null)}`,'domain-migration__origin'),make('p',`Preparado em: ${dateText(summary?.createdAt)}`,'domain-migration__date'));
    const metrics=make('dl',undefined,'domain-migration__metrics');
    const recovery=[summary?.predictionSnapshots,summary?.migrationArchives,summary?.localHistoryCopies];
    const recoveries=recovery.every(value=>Number.isSafeInteger(value)&&value>=0)?recovery.reduce((sum,value)=>sum+value,0):null;
    for(const [key,label,value] of [['predictions','Palpites no estado principal',summary?.predictions],['newsDrafts','Rascunhos guardados',summary?.newsDrafts],['recovery','Cópias de recuperação',recoveries]]){const metric=make('div');metric.dataset.metric=key;metric.append(make('dt',label),make('dd',count(value)));metrics.append(metric);}target.append(metrics);
    const details=make('dl',undefined,'domain-migration__counts');
    for(const [key,label] of [['completePredictions','Palpites completos'],['participants','Participantes'],['lineups','Campinhos'],['teamLineups','Escalações de equipes'],['champions','Palpites de campeão'],['livePositions','Posições do campinho ao vivo'],['localKeys','Registros locais'],['predictionSnapshots','Versões de palpites'],['migrationArchives','Arquivos de migrações anteriores']]){const row=make('div');row.append(make('dt',label),make('dd',count(summary?.[key])));details.append(row);}target.append(details);
    if(names.length){
      const review=make('details',undefined,'domain-migration__review-keys'),list=make('ul');
      review.append(make('summary','Registros a revisar'),make('p','Esses nomes ainda precisam de revisão. A migração continua bloqueada.'));
      for(const name of names){const item=make('li');item.append(make('code',name));list.append(item);}review.append(list);target.append(review);
    }
    if(summary?.predictions===0)target.append(make('p','O estado principal deste perfil tem 0 palpites com placar. Isso não comprova resgate dos dados de outro perfil; confira também as cópias de recuperação.','domain-migration__notice'));
    if(!complete)target.append(make('p','Cópia incompleta, somente para recuperação. Ela não libera a troca de domínio.','domain-migration__notice'));
  }
  function clearSelection(){selection=null;fileInput.value='';importPreview.replaceChildren();importPreview.hidden=true;primary.value='';primaryLabel.hidden=true;replace.checked=false;conflictBox.hidden=true;conflictList.replaceChildren();cancelButton.hidden=true;controls();}
  function revoke(url){try{urlApi?.revokeObjectURL?.(url);}catch{}objectURLs.delete(url);}
  async function prepareExport(){
    if(busy||reloadRequired||disposed)return;const token=++generation;prepared=null;downloadButton.hidden=true;exportPreview.hidden=true;showWarnings([]);cancelButton.hidden=false;setBusy(true,'export');setStatus('Conferindo os dados e as cópias deste navegador…');
    try{
      const service=await getService();if(disposed||token!==generation)return;
      const result=await service.exportBackup();if(disposed||token!==generation)return;
      showWarnings(result?.warnings);
      if(!result?.ok||typeof result.serialized!=='string'){setStatus(reasonText(result?.reason),'error',true);return;}
      prepared=result;preview(exportPreview,result.summary,result.complete===true,unrecognizedNames(result));downloadButton.hidden=false;downloadButton.textContent=result.complete===true?'Baixar backup':'Baixar cópia parcial';
      setStatus(result.complete===true?'Leitura concluída deste perfil. Confira a origem e os números antes de baixar.':'Nem todas as fontes puderam ser conferidas. A cópia parcial serve para recuperação; a migração não está liberada.',result.complete===true?'info':'warning',true);
    }catch{if(!disposed&&token===generation)setStatus('Não foi possível preparar o backup. Nenhum download foi solicitado.','error',true);}
    finally{if(!disposed&&token===generation){setBusy(false);cancelButton.hidden=!selection;}}
  }
  function downloadSnapshot(snapshot){
    let url;
    try{
      if(typeof BlobType!=='function'||typeof urlApi?.createObjectURL!=='function')throw Error('download-unavailable');
      url=urlApi.createObjectURL(new BlobType([snapshot.serialized],{type:'application/json;charset=utf-8'}));objectURLs.add(url);
      const anchor=make('a');anchor.href=url;anchor.download=`catimba-migracao${snapshot.complete===true?'':'-parcial'}-${Number.isFinite(Date.parse(snapshot.summary?.createdAt))?new Date(snapshot.summary.createdAt).toISOString().slice(0,10):new Date().toISOString().slice(0,10)}.json`;anchor.hidden=true;doc.body.append(anchor);anchor.click();anchor.remove();
      const timer=setTimeout(()=>{revoke(url);timers.delete(timer);},30000);timer.unref?.();timers.add(timer);
      setStatus(snapshot.complete===true?'Download solicitado. Confirme se o arquivo foi salvo antes de mudar de endereço.':'Download da cópia parcial solicitado. Guarde o arquivo para recuperação; a migração não está liberada.',snapshot.complete===true?'info':'warning',true);
    }catch{if(url)revoke(url);setStatus('O download não está disponível neste navegador. O backup não foi dado como salvo.','error',true);}
  }
  async function download(){
    if(busy||reloadRequired||!prepared||disposed)return;
    const token=++generation,wasComplete=prepared.complete===true;showWarnings([]);cancelButton.hidden=false;setBusy(true,'export');setStatus('Atualizando a cópia com os dados deste momento…');
    try{
      const service=await getService();if(disposed||token!==generation)return;
      const result=await service.exportBackup();if(disposed||token!==generation)return;showWarnings(result?.warnings);
      if(!result?.ok||typeof result.serialized!=='string'){prepared=null;downloadButton.hidden=true;setStatus(reasonText(result?.reason),'error',true);return;}
      prepared=result;preview(exportPreview,result.summary,result.complete===true,unrecognizedNames(result));downloadButton.textContent=result.complete===true?'Baixar backup':'Baixar cópia parcial';
      if(wasComplete!==(result.complete===true)){
        setStatus(result.complete===true?'A nova leitura está completa. Confira os números e solicite o download novamente.':'A nova leitura ficou incompleta. Confira os números; baixar uma cópia parcial exige uma nova ação e não libera a migração.',result.complete===true?'info':'warning',true);return;
      }
      downloadSnapshot(result);
    }catch{if(!disposed&&token===generation){prepared=null;downloadButton.hidden=true;setStatus('Não foi possível atualizar o backup. Nenhum download foi solicitado.','error',true);}}
    finally{if(!disposed&&token===generation){setBusy(false);cancelButton.hidden=!selection;}}
  }
  async function readFile(file){
    if(typeof file.text==='function')return file.text();
    if(typeof view.FileReader!=='function')throw Error('read-unavailable');
    return new Promise((resolve,reject)=>{const reader=new view.FileReader();activeReader=reader;reader.onload=()=>{activeReader=null;resolve(String(reader.result||''));};reader.onerror=reader.onabort=()=>{activeReader=null;reject(Error('file-read-failed'));};reader.readAsText(file);});
  }
  async function inspectFile(){
    if(disposed||busy&&busyKind==='import'||reloadRequired)return;
    const file=fileInput.files?.[0];if(!file)return;
    const token=++generation;selection=null;importPreview.hidden=true;primaryLabel.hidden=true;primary.value='';replace.checked=false;conflictBox.hidden=true;showWarnings([]);cancelButton.hidden=false;setBusy(true,'inspect');setStatus('Lendo o arquivo para conferir a origem e os dados…');
    try{
      if(Number.isFinite(file.size)&&file.size>maxFileBytes){setStatus(reasonText('backup-too-large'),'error',true);return;}
      const serialized=await readFile(file);if(disposed||token!==generation)return;
      const service=await getService();if(disposed||token!==generation)return;
      const result=await service.inspectBackup(serialized);if(disposed||token!==generation)return;
      if(!result?.ok){setStatus('Este arquivo de migração não pôde ser validado. Nenhum dado foi restaurado.','error',true);return;}
      selection={...result,serialized};preview(importPreview,result.summary,result.complete===true,unrecognizedNames(result));showWarnings(result.backup?.warnings||result.warnings);
      const stored=result.backup?.localStorage?.find(row=>row.key==='catimba:v2'),memory=result.backup?.memoryState?.raw;
      primaryLabel.hidden=!(typeof memory==='string'&&memory!==stored?.value);
      if(primary.children?.[2])primary.children[2].disabled=!stored;
      setStatus(result.complete===true?'Arquivo reconhecido. Confira a origem e os números; a restauração será confirmada somente após conferir a gravação.':reasonText('incomplete-backup'),result.complete===true?'info':'warning',true);
    }catch{if(!disposed&&token===generation)setStatus('Não foi possível ler este arquivo. Nenhum dado foi restaurado.','error',true);}
    finally{if(!disposed&&token===generation)setBusy(false);}
  }
  async function restore(){
    if(disposed||busy||reloadRequired||!selection||selection.complete!==true||(!primaryLabel.hidden&&!primary.value))return;
    const token=++generation,serialized=selection.serialized,policy=!conflictBox.hidden&&replace.checked?'replace':'review';
    prepared=null;downloadButton.hidden=true;exportPreview.hidden=true;showWarnings([]);setBusy(true,'import');setStatus('Guardando a cópia anterior e conferindo a restauração…');
    try{
      const service=await getService();if(disposed||token!==generation)return;
      const result=await service.importBackup(serialized,{conflictPolicy:policy,...(primary.value?{primarySource:primary.value}:{}),allowIncomplete:false});
      if(disposed||token!==generation)return;showWarnings(result?.warnings);
      if(result?.summary)preview(importPreview,result.summary,true,unrecognizedNames(result));
      if(result?.ok===true&&result.confirmed===true&&result.needsReview!==true){
        reloadRequired=true;persistentLock=true;reloadButton.hidden=false;reloadButton.textContent='Recarregar com os dados importados';conflictBox.hidden=true;setStatus('Gravação e cópias conferidas. A edição fica bloqueada até recarregar o portal para usar os dados importados.','success',true);return;
      }
      if(result?.reloadRequired||result?.rolledBack===false){reloadRequired=true;persistentLock=true;reloadButton.hidden=false;reloadButton.textContent='Recarregar para conferir';}
      if(result?.reason==='primary-choice-required'){primaryLabel.hidden=false;setStatus(reasonText(result.reason),'warning',true);return;}
      if(result?.reason==='conflicts'){
        replace.checked=false;conflictList.replaceChildren();const keys=Array.isArray(result.conflicts)?result.conflicts:[];
        for(const text of [...new Set(keys.map(conflictText))])conflictList.append(make('li',text));conflictBox.hidden=false;setStatus(reasonText(result.reason),'warning',true);return;
      }
      const text=result?.ok===true&&result.needsReview===true?'Há registros guardados para revisão que não foram ativados. A migração não está confirmada.':reasonText(result?.reason);
      const recovery=result?.rolledBack===false?' A recuperação automática também precisa de conferência; não continue a troca de domínio.':result?.rolledBack===true?' A tentativa foi desfeita e os dados anteriores foram conferidos.':'';
      setStatus(text+recovery,result?.needsReview||result?.ok?'warning':'error',true);
    }catch{if(!disposed&&token===generation)setStatus('A restauração não pôde ser confirmada. Não continue a troca de domínio sem conferir os dados.','error',true);}
    finally{if(!disposed&&token===generation)setBusy(false);}
  }
  listen(toggle,'click',event=>{if(root.open&&(busyKind==='import'||reloadRequired)){event.preventDefault();status.focus?.();}});
  listen(prepareButton,'click',prepareExport);listen(downloadButton,'click',download);listen(fileInput,'change',inspectFile);
  listen(fileInput,'cancel',()=>{if(!busy)setStatus('Seleção de arquivo cancelada. Nenhum dado foi restaurado.');});
  listen(primary,'change',controls);listen(replace,'change',controls);listen(importButton,'click',restore);
  listen(cancelButton,'click',()=>{if(busy&&busyKind==='import')return;++generation;try{activeReader?.abort();}catch{}activeReader=null;setBusy(false);clearSelection();prepared=null;downloadButton.hidden=true;exportPreview.hidden=true;showWarnings([]);setStatus('Preparação e seleção canceladas. Nenhum dado foi restaurado.','info',true);});
  listen(reloadButton,'click',()=>{if(reloadRequired&&!busy)try{view.location?.reload?.();}catch{setStatus('Recarregue o portal pelo navegador para conferir os dados importados.','info',true);}});
  controls();
  return {element:root,destroy(){disposed=true;++generation;try{activeReader?.abort();}catch{}lockOutside(false);for(const timer of timers)clearTimeout(timer);timers.clear();for(const url of [...objectURLs])revoke(url);for(const [node,type,handler] of listeners)node.removeEventListener?.(type,handler);root.remove();}};
}
