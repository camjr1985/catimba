const sections=[['news','Notícias','Notícias'],['tables','Tabelas','Tabelas'],['picks','Palpites','Palpites'],['tv','Jogos','Jogos e borderôs']];
export function mountSiteNavigation(container,{onSelect}={}){
  const doc=container.ownerDocument,make=(tag,text)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const nav=make('nav');nav.className='site-sections';nav.setAttribute('aria-label','Áreas do Catimba');
  const links=make('div');links.className='site-sections-links';const buttons=new Map();
  for(const [id,text,label] of sections){const button=make('a',text);button.href=`?secao=${id}`;button.setAttribute('aria-label',label);button.dataset.siteArea=id;button.addEventListener('click',event=>{if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;if(onSelect){event.preventDefault();onSelect(id);}});buttons.set(id,button);links.append(button);if(id==='news'){const market=make('a','Mercado da Bola');market.href='./mercado-da-bola.html';links.append(market);}}nav.append(links);container.replaceChildren(nav);
  return {setActive(id){for(const [key,button] of buttons){if(key===id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}}};
}
