import {createMatchEventList} from './match-event-list.js?v=d1209';
import { fetchLiveMatch } from './live-match-data.js?v=d1209';

const clean=value=>typeof value==='string'?value.trim().slice(0,120):'';
const score=value=>Number.isInteger(value)&&value>=0?String(value):'—';
const count=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(value):'—';
const sourceUrl=value=>{try{const url=new URL(value);return url.protocol==='https:'&&/(^|\.)espn\.(com|com\.br)$/.test(url.hostname)?url.href:null;}catch{return null;}};
const when=value=>{try{return new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(value));}catch{return '';}};

/** Browse source statistics and players without touching predictions or lineups. */
export function mountMatchExplorer(container,{fixtures:initialFixtures=[],getResults}={}) {
  const document=container.ownerDocument;
  const make=(tag,className,value)=>{const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=value;return node;};
  const root=make('div','match-explorer');
  const controls=make('div','match-explorer__controls'),label=make('label','match-explorer__label','Jogo para consultar');
  const choose=make('select','match-explorer__select');choose.setAttribute('aria-label','Jogo para consultar jogadores e estatísticas');label.append(choose);
  const refresh=make('button','match-explorer__refresh','Atualizar jogadores');refresh.type='button';controls.append(label,refresh);
  const status=make('p','match-explorer__status');status.setAttribute('role','status');
  const summary=make('div','match-explorer__summary');
  const heading=make('h3','match-explorer__title','Escolha um jogo'),scoreboard=make('p','match-explorer__score');summary.append(heading,scoreboard);
  const events=make('div','match-explorer__events'),statistics=make('div','match-explorer__statistics'),lineups=make('div','match-explorer__lineups');
  const footer=make('p','match-explorer__source');
  root.append(controls,status,summary,events,statistics,lineups,footer);container.append(root);
  let fixtures=[],results={},generation=0,loading=false,lastEvent='',lastResultTime='',optionsKey='',shownFixture='';
  const readResults=()=>{try{return typeof getResults==='function'?getResults()||results:results;}catch{return results;}};
  const selectedFixture=()=>fixtures.find(game=>game.id===choose.value);
  function setLoading(value){loading=value;refresh.setAttribute('aria-disabled',String(value));refresh.textContent=value?'Consultando…':'Atualizar jogadores';}
  function clearDetails(){events.replaceChildren();statistics.replaceChildren();lineups.replaceChildren();footer.replaceChildren();scoreboard.textContent='';}
  function roster(team,name,data){
    const section=make('section','match-explorer__team');section.append(make('h4','',name));
    if(team?.formation)section.append(make('p','match-explorer__formation',`Formação da fonte: ${clean(team.formation)}`));
    const players=Array.isArray(team?.players)?team.players:[];
    if(!players.length){section.append(make('p','match-explorer__empty',data.state==='pre'?'Escalação ainda não informada para este jogo.':'A fonte ainda não disponibilizou a lista de jogadores.'));return section;}
    const scroll=make('div','match-explorer__table-scroll'),table=make('table','match-explorer__players'),thead=make('thead'),tr=make('tr');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Jogadores e estatísticas: deslize ou use as setas para ver todas as colunas');
    for(const title of ['Nº','Jogador','Posição / participação','Gols','Chutes']){const th=make('th','',title);th.scope='col';tr.append(th);}thead.append(tr);table.append(thead);
    const body=make('tbody');
    for(const player of players){
      const row=make('tr','');
      const participation=player.onField===true?(data.state==='post'?'Terminou em campo':'Em campo'):player.starter===true?'Titular':player.onField===false?'Reserva / fora de campo':'Reserva';
      const value=key=>(Array.isArray(player.stats)?player.stats:[]).find(stat=>stat.key===key)?.value;
      row.append(make('td','',clean(player.number)||'—'),make('th','match-explorer__player-name',clean(player.name)),
        make('td','',`${clean(player.position)||'Posição não informada'} · ${participation}`),make('td','',count(value('totalGoals'))),make('td','',count(value('totalShots'))));
      row.children[1].scope='row';body.append(row);
    }
    table.append(body);scroll.append(table);section.append(scroll);return section;
  }
  function render(data,fixture){
    clearDetails();shownFixture=fixture.id;heading.textContent=`${fixture.home} × ${fixture.away}`;
    const active=data.state==='in'||data.state==='post';
    scoreboard.textContent=active?`${score(data.home?.score)} × ${score(data.away?.score)} · ${clean(data.statusText)}${data.clock?` · ${clean(data.clock)}`:''}`:
      data.state==='pre'?`Agendado · ${when(fixture.kickoff)} (Lisboa)`:'Dados da partida ainda indisponíveis';
    status.textContent=data.stale?'Exibindo a última consulta guardada. A fonte está indisponível agora.':data.state==='unavailable'?clean(data.error)||'Não foi possível consultar este jogo agora.':'Números e jogadores informados pela fonte; dados ausentes aparecem como —.';
    if(Array.isArray(data.stats)&&active){
      const table=make('table','match-explorer__stats'),caption=make('caption','','Estatísticas do jogo'),head=make('thead'),row=make('tr');
      for(const text of [fixture.home,'Estatística',fixture.away]){const th=make('th','',text);th.scope='col';row.append(th);}head.append(row);table.append(caption,head);
      const body=make('tbody');
      for(const stat of data.stats){const row=make('tr'),unit=stat.unit==='%'?'%':'';
        const metric=side=>{const value=count(stat[side]);return value==='—'?value:value+unit;};
        const label=make('th','',clean(stat.label));label.scope='row';row.append(make('td','',metric('home')),label,make('td','',metric('away')));body.append(row);}
      table.append(body);statistics.append(table);
    }
    events.replaceChildren(createMatchEventList(document,data));
    lineups.append(roster(data.lineups?.home,fixture.home,data),roster(data.lineups?.away,fixture.away,data));
    const url=sourceUrl(data.sourceUrl);if(url){const link=make('a','','Conferir este jogo na ESPN');link.href=url;link.target='_blank';link.rel='noopener noreferrer';footer.append(link);}
    if(data.fetchedAt)footer.append(document.createTextNode(` · ${data.stale?'Cópia':'Consulta'}: ${when(data.fetchedAt)} (Lisboa)`));
    footer.append(document.createTextNode(' · Os dados podem chegar com atraso.'));
  }
  async function refreshData({force=false}={}){
    const request=++generation,fixture=selectedFixture();
    if(!fixture){setLoading(false);clearDetails();heading.textContent='Nenhum jogo conferido nesta seleção';status.textContent='Troque o campeonato, a temporada ou a rodada para consultar outros jogos e jogadores.';return;}
    const result=readResults()[fixture.id],eventId=fixture.eventId||result?.eventId;
    if(shownFixture!==fixture.id){clearDetails();shownFixture=fixture.id;heading.textContent=`${fixture.home} × ${fixture.away}`;}
    lastEvent=String(eventId||'');lastResultTime=String(result?.fetchedAt||'');
    if(!/^\d+$/.test(String(eventId||''))){
      setLoading(false);clearDetails();heading.textContent=`${fixture.home} × ${fixture.away}`;
      status.textContent='Aguardando a identificação deste jogo na fonte de resultados. A lista de jogadores aparecerá quando estiver disponível.';
      scoreboard.textContent=clean(result?.officialText)||`Agendado · ${when(fixture.kickoff)} (Lisboa)`;return;
    }
    setLoading(true);status.textContent='Consultando o jogo e os jogadores…';
    try{const data=await fetchLiveMatch({...fixture,eventId:String(eventId)},{force});if(request===generation)render(data,fixture);}
    catch{if(request===generation){clearDetails();heading.textContent=`${fixture.home} × ${fixture.away}`;status.textContent='Não foi possível consultar agora. Tente atualizar os jogadores novamente.';}}
    finally{if(request===generation)setLoading(false);}
  }
  choose.addEventListener('change',()=>{void refreshData();});
  refresh.addEventListener('click',()=>{if(!loading)void refreshData({force:true});});
  function updateFixtures(input){
    fixtures=(Array.isArray(input)?input:[]).filter(game=>game&&typeof game.id==='string'&&!game.archived&&clean(game.home)&&clean(game.away)&&Number.isFinite(Date.parse(game.kickoff)));
    const signature=JSON.stringify(fixtures.map(game=>[game.id,game.home,game.away,game.kickoff,game.round]));
    if(signature===optionsKey)return;optionsKey=signature;
    const previous=choose.value,availableResults=readResults();
    choose.replaceChildren(...fixtures.map(game=>{const phase=clean(game.roundLabel)||(game.round==='final'?'Final':/^\d+$/.test(game.round)?`${game.round}ª rodada`:clean(game.round));const option=make('option','',`${game.home} × ${game.away} · ${phase} · ${when(game.kickoff)}`);option.value=game.id;return option;}));
    choose.disabled=!fixtures.length;
    choose.value=fixtures.some(game=>game.id===previous)?previous:(fixtures.find(game=>availableResults[game.id]?.state==='in')||fixtures.find(game=>availableResults[game.id]?.completed)||fixtures[0])?.id||'';
    void refreshData();
  }
  function updateResults(next){
    results=next&&typeof next==='object'?next:{};
    const fixture=selectedFixture();if(!fixture)return;
    const result=readResults()[fixture.id],eventId=String(fixture.eventId||result?.eventId||''),fetchedAt=String(result?.fetchedAt||'');
    if(eventId!==lastEvent||fetchedAt!==lastResultTime)void refreshData();
  }
  updateFixtures(initialFixtures);
  return {updateFixtures,updateResults,refresh:()=>refreshData({force:true})};
}
