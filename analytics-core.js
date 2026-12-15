// Pure measurement rules. No provider, DOM, personal storage or network access.
export const CONSENT_KEY='catimba:measurement:consent:v1';
export const TEAM_KEY='catimba:measurement:team:v1';
export const SECTIONS=Object.freeze(['news','tables','picks','tv','players','pitches']);
const NEWS_HOSTS=new Set(['ge.globo.com','palmeiras.com.br','www.palmeiras.com.br','espn.com.br','www.espn.com.br','espn.com','www.espn.com']);
const SOURCES=new Set(['youtube','instagram','facebook','whatsapp','linkedin','google','catimba','resenha','tibacast','newsletter']);
const MEDIUMS=new Set(['social','referral','organic','email','video','live','shorts','bio','story','post']);
const CAMPAIGNS=new Set(['catimba','catimba-site','catimba-live','catimba-noticias','catimba-cronicas','resenha-live','resenha-shorts','brasileirao','libertadores','selecao']);
const LOCATIONS=new Set(['header','hero','footer','audience','chronicle','article','other']);
const KINDS=new Set(['catimba-summary','source-excerpt','chronicle']);
export function publicText(value,max=160){return typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/g,'').trim().slice(0,max):'';}
function parse(value){try{return new URL(typeof value==='string'?value:value?.href||'');}catch{return null;}}
export function safeReferrer(value){const url=parse(value);return url&&['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.origin:'';}
export function campaignParameters(value){
 const url=parse(value),result={};if(!url)return result;
 for(const [query,key,allowed] of [['utm_source','campaign_source',SOURCES],['utm_medium','campaign_medium',MEDIUMS],['utm_campaign','campaign_name',CAMPAIGNS]]){
  const candidate=(url.searchParams.get(query)||'').toLowerCase();if(allowed.has(candidate))result[key]=candidate;
 }
 const content=url.searchParams.get('utm_content')||'';
 // Only a public video ID, prefixed with its format, may distinguish a campaign link.
 if(result.campaign_name&&/^(?:short|live|jornal)-[A-Za-z0-9_-]{11}$/.test(content))result.campaign_content=content;
 return result;
}
export function isProductionLocation(value,route={}){
 const url=parse(value);if(!url||url.protocol!=='https:'||url.port)return false;
 const host=['catimbafutebol.com.br','www.catimbafutebol.com.br'].includes(url.hostname)||(url.hostname==='camjr1985.github.io'&&/^\/catimba(?:\/|$)/.test(url.pathname));
 return host&&!route.production&&!route.broadcast&&url.searchParams.get('producao')!=='1'&&url.searchParams.get('transmissao')!=='1'&&url.searchParams.get('cena')!=='noticias'&&!url.searchParams.has('preview');
}
export function articleIdentity(sourceURL,pagePath=''){
 const match=String(pagePath).match(/^(?:https:\/\/(?:www\.)?catimbafutebol\.com\.br)?\/?(?:catimba\/)?noticias\/([a-f0-9]{16})\/(?:index\.html)?$/);
 if(match)return {articleId:match[1],pagePath:`/noticias/${match[1]}/`};
 const url=parse(sourceURL);if(!url||url.protocol!=='https:'||!NEWS_HOSTS.has(url.hostname)||url.username||url.password||url.port)return {articleId:'',pagePath:''};
 // FNV-1a 64 is a stable content key, never a user identifier. Queries are discarded.
 let hash=14695981039346656037n;for(const byte of new TextEncoder().encode(url.origin+url.pathname)){hash^=BigInt(byte);hash=BigInt.asUintN(64,hash*1099511628211n);}
 const articleId='source-'+hash.toString(16).padStart(16,'0');return {articleId,pagePath:`/leitura/${articleId}/`};
}
export function pageContext(location,route={},detail={}){
 const url=parse(location),section=SECTIONS.includes(route.section)?route.section:'news';
 const identity=articleIdentity(route.article||detail.sourceURL,detail.pagePath||url?.pathname||'');
 const chronic=url?.pathname.match(/\/(cronica-(?:carlinhos|tiba)\.html)$/)?.[1];
 const pathname=url?.pathname.replace(/^\/catimba(?=\/)/,'')||'/',collection=/^\/noticias\/(?:index\.html)?$/.test(pathname)?{path:'/noticias/',title:'Catimba · Arquivo de resumos'}:pathname==='/mercado-da-bola.html'?{path:'/mercado-da-bola.html',title:'Catimba · Mercado da Bola'}:null;
 const pagePath=identity.pagePath||(chronic?'/'+chronic:collection?.path||(section==='news'?'/':`/?secao=${section}`));
 const title=identity.articleId?publicText(detail.articleTitle,250)||'Notícia do Catimba':chronic?(chronic.includes('carlinhos')?'Crônica do Carlinhos':'Crônica do Tiba'):collection?.title||`Catimba · ${{news:'Notícias',tables:'Tabelas',picks:'Palpites',tv:'Jogos',players:'Jogadores',pitches:'Campinhos'}[section]}`;
 return {key:pagePath,page_location:'https://catimbafutebol.com.br'+pagePath,page_title:title,page_type:identity.articleId?'article':chronic?'chronicle':'section',site_section:section,...(identity.articleId?{article_id:identity.articleId}:{})};
}
export function resenhaDestination(value,base='https://catimbafutebol.com.br/'){
 try{const url=new URL(value,base);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&['www.youtube.com','youtube.com','m.youtube.com'].includes(url.hostname)&&(/^\/@resenhaesportesmais(?:\/(?:live|videos|shorts|streams|playlists))?\/?$/i.test(url.pathname)||/^\/channel\/UC1PWCYHFa-T7z7SuWGU8ENw(?:\/(?:live|videos|shorts|streams|playlists))?\/?$/.test(url.pathname));}catch{return false;}
}
function articleFields(detail={}){
 const articleId=String(detail.articleId||'');if(!/^(?:[a-f0-9]{16}|source-[a-f0-9]{16})$/.test(articleId))return null;
 return {article_id:articleId,article_title:publicText(detail.articleTitle,250),source_name:publicText(detail.sourceName,80),content_kind:KINDS.has(detail.contentKind)?detail.contentKind:'source-excerpt'};
}
/** Time is foreground, recent-activity time, capped at idleMs after the last input. */
export function createMeasurement({send=()=>{},now=()=>performance.now(),idleMs=60000,referrer=''}={}){
 let enabled=false,visible=true,suspended=false,page=null,article=null,lastTick=now(),lastActivity=lastTick,pageMs=0,previous='',entry=0;
 const emit=(name,extra={})=>{if(!enabled||suspended||!page)return;try{send(name,{page_location:page.page_location,page_referrer:page.referrer,page_title:page.page_title,page_type:page.page_type,site_section:page.site_section,...(page.article_id?{article_id:page.article_id}:{}),...extra});}catch{}};
 function advance(){const at=now(),end=Math.min(at,lastActivity+idleMs),delta=enabled&&visible&&!suspended?Math.max(0,end-lastTick):0;lastTick=at;if(page)pageMs+=delta;if(article)article.ms+=delta;return at;}
 function flush(){advance();if(pageMs>=1000){const value=pageMs;pageMs=0;emit('page_active_time',{active_time_seconds:Math.round(value)/1000});}if(article?.ms>=1000){const value=article.ms;article.ms=0;emit('article_read_time',{...article.fields,active_time_seconds:Math.round(value)/1000});}}
 function pageView(){emit('page_view');}
 function articleView(){if(enabled&&visible&&!suspended&&article&&!article.sent){article.sent=true;emit('article_view',article.fields);}}
 return {
  enterPage(next){if(!next?.key)return false;if(page?.key===next.key){page={...page,...next};return false;}flush();article=null;pageMs=0;const initial=entry++===0;page={...next,referrer:initial?safeReferrer(referrer):previous};previous=next.page_location;lastTick=now();lastActivity=lastTick;if(enabled)pageView();return true;},
  updatePage(next){if(page&&next?.key===page.key)page={...page,...next};},
  setEnabled(value){value=Boolean(value);if(value===enabled)return;enabled=value;pageMs=0;if(article){article.ms=0;article.sent=false;}lastTick=now();lastActivity=lastTick;if(enabled&&!suspended){pageView();articleView();}},
  setVisible(value){advance();visible=Boolean(value);if(!visible)flush();else {lastTick=now();lastActivity=lastTick;articleView();}},
  setSuspended(value){value=Boolean(value);if(value===suspended)return;if(value){flush();suspended=true;}else{suspended=false;lastTick=now();lastActivity=lastTick;}},
  activity(){const at=advance();lastActivity=at;},
  openArticle(detail,token){const fields=articleFields(detail);if(!fields||detail?.readable===false)return false;if(article&&article.token===token&&article.fields.article_id===fields.article_id)return false;flush();article={fields,token,ms:0,sent:false,depth:new Set()};lastTick=now();lastActivity=lastTick;if(enabled)articleView();return true;},
  closeArticle(token){if(!article||(token!==undefined&&article.token!==token))return;flush();article=null;},
  scroll(percent){if(!enabled||!visible||suspended||!article)return;for(const depth of [50,90])if(percent>=depth&&!article.depth.has(depth)){article.depth.add(depth);emit('article_scroll',{...article.fields,percent_scrolled:depth});}},
  resenhaClick(position){if(enabled&&!suspended)emit('resenha_click',{outbound_destination:'resenha_youtube',link_position:LOCATIONS.has(position)?position:'other'});},
  tick:advance,flush,
  snapshot(){return {enabled,visible,suspended,page:page?{...page}:null,article:article?{...article.fields,pendingMs:article.ms}:null,pendingPageMs:pageMs};}
 };
}
