import {NEWS_CLUBS} from './news-clubs.js?v=20261201-dominio-1';
import {isMajorInternationalTitle} from './news-major-titles.js?v=w1612';
export {isMajorInternationalTitle} from './news-major-titles.js?v=w1612';
import {getNewsImpact,scoreNewsImpact,impactEventKey,newsSourceKey,validateImpactHold,isContinentalPreparation} from './news-impact.js?v=d1207';

export const HOME_CLUBS=Object.freeze(NEWS_CLUBS.filter(club=>(club.memberships||[]).some(row=>row.competition==='brasileirao'&&row.division==='a'&&String(row.season||club.season)==='2026')));
const homeClubIds=new Set(HOME_CLUBS.map(club=>club.id));
const filterKeys=['clubId','query','clubRegion','clubUf','clubCompetition','region','topic'];
export function isGeneralNewsHome(filters={},route={}){
  return !route.production&&!route.broadcast&&!filterKeys.some(key=>Boolean(filters[key]));
}
export function isFootballNews(item){return item.topic==='futebol'||item.topic==='palmeiras';}
function homeSubjectWords(value){
  // Quoted remarks about another player do not classify the article's subject.
  return foldCity(String(value||'').slice(0,2000).replace(/"[^"]*"|“[^”]*”|«[^»]*»|'[^']*'/g,' ')).replace(/\s+/g,' ').trim();
}
/** Use supplied football-category or player-subject wording, never a person's name. */
export function isWomensFootballArticle(item){
  try{
    const path=decodeURIComponent(new URL(item?.url).pathname).toLowerCase();
    if(/(?:^|\/)(?:futebol-feminino|brasileirao-feminino|selecao-feminina|libertadores-feminina|copa-do-mundo-feminina)(?:\/|$)/.test(path))return true;
  }catch{}
  const title=homeSubjectWords(item?.title),brief=homeSubjectWords(item?.sourceBrief);
  const competition=/\b(?:futebol|selecao|brasileirao|campeonato brasileiro|libertadores|supercopa|copa (?:do mundo|america|de campeoes)|paulistao|paulista|carioca|mineiro|gauchao)(?:\s+de\s+futebol)?\s+feminin[ao]\b/;
  const playerSubject=/^(?:(?:a|as|uma|duas)\s+)?(?:jogadoras?|goleiras?|zagueiras?|artilheiras?)\b/;
  // Some briefs omit the article before a common-gender role. A supplied
  // reflexive predicate still explicitly describes that player in the feminine.
  const playerPredicate=/^(?:(?:a|uma)\s+)?(?:atacante|meia|lateral|volante|atleta)\b[^.!?]{0,160}\bse\s+(?:tornar|sentir)\s+(?:ainda\s+)?(?:mais\s+)?(?:valorizadas?|preparadas?|respeitadas?|reconhecidas?|motivadas?|seguras?)\b/;
  return [title,brief].some(text=>competition.test(text)||playerSubject.test(text)||playerPredicate.test(text));
}
/** Editorial exclusions apply only to the main home cover, never the source list. */
export function isMainHomeHighlightEligible(item){
  if(!item||typeof item!=='object')return false;
  if(Array.isArray(item.clubIds)&&item.clubIds.includes('cbf-59896'))return false;
  try{
    const url=new URL(item.url);
    if(url.hostname==='ge.globo.com'&&url.pathname.startsWith('/mg/')&&/\/times\/athletic-club(?:\/|$)/.test(url.pathname))return false;
  }catch{}
  return !isWomensFootballArticle(item);
}
function nationalFootball(item){
  if(item.region!=='brasil')return false;
  if((item.clubIds||[]).some(id=>homeClubIds.has(id)))return true;
  try{return /^\/futebol\/(?:noticia\/|brasileirao-serie-a\/|copa-do-brasil\/|selecao-brasileira\/)|\/brasileirao-serie-a\//.test(new URL(item.url).pathname);}catch{return false;}
}
/** Coverage is explicit editorial selection; dates and attributed stories stay intact. */
export function selectHomeHighlights(items,{limit=3}={}){
  const football=items.filter(item=>isFootballNews(item)&&isMainHomeHighlightEligible(item)),selected=[],seen=new Set();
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

const clubById=new Map(NEWS_CLUBS.map(club=>[club.id,club]));
const foldCity=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const capitalCities=new Set(['São Luís','Teresina','Fortaleza','Natal','João Pessoa','Recife','Maceió','Aracaju','Salvador','Belo Horizonte','Vitória','Rio de Janeiro','São Paulo','Curitiba','Florianópolis','Porto Alegre','Brasília','Goiânia','Cuiabá','Campo Grande','Palmas','Belém','Manaus','Macapá','Boa Vista','Porto Velho','Rio Branco'].map(foldCity));
const regionalSource=club=>[club.newsUrl,club.newsFeed].some(value=>{try{return /\/(?:[a-z-]+-regiao|[a-z-]+-e-regiao|tem-esporte|zona-da-mata|triangulo-mineiro|sul-de-minas|norte-noroeste|serra-lagos-norte|sul-e-costa-verde)\//.test(new URL(value).pathname);}catch{return false;}});
const regionSpecs=Object.freeze([
 {id:'rio',label:'Rio de Janeiro',limit:4,preferred:['flamengo','vasco','fluminense','botafogo'],accept:club=>club.uf==='RJ'},
 {id:'minas',label:'Minas Gerais',limit:2,preferred:['cruzeiro','atletico-mg'],accept:club=>club.uf==='MG'},
 {id:'sao-paulo',label:'São Paulo',limit:2,preferredByRank:['palmeiras','corinthians','sao-paulo','santos'],accept:club=>club.uf==='SP'},
 {id:'sul',label:'Sul',limit:2,preferred:['gremio','internacional'],accept:club=>['PR','SC','RS'].includes(club.uf)},
 {id:'nordeste',label:'Nordeste',limit:2,accept:club=>['MA','PI','CE','RN','PB','PE','AL','SE','BA'].includes(club.uf)},
 {id:'interior',label:'Interior e amador',limit:2,accept:(club,item)=>!homeClubIds.has(club.id)&&(Boolean(club.city)&&!capitalCities.has(foldCity(club.city))||regionalSource(club)||/\b(?:amador|amadora)\b/i.test(item?.title||''))}
]);
function canonical(item){return newsSourceKey(item)||String(item?.id||'');}
function clubsOf(item){return [...new Set((item?.clubIds||[]).filter(id=>clubById.has(id)))];}
function boundedLimit(value,fallback){return Number.isFinite(Number(value))?Math.max(0,Math.min(20,Math.floor(Number(value)))):fallback;}
function suppliedPhoto(item){try{const url=new URL(item?.imageUrl);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port;}catch{return false;}}
// Merge only an identified current club/competition event. Ambiguous club or
// competition references retain their URL rather than guessing the outcome.
function postRoundEventKey(item,{now}){
 const kind=getNewsImpact(item,{now}).postRoundKind,ids=clubsOf(item);if(!['champion','relegation'].includes(kind)||ids.length!==1)return null;
 const text=foldCity(item.title)+' '+foldCity(item.sourceBrief)+' '+foldCity(item.url);
 const competitions=[['copa-do-brasil',/\bcopa do brasil\b|\/copa-do-brasil\//],['brasileirao',/\b(?:brasileirao|campeonato brasileiro|campeao brasileiro|titulo brasileiro)\b|\/brasileirao-serie-[ab]\//],['libertadores',/\blibertadores\b/],['sul-americana',/\bsul-americana\b/]].filter(([,pattern])=>pattern.test(text));
 const competition=competitions.length===1?competitions[0][0]:null;
 return competition?'postround:'+kind+':'+competition+':'+new Date(item.publishedAt).getUTCFullYear()+':'+ids[0]:null;
}
/** Coverage relevance is distinct from severity: established national clubs have
 * a broader audience; local serious events remain available in regional rows. */
export function scoreNewsSelection(item,options){return scoreNewsImpact(item,options)+(clubsOf(item).some(id=>homeClubIds.has(id))?22:0);}
/** Preserve every current filtered item; only ordering changes here. */
export function rankNewsImpact(items,{now=Date.now()}={}){
 return (Array.isArray(items)?items:[]).filter(item=>getNewsImpact(item,{now}).current).map((item,index)=>({item,index,score:scoreNewsSelection(item,{now})})).sort((a,b)=>b.score-a.score||Date.parse(b.item.publishedAt)-Date.parse(a.item.publishedAt)||a.index-b.index).map(row=>row.item);
}
function representatives(items,{now,editorialUrls}){
 const own=editorialUrls instanceof Set?editorialUrls:new Set(editorialUrls||[]),groups=new Map(),eventAnchors=[];
 const ranked=rankNewsImpact(items,{now});
 for(const item of ranked){const info=getNewsImpact(item,{now}),key=impactEventKey(item);if(info.importance>=80&&!info.lowPriority&&/^(?:death|antidoping):/.test(key)){const person=key.slice(key.indexOf(':')+1);if(person.length>=4)eventAnchors.push({key,person,kind:info.kind});}}
 const foldText=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 for(const item of ranked){
  let event=postRoundEventKey(item,{now})||impactEventKey(item);
  // A memorial/follow-up can omit the severe verb from its headline. Collapse
  // it only when the SAME person appears in its supplied brief and headline or
  // URL, and an assertive current primary event exists in this edition.
  if(event.startsWith('article:')&&typeof item.sourceBrief==='string'){
   const briefInfo=getNewsImpact({...item,title:item.sourceBrief},{now});
   const text=foldText(item.sourceBrief),identity=foldText(item.title)+' '+foldText(item.url);
   const linked=eventAnchors.find(anchor=>anchor.kind===briefInfo.kind&&text.includes(anchor.person)&&identity.includes(anchor.person));
   if(linked)event=linked.key;
  }
  const prior=groups.get(event);
  if(!prior){groups.set(event,item);continue;}
  // Prefer a publisher-supplied photo only inside the SAME identified sporting
  // event; an unrelated photographed story cannot replace the title coverage.
  if(event.startsWith('postround:')&&suppliedPhoto(item)!==suppliedPhoto(prior)){if(suppliedPhoto(item))groups.set(event,item);continue;}
  const held=validateImpactHold(item,{now,activeOnly:true}),heldPrior=validateImpactHold(prior,{now,activeOnly:true});
  if(Boolean(held)!==Boolean(heldPrior)){if(held)groups.set(event,item);continue;}
  if(held&&heldPrior&&held.startedAt!==heldPrior.startedAt){if(held.startedAt<heldPrior.startedAt)groups.set(event,item);continue;}
  const ownItem=own.has(canonical(item)),ownPrior=own.has(canonical(prior));
  // An authored original takes precedence only within the SAME event. It can
  // never turn a routine training post into an important national headline.
  const info=getNewsImpact(item,{now}),priorInfo=getNewsImpact(prior,{now});
  if(priorInfo.lowPriority&&!info.lowPriority||info.lowPriority===priorInfo.lowPriority&&(ownItem&&!ownPrior||ownItem===ownPrior&&Boolean(item.imageUrl)>Boolean(prior.imageUrl)&&info.score>=priorInfo.score-12))groups.set(event,item);
 }
 return rankNewsImpact([...groups.values()],{now});
}
/** Four leading events, without monopolising the page with one club. */
function legacyImpactHighlights(ranked,{now,size,diversifyClubs}){
 const selected=[],seen=new Set(),clubs=new Set();
 const fresh=ranked.filter(item=>Date.parse(item.publishedAt)>=Number(now)-72*3600000),pool=fresh.length>=size?fresh:ranked;
 const available=pool.filter(item=>!getNewsImpact(item,{now}).lowPriority);
 // Confirmed current title/relegation coverage gets up to two positions before
 // older holds, including when a held off-field story concerns the same club.
 const roundKinds=new Set(),roundClubs=new Set(),roundEvents=new Set();
 const outcomes=available.filter(item=>clubsOf(item).length>0&&['champion','relegation'].includes(getNewsImpact(item,{now}).postRoundKind)&&Date.parse(item.publishedAt)>=Number(now)-48*3600000).sort((a,b)=>Number(getNewsImpact(a,{now}).postRoundKind==='relegation')-Number(getNewsImpact(b,{now}).postRoundKind==='relegation'));
 for(const item of outcomes){
  if(selected.length>=Math.min(2,size))break;const key=canonical(item),kind=getNewsImpact(item,{now}).postRoundKind,ids=clubsOf(item),event=postRoundEventKey(item,{now})||impactEventKey(item);
  if(!key||seen.has(key)||roundKinds.has(kind)||roundEvents.has(event)||ids.some(id=>roundClubs.has(id)))continue;
  selected.push(item);seen.add(key);roundKinds.add(kind);roundEvents.add(event);for(const id of ids){clubs.add(id);roundClubs.add(id);}
 }
 // At most two existing severe stories cross editions. Selecting the page
 // never writes, restarts or removes their original48-hour metadata.
 const held=ranked.filter(item=>validateImpactHold(item,{now,activeOnly:true})).sort((a,b)=>Date.parse(a.impactStartedAt)-Date.parse(b.impactStartedAt));
 let holdsSelected=0;
 for(const item of held){
  if(selected.length>=size||holdsSelected>=2)break;const key=canonical(item),ids=clubsOf(item);if(!key||seen.has(key)||ids.some(id=>clubs.has(id)))continue;
  selected.push(item);seen.add(key);holdsSelected++;for(const id of ids)clubs.add(id);
 }
 for(const item of available){
  if(selected.length>=size)break;const key=canonical(item),ids=clubsOf(item);if(!key||seen.has(key)||validateImpactHold(item,{now,activeOnly:true})||diversifyClubs&&ids.some(id=>clubs.has(id)))continue;
  selected.push(item);seen.add(key);for(const id of ids)clubs.add(id);
 }
 return selected;
}
// Cover freshness is separate from seven-day retention and the original holds.
// Foreign club IDs also participate in cover diversity, while regional mapping
// continues to use only the verified catalogue through clubsOf().
function highlightClubIds(item){return [...new Set((Array.isArray(item?.clubIds)?item.clubIds:[]).filter(id=>typeof id==='string'&&id.length>0))];}
export function selectImpactHighlights(items,{now=Date.now(),limit=4,editorialUrls=new Set(),diversifyClubs=true}={}){
 const at=Number.isFinite(Number(now))?Number(now):Date.now(),size=boundedLimit(limit,4);
 const ranked=representatives((Array.isArray(items)?items:[]).filter(isFootballNews),{now:at,editorialUrls}).filter(item=>Date.parse(item.publishedAt)<=at);
 const legacy=legacyImpactHighlights(ranked,{now:at,size,diversifyClubs});
 if(size!==4)return legacy;
 const recentBoundary=at-12*3600000,selected=[],seen=new Set(),events=new Set(),clubs=new Set();
 const eventOf=item=>postRoundEventKey(item,{now:at})||impactEventKey(item);
 const take=item=>{const key=canonical(item),event=eventOf(item),ids=highlightClubIds(item);if(!key||seen.has(key)||events.has(event)||diversifyClubs&&ids.some(id=>clubs.has(id)))return false;selected.push(item);seen.add(key);events.add(event);for(const id of ids)clubs.add(id);return true;};
 const eligible=ranked.filter(item=>!getNewsImpact(item,{now:at}).lowPriority);
 // Keep urgent facts prominent; otherwise prefer the freshest four-hour desk.
 const freshnessBand=item=>{const info=getNewsImpact(item,{now:at}),age=(at-Date.parse(item.publishedAt))/3600000;return info.importance>=84?-1:age<=4?0:age<=8?1:2;};
 const coverageBand=item=>getNewsImpact(item,{now:at}).importance>=84?-1:clubsOf(item).some(id=>homeClubIds.has(id))?0:1;
 eligible.sort((a,b)=>coverageBand(a)-coverageBand(b)||freshnessBand(a)-freshnessBand(b)||scoreNewsSelection(b,{now:at})-scoreNewsSelection(a,{now:at})||Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 // Preserve one confirmed national outcome from the previous edition without
 // letting a newer routine post of that club consume its fourth cover slot.
 // Reserve it only when three distinct recent events from other clubs exist.
 const previousOutcome=diversifyClubs&&ranked.find(item=>{const stamp=Date.parse(item.publishedAt),info=getNewsImpact(item,{now:at});return stamp<recentBoundary&&stamp>=at-48*3600000&&clubsOf(item).some(id=>homeClubIds.has(id))&&['champion','relegation'].includes(info.postRoundKind);});
 let reserved=null;
 if(previousOutcome){
  const reservedClubs=new Set(highlightClubIds(previousOutcome)),trialEvents=new Set(),trialClubs=new Set();let count=0;
  const urgentCurrent=eligible.some(item=>Date.parse(item.publishedAt)>=recentBoundary&&getNewsImpact(item,{now:at}).importance>=84&&highlightClubIds(item).some(id=>reservedClubs.has(id)));
  if(!urgentCurrent)for(const item of eligible){const ids=highlightClubIds(item),event=eventOf(item);if(Date.parse(item.publishedAt)<recentBoundary||ids.some(id=>reservedClubs.has(id)||trialClubs.has(id))||trialEvents.has(event))continue;trialEvents.add(event);for(const id of ids)trialClubs.add(id);if(++count===3){reserved=previousOutcome;break;}}
 }
 const reservedClubs=new Set(reserved?highlightClubIds(reserved):[]);
 for(const item of eligible){if(selected.length===3)break;if(Date.parse(item.publishedAt)>=recentBoundary&&!highlightClubIds(item).some(id=>reservedClubs.has(id)))take(item);}
 // Keep one or two recent events at the front even when coverage is sparse.
 // Only an edition with no recent event keeps the established order exactly.
 if(selected.length===0)return legacy;
 if(selected.length<3){for(const item of [...legacy,...eligible]){if(selected.length===4)break;take(item);}return selected;}
 const priorImpact=[...(reserved?[reserved]:[]),...legacy,...eligible].filter(item=>{const stamp=Date.parse(item.publishedAt),info=getNewsImpact(item,{now:at});return stamp<recentBoundary&&stamp>=at-48*3600000&&(['champion','relegation'].includes(info.postRoundKind)||validateImpactHold(item,{now:at,activeOnly:true}));});
 for(const item of priorImpact){if(take(item))break;}
 const filler=[...eligible.filter(item=>Date.parse(item.publishedAt)>=recentBoundary),...eligible.filter(item=>Date.parse(item.publishedAt)<recentBoundary)];
 for(const item of filler){if(selected.length===4)break;take(item);}
 return selected;
}
/** Regional coverage uses verified club IDs and the catalogue, never title guesses. */
export function selectHomeEdition(items,{now=Date.now(),limit=4,editorialUrls=new Set(),direct=false}={}){
 const ranked=representatives((Array.isArray(items)?items:[]).filter(isFootballNews),{now,editorialUrls}),highlights=direct?selectDirectHomeHighlights(ranked,{now,limit,editorialUrls}):selectImpactHighlights(ranked.filter(isMainHomeHighlightEligible),{now,limit,editorialUrls}),seen=new Set(highlights.map(canonical)),events=new Set(highlights.map(impactEventKey)),clubCounts=new Map();
 for(const item of highlights)for(const id of clubsOf(item))clubCounts.set(id,(clubCounts.get(id)||0)+1);
 const outcomeClubs=new Set(highlights.filter(item=>['champion','relegation'].includes(getNewsImpact(item,{now}).postRoundKind)).flatMap(item=>clubsOf(item).filter(id=>homeClubIds.has(id))));
 const preparationForOutcome=item=>isContinentalPreparation(item,{now})&&clubsOf(item).some(id=>outcomeClubs.has(id));
 const regions=[],editionRegions=direct?[...regionSpecs.slice(0,5),{id:'norte',label:'Norte',limit:2,accept:club=>['AC','AM','AP','PA','RO','RR','TO'].includes(club.uf)},...regionSpecs.slice(5)]:regionSpecs;
 const regionRanked=direct?ranked.filter(item=>isDirectHomeRecent(item,{now})).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)):ranked;
 // Reserve actual interior coverage before a state-wide slot consumes it.
 // The final display order remains Rio, Minas, SP, Sul, Nordeste, Interior.
 for(const spec of [...editionRegions].sort((a,b)=>Number(b.id==='interior')-Number(a.id==='interior'))){
  const selected=[],localClubs=new Set();
  const canTake=item=>{const key=canonical(item),event=impactEventKey(item),ids=clubsOf(item),matching=ids.filter(id=>spec.accept(clubById.get(id),item));return selected.length<spec.limit&&Boolean(key)&&!seen.has(key)&&!events.has(event)&&matching.length>0&&matching.some(id=>!localClubs.has(id))&&!ids.some(id=>(clubCounts.get(id)||0)>=2)&&!getNewsImpact(item,{now}).lowPriority;};
  const take=item=>{if(!item||!canTake(item))return;const ids=clubsOf(item);selected.push(item);seen.add(canonical(item));events.add(impactEventKey(item));for(const id of ids.filter(id=>spec.accept(clubById.get(id),item)))localClubs.add(id);for(const id of ids)clubCounts.set(id,(clubCounts.get(id)||0)+1);};
  const mainFirst=direct?regionRanked:[...regionRanked].sort((a,b)=>Number(preparationForOutcome(b))-Number(preparationForOutcome(a))||Number(getNewsImpact(a,{now}).minor)-Number(getNewsImpact(b,{now}).minor));
  for(const id of spec.preferred||[]){if(localClubs.has(id))continue;take(mainFirst.find(item=>clubsOf(item).includes(id)&&canTake(item)));}
  for(const item of mainFirst.filter(item=>clubsOf(item).some(id=>(spec.preferredByRank||[]).includes(id))))take(item);
  for(const item of regionRanked)take(item);
  if(direct)selected.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  if(selected.length)regions.push({id:spec.id,label:spec.label,items:selected});
 }
 regions.sort((a,b)=>editionRegions.findIndex(spec=>spec.id===a.id)-editionRegions.findIndex(spec=>spec.id===b.id));
 return{highlights,regions,...(direct?{recentItems:ranked.filter(item=>isPrimaryHomeRecent(item,{now})).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))}:{})};
}

export const PRIMARY_HOME_CLUB_IDS=Object.freeze(['palmeiras','corinthians','sao-paulo','santos','flamengo','vasco','fluminense','botafogo','cruzeiro','atletico-mg','gremio','internacional']);
const primaryClubIds=new Set(PRIMARY_HOME_CLUB_IDS);
export const DIRECT_HOME_CLUB_IDS=Object.freeze([...PRIMARY_HOME_CLUB_IDS,"bahia","vitoria","cbf-63238","cbf-20031","cbf-20010","cbf-20023","cbf-20039","remo","cbf-20017","cbf-20058","cbf-59879","chapecoense"]);
const directClubIds=new Set(DIRECT_HOME_CLUB_IDS);
const directClub=item=>clubsOf(item).some(id=>directClubIds.has(id));
const primaryClub=item=>clubsOf(item).some(id=>primaryClubIds.has(id));
// Routine holidays and administration belong to the club coverage, not the
// leading sporting edition. A classified sporting fact keeps its own priority.
function primaryHomeBackground(item,{now}){
 return getNewsImpact(item,{now}).kind==='routine'&&/\b(?:ferias|presidente|dirigente|conselho|gestoes|diretoria|viraliza|seguidores|folha salarial|(?:reduz|reduzir|reduzira|corta|cortar) (?:a )?folha)\b/.test(foldCity(item.title));
}
export function isDirectHomeRecent(item,{now=Date.now()}={}){
 const age=Number(now)-Date.parse(item?.publishedAt),info=getNewsImpact(item,{now});
 return directClub(item)&&isFootballNews(item)&&info.current&&!info.lowPriority&&age>=0&&age<=6*3600000;
}
export function isPrimaryHomeRecent(item,{now=Date.now()}={}){
 return primaryClub(item)&&isDirectHomeRecent(item,{now})&&!primaryHomeBackground(item,{now});
}
export function isCurrentHomeRunnerUp(item,{now=Date.now()}={}){
 const age=Number(now)-Date.parse(item?.publishedAt),info=getNewsImpact(item,{now}),title=foldCity(item?.title);
 if(!isFootballNews(item)||!primaryClub(item)||!info.current||info.lowPriority||info.minor||age<0||age>48*3600000)return false;
 if(/\b(?:nao|nunca|nega|desmente|pode|podera|poderia|sera|seria|relembra|relembre|recorda|cria do|revelado pelo|ex-jogador|ex-atleta|ex-tecnico)\b/.test(title))return false;
 if([...title.matchAll(/\b(?:19|20)\d{2}\b/g)].some(m=>Number(m[0])<new Date(item.publishedAt).getUTCFullYear()))return false;
 if(!/\b(?:copa do brasil|brasileirao|campeonato brasileiro|libertadores|sul-americana|intercontinental|mundial de clubes)\b/.test(title)||!/\b(?:e|foi|termina|terminou|fica|ficou)\s+(?:(?:com|como)\s+(?:o\s+)?|o\s+)?vice[- ]?(?:campeao|campea|campeonato)\b/.test(title))return false;
 const words=' '+title.replace(/[^a-z0-9]+/g,' ').trim()+' ';
 return clubsOf(item).some(id=>primaryClubIds.has(id)&&[clubById.get(id)?.name,id.replace(/-/g,' '),...(id==='internacional'?['Inter']:[]),...(id==='atletico-mg'?['Atlético Mineiro']:[])].filter(Boolean).some(name=>{const subject=foldCity(name).replace(/[^a-z0-9]+/g,' ').trim();return words.includes(' '+subject+' ')&&new RegExp('(?:^|[^a-z0-9])'+subject.replace(/ /g,'\\s+')+'\\s+(?:e|foi|termina|terminou|fica|ficou)\\s+(?:(?:com|como)\\s+(?:o\\s+)?|o\\s+)?vice[- ]?(?:campeao|campea|campeonato)\\b').test(title);}));
}
/** A short-lived sporting outcome and its next competition lead the edition.
 * Source dates are never rewritten. The rest of the cover is newest first. */
export function selectDirectHomeHighlights(items,{now=Date.now(),limit=4,editorialUrls=new Set()}={}){
 const candidates=(Array.isArray(items)?items:[]).filter(isMainHomeHighlightEligible);
 const major=candidates.filter(item=>isMajorInternationalTitle(item,{now})).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 const at=Number(now),size=boundedLimit(limit,4),pool=representatives(candidates.filter(isFootballNews),{now:at,editorialUrls})
  .filter(item=>primaryClub(item)&&!primaryHomeBackground(item,{now:at})&&!getNewsImpact(item,{now:at}).lowPriority&&Date.parse(item.publishedAt)<=at)
  .sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)||scoreNewsSelection(b,{now:at})-scoreNewsSelection(a,{now:at}));
 const selected=[],seen=new Set(),counts=new Map();
 const take=(item,max=1)=>{if(!item||selected.length>=size)return false;const key=canonical(item),ids=clubsOf(item);if(seen.has(key)||ids.some(id=>(counts.get(id)||0)>=max))return false;selected.push(item);seen.add(key);for(const id of ids)counts.set(id,(counts.get(id)||0)+1);return true;};
 take(major[0]);
 const currentEvent=item=>at-Date.parse(item.publishedAt)<=48*3600000;
 const champion=pool.find(item=>currentEvent(item)&&getNewsImpact(item,{now:at}).postRoundKind==='champion');
 take(champion);
 const championClubs=new Set(champion?clubsOf(champion):[]);
 const preparation=pool.find(item=>currentEvent(item)&&isContinentalPreparation(item,{now:at})&&(!champion||clubsOf(item).some(id=>championClubs.has(id))));
 take(preparation,2);
 // Only a supplied current vice-championship reference identifies the runner-up;
 // ordinary stories cannot acquire that status merely by mentioning a final.
 const runnerUp=pool.find(item=>isCurrentHomeRunnerUp(item,{now:at})&&!clubsOf(item).some(id=>championClubs.has(id)));
 if(runnerUp){const ids=new Set(clubsOf(runnerUp));take(pool.find(item=>isDirectHomeRecent(item,{now:at})&&clubsOf(item).some(id=>ids.has(id)))||runnerUp);}
 for(const item of pool)if(isDirectHomeRecent(item,{now:at}))take(item);
 return selected;
}
