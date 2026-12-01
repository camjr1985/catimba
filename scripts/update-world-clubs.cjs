/* Reviewed international club metadata; no article bodies are collected. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const ROOT=path.resolve(__dirname,'..'),MAX_CLUBS=300,MAX_BYTES=2000000;
const COMPETITION_IDS=Object.freeze(['premier-league','la-liga','serie-a-italiana','bundesliga','ligue-1','liga-portugal','argentina','champions-league']);
const LEAGUES=Object.freeze({'premier-league':'eng.1','la-liga':'esp.1','serie-a-italiana':'ita.1',bundesliga:'ger.1','ligue-1':'fra.1','liga-portugal':'por.1',argentina:'arg.1','champions-league':'uefa.champions'});
// Jurisdiction of the competition, never an inferred nationality of its clubs.
const COUNTRY_GROUPS=Object.freeze({'premier-league':{key:'england',label:'Inglaterra'},'la-liga':{key:'spain',label:'Espanha'},'serie-a-italiana':{key:'italy',label:'Itália'},bundesliga:{key:'germany',label:'Alemanha'},'ligue-1':{key:'france',label:'França'},'liga-portugal':{key:'portugal',label:'Portugal'},argentina:{key:'argentina',label:'Argentina'},'champions-league':{key:'international',label:'Competições internacionais'}});
const SOURCE_HOST='site.web.api.espn.com';
const clean=(value,max=160)=>typeof value==='string'?value.trim().replace(/\s+/gu,' ').slice(0,max):'';
const key=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/gu,'').toLowerCase().replace(/[^a-z0-9]+/gu,' ').trim();
function safeTeamLink(value,id){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['www.espn.com','espn.com','www.espn.com.br','espn.com.br'].includes(u.hostname)&&new RegExp('/(?:id|teamId)/'+id+'(?:/|$)').test(u.pathname)?u.href:null;}catch{return null;}
}
function safeLogo(value,id){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname==='a.espncdn.com'&&new RegExp('^/i/teamlogos/soccer/(?:500|500-dark)/'+id+'\\.(?:png|svg|webp)$','i').test(u.pathname)?u.href:null;}catch{return null;}
}
function verifiedCountry(team){
 const value=typeof team.country==='string'?team.country:team.country?.name||team.address?.country;
 return clean(value,80)||null;
}
function normalizeWorldLeague(payload,config,{season='2026',excludedEspnIds=new Set(),now=new Date()}={}){
 if(!config?.league||LEAGUES[config.id]!==config.league||String(payload?.season?.year)!==String(season))throw Error('League season not confirmed: '+config?.id);
 const identity=key(payload.name).replace(/ /gu,'');if(!config.names.includes(identity))throw Error('League identity not confirmed: '+config.id);
 const start=Date.parse(payload.season.startDate),end=Date.parse(payload.season.endDate);
 if(config.seasonMode==='split'&&(!Number.isFinite(start)||!Number.isFinite(end)||new Date(start).getUTCFullYear()!==Number(season)||new Date(end).getUTCFullYear()!==Number(season)+1))throw Error('Split season dates not confirmed: '+config.id);
 const sourceUrl=`https://${SOURCE_HOST}/apis/v2/sports/soccer/${config.league}/standings?season=${season}`;
 const seasonLabel=config.seasonMode==='split'?`${season}/${String(Number(season)+1).slice(-2)}`:String(season);
 const found=new Map(),seen=new Set();let entries=0,groups=0;
 function visit(node,depth=0){
  if(!node||typeof node!=='object'||seen.has(node)||depth>8)return;seen.add(node);
  const table=node.standings||(Array.isArray(node.entries)?node:null);
  if(table&&Array.isArray(table.entries)){
   if(++groups>64||table.entries.length>128||table.season!==undefined&&String(table.season)!==String(season))throw Error('Invalid league group: '+config.id);
   for(const row of table.entries){
    if(++entries>4096)throw Error('Too many league entries');
    const team=row?.team,id=String(team?.id??'');if(!/^\d{1,20}$/u.test(id)||!clean(team?.displayName))throw Error('Invalid team identity');
    if(team.uid&&String(team.uid)!==`s:600~t:${id}`)throw Error('Conflicting team identity');
    if(team.isNational===true||team.isActive===false||excludedEspnIds.has(id))continue;
    const name=clean(team.displayName),officialName=clean(team.name)||name;
    const aliases=[...new Set([name,officialName].filter(Boolean))];
    const links=(Array.isArray(team.links)?team.links:[]).filter(link=>Array.isArray(link?.rel)&&link.rel.some(rel=>['news','clubhouse'].includes(rel)));
    links.sort((a,b)=>Number(b.rel.includes('news'))-Number(a.rel.includes('news')));
    const newsUrl=links.map(link=>safeTeamLink(link.href,id)).find(Boolean)||null;
    const logoUrl=(Array.isArray(team.logos)?team.logos:[]).map(logo=>safeLogo(logo?.href,id)).find(Boolean)||safeLogo(team.logo,id);
    const record={id:`world-espn-${id}`,name,officialName,aliases,abbreviation:clean(team.abbreviation,12)||null,espnId:id,region:config.region==='América do Sul'?'america-do-sul':'mundo',country:verifiedCountry(team),uf:null,competition:config.id,competitions:[config.id],leagueLabels:[config.label],season:String(season),seasonLabel,memberships:[{competition:config.id,season:String(season),label:config.label}],newsUrl,logoUrl};
    const old=found.get(id);if(old&&key(old.name)!==key(record.name))throw Error('Conflicting club names for provider ID '+id);if(!old)found.set(id,record);
   }
  }
  for(const child of Array.isArray(node.children)?node.children:[])visit(child,depth+1);
 }
 visit(payload);if(!found.size)throw Error('No verified club rows: '+config.id);
 return{clubs:[...found.values()],coverage:{competition:config.id,label:config.label,league:config.league,countryGroup:{...COUNTRY_GROUPS[config.id]},sourceName:clean(payload.name),sourceUrl,season:String(season),seasonLabel,clubCount:found.size,fetchedAt:now.toISOString()}};
}
async function collectWorldClubs({configs,brazilClubs=[],fetcher=globalThis.fetch,season='2026',now=new Date()}={}){
 if(!Array.isArray(configs)||!configs.length||configs.length>COMPETITION_IDS.length||new Set(configs.map(config=>config.id)).size!==configs.length)throw Error('Invalid league configuration');
 const excludedEspnIds=new Set(brazilClubs.map(club=>String(club.espnId||'')).filter(Boolean));
 const sources=await Promise.all(configs.map(async config=>{
  if(LEAGUES[config.id]!==config.league)throw Error('Unreviewed league source');
  const sourceUrl=`https://${SOURCE_HOST}/apis/v2/sports/soccer/${config.league}/standings?season=${season}`;
  const response=await fetcher(sourceUrl,{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Source unavailable: '+config.id);
  if(response.url){const final=new URL(response.url);if(final.protocol!=='https:'||final.hostname!==SOURCE_HOST||final.port||final.username||final.password)throw Error('Unexpected source redirect');}
  const raw=typeof response.text==='function'?await response.text():JSON.stringify(await response.json());if(Buffer.byteLength(raw)>MAX_BYTES)throw Error('Source is too large');
  return normalizeWorldLeague(JSON.parse(raw),config,{season,excludedEspnIds,now});
 }));
 const clubs=new Map();
 for(const source of sources)for(const incoming of source.clubs){
  const prior=clubs.get(incoming.id);if(!prior){clubs.set(incoming.id,incoming);continue;}
  if(key(prior.name)!==key(incoming.name))throw Error('Provider ID belongs to different clubs');
  prior.aliases=[...new Set([...prior.aliases,...incoming.aliases])];prior.competitions=[...new Set([...prior.competitions,...incoming.competitions])];prior.leagueLabels=[...new Set([...prior.leagueLabels,...incoming.leagueLabels])];
  for(const member of incoming.memberships)if(!prior.memberships.some(row=>row.competition===member.competition&&row.season===member.season))prior.memberships.push(member);
 }
 if(clubs.size>MAX_CLUBS)throw Error('International catalogue exceeds its reviewed limit');
 const abbreviations=new Map(),canonicalNames=new Map(),brazilNames=new Set(brazilClubs.flatMap(club=>[club.name,club.officialName,...(club.aliases||[])]).map(key).filter(Boolean));
 for(const club of clubs.values())for(const alias of club.aliases){const name=key(alias);if(!canonicalNames.has(name))canonicalNames.set(name,new Set());canonicalNames.get(name).add(club.id);}
 for(const club of clubs.values())if(club.abbreviation){const alias=key(club.abbreviation);if(!abbreviations.has(alias))abbreviations.set(alias,new Set());abbreviations.get(alias).add(club.id);}
 for(const club of clubs.values()){const alias=key(club.abbreviation),owners=canonicalNames.get(alias);if(alias.length>=3&&abbreviations.get(alias)?.size===1&&!brazilNames.has(alias)&&(!owners||owners.size===1&&owners.has(club.id)))club.aliases=[...new Set([...club.aliases,club.abbreviation])];}
 return{version:1,updatedAt:now.toISOString(),coverage:{description:'Clubes presentes nas classificações verificadas das competições relacionadas; não é um catálogo de todos os clubes do mundo.',sourceName:'ESPN',season:String(season),maxClubs:MAX_CLUBS,countryPolicy:'País do clube somente quando informado explicitamente pela fonte; o campeonato não define sua nacionalidade.',countryGroupPolicy:'countryGroup identifica a jurisdição da competição nacional revisada. A Champions League fica em Competições internacionais. Esses grupos não são países dos clubes.',competitions:sources.map(source=>source.coverage)},clubs:[...clubs.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||Number(a.espnId)-Number(b.espnId))};
}
function renderWorldModule(data){
 const encoded=JSON.stringify(data).replace(/\u2028/gu,'\\u2028').replace(/\u2029/gu,'\\u2029');
 return `// Generated by scripts/update-world-clubs.cjs from identified ESPN standings.\nconst catalog=${encoded};\nconst freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};\nexport const WORLD_CLUB_CATALOG_META=freeze({version:catalog.version,updatedAt:catalog.updatedAt,coverage:catalog.coverage});\nexport const WORLD_NEWS_CLUBS=freeze(catalog.clubs);\nconst byId=new Map(WORLD_NEWS_CLUBS.map(club=>[club.id,club])),byEspnId=new Map(WORLD_NEWS_CLUBS.map(club=>[club.espnId,club]));\nconst key=value=>String(value||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();\nconst names=new Map();for(const club of WORLD_NEWS_CLUBS)for(const alias of [club.name,club.officialName,...club.aliases]){const normalized=key(alias);if(!normalized)continue;if(!names.has(normalized))names.set(normalized,new Set());names.get(normalized).add(club);}\nexport function getWorldNewsClub(id){return typeof id==='string'?byId.get(id)||null:null;}\nexport function findWorldNewsClub(value,context={}){\n if(value&&typeof value==='object'){context={...value,...context};value=value.name||value.teamName||'';}\n if(context.uf)return null;const provider=String(context.provider||context.teamProvider||'').toLowerCase();if(provider&&provider!=='espn')return null;\n const id=context.teamId??context.espnId??context.id;if(id!==undefined&&id!==null)return byEspnId.get(String(id))||byId.get(String(id))||null;\n const found=[...(names.get(key(value))||[])];return found.length===1?found[0]:null;\n}\n`;
}
async function main(args=process.argv.slice(2)){
 if(args.some(arg=>arg!=='--check'))throw Error('Usage: node scripts/update-world-clubs.cjs [--check]');
 const jsonPath=path.join(ROOT,'world-clubs-data.json'),modulePath=path.join(ROOT,'world-clubs.js');
 if(args.includes('--check')){const data=JSON.parse(fs.readFileSync(jsonPath,'utf8'));if(data.version!==1||!Array.isArray(data.clubs)||data.clubs.length>MAX_CLUBS||fs.readFileSync(modulePath,'utf8')!==renderWorldModule(data))throw Error('Generated world catalogue is stale');console.log(`Checked ${data.clubs.length} international club records.`);return;}
 const {COMPETITION_BY_ID}=await import(pathToFileURL(path.join(ROOT,'competition-config.js')).href);
 const brazilClubs=JSON.parse(fs.readFileSync(path.join(ROOT,'club-catalog-data.json'),'utf8')).clubs;
 const data=await collectWorldClubs({configs:COMPETITION_IDS.map(id=>COMPETITION_BY_ID[id]),brazilClubs});
 const outputs=[[jsonPath,JSON.stringify(data,null,2)+'\n'],[modulePath,renderWorldModule(data)]];
 for(const [filename,content]of outputs)fs.writeFileSync(filename+'.tmp',content);for(const [filename]of outputs)fs.renameSync(filename+'.tmp',filename);
 console.log(JSON.stringify({clubs:data.clubs.length,competitions:data.coverage.competitions.map(row=>({id:row.competition,clubs:row.clubCount,season:row.seasonLabel})),explicitCountryCount:data.clubs.filter(club=>club.country).length}));
}
module.exports={COMPETITION_IDS,COUNTRY_GROUPS,MAX_CLUBS,safeTeamLink,safeLogo,normalizeWorldLeague,collectWorldClubs,renderWorldModule,main};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
