const clean=(value,max=160)=>typeof value==='string'&&value.trim()&&value.length<=max?value.trim():null;
const id=value=>typeof value==='string'&&/^\d{1,20}$/.test(value);
function uefaURL(value,{matchId,year,pdf=false,clubId}={}){
 try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.port||url.search||url.hash)return null;
  const expected=pdf?`https://www.uefa.com/newsfiles/UCL/${year}/${matchId}_FR.pdf`:clubId?'https://www.uefa.com/uefachampionsleague/clubs/':`https://www.uefa.com/uefachampionsleague/match/${matchId}/`;return url.href===expected?url.href:null;
 }catch{return null;}
}
export function normalizeUEFAReports(payload,{now=Date.now()}={}){
 const stamp=Date.parse(payload?.updatedAt);if(payload?.version!==1||!Number.isFinite(stamp)||stamp>now+300000||!Array.isArray(payload.clubs)||payload.clubs.length>1000||!Array.isArray(payload.items)||payload.items.length>2000)throw Error('Dados UEFA inválidos.');
 const clubs=[],items=[],members=new Map();
 for(const row of payload.clubs){
  if(!id(row?.uefaId)||row.id!==`uefa-${row.uefaId}`||!/^202[456]$/.test(row.season)||row.competition!=='champions-league'||row.sourceName!=='UEFA'||!clean(row.name)||!/^[A-Z]{3}$/.test(row.countryCode)||!uefaURL(row.sourceUrl,{clubId:row.uefaId}))continue;
  const key=`${row.season}:${row.uefaId}`;if(members.has(key))continue;const club={id:row.id,uefaId:row.uefaId,name:row.name,countryCode:row.countryCode,countryName:clean(row.countryName)||row.countryCode,season:row.season,sourceUrl:row.sourceUrl};members.set(key,club);clubs.push(club);
 }
 const seen=new Set();
 for(const row of payload.items){
  const year=String(Number(row?.season)+1),matchId=row?.uefaMatchId,kickoff=Date.parse(row?.kickoff),fetched=Date.parse(row?.fetchedAt),home=members.get(`${row?.season}:${row?.homeId}`),away=members.get(`${row?.season}:${row?.awayId}`);
  if(!id(matchId)||row.reportId!==`uefa:ucl:${year}:${matchId}`||seen.has(row.reportId)||row.competition!=='champions-league'||!/^202[456]$/.test(row.season)||row.uefaSeasonYear!==year||row.seasonLabel!==`${row.season}/${year.slice(-2)}`||row.editionName!==`UEFA Champions League ${row.season}/${year.slice(-2)}`||row.sourceName!=='UEFA'||row.financialStatus!=='official-attendance-only'||!home||!away||home.uefaId===away.uefaId||row.home!==home.name||row.away!==away.name||row.homeCountry!==home.countryCode||row.awayCountry!==away.countryCode||!uefaURL(row.sourceUrl,{matchId})||row.dataSourceUrl!==`https://match.uefa.com/v5/matches/${matchId}`||!Number.isFinite(fetched)||fetched>now+300000||!Number.isFinite(kickoff)||kickoff>fetched||kickoff<Date.UTC(Number(row.season),5,1)||kickoff>=Date.UTC(Number(year),7,1)||!/^20\d{2}-\d{2}-\d{2}$/.test(row.matchDate||'')||Math.abs(Date.parse(`${row.matchDate}T12:00:00Z`)-kickoff)>86400000||!Number.isInteger(row.totalAttendance)||row.totalAttendance<0||row.totalAttendance>500000||row.paidAttendance!==null||row.grossRevenueBRL!==null||row.revenueStatus!=='not-published-by-source')continue;
  const documentUrl=row.documentUrl===null?null:uefaURL(row.documentUrl,{matchId,year,pdf:true});if(row.documentUrl!==null&&!documentUrl)continue;
  seen.add(row.reportId);items.push({...row,documentUrl,evidenceNote:'Público total informado pela UEFA. Público pagante e renda da partida não publicados nesta fonte.'});
 }
 return {version:1,updatedAt:new Date(stamp).toISOString(),clubs,items,available:true,stale:now-stamp>86400000};
}
let cache=null,pending=null;
export async function fetchUEFAReports({force=false}={}){
 if(!force&&cache&&Date.now()-cache.checked<180000)return structuredClone(cache.data);if(pending)return pending;
 const task=(async()=>{try{const responses=await Promise.allSettled(['./uefa-reports-data.json','https://raw.githubusercontent.com/camjr1985/catimba/codex/football-feed/uefa-reports-data.json'].map(async url=>{const reply=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!reply.ok)throw Error('UEFA indisponível.');return normalizeUEFAReports(await reply.json());})),data=responses.filter(reply=>reply.status==='fulfilled').map(reply=>reply.value).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))[0]||cache?.data||{version:1,updatedAt:null,clubs:[],items:[],available:false,stale:false};cache={checked:Date.now(),data};return structuredClone(data);}finally{pending=null;}})();pending=task;return task;
}

/** A source report is joined only to the same competition, season, exact kickoff and ordered names. */
export function findUEFAMatchReport(snapshot,fixture){
 if(fixture?.competition!=='champions-league'||!Number.isFinite(Date.parse(fixture.kickoff)))return null;
 const name=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 const matches=(snapshot?.items||[]).filter(row=>row.season===String(fixture.season)&&Date.parse(row.kickoff)===Date.parse(fixture.kickoff)&&name(row.home)===name(fixture.home)&&name(row.away)===name(fixture.away));return matches.length===1?matches[0]:null;
}
