import {STATE_COMPETITION_SOURCE_BY_ID} from './state-competition-sources.js?v=20261130-estaduais';

const TTL=180000,memory=new Map(),pending=new Map();
let sourceCache=null,sourceTask=null;
const FIELDS=['points','played','wins','draws','losses','goalsFor','goalsAgainst','goalDifference'];
const text=(value,max=120)=>typeof value==='string'&&value.trim()&&value.length<=max?value.trim():null;
const integer=(value,signed=false)=>Number.isInteger(value)&&value>=(signed?-9999:0)&&value<=9999;
const phaseId=value=>typeof value==='string'&&/^[a-z0-9-]{1,140}$/.test(value);
const editionId=(value,season)=>typeof value==='string'&&(/^[0-9]{1,25}$/.test(value)||new RegExp(`^legacy:[a-f0-9-]{36}:${season}$`).test(value));
export function stateTableSource(value,competition){
 const source=STATE_COMPETITION_SOURCE_BY_ID[competition];if(!source)return null;
 try{const url=new URL(value);return url.href===source.sourceUrl&&url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url.href:null;}catch{return null;}
}
/** Edition and provider identity are checked before any imported row can reach the board. */
export function normalizeStateStandings(payload,{competition,season,now=Date.now()}={}){
 season=String(season??'');const source=STATE_COMPETITION_SOURCE_BY_ID[competition],updated=Date.parse(payload?.updatedAt);
 if(!source||!/^20\d{2}$/.test(season)||payload?.version!==1||!Array.isArray(payload.competitions)||payload.competitions.length>160||!Number.isFinite(updated)||updated>now+300000)return null;
 const selected=payload.competitions.filter(row=>row?.competition===competition&&row.season===season);if(selected.length!==1)return null;
 const entry=selected[0],fetched=Date.parse(entry.fetchedAt),years=[...(text(entry.editionName)||'').matchAll(/\b20\d{2}\b/g)].map(value=>value[0]);
 if(entry.provider!=='ge'||entry.sourceName!=='ge'||entry.uf!==source.uf||!stateTableSource(entry.sourceUrl,competition)||years[0]!==season||years.length>2||!editionId(entry.editionId,season)||!text(entry.editionSlug,180)||!Number.isFinite(fetched)||fetched>now+300000||!Array.isArray(entry.phases)||!entry.phases.length||entry.phases.length>32)return null;
 const seasonLabel=years.length===2?`${years[0]}/${years[1]}`:season;if(entry.seasonLabel!==seasonLabel)return null;
 const tables=[],phases=[],phaseIds=new Set();let total=0;
 for(const phase of entry.phases){
  if(!phaseId(phase?.id)||phaseIds.has(phase.id)||!text(phase.name)||!['tables','knockout'].includes(phase.kind)||!stateTableSource(phase.sourceUrl,competition)||!Array.isArray(phase.tables)||phase.tables.length>16)return null;
  phaseIds.add(phase.id);phases.push({id:phase.id,name:phase.name,kind:phase.kind,sourceUrl:phase.sourceUrl});
  if(phase.kind==='knockout'&&phase.tables.length)return null;
  for(const group of phase.tables){
   if(!text(group?.name)||!stateTableSource(group.sourceUrl,competition)||!Array.isArray(group.rows)||!group.rows.length||group.rows.length>128)return null;
   const ids=new Set(),ranks=new Set(),rows=[];
   for(const raw of group.rows){
    if(!/^\d{1,25}$/.test(raw?.teamId)||raw.teamProvider!=='ge'||raw.uf!==source.uf||!text(raw.teamName)||ids.has(raw.teamId)||(raw.rank!==null&&(!integer(raw.rank)||raw.rank<1||ranks.has(raw.rank)))||typeof raw.qualified!=='boolean'||typeof raw.qualification!=='string'||raw.qualification.length>180)return null;
    if(!FIELDS.every(field=>integer(raw[field],['points','goalDifference'].includes(field)))||raw.played!==raw.wins+raw.draws+raw.losses||raw.goalDifference!==raw.goalsFor-raw.goalsAgainst||raw.rank===null&&raw.played!==0)return null;
    ids.add(raw.teamId);if(raw.rank!==null)ranks.add(raw.rank);if(++total>4096)return null;
    rows.push({teamId:raw.teamId,teamProvider:'ge',teamName:raw.teamName,uf:source.uf,rank:raw.rank,qualified:false,qualification:raw.qualification,...Object.fromEntries(FIELDS.map(field=>[field,raw[field]]))});
   }
   tables.push({name:phase.name===group.name?phase.name:`${phase.name} · ${group.name}`,sourceUrl:entry.sourceUrl,phaseId:phase.id,rows});
  }
 }
 const matches=[];
 for(const raw of Array.isArray(entry.matches)?entry.matches.slice(0,500):[]){
  if(!/^\d{1,25}$/.test(raw?.id)||raw.provider!=='ge'||!/^20\d{2}-\d{2}-\d{2}$/.test(raw.date||'')||!/^\d{1,25}$/.test(raw.homeId)||!/^\d{1,25}$/.test(raw.awayId)||raw.homeId===raw.awayId||!text(raw.home)||!text(raw.away)||!text(raw.phase)||!['PAST','PRESENT','FUTURE'].includes(raw.state)||[raw.homeScore,raw.awayScore].some(value=>value!==null&&!integer(value)))continue;
  matches.push({id:raw.id,date:raw.date,home:raw.home,away:raw.away,homeScore:raw.homeScore,awayScore:raw.awayScore,state:raw.state,phase:raw.phase});
 }
 if(!tables.length&&!matches.length)return null;
 return {competition,season,seasonLabel,label:source.label,kind:tables.length?'tables':'knockout',tables,phases,matches,champion:null,honours:[],finalClassification:[],completed:false,stateSnapshot:true,editionId:entry.editionId,editionName:entry.editionName,sourceName:'ge',sourceUrl:entry.sourceUrl,fetchedAt:new Date(fetched).toISOString(),stale:true,message:`Edição publicada: ${entry.editionName}. Fases, grupos e números seguem a tabela do ge consultada na data abaixo.`};
}
async function readStateSnapshots(force=false){
 if(!force&&sourceCache&&Date.now()-sourceCache.checked<TTL)return sourceCache.payloads;if(sourceTask)return sourceTask;
 const task=(async()=>{try{const replies=await Promise.allSettled(['./state-tables-data.json','https://raw.githubusercontent.com/camjr1985/catimba/codex/football-feed/state-tables-data.json'].map(async url=>{const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('Tabela indisponível.');return response.json();}));const payloads=replies.filter(reply=>reply.status==='fulfilled').map(reply=>reply.value);if(payloads.length)sourceCache={checked:Date.now(),payloads};return payloads.length?payloads:sourceCache?.payloads||[];}finally{sourceTask=null;}})();sourceTask=task;return task;
}
/** Only editions with a complete validated table or identified matches become navigation choices. */
export async function fetchAvailableStateEditions({competition,force=false}={}){
 if(!STATE_COMPETITION_SOURCE_BY_ID[competition])return [];
 const payloads=await readStateSnapshots(force),editions=new Map();
 for(const payload of payloads)for(const entry of Array.isArray(payload?.competitions)?payload.competitions:[]){
  if(entry?.competition!==competition||!/^20\d{2}$/.test(entry.season))continue;
  const valid=normalizeStateStandings(payload,{competition,season:entry.season});if(!valid)continue;
  const old=editions.get(entry.season);if(!old||Date.parse(valid.fetchedAt)>Date.parse(old.fetchedAt))editions.set(entry.season,{season:valid.season,seasonLabel:valid.seasonLabel,editionName:valid.editionName,fetchedAt:valid.fetchedAt});
 }
 return [...editions.values()].sort((a,b)=>b.season.localeCompare(a.season)).slice(0,3);
}
export async function fetchStateStandings({competition,season,force=false}={}){
 if(!STATE_COMPETITION_SOURCE_BY_ID[competition])return null;const key=`${competition}:${season}`,cached=memory.get(key);
 if(!force&&cached&&Date.now()-cached.checked<TTL)return structuredClone(cached.data);
 if(pending.has(key))return pending.get(key);
 const task=(async()=>{
  try{
   const payloads=await readStateSnapshots(force),results=payloads.map(payload=>normalizeStateStandings(payload,{competition,season}));
   const data=results.filter(Boolean).sort((a,b)=>Date.parse(b.fetchedAt)-Date.parse(a.fetchedAt))[0]||cached?.data||null;
   if(data)memory.set(key,{checked:Date.now(),data});return data?structuredClone(data):null;
  }finally{pending.delete(key);}
 })();pending.set(key,task);return task;
}
