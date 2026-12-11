import {borderoValueRows} from './bordero-values.js?v=84';
import {createMatchEventList} from './match-event-list.js?v=j1';
import {mountLivePitch} from './live-pitch.js?v=j1';
import {TV_COMPETITIONS,fetchTVSchedule,fetchTVMatch,filterTVGames,tvBrazilDate,validTVDate} from './live-tv-data.js?v=j1';
import {REGIONS,resolveTeamUF} from './football-regions.js?v=20261130-regioes';
import {fetchOfficialMatchDocument} from './official-match-documents.js?v=84';

const score=value=>Number.isInteger(value)&&value>=0?String(value):'—';
const numeric=value=>typeof value==='number'&&Number.isFinite(value)?new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1}).format(value):'—';
const when=value=>{try{return new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(value));}catch{return '';}};
function safeLink(value){try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url.href:null;}catch{return null;}}

export const tvRefreshInterval=state=>state==='in'?15_000:60_000;

/** A source-driven match panel. Its caches and selection never touch prediction records. */
export function mountLiveTV(container,{getOfficialLinks=()=>[],now=Date.now}={}){
  const document=container.ownerDocument,view=document.defaultView||globalThis;
  const make=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('div',undefined,'live-tv'),controls=make('div',undefined,'live-tv-controls');
  function field(label,input){const wrapper=make('label',label);input.setAttribute('aria-label',label);wrapper.append(input);controls.append(wrapper);return input;}
  function select(label,options){const input=make('select');for(const [value,text] of options){const option=make('option',text);option.value=value;input.append(option);}return field(label,input);}
  const competition=select('Campeonato da TV',[['all','Todos os campeonatos'],...TV_COMPETITIONS.map(config=>[config.id,config.label])]);
  const date=make('input');date.type='date';date.value=tvBrazilDate(now());field('Data dos jogos (Brasília)',date);
  const region=select('Região dos clubes',[['','Todo o Brasil e exterior'],...Object.entries(REGIONS)]);
  const phase=select('Situação do jogo',[['','Todos'],['in','Ao vivo'],['pre','Agendados'],['post','Encerrados']]);
  const refresh=make('button','Atualizar jogos');refresh.type='button';controls.append(refresh);
  const introduction=make('p','O filtro considera a origem dos clubes. Em confrontos entre regiões, o adversário também aparece. Clubes sem região confirmada ficam em “Todo o Brasil e exterior”.','live-tv-region-note');
  const status=make('p','Consultando os jogos…','live-tv-status');status.setAttribute('role','status');
  const lastDate=make('button','','live-tv-last-date');lastDate.type='button';lastDate.hidden=true;
  const emptyGuide=make('div',undefined,'live-tv-empty-guide');
  const choices=make('div',undefined,'live-tv-games');choices.setAttribute('role','group');choices.setAttribute('aria-label','Escolher jogo da TV');
  const toolbar=make('div',undefined,'live-tv-toolbar');
  const theater=make('button','Abrir modo TV');theater.type='button';
  const hide=make('button','Ocultar controles');hide.type='button';hide.hidden=true;
  const copy=make('button','Copiar link da TV');copy.type='button';
  const reveal=make('button','Mostrar controles','live-tv-reveal');reveal.type='button';reveal.hidden=true;
  toolbar.append(theater,copy,hide);
  const feedback=make('p',undefined,'live-tv-feedback');feedback.setAttribute('role','status');
  const screen=make('section',undefined,'live-tv-screen');screen.setAttribute('aria-label','Placar e estatísticas da TV');
  root.append(controls,introduction,status,lastDate,choices,emptyGuide,toolbar,feedback,screen,reveal);container.append(root);
  let data=null,chosen='',shown=null,generation=0,detailGeneration=0,loading=false,theaterMode=false,controlsHidden=false,destroyed=false,lastRefresh=0,lastDetail=0,pitchView=null,pitchKey='',overview=null,supplements=null;
  const initial=new URLSearchParams(view.location?.search||'');
  if(initial.get('tv_campeonato')==='all'||TV_COMPETITIONS.some(config=>config.id===initial.get('tv_campeonato')))competition.value=initial.get('tv_campeonato');
  if(validTVDate(initial.get('tv_data')))date.value=initial.get('tv_data');
  if(Object.hasOwn(REGIONS,initial.get('tv_regiao')))region.value=initial.get('tv_regiao');
  const requested=initial.get('tv_jogo');if(typeof requested==='string'&&/^[a-z0-9:-]{1,150}$/.test(requested))chosen=requested;
  const config=()=>TV_COMPETITIONS.find(item=>item.id===competition.value);
  const visibleGames=()=>filterTVGames(data?.games||[],{region:region.value,state:phase.value});
  function crest(team){const group=make('span',undefined,'live-tv-team');if(team?.logoUrl){const image=make('img');image.src=team.logoUrl;image.alt='';image.width=56;image.height=56;image.addEventListener('error',()=>{image.hidden=true;});group.append(image);}group.append(make('strong',team?.name||'Equipe'));return group;}
  function link(text,url){const href=safeLink(url);if(!href)return null;const anchor=make('a',text);anchor.href=href;anchor.target='_blank';anchor.rel='noopener noreferrer';return anchor;}
  function renderScreen(game){
    shown=game;screen.hidden=!game&&!theaterMode;theater.disabled=!game;copy.disabled=!game;emptyGuide.hidden=Boolean(game);emptyGuide.replaceChildren();
    const key=game?JSON.stringify([game.id,game.kickoff,game.homeTeam?.id,game.awayTeam?.id]):'';
    if(!game||key!==pitchKey){pitchView?.destroy();pitchView=null;pitchKey=key;screen.replaceChildren();overview=make('div',undefined,'live-tv-overview');supplements=make('div',undefined,'live-tv-supplements');screen.append(overview);if(game){const pitches=make('div',undefined,'live-tv-lineups');pitchView=mountLivePitch(pitches,{fixture:game});screen.append(pitches);}screen.append(supplements);}
    overview.replaceChildren();supplements.replaceChildren();
    const brand=make('div',undefined,'live-tv-brand');brand.append(make('strong','CATIMBA'),make('span','DO CARLINHOS E TIBA'));for(const [src,alt] of [['assets/logo-resenha.png?v=20261203-resenha-1','Logo do Resenha Esporte+'],['assets/logo-tiba-cast.png','Logo do Tiba Cast']]){const image=make('img');image.src=src;image.alt=alt;image.width=40;image.height=40;brand.append(image);}brand.append(make('span',TV_COMPETITIONS.find(c=>c.id===game?.competition)?.label||config()?.label||'Jogos de hoje'));overview.append(brand);
    if(!game){emptyGuide.append(make('p',loading?'Buscando partidas…':'Escolha outra data ou use a última rodada com jogos. Depois selecione uma partida para abrir o placar da transmissão.'));let official=[];try{official=getOfficialLinks({competition:competition.value,season:date.value.slice(0,4),uf:config()?.uf,region:region.value})||[];}catch{}for(const item of Array.isArray(official)?official:[]){const anchor=link(item.label||item.name||'Consultar documentos oficiais',item.url||item.href);if(anchor)emptyGuide.append(anchor);}return;}
    overview.append(make('p',`${game.stadium} · ${when(game.kickoff)} (Lisboa)`,'live-tv-stadium'));
    const scoreboard=make('div',undefined,'live-tv-scoreboard'),result=make('div',undefined,'live-tv-score');result.append(make('strong',`${score(game.homeScore)} × ${score(game.awayScore)}`),make('span',`${game.statusText}${game.state==='in'&&[1,2].includes(game.period)?` · ${game.period}º tempo`:''}`));scoreboard.append(crest(game.homeTeam),result,crest(game.awayTeam));if(['in','post'].includes(game.state)&&game.clock){const minute=make('span',game.clock,'live-tv-match-clock');minute.setAttribute('aria-label','Tempo do jogo informado pela ESPN');result.append(minute);}
    const goals=(Array.isArray(game.matchEvents)?game.matchEvents:[]).filter(event=>event.scoring===true);
    if(goals.length){const scorers=make('ul',undefined,'live-tv-scorers');scorers.setAttribute('aria-label','Autores dos gols da partida');for(const goal of goals)scorers.append(make('li',`${goal.minute||'—'} · ${goal.team?goal.team+' · ':''}${goal.text}`));scoreboard.append(scorers);}
    overview.append(scoreboard,createMatchEventList(document,game));
    if(game.stale||data?.stale)overview.append(make('p','Última consulta guardada · aguardando atualização da fonte','live-tv-stale'));
    const stats=make('table',undefined,'live-tv-stats'),head=make('thead'),row=make('tr');stats.append(make('caption','Estatísticas da partida'));
    for(const label of [game.home,'Estatística',game.away]){const th=make('th',label);th.scope='col';row.append(th);}head.append(row);stats.append(head);
    const body=make('tbody');for(const stat of game.stats||[]){const row=make('tr'),label=make('th',stat.label);label.scope='row';const value=side=>stat[side]===null||stat[side]===undefined?'—':`${numeric(stat[side])}${stat.unit||''}`;row.append(make('td',value('home')),label,make('td',value('away')));body.append(row);}stats.append(body);overview.append(stats);
    pitchView?.update({...game,fixtureId:game.id,stats:(game.stats||[]).map(s=>({...s,key:s.key==='possessionPct'?'ballPossession':s.key==='wonCorners'?'cornerKicks':s.key}))});
    const bordero=make('div',undefined,'live-tv-bordero'),documentRecord=game.officialDocument;bordero.append(make('h4','Público e renda'));
    if(documentRecord){
      const publisher=documentRecord.sourceName||'Fonte oficial',people=value=>value===null||value===undefined?'Não informado no documento':`${numeric(value)} pessoas`,revenue=documentRecord.grossRevenueBRL;
      for(const [label,value] of borderoValueRows(documentRecord))bordero.append(make('p',`${label} · ${publisher}: ${value}${label.startsWith('Público')&&!value.startsWith('Não')?' pessoas':''}`));
      const financial=link(`Abrir borderô oficial desta partida · ${publisher} (PDF)`,documentRecord.documentUrl);if(financial)bordero.append(financial);
      bordero.append(make('small',`${documentRecord.stale?'Última cópia do registro':documentRecord.financialStatus==='document-link-only'?'Link informado pela fonte':'Documento conferido'}: ${when(documentRecord.financialFetchedAt||documentRecord.fetchedAt)} (Lisboa). Fonte: ${publisher}.${documentRecord.evidencePage?` Valores na página ${documentRecord.evidencePage}.`:''}`));
    }else{
      bordero.append(make('p',game.officialDocumentState==='loading'?'Consultando os documentos oficiais da partida…':'Borderô oficial ainda não identificado para esta partida.'),make('p','Público e renda oficiais: não disponíveis nesta consulta.'));
    }
    bordero.append(make('small',`Público informado separadamente pela ESPN: ${game.attendance===null||game.attendance===undefined?'Não informado pela fonte':`${numeric(game.attendance)} pessoas`}. O público da ESPN não substitui o borderô oficial.`));
    const official=make('div',undefined,'live-tv-official-links');
    let links=[];try{links=getOfficialLinks({competition:game.competition,season:game.season,uf:resolveTeamUF(game.homeTeam),region:region.value})||[];}catch{}
    for(const item of Array.isArray(links)?links:[]){const anchor=link(item.label||item.name||'Consultar documentos oficiais',item.url||item.href);if(anchor)official.append(anchor);}if(official.children.length)bordero.append(official);supplements.append(bordero);
    const source=make('p',undefined,'live-tv-source'),sourceLink=link('Fonte do placar e das estatísticas: ESPN',game.sourceUrl);if(sourceLink)source.append(sourceLink);source.append(make('span',` · Consulta: ${when(game.fetchedAt||data?.fetchedAt)||'aguardando'} (Lisboa). ${game.state==='in'?'Atualização ao vivo a cada 15 segundos.':'Atualização automática a cada minuto.'} Os dados podem chegar com atraso.`));if(game.error)source.append(make('span',` ${game.error}`));supplements.append(source);
  }
  async function showMatch(game,{force=false}={}){const request=++detailGeneration;if(!game){renderScreen(null);return;}lastDetail=Number(now());let current=shown?.id===game.id?{...shown,...game}:{...game,officialDocumentState:'loading',officialDocument:null};const update=patch=>{current={...current,...patch};if(!destroyed&&request===detailGeneration&&chosen===game.id)renderScreen(current);};renderScreen(current);await Promise.allSettled([fetchTVMatch(game,{force}).then(details=>update(details)).catch(()=>update({error:'Estatísticas detalhadas indisponíveis nesta consulta.'})),fetchOfficialMatchDocument(game,{force}).then(record=>update({officialDocument:record,officialDocumentState:'checked'})).catch(()=>update({officialDocument:null,officialDocumentState:'unavailable'}))]);}
  function renderGames({force=false}={}){
    const games=visibleGames();choices.replaceChildren();
    if(!games.some(game=>game.id===chosen))chosen=games[0]?.id||'';
    for(const game of games){const button=make('button',undefined,`live-tv-game live-tv-game--${game.state}`);button.type='button';button.setAttribute('aria-pressed',String(game.id===chosen));button.setAttribute('aria-label',`Acompanhar ${game.home} e ${game.away}`);const brazil=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}).format(new Date(game.kickoff));button.append(crest(game.homeTeam),make('strong',`${score(game.homeScore)} × ${score(game.awayScore)}`),crest(game.awayTeam),make('small',`${TV_COMPETITIONS.find(c=>c.id===game.competition)?.label||'Futebol'} · ${game.statusText}${game.clock?` · ${game.clock}`:''} · ${brazil} (Brasília) · ${when(game.kickoff)} (Lisboa)`));button.addEventListener('click',()=>{chosen=game.id;for(const item of choices.querySelectorAll('button'))item.setAttribute('aria-pressed',String(item===button));void showMatch(game);});choices.append(button);}
    if(!games.length)choices.append(make('p',data?.games?.length?'Nenhum jogo corresponde a essa região ou situação.':'Nenhum jogo informado para esta data.','live-tv-empty'));
    const last=(data?.availableDates||[]).filter(day=>day<date.value).at(-1);lastDate.hidden=games.length>0||!last;lastDate.dataset.date=last||'';lastDate.textContent=last?`Ver última data com jogos · ${last.split('-').reverse().join('/')}`:'';
    void showMatch(games.find(game=>game.id===chosen),{force});
  }
  async function refreshData({force=false}={}){
    if(!validTVDate(date.value)){data=null;detailGeneration++;choices.replaceChildren();renderScreen(null);status.textContent='Escolha uma data válida para consultar os jogos.';return;}
    if(data&&(data.competition!==competition.value||data.date!==date.value)){data=null;choices.replaceChildren();renderScreen(null);}
    const request=++generation;detailGeneration++;loading=true;refresh.disabled=true;status.textContent='Consultando os jogos da fonte…';
    try{const next=await fetchTVSchedule({competition:competition.value,date:date.value,force});if(destroyed||request!==generation)return;data=next;lastRefresh=Number(now());status.textContent=`${next.stale?'Última cópia guardada':next.available?'Consulta da ESPN':'Consulta indisponível'}${next.fetchedAt?` · ${when(next.fetchedAt)} (Lisboa)`:''}. ${next.message||`${next.games.length} jogo${next.games.length===1?'':'s'} informado${next.games.length===1?'':'s'} na data.`}`;renderGames({force});}
    catch{if(request===generation){data=null;choices.replaceChildren();renderScreen(null);status.textContent='Não foi possível consultar esta seleção. A próxima consulta será automática.';}}
    finally{if(request===generation){loading=false;refresh.disabled=false;if(!shown)renderScreen(null);}}
  }
  function setTheater(enabled){theaterMode=enabled;root.classList.toggle('live-tv--theater',enabled);theater.textContent=enabled?'Voltar ao site':'Abrir modo TV';hide.hidden=!enabled;if(!enabled)setControlsHidden(false);if(enabled)theater.focus?.();}
  function setControlsHidden(enabled){controlsHidden=enabled;root.classList.toggle('live-tv--controls-hidden',enabled);reveal.hidden=!enabled;}
  function tvURL(){const url=new URL(view.location?.href||'https://catimbafutebol.com.br/');for(const key of ['transmissao','cena','imagem','noticia'])url.searchParams.delete(key);url.searchParams.set('tv','1');url.searchParams.set('tv_campeonato',competition.value);url.searchParams.set('tv_data',date.value);if(chosen)url.searchParams.set('tv_jogo',chosen);else url.searchParams.delete('tv_jogo');if(region.value)url.searchParams.set('tv_regiao',region.value);else url.searchParams.delete('tv_regiao');url.hash=container.id?`#${container.id}`:'';return url.href;}
  competition.addEventListener('change',()=>{chosen='';void refreshData();});date.addEventListener('change',()=>{chosen='';void refreshData();});for(const field of [region,phase])field.addEventListener('change',()=>renderGames());refresh.addEventListener('click',()=>{if(!loading)void refreshData({force:true});});
  lastDate.addEventListener('click',()=>{if(validTVDate(lastDate.dataset.date)){date.value=lastDate.dataset.date;chosen='';void refreshData();}});
  theater.addEventListener('click',()=>setTheater(!theaterMode));hide.addEventListener('click',()=>setControlsHidden(true));reveal.addEventListener('click',()=>setControlsHidden(false));copy.addEventListener('click',async()=>{try{await view.navigator.clipboard.writeText(tvURL());feedback.textContent='Link da TV copiado. Abra em outra aba para compartilhar na transmissão.';}catch{feedback.textContent='Não foi possível copiar o link automaticamente.';}});
  const onKey=event=>{if(event.key==='Escape'&&theaterMode){if(controlsHidden)setControlsHidden(false);else setTheater(false);}};
  const onVisible=()=>{if(!(theaterMode||(!document.hidden&&!container.closest?.('[hidden]'))))return;const time=Number(now());if(loading){if(shown?.state==='in'&&time-lastDetail>=15000)void showMatch(shown,{force:true});return;}if(time-lastRefresh>=60000)void refreshData({force:true});else if(shown?.state==='in'&&time-lastDetail>=15000)void showMatch(shown,{force:true});};
  document.addEventListener('keydown',onKey);document.addEventListener('visibilitychange',onVisible);
  const timer=setInterval(onVisible,15_000);renderScreen(null);if(initial.get('tv')==='1')setTheater(true);void refreshData();
  return {refresh:()=>refreshData({force:true}),destroy(){destroyed=true;generation++;detailGeneration++;pitchView?.destroy();clearInterval(timer);document.removeEventListener('keydown',onKey);document.removeEventListener('visibilitychange',onVisible);root.remove();}};
}
