// Generated facade. Brazilian and international identities remain separate catalogues.
import {NEWS_CLUBS,CLUB_CATALOG_META,filterClubs,getNewsClub as getBrazilClub,findNewsClub as findBrazilClub} from './club-catalog-runtime.js?v=20261130-todas-series';
import {WORLD_NEWS_CLUBS,WORLD_CLUB_CATALOG_META,getWorldNewsClub,findWorldNewsClub} from './world-clubs.js?v=20261201-mundo-1';
export {NEWS_CLUBS,CLUB_CATALOG_META,filterClubs,WORLD_NEWS_CLUBS,WORLD_CLUB_CATALOG_META};
export {inferNewsClubIds} from './news-club-attribution.js?v=20261201-precisao-1';
const nameKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'-');
const brazilNames=new Set();
for(const club of NEWS_CLUBS){
 brazilNames.add(nameKey(club.name));
 brazilNames.add(nameKey(club.officialName));
 brazilNames.add(nameKey(club.fullName));
 for(const alias of club.aliases)brazilNames.add(nameKey(alias));
}
export function getNewsClub(id){return getBrazilClub(id)||getWorldNewsClub(id);}
export function findNewsClub(value,context={}){
 if(value&&typeof value==='object'){context={...value,...context};value=value.name||value.teamName||'';}
 const provider=String(context.provider||context.teamProvider||'').toLowerCase(),identity=context.teamId??context.espnId??context.id;
 const worldIdentity=String(identity||'').startsWith('world-espn-')?String(identity):(provider==='espn'||context.espnId)&&identity!=null?`world-espn-${identity}`:String(value||'').startsWith('world-espn-')?value:null;
 const worldById=worldIdentity?getWorldNewsClub(worldIdentity):null;
 if(worldById)return context.uf||provider&&provider!=='espn'?null:worldById;
 const brazil=findBrazilClub(value,context),world=context.uf?null:findWorldNewsClub(value,context);
 if(brazil&&world)return null;
 if(world&&brazilNames.has(nameKey(value))&&!['mundo','america-do-sul'].includes(context.region)&&context.scope!=='world')return null;
 return brazil||world;
}
