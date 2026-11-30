// Optional browser facilities must never prevent public news from being read.
const newsKey=key=>typeof key==='string'&&key.startsWith('catimba:news')&&key.length<=160;
export const safeStorage=Object.freeze({
  getItem(key){if(!newsKey(key))return null;try{return globalThis.localStorage?.getItem(key)??null;}catch{return null;}},
  setItem(key,value){if(!newsKey(key)||typeof value!=='string')return false;try{const storage=globalThis.localStorage;if(!storage)return false;storage.setItem(key,value);return storage.getItem(key)===value;}catch{return false;}},
  removeItem(key){if(!newsKey(key))return false;try{const storage=globalThis.localStorage;if(!storage)return false;storage.removeItem(key);return storage.getItem(key)===null;}catch{return false;}}
});
function abortError(message){const error=new Error(message);error.name='AbortError';return error;}
/** Includes a Promise deadline when AbortController itself is unavailable. */
async function timed(work,{timeoutMs=12000,signal:external}={}){
  const timeout=Math.min(60000,Math.max(1,Number(timeoutMs)||12000));
  let controller;try{if(typeof globalThis.AbortController==='function')controller=new globalThis.AbortController();}catch{}
  let timer,onAbort;
  try{
    if(external?.aborted)throw abortError('Consulta cancelada.');
    const deadline=new Promise((_,reject)=>{
      timer=setTimeout(()=>{controller?.abort();reject(abortError('Tempo de consulta excedido.'));},timeout);
      onAbort=()=>{controller?.abort();reject(abortError('Consulta cancelada.'));};external?.addEventListener?.('abort',onAbort,{once:true});
    });
    return await Promise.race([Promise.resolve().then(()=>work(controller?.signal||external)),deadline]);
  }finally{clearTimeout(timer);external?.removeEventListener?.('abort',onAbort);}
}
export function fetchWithTimeout(url,options={},timeoutMs=12000){
  return timed(signal=>globalThis.fetch(url,{...options,...(signal?{signal}:{})}),{timeoutMs,signal:options.signal});
}
export function requestJSON(url,{timeoutMs=12000,...options}={}){
  return timed(async signal=>{const response=await globalThis.fetch(url,{...options,...(signal?{signal}:{})});if(!response.ok)throw Error('Fonte indisponível.');return response.json();},{timeoutMs,signal:options.signal});
}
export async function copyText(value){
  if(typeof value!=='string'||value.length>10000)return false;
  try{const clipboard=globalThis.navigator?.clipboard;if(typeof clipboard?.writeText!=='function')return false;await timed(()=>clipboard.writeText(value),{timeoutMs:2500});return true;}catch{return false;}
}
