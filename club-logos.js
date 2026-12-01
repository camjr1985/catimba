import {NEWS_CLUBS,WORLD_NEWS_CLUBS,getNewsClub,findNewsClub} from './news-clubs.js?v=20261201-precisao-1';
import {CLUB_LOGO_DATA,CLUB_LOGO_COVERAGE} from './club-logo-data.js?v=20261130-escudos';

export {CLUB_LOGO_COVERAGE};
const known=new Map([...NEWS_CLUBS,...WORLD_NEWS_CLUBS].map(club=>[club.id,club]));
function resolveClub(value){
  if(typeof value==='string')return getNewsClub(value)||findNewsClub(value);
  if(!value||typeof value!=='object')return null;
  return known.get(value.id)||findNewsClub(value)||null;
}
/** Only publisher-linked, reviewed sources enter the fallback chain. */
export function getClubLogoSources(value){
  const club=resolveClub(value);
  if(club&&Object.hasOwn(CLUB_LOGO_DATA,club.id))return [...CLUB_LOGO_DATA[club.id].urls];
  if(club?.id.startsWith('world-espn-'))try{const url=new URL(club.logoUrl);if(url.protocol==='https:'&&url.hostname==='a.espncdn.com'&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&new RegExp(`^/i/teamlogos/soccer/(?:500|500-dark)/${club.espnId}\\.png$`).test(url.pathname))return[url.href];}catch{}
  return [];
}
function initials(name){
  const words=String(name||'Clube').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().match(/[A-Z0-9]+/g)||['CL'];
  const meaningful=words.filter(word=>!['DE','DA','DO','DOS','DAS','FC','EC','SAF','CLUBE','FUTEBOL'].includes(word));
  const chosen=meaningful.length?meaningful:words;
  return chosen.length===1?chosen[0].slice(0,3):chosen.slice(0,3).map(word=>word[0]).join('');
}
/** A visible monogram remains while loading and after every real source fails. */
export function createClubLogo(document,value,{size=32,className='',alt='',loading='lazy'}={}){
  const club=resolveClub(value),name=club?.name||(typeof value==='string'?value:value?.name)||'Clube',uf=club?.uf||value?.uf||'';
  const pixels=Number.isFinite(Number(size))?Math.max(16,Math.min(256,Number(size))):32;
  const wrapper=document.createElement('span');wrapper.className=`club-logo${className?` ${className}`:''}`;wrapper.setAttribute('data-club-logo',club?.id||'unknown');
  wrapper.title=`${name}${uf?` · ${uf}`:''}`;
  wrapper.style.cssText=`display:inline-flex;position:relative;align-items:center;justify-content:center;flex:0 0 ${pixels}px;width:${pixels}px;height:${pixels}px;vertical-align:middle;overflow:hidden;isolation:isolate`;
  if(alt){wrapper.setAttribute('role','img');wrapper.setAttribute('aria-label',alt);}else wrapper.setAttribute('aria-hidden','true');
  const fallback=document.createElement('span');fallback.className='club-logo-fallback';fallback.setAttribute('aria-hidden','true');
  fallback.style.cssText=`display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100%;box-sizing:border-box;border:1px solid #739584;border-radius:5px;background:#e4eee8;color:#153225;line-height:1;font-family:Arial,sans-serif`;
  const letters=document.createElement('b');letters.textContent=initials(name);letters.style.cssText=`font-size:${Math.max(9,Math.round(pixels*.36))}px;font-weight:800`;fallback.append(letters);
  if(uf&&pixels>=28){const state=document.createElement('small');state.textContent=uf;state.style.cssText=`font-size:${Math.max(8,Math.round(pixels*.23))}px;margin-top:2px`;fallback.append(state);}
  wrapper.append(fallback);
  const sources=getClubLogoSources(club||value);
  if(!sources.length){wrapper.setAttribute('data-logo-state','fallback');wrapper.title+= ' · escudo indisponível';return wrapper;}
  const image=document.createElement('img');image.alt='';image.width=pixels;image.height=pixels;image.loading=loading==='eager'?'eager':'lazy';image.decoding='async';
  image.style.cssText='display:block;position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0';
  let index=0;
  image.addEventListener('load',()=>{image.style.opacity='1';fallback.hidden=true;fallback.style.display='none';fallback.style.visibility='hidden';wrapper.setAttribute('data-logo-state','loaded');});
  image.addEventListener('error',()=>{
    fallback.hidden=false;fallback.style.display='flex';fallback.style.visibility='visible';image.style.opacity='0';
    if(++index<sources.length){wrapper.setAttribute('data-logo-state','loading');image.src=sources[index];}
    else {image.hidden=true;wrapper.setAttribute('data-logo-state','fallback');wrapper.title+= ' · escudo indisponível';}
  });
  wrapper.setAttribute('data-logo-state','loading');wrapper.append(image);image.src=sources[index];return wrapper;
}
