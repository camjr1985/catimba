import {normalizeBorderoValues} from './bordero-values.js?v=84';
import {fetchUEFAReports,findUEFAMatchReport} from './uefa-match-reports.js?v=84';
import {canonicalTeamKey} from './match-results.js?v=d1207';
import {resolveTeamUF} from './football-regions.js?v=20261130-regioes';
import {fetchPublicMatchReports,findPublicMatchReport} from './public-match-reports.js?v=84';

const REMOTE='https://raw.githubusercontent.com/camjr1985/catimba/codex/football-feed/official-borderos-data.json';
const CACHE_KEY='catimba:official-match-documents:v1',TTL=60_000;
let memory=null,inFlight=null;
const series=new Map([['brasileirao','brasileirao'],['serie-a','brasileirao'],['brasileirao-a','brasileirao'],['serie-b','serie-b'],['brasileirao-b','serie-b'],['serie-c','serie-c'],['brasileirao-c','serie-c'],['serie-d','serie-d'],['brasileirao-d','serie-d'],['copa-brasil','copa-brasil']]);
const clean=(value,max=160)=>typeof value==='string'?value.trim().slice(0,max):'';
const validDate=value=>typeof value==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(`${value}T12:00:00Z`))&&new Date(`${value}T12:00:00Z`).toISOString().slice(0,10)===value;
const numericId=value=>/^\d{1,25}$/.test(String(value??''))?String(value):null;
function brazilDate(value){try{return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));}catch{return '';}}
// Legal SAF suffixes do not identify another club. Other aliases remain explicit in the match source registry.
function clubKey(name){return canonicalTeamKey(clean(name).replace(/(?:\s*[-–]\s*)?\s+S\.?A\.?F\.?$/i,'').replace(/\s+(?:F\.?C\.?|E\.?C\.?)$/i,''));}
function officialURL(value,season,{document=false}={}){try{const url=new URL(value);if(url.protocol!=='https:'||url.port||url.username||url.password)return null;if(document)return url.hostname==='conteudo.cbf.com.br'&&new RegExp(`^/sumulas/${season}/[0-9]{3,25}b\\.pdf$`,'i').test(url.pathname)&&!url.search?url.href:null;return ['cbf.com.br','www.cbf.com.br'].includes(url.hostname)&&url.pathname.startsWith('/futebol-brasileiro/')?url.href:null;}catch{return null;}}
function count(value){return Number.isInteger(value)&&value>=0&&value<=1_000_000?value:null;}
function revenue(value){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1_000_000_000_000?value:null;}

/** Only attributed financial-document records enter the lookup. Provider IDs are kept separate. */
export function normalizeOfficialDocuments(payload,{now=Date.now()}={}){
  const updated=Date.parse(payload?.updatedAt);if(payload?.version!==1||!Array.isArray(payload.items)||payload.items.length>5000||!Number.isFinite(updated)||updated>now+300_000)throw Error('Seleção de documentos inválida.');
  const items=[],seen=new Set();
  for(const raw of payload.items){
    const competition=series.get(raw?.competition),season=String(raw?.season??''),cbfMatchId=numericId(raw?.cbfMatchId),home=clean(raw?.home),away=clean(raw?.away),homeUF=resolveTeamUF({provider:'cbf',uf:raw?.homeUF}),awayUF=resolveTeamUF({provider:'cbf',uf:raw?.awayUF}),matchDate=raw?.matchDate,fetched=Date.parse(raw?.fetchedAt);
    if(!competition||!/^20\d{2}$/.test(season)||!cbfMatchId||raw?.sourceName!=='CBF'||!home||!away||clubKey(home)===clubKey(away)&&homeUF===awayUF||!homeUF||!awayUF||!validDate(matchDate)||!matchDate.startsWith(`${season}-`)||!Number.isFinite(fetched)||fetched>now+300_000)continue;
    const documentUrl=officialURL(raw.documentUrl,season,{document:true}),sourceUrl=officialURL(raw.sourceUrl,season);if(!documentUrl||!sourceUrl)continue;
    const identity=`${competition}:${season}:${cbfMatchId}:${documentUrl}`;if(seen.has(identity))continue;seen.add(identity);
    const verifiedNumbers=['verified-official-pdf','parsed-official-pdf'].includes(raw.financialStatus),totalAttendance=verifiedNumbers?count(raw.totalAttendance):null,paidAttendance=verifiedNumbers?count(raw.paidAttendance):null,validCounts=totalAttendance===null||paidAttendance===null||paidAttendance<=totalAttendance;
    items.push({...normalizeBorderoValues(raw,{verified:verifiedNumbers}),evidencePage:Number.isInteger(raw.evidencePage)&&raw.evidencePage>0&&raw.evidencePage<=30?raw.evidencePage:null,evidenceNote:clean(raw.evidenceNote,350),financialFetchedAt:Number.isFinite(Date.parse(raw.financialFetchedAt))&&Date.parse(raw.financialFetchedAt)<=now+300000?raw.financialFetchedAt:null,financialCheckStatus:['parsed','unavailable-or-unsupported'].includes(raw.financialCheckStatus)?raw.financialCheckStatus:null,competition,season,cbfMatchId,cbfMatchNumber:numericId(raw.cbfMatchNumber),home,away,homeUF,awayUF,matchDate,time:/^\d{2}:\d{2}$/.test(raw.time||'')?raw.time:null,documentUrl,sourceName:'CBF',sourceUrl,fetchedAt:new Date(fetched).toISOString(),financialStatus:verifiedNumbers?raw.financialStatus:'document-link-only',totalAttendance:validCounts?totalAttendance:null,paidAttendance:validCounts?paidAttendance:null,grossRevenueBRL:verifiedNumbers?revenue(raw.grossRevenueBRL):null});
  }
  return {version:1,updatedAt:new Date(updated).toISOString(),items,stale:now-updated>24*60*60*1000,available:true};
}

/** A CBF match number is never compared with an ESPN event/team ID. */
export function findOfficialMatchDocument(snapshot,fixture){
  const competition=series.get(fixture?.competition),season=String(fixture?.season??''),date=brazilDate(fixture?.kickoff),home=clubKey(fixture?.home),away=clubKey(fixture?.away),homeUF=resolveTeamUF({...fixture?.homeTeam,provider:'espn',name:fixture?.home}),awayUF=resolveTeamUF({...fixture?.awayTeam,provider:'espn',name:fixture?.away});
  if(!competition||!/^20\d{2}$/.test(season)||!validDate(date)||!home||!away||!homeUF||!awayUF)return null;
  const matches=(Array.isArray(snapshot?.items)?snapshot.items:[]).filter(item=>item.competition===competition&&item.season===season&&item.matchDate===date&&item.homeUF===homeUF&&item.awayUF===awayUF&&clubKey(item.home)===home&&clubKey(item.away)===away);
  return matches.length===1?matches[0]:null;
}

async function read(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10_000);try{const response=await fetch(url,{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('Documento indisponível.');return normalizeOfficialDocuments(await response.json());}finally{clearTimeout(timer);}}
export async function fetchOfficialDocuments({force=false}={}){
  if(!force&&memory&&Date.now()-memory.checkedAt<TTL)return {...memory.data,stale:Date.now()-Date.parse(memory.data.updatedAt)>24*60*60*1000};if(inFlight)return inFlight;
  const task=(async()=>{try{const replies=await Promise.allSettled([read('./official-borderos-data.json'),read(REMOTE)]),choices=replies.filter(reply=>reply.status==='fulfilled').map(reply=>reply.value).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
    if(choices.length){const data=choices[0];memory={data,checkedAt:Date.now()};try{globalThis.localStorage?.setItem(CACHE_KEY,JSON.stringify(data));}catch{}return data;}
    let cached=memory?.data;if(!cached){try{cached=normalizeOfficialDocuments(JSON.parse(globalThis.localStorage?.getItem(CACHE_KEY)||'null'));}catch{}}
    return cached?{...cached,stale:true}:{version:1,updatedAt:null,items:[],stale:false,available:false};
  }finally{inFlight=null;}})();inFlight=task;return task;
}
export async function fetchOfficialMatchDocument(fixture,options={}){
  const [snapshot,reports,uefa]=await Promise.all([fetchOfficialDocuments(options),fetchPublicMatchReports(options),fixture?.competition==='champions-league'?fetchUEFAReports(options):Promise.resolve(null)]),record=findOfficialMatchDocument(snapshot,fixture),report=findPublicMatchReport(reports,fixture);
  // A verified primary report supplies values when the CBF entry identifies only a document link.
  const european=uefa?findUEFAMatchReport(uefa,fixture):null;
  const selected=european||(report&&(!record||record.financialStatus==='document-link-only')?report:record);
  if(!selected)return null;const metadata=selected===european?uefa:selected===report?reports:snapshot;
  return {...selected,snapshotUpdatedAt:metadata.updatedAt,stale:metadata.stale||Date.now()-Date.parse(selected.financialFetchedAt||selected.fetchedAt)>24*60*60*1000};
}
