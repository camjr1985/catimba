const sections=[{id:'caminho',title:'Crônica do Caminho'},{id:'titulo',title:'Crônica do Título'}];
export function mountChronicles(container){
  const document=container.ownerDocument;
  const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const cards=new Map();
  for(const section of sections){const card=make('article');card.className='chronicle-card';card.append(make('h3',section.title),make('p','Data e periodicidade a definir.'),make('p','Em preparação. Este espaço vai receber as nossas crônicas.'));container.append(card);cards.set(section.id,card);}
  for(const section of sections)void(async()=>{
    try{
      const response=await fetch(`./cronicas/${section.id}.json`,{cache:'no-store',signal:AbortSignal.timeout(6000)});if(!response.ok)return;
      const data=await response.json();if(data?.version!==1||data.id!==section.id||!Array.isArray(data.articles)||data.articles.length>100)return;
      const items=data.articles.filter(item=>typeof item?.title==='string'&&item.title.trim()&&item.title.length<=250&&typeof item.text==='string'&&item.text.length<=50000&&Number.isFinite(Date.parse(item.publishedAt))&&Date.parse(item.publishedAt)<=Date.now());
      if(!items.length)return;const card=cards.get(section.id);card.replaceChildren(make('h3',section.title));
      for(const item of items.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt))){const article=make('article');article.append(make('h4',item.title));const time=make('time',new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'long'}).format(new Date(item.publishedAt)));time.dateTime=item.publishedAt;article.append(time);for(const paragraph of item.text.split(/\n\s*\n/))article.append(make('p',paragraph));card.append(article);}
    }catch{}
  })();
}
