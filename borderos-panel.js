import {fetchOfficialDocuments} from './official-match-documents.js?v=20261130-todas-series';
import {fetchPublicMatchReports} from './public-match-reports.js?v=20261130-borderos';
import {fetchUEFAReports} from './uefa-match-reports.js?v=20261130-borderos-global';
import {NEWS_CLUBS,findNewsClub} from './news-clubs.js?v=20261130-todas-series';
import {getOfficialFootballLinks,officialBrazilSeriesUrl} from './official-football-sources.js?v=20261130-brasil';
import {COMPETITION_BY_ID} from './competition-config.js?v=20261130-todas-series';
import {REGIONS,STATE_REGIONS,STATE_NAMES} from './football-regions.js?v=20261130-regioes';
const idOf=value=>({'serie-b':'brasileirao-b','serie-c':'brasileirao-c','serie-d':'brasileirao-d'}[value]||value);
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}),number=new Intl.NumberFormat('pt-BR');
/** The whole identified catalogue stays selectable, including clubs without collected reports. */
export async function mountOfficialBorderos(container){
 const doc=container.ownerDocument,make=(tag,text,className)=>{const el=doc.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
 const root=make('section',undefined,'borderos-panel'),title=make('h3','Público, renda e relatórios oficiais'),intro=make('p',`Consulte os ${NEWS_CLUBS.length} clubes brasileiros cadastrados ou os participantes da Champions. Cada documento indica a fonte e a edição.`,'muted'),controls=make('div',undefined,'borderos-panel__controls'),status=make('p','Carregando documentos públicos…','muted'),list=make('div',undefined,'borderos-panel__list'),sources=make('div',undefined,'borderos-panel__sources'),more=make('button','Mostrar mais documentos');status.setAttribute('role','status');more.type='button';more.hidden=true;
 const filters={},filterLabels={};
 for(const [key,label] of [['scope','Escopo dos documentos'],['season','Temporada dos documentos'],['region','Região do clube'],['uf','Estado do clube'],['competition','Campeonato'],['club','Clube']]){const wrapper=make('label',label),select=make('select');select.setAttribute('aria-label',label);wrapper.append(select);controls.append(wrapper);filters[key]=select;filterLabels[key]=wrapper;}
 const refresh=make('button','Atualizar documentos');refresh.type='button';controls.append(refresh);root.append(title,intro,controls,status,sources,list,more);container.replaceChildren(root);
 let items=[],uefaClubs=[],loading=false,limit=40;
 function options(select,rows,first){const selected=select.value;select.replaceChildren();for(const [value,label] of [...(first===null?[]:[['',first]]),...rows]){const option=make('option',label);option.value=value;select.append(option);}if(rows.some(([value])=>value===selected))select.value=selected;}
 options(filters.scope,[['brasil','Brasil · todos os clubes cadastrados'],['champions','UEFA Champions League']],null);options(filters.region,Object.entries(REGIONS),'Todo o Brasil');
 const isUEFA=()=>filters.scope.value==='champions';
 const catalog=()=>isUEFA()?uefaClubs.filter(club=>club.season===filters.season.value):NEWS_CLUBS;
 const geographicClub=club=>isUEFA()||(!filters.region.value||club.region===filters.region.value)&&(!filters.uf.value||club.uf===filters.uf.value);
 function sync(){
  limit=40;filters.region.disabled=isUEFA();filters.uf.disabled=isUEFA();filterLabels.region.hidden=isUEFA();filterLabels.uf.hidden=isUEFA();
  options(filters.season,isUEFA()?[['2026','2026/27'],['2025','2025/26']]:[['2026','2026'],['2027','2027'],['2025','2025']],null);
  options(filters.uf,Object.entries(STATE_NAMES).filter(([uf])=>!filters.region.value||STATE_REGIONS[uf]===filters.region.value).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')),'Todos os estados');
  const scoped=catalog().filter(geographicClub),competitions=isUEFA()?['champions-league']:[...new Set(scoped.flatMap(club=>club.memberships.map(row=>row.competition)))];
  options(filters.competition,competitions.map(id=>[id,COMPETITION_BY_ID[id]?.label||id]).sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')),'Todos os campeonatos');
  const clubs=scoped.filter(club=>isUEFA()||!filters.competition.value||club.memberships.some(row=>row.competition===filters.competition.value)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  options(filters.club,clubs.map(club=>[club.id,`${club.name} · ${isUEFA()?club.countryName:club.uf}`]),`Todos os clubes (${clubs.length})`);render();
 }
 function clubFor(name,uf){return findNewsClub(name,{uf})?.id||null;}
 function selectedRows(){return items.filter(row=>{
  if((row.sourceName==='UEFA')!==isUEFA()||row.season!==filters.season.value||filters.competition.value&&idOf(row.competition)!==filters.competition.value)return false;
  if(isUEFA())return !filters.club.value||`uefa-${row.homeId}`===filters.club.value||`uefa-${row.awayId}`===filters.club.value;
  if(filters.club.value)return clubFor(row.home,row.homeUF)===filters.club.value||clubFor(row.away,row.awayUF)===filters.club.value;
  return (!filters.region.value||STATE_REGIONS[row.homeUF]===filters.region.value||STATE_REGIONS[row.awayUF]===filters.region.value)&&(!filters.uf.value||row.homeUF===filters.uf.value||row.awayUF===filters.uf.value);
 });}
 function sourceLinks(){
  sources.replaceChildren();const club=catalog().find(row=>row.id===filters.club.value),links=[];
  if(isUEFA()){links.push({label:'UEFA · calendário e relatórios oficiais',url:'https://www.uefa.com/uefachampionsleague/fixtures-results/'});if(club)links.push({label:'UEFA · catálogo de participantes',url:club.sourceUrl});}
  else if(club){
   links.push(...getOfficialFootballLinks({uf:club.uf,season:filters.season.value}));
   for(const membership of club.memberships){if(filters.competition.value&&membership.competition!==filters.competition.value)continue;const url=officialBrazilSeriesUrl(membership.competition,filters.season.value);if(url)links.push({label:`CBF · ${COMPETITION_BY_ID[membership.competition]?.label||membership.competition} ${filters.season.value}`,url});}
   if(club.aliases.some(name=>/^(sport|sport recife|sport club do recife)$/i.test(name)))links.push({label:'Sport · relatórios oficiais de jogos',url:'https://sportrecife.com.br/portal-transparencia/relatorio-jogos/'});
  }else if(filters.uf.value)links.push(...getOfficialFootballLinks({uf:filters.uf.value,season:filters.season.value}));
  if(links.length){sources.append(make('p',club?`Fontes para ${club.name}:`:'Fontes para esta seleção:'));const seen=new Set();for(const item of links){if(seen.has(item.url))continue;seen.add(item.url);const anchor=make('a',item.label);anchor.href=item.url;anchor.target='_blank';anchor.rel='noopener noreferrer';sources.append(anchor);}}
 }
 function render(){
  const selected=selectedRows();list.replaceChildren();sourceLinks();
  const withAttendance=selected.filter(row=>row.totalAttendance!==null).length,withRevenue=selected.filter(row=>row.grossRevenueBRL!==null).length;
  status.textContent=`${selected.length} documento${selected.length===1?'':'s'} nesta edição · ${withAttendance} com público · ${withRevenue} com renda publicada/transcrita.${selected.length>limit?` Exibindo ${limit}.`:''}`;more.hidden=selected.length<=limit;
  if(!selected.length){list.append(make('p','Ainda não há documento desta seleção na cópia do Catimba. Consulte as fontes oficiais acima; a ausência nesta consulta não significa que o documento não exista.','muted'));return;}
  for(const row of selected.slice(0,limit)){
   const uefa=row.sourceName==='UEFA',card=make('article',undefined,'borderos-panel__card'),name=COMPETITION_BY_ID[idOf(row.competition)]?.label||row.competition;
   card.append(make('h4',`${row.home} × ${row.away}`),make('p',`${row.matchDate.split('-').reverse().join('/')} · ${row.editionName||`${name} ${row.season}`}`,'muted'));
   const details=make('dl',undefined,'borderos-panel__numbers');
   for(const [label,value] of [['Público total',row.totalAttendance===null?'Não transcrito':number.format(row.totalAttendance)],['Público pagante',row.paidAttendance===null?uefa?'Não publicado pela UEFA':'Não informado':number.format(row.paidAttendance)],['Renda bruta',row.grossRevenueBRL===null?uefa?'Não publicada pela UEFA':'Não transcrita':currency.format(row.grossRevenueBRL)]]){const group=make('div');group.append(make('dt',label),make('dd',value));details.append(group);}card.append(details);
   const links=make('p',undefined,'borderos-panel__links');
   for(const [label,url] of [[uefa?'Abrir relatório UEFA (PDF)':'Abrir borderô / relatório oficial',row.documentUrl],[`Fonte: ${row.sourceName} · partida/documentos`,row.sourceUrl]]){if(!url)continue;const link=make('a',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';links.append(link);}card.append(links);
   if(row.evidencePage)card.append(make('small',`Valores conferidos na página ${row.evidencePage}. ${row.evidenceNote||''}`));else if(uefa)card.append(make('small',row.evidenceNote));list.append(card);
  }
 }
 async function load(force=false){
  if(loading)return;loading=true;refresh.disabled=true;status.textContent='Consultando documentos públicos…';
  try{
   const results=await Promise.allSettled([fetchOfficialDocuments({force}),fetchPublicMatchReports({force}),fetchUEFAReports({force})]);
   const records=results.filter(result=>result.status==='fulfilled').flatMap(result=>result.value.items||[]),byMatch=new Map();uefaClubs=results[2].status==='fulfilled'?results[2].value.clubs||[]:[];
   for(const row of records){const key=[idOf(row.competition),row.season,row.matchDate,clubFor(row.home,row.homeUF)||row.home,clubFor(row.away,row.awayUF)||row.away,row.homeUF,row.awayUF].join(':');const old=byMatch.get(key);if(!old||row.financialStatus==='verified-official-pdf')byMatch.set(key,row);}
   items=[...byMatch.values()].sort((a,b)=>b.matchDate.localeCompare(a.matchDate)||a.home.localeCompare(b.home,'pt-BR'));sync();
  }catch{status.textContent='Não foi possível consultar os documentos agora.';}finally{loading=false;refresh.disabled=false;}
 }
 filters.scope.addEventListener('change',()=>{filters.season.value='';filters.region.value='';filters.uf.value='';filters.competition.value='';filters.club.value='';sync();});filters.season.addEventListener('change',sync);filters.region.addEventListener('change',()=>{filters.uf.value='';filters.club.value='';sync();});filters.uf.addEventListener('change',()=>{filters.club.value='';sync();});filters.competition.addEventListener('change',()=>{filters.club.value='';sync();});filters.club.addEventListener('change',()=>{limit=40;render();});refresh.addEventListener('click',()=>load(true));more.addEventListener('click',()=>{limit+=40;render();});
 function selectClub(clubId,{season='2026',competition=''}={}){
  const club=NEWS_CLUBS.find(row=>row.id===clubId);if(!club)return false;
  filters.scope.value='brasil';filters.season.value=['2025','2026','2027'].includes(String(season))?String(season):'2026';filters.region.value='';filters.uf.value=club.uf;filters.competition.value=club.memberships.some(row=>row.competition===competition)?competition:'';filters.club.value=club.id;sync();root.scrollIntoView?.({behavior:'smooth',block:'start'});return true;
 }
 const onClub=event=>selectClub(event.detail?.clubId,event.detail||{});doc.addEventListener('catimba:borderos-club',onClub);
 await load();return {refresh:()=>load(true),selectClub,destroy(){doc.removeEventListener?.('catimba:borderos-club',onClub);root.remove?.();}};
}
