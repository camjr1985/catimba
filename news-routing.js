import {getNewsPagePath} from './news-page-index.js?v=20261130-cux';
const FALLBACK='https://catimbafutebol.com.br/';
const KEYS={section:'secao',article:'noticia',clubId:'clube',query:'busca',clubRegion:'regiao',clubUf:'uf',clubCompetition:'competicao',tableCompetition:'tabela',tableSeason:'ano-tabela',region:'editoria',topic:'assunto',production:'producao'};
const channels=new WeakMap(),virtualURLs=new WeakMap();
const browser=view=>view||globalThis.window||globalThis;
function currentURL(view){try{return new URL(virtualURLs.get(view)||view.location?.href||`${FALLBACK}${view.location?.search||''}`);}catch{return new URL(FALLBACK);}}
function portalBase(view){
  const current=currentURL(view);
  try{const declared=view.document?.querySelector?.('base')?.href;if(declared){const url=new URL(declared,current);if(url.origin===current.origin)return url;}}catch{}
  const moduleBase=new URL('./',import.meta.url);if(['http:','https:'].includes(moduleBase.protocol)&&moduleBase.origin===current.origin)return moduleBase;
  const url=new URL(current);const article=url.pathname.indexOf('/noticias/');
  url.pathname=article>=0?url.pathname.slice(0,article+1):url.pathname.endsWith('/')?url.pathname:url.pathname.slice(0,url.pathname.lastIndexOf('/')+1);url.search='';url.hash='';return url;
}
export function getNewsRoute(view){
  view=browser(view);const url=currentURL(view),params=url.searchParams;
  const route=Object.fromEntries(Object.entries(KEYS).map(([field,key])=>[field,(params.get(key)||'').slice(0,field==='article'?2500:250)]));
  route.section=['news','tables','picks','tv','players','pitches'].includes(route.section)?route.section:params.get('tv')==='1'?'tv':'news';route.production=route.production==='1';
  route.broadcast=params.get('transmissao')==='1'||params.get('cena')==='noticias';return route;
}
function channel(view){
  if(!channels.has(view)){
    const listeners=new Set(),state={listeners,closing:null},notify=(reason,historyState=view.history?.state)=>{const route=getNewsRoute(view);for(const listener of [...listeners])listener(route,{reason,state:historyState});};state.notify=notify;
    try{if(view.history&&'scrollRestoration' in view.history)view.history.scrollRestoration='manual';}catch{}
    const pop=event=>{
      const closing=state.closing;state.closing=null;
      try{notify('popstate',event.state);}finally{
        closing?.resolve(getNewsRoute(view));
        if(closing?.queued)navigateNews(closing.queued.patch,closing.queued.options);
      }
    };view.addEventListener?.('popstate',pop);
    channels.set(view,state);
  }return channels.get(view);
}
export function subscribeNewsRoute(listener,{view,immediate=true}={}){
  view=browser(view);const state=channel(view);state.listeners.add(listener);if(immediate)listener(getNewsRoute(view),{reason:'initial',state:view.history?.state});
  return ()=>state.listeners.delete(listener);
}
export function newsHref(patch={}, {view}={}){
  view=browser(view);const url=currentURL(view);
  for(const [field,value] of Object.entries(patch)){const key=KEYS[field];if(!key)continue;if(value===false||value===null||value===undefined||value==='')url.searchParams.delete(key);else url.searchParams.set(key,field==='production'?(value?'1':''):String(value));}
  if(patch.section)url.searchParams.delete('tv');
  if(Object.hasOwn(patch,'article')||Object.hasOwn(patch,'production')||patch.section){
    const base=portalBase(view),source=url.searchParams.get('noticia'),page=url.searchParams.get('producao')==='1'?'':getNewsPagePath(source);
    url.pathname=page?new URL(page,base).pathname:base.pathname;
  }
  return url.href;
}
export function rememberNewsScroll(view,extra={}){
  view=browser(view);try{view.history?.replaceState({...view.history.state,...extra,catimbaNewsScroll:Math.max(0,Number(view.scrollY)||0)},'',currentURL(view).href);}catch{}
}
export function navigateNews(patch={}, {replace=false,view,state={}}={}){
  view=browser(view);const routing=channel(view);
  // A native traversal completes asynchronously. Build the next URL from its
  // destination, rather than pushing against the article being closed.
  if(routing.closing){routing.closing.queued={patch:{...patch},options:{replace,view,state}};return getNewsRoute(view);}
  const href=newsHref(patch,{view});if(href===currentURL(view).href)return getNewsRoute(view);
  rememberNewsScroll(view);
  const previous=currentURL(view).href,nextState={...state};
  if(patch.article&&!replace)nextState.catimbaNewsArticle={parentURL:previous,returnScroll:Math.max(0,Number(view.scrollY)||0)};
  try{if(view.history?.[replace?'replaceState':'pushState']){view.history[replace?'replaceState':'pushState'](nextState,'',href);virtualURLs.delete(view);}else virtualURLs.set(view,href);}catch{virtualURLs.set(view,href);}
  channel(view).notify(replace?'replace':'push',nextState);return getNewsRoute(view);
}
export function navigateArea(section,options={}){return navigateNews({section,...(section==='news'?{}:{article:''})},options);}
export function isNewsRouteClosing(view){return Boolean(channel(browser(view)).closing);}
export function closeNewsRoute({view}={}){
  view=browser(view);const routing=channel(view);if(routing.closing)return routing.closing.promise;
  if(view.history?.state?.catimbaNewsArticle&&typeof view.history.back==='function'){
    let resolve;const promise=new Promise(done=>{resolve=done;});routing.closing={promise,resolve,queued:null};
    try{view.history.back();}catch{routing.closing=null;navigateNews({article:''},{replace:true,view});resolve(getNewsRoute(view));}
    return promise;
  }
  return Promise.resolve(navigateNews({article:''},{replace:true,view}));
}
