const sections=[['picks','Palpites'],['tables','Tabelas do seu clube'],['news','Notícias do seu clube'],['tv','Jogos e borderôs']];
export function mountSiteNavigation(container,{onSelect}={}){
  const doc=container.ownerDocument,make=(tag,text)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
  const nav=make('nav');nav.className='site-sections';nav.setAttribute('aria-label','Áreas do Catimba');
  const label=make('label','Escolha uma área'),select=make('select');select.id='site-section-select';select.setAttribute('aria-label','Área do Catimba');label.append(select);nav.append(label);
  const links=make('div');links.className='site-sections-links';const buttons=new Map();
  for(const [id,text] of sections){const option=make('option',text);option.value=id;select.append(option);const button=make('button',text);button.type='button';button.addEventListener('click',()=>onSelect?.(id));buttons.set(id,button);links.append(button);}nav.append(links);container.append(nav);
  select.addEventListener('change',()=>onSelect?.(select.value));
  return {setActive(id){select.value=sections.some(([key])=>key===id)?id:'picks';for(const [key,button] of buttons){if(key===id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}}};
}
