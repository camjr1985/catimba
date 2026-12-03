import {MEASUREMENT_CONFIG} from './analytics-config.js?v=20261203-medicao-1';
import {CONSENT_KEY,TEAM_KEY,SECTIONS,createMeasurement,isProductionLocation,pageContext,articleIdentity,campaignParameters,safeReferrer,resenhaDestination} from './analytics-core.js?v=20261203-medicao-1';

const mounted=new WeakMap();
const DENIED=Object.freeze({analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
const validId=value=>typeof value==='string'&&/^G-[A-Z0-9]{6,20}$/.test(value);
function storage(view){try{return view.localStorage;}catch{return null;}}
function read(store,key){try{return store?.getItem(key)||'';}catch{return '';}}
function write(store,key,value){try{store?.setItem(key,value);}catch{}}
function locationRoute(view){const q=new URL(view.location.href).searchParams;return {section:SECTIONS.includes(q.get('secao'))?q.get('secao'):q.get('tv')==='1'?'tv':'news',article:q.get('noticia')||'',production:q.get('producao')==='1',broadcast:q.get('transmissao')==='1'||q.get('cena')==='noticias'};}

// The library is not requested before opt-in. The disable flag also stops a
// previously loaded library after withdrawal, team opt-out or an excluded route.
export function createGoogleTransport({view,document:doc,measurementId,campaign={}}){
 let initialized=false,active=false;
 const command=(...args)=>{if(typeof view.gtag==='function')view.gtag(...args);};
 return {
  enable(context){
   if(!validId(measurementId)||!context)return false;
   view['ga-disable-'+measurementId]=false;
   if(!initialized){
    view.dataLayer=view.dataLayer||[];
    if(typeof view.gtag!=='function')view.gtag=function(){view.dataLayer.push(Array.from(arguments));};
    command('consent','default',DENIED);
    command('set',{page_location:context.page_location,page_referrer:context.referrer||'',page_title:context.page_title,allow_google_signals:false,allow_ad_personalization_signals:false});
    command('consent','update',{...DENIED,analytics_storage:'granted'});
    command('js',new Date());
    command('config',measurementId,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:context.page_location,page_referrer:context.referrer||'',...campaign});
    const tag=doc.createElement('script');tag.async=true;tag.src='https://www.googletagmanager.com/gtag/js?id='+measurementId;tag.referrerPolicy='no-referrer';tag.dataset.catimbaMeasurement='';doc.head.append(tag);initialized=true;
   }else{
    command('set',{page_location:context.page_location,page_referrer:context.referrer||'',page_title:context.page_title});
    command('consent','update',{...DENIED,analytics_storage:'granted'});
   }
   active=true;return true;
  },
  disable(){active=false;view['ga-disable-'+measurementId]=true;if(initialized)command('consent','update',DENIED);},
  send(name,params){if(!active)return;command('set',{page_location:params.page_location,page_referrer:params.page_referrer||'',page_title:params.page_title});command('event',name,{...params,send_to:measurementId,transport_type:'beacon'});}
 };
}

export async function mountAnalytics(doc=globalThis.document,{view=doc?.defaultView||globalThis.window,config=MEASUREMENT_CONFIG,transport:providedTransport,now}={}){
 if(!doc||!view||mounted.has(doc))return mounted.get(doc)||null;
 if(config.enabled!==true||!validId(config.measurementId))return null;
 const store=storage(view),initialURL=view.location.href,query=new URL(initialURL).searchParams;
 let team=read(store,TEAM_KEY)==='1';
 if(query.get('medicao')==='equipe'){team=true;write(store,TEAM_KEY,'1');}
 else if(query.get('medicao')==='publico'){team=false;write(store,TEAM_KEY,'0');}
 let choice=read(store,CONSENT_KEY),route=locationRoute(view),articleElement=null,readingElement=null,pageHidden=false,destroyed=false;
 const campaign=campaignParameters(initialURL);
 const transport=providedTransport||createGoogleTransport({view,document:doc,measurementId:config.measurementId,campaign});
 const measurement=createMeasurement({send:(name,params)=>transport.send(name,params),now:now||(()=>view.performance.now()),idleMs:config.idleMs||60000,referrer:safeReferrer(doc.referrer)});
 const listeners=[];
 const listen=(target,type,fn,options)=>{target.addEventListener(type,fn,options);listeners.push(()=>target.removeEventListener(type,fn,options));};
 const make=(tag,text,className)=>{const node=doc.createElement(tag);if(text)node.textContent=text;if(className)node.className=className;return node;};
 const panel=make('section',undefined,'catimba-measurement-panel');panel.setAttribute('role','region');panel.setAttribute('aria-label','Preferências de medição');
 panel.append(make('strong','Medição de audiência'),make('p','Podemos usar o Google Analytics para entender a origem dos acessos, as matérias lidas e os cliques para o Resenha? A medição só começa se você aceitar. Você pode mudar sua escolha no rodapé.'));
 const actions=make('div',undefined,'catimba-measurement-actions'),accept=make('button','Aceitar'),reject=make('button','Recusar');
 accept.type=reject.type='button';accept.setAttribute('data-measurement-accept','');reject.setAttribute('data-measurement-reject','');actions.append(accept,reject);panel.append(actions);
 const status=make('p',undefined,'catimba-measurement-status');status.setAttribute('role','status');status.hidden=true;panel.append(status);panel.hidden=true;doc.body.append(panel);
 const preferences=make('button','Preferências de medição','catimba-measurement-preferences');preferences.type='button';preferences.setAttribute('data-measurement-preferences','');preferences.setAttribute('aria-expanded','false');
 const footer=doc.querySelector('.portal-footer,.site-footer,.chronicle-footer,footer')||doc.body;footer.append(preferences);
 function eligible(){return !team&&isProductionLocation(view.location.href,route);}
 function placePanel(){const reader=doc.querySelector('dialog.news-reader[open]');const parent=reader||doc.body;if(panel.parentElement!==parent)parent.append(panel);}
 function updatePanel(force=false){placePanel();panel.hidden=!(eligible()&&(force||!['accepted','denied'].includes(choice)));preferences.hidden=!isProductionLocation(view.location.href,route);preferences.setAttribute('aria-expanded',String(!panel.hidden));if(team){status.textContent='Medição desativada neste navegador da equipe.';status.hidden=false;}else status.hidden=true;}
 function pageDetail(element){const d=element?.dataset||{},sourceURL=d.newsId||'',identity=articleIdentity(sourceURL,d.analyticsPagePath||'');return {...identity,articleTitle:d.analyticsArticleTitle||'',sourceName:d.analyticsSourceName||'',contentKind:d.analyticsContentKind||'source-excerpt',readable:d.analyticsReadable!=='false',sourceURL};}
 function currentContext(detail={}){return pageContext(view.location.href,route,detail);}
 function scrollDepth(){
  if(!articleElement||!readingElement||doc.visibilityState==='hidden'||pageHidden||readingElement.hidden)return;
  const box=readingElement.getBoundingClientRect();if(!(box.height>0))return;
  const dialog=articleElement.matches?.('dialog[open]')?articleElement:null,viewport=dialog?dialog.getBoundingClientRect():{top:0,bottom:view.innerHeight};
  if(box.bottom<=viewport.top||box.top>=viewport.bottom)return;
  const visibleBottom=Math.min(viewport.bottom,box.bottom);measurement.scroll(Math.max(0,Math.min(100,(visibleBottom-box.top)/box.height*100)));
 }
 function openArticle(element){
  if(!element||element.dataset.analyticsReadable==='false')return;
  const detail=pageDetail(element);if(!detail.articleId)return;
  // The reader can remain mounted while the next feed entry is unavailable.
  // Do not attribute its old text to the new route or navigate measurement back.
  const actualRoute=locationRoute(view),expected=pageContext(view.location.href,actualRoute);
  if(expected.page_type!=='article'||expected.article_id!==detail.articleId){if(articleElement===element){measurement.closeArticle(element);articleElement=null;readingElement=null;}return;}
  const body=element.querySelector('[data-analytics-reading-body],.news-reader-body,.summary');if(!body||!body.textContent.trim())return;
  const context=pageContext(view.location.href,actualRoute,detail),changed=measurement.enterPage(context);if(!changed)measurement.updatePage(context);
  articleElement=element;readingElement=body;measurement.openArticle(detail,element);scrollDepth();
  placePanel();
 }
 function scanArticle(){const element=doc.querySelector('.news-reader[data-analytics-readable="true"],article[data-analytics-article-id][data-analytics-readable="true"]');if(element)openArticle(element);}
 function sync(){
  const allowed=eligible();
  if(!allowed){measurement.setEnabled(false);transport.disable();measurement.enterPage(currentContext());articleElement=null;readingElement=null;updatePanel();return;}
  const context=currentContext();measurement.enterPage(context);
  if(choice==='accepted'){
   try{if(transport.enable(measurement.snapshot().page)){measurement.setEnabled(true);scanArticle();}}catch{measurement.setEnabled(false);}
  }else{measurement.setEnabled(false);transport.disable();}
  updatePanel();
 }
 function choose(value){choice=value;write(store,CONSENT_KEY,value);if(value==='denied'){measurement.setEnabled(false);transport.disable();}sync();const target=doc.querySelector('dialog.news-reader[open] .news-reader-close')||preferences;target.focus({preventScroll:true});}
 accept.addEventListener('click',()=>choose('accepted'));reject.addEventListener('click',()=>choose('denied'));
 preferences.addEventListener('click',()=>{updatePanel(true);if(!panel.hidden)accept.focus({preventScroll:true});});
 listen(doc,'catimba:analytics-article-open',event=>{if(eligible())openArticle(event.detail?.element);});
 listen(doc,'catimba:analytics-article-close',event=>{measurement.closeArticle(event.detail?.element);if(panel.parentElement===event.detail?.element)doc.body.append(panel);if(articleElement===event.detail?.element){articleElement=null;readingElement=null;}});
 for(const name of ['pointerdown','keydown','touchstart'])listen(doc,name,()=>measurement.activity(),{passive:true,capture:true});
 listen(doc,'scroll',()=>{measurement.activity();scrollDepth();},{passive:true,capture:true});
 listen(doc,'visibilitychange',()=>{measurement.setVisible(doc.visibilityState!=='hidden'&&!pageHidden);if(doc.visibilityState!=='hidden')scrollDepth();});
 listen(view,'pagehide',()=>{measurement.flush();pageHidden=true;measurement.setVisible(false);});
 listen(view,'pageshow',()=>{pageHidden=false;measurement.setVisible(doc.visibilityState!=='hidden');scrollDepth();});
 const position=anchor=>anchor.closest('.audience-strip,.audience-card')?'audience':anchor.closest('.portal-footer,.site-footer,.chronicle-footer,footer')?'footer':anchor.closest('.chronicle-author')?'chronicle':anchor.closest('.news-reader,article')?'article':anchor.closest('.portal-live,.portal-channels,#brand-hub')?'hero':anchor.closest('header')?'header':'other';
 const clicked=event=>{if(event.type==='click'&&event.button!==0||event.type==='auxclick'&&event.button!==1)return;const anchor=event.target?.closest?.('a[href]');if(!anchor||!eligible()||!resenhaDestination(anchor.href,view.location.href))return;measurement.activity();measurement.resenhaClick(position(anchor));};
 listen(doc,'click',clicked,{capture:true});listen(doc,'auxclick',clicked,{capture:true});
 listen(view,'storage',event=>{if(event.key===CONSENT_KEY||event.key===TEAM_KEY){choice=read(store,CONSENT_KEY);team=read(store,TEAM_KEY)==='1';sync();}});
 const timer=view.setInterval(()=>{if(!destroyed){measurement.flush();scrollDepth();}},Math.max(1000,config.flushMs||15000));
 let unsubscribe=()=>{};
 const api={measurement,destroy(){destroyed=true;measurement.flush();measurement.setEnabled(false);transport.disable();view.clearInterval(timer);unsubscribe();for(const remove of listeners)remove();panel.remove();preferences.remove();mounted.delete(doc);}};mounted.set(doc,api);
 measurement.setVisible(doc.visibilityState!=='hidden');
 // Only the portal owns SPA routing. Static articles stay independent of it.
 if(doc.querySelector('#site-sections-menu')){
  try{const routes=await import('./news-routing.js?v=20261201-navegacao-1');unsubscribe=routes.subscribeNewsRoute(next=>{route=next;sync();},{view});}
  catch{sync();}
 }else sync();
 return api;
}

if(typeof document!=='undefined'){
 const start=()=>{void mountAnalytics(document).catch(()=>{});};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
