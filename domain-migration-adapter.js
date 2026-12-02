import {createDomainBackup} from './domain-backup.js?v=20261201-migracao-backup-2';
import {mountDomainMigration} from './domain-migration-ui.js?v=20261201-migracao-backup-2';

/** Use the portal's existing motor instance; opening the home never starts it. */
export function mountDomainMigrationAdapter(container,{loadSports,document:providedDocument,view:providedView,createBackup=createDomainBackup,mountUI=mountDomainMigration}={}){
  if(!container||typeof loadSports!=='function')throw new TypeError('A migration container and the existing motor loader are required.');
  const doc=providedDocument||container.ownerDocument,view=providedView||doc.defaultView;
  // Staging overlay: consult the same existing motor on each preparation and
  // flush. The backup format does not yet include shared authoring buckets.
  let sharedNotice=null,lastMotor=null;
  const sharedCopy='Os novos rascunhos do modo compartilhado ainda não entram na ferramenta atual. O histórico local deste navegador é separado. Esta cópia é parcial e não permite restaurar dados nesta tela, mesmo após sair da conta. Salvar online não torna o backup completo.';
  function sharedBackupGate(motor){
    let status='unavailable';
    try{
      const getHooks=motor?.getSharedPicksHooks;
      if(!('getSharedPicksHooks' in motor))status='legacy';
      else if(typeof getHooks==='function'){
        const hooks=getHooks.call(motor);
        if(hooks&&typeof hooks.then==='function')void Promise.resolve(hooks).catch(()=>{});
        else{
          const result=typeof hooks?.getBackupStatus==='function'?hooks.getBackupStatus():null;
          if(result&&typeof result.then==='function')void Promise.resolve(result).catch(()=>{});
          else if(result?.sharedAuthoringUnsupported===false)status='available';
          else if(result?.sharedAuthoringUnsupported===true)status='unsupported';
        }
      }
    }catch{status='unavailable';}
    if(sharedNotice){
      sharedNotice.hidden=status==='legacy'||status==='available';
      sharedNotice.dataset.sharedBackupGate=status;
      sharedNotice.textContent=status==='unavailable'?'Não foi possível conferir o suporte ao backup dos rascunhos compartilhados. A cópia não será marcada como completa e a restauração fica bloqueada. '+sharedCopy:sharedCopy;
    }
    return status==='unsupported'||status==='unavailable';
  }
  const composing=new Set();
  const compositionStart=event=>{if(/^(?:INPUT|TEXTAREA)$/.test(event.target?.tagName||''))composing.add(event.target);};
  const compositionEnd=event=>composing.delete(event.target);
  doc.addEventListener('compositionstart',compositionStart,true);doc.addEventListener('compositionend',compositionEnd,true);
  const browserValue=key=>{try{return view[key];}catch{return null;}};
  function prepare(motor){
    if(sharedBackupGate(motor))return {ok:false,pending:true};
    for(const field of composing)if(field.isConnected!==false)return {ok:false,pending:true};
    const editors=doc.querySelectorAll('.news-reader-editor,.match-pitches__editor');
    if(Array.from(editors).some(editor=>!editor.hidden))return {ok:false,pending:true};
    if(doc.getElementById('guest-name')?.value?.trim())return {ok:false,pending:true};
    return {ok:true,pending:false};
  }
  async function createService(){
    const motor=await loadSports(),hooks=motor?.getDomainMigrationHooks?.();
    if(!hooks||!['getCurrentState','validateState','flush'].every(key=>typeof hooks[key]==='function'))throw Error('migration-hooks-unavailable');
    lastMotor=motor;sharedBackupGate(motor);
    return createBackup({storage:browserValue('localStorage'),indexedDB:browserValue('indexedDB'),origin:view.location.href,
      prepare:()=>prepare(motor),flush:async()=>{
        if(sharedBackupGate(motor))throw Error('shared-authoring-backup-unsupported');
        const result=await hooks.flush();
        if(sharedBackupGate(motor))throw Error('shared-authoring-backup-unsupported');
        return result;
      },getCurrentState:()=>hooks.getCurrentState(),validateState:value=>hooks.validateState(value)});
  }
  const ui=mountUI(container,{createService,origin:view.location.href,document:doc});
  const sharedPresentation=doc.body?.dataset?.picksMode==='shared';
  if(sharedPresentation){
    const content=ui.element.querySelector('.domain-migration__content'),summary=ui.element.querySelector('summary'),heading=content?.querySelector('h3'),paragraphs=Array.from(content?.children||[]).filter(node=>node.tagName==='P');
    if(summary)summary.textContent='Dados deste navegador';if(heading)heading.textContent='Cópia dos dados locais';
    if(paragraphs[0])paragraphs[0].textContent='O histórico local deste navegador é separado dos palpites publicados. Os novos rascunhos do modo compartilhado ainda não entram nesta cópia.';
    if(paragraphs[1])paragraphs[1].textContent='Conclua edições abertas antes de preparar uma cópia local. O arquivo não será confirmado como backup completo dos palpites compartilhados.';
  }
  sharedNotice=doc.createElement('p');sharedNotice.className='domain-migration__notice';sharedNotice.hidden=!sharedPresentation;
  sharedNotice.dataset.sharedBackupGate='unchecked';sharedNotice.textContent=sharedCopy;
  (ui.element.querySelector('.domain-migration__content')||ui.element).append(sharedNotice);
  if(lastMotor)sharedBackupGate(lastMotor);
  return {element:ui.element,open(){if(lastMotor)sharedBackupGate(lastMotor);ui.element.open=true;const summary=ui.element.querySelector('summary');summary?.focus();summary?.scrollIntoView?.({block:'start'});},destroy(){
    doc.removeEventListener('compositionstart',compositionStart,true);doc.removeEventListener('compositionend',compositionEnd,true);composing.clear();ui.destroy();
  }};
}
