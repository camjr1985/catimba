const sections=[{id:'caminho',title:'Crônica do Caminho',host:'Carlinhos',image:'assets/foto-carlinhos.jpg'},{id:'titulo',title:'Crônica do Título',host:'Tiba',image:'assets/foto-tiba.png'}];
export function mountChronicles(container){
  const doc=container.ownerDocument,make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;},data=new Map();
  function open(section){
    const previous=doc.activeElement,dialog=make('dialog',undefined,'chronicle-dialog'),close=make('button','Voltar');close.type='button';dialog.setAttribute('aria-label','Crônicas do '+section.host);
    dialog.append(close,make('p','CARLINHOS E TIBA · '+section.title,'board-kicker'),make('h2','Crônicas do '+section.host));
    const items=(data.get(section.id)?.articles||[]).filter(item=>typeof item?.title==='string'&&typeof item.text==='string'&&item.text.length<=50000&&Number.isFinite(Date.parse(item.publishedAt))&&Date.parse(item.publishedAt)<=Date.now());
    if(!items.length)dialog.append(make('h3','Em construção'),make('p','Este espaço está sendo preparado. A data de estreia e a periodicidade ainda serão definidas.'));
    else for(const item of items){dialog.append(make('h3',item.title));for(const text of item.text.split(/\n\s*\n/))dialog.append(make('p',text));}
    const finish=()=>{dialog.close?.();dialog.remove();previous?.focus?.();};close.addEventListener('click',finish);dialog.addEventListener('cancel',event=>{event.preventDefault();finish();});doc.body.append(dialog);if(dialog.showModal)dialog.showModal();else dialog.setAttribute('open','');
  }
  for(const section of sections){
    const button=make('button',undefined,'chronicle-entry');button.type='button';const image=make('img');image.src=section.image;image.alt=section.host;image.loading='lazy';
    button.append(image,make('strong','Crônicas do '+section.host),make('span',section.title),make('small','Abrir espaço de crônicas'));button.addEventListener('click',()=>open(section));container.append(button);
    void fetch('./cronicas/'+section.id+'.json',{cache:'no-store',signal:AbortSignal.timeout(6000)}).then(response=>response.ok?response.json():null).then(payload=>{if(payload?.version===1&&payload.id===section.id&&Array.isArray(payload.articles)&&payload.articles.length<=100)data.set(section.id,payload);}).catch(()=>{});
  }
}
