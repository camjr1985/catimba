export const JORNAL_EXPRESSO_VIDEO_ID='LA5RKz6Tk0c';
export const JORNAL_EXPRESSO_WATCH_URL='https://www.youtube.com/watch?v=LA5RKz6Tk0c';
export const JORNAL_EXPRESSO_EMBED_URL='https://www.youtube-nocookie.com/embed/LA5RKz6Tk0c?rel=0';

const mounted=new WeakMap();
/** Enhance only the fixed editorial highlight. No player exists before a click. */
export function mountJornalExpresso(section){
 if(!section||section.id!=='jornal-expresso'||!section.ownerDocument?.createElement||typeof section.querySelector!=='function')throw TypeError('Jornal Expresso section required.');
 if(mounted.has(section))return mounted.get(section);
 const media=section.querySelector('[data-jornal-expresso-media]'),poster=section.querySelector('[data-jornal-expresso-poster]'),play=section.querySelector('[data-jornal-expresso-play]'),link=section.querySelector('[data-jornal-expresso-youtube]'),close=section.querySelector('[data-jornal-expresso-close]'),status=section.querySelector('[data-jornal-expresso-status]');
 if(!media||!poster||!play||!link||!close||!status||link.getAttribute('href')!==JORNAL_EXPRESSO_WATCH_URL)throw TypeError('Fixed highlight markup required.');
 const doc=section.ownerDocument,view=doc.defaultView;
 let destroyed=false,frame=null,observer=null,loaded=false;
 const isHidden=()=>section.hidden||section.getAttribute('hidden')!==null||doc.body?.classList?.contains('is-broadcast')===true;
 const updateState=()=>{section.dataset.jornalExpressoLoaded=String(loaded);close.hidden=!loaded;};
 const announce=text=>{status.textContent=text;status.hidden=!text;};
 function posterFailed(){if(destroyed)return;poster.hidden=true;section.dataset.jornalExpressoPoster='unavailable';if(!loaded)announce('A capa está indisponível. Você pode assistir pelo player ou abrir no YouTube.');}
 function frameLoaded(){if(!destroyed&&loaded)announce('Use os controles do YouTube para reproduzir o jornal.');}
 function frameFailed(){if(!destroyed&&loaded)announce('Não foi possível abrir o player aqui. Use Abrir no YouTube.');}
 function detachFrame(){if(!frame)return;frame.removeEventListener('load',frameLoaded);frame.removeEventListener('error',frameFailed);frame.remove();frame=null;}
 function restore({focus=false}={}){
  if(destroyed||!loaded)return;detachFrame();loaded=false;media.replaceChildren(poster,play);updateState();announce('');if(focus)play.focus?.({preventScroll:true});
 }
 function start(){
  if(destroyed||loaded||isHidden())return;
  // The official embedded player requires at least 200px in each dimension.
  // At exceptionally narrow widths keep the normal external link available.
  if(typeof view?.getComputedStyle==='function'){
   const style=view.getComputedStyle(section),available=Number(section.clientWidth)-parseFloat(style.paddingLeft||'0')-parseFloat(style.paddingRight||'0');
   if(Number.isFinite(available)&&available>0&&available<200){announce('Nesta largura, use Abrir no YouTube para assistir ao jornal.');link.focus?.({preventScroll:true});return;}
  }
  loaded=true;frame=doc.createElement('iframe');frame.className='jornal-expresso__frame';frame.title='Jornal Expresso do Resenha no YouTube';frame.src=JORNAL_EXPRESSO_EMBED_URL;frame.width='1280';frame.height='720';frame.loading='eager';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;frame.setAttribute('allowfullscreen','');frame.tabIndex=0;frame.addEventListener('load',frameLoaded);frame.addEventListener('error',frameFailed);media.replaceChildren(frame);updateState();announce('Player do YouTube aberto. Use os controles para assistir.');frame.focus?.({preventScroll:true});
 }
 const collapse=()=>restore({focus:true});
 play.addEventListener('click',start);close.addEventListener('click',collapse);poster.addEventListener('error',posterFailed);play.hidden=false;updateState();
 if(typeof view?.MutationObserver==='function'){observer=new view.MutationObserver(()=>{if(isHidden())restore();});observer.observe(section,{attributes:true,attributeFilter:['hidden']});if(doc.body)observer.observe(doc.body,{attributes:true,attributeFilter:['class']});}
 if(poster.complete===true&&poster.naturalWidth===0)posterFailed();
 const result={get loaded(){return loaded;},destroy(){if(destroyed)return;restore();destroyed=true;observer?.disconnect();play.removeEventListener('click',start);close.removeEventListener('click',collapse);poster.removeEventListener('error',posterFailed);play.hidden=true;close.hidden=true;announce('');mounted.delete(section);}};
 mounted.set(section,result);return result;
}

if(typeof document!=='undefined'){
 const section=document.getElementById('jornal-expresso');
 if(section)try{mountJornalExpresso(section);}catch{/* The ordinary YouTube link stays usable if enhancement fails. */}
}
