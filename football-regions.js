export const REGIONS=Object.freeze({norte:'Norte',nordeste:'Nordeste','centro-oeste':'Centro-Oeste',sudeste:'Sudeste',sul:'Sul'});
export const STATE_REGIONS=Object.freeze({AC:'norte',AP:'norte',AM:'norte',PA:'norte',RO:'norte',RR:'norte',TO:'norte',AL:'nordeste',BA:'nordeste',CE:'nordeste',MA:'nordeste',PB:'nordeste',PE:'nordeste',PI:'nordeste',RN:'nordeste',SE:'nordeste',DF:'centro-oeste',GO:'centro-oeste',MT:'centro-oeste',MS:'centro-oeste',ES:'sudeste',MG:'sudeste',RJ:'sudeste',SP:'sudeste',PR:'sul',RS:'sul',SC:'sul'});
const normalized=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const states=['Acre','Alagoas','Amapá','Amazonas','Bahia','Ceará','Distrito Federal','Espírito Santo','Goiás','Maranhão','Mato Grosso','Mato Grosso do Sul','Minas Gerais','Pará','Paraíba','Paraná','Pernambuco','Piauí','Rio de Janeiro','Rio Grande do Norte','Rio Grande do Sul','Rondônia','Roraima','Santa Catarina','São Paulo','Sergipe','Tocantins'];
const ufs=['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
export const STATE_NAMES=Object.freeze(Object.fromEntries(ufs.map((uf,i)=>[uf,states[i]])));
const stateKeys=new Map(ufs.flatMap((uf,i)=>[[normalized(uf),uf],[normalized(states[i]),uf]]));
// Identity comes from the club, never the stadium where an away/neutral match is played.
const teamStates=new Map([['3458','PR'],['7632','MG'],['9967','BA'],['6086','RJ'],['9318','SC'],['874','SP'],['3456','PR'],['2022','MG'],['819','RJ'],['3445','RJ'],['6273','RS'],['1936','RS'],['9169','SP'],['2029','SP'],['6079','SP'],['4936','PA'],['2674','SP'],['2026','SP'],['3454','RJ'],['3457','BA']]);
const officialNames=new Map();let installedAt=0;
const cityByTeam=new Map([['3458','Curitiba'],['7632','Belo Horizonte'],['9967','Salvador'],['6086','Rio de Janeiro'],['9318','Chapecó'],['874','São Paulo'],['3456','Curitiba'],['2022','Belo Horizonte'],['819','Rio de Janeiro'],['3445','Rio de Janeiro'],['6273','Porto Alegre'],['1936','Porto Alegre'],['9169','Mirassol'],['2029','São Paulo'],['6079','Bragança Paulista'],['4936','Belém'],['2674','Santos'],['2026','São Paulo'],['3454','Rio de Janeiro'],['3457','Salvador']]);
export function knownFootballCities(){return [...new Map([...cityByTeam].map(([id,city])=>[city,{city,uf:teamStates.get(id),region:STATE_REGIONS[teamStates.get(id)]}])).values()].sort((a,b)=>a.city.localeCompare(b.city,'pt-BR'));}
export function resolveTeamCity(team={}){if(typeof team.city==='string'&&team.city.trim())return team.city.trim();return team.provider==='cbf'||team.teamProvider==='cbf'?null:cityByTeam.get(String(team.espnId||team.id||''))||null;}
export function installOfficialTeamRegions(payload){
  const stamp=Date.parse(payload?.updatedAt);if(payload?.version!==1||!Number.isFinite(stamp)||stamp>Date.now()+300000||stamp<installedAt||!Array.isArray(payload.clubs)||payload.clubs.length>500)return 0;
  const names=new Map();let count=0;
  for(const club of payload.clubs){
    if(!club||!STATE_REGIONS[club.uf]||!/^\d{1,25}$/.test(String(club.cbfId||''))||typeof club.name!=='string'||!club.name.trim()||club.name.length>160||!/^202[567]$/.test(String(club.season)))continue;
    const division={brasileirao:'a','brasileirao-b':'b','brasileirao-c':'c','brasileirao-d':'d'}[club.competition];
    if(!division||club.sourceUrl!==`https://www.cbf.com.br/futebol-brasileiro/times/campeonato-brasileiro/serie-${division}/${club.season}`)continue;
    for(const name of [club.name,club.fullName,club.name.replace(/\bsaf\b/gi,'')]){if(typeof name!=='string'||name.length>250)continue;const key=normalized(name);if(!key)continue;if(!names.has(key))names.set(key,new Set());names.get(key).add(club.uf);}count++;
  }
  if(count){officialNames.clear();for(const [name,ufs] of names)officialNames.set(name,ufs);installedAt=stamp;}return count;
}
export async function loadOfficialTeamRegions(){
  try{const response=await fetch('./official-clubs-data.json',{cache:'no-store',signal:AbortSignal.timeout(6000)});if(response.ok)return installOfficialTeamRegions(await response.json());}catch{}return 0;
}
export function resolveTeamUF(team={}){
  for(const value of [team.uf,team.state,team.address?.state,team.address?.stateProvince,team.address?.stateCode]){const uf=stateKeys.get(normalized(value));if(uf)return uf;}
  const known=team.provider==='cbf'||team.teamProvider==='cbf'?null:teamStates.get(String(team.id||team.espnId||''));if(known)return known;
  // An explicit state suffix is safe for ambiguous club names such as Botafogo-SP.
  const suffix=typeof team.name==='string'?/\s*[-(/]\s*([A-Z]{2})\s*\)?$/.exec(team.name)?.[1]:null;
  if(suffix&&STATE_REGIONS[suffix])return suffix;
  const states=officialNames.get(normalized(team.name));return states?.size===1?[...states][0]:null;
}
export function resolveTeamRegion(team){const uf=resolveTeamUF(team);return uf?STATE_REGIONS[uf]:null;}
