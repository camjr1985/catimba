import {NEWS_CLUBS} from './news-clubs.js?v=20261130-todas-series';

export const HOME_CLUBS=Object.freeze(NEWS_CLUBS.filter(club=>(club.memberships||[]).some(row=>row.competition==='brasileirao'&&String(row.season||club.season)==='2026')));
const homeClubIds=new Set(HOME_CLUBS.map(club=>club.id));
const filterKeys=['clubId','query','clubRegion','clubUf','clubCompetition','region','topic'];
export function isGeneralNewsHome(filters={},route={}){
  return !route.production&&!route.broadcast&&!filterKeys.some(key=>Boolean(filters[key]));
}
export function isFootballNews(item){return item.topic==='futebol'||item.topic==='palmeiras';}
function nationalFootball(item){
  if(item.region!=='brasil')return false;
  if((item.clubIds||[]).some(id=>homeClubIds.has(id)))return true;
  try{return /^\/futebol\/(?:noticia\/|brasileirao-serie-a\/|copa-do-brasil\/|selecao-brasileira\/)|\/brasileirao-serie-a\//.test(new URL(item.url).pathname);}catch{return false;}
}
/** Coverage is explicit editorial selection; dates and attributed stories stay intact. */
export function selectHomeHighlights(items,{limit=3}={}){
  const football=items.filter(isFootballNews),selected=[],seen=new Set();
  const pick=pool=>{
    const clubs=new Set(selected.flatMap(item=>item.clubIds||[])),sources=new Set(selected.map(item=>item.sourceId));
    const available=pool.filter(item=>!seen.has(item.id)),newest=Math.max(...available.map(item=>Date.parse(item.publishedAt)));
    // Diversify within a recent edition, rather than promote a much older post
    // merely because it has another publisher. Sparse coverage still gets a slot.
    const candidates=available.filter(item=>Date.parse(item.publishedAt)>=newest-48*60*60*1000);
    candidates.sort((a,b)=>Number((a.clubIds||[]).some(id=>clubs.has(id)))-Number((b.clubIds||[]).some(id=>clubs.has(id)))
      ||Number(sources.has(a.sourceId))-Number(sources.has(b.sourceId))||Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
    const item=candidates[0];if(item){selected.push(item);seen.add(item.id);}return item;
  };
  const brazil=football.filter(item=>item.region==='brasil'),national=brazil.filter(nationalFootball);
  const world=football.filter(item=>item.region==='mundo'),international=football.filter(item=>item.region==='mundo'||item.region==='america-do-sul');
  if(selected.length<limit)pick(national.length?national:brazil);
  if(selected.length<limit)pick(world.length?world:international);
  const preferred=football.filter(item=>nationalFootball(item)||item.region==='mundo'||item.region==='america-do-sul');
  while(selected.length<limit&&(pick(preferred)||pick(football))){}
  return selected;
}
