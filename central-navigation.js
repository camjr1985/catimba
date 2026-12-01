let centralNavigationSequence=0;

/** Reuse the site's existing filters and input listeners without remounting them. */
export function mountCentralNavigation({container,filters,sections={},onNavigate,onCompetitionChange}={}) {
  if(!container?.ownerDocument)throw new TypeError('A central navigation container is required.');
  const document=container.ownerDocument;
  const make=(tag,className,value)=>{
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(value!==undefined)node.textContent=value;
    return node;
  };
  const root=make('div','central-navigation');
  const disclosure=make('details','central-navigation-disclosure');
  const summary=make('summary','central-navigation-disclosure__summary');
  const current=make('span','central-navigation-disclosure__current');
  summary.append(current,make('span','central-navigation-disclosure__action','Campeonato e opções'));
  disclosure.append(summary,root);
  const heading=make('h2','central-navigation__heading','Central do Catimba');
  heading.id=`central-navigation-title-${++centralNavigationSequence}`;
  root.setAttribute('role','region');root.setAttribute('aria-labelledby',heading.id);
  const introduction=make('p','central-navigation__intro','Aqui o palpite é o mais importante! Você também pode acompanhar as principais ligas e as notícias da semana.');
  const selection=make('p','central-navigation__selection');selection.setAttribute('aria-live','polite');
  const filterArea=make('div','central-navigation__filters');
  if(filters)filterArea.append(filters);
  const nav=make('nav','central-navigation__links');nav.setAttribute('aria-label','Navegar no Catimba');
  const buttons=new Map();
  for(const [key,label] of [['table','Tabelas do mundo'],['tv','TV de jogos ao vivo'],['news','Notícias'],['predictions','Palpites'],['chronicles','Crônicas'],['players','Jogos e jogadores'],['pitches','Campinhos'],['images','Imagens'],['final','Final encerrada']]){
    const button=make('button','central-navigation__link',label);button.type='button';button.dataset.section=key;
    button.addEventListener('click',()=>{
      setActive(key);
      if(typeof onNavigate==='function')onNavigate(key,currentSelection());
      else {
        const target=sections[key];
        if(target?.tagName==='DETAILS')target.open=true;
        target?.scrollIntoView?.({behavior:'auto',block:'start'});
      }
    });
    buttons.set(key,button);nav.append(button);
  }
  const picks=make('div','central-predictions');picks.append(make('p','prediction-shortcuts__label','Brasileirão 2026 · tabela real e nossos palpites'));
  const shortcuts=make('div','prediction-shortcuts');shortcuts.setAttribute('role','group');shortcuts.setAttribute('aria-label','Tabelas do Brasileirão 2026');
  for(const [key,label] of [['real','Tabela do Brasileirão'],['carlinhos','Palpites do Carlinhos'],['tiba','Palpites do Tiba']]){
    const button=make('button','',label);button.type='button';button.dataset.standingsShortcut=key;
    button.addEventListener('click',()=>onNavigate?.(`brasileirao-${key}`,currentSelection()));shortcuts.append(button);
  }
  const saved=make('button','prediction-history-link','Ver palpites guardados');saved.type='button';saved.addEventListener('click',()=>onNavigate?.('history',currentSelection()));
  picks.append(shortcuts,saved);root.append(heading,introduction,filterArea,selection,picks,nav);container.append(disclosure);

  function currentSelection(){
    return Object.fromEntries(['competition','season','round'].map(key=>[key,filters?.querySelector(`#${key}`)?.value||'']));
  }
  function refresh(){
    selection.textContent=['competition','season','round'].map(key=>{
      const select=filters?.querySelector(`#${key}`);
      return select?.selectedOptions?.[0]?.textContent?.trim()||'';
    }).filter(Boolean).join(' · ');
    current.textContent=selection.textContent||'Escolher campeonato';
  }
  function setActive(key){
    for(const [name,button] of buttons){
      if(name===key)button.setAttribute('aria-current','location');
      else button.removeAttribute('aria-current');
    }
  }
  for(const field of filters?.querySelectorAll('select')||[])field.addEventListener('change',()=>{
    refresh();
    if(typeof onCompetitionChange==='function')onCompetitionChange(currentSelection(),field.id);
  });
  refresh();
  return {
    refresh,setActive,
    setFinalStatus(value){buttons.get('final').textContent=typeof value==='string'&&value.trim()?value.trim().slice(0,100):'Final encerrada';}
  };
}
