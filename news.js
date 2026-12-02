import {setNewsSnapshot,selectNews,subscribeNews,requestNewsBroadcast} from './news-store.js?v=20261130-noticias-tv';
import {NEWS_CLUBS,WORLD_NEWS_CLUBS,WORLD_CLUB_CATALOG_META,getNewsClub,inferNewsClubIds} from './news-clubs.js?v=20261201-dominio-1';
import {REGIONS as BRAZIL_REGIONS,STATE_NAMES} from './football-regions.js?v=20261130-regioes';
import {COMPETITION_BY_ID} from './competition-config.js?v=20261130-todas-series';
import {openNewsReader,getNewsDisplay,getNewsEditorial,loadNewsEditorial,subscribeNewsEditorial} from './news-reader.js?v=20261202-contexto-noticias-1';
import {requestJSON,copyText,safeStorage} from './news-platform.js?v=20261130-cux';
import {getNewsRoute,newsHref,navigateNews,subscribeNewsRoute,closeNewsRoute,rememberNewsScroll,isNewsRouteClosing} from './news-routing.js?v=20261201-navegacao-1';
import {createClubLogo} from './club-logos.js?v=20261201-dominio-1';
import {HOME_CLUBS,isGeneralNewsHome,isFootballNews,selectHomeEdition,selectImpactHighlights,rankNewsImpact} from './news-home.js?v=20261202-contexto-noticias-1';
import {validateImpactHold} from './news-impact.js?v=20261202-contexto-noticias-1';
import {NEWS_TIME_ZONES as DISPLAY_TIME_ZONES,resolveNewsTimeZone,formatNewsPublication,newsImageAttribution} from './news-time.js?v=20261202-contexto-noticias-1';
const NEWS_URL='https://raw.githubusercontent.com/camjr1985/catimba/codex/news-feed/news-data.json';
const CACHE_KEY='catimba:news:v1',FEATURE_KEY='catimba:news-featured:v1',FEATURE_LIST_KEY='catimba:news-featured:v2',CLUB_KEY='catimba:news-club:v1';
const SOURCES={ge:{name:'ge',hosts:['ge.globo.com']},palmeiras:{name:'Palmeiras · oficial',hosts:['www.palmeiras.com.br','palmeiras.com.br']}};
const REGIONS={brasil:'Brasil','america-do-sul':'América do Sul',mundo:'Mundo'};
const TOPICS={palmeiras:'Futebol',futebol:'Futebol',esportes:'Outros esportes'};
const WEEK=7*24*60*60*1000;
const NORMALIZATION_REVISION=2;
const snapshotRevision=data=>Number.isInteger(data?.normalizationRevision)&&data.normalizationRevision>=0&&data.normalizationRevision<=NORMALIZATION_REVISION?data.normalizationRevision:0;
export const MAX_NEWS_ITEMS=1800;
export const MAX_NEWS_BYTES=4_000_000;
const CLUB_PAGE_SIZE=20;
export const CLUB_DIRECTORY=Object.freeze([...NEWS_CLUBS,...WORLD_NEWS_CLUBS]);
const WORLD_COMPETITIONS=WORLD_CLUB_CATALOG_META.coverage.competitions;
const WORLD_COUNTRIES=new Map(WORLD_COMPETITIONS.map(row=>[row.competition,row.countryGroup]).filter(([,group])=>group?.key&&group?.label));
const worldClub=club=>club?.id?.startsWith('world-espn-')===true;
const clubLocation=club=>worldClub(club)?[typeof club.countryLabel==='string'?club.countryLabel:typeof club.country==='string'?club.country:club.memberships?.[0]?.label||'Internacional',club.city].filter(Boolean).join(' · '):[club.uf,club.city].filter(Boolean).join(' · ');
const searchKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const topicWords=value=>searchKey(value).replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
const organizationOwners=new Map();
for(const club of NEWS_CLUBS)for(const value of [club.name,club.officialName,club.fullName,...(club.aliases||[])]){
  const name=topicWords(value);if(name.split(' ').length<2||!/(?:^| )(?:club|clube|futebol|esporte)(?: |$)/.test(name))continue;
  if(!organizationOwners.has(name))organizationOwners.set(name,new Set());organizationOwners.get(name).add(club.id);
}
function normalizedTopic(raw,url){
  const original=Object.hasOwn(TOPICS,raw.topic)?raw.topic:'esportes';
  if(raw.sourceId!=='ge'||url.hostname!=='ge.globo.com')return original;
  const path=url.pathname.toLowerCase(),title=topicWords(raw.title);
  if(/\/(?:basquete|futsal|volei|voleibol|futebol-americano|natacao|handebol|judo|boxe|mma|ufc|combate|ginastica(?:-(?:artistica|ritmica))?|atletismo|tenis|surfe|surf|skate)(?:\/|$)/.test(path))return 'esportes';
  if(original!=='esportes')return original;
  if(/(?:^| )(?:basquete|basquetebol|futsal|volei|voleibol|futebol americano|natacao|handebol|judo|boxe|mma|ufc|ginastica|atletismo|tenis|surfe|surf|skate)(?: |$)/.test(title))return original;
  if(/\/(?:futebol|futebol-feminino)(?:\/|$)/.test(path))return 'futebol';
  const uf=/^\/([a-z]{2})\/(?:[^/]+\/)*noticia\//.exec(path)?.[1]?.toUpperCase();
  const ids=[...new Set(Array.isArray(raw.clubIds)?raw.clubIds:[])],clubs=ids.map(getNewsClub);
  if(!uf||!Object.hasOwn(STATE_NAMES,uf)||!ids.length||ids.length>2||clubs.some(club=>!club||worldClub(club)||club.uf!==uf))return original;
  const supported=inferNewsClubIds({...raw,url:url.href,topic:'futebol'});
  if(!supported.length)return original;
  const organization=[...organizationOwners].some(([name,owners])=>owners.size===1&&supported.includes([...owners][0])&&` ${title} `.includes(` ${name} `));
  const football=/(?:^| )(?:cbf|brasileirao)(?: |$)|(?:^| )copa do brasil(?: |$)|(?:^| )serie [abcd](?: |$)/.test(title);
  return organization||football?'futebol':original;
}
export function clubCompetitions(club){
  if(Array.isArray(club?.memberships))return club.memberships.map(row=>typeof row==='string'?{competition:row}:row).filter(row=>row?.competition);
  if(Array.isArray(club?.competitions))return club.competitions.map(row=>typeof row==='string'?{competition:row}:row).filter(row=>row?.competition);
  return club?.competition?[{competition:club.competition,season:club.season}]:[];
}
export function filterNewsClubs(clubs,{region='',competition='',uf='',query=''}={}){
  // The regional entry keeps clubs whose city is unknown; it is not an inferred amateur/geographic classification.
  const normalize=value=>searchKey(value).trim().replace(/\s+/g,' '),needle=normalize(query);
  const candidates=clubs.filter(club=>(!region||(region==='interior'||region==='brasil'?!worldClub(club):region==='mundo'?worldClub(club):club.region===region))&&(!competition||clubCompetitions(club).some(row=>row.competition===competition))&&(!uf||(uf.startsWith('world:')?worldClub(club)&&clubCompetitions(club).some(row=>WORLD_COUNTRIES.get(row.competition)?.key===uf.slice(6)):club.uf===uf)));
  if(!needle)return candidates;
  const names=club=>[club.name,...(club.aliases||[]),...(club.id==='world-espn-83'?['Barça']:[])];
  // Keep genuine homonyms selectable; geography is the fallback when no club identity matches exactly.
  const exact=candidates.filter(club=>names(club).some(name=>normalize(name)===needle));
  if(exact.length)return exact;
  return candidates.filter(club=>needle.split(' ').every(term=>searchKey([...names(club),club.id,...clubCompetitions(club).map(row=>row.label||''),club.uf||'',club.city||'',STATE_NAMES[club.uf]||''].join(' ')).includes(term)));
}

export function newsImageUrl(value,sourceId){
  if(typeof value!=='string'||value.length>2500)return null;
  try{const url=new URL(value);if(url.protocol!=='https:'||url.port||url.username||url.password)return null;
    if(sourceId==='ge'&&url.hostname==='s2-ge.glbimg.com')return url.href;
    if(sourceId==='palmeiras'&&['palmeiras.com.br','www.palmeiras.com.br'].includes(url.hostname)&&url.pathname.startsWith('/wp-content/uploads/'))return url.href;
  }catch{}return null;
}

/** Public headlines only: require an attributed publisher, a safe link and a recent date. */
export function normalizeNews(payload,{now=Date.now(),fromCache=false}={}){
  if(payload?.version!==1||!Array.isArray(payload.items)||payload.items.length>MAX_NEWS_ITEMS
    ||!Number.isFinite(Date.parse(payload.updatedAt))||Date.parse(payload.updatedAt)>now+300000)throw Error('Seleção de notícias inválida.');
  if(new TextEncoder().encode(JSON.stringify(payload)).byteLength>MAX_NEWS_BYTES)throw Error('Seleção de notícias inválida.');
  const seen=new Set(),items=[];
  for(const raw of payload.items){
    const source=Object.hasOwn(SOURCES,raw?.sourceId)?SOURCES[raw.sourceId]:null,published=Date.parse(raw?.publishedAt);
    if(!source||!Number.isFinite(published)||published<now-WEEK||published>now+300000
      ||typeof raw.title!=='string'||!raw.title.trim()||raw.title.length>350)continue;
    let url;
    try{url=new URL(raw.url);if(url.protocol!=='https:'||!source.hosts.includes(url.hostname)||url.port||url.username||url.password)continue;url.hash='';url.search='';}catch{continue;}
    if(seen.has(url.href))continue;seen.add(url.href);
    const item={id:url.href,title:raw.title.trim(),url:url.href,sourceId:raw.sourceId,sourceName:source.name,
      publishedAt:new Date(published).toISOString(),topic:normalizedTopic(raw,url),region:Object.hasOwn(REGIONS,raw.region)?raw.region:'mundo',
      imageUrl:newsImageUrl(raw.imageUrl,raw.sourceId),imageCredit:typeof raw.imageCredit==='string'?raw.imageCredit.trim().slice(0,250):null,
      sourceBrief:typeof raw.sourceBrief==='string'?raw.sourceBrief.trim().split(/\s+/).slice(0,25).join(' ').slice(0,500):null,
      author:typeof raw.author==='string'?raw.author.trim().slice(0,160):null};
    item.clubIds=inferNewsClubIds({...item,clubIds:raw.clubIds});
    if(Object.hasOwn(DISPLAY_TIME_ZONES,raw.displayTimeZone)&&DISPLAY_TIME_ZONES[raw.displayTimeZone]===raw.displayTimeZoneLabel){
      const zone=resolveNewsTimeZone({...item,displayTimeZone:raw.displayTimeZone,displayTimeZoneLabel:raw.displayTimeZoneLabel});item.displayTimeZone=zone.timeZone;item.displayTimeZoneLabel=zone.label;
    }
    const hold=validateImpactHold({...item,impactStartedAt:raw.impactStartedAt,impactUntil:raw.impactUntil},{now});
    if(hold){item.impactStartedAt=hold.startedAt;item.impactUntil=hold.until;}
    items.push(item);
  }
  items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  const clubFeeds=[...new Map((Array.isArray(payload.clubFeeds)?payload.clubFeeds:[]).filter(feed=>getNewsClub(feed?.clubId)).map(feed=>[feed.clubId,{clubId:feed.clubId,available:feed.available===true}])).values()];
  return {version:1,normalizationRevision:fromCache===true?snapshotRevision(payload):NORMALIZATION_REVISION,updatedAt:new Date(payload.updatedAt).toISOString(),items:items.slice(0,MAX_NEWS_ITEMS),maxItems:[60,180,900,MAX_NEWS_ITEMS].includes(payload.maxItems)?payload.maxItems:60,clubFeeds,
    sources:(Array.isArray(payload.sources)?payload.sources:[]).filter(s=>Object.hasOwn(SOURCES,s?.id)).map(s=>({id:s.id,name:SOURCES[s.id].name,lastSuccessAt:s.lastSuccessAt,error:typeof s.error==='string'?s.error.slice(0,250):''}))};
}

/** Eligible snapshots are reconciled by publication freshness, never by feed count. */
export function chooseNewsSnapshot(choices){
  const now=Date.now();return [...choices].filter(data=>data&&Array.isArray(data.items)&&Number.isFinite(Date.parse(data.updatedAt))&&Date.parse(data.updatedAt)<=now+300000&&Date.parse(data.updatedAt)>=now-WEEK).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)||snapshotRevision(b)-snapshotRevision(a)||(b.items?.length||0)-(a.items?.length||0))[0]||null;
}

export function filterNews(items,{region='',topic='',query='',clubId='',clubRegion='',clubCompetition='',clubUf='',production=false}={}){
  const key=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const search=key(query.trim());
  return items.filter(item=>(!region||item.region===region)&&(!topic||item.topic===topic||(topic==='futebol'&&item.topic==='palmeiras'))
    &&(!clubId||inferNewsClubIds(item).includes(clubId))&&(!(clubRegion||clubCompetition||clubUf)||inferNewsClubIds(item).some(id=>filterNewsClubs([getNewsClub(id)].filter(Boolean),{region:clubRegion,competition:clubCompetition,uf:clubUf}).length))&&(!search||key(`${item.title} ${getNewsDisplay(item,{production}).title} ${item.sourceName}`).includes(search)));
}

async function readNews(url){
  return normalizeNews(await requestJSON(url,{cache:'no-store',timeoutMs:12000}));
}

export function relatedNews(items,item,{limit=3}={}){
  const clubs=new Set(inferNewsClubIds(item)),seen=new Set([item.id]);
  return items.filter(candidate=>{if(seen.has(candidate.id))return false;seen.add(candidate.id);return inferNewsClubIds(candidate).some(id=>clubs.has(id));}).slice(0,limit);
}
function safeNewsLink(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&Object.values(SOURCES).some(source=>source.hosts.includes(url.hostname))?url.href:null;}catch{return null;}}

export function mountNews(container,{clubContainer=null}={}){
  const doc=container.ownerDocument,view=doc.defaultView||globalThis.window||globalThis;
  const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('div',undefined,'news-room');
  const clubArea=make('div',undefined,'news-clubs club-finder'),clubIntro=make('p','Seu clube, em um toque. A busca encontra times do Brasil e do mundo.','news-clubs-intro');clubArea.append(clubIntro);
  const clubFilters=make('div',undefined,'news-club-filters');
  const clubFilterDetails=make('details',undefined,'news-club-filter-details');clubFilterDetails.append(make('summary','Mais filtros'),clubFilters);
  const clubFields=new Map(),clubFieldTitles=new Map();
  function clubSelect(label,aria){const field=make('label'),title=make('span',label),input=make('select');input.setAttribute('aria-label',aria||label);field.append(title,input);clubFilters.append(field);clubFields.set(input,field);clubFieldTitles.set(input,title);return input;}
  const clubRegion=clubSelect('Região dos clubes','Região dos clubes nas notícias');
  const clubUf=clubSelect('Estado (UF)','Estado dos clubes nas notícias');
  const clubCompetition=clubSelect('Campeonato / divisão','Campeonato ou divisão dos clubes nas notícias');
  const clubSearchLabel=make('label','Buscar clube','news-club-search'),clubSearch=make('input');clubSearch.type='search';clubSearch.placeholder='Digite o nome do clube';clubSearch.setAttribute('aria-label','Buscar clube');clubSearchLabel.append(clubSearch);
  const clubScopeLabel=make('label','Brasil ou Mundo','news-club-scope'),clubScope=make('select');clubScope.setAttribute('aria-label','Cobertura dos clubes');for(const [id,label] of [['','Brasil e Mundo'],['brasil','Brasil'],['mundo','Mundo']]){const option=make('option',label);option.value=id;clubScope.append(option);}clubScopeLabel.append(clubScope);
  const worldFields=make('div',undefined,'news-world-filters'),championsShortcut=make('button','Champions League','news-world-champions club-finder__chip');championsShortcut.type='button';worldFields.hidden=championsShortcut.hidden=true;let fieldsInWorld=false;
  clubScopeLabel.hidden=true;
  const finderTabs=make('div',undefined,'club-finder__tabs'),finderTabControls=new Map();finderTabs.setAttribute('role','group');finderTabs.setAttribute('aria-label','Explorar clubes');
  for(const [id,label] of [['serie-a','Série A'],['brasil','Brasil'],['interior','Interior'],['mundo','Mundo'],['todos','Todos']]){const button=make('button',label,'club-finder__tab');button.type='button';button.setAttribute('data-finder-scope',id);button.addEventListener('click',()=>browseClubs(id));finderTabs.append(button);finderTabControls.set(id,button);}
  const finderQuick=make('details',undefined,'club-finder__quick'),finderQuickBody=make('div',undefined,'club-finder__quick-body'),finderQuickControls=[];finderQuick.append(make('summary','Campeonatos e países'),finderQuickBody);
  function quickChip(label,kind,value,international){const button=make('button',label,'club-finder__chip');button.type='button';button.setAttribute('data-finder-filter',`${kind}:${value}`);button.addEventListener('click',()=>{finderBrowseAll=true;setClubFilterOptions({region:international?'mundo':'brasil',uf:kind==='country'?'world:'+value:'',competition:kind==='competition'?value:''});changeClubFilter(kind==='country'?clubUf:clubCompetition);});finderQuickBody.append(button);finderQuickControls.push({button,kind,value,international});}
  for(const id of ['brasileirao','brasileirao-b','brasileirao-c','brasileirao-d'])if(COMPETITION_BY_ID[id])quickChip(COMPETITION_BY_ID[id].label,'competition',id,false);
  for(const row of WORLD_COMPETITIONS)quickChip(row.label||COMPETITION_BY_ID[row.competition]?.label||row.competition,'competition',row.competition,true);
  for(const [key,label]of new Map([...WORLD_COUNTRIES.values()].map(group=>[group.key,group.label])))quickChip(label,'country',key,true);
  const clubSummary=make('p',undefined,'news-club-summary');clubSummary.setAttribute('role','status');
  const clubButtons=make('div',undefined,'news-club-grid');clubButtons.setAttribute('role','group');clubButtons.setAttribute('aria-label','Escolher clube para ver notícias');clubButtons.setAttribute('tabindex','0');
  const clubControls=new Map(),clubActionControls=new Map();
  const clubPager=make('div',undefined,'news-club-pager'),clubPageLabel=make('span'),clubNext=make('button','Mostrar mais clubes','club-finder__more');clubNext.type='button';clubPager.append(clubPageLabel,clubNext);
  const selectedClub=make('div',undefined,'news-selected-club');
  clubFilterDetails.append(clubScopeLabel,worldFields);
  clubArea.append(clubSearchLabel,finderTabs,selectedClub,championsShortcut,finderQuick,clubFilterDetails,clubSummary,clubButtons,clubPager);
  const toolbar=make('div',undefined,'news-toolbar');
  const filterDetails=make('details',undefined,'news-filter-details'),filterFields=make('div',undefined,'news-filter-fields');filterDetails.append(make('summary','Filtros'),filterFields);
  function select(label,options){const field=make('label',label);const input=make('select');input.setAttribute('aria-label',label);for(const [value,text] of Object.entries(options)){const option=make('option',text);option.value=value;input.append(option);}field.append(input);filterFields.append(field);return input;}
  const region=select('Região',{'':'Todas as regiões',...REGIONS});
  const topic=select('Assunto',{'':'Seleção do portal',futebol:'Futebol',esportes:'Outros esportes'});
  const searchLabel=make('label','Buscar notícia');const search=make('input');search.type='search';search.setAttribute('aria-label','Buscar notícia');search.placeholder='Time, atleta ou assunto';searchLabel.append(search);
  const clearFilters=make('button','Limpar filtros','news-clear-filters');clearFilters.type='button';clearFilters.hidden=true;toolbar.append(searchLabel,filterDetails,clearFilters);
  const status=make('p','Consultando as notícias da semana…','news-status');status.setAttribute('role','status');
  const feedback=make('p',undefined,'news-feedback');feedback.setAttribute('role','status');
  const featured=make('section',undefined,'news-featured');featured.setAttribute('aria-label','Notícias em destaque');
  const featuredHeading=make('h3','Notícias em destaque');const featuredNote=make('p','Sua seleção para a transmissão fica guardada neste navegador.','news-source-note');const featuredList=make('div',undefined,'news-featured-list');featured.append(featuredHeading,featuredNote,featuredList);
  const regionalEdition=make('section',undefined,'news-regional-edition');regionalEdition.setAttribute('aria-label','O futebol pelo Brasil');regionalEdition.hidden=true;
  const resultHeading=make('h3','Notícias da semana','news-results-heading');
  const count=make('p',undefined,'news-count');const list=make('div',undefined,'news-grid');
  const more=make('button','Ver mais notícias','news-more');more.type='button';more.hidden=true;
  const sourceLine=make('p','Notícias com fonte, data e créditos. “Resumo do Catimba” identifica uma síntese própria; a reportagem completa permanece na publicação original.','news-source-note');
  const sourceHome=make('a','Abrir notícias do ge','news-source-link');sourceHome.href='https://ge.globo.com/';sourceHome.target='_blank';sourceHome.rel='noopener noreferrer';sourceLine.append(' ',sourceHome);
  const modeBanner=make('p','Modo produção · destaques e rascunhos ficam neste navegador.','news-production-note');modeBanner.hidden=true;
  const productionLink=make('a','Ferramentas de produção','news-production-link');productionLink.href=newsHref({production:true},{view});
  const updateAvailable=make('button','Novas notícias disponíveis · Mostrar','news-update-available');updateAvailable.type='button';updateAvailable.hidden=true;
  const coverage=make('nav',undefined,'news-coverage');coverage.setAttribute('aria-label','Cobertura do futebol');
  const coverageControls=new Map(),shortcutControls=new Map();
  const coveragePatch=area=>({section:'news',article:'',clubId:'',query:'',clubRegion:'',clubUf:'',clubCompetition:'',region:area,topic:area?'futebol':'',production:false});
  for(const [area,label] of [['','Destaques'],['brasil','Brasil'],['mundo','Mundo']]){
    const link=make('a',label);link.href=newsHref(coveragePatch(area),{view});link.addEventListener('click',event=>{if(!plainClick(event))return;event?.preventDefault?.();navigateNews(coveragePatch(area),{view});dismissClubPicker({restoreFocus:false});});coverage.append(link);coverageControls.set(area,link);
  }
  const openClubs=make('button','Clubes','news-open-clubs');openClubs.type='button';openClubs.setAttribute('aria-label','Encontrar clube');openClubs.setAttribute('aria-controls','club-selection');openClubs.setAttribute('aria-expanded','false');
  openClubs.addEventListener('click',()=>{const picker=clubPicker();if(picker)picker.open=true;clubSearch.focus?.();});coverage.append(openClubs);
  const shortcuts=make('nav',undefined,'news-club-shortcuts');shortcuts.setAttribute('aria-label','Clubes do Brasileirão Série A 2026');
  const shortcutTitle=make('p','Clubes da Série A · 2026','news-club-shortcuts-title'),shortcutLinks=make('div',undefined,'news-club-shortcuts-links'),shortcutAll=make('button','Todos os clubes','news-club-shortcuts-all');shortcutAll.type='button';
  shortcutAll.addEventListener('click',()=>{const picker=clubPicker();if(picker)picker.open=true;clubSearch.focus?.();});
  for(const club of HOME_CLUBS){
    const link=make('a');link.append(createClubLogo(doc,club,{size:28}),make('span',club.name));link.href=newsHref({...coveragePatch(''),clubId:club.id},{view});link.setAttribute('aria-label',`Notícias do ${club.name}`);
    link.addEventListener('click',event=>{if(!plainClick(event))return;event?.preventDefault?.();safeStorage.setItem(CLUB_KEY,club.id);navigateNews({...coveragePatch(''),clubId:club.id},{view});dismissClubPicker({restoreFocus:false});});shortcutLinks.append(link);shortcutControls.set(club.id,link);
  }
  const interiorShortcut=make('button','Interior e amador','news-interior-link');interiorShortcut.type='button';interiorShortcut.addEventListener('click',()=>{clubSearch.value='';browseClubs('interior');const picker=clubPicker();if(picker)picker.open=true;clubSearch.focus?.();});
  shortcuts.append(shortcutTitle,shortcutAll,interiorShortcut,shortcutLinks);
  if(clubContainer)clubContainer.replaceChildren(clubArea);else root.append(clubArea);
  // The advertisement owns an independent React root. Move its container,
  // keeping every node managed by that root together and untouched.
  const adSlot=doc.getElementById?.('brand-ad-slot');
  const picker=clubPicker(),audiencePanel=doc.getElementById?.('audience-room')?.parentElement;
  picker?.addEventListener?.('toggle',()=>openClubs.setAttribute('aria-expanded',String(picker.open)));
  root.append(coverage,modeBanner,featured,regionalEdition,status,feedback,updateAvailable,...(picker?[picker]:[]),toolbar,...(audiencePanel?[audiencePanel]:[]),...(adSlot?[adSlot]:[]),shortcuts,resultHeading,count,list,more,sourceLine,productionLink);container.replaceChildren(root);
  let data=null,limit=6,request=0,selected='',clubId='',pinIds=[],clubPage=0,finderBrowseAll=false,route=getNewsRoute(view),reader=null,readerId='',readerProduction=false,closingForRoute=false,activeAction='read',pendingSnapshot=null,destroyed=false,hasInteracted=false,lastClubContext=null;
  try{
    selected=safeStorage.getItem(FEATURE_KEY)||'';
    const saved=safeStorage.getItem(FEATURE_LIST_KEY),parsed=saved===null?null:JSON.parse(saved);
    pinIds=Array.isArray(parsed)?[...new Set(parsed.filter(value=>typeof value==='string'&&value.length<=2500))].slice(0,30):selected?[selected]:[];
  }catch{}
  if(clubId)limit=4;
  const date=value=>new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(value));
  const recentItems=()=>{const now=Date.now();return(data?.items||[]).filter(item=>Date.parse(item.publishedAt)>=now-WEEK&&Date.parse(item.publishedAt)<=now+300000);};
  const filters=()=>({clubId,query:search.value,clubRegion:clubRegion.value,clubUf:clubUf.value,clubCompetition:clubCompetition.value,region:region.value,topic:topic.value});
  function commitFilters({replace=false}={}){hasInteracted=true;navigateNews({...filters(),article:''},{view,replace});}
  function plainClick(event){return !event||!event.button&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey;}
  function identify(node,item,action){node.setAttribute('data-news-id',item.id);node.setAttribute('data-news-action',action);return node;}
  function liveTrigger(id,action){
    const nodes=root.querySelectorAll?Array.from(root.querySelectorAll('[data-news-action]')):[];
    const attr=(node,key)=>node.getAttribute?.(key)||node.attributes?.[key];
    return nodes.find(node=>attr(node,'data-news-id')===id&&attr(node,'data-news-action')===action)||nodes.find(node=>attr(node,'data-news-id')===id&&['headline','read','context','source'].includes(attr(node,'data-news-action')))||null;
  }
  function articleHref(item){return newsHref({section:'news',...filters(),article:item.id},{view});}
  function openArticle(item,{action='read',navigate=true}={}){
    activeAction=action;
    if(navigate){hasInteracted=true;rememberNewsScroll(view,{catimbaNewsLimit:limit});navigateNews({section:'news',...filters(),article:item.id},{view});return;}
    if(readerId===item.id&&reader&&readerProduction===route.production)return;
    if(reader){closingForRoute=true;reader.close({restoreFocus:false,reason:'route'});closingForRoute=false;}
    readerId=item.id;readerProduction=route.production;
    reader=openNewsReader(item,{production:route.production,
      onHighlight:()=>togglePin(item),onBroadcast:()=>{selectNews(item.id);requestNewsBroadcast(item.id);},
      returnFocus:()=>liveTrigger(item.id,activeAction),
      related:relatedNews(recentItems(),item).map(candidate=>({...candidate,href:articleHref(candidate)})),
      onNavigateRelated:candidate=>openArticle(candidate,{action:'headline'}),
      onClose:({reason}={})=>{reader=null;readerId='';readerProduction=false;if(!closingForRoute&&reason!=='broadcast')closeNewsRoute({view});}
    });
  }
  function readerLink(node,item,action){identify(node,item,action);node.href=articleHref(item);node.addEventListener('click',event=>{if(!plainClick(event))return;event?.preventDefault?.();openArticle(item,{action});});return node;}
  const competitionLabel=(id,row)=>row?.label||COMPETITION_BY_ID[id]?.label||id;
  function emitDocument(name,detail){const Event=doc.defaultView?.CustomEvent||globalThis.CustomEvent;doc.dispatchEvent?.(Event?new Event(name,{detail}):{type:name,detail});}
  function clubPicker(){return doc.getElementById?.('club-selection')||null;}
  function dismissClubPicker({restoreFocus=true}={}){const picker=clubPicker();if(!picker)return;picker.open=false;if(restoreFocus)picker.querySelector?.('summary')?.focus?.({preventScroll:true});}
  function syncClubContext(){
    const club=getNewsClub(clubId),membership=clubCompetitions(club).find(row=>row.competition===clubCompetition.value)||clubCompetitions(club)[0];
    const detail={clubId:club?.id||'',competition:membership?.competition||null,season:String(membership?.season||club?.season||'2026')},key=JSON.stringify(detail);
    if(key===lastClubContext)return;lastClubContext=key;emitDocument('catimba:club-selected',detail);
  }
  function setOptions(input,options,wanted=input.value){input.replaceChildren(...Object.entries(options).map(([id,label])=>{const option=make('option',label);option.value=id;return option;}));input.value=Object.hasOwn(options,wanted)?wanted:'';}
  function matchingClubs(){
    const query=clubSearch.value.trim(),homeIds=new Set(HOME_CLUBS.map(club=>club.id)),active=getNewsClub(clubId),explicit=clubRegion.value||clubUf.value||clubCompetition.value;
    let clubs=query?filterNewsClubs(CLUB_DIRECTORY,{query}):filterNewsClubs(CLUB_DIRECTORY,{region:clubRegion.value,uf:clubUf.value,competition:clubCompetition.value});
    if(!query&&!explicit&&!finderBrowseAll)clubs=active&&!homeIds.has(active.id)?clubs.filter(club=>worldClub(club)===worldClub(active)):HOME_CLUBS;
    return [...clubs].sort((a,b)=>{if(clubRegion.value==='interior'&&!query)return a.name.localeCompare(b.name,'pt-BR');if(active&&!homeIds.has(active.id)){if(a.id===active.id)return-1;if(b.id===active.id)return 1;}return Number(homeIds.has(b.id))-Number(homeIds.has(a.id));});
  }
  function browseClubs(scope){finderBrowseAll=scope==='todos';setClubFilterOptions({region:scope==='interior'?'interior':scope==='mundo'?'mundo':['brasil','serie-a'].includes(scope)?'brasil':'',uf:'',competition:scope==='serie-a'?'brasileirao':''});changeClubFilter(clubCompetition);}
  function setClubFilterOptions({region:requestedRegion=clubRegion.value,uf:requestedUf=clubUf.value,competition:requestedCompetition=clubCompetition.value}={}){
    setOptions(clubRegion,{'':'Brasil e Mundo',brasil:'Todas as regiões do Brasil',interior:'Interior e regiões',...BRAZIL_REGIONS,mundo:'Clubes de fora do Brasil'},requestedRegion);
    clubScope.value=clubRegion.value==='mundo'?'mundo':clubRegion.value?'brasil':'';const international=clubScope.value==='mundo'||!clubRegion.value&&worldClub(getNewsClub(clubId));clubFields.get(clubRegion).hidden=international;clubFilterDetails.hidden=false;worldFields.hidden=championsShortcut.hidden=!international;
    clubIntro.textContent=international?'Encontre seu time por nome, país, liga ou Champions.':clubRegion.value==='interior'?'Do interior às ligas locais, o futebol perto de você. Busque clube, cidade ou estado; a resenha amadora também tem espaço.':'Seu clube, em um toque. Busque por nome, cidade ou estado, no Brasil e no mundo.';
    if(international!==fieldsInWorld){const fields=[clubFields.get(clubUf),clubFields.get(clubCompetition)];if(international){clubFilters.replaceChildren(...Array.from(clubFilters.children).filter(node=>!fields.includes(node)));worldFields.append(...fields);}else{worldFields.replaceChildren();clubFilters.append(...fields);}fieldsInWorld=international;}
    clubFieldTitles.get(clubUf).textContent=international?'País da liga':'Estado (UF)';clubUf.setAttribute('aria-label',international?'País das ligas dos clubes':'Estado dos clubes nas notícias');clubFieldTitles.get(clubCompetition).textContent=international?'Liga ou competição':'Campeonato / divisão';clubCompetition.setAttribute('aria-label',international?'Liga ou competição internacional':'Campeonato ou divisão dos clubes nas notícias');
    const regionClubs=filterNewsClubs(CLUB_DIRECTORY,{region:international?'mundo':clubRegion.value}),ufs=[...new Set(regionClubs.map(club=>club.uf).filter(Boolean))].sort();
    const countries=[...new Map([...WORLD_COUNTRIES.values()].map(group=>[group.key,group.label]))].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR'));
    setOptions(clubUf,international?{'':'Todos os países das ligas',...Object.fromEntries(countries.map(([key,label])=>['world:'+key,label]))}:{'':'Todos os estados',...Object.fromEntries(ufs.map(uf=>[uf,`${STATE_NAMES[uf]||uf} · ${uf}`]))},requestedUf);
    const competitions=new Map();for(const club of filterNewsClubs(regionClubs,{uf:clubUf.value}))for(const row of clubCompetitions(club))if(!clubUf.value.startsWith('world:')||WORLD_COUNTRIES.get(row.competition)?.key===clubUf.value.slice(6))competitions.set(row.competition,competitionLabel(row.competition,row));
    setOptions(clubCompetition,{'':'Todos os campeonatos e divisões',...Object.fromEntries([...competitions].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')))},requestedCompetition);
  }
  function renderClubPicker(){
    const focused=doc.activeElement,focusedClub=[...clubControls].find(([,node])=>node===focused)?.[0],focusedAction=[...clubActionControls].find(([,node])=>node===focused)?.[0];
    setClubFilterOptions();
    const matches=matchingClubs(),pages=Math.max(1,Math.ceil(matches.length/CLUB_PAGE_SIZE));clubPage=Math.min(clubPage,pages-1);const visible=matches.slice(0,(clubPage+1)*CLUB_PAGE_SIZE);
    const international=clubRegion.value==='mundo'||!clubRegion.value&&worldClub(getNewsClub(clubId)),defaultSerieA=!clubSearch.value&&!finderBrowseAll&&!clubRegion.value&&!clubUf.value&&!clubCompetition.value&&(!clubId||HOME_CLUBS.some(club=>club.id===clubId));
    clubArea.setAttribute('data-finder-view',international?'world':defaultSerieA||clubCompetition.value==='brasileirao'?'serie-a':'all');
    clubArea.setAttribute('data-finder-query',String(Boolean(clubSearch.value.trim())));
    const activeScope=clubSearch.value?'todos':clubRegion.value==='interior'?'interior':defaultSerieA||clubCompetition.value==='brasileirao'?'serie-a':international?'mundo':clubRegion.value?'brasil':'todos';
    for(const [id,button]of finderTabControls)button.setAttribute('aria-pressed',String(id===activeScope));
    for(const item of finderQuickControls){item.button.hidden=item.international!==international;item.button.setAttribute('aria-pressed',String(item.kind==='country'?clubUf.value==='world:'+item.value:clubCompetition.value===item.value));}
    clubControls.clear();clubButtons.replaceChildren();
    for(const club of visible){
      const button=make('button',undefined,'news-club-button');button.type='button';button.setAttribute('aria-label',`Notícias do ${club.name}`);button.setAttribute('aria-description',clubLocation(club));button.setAttribute('aria-pressed',String(club.id===clubId));
      button.append(createClubLogo(doc,club,{size:28}));
      const label=make('span',club.name);label.append(make('small',clubLocation(club)));button.append(label);button.addEventListener('click',()=>chooseClub(club.id,{fromPicker:true}));clubButtons.append(button);clubControls.set(club.id,button);
    }
    if(!matches.length)clubButtons.append(make('p','Nenhum clube encontrado nesta seleção. Ajuste os filtros ou o nome.','empty'));
    clubSummary.textContent=defaultSerieA?'Série A · 20 clubes. Busque para encontrar qualquer outro time.':`${matches.length} clube${matches.length===1?'':'s'}${clubSearch.value?' em todo o catálogo':' nesta seleção'}.`;
    clubPageLabel.textContent=`${visible.length} de ${matches.length}`;clubNext.disabled=clubPage>=pages-1;clubPager.hidden=pages===1;
    clubActionControls.clear();selectedClub.replaceChildren();const club=getNewsClub(clubId);selectedClub.hidden=!club;
    const pickerSummary=clubPicker()?.querySelector?.('summary');if(pickerSummary)pickerSummary.textContent=club?`${club.name}${club.uf?` · ${club.uf}`:''} · Trocar`:'Escolher clube';
    if(club){
      selectedClub.append(createClubLogo(doc,club,{size:40,loading:'eager'}));
      const name=make('strong',club.name),meta=make('span',worldClub(club)?clubLocation(club):[BRAZIL_REGIONS[club.region],club.uf,club.city].filter(Boolean).join(' · '));selectedClub.append(name,meta);
      const memberships=clubCompetitions(club),membership=memberships.find(row=>row.competition===clubCompetition.value)||memberships[0];
      if(membership){selectedClub.append(make('span',competitionLabel(membership.competition,membership)));const table=make('button','Ver tabela');table.type='button';table.setAttribute('aria-label',`Ver tabela do campeonato · ${competitionLabel(membership.competition,membership)}`);table.addEventListener('click',()=>{
        emitDocument('catimba:competition',{competition:membership.competition,season:String(membership.season||club.season||'2026')});
      });selectedClub.append(table);clubActionControls.set('table',table);}
      const newsButton=make('button','Ver notícias');newsButton.type='button';newsButton.addEventListener('click',()=>{emitDocument('catimba:navigate',{section:'news'});dismissClubPicker();});selectedClub.append(newsButton);clubActionControls.set('news',newsButton);
      if(!worldClub(club)){const reportsButton=make('button','Ver borderôs');reportsButton.type='button';reportsButton.addEventListener('click',()=>{emitDocument('catimba:navigate',{section:'tv'});emitDocument('catimba:borderos-club',{clubId:club.id,season:String(membership?.season||club.season||'2026')});});selectedClub.append(reportsButton);clubActionControls.set('reports',reportsButton);}
      const clearClub=make('button','Limpar seleção','news-clear-club');clearClub.type='button';clearClub.addEventListener('click',()=>chooseClub('',{fromPicker:true}));selectedClub.append(clearClub);clubActionControls.set('clear',clearClub);
    }
    if(focused?.isConnected===false){const replacement=clubControls.get(focusedClub)||clubActionControls.get(focusedAction);if(replacement?.isConnected)replacement.focus?.({preventScroll:true});}
    if(focused===clubNext&&clubPager.hidden)clubButtons.focus?.({preventScroll:true});
  }
  function savePins(){if(!safeStorage.setItem(FEATURE_LIST_KEY,JSON.stringify(pinIds))||selected&&!safeStorage.setItem(FEATURE_KEY,selected))feedback.textContent='O destaque está visível, mas não foi possível guardá-lo neste navegador.';}
  function chooseClub(id,{fromPicker=false}={}){
    if(id&&!getNewsClub(id))return false;
    if(!id){clubSearch.value='';clubPage=0;}
    if(id){const club=getNewsClub(id);if(clubRegion.value&&!filterNewsClubs([club],{region:clubRegion.value}).length)clubRegion.value='';if(clubUf.value&&!filterNewsClubs([club],{uf:clubUf.value}).length)clubUf.value='';if(clubCompetition.value&&!filterNewsClubs([club],{competition:clubCompetition.value}).length)clubCompetition.value='';}
    if(id&&!matchingClubs().some(club=>club.id===id))clubSearch.value='';
    clubId=id;limit=id?4:6;region.value='';topic.value='';search.value='';
    if(id)clubPage=Math.max(clubPage,Math.floor(matchingClubs().findIndex(club=>club.id===id)/CLUB_PAGE_SIZE),0);
    safeStorage.setItem(CLUB_KEY,id);commitFilters();render();
    if(fromPicker){
      if(route.section==='news')dismissClubPicker();
      else (clubControls.get(id)||clubSearch).focus?.({preventScroll:true});
    }
    return true;
  }
  async function copy(item){
    hasInteracted=true;
    const href=newsHref({section:'news',...filters(),article:item.id,production:false},{view}),text=`${item.title}\nFonte: ${item.sourceName}\n${href}`;
    if(await copyText(text))feedback.textContent='Link da notícia copiado para compartilhar.';
    else {feedback.replaceChildren(make('span','Copie este endereço para compartilhar: '));const input=make('input');input.type='text';input.readOnly=true;input.value=href;input.setAttribute('aria-label','Endereço da notícia para copiar');feedback.append(input);input.focus?.();input.select?.();}
  }
  function togglePin(item){
    hasInteracted=true;
    if(pinIds.includes(item.id)){pinIds=pinIds.filter(id=>id!==item.id);feedback.textContent='Notícia retirada dos destaques.';}
    else {if(pinIds.length>=30){feedback.textContent='Retire um destaque antes de adicionar outro. Você pode guardar até 30.';return;}pinIds.push(item.id);selected=item.id;feedback.textContent='Notícia adicionada aos destaques para a transmissão.';}
    savePins();render();if(!reader)liveTrigger(item.id,'highlight')?.focus?.({preventScroll:true});
  }
  function card(item,{highlight=false,lead=false}={}){
    const display=getNewsDisplay(item,{production:route.production});
    const article=make('article',undefined,`news-card${highlight?' news-card--featured':''}${lead?' news-card--lead':''}`);article.setAttribute('data-news-id',item.id);
    if(highlight)article.append(make('p',route.production&&pinIds.includes(item.id)?'DESTAQUE DA PRODUÇÃO':lead?'MANCHETE':'EM DESTAQUE','news-kicker'));
    const meta=make('p',[item.sourceName,item.author,REGIONS[item.region],TOPICS[item.topic]].filter(Boolean).join(' · '),'news-meta');
    const heading=make(lead?'h3':'h4'),headline=make('a',display.title,'news-headline');identify(headline,item,'headline');
    readerLink(headline,item,'headline');
    heading.append(headline);
    const publication=formatNewsPublication(item),time=make('time',publication);time.dateTime=item.publishedAt;
    article.append(meta,heading,time);
    if(item.imageUrl){
      article.className+=' news-card--illustrated';
      const figure=make('figure',undefined,'news-picture'),image=make('img');image.src=item.imageUrl;image.alt=`Imagem da publicação: ${item.title}`;image.loading=lead?'eager':'lazy';image.decoding='async';image.width=640;image.height=360;if(lead)image.setAttribute('fetchpriority','high');
      const unavailable=make('p','Imagem indisponível na fonte.','news-image-fallback');unavailable.hidden=true;
      image.addEventListener('load',()=>{if(Number(image.naturalHeight)>Number(image.naturalWidth)*1.15)figure.className='news-picture news-picture--portrait';});
      image.addEventListener('error',()=>{image.hidden=true;unavailable.hidden=false;});
      figure.append(image,unavailable,make('figcaption',newsImageAttribution(item)+(publication?` · Publicação: ${publication}`:'')));article.append(figure);
    }
    const editorial=getNewsEditorial(item),own=editorial?.kind==='catimba-summary';
    const short=(value,max)=>{const words=typeof value==='string'?value.trim().split(/\s+/u).filter(Boolean):[];return words.slice(0,max).join(' ')+(words.length>max?'…':'');};
    const teaser=own?short(editorial.paragraphs[0],90):short(editorial?.kind==='source-excerpt'?editorial.paragraphs[0]:item.sourceBrief,25);
    if(teaser){const preview=make('div',undefined,'news-card-reading');preview.append(make('p',own?'Resumo do Catimba':'Extrato da fonte','news-card-reading-label'));if(publication)preview.append(make('p',`Notícia: ${publication}`,'news-meta'));preview.append(make('p',teaser,'news-card-summary'));article.append(preview);}
    else article.append(make('p','A chamada está disponível. Consulte a publicação original para os detalhes.','news-card-reading-unavailable'));
    if(own&&editorial.commentary){const comment=make('section',undefined,'news-card-commentary');comment.append(make('h5','Na resenha do Catimba'));if(publication)comment.append(make('p',`Notícia: ${publication}`,'news-meta'));comment.append(make('p',editorial.commentary));article.append(comment);}
    const tags=make('div',undefined,'news-tags');for(const id of inferNewsClubIds(item).slice(0,2)){const club=getNewsClub(id);if(!club)continue;const tag=make('a',club.name);tag.href=newsHref({section:'news',article:'',clubId:id,query:'',clubRegion:'',clubUf:'',clubCompetition:''},{view});tag.addEventListener('click',event=>{if(plainClick(event)){event?.preventDefault?.();chooseClub(id);}});tags.append(tag);}if(tags.children.length)article.append(tags);
    const actions=make('div',undefined,'news-actions');
    const read=readerLink(make('a','Ler notícia','news-read'),item,'read');
    actions.append(read);
    const share=identify(make('button','Compartilhar'),item,'share');share.type='button';share.addEventListener('click',()=>copy(item));actions.append(share);
    if(route.production){
      const transmit=identify(make('button','Transmitir notícia','news-transmit'),item,'broadcast');transmit.type='button';transmit.addEventListener('click',()=>{selectNews(item.id);requestNewsBroadcast(item.id);});actions.append(transmit);
      const pinned=pinIds.includes(item.id),spotlight=identify(make('button',pinned?'Retirar destaque':'Destacar'),item,'highlight');spotlight.type='button';spotlight.setAttribute('aria-pressed',String(pinned));spotlight.addEventListener('click',()=>togglePin(item));actions.append(spotlight);
      if(display.catimbaEditor){article.append(make('p',`Rascunho local do Catimba · ${display.catimbaEditor}`,'news-editorial-origin'));if(display.catimbaComment)article.append(make('p',display.catimbaComment.slice(0,180)+(display.catimbaComment.length>180?'…':''),'news-editorial-preview'));}
    }
    article.append(actions);return article;
  }
  function placeNodesBefore(nodes,anchor){
    const children=Array.from(root.children),end=children.indexOf(anchor);
    if(end>=nodes.length&&nodes.every((node,index)=>children[end-nodes.length+index]===node))return;
    for(const node of nodes)root.insertBefore(node,anchor);
  }
  function render({publish=true}={}){
    const focused=root.contains?.(doc.activeElement)?doc.activeElement:null,focusedId=focused?.getAttribute?.('data-news-id'),focusedAction=focused?.getAttribute?.('data-news-action');
    const recent=recentItems(),home=isGeneralNewsHome(filters(),route),filtered=filterNews(recent,{...filters(),production:route.production}),items=rankNewsImpact(home?filtered.filter(isFootballNews):filtered,{now:Date.now()});
    if(doc.body?.dataset)doc.body.dataset.newsHome=String(home);
    shortcuts.hidden=region.value==='mundo'||clubRegion.value==='mundo'||clubRegion.value==='interior'||Boolean(worldClub(getNewsClub(clubId)));
    const allPinned=pinIds.map(id=>recent.find(item=>item.id===id)).filter(Boolean);
    const visibleIds=new Set(items.map(item=>item.id)),pinned=allPinned.filter(item=>visibleIds.has(item.id));
    const editorialUrls=new Set(items.map(item=>getNewsEditorial(item)).filter(record=>record?.kind==='catimba-summary').map(record=>record.url));
    const manual=Boolean(route.production&&pinned.length),edition=home?selectHomeEdition(items,{now:Date.now(),limit:4,editorialUrls}):null;
    let featuredItems=manual?pinned.slice(0,4):home?edition.highlights:selectImpactHighlights(items,{now:Date.now(),editorialUrls,limit:4,diversifyClubs:false});
    let linked=null;
    try{const query=new URLSearchParams(doc.defaultView?.location?.search||'');if(query.get('cena')==='noticias')linked=recent.find(item=>item.id===query.get('noticia'))||null;}catch{}
    if(route.broadcast&&linked&&visibleIds.has(linked.id))featuredItems=[linked,...featuredItems.filter(item=>item.id!==linked.id)].slice(0,4);
    const broadcastItems=[...new Map([...items,...allPinned,...(linked?[linked]:[])].map(item=>[item.id,item])).values()];
    if(!broadcastItems.some(item=>item.id===selected))selected=broadcastItems[0]?.id||'';
    if(publish)setNewsSnapshot({items:broadcastItems.map(item=>getNewsDisplay(item,{production:route.production||route.broadcast})),selectedId:selected,updatedAt:data?.updatedAt});
    renderClubPicker();
    const generalScope=!route.production&&!route.broadcast&&!clubId&&!clubRegion.value&&!clubUf.value&&!clubCompetition.value&&!search.value;
    for(const [area,link] of coverageControls){link.href=newsHref(coveragePatch(area),{view});link.setAttribute('aria-current',(area?generalScope&&region.value===area&&topic.value==='futebol':home)?'page':'false');}
    for(const [id,link] of shortcutControls){link.href=newsHref({...coveragePatch(''),clubId:id},{view});link.setAttribute('aria-current',clubId===id?'page':'false');}
    modeBanner.hidden=!route.production;root.className=`news-room ${data?'news-room--ready':'news-room--empty'}${route.production?' news-room--production':''}`;
    productionLink.textContent=route.production?'Voltar à leitura pública':'Ferramentas de produção';productionLink.href=newsHref({production:!route.production},{view});
    clearFilters.hidden=!Object.values(filters()).some(Boolean);
    featuredHeading.textContent=clubId?`Destaques · ${getNewsClub(clubId).name}`:'Em destaque';
    featuredNote.textContent=manual?'Destaques escolhidos neste navegador para a produção.':home?'Futebol brasileiro e mundial, com fontes e datas. Seleção por relevância editorial e cobertura dos clubes.':'Seleção por relevância editorial, com as datas originais das fontes.';
    featuredList.replaceChildren(...featuredItems.map((item,index)=>card(item,{highlight:true,lead:index===0})));featured.hidden=!featuredItems.length;
    regionalEdition.replaceChildren();regionalEdition.hidden=!home||!edition?.regions.some(group=>group.items.length);
    const regionalItems=[];
    if(home)for(const group of edition.regions){if(!group.items.length)continue;const section=make('section',undefined,'news-region');section.setAttribute('data-news-region',group.id);const heading=make('h3',group.label),grid=make('div',undefined,'news-region-grid');grid.append(...group.items.map(item=>card(item)));section.append(heading,grid);regionalEdition.append(section);regionalItems.push(...group.items);}
    if(home){placeNodesBefore([featured,regionalEdition],status);placeNodesBefore([resultHeading,count,list,more],sourceLine);}
    else {
      const results=[resultHeading,count,featured,list,more],children=Array.from(root.children);
      const anchor=children.slice(children.indexOf(toolbar)+1).find(node=>!results.includes(node));
      placeNodesBefore(results,anchor);
    }
    const featuredIds=new Set([...featuredItems,...regionalItems].map(item=>item.id));
    const remaining=items.filter(item=>!featuredIds.has(item.id)),remainingLimit=Math.max(home?4:0,limit-featuredItems.length),visibleRemaining=remaining.slice(0,remainingLimit);
    list.replaceChildren(...visibleRemaining.map(item=>card(item)));
    const club=getNewsClub(clubId),shown=featuredItems.length+regionalItems.length+visibleRemaining.length;
    resultHeading.textContent=club?`Últimas do ${club.name}`:'Últimas notícias';
    count.textContent=`${items.length} notícia${items.length===1?'':'s'} dos últimos sete dias${club?` · ${club.name}`:region.value?` · ${REGIONS[region.value]}`:''}.${club&&items.length?` Mostrando ${shown} notícias para acompanhar.`:''}`;
    if(club&&items.length<3&&data){const hasFilters=Boolean(region.value||topic.value||search.value),feed=data.clubFeeds.find(row=>row.clubId===club.id);const note=make('p',hasFilters?`Esta busca encontrou ${items.length} notícia${items.length===1?'':'s'} recente${items.length===1?'':'s'} do clube.`:feed?.available?`A fonte disponibilizou ${items.length} notícia${items.length===1?'':'s'} recente${items.length===1?'':'s'} nos últimos sete dias. Novas publicações entram automaticamente.`:feed?`O feed do clube não pôde ser atualizado. Há ${items.length} ${items.length===1?'publicação':'publicações'} recente${items.length===1?'':'s'} preservada${items.length===1?'':'s'} nesta seleção.`:'Este clube ainda não tem um feed de notícias confirmado no catálogo. Publicações identificadas na fonte geral aparecerão aqui, quando disponíveis.', 'news-club-availability');if(club.newsUrl){const source=make('a',`Página do ${club.name} na fonte`);source.href=club.newsUrl;source.target='_blank';source.rel='noopener noreferrer';note.append(' ',source);}list.append(note);}
    else if(!items.length)list.append(make('p',data?.items?.length?'Nenhuma notícia encontrada para esta busca.':'Nenhuma chamada recente está disponível agora. Confira as fontes abaixo.','empty'));
    more.hidden=remaining.length<=remainingLimit;
    if(focusedId&&focusedAction)liveTrigger(focusedId,focusedAction)?.focus?.({preventScroll:true});
  }
  async function update(){
    const id=++request;let successes=0;root.setAttribute('aria-busy','true');
    status.textContent=data?`Seleção de ${date(data.updatedAt)} (Lisboa) · procurando atualização…`:'Consultando as notícias da semana…';
    const replies=await Promise.allSettled(['./news-data.json',NEWS_URL].map(async url=>{
      const candidate=await readNews(url);if(destroyed||id!==request)return;successes++;
      const latest=chooseNewsSnapshot([data,pendingSnapshot,candidate]);
      if(latest&&latest!==data){
        const normalizationUpgrade=data&&Date.parse(latest.updatedAt)>=Date.parse(data.updatedAt)&&snapshotRevision(latest)>snapshotRevision(data);
        if(!normalizationUpgrade&&data?.items.length&&(Number(view.scrollY)>120||hasInteracted||reader)){pendingSnapshot=latest;updateAvailable.hidden=false;}
        else {data=latest;pendingSnapshot=null;updateAvailable.hidden=true;safeStorage.setItem(CACHE_KEY,JSON.stringify(data));render();syncReader();}
      }
      if(data)status.textContent=`Seleção de ${date(data.updatedAt)} (Lisboa) · verificando outras fontes…`;
    }));
    if(destroyed||id!==request)return;
    status.textContent=data?`${successes?'Seleção disponível':'Sem conexão · cópia guardada'}: ${date(data.updatedAt)} (Lisboa).${pendingSnapshot?' Há notícias atualizadas prontas para mostrar.':''}`:'Não foi possível consultar notícias agora. Use os links das fontes ou tente novamente.';
    if(!data)feedback.textContent='Nenhuma chamada foi carregada nesta consulta. As notícias continuam disponíveis no link do ge abaixo.';
    root.setAttribute('aria-busy','false');render();syncReader({settled:true});return data;
  }
  function syncReader({settled=false}={}){
    if(isNewsRouteClosing(view))return;
    if(!route.article||route.broadcast||route.section!=='news'){
      if(reader){closingForRoute=true;reader.close({restoreFocus:route.section==='news',reason:'route'});closingForRoute=false;reader=null;readerId='';}return;
    }
    const item=recentItems().find(item=>item.id===route.article);
    if(item)openArticle(item,{navigate:false,action:activeAction});
    else if(settled){feedback.replaceChildren(make('span','Esta notícia não está disponível na seleção recente. '));const url=safeNewsLink(route.article);if(url){const source=make('a','Consultar publicação original');source.href=url;source.target='_blank';source.rel='noopener noreferrer';feedback.append(source);}}
  }
  function applyRoute(next,meta={}){
    const previous=route;route=next;clubId=getNewsClub(next.clubId)?.id||'';
    // Native selects discard values assigned before their options exist. Restore
    // the dependent region/state/competition options in order for deep links.
    setClubFilterOptions({region:next.clubRegion,uf:next.clubUf,competition:next.clubCompetition});
    region.value=Object.hasOwn(REGIONS,next.region)?next.region:'';topic.value=['futebol','esportes'].includes(next.topic)?next.topic:'';search.value=next.query||'';
    if(['clubRegion','clubUf','clubCompetition'].some(key=>previous[key]!==next[key]))clubPage=0;
    if(clubId){
      let index=matchingClubs().findIndex(club=>club.id===clubId);
      if(index<0&&clubSearch.value){clubSearch.value='';index=matchingClubs().findIndex(club=>club.id===clubId);}
      clubPage=index<0?0:Math.max(clubPage,Math.floor(index/CLUB_PAGE_SIZE));
    }else if(previous.clubId!==next.clubId||['clubRegion','clubUf','clubCompetition'].some(key=>previous[key]!==next[key]))clubPage=0;
    limit=Number.isInteger(meta.state?.catimbaNewsLimit)?Math.min(MAX_NEWS_ITEMS,Math.max(clubId?4:6,meta.state.catimbaNewsLimit)):clubId?4:6;render();syncClubContext();syncReader();
    if(meta.reason==='popstate'&&!next.article&&Number.isFinite(meta.state?.catimbaNewsScroll)){
      const restore=()=>view.scrollTo?.(0,meta.state.catimbaNewsScroll);if(view.requestAnimationFrame)view.requestAnimationFrame(restore);else setTimeout(restore,0);
    }
  }
  for(const field of [region,topic])field.addEventListener('change',()=>{limit=clubId?4:6;commitFilters();render();});
  const changeClubFilter=field=>{if(field===clubRegion){clubUf.value='';clubCompetition.value='';}else if(field===clubUf)clubCompetition.value='';clubSearch.value='';clubId='';clubPage=0;limit=6;region.value='';topic.value='';search.value='';safeStorage.setItem(CLUB_KEY,'');commitFilters();render();};
  for(const field of [clubRegion,clubUf,clubCompetition])field.addEventListener('change',()=>{const query=clubSearch.value,keep=clubScope.value==='mundo';changeClubFilter(field);if(keep){clubSearch.value=query;renderClubPicker();}});
  clubScope.addEventListener('change',()=>{const query=clubSearch.value;clubRegion.value=clubScope.value;changeClubFilter(clubRegion);clubSearch.value=query;clubPage=0;renderClubPicker();});
  championsShortcut.addEventListener('click',()=>{setClubFilterOptions({region:'mundo',uf:'',competition:'champions-league'});changeClubFilter(clubCompetition);});
  clubSearch.addEventListener('input',()=>{clubPage=0;renderClubPicker();});
  clubNext.addEventListener('click',()=>{clubPage++;renderClubPicker();});
  search.addEventListener('input',()=>{limit=clubId?4:6;commitFilters({replace:true});render();});more.addEventListener('click',()=>{hasInteracted=true;limit+=clubId?4:6;render();rememberNewsScroll(view,{catimbaNewsLimit:limit});});
  clearFilters.addEventListener('click',()=>{clubId='';finderBrowseAll=false;clubRegion.value=clubUf.value=clubCompetition.value=region.value=topic.value=search.value=clubSearch.value='';clubPage=0;limit=6;commitFilters();render();search.focus?.();});
  productionLink.addEventListener('click',event=>{if(!plainClick(event))return;event?.preventDefault?.();navigateNews({production:!route.production},{view});});
  updateAvailable.addEventListener('click',()=>{if(!pendingSnapshot)return;data=pendingSnapshot;pendingSnapshot=null;updateAvailable.hidden=true;safeStorage.setItem(CACHE_KEY,JSON.stringify(data));status.textContent=`Seleção atualizada: ${date(data.updatedAt)} (Lisboa).`;render();syncReader();});
  const onClubRequest=event=>{const id=event?.detail?.clubId;if(getNewsClub(id)&&chooseClub(id)){emitDocument('catimba:navigate',{section:'news'});dismissClubPicker();}};doc.addEventListener?.('catimba:club-news',onClubRequest);
  const onNewsEdited=()=>render();doc.addEventListener?.('catimba:news-edited',onNewsEdited);
  const unsubscribe=subscribeNews(next=>{if(data&&next.selectedId&&next.selectedId!==selected){selected=next.selectedId;if(route.production)safeStorage.setItem(FEATURE_KEY,selected);render({publish:false});}});
  try{const cached=normalizeNews(JSON.parse(safeStorage.getItem(CACHE_KEY)||'null'),{fromCache:true});data=chooseNewsSnapshot([cached]);if(data)status.textContent=`Cópia guardada de ${date(data.updatedAt)} (Lisboa) · procurando atualização…`;}catch{}
  const unsubscribeRoute=subscribeNewsRoute(applyRoute,{view});
  const unsubscribeEditorial=subscribeNewsEditorial(()=>{if(!destroyed)render();});void loadNewsEditorial().catch(()=>{});
  const timer=setInterval(()=>{if(!doc.hidden)void update();},15*60*1000);
  render();void update();return {refresh:update,selectClub:chooseClub,destroy(){destroyed=true;request++;clearInterval(timer);unsubscribe();unsubscribeRoute();unsubscribeEditorial();if(reader){closingForRoute=true;reader.close({restoreFocus:false,reason:'destroy'});}doc.removeEventListener?.('catimba:club-news',onClubRequest);doc.removeEventListener?.('catimba:news-edited',onNewsEdited);}};
}

if(typeof document!=='undefined'){
  const target=document.getElementById('news-room');if(target)mountNews(target,{clubContainer:document.getElementById('club-directory-container')});
}
