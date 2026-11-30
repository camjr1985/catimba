const VERSION_PATTERN=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const THROTTLE_MS=60000,POLL_MS=300000,TIMEOUT_MS=8000;
const validVersion=value=>typeof value==='string'&&value===value.trim()&&VERSION_PATTERN.test(value);

/** An optional update notice. Reading and editing never trigger a reload. */
export function mountSiteUpdateNotice(doc,{view=doc?.defaultView||globalThis,fetcher,versionUrl=new URL('./site-version.json',import.meta.url),now=Date.now}={}){
  const inert={check:()=>Promise.resolve(false),destroy(){},get notice(){return null;}};
  let version,manifest,origin;
  try{
    const meta=doc?.querySelector?.('meta[name="catimba:version"]');
    version=meta?.content||meta?.getAttribute?.('content');
    const current=new URL(view.location.href);origin=current.origin;
    manifest=new URL(versionUrl,current);
    if(!validVersion(version)||!doc.body||!['https:','http:'].includes(current.protocol)||manifest.origin!==origin||manifest.username||manifest.password)return inert;
  }catch{return inert;}
  const request=fetcher||(typeof view.fetch==='function'?view.fetch.bind(view):null);
  if(typeof request!=='function')return inert;
  const timer=(name)=>typeof view[name]==='function'?view[name].bind(view):typeof globalThis[name]==='function'?globalThis[name].bind(globalThis):null;
  const later=timer('setTimeout'),cancelLater=timer('clearTimeout'),repeat=timer('setInterval'),cancelRepeat=timer('clearInterval');
  if(!later||!cancelLater)return inert;
  let destroyed=false,lastAttempt=-Infinity,running=null,notice=null,poll=null,deadlineTimer=null,controller=null,cancelPending=null;
  const deferred=new Set();
  const removeNotice=()=>{notice?.remove?.();notice=null;};
  function show(next){
    if(destroyed)return;
    if(next===version||deferred.has(next)){removeNotice();return;}
    if(notice?.dataset.version===next)return;
    removeNotice();
    const node=doc.createElement('aside');node.className='site-update-notice';node.dataset.version=next;node.setAttribute('role','status');node.setAttribute('aria-live','polite');
    const message=doc.createElement('p');message.textContent='Nova versão disponível. Atualize quando terminar sua edição.';
    const update=doc.createElement('button');update.type='button';update.textContent='Atualizar agora';
    const dismiss=doc.createElement('button');dismiss.type='button';dismiss.textContent='Agora não';
    update.addEventListener('click',()=>{
      try{
        const destination=new URL(view.location.href);if(destination.origin!==origin)return;
        destination.searchParams.set('versao',next);
        if(typeof view.location.assign==='function')view.location.assign(destination.href);else view.location.href=destination.href;
      }catch{message.textContent='Não foi possível atualizar agora. Você pode continuar usando o portal.';}
    });
    dismiss.addEventListener('click',()=>{deferred.add(next);removeNotice();});
    node.append(message,update,dismiss);notice=node;
    if(typeof doc.body.prepend==='function')doc.body.prepend(node);else doc.body.append(node);
  }
  async function load(){
    let deadline;
    try{
      const Controller=view.AbortController||globalThis.AbortController;
      try{if(typeof Controller==='function')controller=new Controller();}catch{}
      deadline=new Promise((_,reject)=>{
        cancelPending=()=>reject(Error('Update check cancelled'));
        deadlineTimer=later(()=>{controller?.abort?.();reject(Error('Update check timed out'));},TIMEOUT_MS);
      });
      const url=new URL(manifest);url.searchParams.set('_catimba_check',String(now()));
      const response=await Promise.race([Promise.resolve().then(()=>request(url.href,{cache:'no-store',credentials:'same-origin',...(controller?{signal:controller.signal}:{})})),deadline]);
      if(!response?.ok||destroyed)return false;
      if(response.url){const final=new URL(response.url);if(final.origin!==origin||final.username||final.password)return false;}
      const source=await Promise.race([response.text(),deadline]);
      if(destroyed||typeof source!=='string'||source.length>2048)return false;
      const payload=JSON.parse(source);
      if(!payload||Array.isArray(payload)||!validVersion(payload.version))return false;
      show(payload.version);return true;
    }catch{return false;}
    finally{if(deadlineTimer!==null)cancelLater(deadlineTimer);deadlineTimer=null;controller=null;cancelPending=null;}
  }
  function check(){
    if(destroyed||doc.hidden||view.navigator?.onLine===false)return Promise.resolve(false);
    if(running)return running;
    const at=Number(now()),elapsed=at-lastAttempt;
    if(!Number.isFinite(at)||elapsed>=0&&elapsed<THROTTLE_MS)return Promise.resolve(false);
    lastAttempt=at;running=load().finally(()=>{running=null;});return running;
  }
  const onReturn=()=>{void check();};
  view.addEventListener?.('focus',onReturn);view.addEventListener?.('pageshow',onReturn);doc.addEventListener?.('visibilitychange',onReturn);
  if(repeat&&cancelRepeat)poll=repeat(onReturn,POLL_MS);
  void check();
  return {check,get notice(){return notice;},destroy(){
    if(destroyed)return;destroyed=true;
    view.removeEventListener?.('focus',onReturn);view.removeEventListener?.('pageshow',onReturn);doc.removeEventListener?.('visibilitychange',onReturn);
    if(poll!==null)cancelRepeat(poll);controller?.abort?.();cancelPending?.();
    if(deadlineTimer!==null)cancelLater(deadlineTimer);removeNotice();
  }};
}

if(typeof document!=='undefined')mountSiteUpdateNotice(document);
