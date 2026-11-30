import {resolveTeamUF,resolveTeamCity,STATE_REGIONS} from './football-regions.js?v=20261130-regioes';
// Club names and crest URLs checked against ESPN's bra.1 teams endpoint on 2026-11-30.
// https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/teams?limit=100
const rows=[
  ['athletico-pr','Athletico-PR','3458',['Athletico Paranaense','Atlético Paranaense']],
  ['atletico-mg','Atlético-MG','7632',['Atlético Mineiro']],
  ['bahia','Bahia','9967',[]],['botafogo','Botafogo','6086',['Botafogo-RJ']],
  ['chapecoense','Chapecoense','9318',[]],['corinthians','Corinthians','874',[]],
  ['coritiba','Coritiba','3456',[]],['cruzeiro','Cruzeiro','2022',[]],
  ['flamengo','Flamengo','819',[]],['fluminense','Fluminense','3445',[]],
  ['gremio','Grêmio','6273',[]],['internacional','Internacional','1936',[]],
  ['mirassol','Mirassol','9169',[]],['palmeiras','Palmeiras','2029',[]],
  ['red-bull-bragantino','Red Bull Bragantino','6079',['Bragantino','RB Bragantino']],
  ['remo','Remo','4936',['Clube do Remo']],['santos','Santos','2674',[]],
  ['sao-paulo','São Paulo','2026',['São Paulo FC']],
  ['vasco','Vasco da Gama','3454',['Vasco']],['vitoria','Vitória','3457',['Vitória-BA']]
];
const key=value=>typeof value==='string'?value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''):'';
export const NEWS_CLUBS=Object.freeze(rows.map(([id,name,espnId,aliases])=>{const uf=resolveTeamUF({id:espnId});return Object.freeze({id,name,espnId,uf,city:resolveTeamCity({id:espnId}),region:STATE_REGIONS[uf]||null,aliases:Object.freeze(aliases),logoUrl:`https://a.espncdn.com/i/teamlogos/soccer/500/${espnId}.png`,newsUrl:`https://ge.globo.com/futebol/times/${id}/`});}));
const clubs=new Map(NEWS_CLUBS.map(club=>[club.id,club]));
const names=new Map(NEWS_CLUBS.flatMap(club=>[club.id,club.name,...club.aliases].map(name=>[key(name),club])));
export function getNewsClub(id){return typeof id==='string'?clubs.get(id)||null:null;}
export function findNewsClub(value){return names.get(key(value))||null;}
/** Feed tags are explicit. URL paths support headlines cached before club tags existed. */
export function inferNewsClubIds(item){
  const ids=new Set((Array.isArray(item?.clubIds)?item.clubIds:[]).filter(id=>clubs.has(id)));
  if(item?.sourceId==='palmeiras')ids.add('palmeiras');
  try{
    const url=new URL(item?.url);
    if(url.protocol==='https:'&&url.hostname==='ge.globo.com'){
      const pathClub=/\/futebol\/times\/([^/]+)\//.exec(url.pathname)?.[1];
      const club=findNewsClub(pathClub);if(club)ids.add(club.id);
    }
  }catch{}
  return [...ids];
}
