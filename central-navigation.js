import {COMPETITIONS,COMPETITION_BY_ID} from './competition-config.js?v=20261130-todas-series';

let centralNavigationSequence=0;
const primaryCompetitions=['brasileirao','libertadores','copa-brasil','brasileirao-b','sul-americana','copa-do-mundo'];
const popularCompetitions=['brasileirao-b','brasileirao-c','brasileirao-d','sul-americana','champions-league','premier-league','la-liga','liga-portugal'];
const competitionCategories=[['national','Nacionais'],['international','Internacionais'],['regional','Regionais e Estaduais']];
const categoryFor=item=>item.scope==='state'?'regional':item.region==='Brasil'?'national':'international';
const searchKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
/** Search only real catalog identities; short UF/division terms do not match arbitrary letters. */
export function filterCompetitionCatalog(query=''){
  const needle=searchKey(query).slice(0,120),terms=needle.split(/\s+/).filter(Boolean);
  if(needle.length===2&&COMPETITIONS.some(item=>item.uf?.toLowerCase()===needle))return COMPETITIONS.filter(item=>item.uf?.toLowerCase()===needle);
  return COMPETITIONS.filter(item=>{const text=searchKey([item.label,item.id,item.region,item.uf,item.stateDivision,item.division].filter(Boolean).join(' ')),words=text.split(/[^a-z0-9]+/);return terms.every(term=>term.length===1?words.includes(term):text.includes(term));});
}
const competitionFormat=item=>item.knockout?'Mata-mata':item.scope==='state'?'Estadual':item.format==='league'?'Pontos corridos':item.format==='mixed'?'Fases':'Grupos e fases';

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
  const sequence=++centralNavigationSequence;
  // This public chooser requests the existing motor event. It does not change
  // native filter identities, fetch data or manufacture standings for cups.
  const chooser=make('section','competition-navigation');
  const chooserHeading=make('h2','competition-navigation__heading','Tabelas por campeonato');chooserHeading.id=`competition-navigation-title-${sequence}`;
  chooser.setAttribute('aria-labelledby',chooserHeading.id);
  const selectedCompetition=make('p','competition-navigation__current');
  const primary=make('div','competition-navigation__primary');primary.setAttribute('role','group');primary.setAttribute('aria-label','Principais campeonatos');
  const catalog=make('details','competition-navigation__catalog'),catalogSummary=make('summary','','Outros campeonatos');
  const catalogBody=make('div','competition-navigation__catalog-body'),searchLabel=make('label','competition-navigation__search-label','Buscar campeonato');
  const search=make('input','competition-navigation__search');search.type='search';search.id=`competition-navigation-search-${sequence}`;search.placeholder='Nome, país ou UF';search.maxLength=120;search.autocomplete='off';search.setAttribute('aria-label','Buscar campeonato');searchLabel.setAttribute('for',search.id);
  const categories=make('div','competition-navigation__categories');categories.setAttribute('role','group');categories.setAttribute('aria-label','Categorias de campeonatos');
  const catalogCount=make('p','competition-navigation__count');catalogCount.setAttribute('role','status');
  const resultList=make('ul','competition-navigation__results');resultList.setAttribute('aria-label','Campeonatos cadastrados');
  const more=make('button','competition-navigation__more','Ver mais campeonatos');more.type='button';
  const availability=make('p','competition-navigation__availability');availability.setAttribute('role','status');
  const chips=new Map(),catalogButtons=new Map(),categoryButtons=new Map();let resultLimit=8,pendingCompetition='',activeCategory='national';
  function competitionIcon(){
    const svg=tag=>document.createElementNS?document.createElementNS('http://www.w3.org/2000/svg',tag):document.createElement(tag),icon=svg('svg'),circle=svg('circle'),lines=svg('path');
    icon.setAttribute('class','competition-navigation__icon');icon.setAttribute('viewBox','0 0 32 32');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');
    circle.setAttribute('cx','16');circle.setAttribute('cy','16');circle.setAttribute('r','12');
    lines.setAttribute('d','m16 10 6 4-2 7h-8l-2-7 6-4Zm0-6v6m12 6-6-2m1 12-3-5M9 26l3-5M4 16l6-2');
    icon.append(circle,lines);return icon;
  }
  function choiceButton(item,featured=false){
    const button=make('button',featured?'competition-navigation__chip':'competition-navigation__result');button.type='button';button.dataset.competition=item.id;
    const label=item.id==='brasileirao'?'Brasileirão':item.id==='brasileirao-b'?'Série B':item.id==='sul-americana'?'Sul-Americana':item.label,copy=make('span','competition-navigation__tile-copy');
    copy.append(make('span','competition-navigation__result-name',featured?label:item.label));
    if(!featured)copy.append(make('span','competition-navigation__result-meta',[item.region,item.uf,competitionFormat(item)].filter(Boolean).join(' · ')));
    copy.append(make('span','competition-navigation__table-action','Ver tabela'));
    button.append(competitionIcon(),copy);button.setAttribute('aria-label',item.label);
    button.setAttribute('aria-pressed','false');button.addEventListener('click',()=>selectCompetition(item.id));return button;
  }
  for(const id of primaryCompetitions){const button=choiceButton(COMPETITION_BY_ID[id],true);chips.set(id,button);primary.append(button);}
  for(const item of COMPETITIONS)catalogButtons.set(item.id,choiceButton(item));
  for(const[id,label]of competitionCategories){const button=make('button','competition-navigation__category',label);button.type='button';button.dataset.competitionCategory=id;button.addEventListener('click',()=>{activeCategory=id;search.value='';resultLimit=8;renderCatalog();});categories.append(button);categoryButtons.set(id,button);}
  catalogBody.append(searchLabel,search,categories,catalogCount,resultList,more);catalog.append(catalogSummary,catalogBody);
  chooser.append(chooserHeading,selectedCompetition,primary,catalog,availability);container.append(chooser);
  const root=make('div','central-navigation');
  const disclosure=make('details','central-navigation-disclosure');
  const summary=make('summary','central-navigation-disclosure__summary');
  const current=make('span','central-navigation-disclosure__current');
  summary.append(current,make('span','central-navigation-disclosure__action','Campeonato e opções'),make('span','central-navigation-disclosure__table-action','Temporada e filtros'));
  disclosure.append(summary,root);
  const heading=make('h2','central-navigation__heading','Central do Catimba');
  heading.id=`central-navigation-title-${sequence}`;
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
    const field=filters?.querySelector('#competition'),item=COMPETITION_BY_ID[field?.value],season=filters?.querySelector('#season')?.selectedOptions?.[0]?.textContent?.trim()||'';
    selectedCompetition.textContent=item?[item.label,season].filter(Boolean).join(' · '):'Escolha um campeonato para ver a tabela';
    for(const[id,button]of[...chips,...catalogButtons]){button.setAttribute('aria-pressed',String(id===field?.value));button.disabled=!field;}
    for(const button of categoryButtons.values())button.disabled=!field;
    search.disabled=!field;more.disabled=!field;
    if(pendingCompetition===field?.value){pendingCompetition='';chooser.setAttribute('aria-busy','false');}
    if(!field)availability.textContent='A seleção de campeonato não está disponível neste painel.';
    else if(pendingCompetition)availability.textContent=`Abrindo ${COMPETITION_BY_ID[pendingCompetition].label}…`;
    else if(item?.knockout)availability.textContent='Mata-mata: acompanhe fases e confrontos quando disponíveis. Esta competição não tem uma classificação corrida por pontos.';
    else if(item?.format==='cup')availability.textContent='Grupos e fases dependem da edição e da fonte. Em mata-mata, acompanhe os confrontos; não há uma tabela única por pontos.';
    else availability.textContent='A tabela abaixo usa os dados disponíveis na fonte para a temporada escolhida. Se não houver classificação, o portal informa a indisponibilidade.';
  }
  function renderCatalog(){
    const query=search.value||'';let found=filterCompetitionCatalog(query);
    if(!query.trim()){const order=new Map(popularCompetitions.map((id,index)=>[id,index]));found=found.filter(item=>!primaryCompetitions.includes(item.id)&&categoryFor(item)===activeCategory).sort((a,b)=>(order.get(a.id)??100)-(order.get(b.id)??100)||a.label.localeCompare(b.label,'pt-BR'));}
    for(const[id,button]of categoryButtons)button.setAttribute('aria-pressed',String(!query.trim()&&id===activeCategory));
    const rows=found.slice(0,resultLimit).map(item=>{const row=make('li');row.append(catalogButtons.get(item.id));return row;});
    if(!rows.length)rows.push(make('li','competition-navigation__empty','Nenhum campeonato encontrado. Tente outro nome, país ou UF.'));
    const categoryLabel=competitionCategories.find(([id])=>id===activeCategory)?.[1]||'';
    resultList.replaceChildren(...rows);catalogCount.textContent=query.trim()?`${found.length} campeonato${found.length===1?' encontrado':'s encontrados'} em todo o catálogo${found.length>resultLimit?` · mostrando ${resultLimit}`:''}.`:`${categoryLabel} · ${found.length} outros campeonatos${found.length>resultLimit?` · mostrando ${resultLimit}`:''}.`;
    more.hidden=found.length<=resultLimit;
  }
  function selectCompetition(id){
    const item=COMPETITION_BY_ID[id],field=filters?.querySelector('#competition'),EventType=document.defaultView?.CustomEvent||globalThis.CustomEvent;
    if(!item||!field||typeof document.dispatchEvent!=='function'||typeof EventType!=='function')return false;
    pendingCompetition=id;chooser.setAttribute('aria-busy','true');availability.textContent=`Abrindo ${item.label}…`;
    document.dispatchEvent(new EventType('catimba:competition',{detail:{competition:id,season:currentSelection().season}}));
    return true;
  }
  search.addEventListener('input',()=>{resultLimit=8;renderCatalog();});more.addEventListener('click',()=>{resultLimit+=8;renderCatalog();});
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
  renderCatalog();refresh();
  return {
    refresh,setActive,selectCompetition,
    setFinalStatus(value){buttons.get('final').textContent=typeof value==='string'&&value.trim()?value.trim().slice(0,100):'Final encerrada';}
  };
}
