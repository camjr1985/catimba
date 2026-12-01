let gallerySequence=0;
const clean=(value,max=140)=>typeof value==='string'?value.trim().slice(0,max):'';

function approvedPost(value){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||!['x.com','www.x.com','twitter.com','www.twitter.com'].includes(url.hostname)
      ||!/^\/[A-Za-z0-9_]{1,30}\/status\/\d{1,25}(?:\/photo\/\d+)?\/?$/.test(url.pathname))return null;
    url.search='';url.hash='';return url.href;
  }catch{return null;}
}

function approvedImage(value){
  try{
    const url=new URL(value);
    return url.protocol==='https:'&&url.hostname==='pbs.twimg.com'
      &&/^\/(?:media\/[A-Za-z0-9_-]+|amplify_video_thumb\/\d+\/img\/[A-Za-z0-9_-]+)(?:\.(?:jpg|jpeg|png|webp))?$/.test(url.pathname)?url.href:null;
  }catch{return null;}
}

function normalizePosts(input){
  const seen=new Set(),ids=new Set(),posts=[];
  for(const item of Array.isArray(input)?input:[]){
    const postUrl=approvedPost(item?.postUrl),imageUrl=approvedImage(item?.imageUrl);
    const id=clean(item?.id,100),author=clean(item?.author,80);
    if(!postUrl||!imageUrl||!id||!author||ids.has(id))continue;
    const identity=new URL(imageUrl).pathname;
    if(seen.has(identity))continue;
    seen.add(identity);ids.add(id);
    posts.push({id,author,postUrl,imageUrl,title:clean(item.title)||'Imagem publicada no X',
      alt:clean(item.alt,300)||clean(item.title)||`Imagem publicada por ${author}`,
      publishedAt:clean(item.publishedAt,80)});
    if(posts.length===24)break;
  }
  return posts;
}

/** Public source images only. The gallery never reads or changes private picks. */
export function mountXGallery(container,{posts:initialPosts=[],onChange}={}){
  const document=container.ownerDocument;
  const make=(tag,className,value)=>{const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=value;return node;};
  const button=(label,className='')=>{const node=make('button',className,label);node.type='button';return node;};
  const root=make('div','x-gallery');root.setAttribute('role','region');
  const instance=++gallerySequence;
  const header=make('div','x-gallery__header');
  const heading=make('h3','x-gallery__heading','Campeões, jogadores e torcida · imagens do X');heading.id=`x-gallery-title-${instance}`;
  root.setAttribute('aria-labelledby',heading.id);
  header.append(heading,make('p','x-gallery__intro','Fotos e artes das publicações indicadas. Escolha uma imagem para mostrar como pôster, ou use o mosaico para exibir até quatro imagens.'));
  const toolbar=make('div','x-gallery__toolbar');
  const gridButton=button('Mosaico','x-gallery__mode'),posterButton=button('Pôster','x-gallery__mode');
  const previousButton=button('Anterior','x-gallery__navigation'),nextButton=button('Próxima','x-gallery__navigation');
  const status=make('span','x-gallery__status');status.setAttribute('role','status');
  toolbar.append(gridButton,posterButton,previousButton,nextButton,status);
  const stage=make('div','x-gallery__stage');
  const empty=make('p','x-gallery__empty','Ainda não há imagens verificadas para exibir.');
  root.append(header,toolbar,stage,empty);container.append(root);
  let posts=normalizePosts(initialPosts),mode='grid',index=0,page=0;

  function figure(post,selectable){
    const card=make('figure','x-gallery__card');card.dataset.post=post.id;
    const picture=selectable?button('','x-gallery__picture x-gallery__picture--selectable'):make('div','x-gallery__picture');
    if(selectable){picture.setAttribute('aria-label',`Mostrar pôster: ${post.title}`);picture.addEventListener('click',()=>showPoster(post.id));}
    const image=make('img','x-gallery__image');image.alt=post.alt;image.src=post.imageUrl;
    image.decoding='async';image.referrerPolicy='no-referrer';
    const unavailable=make('div','x-gallery__unavailable');unavailable.hidden=true;
    unavailable.append(make('span','','A imagem não carregou. Consulte a publicação original abaixo.'));
    image.addEventListener('error',()=>{image.hidden=true;unavailable.hidden=false;},{once:true});
    picture.append(image,unavailable);
    const caption=make('figcaption','x-gallery__caption');
    const title=make('strong','x-gallery__title',post.title);
    const attribution=make('a','x-gallery__source',`${post.author} · Ver postagem no X`);
    attribution.href=post.postUrl;attribution.target='_blank';attribution.rel='noopener noreferrer';
    caption.append(title,attribution);
    if(post.publishedAt)caption.append(make('span','x-gallery__date',post.publishedAt));
    card.append(picture,caption);return card;
  }

  function render(){
    const active=document.activeElement,focusedFigure=active&&Array.from(stage.children).find(card=>card.contains?.(active));
    const focusedAction=focusedFigure?{id:focusedFigure.dataset.post,source:String(active.className||'').split(/\s+/).includes('x-gallery__source')}:null;
    const pages=Math.max(1,Math.ceil(posts.length/4));
    index=posts.length?Math.max(0,Math.min(posts.length-1,index)):0;page=Math.max(0,Math.min(pages-1,page));
    root.dataset.mode=mode;root.dataset.count=String(posts.length);
    empty.hidden=posts.length>0;stage.hidden=posts.length===0;
    const displayed=mode==='poster'?(posts[index]?[posts[index]]:[]):posts.slice(page*4,page*4+4);
    stage.replaceChildren(...displayed.map(post=>figure(post,mode==='grid')));
    stage.dataset.visibleCount=String(displayed.length);
    gridButton.setAttribute('aria-pressed',String(mode==='grid'));posterButton.setAttribute('aria-pressed',String(mode==='poster'));
    posterButton.disabled=!posts.length;gridButton.disabled=!posts.length;
    previousButton.disabled=nextButton.disabled=mode==='poster'?posts.length<2:pages<2;
    previousButton.setAttribute('aria-label',mode==='poster'?'Imagem anterior':'Mosaico anterior');
    nextButton.setAttribute('aria-label',mode==='poster'?'Próxima imagem':'Próximo mosaico');
    status.textContent=!posts.length?'Aguardando imagens':mode==='poster'?`Pôster ${index+1} de ${posts.length}`:`Mosaico ${page+1} de ${pages} · ${posts.length} imagens`;
    if(typeof onChange==='function')onChange({mode,index,count:posts.length,id:posts[index]?.id||null,page,pages});
    // Replacing a picture must not leave keyboard focus on the document body.
    // A feed refresh only restores a control that was already inside the stage.
    if(focusedAction&&active.isConnected===false&&(!document.activeElement||document.activeElement===document.body||document.activeElement===active||document.activeElement.isConnected===false)){
      const card=Array.from(stage.children).find(node=>node.dataset.post===focusedAction.id);
      const children=card?Array.from(card.children).flatMap(node=>[node,...Array.from(node.children||[])]):[];
      const name=focusedAction.source?'x-gallery__source':'x-gallery__picture';
      const replacement=children.find(node=>String(node.className||'').split(/\s+/).includes(name)&&['A','BUTTON'].includes(node.tagName));
      const target=replacement||(mode==='poster'?posterButton:gridButton);
      if(!target.disabled)target.focus?.({preventScroll:true});
      else {heading.tabIndex=-1;heading.focus?.({preventScroll:true});}
    }
  }

  function showPoster(id){const found=posts.findIndex(post=>post.id===id);if(found>=0)index=found;mode='poster';render();}
  function showGrid(){page=Math.floor(index/4);mode='grid';render();}
  function previous(){if(!posts.length)return;if(mode==='poster')index=(index+posts.length-1)%posts.length;else{const pages=Math.ceil(posts.length/4);page=(page+pages-1)%pages;index=page*4;}render();}
  function next(){if(!posts.length)return;if(mode==='poster')index=(index+1)%posts.length;else{page=(page+1)%Math.ceil(posts.length/4);index=page*4;}render();}
  gridButton.addEventListener('click',showGrid);posterButton.addEventListener('click',()=>showPoster());
  previousButton.addEventListener('click',previous);nextButton.addEventListener('click',next);
  root.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    if(['INPUT','TEXTAREA','SELECT'].includes(event.target?.tagName))return;
    event.preventDefault();if(event.key==='ArrowLeft')previous();else next();
  });
  render();
  return {showPoster,showGrid,previous,next,
    setPosts(input){const selected=posts[index]?.id;posts=normalizePosts(input);const found=posts.findIndex(post=>post.id===selected);index=found>=0?found:0;page=Math.floor(index/4);render();},
    get mode(){return mode;},get currentId(){return posts[index]?.id||null;},get count(){return posts.length;}};
}
