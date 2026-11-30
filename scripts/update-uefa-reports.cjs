const fs=require('node:fs/promises'),path=require('node:path');
const ROOT=path.resolve(__dirname,'..'),FILE=path.join(ROOT,'uefa-reports-data.json');
const clean=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim().slice(0,160):'';
const id=value=>/^\d{1,20}$/.test(String(value??''))?String(value):null;
function parseMatches(raw,{seasonYear,fetchedAt=new Date().toISOString()}={}){
 if(!/^202[567]$/.test(String(seasonYear))||!Array.isArray(raw)||raw.length>500)throw Error('Invalid UEFA season response.');
 const season=String(Number(seasonYear)-1),clubs=new Map(),items=[],seen=new Set();
 function team(value){
  const teamId=id(value?.id),name=clean(value?.translations?.displayName?.PT||value?.internationalName),country=value?.countryCode;
  if(!teamId||!name||value.isPlaceHolder!==false||value.confederationType!=='UEFA'||value.typeIsNational!==false||value.typeTeam!=='DOMESTIC'||!/^[A-Z]{3}$/.test(country||''))return null;
  const club={id:`uefa-${teamId}`,uefaId:teamId,name,countryCode:country,countryName:clean(value.translations?.countryName?.PT),season,competition:'champions-league',sourceName:'UEFA',sourceUrl:'https://www.uefa.com/uefachampionsleague/clubs/',fetchedAt};clubs.set(teamId,club);return club;
 }
 for(const match of raw){
  if(match?.competition?.id!=='1'||match.competition.code!=='UCL'||match.competition.sex!=='MALE'||String(match.seasonYear)!==String(seasonYear))continue;
  const matchId=id(match.id),home=team(match.homeTeam),away=team(match.awayTeam);if(!matchId||!home||!away||home.uefaId===away.uefaId||seen.has(matchId))continue;seen.add(matchId);
  const kickoff=match.kickOffTime?.dateTime,date=match.kickOffTime?.date,stamp=Date.parse(kickoff),totalAttendance=match.matchAttendance;
  if(match.status!=='FINISHED'||!Number.isFinite(stamp)||stamp>Date.parse(fetchedAt)||stamp<Date.UTC(Number(season),5,1)||stamp>=Date.UTC(Number(seasonYear),7,1)||!/^20\d{2}-\d{2}-\d{2}$/.test(date||'')||!Number.isInteger(totalAttendance)||totalAttendance<0||totalAttendance>500000)continue;
  items.push({reportId:`uefa:ucl:${seasonYear}:${matchId}`,uefaMatchId:matchId,competition:'champions-league',season,uefaSeasonYear:String(seasonYear),seasonLabel:`${season}/${String(seasonYear).slice(-2)}`,editionName:`UEFA Champions League ${season}/${String(seasonYear).slice(-2)}`,home:home.name,homeId:home.uefaId,homeCountry:home.countryCode,away:away.name,awayId:away.uefaId,awayCountry:away.countryCode,matchDate:date,kickoff,totalAttendance,paidAttendance:null,grossRevenueBRL:null,revenueStatus:'not-published-by-source',sourceName:'UEFA',sourceUrl:`https://www.uefa.com/uefachampionsleague/match/${matchId}/`,dataSourceUrl:`https://match.uefa.com/v5/matches/${matchId}`,documentUrl:null,fetchedAt,financialStatus:'official-attendance-only',phase:clean(match.round?.translations?.name?.PT||match.competitionPhase)});
 }
 if(!clubs.size)throw Error('No identified UEFA clubs.');return {clubs:[...clubs.values()],items};
}
async function main(){
 const years=process.argv.slice(2).length?process.argv.slice(2):['2026','2027'];if(!years.every(year=>/^202[567]$/.test(year)))throw Error('Unsupported UEFA edition.');
 let previous={};try{previous=JSON.parse(await fs.readFile(FILE,'utf8'));}catch{}
 const oldDocs=new Map((previous.items||[]).filter(row=>row.documentUrl).map(row=>[row.reportId,row.documentUrl])),clubs=[],items=[],errors=[];
 for(const seasonYear of years){
  try{const url=`https://match.uefa.com/v5/matches?competitionId=1&seasonYear=${seasonYear}&limit=500&offset=0`,response=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!response.ok||response.url!==url)throw Error('UEFA API unavailable.');const body=await response.text();if(Buffer.byteLength(body)>20000000)throw Error('UEFA response exceeds limit.');const parsed=parseMatches(JSON.parse(body),{seasonYear});clubs.push(...parsed.clubs);items.push(...parsed.items);}
  catch(error){errors.push({seasonYear,message:error.message});items.push(...(previous.items||[]).filter(row=>row.uefaSeasonYear===seasonYear));clubs.push(...(previous.clubs||[]).filter(row=>row.season===String(Number(seasonYear)-1)));}
 }
 // Publish a PDF link only after the official server confirms that the file exists.
 for(let offset=0;offset<items.length;offset+=12)await Promise.all(items.slice(offset,offset+12).map(async row=>{
  if(oldDocs.has(row.reportId)){row.documentUrl=oldDocs.get(row.reportId);return;}
  const url=`https://www.uefa.com/newsfiles/UCL/${row.uefaSeasonYear}/${row.uefaMatchId}_FR.pdf`;
  try{const response=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(7000)});if(response.ok&&response.url===url&&response.headers.get('content-type')?.includes('application/pdf'))row.documentUrl=url;}catch{}
 }));
 if(!clubs.length||!items.length)throw Error('No valid UEFA data; originals preserved.');
 const data={version:1,updatedAt:new Date().toISOString(),clubs,items};await fs.writeFile(FILE,JSON.stringify(data,null,2)+'\n');console.log(JSON.stringify({clubs:clubs.length,matches:items.length,pdfs:items.filter(row=>row.documentUrl).length,errors}));
}
module.exports={parseMatches};if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
