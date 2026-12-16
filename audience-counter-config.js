// Public counter identifiers; no credentials. The old confirmed total is a
// separate historical observation. The displayed registered total adds it once;
// the external counter, caches and lastKnown snapshots retain only the new count.
const key='catimbafutebol_com_br_sessions_20261216_85f57281';
export const PUBLIC_VISITS=Object.freeze({
 provider:'Count API',key,startedAt:'2026-12-16',
 readUrl:'https://countapi.mileshilliard.com/api/v1/get/'+key,
 incrementUrl:'https://countapi.mileshilliard.com/api/v1/hit/'+key,
 sessionKey:'catimba:audience:visit-session:20261216:v1',
 cacheKey:'catimba:audience:visits-last-valid:20261216:v1',
 legacy:Object.freeze({provider:'CounterAPI.com',counter:'https://counterapi.com/api/camjr1985.github.io/view/catimba-visits-since-20261130',startedAt:'2026-11-30',value:123,checkedAt:'2026-12-03T22:44:44.281Z'})
});
export function parsePublicVisitCount(data){
 if(!data||data.key!==key||!['string','number'].includes(typeof data.value)||!/^\d+$/.test(String(data.value)))throw Error('Contagem inválida');
 const value=Number(data.value);registeredVisitTotal(value);return value;
}
export function registeredVisitTotal(value){
 if(!Number.isSafeInteger(value)||value<0||value>Number.MAX_SAFE_INTEGER-PUBLIC_VISITS.legacy.value)throw Error('Contagem inválida');
 return PUBLIC_VISITS.legacy.value+value;
}
export function validVisitSnapshot(value,now=Date.now()){
 return value?.version===1&&value.counter===PUBLIC_VISITS.readUrl&&Number.isSafeInteger(value.value)&&value.value>=0&&value.value<=Number.MAX_SAFE_INTEGER-PUBLIC_VISITS.legacy.value&&typeof value.checkedAt==='string'&&Number.isFinite(Date.parse(value.checkedAt))&&Date.parse(value.checkedAt)<=now+300000;
}
