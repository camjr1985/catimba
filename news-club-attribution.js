import {NEWS_CLUBS,getNewsClub} from './club-catalog-runtime.js?v=20261130-todas-series';
import {WORLD_NEWS_CLUBS,getWorldNewsClub} from './world-clubs.js?v=20261201-mundo-1';

const words=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
const aliasOwners=new Map(),pathOwners=new Map(),aliasesByClub=new Map();
for(const club of NEWS_CLUBS){
 for(const name of [club.name,club.officialName,club.fullName,...(club.aliases||[])]){
  const alias=words(name);if(!alias)continue;if(!aliasOwners.has(alias))aliasOwners.set(alias,new Set());aliasOwners.get(alias).add(club.id);
 }
 if(club.geSlug){if(!pathOwners.has(club.geSlug))pathOwners.set(club.geSlug,[]);pathOwners.get(club.geSlug).push(club);}
}
for(const club of NEWS_CLUBS)aliasesByClub.set(club.id,[...new Set([club.name,club.officialName,club.fullName,...(club.aliases||[])].map(words).filter(alias=>alias&&(alias===words(club.name)||aliasOwners.get(alias)?.size===1)))].sort((a,b)=>b.length-a.length));
const escape=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function directMention(title,club,aliases=aliasesByClub.get(club.id)||[]){
 let current=words(title);
 for(const alias of aliases)current=current.replace(new RegExp(`\\bex(?: (?:jogador|jogadora|atacante|meia|volante|goleiro|goleira|zagueiro|lateral|tecnico|treinador))?(?: (?:do|da|de))? ${escape(alias)}\\b`,'g'),' ');
 const padded=` ${current} `;return aliases.some(alias=>padded.includes(` ${alias} `));
}
const worldNameOwners=new Map();
for(const club of WORLD_NEWS_CLUBS)for(const alias of [club.name,club.officialName].map(words)){
 if(!alias)continue;if(!worldNameOwners.has(alias))worldNameOwners.set(alias,new Set());worldNameOwners.get(alias).add(club.id);
}
const worldCanonical=new Map(WORLD_NEWS_CLUBS.map(club=>[club.id,[...new Set([club.name,club.officialName].map(words))].filter(alias=>(alias.includes(' ')||alias.length>=6)&&worldNameOwners.get(alias)?.size===1)]));
const psgOwners=WORLD_NEWS_CLUBS.filter(club=>(club.aliases||[]).includes('PSG'));
if(psgOwners.length===1&&!aliasOwners.has('psg')&&words(psgOwners[0].name)==='paris saint germain')worldCanonical.get(psgOwners[0].id).push('psg');
function worldMention(item,club,{provided=false}={}){
 const canonical=provided?[...new Set([...(worldCanonical.get(club.id)||[]),...[club.name,club.officialName].map(words).filter(alias=>alias&&worldNameOwners.get(alias)?.size===1)])]:worldCanonical.get(club.id)||[];
 const title=words(item?.title),aliases=canonical.filter(alias=>alias!=='psg'||/\bPSG\b/.test(String(item?.title||'')));
 if(!aliases.some(alias=>` ${title} `.includes(` ${alias} `)))return false;
 // Known same-name clubs outside these verified European identities must not
 // be selected by the unqualified Barcelona/Juventus token in their names.
 if(aliases.includes('barcelona')&&/\bbarcelona (?:sc|de guayaquil|de ilheus|ro|sp)\b/.test(title))return false;
 if(aliases.includes('juventus')&&/\bjuventus (?:sp|sc|da mooca|de sao paulo|de jaragua|do jaragua)\b/.test(title))return false;
 if(aliases.includes('psg')&&/\bpsg (?:sp|rj|sc|academy|de|da|do|del)\b/.test(title))return false;
 const allowed=new Set(['o','a','os','as','clube','time','equipe','contra','do','da','no','na','pelo','pela','ao','entre','e','x','versus','apos','sem','com','fc','cf','sc','afc','ac']);
 let subject=String(item?.title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 for(const alias of aliases.filter(name=>!name.includes(' '))){
  subject=subject.replace(new RegExp(`\\b([a-z]+)\\s+(${escape(alias)})\\b`,'gi'),(match,before,_club,offset)=>/^[A-Z]/.test(before)&&!allowed.has(words(before))&&!(words(before)==='como'&&!subject.slice(0,offset).trim())?before:match);
  subject=subject.replace(new RegExp(`\\b(${escape(alias)})\\s+([a-z]+)\\b`,'gi'),(match,_name,after)=>/^[A-Z]/.test(after)&&!allowed.has(words(after))?after:match);
 }
 return directMention(subject,club,aliases);
}
function strongWorldPath(url){return url.hostname==='ge.globo.com'&&/^\/futebol\/(?:futebol-internacional|liga-dos-campeoes|liga-europa|libertadores|sul-americana|mundial-de-clubes)(?:\/|$)/.test(url.pathname);}

/** A feed is a discovery source, not proof that every story belongs to its club. */
export function inferNewsClubIds(item){
 let url;try{url=new URL(item?.url);if(url.protocol!=='https:'||url.port||url.username||url.password||!['ge.globo.com','palmeiras.com.br','www.palmeiras.com.br'].includes(url.hostname))return [];}catch{return [];}
 const known=id=>getNewsClub(id)||getWorldNewsClub(id),provided=[...new Set((Array.isArray(item?.clubIds)?item.clubIds:[]).filter(id=>known(id)))];
 let primary=null;
 if(item?.sourceId==='palmeiras'&&['palmeiras.com.br','www.palmeiras.com.br'].includes(url.hostname))primary=getNewsClub('palmeiras');
 else if(url.hostname==='ge.globo.com'){
  const slug=/\/futebol\/times\/([^/]+)\//.exec(url.pathname)?.[1],uf=/^\/([a-z]{2})\//.exec(url.pathname)?.[1]?.toUpperCase();
  const found=(pathOwners.get(slug)||[]).filter(club=>!uf||club.uf===uf);if(found.length===1)primary=found[0];
 }
 const result=new Set(primary?[primary.id]:[]);
 // Broad league stories often arrive from every club feed. Keep them general.
 if(provided.length>2)return [...result];
 if(!primary&&item?.topic&& !['futebol','palmeiras'].includes(item.topic))return [];
 for(const id of provided){
  const club=known(id);if(id===primary?.id)continue;
  if(id.startsWith('world-espn-')){if(!primary&&strongWorldPath(url)&&worldMention(item,club,{provided:true}))result.add(id);continue;}
  const base=name=>words(name).replace(/ (?:ac|al|am|ap|ba|ce|df|es|go|ma|mg|ms|mt|pa|pb|pe|pi|pr|rj|rn|ro|rr|rs|sc|se|sp|to)$/,'');
  if(primary&&club.uf!==primary.uf&&base(club.name)===base(primary.name)&&!` ${words(item?.title)} `.includes(` ${base(club.name)} ${club.uf.toLowerCase()} `))continue;
  if(directMention(item?.title,club))result.add(id);
 }
 if(!primary&&strongWorldPath(url)&&['futebol','palmeiras'].includes(item?.topic)){
  const matches=WORLD_NEWS_CLUBS.filter(club=>worldMention(item,club));
  if(matches.length<=2&&result.size+matches.filter(club=>!result.has(club.id)).length<=2)for(const club of matches)result.add(club.id);
 }
 return [...result];
}
