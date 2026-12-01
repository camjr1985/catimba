// Isolated browser fixture. No Firebase SDK, accounts or external transport.
import {createSharedPicksIntegration} from './shared-picks-integration.js';
import {createSharedPicksDraftStore} from './shared-picks-draft-store.js';
export async function mountIsolatedSharedQA({appHooks:realHooks,container:realContainer,fixtures:realFixtures,runtimeOnly=false}={}){
const copy=value=>JSON.parse(JSON.stringify(value));
const fixtures=realFixtures?copy(realFixtures):Array.from({length:20},(_,i)=>({id:`brasileirao:2026:cbf:${901001+i}`,competition:'brasileirao',season:'2026',round:i<10?'38':'37',home:`Equipe QA ${i+1}`,away:`Visitante QA ${i+1}`}));
const fixtureIds=fixtures.map(row=>row.id);
const roster=[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}];
let round='38',selectionRevision=1,authIdentity=null,authStatus='signed-out',prepared=false,signInPrepared=false;
let sequence=0,policy=null,lease=null,delay=0,loseAck=0,holdRelease=null,holdCall=0,sticky=false;
const selectionListeners=new Set(),sessionListeners=new Set(),serverListeners=new Set(),records=new Map(),receipts=new Map(),calls=[];
const inputs=new Map(),outputs=new Map();
const serverKey='qa-isolated-shared-picks-server';
const savedServer=JSON.parse(sessionStorage.getItem(serverKey)||'null');
if(savedServer){for(const [key,value]of savedServer.records)records.set(key,value);for(const [key,value]of savedServer.receipts)receipts.set(key,value);sequence=savedServer.sequence;}
function persistServer(){sessionStorage.setItem(serverKey,JSON.stringify({records:[...records],receipts:[...receipts],sequence}));}
function selection(){const rows=fixtures.filter(row=>row.round===round);return{revision:selectionRevision,competition:'brasileirao',season:'2026',round,matchIds:rows.map(row=>row.id),fixtures:copy(rows)};}
function serverSnapshot(roomId){return{version:1,roomId,sequence:++sequence,participants:copy(roster),records:copy([...records.values()]),serverConfirmed:true};}
function broadcast(){const value=serverSnapshot('qa-shared');for(const listener of serverListeners)listener.next(copy(value));}
function updateInputs(){
 const allowed=policy?.status==='verified'&&policy.canEdit===true;
 const drafts=new Map((policy?.ownDrafts||[]).map(row=>[row.matchId,row.score]));
 for(const [key,pair]of inputs){
  const [participantId,id]=JSON.parse(key),current=policy?.confirmedPredictions?.[id]?.[participantId]||[null,null];
  const own=allowed&&participantId===policy.participantId;
  const score=own&&drafts.has(id)?drafts.get(id):current;
  pair.forEach((input,index)=>{input.disabled=!own;const value=score[index]===null?'':String(score[index]);if(document.activeElement!==input||!own)input.value=value;});
  outputs.get(key).textContent=current.every(n=>n===null)?'Sem palpite confirmado':`${current[0]??'—'} × ${current[1]??'—'}`;
 }
}
function draw(){
 const root=document.querySelector('#qa-games');root.textContent='';inputs.clear();outputs.clear();
 for(const row of selection().fixtures){
  const card=document.createElement('article');card.className='qa-game';card.dataset.match=row.id;
  const title=document.createElement('h2');title.textContent=`${row.home} × ${row.away}`;card.append(title);
  for(const person of roster){
   const line=document.createElement('div');line.className='qa-person';line.dataset.participant=person.id;
   const label=document.createElement('label');label.textContent=person.name;line.append(label);
   const pair=[0,1].map(side=>{const input=document.createElement('input');input.type='number';input.inputMode='numeric';input.min='0';input.max='99';input.setAttribute('aria-label',`${person.name}: ${side?'visitante':'mandante'} de ${row.home}`);line.append(input);return input;});
   const key=JSON.stringify([person.id,row.id]),output=document.createElement('output');output.setAttribute('aria-label',`Confirmado de ${person.name}`);line.append(output);inputs.set(key,pair);outputs.set(key,output);
   const context=()=>({participantId:person.id,matchId:row.id,contextId:policy?.contextId,selection:selection()});
   pair.forEach(input=>input.addEventListener('change',()=>{if(!policy||policy.status!=='verified'||policy.participantId!==person.id||!policy.canEdit||!policy.canEditCallback(context()))return;policy.onDraft({...context(),score:pair.map(node=>node.value===''?null:Number(node.value))});}));
   card.append(line);
  }
  root.append(card);
 }
 updateInputs();
}
const syntheticHooks={
 getSelection:selection,getCanonicalFixtures:()=>copy(fixtures),
 subscribeSelection(next){selectionListeners.add(next);next(selection());return()=>selectionListeners.delete(next);},
 installSharedPolicy(options){sticky=true;lease={};policy={...options,canEditCallback:options.canEdit,status:'checking',canEdit:false,ownDrafts:[],confirmedPredictions:{}};updateInputs();return lease;},
 updateSharedPolicy(token,value){if(token!==lease)return false;policy={...policy,...value};updateInputs();return true;},
 removeSharedPolicy(token){if(token!==lease)return false;policy=null;updateInputs();return true;},
 getBackupStatus:()=>({sharedAuthoringUnsupported:sticky})
};
function authPublish(status,identity=null){authStatus=status;authIdentity=identity;for(const listener of [...sessionListeners]){listener.status({status});if(status==='ready')listener.next(copy(identity));else if(status==='signed-out')listener.next(null);else if(status==='error')listener.error(Error('Injected Auth failure'));}}
const session={
 async prepareSignIn(){prepared=true;return{status:'ready',canSignIn:true};},getSignInStatus:()=>({status:prepared?'ready':'unprepared',canSignIn:prepared}),
 signIn(){signInPrepared=prepared;if(!prepared)throw Error('auth-not-prepared');authPublish('checking');return Promise.resolve().then(()=>{authPublish('ready',{uid:'qa-carlinhos',participantId:'carlinhos'});return copy(authIdentity);});},
 signOut(){authPublish('signed-out');return Promise.resolve();},
 getIdentity:async()=>authStatus==='ready'?copy(authIdentity):null,
 subscribeIdentity(next,error,status){const listener={next,error,status};sessionListeners.add(listener);status({status:authStatus});if(authStatus==='ready')next(copy(authIdentity));else if(authStatus==='signed-out')next(null);return()=>sessionListeners.delete(listener);}
};
const provider={
 maxPatches:4,load:async({roomId})=>serverSnapshot(roomId),subscribe({roomId},next,error){const listener={roomId,next,error};serverListeners.add(listener);return()=>serverListeners.delete(listener);},
 async commit(request){
  const sender=copy(authIdentity);calls.push(copy(request));
  if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
  if(holdRelease===false&&(!holdCall||calls.length===holdCall))await new Promise(resolve=>{holdRelease=resolve;});
  const envelope={serverConfirmed:true,roomId:request.roomId,participantId:request.participantId,mutationId:request.mutationId};
  if(!sender||request.participantId!==sender.participantId)return{ok:false,...envelope,code:'forbidden'};
  if(request.patches.length>4||request.patches.some(row=>!fixtureIds.includes(row.matchId)))return{ok:false,...envelope,code:'invalid'};
  const key=JSON.stringify([sender.uid,request.roomId,request.mutationId]),prior=receipts.get(key);
  if(prior){if(prior.fingerprint!==JSON.stringify(request))return{ok:false,...envelope,code:'invalid'};return copy(prior.ack);}
  if(request.patches.some(row=>(records.get(`${request.participantId}/${row.matchId}`)?.revision||0)!==row.expectedRevision))return{ok:false,...envelope,code:'conflict',snapshot:serverSnapshot(request.roomId)};
  const next=request.patches.map(row=>({participantId:request.participantId,matchId:row.matchId,revision:row.expectedRevision+1,score:copy(row.score)}));
  next.forEach(row=>records.set(`${row.participantId}/${row.matchId}`,row));const ack={ok:true,...envelope,records:next};receipts.set(key,{fingerprint:JSON.stringify(request),ack:copy(ack)});persistServer();broadcast();
  if(loseAck&&calls.length===loseAck){loseAck=0;throw Error('Injected lost ACK');}return ack;
 }
};
if(!realHooks&&!runtimeOnly)draw();
const bridge=runtimeOnly?null:createSharedPicksIntegration({appHooks:realHooks||syntheticHooks,session,provider,fixtureIds,roomId:'qa-shared',draftStore:createSharedPicksDraftStore({storage:localStorage}),container:realContainer||document.querySelector('#shared-panel'),describeMatch:id=>{const row=fixtures.find(row=>row.id===id);return row?`${row.home} × ${row.away}`:id;},describePendingRound:ids=>`rodada ${fixtures.find(row=>ids.includes(row.id))?.round||''}`});
const qa={bridge,session,provider,fixtures:copy(fixtures),ready:false,calls,fixtureIds,
 auth(status,person='carlinhos'){authPublish(status,status==='ready'?{uid:`qa-${person}`,participantId:person}:null);},
 chooseRound(value){if(realHooks)throw Error('Use the real portal selection controls');round=String(value);selectionRevision++;draw();for(const next of selectionListeners)next(selection());},
 remote(person,index,score){const id=fixtureIds[index],key=`${person}/${id}`;records.set(key,{participantId:person,matchId:id,revision:(records.get(key)?.revision||0)+1,score:copy(score)});persistServer();broadcast();},
 setDelay(value){delay=value;},loseAckAt(value){loseAck=value;},hold(){holdCall=0;holdRelease=false;},holdAt(index){holdCall=index;holdRelease=false;},release(){const release=holdRelease;holdRelease=null;holdCall=0;if(typeof release==='function')release();},
 get signInPrepared(){return signInPrepared;},get policy(){return copy({...policy,canEditCallback:undefined,onDraft:undefined});},get records(){return copy([...records.values()]);},get sticky(){return sticky;}
};
await bridge?.ready;qa.ready=true;return qa;
}
if(document.querySelector('#qa-games'))window.qa=await mountIsolatedSharedQA();
