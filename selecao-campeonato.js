import {mountSeasonTeamPage} from './season-team-page.js?v=20261203-selecao-1';
import {loadIntegratedSharedService} from './shared-picks/shared-picks-service.js?v=20261202-google-popup-1';
import {SHARED_PICKS_CONFIG} from './shared-picks/shared-picks-config.js?v=20261202-palpites-1';
import {loadPinnedFirebaseSdk} from './shared-picks/firebase-sdk-loader.js?v=20261202-google-popup-1';
import {createSeasonTeamProvider} from './season-team-provider.js?v=20261203-selecao-1';

async function suggestions(){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
 try{const response=await fetch('./probable-lineups-data.json',{signal:controller.signal,cache:'no-cache'});if(!response.ok)throw Error('unavailable');const text=await response.text();if(text.length>2000000)throw Error('too-large');const value=JSON.parse(text),result=[],seen=new Set();if(value?.version!==1||value.competition!=='brasileirao'||value.season!=='2026'||!Array.isArray(value.matches))return[];for(const match of value.matches.slice(0,100))for(const team of Array.isArray(match?.teams)?match.teams.slice(0,2):[])for(const player of Array.isArray(team?.players)?team.players.slice(0,30):[]){if(typeof player?.name!=='string'||typeof team?.name!=='string')continue;const row={name:player.name,club:team.name},key=JSON.stringify(row);if(!seen.has(key)){seen.add(key);result.push(row);}}return result;}catch{return [];}finally{clearTimeout(timer);}
}
let mounted;
function finite(task,milliseconds=15000){let timer;return Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('service-timeout')),milliseconds);})]).finally(()=>clearTimeout(timer));}
async function boot(){
 let storage=null;try{storage=window.localStorage;}catch{}
 mounted=mountSeasonTeamPage({document,storage});
 void suggestions().then(value=>mounted?.setCandidates(value));
 try{
  const [service,sdk]=await finite(Promise.all([loadIntegratedSharedService({roomId:SHARED_PICKS_CONFIG.roomId,fixtureIds:[...SHARED_PICKS_CONFIG.fixtureIds]}),loadPinnedFirebaseSdk()]));
  const db=sdk.getFirestore(sdk.getApp('catimba-shared-picks'));
  const provider=createSeasonTeamProvider({sdk,db,session:service.session});
  await mounted.attachService({session:service.session,provider});
 }catch{mounted?.setServiceUnavailable();}
}
void boot();
window.addEventListener('pagehide',event=>{if(!event.persisted)mounted?.destroy();});
