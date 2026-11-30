let snapshot=Object.freeze({items:Object.freeze([]),selectedId:'',updatedAt:null});
const listeners=new Set(),requests=new Set();
let pendingRequest=null;

export function getNewsSnapshot(){return snapshot;}
function notify(){for(const listener of [...listeners])listener(snapshot);}
export function setNewsSnapshot(next){
  const items=Object.freeze((Array.isArray(next?.items)?next.items:[]).map(item=>Object.freeze({...item})));
  const wanted=next?.selectedId||snapshot.selectedId;
  snapshot=Object.freeze({items,selectedId:items.some(item=>item.id===wanted)?wanted:items[0]?.id||'',updatedAt:next?.updatedAt||null});
  if(pendingRequest!==null&&!items.some(item=>item.id===pendingRequest))pendingRequest=null;
  notify();return snapshot;
}
export function selectNews(id){
  if(!snapshot.items.some(item=>item.id===id))return false;
  if(snapshot.selectedId!==id){snapshot=Object.freeze({...snapshot,selectedId:id});notify();}
  return true;
}
export function subscribeNews(listener){listeners.add(listener);listener(snapshot);return ()=>listeners.delete(listener);}
export function requestNewsBroadcast(id){
  if(!selectNews(id))return false;
  if(!requests.size)pendingRequest=id;
  else for(const listener of [...requests])listener(id);
  return true;
}
export function subscribeNewsBroadcastRequests(listener){
  requests.add(listener);
  if(pendingRequest!==null){const id=pendingRequest;pendingRequest=null;if(snapshot.items.some(item=>item.id===id))listener(id);}
  return ()=>requests.delete(listener);
}
