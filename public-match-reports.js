import {normalizeBorderoValues} from './bordero-values.js?v=84';
import {canonicalTeamKey} from './match-results.js?v=d1207';
import {STATE_REGIONS,resolveTeamUF} from './football-regions.js?v=20261130-regioes';
const SOURCES={
 'Federação Paulista de Futebol':{page:'https://www.futebolpaulista.com.br/',host:'conteudo.fpf.org.br',path:/^\/Competicoes\/2026\/[0-9]+\/boletins-financeiros\/[0-9]+\/boletins\/[0-9]+\.pdf$/,query:true},
 'Sport Club do Recife':{page:'https://sportrecife.com.br/portal-transparencia/relatorio-jogos/',host:'sportrecife.com.br',path:/^\/wp-content\/uploads\/2026\/(?:03|04|08)\/RELATORIO-DE-JOGO-[a-zA-Z0-9_-]+\.pdf$/},
 'Federação Amazonense de Futebol':{page:'https://www.fafamazonas.com.br/site/campeonato/campeonato-amazonense-serie-a-2026/4/',host:'www.fafamazonas.com.br',path:/^\/site\/arquivos\/imagens\/bordero\/[a-zA-Z0-9_-]+\.pdf$/}
};
const COMPETITIONS=new Map([['brasileirao-b','brasileirao-b'],['serie-b','brasileirao-b'],['pernambucano','pernambucano'],['amazonense','amazonense'],['paulista-a2','paulista-a2']]);
const aliases=new Map([
 ['sport','sport'],['sportrecife','sport'],['sportclubdorecife','sport'],['nacional','nacionalam'],['nacionalam','nacionalam'],['nacionalfcam','nacionalam'],['amazonasfc','amazonas'],['amazonas','amazonas'],['atleticogoianiense','atleticogo'],['atleticogo','atleticogo'],['operarioparanaense','operariopr'],['operario','operariopr'],['operariopr','operariopr'],['athleticclub','athletic'],['athleticmg','athletic'],['princesa','princesadosolimoes'],['princesadosolimoes','princesadosolimoes'],['rpeparintins','parintins'],['manausfc','manaus'],['itacoatiarafc','itacoatiara'],['vitoriape','vitoriape'],['vitoriadesantoantao','vitoriape'],['vitoria','vitoriape']
]);
const clean=(value,max=160)=>typeof value==='string'&&value.trim()&&value.length<=max?value.trim():null;
const clubKey=value=>{const key=canonicalTeamKey(String(value||'').replace(/\s+S\.?A\.?F\.?$/i,''));return aliases.get(key)||key;};
function safeURL(raw,source){try{const url=new URL(raw);return url.protocol==='https:'&&url.hostname===source.host&&!url.username&&!url.password&&!url.port&&(!url.search||source.query&&[...url.searchParams.keys()].every(k=>k==='v'))&&!url.hash&&source.path.test(url.pathname)?url.href:null;}catch{return null;}}
const validDate=value=>/^20\d{2}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(Date.parse(`${value}T12:00Z`))&&new Date(`${value}T12:00Z`).toISOString().slice(0,10)===value;
export function normalizePublicMatchReports(payload,{now=Date.now()}={}){
 const updated=Date.parse(payload?.updatedAt);if(payload?.version!==1||!Array.isArray(payload.items)||payload.items.length>1000||!Number.isFinite(updated)||updated>now+300000)throw Error('Relatórios públicos inválidos.');
 const items=[],seen=new Set();
 for(const raw of payload.items){
  const source=SOURCES[raw?.sourceName],competition=COMPETITIONS.get(raw?.competition),season=String(raw?.season||''),stamp=Date.parse(raw?.fetchedAt),home=clean(raw?.home),away=clean(raw?.away),reportId=clean(raw?.reportId);
  if(!source||!competition||season!=='2026'||raw.sourceUrl!==source.page||!reportId||!home||!away||clubKey(home)===clubKey(away)||!STATE_REGIONS[raw.homeUF]||!STATE_REGIONS[raw.awayUF]||!validDate(raw.matchDate)||!raw.matchDate.startsWith(`${season}-`)||!Number.isFinite(stamp)||stamp>now+300000||!['verified-official-pdf','parsed-official-pdf'].includes(raw.financialStatus))continue;
  const documentUrl=safeURL(raw.documentUrl,source);if(!documentUrl||seen.has(reportId)||!clean(raw.editionName)||!raw.editionName.includes(season)||!Number.isInteger(raw.evidencePage)||raw.evidencePage<1||raw.evidencePage>30)continue;
  const count=value=>Number.isInteger(value)&&value>=0&&value<=1000000?value:null,totalAttendance=count(raw.totalAttendance),paidAttendance=count(raw.paidAttendance),grossRevenueBRL=typeof raw.grossRevenueBRL==='number'&&Number.isFinite(raw.grossRevenueBRL)&&raw.grossRevenueBRL>=0&&raw.grossRevenueBRL<=1000000000?raw.grossRevenueBRL:null;
  if(raw.totalAttendance!==null&&totalAttendance===null||raw.paidAttendance!==null&&paidAttendance===null||raw.grossRevenueBRL!==null&&grossRevenueBRL===null)continue;
  const values=normalizeBorderoValues(raw,{verified:true});
  if(![values.totalAttendance,values.grossRevenue,values.ticketsSold].some(value=>value!==null)||paidAttendance!==null&&totalAttendance!==null&&paidAttendance>totalAttendance)continue;
  seen.add(reportId);items.push({...values,financialFetchedAt:Number.isFinite(Date.parse(raw.financialFetchedAt))&&Date.parse(raw.financialFetchedAt)<=now+300000?raw.financialFetchedAt:null,financialCheckStatus:['parsed','unavailable-or-unsupported'].includes(raw.financialCheckStatus)?raw.financialCheckStatus:null,reportId,competition,season,editionName:raw.editionName,home,away,homeUF:raw.homeUF,awayUF:raw.awayUF,matchDate:raw.matchDate,documentUrl,sourceName:raw.sourceName,sourceUrl:raw.sourceUrl,fetchedAt:new Date(stamp).toISOString(),totalAttendance,paidAttendance,grossRevenueBRL,financialStatus:raw.financialStatus,evidencePage:raw.evidencePage,evidenceNote:clean(raw.evidenceNote,350)||''});
 }
 return {version:1,updatedAt:new Date(updated).toISOString(),items,stale:now-updated>86400000,available:true};
}
export function findPublicMatchReport(snapshot,fixture){
 const competition=COMPETITIONS.get(fixture?.competition),season=String(fixture?.season||'');if(!competition)return null;
 let date;try{date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(fixture.kickoff));}catch{return null;}
 const homeUF=resolveTeamUF({...fixture.homeTeam,name:fixture.home}),awayUF=resolveTeamUF({...fixture.awayTeam,name:fixture.away});if(!homeUF||!awayUF||!validDate(date))return null;
 const matches=(snapshot?.items||[]).filter(row=>row.competition===competition&&row.season===season&&row.matchDate===date&&row.homeUF===homeUF&&row.awayUF===awayUF&&clubKey(row.home)===clubKey(fixture.home)&&clubKey(row.away)===clubKey(fixture.away));return matches.length===1?matches[0]:null;
}
let cache=null,pending=null;
export async function fetchPublicMatchReports({force=false}={}){
 if(!force&&cache&&Date.now()-cache.checked<60000)return structuredClone(cache.data);if(pending)return pending;
 const task=(async()=>{try{const replies=await Promise.allSettled(['./official-state-documents-data.json','https://raw.githubusercontent.com/camjr1985/catimba/codex/football-feed/official-state-documents-data.json'].map(async url=>{const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('Relatório indisponível.');return normalizePublicMatchReports(await response.json());})),data=replies.filter(reply=>reply.status==='fulfilled').map(reply=>reply.value).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]||cache?.data||{version:1,updatedAt:null,items:[],stale:false,available:false};cache={checked:Date.now(),data};return structuredClone(data);}finally{pending=null;}})();pending=task;return task;
}
