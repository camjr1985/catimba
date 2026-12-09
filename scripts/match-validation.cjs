'use strict';
// Transport-independent comparison. Only an authorized secondary snapshot may enter this contract.
const text=v=>typeof v==='string'&&v.trim().length<=160?v.trim():'';
function identity(row){
 if(!row||!text(row.competition)||!/^20\d{2}$/.test(String(row.season))||!text(row.eventKey)||!text(row.homeKey)||!text(row.awayKey)||row.homeKey===row.awayKey)return null;
 const kickoff=Date.parse(row.kickoff);return Number.isFinite(kickoff)?JSON.stringify([row.competition,String(row.season),kickoff,row.eventKey,row.homeKey,row.awayKey]):null;
}
function compareMatch(primary,secondary,{now=Date.now(),maxAgeMs=120000,maxSkewMs=60000,authorized=false}={}){
 const result={status:'not-checked',checkedAt:new Date(now).toISOString(),fields:[]};
 if(authorized!==true)return {...result,reason:'authorized-secondary-source-required'};
 if(!identity(primary)||identity(primary)!==identity(secondary))return {...result,reason:'match-identity-mismatch'};
 const a=Date.parse(primary.observedAt),b=Date.parse(secondary.observedAt);
 if(!Number.isFinite(a)||!Number.isFinite(b)||a>now||b>now||now-a>maxAgeMs||now-b>maxAgeMs||Math.abs(a-b)>maxSkewMs)return {...result,status:'stale',reason:'snapshots-not-contemporaneous'};
 for(const field of ['homeScore','awayScore','homeYellowCards','awayYellowCards','homeRedCards','awayRedCards']){
  if([primary[field],secondary[field]].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=100))result.fields.push({field,equal:primary[field]===secondary[field]});
 }
 if(['pre','in','post'].includes(primary.state)&&['pre','in','post'].includes(secondary.state))result.fields.push({field:'state',equal:primary.state===secondary.state});
 const events=list=>Array.isArray(list)&&list.every(e=>e&&['goal','yellow','red'].includes(e.type)&&['home','away'].includes(e.side)&&text(e.playerKey)&&text(e.minute))?list.map(e=>JSON.stringify([e.type,e.side,e.playerKey,e.minute])).sort():null;
 const ea=events(primary.events),eb=events(secondary.events);
 if(ea&&eb&&primary.eventsComplete===true&&secondary.eventsComplete===true)result.fields.push({field:'events',equal:JSON.stringify(ea)===JSON.stringify(eb)});
 // A partial event list or one common field cannot certify the entire match.
 const complete=['homeScore','awayScore','state','events'].every(field=>result.fields.some(row=>row.field===field));
 return {...result,status:result.fields.some(row=>!row.equal)?'divergent':complete?'consistent':'not-checked',reason:complete?'compared-fields-only':'insufficient-common-fields'};
}
function mayCheck(cache,key,{now=Date.now(),cooldownMs=300000,dailyLimit=40}={}){
 const day=new Date(now).toISOString().slice(0,10),last=Date.parse(cache?.matches?.[key]);
 if(cache?.day===day&&(!Number.isSafeInteger(cache.queries)||cache.queries<0||cache.queries>=dailyLimit))return false;
 return !Number.isFinite(last)||last<=now&&now-last>=cooldownMs;
}
module.exports={identity,compareMatch,mayCheck};
