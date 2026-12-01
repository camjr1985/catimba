import {createDomainBackup} from './domain-backup.js?v=20261201-migracao-backup-1';
import {mountDomainMigration} from './domain-migration-ui.js?v=20261201-migracao-backup-1';

/** Use the portal's existing motor instance; opening the home never starts it. */
export function mountDomainMigrationAdapter(container,{loadSports,document:providedDocument,view:providedView,createBackup=createDomainBackup,mountUI=mountDomainMigration}={}){
  if(!container||typeof loadSports!=='function')throw new TypeError('A migration container and the existing motor loader are required.');
  const doc=providedDocument||container.ownerDocument,view=providedView||doc.defaultView;
  const composing=new Set();
  const compositionStart=event=>{if(/^(?:INPUT|TEXTAREA)$/.test(event.target?.tagName||''))composing.add(event.target);};
  const compositionEnd=event=>composing.delete(event.target);
  doc.addEventListener('compositionstart',compositionStart,true);doc.addEventListener('compositionend',compositionEnd,true);
  const browserValue=key=>{try{return view[key];}catch{return null;}};
  function prepare(){
    for(const field of composing)if(field.isConnected!==false)return {ok:false,pending:true};
    const editors=doc.querySelectorAll('.news-reader-editor,.match-pitches__editor');
    if(Array.from(editors).some(editor=>!editor.hidden))return {ok:false,pending:true};
    if(doc.getElementById('guest-name')?.value?.trim())return {ok:false,pending:true};
    return {ok:true,pending:false};
  }
  async function createService(){
    const motor=await loadSports(),hooks=motor?.getDomainMigrationHooks?.();
    if(!hooks||!['getCurrentState','validateState','flush'].every(key=>typeof hooks[key]==='function'))throw Error('migration-hooks-unavailable');
    return createBackup({storage:browserValue('localStorage'),indexedDB:browserValue('indexedDB'),origin:view.location.href,
      prepare,flush:()=>hooks.flush(),getCurrentState:()=>hooks.getCurrentState(),validateState:value=>hooks.validateState(value)});
  }
  const ui=mountUI(container,{createService,origin:view.location.href,document:doc});
  return {element:ui.element,open(){ui.element.open=true;const summary=ui.element.querySelector('summary');summary?.focus();summary?.scrollIntoView?.({block:'start'});},destroy(){
    doc.removeEventListener('compositionstart',compositionStart,true);doc.removeEventListener('compositionend',compositionEnd,true);composing.clear();ui.destroy();
  }};
}
