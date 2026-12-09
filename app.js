import { mountPitch } from './campinho.js';
import { mountMatchPitches } from './match-pitches.js?v=d1207';
import { finalLineups } from './lineups.js';
import { mountTitlePicks } from './title-picks.js?v=20261201-navegacao-1';
import { fetchMatchResults,canonicalTeamKey } from './match-results.js?v=d1207';
import { automaticScore,scorePredictions } from './prediction-scoring.js?v=20261128-automatico';
import { startAutoRefresh } from './auto-refresh.js?v=20261128-transmissao';
import { projectZones } from './standings-zones.js?v=20261128-tabela';
import { projectStandings } from './standings-projection.js?v=20261128-tabela';
import { enhanceScoreInput } from './score-input.js?v=20261128-digitacao';
import { readSavedSources,recoverMissing,buildHistoryRows } from './history-data.js?v=20261130-seguro';
import { createPredictionStorage } from './prediction-storage.js?v=20261130-seguro';
import { mountSavedHistory } from './saved-history.js?v=20261130-seguro';
import { fetchLiveMatch } from './live-match-data.js?v=d1209';
import { mountLiveMatch } from './live-match.js?v=20261128-transmissao';
import { mountBroadcastMode } from './broadcast.js?v=20261203-resenha-1';
import { mountXGallery } from './x-gallery.js?v=20261201-tabelas-1';
import { officialXPosts } from './x-posts.js?v=20261128-torcida';
import { mountCentralNavigation } from './central-navigation.js?v=d1207';
import { fetchChampionshipStandings,renderChampionshipStandings } from './championship-standings.js?v=d1207';
import { mountMatchExplorer } from './match-explorer.js?v=d1209';
import { fetchCompetitionCalendar } from './competition-calendar.js?v=d1207';
import { COMPETITIONS,COMPETITION_BY_ID,competitionSeasonLabel,competitionParticipantDisplay } from './competition-config.js?v=d1207';
import { brazilChampion,confirmedBrazilDestinations } from './brazil-honours.js?v=20261130-mundo';
import { createClubNewsButton } from './club-news-link.js?v=20261201-dominio-1';
import { mountLiveTV } from './live-tv.js?v=d1209';
import { tvBrazilDate } from './live-tv-data.js?v=d1209';
import { mountTableMatchday } from './table-matchday.js?v=d1209';
import { getOfficialFootballLinks } from './official-football-sources.js?v=20261130-todas-series';
import { mountChronicles } from './chronicles.js?v=20261130-todas-series';
import { REGIONS as BRAZIL_REGIONS,STATE_NAMES,STATE_REGIONS,resolveTeamRegion,resolveTeamUF,resolveTeamCity,knownFootballCities,loadOfficialTeamRegions } from './football-regions.js?v=20261130-regioes';
import { getNewsClub,findNewsClub } from './news-clubs.js?v=20261201-dominio-1';
import {getNewsRoute,navigateArea} from './news-routing.js?v=20261201-navegacao-1';
import {renderPredictionComparison} from './prediction-comparison.js?v=20261202-palpites-1';
import {mountOfficialBorderos} from './borderos-panel.js?v=d1207';
import {createStandingDetails,captureStandingDetails,restoreStandingDetails} from './standings-details.js?v=20261201-tabelas-1';

const $ = id => document.getElementById(id);
const KEY = 'catimba:v2';
const CBF_SOURCE = 'https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/campeonato-brasileiro-serie-a/cbf-publica-tabela-detalhada-das-duas-rodadas-finais-do-brasileirao';
const PALMEIRAS_SOURCE = 'https://palmeiras.com.br/jogo/?idjogo=5307';
const COPA_SOURCE = 'https://www.cbf.com.br/futebol-brasileiro/noticias/copa-brasil/copa-brasil-masculino/gremio-e-palmeiras-decidem-copa-do-brasil-2026-no-dia-6-de-dezembro-as-16-h';
const names = {brasileirao:'Brasileirão Série A',libertadores:'Libertadores','copa-brasil':'Copa do Brasil',carioca:'Campeonato Carioca',paulista:'Campeonato Paulista'};
const leagues = {brasileirao:'bra.1',libertadores:'conmebol.libertadores','copa-brasil':'bra.copa_do_brazil',carioca:'bra.camp.carioca',paulista:'bra.camp.paulista'};
const cbfMatch = (ref, round, home, away, stadium, kickoff) => ({id:`brasileirao:2026:cbf:${ref}`,competition:'brasileirao',season:'2026',round:String(round),home,away,stadium,kickoff});
const fixtures = [
  cbfMatch(370,37,'Chapecoense','Palmeiras','Arena Condá','2026-11-24T18:00:00-03:00'),
  cbfMatch(363,37,'São Paulo','Remo','Morumbis','2026-11-26T20:00:00-03:00'),
  cbfMatch(361,37,'Fluminense','Cruzeiro','Maracanã','2026-11-27T20:00:00-03:00'),
  cbfMatch(362,37,'Botafogo','Bahia','Nilton Santos','2026-11-28T21:00:00-03:00'),
  cbfMatch(368,37,'Coritiba','Flamengo','Couto Pereira','2026-11-29T16:00:00-03:00'),
  cbfMatch(369,37,'Vitória','Santos','Barradão','2026-11-29T16:00:00-03:00'),
  cbfMatch(364,37,'Corinthians','Grêmio','Neo Química Arena','2026-11-29T18:30:00-03:00'),
  cbfMatch(365,37,'Mirassol','Athletico-PR','José Maria de Campos Maia','2026-11-29T18:30:00-03:00'),
  cbfMatch(367,37,'Internacional','Red Bull Bragantino','Beira-Rio','2026-11-29T18:30:00-03:00'),
  cbfMatch(366,37,'Atlético-MG','Vasco da Gama','Arena MRV','2026-11-29T19:30:00-03:00'),
  ...[
    ['Flamengo','Chapecoense','Maracanã'],
    ['Vasco da Gama','Vitória','São Januário'],
    ['Santos','Botafogo','Vila Belmiro'],
    ['Palmeiras','Coritiba','Nubank Parque'],
    ['Red Bull Bragantino','Fluminense','Cícero de Souza Marques'],
    ['Cruzeiro','Internacional','Mineirão'],
    ['Grêmio','Mirassol','Arena do Grêmio'],
    ['Athletico-PR','São Paulo','Arena da Baixada'],
    ['Bahia','Atlético-MG','Arena Fonte Nova'],
    ['Remo','Corinthians','Mangueirão']
  ].map(([home,away,stadium],i)=>cbfMatch(371+i,38,home,away,stadium,'2026-12-02T21:30:00-03:00')),
  {id:'libertadores:2026:final:palmeiras-estudiantes',eventId:'401912519',competition:'libertadores',season:'2026',round:'final',home:'Palmeiras',away:'Estudiantes',stadium:'Centenário, Montevidéu',kickoff:'2026-11-28T17:00:00-03:00'},
  {id:'copa-brasil:2026:final:gremio-palmeiras',competition:'copa-brasil',season:'2026',round:'final',home:'Grêmio',away:'Palmeiras',stadium:'Arena Mané Garrincha, Brasília',kickoff:'2026-12-06T16:00:00-03:00'}
];
const brazilTeams2026=[...new Set(fixtures.filter(game=>game.competition==='brasileirao'&&game.round==='38').flatMap(game=>[game.home,game.away]))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
const fixedFixtureIds=new Set(fixtures.map(game=>game.id));
const blankState = () => ({version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null});
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validScore = value => value === null || (Number.isInteger(value) && value >= 0 && value <= 99);
const validPair = value => Array.isArray(value) && value.length === 2 && value.every(validScore);
const completePair = value => validPair(value) && value.every(Number.isInteger);
const normal = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
function validateState(value) {
  if (!isRecord(value) || value.version !== 2 || !Array.isArray(value.participants) || !value.participants.length || value.participants.length > 100) return false;
  const ids = new Set(), participantNames = new Set();
  for (const p of value.participants) {
    if (!isRecord(p) || typeof p.id !== 'string' || !/^[a-zA-Z0-9:-]{1,100}$/.test(p.id) || ['constructor','prototype','__proto__'].includes(p.id) || ids.has(p.id) || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 40 || participantNames.has(normal(p.name))) return false;
    ids.add(p.id); participantNames.add(normal(p.name));
  }
  if (!['carlinhos','tiba'].every(id=>ids.has(id))) return false;
  for (const k of ['predictions','results','champions','lineups','legacy']) if (!isRecord(value[k])) return false;
  for (const picks of Object.values(value.predictions)) if (!isRecord(picks) || Object.entries(picks).some(([id,pair])=>!ids.has(id)||!validPair(pair))) return false;
  if (Object.values(value.results).some(pair=>!validPair(pair))) return false;
  if (Object.entries(value.champions).some(([id,team])=>!ids.has(id)||!['','Palmeiras','Estudiantes'].includes(team))) return false;
  if(value.tournamentChampions!==undefined) {
    if(!isRecord(value.tournamentChampions))return false;
    for(const [competition,picks] of Object.entries(value.tournamentChampions)) {
      if(!/^(brasileirao|libertadores|copa-brasil):202[67]$/.test(competition)||!isRecord(picks))return false;
      for(const [id,team] of Object.entries(picks)) {
        if(!ids.has(id)||typeof team!=='string'||team.length>80)return false;
        if(competition==='brasileirao:2026'&&!['',...brazilTeams2026].includes(team))return false;
        if(competition==='copa-brasil:2026'&&!['','Grêmio','Palmeiras'].includes(team))return false;
      }
    }
  }
  for (const [id,lineup] of Object.entries(value.lineups)) if (!ids.has(id)||!isRecord(lineup)||typeof lineup.teamName!=='string'||lineup.teamName.length>100||!Array.isArray(lineup.players)||lineup.players.length!==11||lineup.players.some(name=>typeof name!=='string'||name.length>100)) return false;
  if(value.teamLineups!==undefined) {
    if(!isRecord(value.teamLineups))return false;
    for(const [id,teams] of Object.entries(value.teamLineups)) {
      if(!ids.has(id)||!isRecord(teams))return false;
      for(const [team,lineup] of Object.entries(teams)) {
        if(!['Palmeiras','Estudiantes'].includes(team)||!isRecord(lineup)||typeof lineup.formation!=='string'||lineup.formation.length>50||!Array.isArray(lineup.players)||lineup.players.length!==11)return false;
        if(lineup.players.some(player=>!isRecord(player)||typeof player.name!=='string'||!player.name.trim()||player.name.length>100||typeof player.position!=='string'||player.position.length>100||!Number.isInteger(player.row)||player.row<0||player.row>3))return false;
        for(const player of lineup.players) {
          const hasX=Object.hasOwn(player,'x'),hasY=Object.hasOwn(player,'y');
          if(hasX!==hasY)return false;
          if(hasX&&(!Number.isFinite(player.x)||!Number.isFinite(player.y)||player.x<0||player.x>100||player.y<0||player.y>100))return false;
        }
        if(new Set(lineup.players.map(player=>normal(player.name))).size!==11)return false;
      }
    }
  }
  return true;
}
function recoverWarning(message) { $('storage-notice').hidden=false; $('storage-notice').textContent=message; }
function migrateLegacy(old) {
  const migrated=blankState();
  migrated.legacy=old;
  for (const [key,id] of [['37-1','brasileirao:2026:cbf:363'],['37-0','legacy:37-0']]) {
    const values=old[key];
    if (!Array.isArray(values)) continue;
    migrated.predictions[id]={};
    ['carlinhos','tiba'].forEach((name,i)=>{ const pair=values.slice(i*2,i*2+2); if(validPair(pair)) migrated.predictions[id][name]=pair; });
    const result=values.slice(4,6); if(validPair(result)) migrated.results[id]=result;
  }
  return migrated;
}
function loadState() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const parsed=JSON.parse(saved);
      if (!validateState(parsed)) throw new Error('Formato do histórico inválido');
      parsed.teamLineups??={};
      parsed.tournamentChampions??={};
      return parsed;
    }
    const old=JSON.parse(localStorage.getItem('catimba') || '{}');
    return isRecord(old)?migrateLegacy(old):blankState();
  } catch {
    try { const raw=localStorage.getItem(KEY)||localStorage.getItem('catimba'); if(raw) localStorage.setItem(`catimba:recovery:${Date.now()}`,raw); } catch {}
    recoverWarning('Não foi possível ler o histórico anterior. Uma cópia de recuperação foi preservada quando possível. Você pode restaurar um arquivo exportado.');
    return blankState();
  }
}
let state=loadState();
let historySources=[],historyWarnings=[];
function loadSavedHistory({recover=true}={}) {
  try {
    const loaded=readSavedSources(localStorage);
    historySources=loaded.sources;historyWarnings=loaded.warnings;
    if(!recover)return;
    const recovered=recoverMissing(state,historySources);
    if(!recovered.changed)return;
    if(!validateState(recovered.state)){historyWarnings.push('Há registros anteriores que continuam disponíveis no histórico para conferência.');return;}
    const previous=JSON.stringify(state),candidate=recovered.state;
    try {
      localStorage.setItem(`catimba:before-recovery:${Date.now()}`,previous);
      candidate.updatedAt=new Date().toISOString();
      localStorage.setItem(KEY,JSON.stringify(candidate));
      state=candidate;
      $('history-recovery-status').textContent=recovered.recoveredCount?`${recovered.recoveredCount} registro${recovered.recoveredCount===1?' anterior voltou':'s anteriores voltaram'} ao preenchimento. A versão anterior ficou guardada neste navegador.`:'Histórico anterior conferido. Uma cópia da versão anterior ficou guardada neste navegador.';
    } catch {historyWarnings.push('Os registros anteriores aparecem no quadro abaixo, mas não foi possível salvar a recuperação no navegador.');}
  } catch {historyWarnings.push('Não foi possível consultar todas as cópias locais agora.');}
}
loadSavedHistory();
let localPredictionStorage=null,predictionIndexedDB=null,lastReplicaSavedAt='';
try{localPredictionStorage=localStorage;predictionIndexedDB=globalThis.indexedDB;}catch{}
const predictionStorage=createPredictionStorage({storage:localPredictionStorage||{getItem(){throw Error('Storage indisponível');}},indexedDB:predictionIndexedDB,validate:validateState,onStatus:event=>{
  if(event.kind==='redundant'&&event.savedAt===state.updatedAt){lastReplicaSavedAt=event.ok?event.savedAt:'';renderSaveSummary();}
}});
let titlePicksView=null,officialResults={},latestStandingsTables=[];
let resultsRequest=0;
let autoRefreshController=null,officialViewsPending=false;
let liveMatchView=null,liveMatchRefresh=null,pendingLiveMatch=null;
let centralNavigation=null,broadcastController=null,matchExplorer=null,calendarRequest=0,archiveWasOpen=false;
let siteSection='tables',siteNavigation=null,selectedClubContext=null;
let tableMatchdayController=null;
const initialClubRoute=getNewsRoute(document.defaultView||window);
setSelectedClubContext({clubId:initialClubRoute.clubId,competition:initialClubRoute.clubCompetition});
function applyLiveMatch(data) {
  if(document.activeElement?.classList.contains('catimba-score-input')){pendingLiveMatch=data;return;}
  pendingLiveMatch=null;liveMatchView?.update(data);
  const summary=$('final-archive-summary');
  if(summary)summary.textContent=data.completed?'Final encerrada · Libertadores 2026 · ver detalhes':'Final da Libertadores · ver detalhes';
  centralNavigation?.setFinalStatus(data.completed?'Final encerrada':'Final da Libertadores');
}
async function refreshLiveMatch(options={}) {
  const fixture=fixtures.find(game=>game.eventId==='401912519');
  liveMatchView?.setLoading(true);
  try{applyLiveMatch(await fetchLiveMatch(fixture,options));}
  catch{applyLiveMatch({fixtureId:fixture.id,state:'unavailable',home:{name:fixture.home,score:null},away:{name:fixture.away,score:null},stats:[],error:'Não foi possível consultar as estatísticas agora. Haverá nova tentativa automática.',sourceUrl:'https://www.espn.com.br/futebol/partida/_/jogoId/401912519',fetchedAt:null,stale:true});}
  finally{liveMatchView?.setLoading(false);}
}
const scoreControls=new WeakMap();
/* Shared-picks hooks: isolated presentation policy; no SDK, save or state-v2 setter. */
let publicSharedOnly=document.body?.getAttribute?.('data-picks-mode')==='shared';
let sharedVisibleGamesFingerprint='';
let sharedPolicy=null,sharedPolicyEpoch=0,sharedSelectionRevision=0,sharedSelectionFingerprint='',sharedDerivedFingerprint='',sharedModeWasActive=false,sharedAuthoringUnsupported=false;
const sharedSelectionListeners=new Set(),sharedComposing=new Set(),sharedReadouts=new WeakMap(),sharedRowNotes=new WeakMap();
const sharedPeople=Object.freeze([{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}]);
const cloneShared=value=>JSON.parse(JSON.stringify(value));
function canonicalSharedFixtures(){
  const seen=new Set();return fixtures.filter(game=>{
    if(game.archived||typeof game.id!=='string'||game.id.length>200||game.id.startsWith('legacy:')||!game.id.startsWith(`${game.competition}:${game.season}:`)||seen.has(game.id))return false;
    seen.add(game.id);return true;
  }).map(game=>Object.fromEntries(['id','competition','season','round','home','away','stadium','kickoff','eventId','sourceUrl'].filter(key=>game[key]!==undefined).map(key=>[key,game[key]])));
}
function sharedSelection(){
  const competition=$('competition').value,season=$('season').value,round=$('round').value;
  const selected=canonicalSharedFixtures().filter(game=>game.competition===competition&&game.season===season&&game.round===round);
  return {revision:sharedSelectionRevision,competition,season,round,matchIds:selected.map(game=>game.id),fixtures:selected};
}
function notifySharedSelection(){
  const value=sharedSelection(),fingerprint=JSON.stringify([value.competition,value.season,value.round,value.matchIds,canonicalSharedFixtures().map(game=>[game.id,game.competition,game.season,game.round])]);
  if(fingerprint===sharedSelectionFingerprint)return;
  sharedSelectionFingerprint=fingerprint;sharedSelectionRevision++;
  for(const listener of [...sharedSelectionListeners]){try{listener(sharedSelection());}catch{}}
}
function sharedEditToken(){return `${sharedPolicyEpoch}/${sharedSelectionRevision}/${sharedPolicy?.view.contextId||''}/${sharedPolicy?.view.status||'local'}/${sharedPolicy?.view.participantId||''}`;}
function predictionParticipants(){return sharedPolicy||publicSharedOnly?sharedPeople:state.participants;}
function confirmedPredictionSource(){return sharedPolicy?sharedPolicy.view.confirmedPredictions:publicSharedOnly?{}:state.predictions;}
function publicAuthoringActive(){return Boolean(publicSharedOnly&&sharedPolicy?.view.status==='verified'&&sharedPolicy.view.canEdit&&sharedPeople.some(person=>person.id===sharedPolicy.view.participantId));}
function hasPublicPrediction(game,participantId){return completePair(confirmedPredictionSource()[game.id]?.[participantId]);}
function publicVisibleFixtures(all=currentFixtures()){return !publicSharedOnly?all:all.filter(game=>supportedSharedGame(game)&&(publicAuthoringActive()||sharedPeople.some(person=>hasPublicPrediction(game,person.id))));}
function publicGamesFingerprint(){return JSON.stringify(publicVisibleFixtures().map(game=>game.id));}
function publicConfirmedCount(participantId,{season='2026',round}={}){return canonicalSharedFixtures().filter(game=>game.competition==='brasileirao'&&String(game.season)===String(season)&&(!round||String(game.round)===String(round))&&hasPublicPrediction(game,participantId)).length;}
function supportedSharedGame(game){return Boolean(game&&!game.archived&&game.competition==='brasileirao'&&game.season==='2026'&&/^brasileirao:2026:(?:cbf|espn):\d+$/.test(game.id)&&sharedPolicy?.fixtureIds.has(game.id));}
function sharedCanEdit(participantId,matchId,token=sharedEditToken()){
  const policy=sharedPolicy,game=fixtures.find(value=>value.id===matchId),selection=sharedSelection();
  if(!policy||token!==sharedEditToken()||policy.view.status!=='verified'||!policy.view.canEdit||policy.view.participantId!==participantId||!supportedSharedGame(game)||!selection.matchIds.includes(matchId)||typeof policy.canEdit!=='function'||typeof policy.onDraft!=='function')return false;
  try{const allowed=policy.canEdit({participantId,matchId,contextId:policy.view.contextId,selection})===true;return allowed&&sharedPolicy===policy&&token===sharedEditToken()&&policy.view.status==='verified'&&policy.view.canEdit&&policy.view.participantId===participantId;}catch{return false;}
}
function displayedPredictionPair(gameId,participantId){
  if(!sharedPolicy)return publicSharedOnly?[null,null]:state.predictions[gameId]?.[participantId]||[null,null];
  const view=sharedPolicy.view,own=view.status==='verified'&&view.participantId===participantId&&view.ownDrafts.has(gameId);
  return own?view.ownDrafts.get(gameId):view.confirmedPredictions[gameId]?.[participantId]||[null,null];
}
function writePredictionScore(participantId,matchId,index,value,token){
  if(token!==sharedEditToken()||![0,1].includes(index)||!validScore(value))return false;
  const game=fixtures.find(item=>item.id===matchId);if(!game||!sharedSelection().matchIds.includes(matchId))return false;
  if(sharedPolicy){
    if(!sharedCanEdit(participantId,matchId,token))return false;
    const policy=sharedPolicy,score=[...displayedPredictionPair(matchId,participantId)];score[index]=value;
    let result;try{result=policy.onDraft({participantId,matchId,score,contextId:policy.view.contextId,selection:sharedSelection()});}catch{return false;}
    if(result&&typeof result.then==='function'){void result.catch?.(()=>{});return false;}
    return sharedPolicy===policy&&token===sharedEditToken()&&(result===true||result?.ok===true);
  }
  if(publicSharedOnly||!state.participants.some(person=>person.id===participantId))return false;
  state.predictions[matchId]??={};state.predictions[matchId][participantId]??=[null,null];state.predictions[matchId][participantId][index]=value;return persist();
}
function bindGameScoreControl(input,game,participant){
  const token=sharedEditToken();
  const control=enhanceScoreInput(input,{onValue:value=>{
    const local=!publicSharedOnly&&!sharedPolicy&&token===sharedEditToken();
    if(!writePredictionScore(participant.id,game.id,Number(input.dataset.scoreIndex),value,token)&&!local){patchSharedPredictionInputs({forceInput:input});return;}
    if(!sharedPolicy)titlePicksView?.setScore(participant.id,game.id,Number(input.dataset.scoreIndex),value);
  },onCommit:()=>{patchSharedPredictionInputs();refreshScorePreviews();},onNext:()=>{if(!sharedPolicy||sharedCanEdit(participant.id,game.id,token))nextGameScore(input);}});
  scoreControls.set(input,control);input.dataset.sharedEditToken=token;return control;
}
function sharedModeNotice(){
  let notice=$('shared-picks-app-mode');
  if(!notice){notice=element('p',undefined,'muted');notice.id='shared-picks-app-mode';notice.setAttribute('role','status');$('games').parentNode.insertBefore(notice,$('games'));}
  notice.hidden=publicSharedOnly||!sharedPolicy;
  if(sharedPolicy&&!publicSharedOnly)notice.textContent=sharedSelection().competition==='brasileirao'&&sharedSelection().season==='2026'?'Modo compartilhado: edite somente seus rascunhos. Tabelas e ranking usam apenas palpites confirmados da sala. Histórico, campeões, convidados, exportações e campinhos continuam locais.':'Compartilhamento disponível somente no Brasileirão 2026. Para editar outras competições, volte explicitamente ao modo local.';
  const help=$('predictions-section')?.querySelector('.entry-help');
  if(help){if(help.dataset.localText===undefined)help.dataset.localText=help.textContent;help.hidden=publicSharedOnly&&!publicAuthoringActive();help.textContent=publicSharedOnly?'Edite seus placares e use “Salvar meus palpites” para publicar.':sharedPolicy?'Digitar cria somente seu rascunho. Use “Salvar meus palpites” para pedir o envio da rodada.':help.dataset.localText;}
  for(const id of ['save','title-picks','guest-form'])if($(id))$(id).hidden=Boolean(sharedPolicy)||publicSharedOnly;
  if(publicSharedOnly){
    for(const id of ['prediction-history-details','storage-audit','saved-history','history-recovery-status','history-warnings','export','import','check-storage','recording-mode','champion-section','final-preview','pitch','match-pitches'])if($(id))$(id).hidden=true;
    const storageInfo=$('prediction-storage-info');if(storageInfo)storageInfo.textContent='Os palpites confirmados ficam disponíveis no site. Para publicar os seus, entre com a conta Google autorizada e use “Salvar meus palpites”. Rascunhos ainda não enviados ficam neste navegador.';
    const howTitle=$('how-title');if(howTitle)howTitle.textContent='Como acompanhar os palpites';
    const howSteps=$('how-picks-steps');if(howSteps&&!howSteps.dataset.sharedCopy){howSteps.replaceChildren(...[
      'Consulte os palpites publicados do Carlinhos e do Tiba nas rodadas 37 e 38 do Brasileirão 2026.',
      'Compare a classificação real com as projeções calculadas a partir dos palpites publicados. Sem palpite confirmado, a coluna do participante permanece vazia.',
      'Carlinhos e Tiba podem entrar com Google para editar somente a própria coluna. Zero é um placar válido.',
      'Use “Salvar meus palpites” e aguarde a confirmação. O rascunho deste navegador só fica público depois do envio confirmado.'
    ].map(text=>element('li',text)));howSteps.dataset.sharedCopy='true';}
    const localHistoryActions=$('local-history-actions');if(localHistoryActions)localHistoryActions.hidden=true;
    $('status').textContent='';
    const heading=$('games-title');if(heading)heading.textContent=publicAuthoringActive()?'Meus palpites':'Palpites publicados';
    for(const button of document.querySelectorAll?.('[data-edit-prediction-round]')||[])button.hidden=!publicAuthoringActive();
  }else if(sharedPolicy)$('status').textContent='O salvamento local é separado do envio dos palpites compartilhados.';
  else if(sharedModeWasActive)$('status').textContent='Modo local: os dados deste navegador ficam separados da sala compartilhada.';
  sharedModeWasActive=Boolean(sharedPolicy);
  const history=$('saved-history-title');if(history){if(history.dataset.localText===undefined)history.dataset.localText=history.textContent;history.hidden=publicSharedOnly;history.textContent=sharedPolicy?'Histórico local deste navegador · não compartilhado':history.dataset.localText;}
}
function patchSharedPredictionInputs({resetControls=false,forceInput=null}={}){
  for(const input of $('games').querySelectorAll('input')){
    const game=fixtures.find(item=>item.id===input.dataset.matchId),participant=(sharedPolicy||publicSharedOnly?sharedPeople:state.participants).find(person=>person.id===input.dataset.participantId);if(!game||!participant){if(sharedPolicy||publicSharedOnly){scoreControls.get(input)?.cancel();sharedComposing.delete(input);input.value='';input.disabled=true;input.readOnly=true;input.hidden=true;input.closest('.score-row')?.remove();}continue;}
    const index=Number(input.dataset.scoreIndex),pair=displayedPredictionPair(game.id,participant.id),editable=sharedPolicy?sharedCanEdit(participant.id,game.id):!publicSharedOnly&&state.participants.some(person=>person.id===participant.id);
    let readout=sharedReadouts.get(input);
    if(!readout){readout=element('output');input.parentNode.append(readout);sharedReadouts.set(input,readout);}
    const ownDraft=sharedPolicy?.view.status==='verified'&&sharedPolicy.view.participantId===participant.id&&sharedPolicy.view.ownDrafts.has(game.id);
    const row=input.closest('.score-row');
    if(row){row.hidden=Boolean(sharedPolicy||publicSharedOnly)&&(!sharedPeople.some(person=>person.id===participant.id)||publicSharedOnly&&!publicAuthoringActive()&&!hasPublicPrediction(game,participant.id));const name=row.children[0];if(sharedPolicy||publicSharedOnly){name.textContent=participant.name;input.setAttribute('aria-label',`${participant.name}: ${index?game.away:game.home} (${game.round==='final'?'final':roundLabel(game)})`);}let note=sharedRowNotes.get(row);if(!note){note=element('small',undefined,'muted');note.style.display='block';name.append(note);sharedRowNotes.set(row,note);}if(note.parentNode!==name)name.append(note);note.hidden=!sharedPolicy;note.textContent=sharedPolicy?(!supportedSharedGame(game)?'Fora do catálogo compartilhado':ownDraft?'Meu rascunho · não enviado':sharedPolicy.view.participantId===participant.id&&editable?'Meu palpite · editar cria rascunho':hasPublicPrediction(game,participant.id)?'Confirmado na sala':'Sem palpite confirmado'):'';}
    readout.textContent=pair[index]===null||pair[index]===undefined?'—':String(pair[index]);readout.setAttribute('aria-label',`${participant.name}: ${index?game.away:game.home} · ${ownDraft?'rascunho próprio, não confirmado':hasPublicPrediction(game,participant.id)?'placar confirmado da sala':'sem palpite publicado'}`);readout.title=ownDraft?'Rascunho próprio · não confirmado':hasPublicPrediction(game,participant.id)?'Somente leitura · confirmado na sala':'Sem palpite publicado';
    input.disabled=Boolean(sharedPolicy||publicSharedOnly)&&!editable;input.readOnly=Boolean(sharedPolicy||publicSharedOnly)&&!editable;input.hidden=Boolean(sharedPolicy||publicSharedOnly)&&!editable;readout.hidden=!sharedPolicy&&!publicSharedOnly||editable;
    const reset=resetControls||input.dataset.sharedEditToken!==sharedEditToken();
    if(reset){scoreControls.get(input)?.cancel();input.value='';sharedComposing.delete(input);bindGameScoreControl(input,game,participant);}
    if(!reset&&input!==forceInput&&editable&&(document.activeElement===input||sharedComposing.has(input)))continue;
    const value=pair[index]??null;
    if(!scoreControls.get(input)?.setValue(value)&&(!editable||input===forceInput||reset)){input.value=value===null?'':String(value);}
  }
  sharedModeNotice();
}
function normalizeSharedPolicyView(value={}){
  if(!value||typeof value!=='object')value={};
  const statuses=['signed-out','authorizing','checking','error','unassigned','verified'],contextId=typeof value.contextId==='string'?value.contextId:'',status=statuses.includes(value.status)?value.status:'error';
  const verified=status==='verified'&&['carlinhos','tiba'].includes(value.participantId)&&Boolean(contextId);
  const confirmed=Object.create(null),drafts=new Map();
  if(value.hasServerSnapshot===true&&isRecord(value.confirmedPredictions))for(const [matchId,picks]of Object.entries(value.confirmedPredictions))if(sharedPolicy.fixtureIds.has(matchId)&&isRecord(picks)){
    for(const id of ['carlinhos','tiba']){const score=picks[id];if(validPair(score)&&(completePair(score)||score.every(goal=>goal===null))){confirmed[matchId]??={};confirmed[matchId][id]=[...score];}}
  }
  if(verified&&Array.isArray(value.ownDrafts))for(const draft of value.ownDrafts)if(sharedPolicy.fixtureIds.has(draft?.matchId)&&validPair(draft.score))drafts.set(draft.matchId,[...draft.score]);
  return {contextId,status:status==='verified'&&!verified?'checking':status,participantId:verified?value.participantId:'',canEdit:verified&&value.canEdit===true,hasServerSnapshot:value.hasServerSnapshot===true,confirmedPredictions:confirmed,ownDrafts:drafts};
}
function refreshSharedDerived({force=false,peopleChanged=false}={}){
  const selected=sharedSelection(),fingerprint=JSON.stringify([Boolean(sharedPolicy),selected.competition,selected.season,selected.round,predictionParticipants(),confirmedPredictionSource()]);
  renderSaveSummary();if(!force&&fingerprint===sharedDerivedFingerprint)return;
  sharedDerivedFingerprint=fingerprint;renderRanking();renderBoardResults();if(peopleChanged)renderComparisonPeople();requestStandingsRender();
}
export function getSharedPicksHooks(){
  return Object.freeze({
    getSelection(){return cloneShared(sharedSelection());},
    getBackupStatus(){return Object.freeze({sharedAuthoringUnsupported});},
    getPublicModeStatus(){const selected=sharedSelection();return Object.freeze({publicSharedOnly,hasServerSnapshot:sharedPolicy?.view.hasServerSnapshot===true,status:sharedPolicy?.view.status||'checking',participantId:publicAuthoringActive()?sharedPolicy.view.participantId:'',round:selected.round,confirmedCounts:Object.freeze(Object.fromEntries(sharedPeople.map(person=>[person.id,publicConfirmedCount(person.id,{season:selected.season,round:selected.round})])))});},
    getCanonicalFixtures({competition,season}={}){return cloneShared(canonicalSharedFixtures().filter(game=>(!competition||game.competition===competition)&&(!season||game.season===season)));},
    subscribeSelection(listener){if(typeof listener!=='function')throw TypeError('Selection listener required');sharedSelectionListeners.add(listener);try{listener(cloneShared(sharedSelection()));}catch{}return ()=>sharedSelectionListeners.delete(listener);},
    installSharedPolicy({fixtureIds=[],canEdit,onDraft,publicSharedOnly:strictPublic=false}={}){
      if(!Array.isArray(fixtureIds)||fixtureIds.length>10000||new Set(fixtureIds).size!==fixtureIds.length||fixtureIds.some(id=>typeof id!=='string'||id.length>200||!/^brasileirao:2026:(?:cbf|espn):\d+$/.test(id)))throw TypeError('Canonical provisioned fixture IDs required');
      if(strictPublic===true)publicSharedOnly=true;
      sharedAuthoringUnsupported=true;
      const lease=Object.freeze({epoch:++sharedPolicyEpoch});sharedPolicy={lease,fixtureIds:new Set(fixtureIds),canEdit,onDraft,view:{contextId:'',status:'checking',participantId:'',canEdit:false,hasServerSnapshot:false,confirmedPredictions:{},ownDrafts:new Map()}};if(publicSharedOnly)renderGames();else patchSharedPredictionInputs({resetControls:true});refreshSharedDerived({force:true,peopleChanged:true});return lease;
    },
    updateSharedPolicy(lease,value){if(!sharedPolicy||lease!==sharedPolicy.lease)return false;const before=sharedEditToken();sharedPolicy.view=normalizeSharedPolicyView(value);if(publicSharedOnly&&sharedVisibleGamesFingerprint!==publicGamesFingerprint())renderGames();else patchSharedPredictionInputs({resetControls:before!==sharedEditToken()});refreshSharedDerived();return true;},
    removeSharedPolicy(lease){if(publicSharedOnly||!sharedPolicy||lease!==sharedPolicy.lease)return false;sharedPolicy=null;sharedPolicyEpoch++;renderGames();renderTitlePicks();refreshSharedDerived({force:true,peopleChanged:true});return true;}
  });
}
document.addEventListener('compositionstart',event=>{if(event.target?.dataset?.matchId)sharedComposing.add(event.target);},true);
document.addEventListener('compositionend',event=>{sharedComposing.delete(event.target);},true);
let scorePreviewTimer;
let standingsRenderPending=false;
function requestStandingsRender() {
  if($('competition').value!=='brasileirao'||$('standings-season').value==='2025')return;
  if(!latestStandingsTables.length)return;
  if(document.activeElement?.classList.contains('catimba-score-input')||sharedComposing.size){standingsRenderPending=true;return;}
  renderStandings(latestStandingsTables);
}
function refreshScorePreviews() {
  clearTimeout(scorePreviewTimer);
  scorePreviewTimer=setTimeout(()=>{
    // Keep editing steady while derived tables above the form are refreshed.
    // The new values are saved immediately; previews wait until focus leaves scores.
    if(document.activeElement?.classList.contains('catimba-score-input')||sharedComposing.size)return;
    patchSharedPredictionInputs();
    if(pendingLiveMatch)applyLiveMatch(pendingLiveMatch);
    if(officialViewsPending)applyOfficialViews();
    else{renderRanking();renderBoardResults();renderSavedHistory();}
    if(latestStandingsTables.length&&(standingsRenderPending||$('standings-view').value!=='real'))renderStandings(latestStandingsTables);
  },120);
}
function nextGameScore(input) {
  const candidates=[...$('games').querySelectorAll('input')].filter(field=>field.dataset.participantId===input.dataset.participantId&&!field.disabled&&!field.hidden);
  const next=candidates[candidates.indexOf(input)+1];
  if(next)next.focus();else input.blur();
}
function syncLegacyFixture() {
  const previous=fixtures.findIndex(game=>game.id==='legacy:37-0');
  if(previous!==-1)fixtures.splice(previous,1);
  if (state.legacy['37-0']) fixtures.push({id:'legacy:37-0',competition:'brasileirao',season:'2026',round:'archive',home:'Atlético-MG',away:'Corinthians',stadium:'Confronto provisório da versão anterior',kickoff:null,archived:true});
}
syncLegacyFixture();
function persist(message='Salvo automaticamente neste navegador.') {
  if(publicSharedOnly)return false;
  const saved=predictionStorage.writeState(state);
  if(saved.ok){state=saved.state;$('status').textContent=message;renderSaveSummary();return true;}
  $('status').textContent=saved.reason==='conflict'?'Outra aba alterou este histórico. Seus campos continuam abertos; exporte-os antes de recarregar para conferir as versões.':'A gravação não foi confirmada. Seus campos continuam abertos; use Exportar histórico para guardar os valores.';
  renderSaveSummary();return false;
}
function renderSaveSummary(){
  const target=$('prediction-save-detail');if(!target)return;
  if(sharedPolicy&&!publicSharedOnly){const selected=sharedSelection(),confirmed=confirmedPredictionSource();target.textContent=`Modo compartilhado · ${selected.matchIds.filter(id=>sharedPeople.some(person=>completePair(confirmed[id]?.[person.id]))).length} partidas desta rodada com palpite confirmado na sala. Rascunhos próprios não entram na tabela antes de confirmação.`;return;}
  if(publicSharedOnly){const selected=sharedSelection();target.textContent=sharedPolicy?.view.hasServerSnapshot===true?sharedPeople.map(person=>person.name+': '+((count)=>count+' '+(count===1?'palpite publicado':'palpites publicados'))(publicConfirmedCount(person.id,{season:selected.season,round:selected.round}))+' nesta rodada').join(' · '):'Os palpites publicados ainda não estão disponíveis nesta consulta.';return;}
  const games=fixtures.filter(game=>game.competition==='brasileirao'&&game.season==='2026'&&['37','38'].includes(game.round));
  const counts=['carlinhos','tiba'].map(id=>`${id==='carlinhos'?'Carlinhos':'Tiba'}: ${games.filter(game=>completePair(state.predictions[game.id]?.[id])).length}/${games.length} palpites completos`);
  target.textContent=`Rodadas 37 e 38 · ${counts.join(' · ')}.${state.updatedAt?` Última gravação: ${dateLabel(state.updatedAt,'Europe/Lisbon')} (Lisboa).${lastReplicaSavedAt===state.updatedAt?' Cópia adicional confirmada neste navegador.':''}`:''}`;
}
async function restoreAdditionalPredictions(){
  const loaded=await predictionStorage.loadRedundant();historySources.push(...loaded.sources);historyWarnings.push(...loaded.warnings);
  const recovered=recoverMissing(state,loaded.sources);
  if(recovered.changed&&validateState(recovered.state)){
    const result=predictionStorage.writeState(recovered.state);
    if(result.ok){state=result.state;$('history-recovery-status').textContent=`${recovered.recoveredCount} registros recuperados da cópia adicional deste navegador.`;syncLegacyFixture();if(!document.activeElement?.classList.contains('catimba-score-input')){renderGames();renderPitch();renderMatchPitches();renderTitlePicks();}else if(sharedPolicy)patchSharedPredictionInputs();else for(const input of $('games').querySelectorAll('input')){if(input===document.activeElement)continue;const value=state.predictions[input.dataset.matchId]?.[input.dataset.participantId]?.[Number(input.dataset.scoreIndex)]??null;scoreControls.get(input)?.setValue(value);titlePicksView?.setScore(input.dataset.participantId,input.dataset.matchId,Number(input.dataset.scoreIndex),value);}renderComparisonPeople();if(latestStandingsTables.length)requestStandingsRender();}
  }
  renderSavedHistory();renderSaveSummary();
}
async function auditPredictionStorage(){
  const output=$('storage-audit-result'),button=$('check-storage');button.disabled=true;output.textContent='Conferindo registros e cópias…';
  try{
    const primary=predictionStorage.readPrimary(),copies=readSavedSources(localPredictionStorage),additional=await predictionStorage.loadRedundant();
    const sources=[...(primary.state?[{label:'Gravação principal · catimba:v2',state:primary.state}]:[]),...copies.sources,...additional.sources];
    output.replaceChildren();output.append(element('p',`Conferência: ${dateLabel(new Date().toISOString(),'Europe/Lisbon')} (Lisboa). ${primary.ok?'Armazenamento acessível.':'O navegador não permitiu ler a gravação principal.'} ${sources.length} histórico${sources.length===1?' legível encontrado':'s legíveis encontrados'}.`));
    if(!sources.length){output.append(element('p','Nenhum registro legível foi encontrado nas chaves do Catimba, nas cópias locais ou na cópia adicional deste navegador.'));return;}
    const table=element('table'),head=element('tr');for(const label of ['Registro','Carlinhos · 37ª','Tiba · 37ª','Carlinhos · 38ª','Tiba · 38ª','Data gravada'])head.append(element('th',label));const thead=element('thead');thead.append(head);table.append(thead);const body=element('tbody');
    for(const source of sources){const row=element('tr');row.append(element('td',source.label));for(const round of ['37','38'])for(const person of ['carlinhos','tiba']){const games=fixtures.filter(game=>game.competition==='brasileirao'&&game.season==='2026'&&game.round===round),count=games.filter(game=>completePair(source.state.predictions?.[game.id]?.[person])).length;row.append(element('td',`${count}/${games.length}`));}row.append(element('td',source.state.updatedAt&&Number.isFinite(Date.parse(source.state.updatedAt))?dateLabel(source.state.updatedAt,'Europe/Lisbon'):'Não informada'));body.append(row);}table.append(body);const scroll=element('div',undefined,'table-scroll');scroll.append(table);output.append(scroll,element('p','A conferência conta placares completos dos 20 jogos cadastrados. Registros antigos com outra identificação continuam no quadro de histórico acima.'));
  }catch{output.textContent='Não foi possível concluir a leitura das cópias. Os placares abertos foram mantidos.';}finally{button.disabled=false;}
}
$('check-storage').addEventListener('click',()=>void auditPredictionStorage());
function element(tag,text,className) { const node=document.createElement(tag); if(text!==undefined) node.textContent=text; if(className) node.className=className; return node; }
function currentFixtures() { return fixtures.filter(g=>g.competition===$('competition').value&&g.season===$('season').value&&g.round===$('round').value); }
function roundLabel(game){return game.roundLabel||(game.round==='final'?'Final':game.round==='archive'?'Histórico provisório':/^\d+$/.test(game.round)?`${game.round}ª rodada`:game.round);}
function renderRounds() {
  const current=$('round').value;
  const rounds=[...new Set(fixtures.filter(g=>g.competition===$('competition').value&&g.season===$('season').value).map(g=>g.round))];
  $('round').replaceChildren();
  for(const round of rounds) { const game=fixtures.find(game=>game.competition===$('competition').value&&game.season===$('season').value&&game.round===round);const option=element('option',roundLabel(game)); option.value=round; $('round').append(option); }
  if (!rounds.length) { const option=element('option','Aguardando calendário'); option.value=''; $('round').append(option); }
  $('round').disabled=!rounds.length;
  const candidates=fixtures.filter(game=>game.competition===$('competition').value&&game.season===$('season').value&&!game.archived).sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff));
  const nearest=candidates.find(game=>Date.parse(game.kickoff)>=Date.now())||candidates.at(-1);
  $('round').value=rounds.includes(current)?current:rounds.includes('38')?'38':nearest?.round||rounds[0]||'';
  centralNavigation?.refresh();
}
function renderRanking() {
  const rankingFixtures=sharedPolicy?fixtures.filter(supportedSharedGame):fixtures;
  const {totals,countedMatches,pendingMatches,cachedMatches}=scorePredictions(predictionParticipants(),rankingFixtures,confirmedPredictionSource(),officialResults);
  const visibleTotals=publicSharedOnly?totals.filter(person=>publicConfirmedCount(person.id)>0):totals;
  $('ranking').replaceChildren(...visibleTotals.map(p=>{const item=element('div',p.name,'ranking-item');item.append(element('strong',`${p.points} pts`));return item;}));
  if(publicSharedOnly&&!visibleTotals.length){$('ranking').append(element('p','Ainda não há palpites publicados para pontuar.','empty'));$('ranking-status').textContent='';return;}
  $('ranking-status').textContent=`Pontuação automática: ${countedMatches} jogo${countedMatches===1?'':'s'} com placar de 90 minutos confirmado.${pendingMatches?` ${pendingMatches} partida${pendingMatches===1?' concluída aguarda':'s concluídas aguardam'} a confirmação dos 90 minutos na fonte.`:''}${cachedMatches?` ${cachedMatches} resultado${cachedMatches===1?' vem':'s vêm'} da última cópia guardada.`:''}`;
}
function scoreRow(game,participant) {
  const label=element('div',undefined,'score-row');
  const who=participant.name;
  label.append(element('span',who));
  const inputs=element('span',undefined,'score-inputs');
  const pair=displayedPredictionPair(game.id,participant.id);
  [game.home,game.away].forEach((team,i)=>{
    if(i) inputs.append(element('span','×'));
    const goalLabel=element('label',undefined,'score-team');goalLabel.append(element('span',team,'score-team-name'));
    const input=element('input');input.value=pair?.[i]??'';
    input.dataset.matchId=game.id;input.dataset.participantId=participant.id;input.dataset.scoreIndex=String(i);
    input.setAttribute('aria-label',`${who}: ${team} (${game.round==='final'?'final':roundLabel(game)})`);
    goalLabel.append(input);inputs.append(goalLabel);
    bindGameScoreControl(input,game,participant);
  });
  label.append(inputs);return label;
}
function dateLabel(value,zone) { return new Intl.DateTimeFormat('pt-BR',{timeZone:zone,dateStyle:'short',timeStyle:'short'}).format(new Date(value)); }
function retiredPrediction(game){return game.competition==='libertadores'&&game.season==='2026'&&game.round==='final';}
function renderChampions() {
  $('champion-section').hidden=true;
  $('champion-picks').replaceChildren();
  $('final-preview').hidden=publicSharedOnly;
}
function renderGames() {
  notifySharedSelection();
  const all=currentFixtures(),query=normal($('search').value);
  const visible=publicVisibleFixtures(all),games=visible.filter(g=>normal(`${g.home} ${g.away}`).includes(query));
  sharedVisibleGamesFingerprint=publicGamesFingerprint();
  if(publicSharedOnly)for(const input of $('games').querySelectorAll('input')){scoreControls.get(input)?.cancel();sharedComposing.delete(input);input.value='';input.disabled=true;input.readOnly=true;}
  $('games').replaceChildren();$('fixture-info').replaceChildren();
  if(all.length) {
    const dynamic=all.some(game=>!fixedFixtureIds.has(game.id));
    const source=element('a',all[0].archived?'':dynamic?'Jogos informados pela ESPN':'Calendário conferido em fonte oficial');source.href=all[0].sourceUrl||($('competition').value==='libertadores'?PALMEIRAS_SOURCE:$('competition').value==='copa-brasil'?COPA_SOURCE:CBF_SOURCE);source.target='_blank';source.rel='noopener noreferrer';
    if(all[0].archived) $('fixture-info').textContent='Arquivo dos palpites da versão anterior. Este confronto provisório não pertence à tabela oficial da 37ª rodada e não entra na pontuação.';
    else { $('fixture-info').append(source,document.createTextNode(dynamic?' · Horários abaixo em Brasília e Lisboa.':' · Conferido em 27/11/2026. Horários abaixo em Brasília e Lisboa.')); }
  } else $('fixture-info').textContent=`${names[$('competition').value]} ${$('season').value}: os jogos ainda não foram cadastrados e conferidos no Catimba. O calendário será incluído após a conferência da fonte oficial.`;
  $('count').textContent=publicSharedOnly&&!publicAuthoringActive()?`${games.length} ${games.length===1?'partida com palpite publicado':'partidas com palpites publicados'} nesta rodada`:all.length?`${games.length} de ${all.length} jogo${all.length===1?'':'s'} · ${new Set(all.flatMap(game=>[game.home,game.away])).size} times na seleção`:'Aguardando jogos conferidos';
  for(const game of games) {
    const article=element('article');article.dataset.matchId=game.id;article.append(element('h3',`${game.home} × ${game.away}`));
    const content=retiredPrediction(game)?element('details',undefined,'retired-final-details'):article;
    if(content!==article){content.append(element('summary','Final encerrada · ver detalhes'));article.append(content);}
    content.append(element('p',game.kickoff?`${dateLabel(game.kickoff,'America/Sao_Paulo')} (Brasília) · ${dateLabel(game.kickoff,'Europe/Lisbon')} (Lisboa) · ${game.stadium}`:game.stadium,'match-meta'));
    const actual=element('div',undefined,'official-result');actual.dataset.officialMatch=game.id;content.append(actual);
    if(retiredPrediction(game)){content.append(element('p','Os palpites já registrados continuam guardados neste navegador.','muted'));const openFinal=element('button','Ver campinhos e estatísticas da final');openFinal.type='button';openFinal.addEventListener('click',()=>navigateCentral('final'));content.append(openFinal);}
    else predictionParticipants().forEach(p=>content.append(scoreRow(game,p)));
    const previous=publicSharedOnly?undefined:state.results[game.id];
    if(validPair(previous)&&previous.some(value=>value!==null))content.append(element('p',`${sharedPolicy?'Resultado local informado anteriormente':'Resultado informado anteriormente'}: ${previous[0]??'—'} × ${previous[1]??'—'}`,'previous-result'));
    $('games').append(article);
  }
  if(!games.length) $('games').append(element('p',publicSharedOnly?query&&visible.length?'Nenhum palpite publicado corresponde à busca.':sharedPolicy?.view.hasServerSnapshot===true?'Ainda não há palpites publicados nesta rodada.':'Os palpites publicados ainda não estão disponíveis nesta consulta.':all.length?'Nenhum jogo encontrado. Tente outro nome de time.':'Assim que os confrontos forem conferidos, os campos para palpitar aparecerão aqui.','empty'));
  renderChampions();renderRanking();renderOfficialBlocks();
  renderSaveSummary();
  patchSharedPredictionInputs();
  matchExplorer?.updateFixtures(currentFixtures());
}
function renderPitch() { if(publicSharedOnly){$('pitch').hidden=true;return;}mountPitch($('pitch'),{participants:state.participants,lineups:state.lineups,onSave:(id,lineup)=>{if(publicSharedOnly)return false;state.lineups[id]=lineup;return persist('Campinho salvo neste navegador.');}}); }
function renderMatchPitches() {
  if(publicSharedOnly){$('match-pitches').hidden=true;return;}
  mountMatchPitches($('match-pitches'),finalLineups,{competitionLabel:'FINAL · LIBERTADORES 2026',kickoffLabel:'CENTENÁRIO · 28/11 · 17H BR | 20H PT',participants:state.participants,edits:state.teamLineups,onSave:(id,team,lineup)=>{
    if(publicSharedOnly)return false;
    const candidate={...state,teamLineups:{...state.teamLineups,[id]:{...state.teamLineups[id],[team]:lineup}}};
    if(!validateState(candidate))return false;
    state.teamLineups[id]??={};state.teamLineups[id][team]=lineup;return persist('Escalação da final salva neste navegador.');
  }});
}
function renderOriginalLineups() {
  $('original-lineups').replaceChildren(...finalLineups.map(team=>{
    const card=element('article');
    card.append(element('h4',`${team.name} · ${team.formation}`),element('p',`Treinador: ${team.coach}`),element('p',team.players.map(player=>player.name).join('; ')+'.'));
    const source=element('a',team.sourceLabel);source.href=team.sourceUrl;source.target='_blank';source.rel='noopener noreferrer';card.append(source);return card;
  }));
}
function boardFinals() {
  return fixtures.filter(game=>game.round==='final'&&game.season===$('standings-season').value).map(game=>({
    id:game.id,title:names[game.competition],home:game.home,away:game.away,
    kickoffText:`${dateLabel(game.kickoff,'America/Sao_Paulo')} (Brasília) · ${dateLabel(game.kickoff,'Europe/Lisbon')} (Lisboa)`,
    predictions:confirmedPredictionSource()[game.id]||{},predictionClosed:retiredPrediction(game),
    officialText:finalResultText(officialResults[game.id]),
    winnerText:officialResults[game.id]?.winnerText||'',
    officialScore:automaticScore(officialResults[game.id])||[null,null],
    completed:officialResults[game.id]?.completed===true,
    regulationConfirmed:officialResults[game.id]?.regulationConfirmed===true,
    winner:officialResults[game.id]?.winner||null,
    sourceUrl:officialResults[game.id]?.sourceUrl||(game.competition==='copa-brasil'?COPA_SOURCE:PALMEIRAS_SOURCE)
  }));
}
function finalResultText(actual) {
  if(!actual)return 'Agendado · resultado ainda não definido';
  const score=automaticScore(actual);
  const text=score&&(/pênaltis|prorrogação/i.test(actual.officialText)||actual.homeScore!==score[0]||actual.awayScore!==score[1])?`${actual.officialText} · 90 minutos: ${score[0]} × ${score[1]}`:actual.officialText;
  return actual.regulationStale?`${text} · confirmação dos 90 minutos na última cópia guardada`:text;
}
function renderTitlePicks() {
  if(publicSharedOnly){$('title-picks').hidden=true;return;}
  const editToken=sharedEditToken();
  const season=$('standings-season').value;
  const competitions=[
    {key:`brasileirao:${season}`,label:'Brasileirão',teams:season==='2026'?brazilTeams2026:[]},
    {key:`libertadores:${season}`,label:'Libertadores',teams:season==='2026'?['Palmeiras','Estudiantes']:[],champion:season==='2026'?officialResults['libertadores:2026:final:palmeiras-estudiantes']?.winner:null},
    {key:`copa-brasil:${season}`,label:'Copa do Brasil',teams:season==='2026'?['Grêmio','Palmeiras']:[],champion:season==='2026'?officialResults['copa-brasil:2026:final:gremio-palmeiras']?.winner:null}
  ].filter(item=>item.key!=='libertadores:2026').map(item=>({...item,picks:state.tournamentChampions[item.key]||{}}));
  titlePicksView=mountTitlePicks($('title-picks'),{season,participants:state.participants,competitions,finals:boardFinals(),
    onCommit:refreshScorePreviews,
    onPick:(id,key,value)=>{
      if(publicSharedOnly||sharedPolicy||editToken!==sharedEditToken())return false;
      if(key==='libertadores:2026'){state.champions[id]=value;renderChampions();}
      else{state.tournamentChampions[key]??={};state.tournamentChampions[key][id]=value;}
      return persist('Palpite de campeão salvo neste navegador.');
    },
    onScore:(id,matchId,index,value)=>{
      if(publicSharedOnly||sharedPolicy||editToken!==sharedEditToken()||!state.participants.some(person=>person.id===id)||!fixtures.some(game=>game.id===matchId&&game.round==='final')||![0,1].includes(index)||!validScore(value))return false;
      state.predictions[matchId]??={};state.predictions[matchId][id]??=[null,null];state.predictions[matchId][id][index]=value;
      for(const input of $('games').querySelectorAll('input'))if(input.dataset.matchId===matchId&&input.dataset.participantId===id&&Number(input.dataset.scoreIndex)===index)scoreControls.get(input)?.setValue(value);
      refreshScorePreviews();return persist('Palpite de placar salvo neste navegador.');
    }
  });
  if(sharedPolicy)$('title-picks').hidden=true;
}
function boardRoundFixtures() {
  const competition=$('competition').value;
  return fixtures.filter(game=>game.competition===competition&&game.season===$('standings-season').value&&game.round===(competition==='brasileirao'&&game.season==='2026'?$('board-round').value:$('round').value));
}
function renderComparisonPeople() {
  const people=predictionParticipants();
  const selected=$('comparison-person').value;
  $('comparison-person').replaceChildren(...people.map(person=>{const option=element('option',person.name);option.value=person.id;return option;}));
  $('comparison-person').value=people.some(person=>person.id===selected)?selected:people[0].id;
}
function renderSavedHistory() {
  if(publicSharedOnly){$('saved-history').hidden=true;return;}
  const rows=buildHistoryRows(fixtures,state,historySources);
  mountSavedHistory($('saved-history'),{rows,participants:state.participants,officialResults,onOpen:id=>{
    if(publicSharedOnly)return;
    const game=fixtures.find(item=>item.id===id);if(!game)return;
    $('competition').value=game.competition;$('season').value=game.season;
    $('search').value='';changeCurrentSelection({round:game.round});
    const target=[...$('games').querySelectorAll('article')].find(item=>item.dataset.matchId===id);
    target?.scrollIntoView({block:'center',behavior:'smooth'});
  }});
  $('history-warnings').textContent=historyWarnings.join(' ');
}
function renderOfficialBlocks() {
  for(const target of document.querySelectorAll('[data-official-match]')) {
    const game=fixtures.find(game=>game.id===target.dataset.officialMatch),actual=officialResults[game?.id];
    target.replaceChildren();if(!game||game.archived){target.hidden=true;continue;}target.hidden=false;
    target.append(element('strong',actual?.officialText||'Resultado da partida: aguardando consulta da fonte.'));
    const score=automaticScore(actual);
    if(score)target.append(element('div',`Resultado automático · 90 minutos: ${game.home} ${score[0]} × ${score[1]} ${game.away}`));
    else if(actual?.completed)target.append(element('div','Aguardando a confirmação automática do placar dos 90 minutos.'));
    if(actual?.regulationStale&&actual.regulationFetchedAt)target.append(element('small',`Confirmação dos 90 minutos: cópia de ${dateLabel(actual.regulationFetchedAt,'Europe/Lisbon')} (Lisboa).`));
    if(actual?.winnerText)target.append(element('div',actual.winnerText));
    if(actual?.fetchedAt)target.append(element('small',`${actual.stale?'Cópia guardada':'Fonte consultada'} em ${dateLabel(actual.fetchedAt,'Europe/Lisbon')} (Lisboa).`));
    if(actual?.sourceUrl){const link=element('a','Conferir resultado na fonte');link.href=actual.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';target.append(link);}
  }
}
function renderBoardResults() {
  const games=boardRoundFixtures();$('board-results').replaceChildren();
  for(const game of games){
    const card=element('article',undefined,'board-result');card.append(element('h4',`${game.home} × ${game.away}`));
    const actual=officialResults[game.id];
    card.append(element('p',actual?.officialText||`${dateLabel(game.kickoff,'America/Sao_Paulo')} (Brasília) · aguardando consulta`));
    const score=automaticScore(actual);
    for(const person of predictionParticipants()){const pick=confirmedPredictionSource()[game.id]?.[person.id];if(!completePair(pick))continue;const exact=score&&pick[0]===score[0]&&pick[1]===score[1];card.append(element('p',`${person.name}: ${pick[0]} × ${pick[1]}${score?(exact?' · acertou o placar':' · placar diferente do real'):''}`,'board-pick'));}
    if(actual?.stale)card.append(element('p','Cópia guardada da última consulta.','muted'));
    if(actual?.sourceUrl){const link=element('a','Conferir resultado');link.href=actual.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';card.append(link);}
    $('board-results').append(card);
  }
  if(!games.length)$('board-results').append(element('p','Jogos desta temporada ainda aguardam cadastro e conferência.','muted'));
}
async function refreshOfficialResults({force=false}={}) {
  const request=++resultsRequest;
  const visibleIds=new Set(currentFixtures().map(game=>game.id));
  const relevant=fixtures.filter(game=>!game.archived&&(fixedFixtureIds.has(game.id)||visibleIds.has(game.id)||state.predictions[game.id]));
  $('results-status').textContent='Consultando os resultados das partidas…';
  try {
    const data=await fetchMatchResults(relevant,{force});if(request!==resultsRequest)return;
    officialResults={...officialResults,...data.results};
    $('results-status').textContent=data.errors.length?'Algumas consultas estão indisponíveis. Cópias anteriores, quando disponíveis, estão identificadas.':`Resultados consultados em ${dateLabel(data.fetchedAt,'Europe/Lisbon')} (Lisboa).`;
    $('auto-results-status').textContent=`Resultados automáticos · consulta em ${dateLabel(data.fetchedAt,'Europe/Lisbon')} (Lisboa).${data.errors.length?' Alguns jogos aguardam atualização da fonte.':''} Nova consulta a cada minuto enquanto esta aba estiver visível.`;
  } catch {if(request!==resultsRequest)return;$('results-status').textContent='Não foi possível consultar os resultados agora. Haverá nova tentativa automática.';$('auto-results-status').textContent='Fonte indisponível agora. O Catimba tentará buscar os resultados automaticamente de novo.';}
  applyOfficialViews();
}
function applyOfficialViews() {
  if(document.activeElement?.classList.contains('catimba-score-input')||sharedComposing.size){officialViewsPending=true;return;}
  officialViewsPending=false;
  matchExplorer?.updateResults(officialResults);
  renderOfficialBlocks();renderBoardResults();renderRanking();renderSavedHistory();titlePicksView?.updateOfficialResults(boardFinals());
  titlePicksView?.updateChampions([{key:'libertadores:2026',champion:officialResults['libertadores:2026:final:palmeiras-estudiantes']?.winner||null},{key:'copa-brasil:2026',champion:officialResults['copa-brasil:2026:final:gremio-palmeiras']?.winner||null}]);
  requestStandingsRender();
}
function setRecordingMode(enabled) {
  if(publicSharedOnly)return false;
  document.body.classList.toggle('is-recording-mode',enabled);$('recording-mode').setAttribute('aria-pressed',String(enabled));
  $('recording-mode').textContent=enabled?'Sair da gravação':'Modo gravação';
  if(enabled)$('standings-board').scrollIntoView({block:'start',behavior:'instant'});
}
$('recording-mode').onclick=()=>setRecordingMode(!document.body.classList.contains('is-recording-mode'));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.body.classList.contains('is-recording-mode'))setRecordingMode(false);});
$('guest-form').onsubmit=event=>{
  event.preventDefault();if(publicSharedOnly||sharedPolicy)return false;const name=$('guest-name').value.trim().replace(/\s+/g,' ');
  if(!name||state.participants.some(p=>normal(p.name)===normal(name))) { $('guest-status').textContent='Digite um nome diferente dos participantes já cadastrados.';return; }
  if(state.participants.length>=100) {$('guest-status').textContent='Limite de 100 participantes atingido.';return;}
  state.participants.push({id:`guest-${crypto.randomUUID()}`,name});const saved=persist();$('guest-name').value='';$('guest-status').textContent=saved?`${name} entrou no Catimba. Já pode palpitar e montar seu campinho.`:`${name} foi adicionado, mas não foi possível salvar. Exporte uma cópia.`;renderGames();renderPitch();renderMatchPitches();renderTitlePicks();renderComparisonPeople();renderSavedHistory();if(latestStandingsTables.length)renderStandings(latestStandingsTables);
};
$('search').oninput=renderGames;
$('round').onchange=()=>{renderGames();renderBoardResults();centralNavigation?.refresh();refreshOfficialResults();};
$('competition').onchange=$('season').onchange=()=>changeCurrentSelection();
$('save').onclick=()=>!publicSharedOnly&&!sharedPolicy&&persist('Palpites e campinhos salvos neste navegador.');
$('export').onclick=()=>{
  if(publicSharedOnly)return false;
  const url=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));const anchor=element('a');anchor.href=url;anchor.download=`catimba-${new Date().toISOString().slice(0,10)}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);$('backup-status').textContent='Histórico exportado com palpites, campeões, convidados e campinhos.';
};
$('import').onchange=async()=>{
  if(publicSharedOnly)return false;
  const file=$('import').files[0];if(!file)return;
  try {
    if(file.size>5_000_000)throw new Error('large');
    const serialized=await file.text();if(publicSharedOnly)return false;
    let imported=JSON.parse(serialized);
    if(isRecord(imported)&&imported.version===undefined&&Object.keys(imported).length&&Object.entries(imported).every(([key,values])=>/^\d+-\d+$/.test(key)&&Array.isArray(values)&&values.length===6&&values.every(validScore)))imported=migrateLegacy(imported);
    if(!validateState(imported))throw new Error('format');
    imported.teamLineups??={};
    imported.tournamentChampions??={};
    localStorage.setItem(`catimba:before-import:${Date.now()}`,JSON.stringify(state));
    const saved=predictionStorage.writeState(imported,{replace:true});if(!saved.ok)throw Error('save');state=saved.state;loadSavedHistory({recover:false});syncLegacyFixture();$('backup-status').textContent='Histórico restaurado com gravação confirmada. A versão anterior ficou guardada neste navegador.';renderRounds();renderGames();renderPitch();renderMatchPitches();renderTitlePicks();renderComparisonPeople();renderSavedHistory();if(latestStandingsTables.length)renderStandings(latestStandingsTables);if(hasUnloadedSavedFixtures())void ensureCalendar();
  } catch { $('backup-status').textContent='Não foi possível restaurar. Use um arquivo de histórico do Catimba exportado nesta versão. Seus palpites atuais foram mantidos.'; }
  $('import').value='';
};

let standingsRequest=0;
function collectTables(node,season) {
  const tables=[];
  if(node.standings?.entries?.length&&String(node.standings.season)===season)tables.push({name:node.name||'',entries:node.standings.entries});
  if(node.entries?.length&&String(node.season)===season)tables.push({name:node.name||'',entries:node.entries});
  for(const child of node.children||[])tables.push(...collectTables(child,season));
  return tables;
}
function renderStandings(tables) {
  if($('competition').value!=='brasileirao'||$('standings-season').value==='2025')return;
  standingsRenderPending=false;
  const previousDetails=captureStandingDetails($('standings'));
  $('standings').replaceChildren();
  const season=$('standings-season').value,view=$('standings-view').value;
  if(view==='confrontation'){
    syncPredictionShortcuts();$('comparison-person-label').hidden=true;$('comparison-status').hidden=true;$('zone-legend').replaceChildren();
    $('standings-title').textContent='Confronto de tabelas · Real × Carlinhos × Tiba';
    renderPredictionComparison($('standings'),{tables,fixtures,predictions:confirmedPredictionSource(),officialResults,season,publicConfirmedOnly:publicSharedOnly,hasServerSnapshot:sharedPolicy?.view.hasServerSnapshot===true});
    $('zone-explanation').textContent=publicSharedOnly?'Comparações das rodadas 37 e 38 com os palpites publicados. Sem palpite confirmado ou dados para projetar, a coluna permanece vazia.':'Simulações independentes das rodadas 37 e 38 do Brasileirão. Sem placares completos e dados válidos, a simulação mantém a referência real.';applyRegionalTableFilter();return;
  }
  const participant=predictionParticipants().find(person=>person.id===$('comparison-person').value)||predictionParticipants()[0];
  if(publicSharedOnly&&view!=='real'&&(!sharedPolicy?.view.hasServerSnapshot||!publicConfirmedCount(participant.id,{season}))){$('comparison-person-label').hidden=true;$('comparison-status').hidden=true;$('zone-legend').replaceChildren();$('standings-title').textContent=`Palpites publicados de ${participant.name} · ${season}`;$('standings').append(element('p',sharedPolicy?.view.hasServerSnapshot?`${participant.name} ainda não publicou palpites nesta temporada.`:'Os palpites publicados ainda não estão disponíveis nesta consulta.','empty'));$('zone-explanation').textContent='A tabela real permanece disponível na área Tabelas.';return;}
  syncPredictionShortcuts();
  $('comparison-person-label').hidden=view==='real';
  $('comparison-status').hidden=view==='real';
  $('standings-title').textContent=view==='real'?`Classificação real do Brasileirão Série A · ${season}`:`${view==='comparison'?'Tabela real × palpites':'Tabela dos palpites'} · ${participant.name} · ${season}`;
  $('zone-legend').replaceChildren();
  if(season==='2026')for(const [label,type] of [['Libertadores','libertadores'],['Sul-Americana','sulamericana'],['Vagas a confirmar','pending'],['Rebaixamento','relegation']])$('zone-legend').append(element('span',label,`zone-key zone-key--${type}`));
  const zoneOptions={season,libertadoresWinner:officialResults['libertadores:2026:final:palmeiras-estudiantes']?.winner||null,copaWinner:officialResults['copa-brasil:2026:final:gremio-palmeiras']?.winner||null};
  function zoneCell(zone,confirmed,details,teamName,context) {
    const direct=confirmed?.destinations.find(value=>value.startsWith('Libertadores'));
    const paragraphs=[direct||zone?.label||'Critérios de vagas a conferir'],tags=[];
    if(zone)paragraphs.push(direct?'Classificação confirmada.':'Projeção pela posição atual; depende das condições e das decisões das copas.');
    if(confirmed?.destinations.length)paragraphs.push(`Vagas confirmadas: ${confirmed.destinations.join(' · ')}.`);
    if(zone?.copa2027){const guaranteed=confirmed?.destinations.some(value=>value.startsWith('Copa do Brasil'));tags.push('Copa do Brasil 2027');paragraphs.push(guaranteed?'Participação na Copa do Brasil via permanência na Série A já assegurada pelos pontos.':'Projeção de Copa do Brasil via permanência na Série A; sobrepõe-se às vagas continentais.');}
    const cell=element('td',undefined,'standing-zone standings-status');cell.append(details.createButton({teamName,context,paragraphs,tags}));
    return cell;
  }
  for(const group of tables) {
    const supplementary=[];
    if(tables.length>1)$('standings').append(element('h3',group.name||'Grupo'));
    const rows=group.entries.map((entry,i)=>{const stats=Object.fromEntries((entry.stats||[]).map(stat=>[stat.name,stat.value??stat.displayValue]));return{teamId:String(entry.team?.id||''),teamName:entry.team?.displayName||entry.team?.name||'—',rank:Number(stats.rank??i+1),stats};}).sort((a,b)=>a.rank-b.rank);
    const champion=view==='projection'?null:brazilChampion(rows,{season});
    const confirmed=confirmedBrazilDestinations(rows,{season,libertadoresWinner:zoneOptions.libertadoresWinner});
    if(champion){
      const banner=element('div',undefined,'champion-banner');banner.append(element('strong',`🏆 ${champion.teamName} · campeão brasileiro ${season}`),element('p',champion.completed?'Campeonato encerrado.':'Campeão definido; o campeonato ainda tem jogos.'),element('p',champion.explanation));
      const link=element('a','Conferir a confirmação do título');link.href=champion.sourceUrl;link.target='_blank';link.rel='noopener noreferrer';banner.append(link);supplementary.push(banner);
    }
    if(view!=='projection'){
      const classified=Object.entries(confirmed).filter(([,value])=>value.destinations.length);
      if(classified.length){const details=element('details',undefined,'qualified-list');details.append(element('summary',`Classificados com vagas já asseguradas · ${classified.length} times`));const table=element('table');const head=element('thead'),tr=element('tr');for(const text of ['Time','Competições confirmadas']){const th=element('th',text);th.scope='col';tr.append(th);}head.append(tr);table.append(head);const body=element('tbody');for(const [team,info] of classified){const row=element('tr');row.append(element('td',team),element('td',info.destinations.join(' · ')));body.append(row);}table.append(body);details.append(table);supplementary.push(details);}
    }
    const projection=view==='real'?null:projectStandings(rows,{fixtures,predictions:confirmedPredictionSource(),participantId:participant.id,officialResults,season});
    if(publicSharedOnly&&projection&&!projection.appliedCount){const published=publicConfirmedCount(participant.id,{season});$('standings').append(element('p',published?`${published} ${published===1?'palpite publicado':'palpites publicados'} de ${participant.name}; aguardando dados confirmados para calcular esta projeção.`:`${participant.name} ainda não publicou palpites nesta temporada.`,'empty'));continue;}
    if(projection&&!projection.appliedCount){
      const completedPicks=fixtures.filter(game=>game.competition==='brasileirao'&&game.season===season&&['37','38'].includes(game.round)&&completePair(confirmedPredictionSource()[game.id]?.[participant.id])).length;
      const notice=element('div',undefined,'prediction-table-notice');
      notice.append(element('strong',completedPicks?'Aguardando dados para aplicar os palpites.':`Nenhum placar completo de ${participant.name} foi encontrado para as rodadas 37 e 38 ${sharedPolicy?'na sala compartilhada':'neste navegador'}.`),element('p','Enquanto nenhum palpite for aplicado, as posições e os pontos abaixo permanecem iguais aos da tabela real.'));
      const link=element('a',sharedPolicy?'Conferir meus palpites compartilhados':'Conferir os palpites guardados');link.href=sharedPolicy?'#predictions-section':'#saved-history-title';notice.append(link);$('standings').append(notice);
    }
    const projectedRows=projection?.rows||rows;
    const realZones=projectZones(rows,zoneOptions),predictedZones=projectZones(projectedRows,zoneOptions);
    const details=createStandingDetails(document);
    const table=element('table',undefined,view==='comparison'?'standings-table comparison-table':'standings-table'),caption=element('caption',view==='real'?`Tabela real · Brasileirão Série A ${season}`:`${view==='comparison'?'Comparação com a tabela real':'Simulação dos palpites'} · ${participant.name}`),thead=element('thead'),header=element('tr');
    const labels=view==='comparison'?['Time','Pos. real','Pos. palpite','Pts reais','Pts palpite','Dif. pts','Situação real','Situação do palpite']:['Pos.','Time','Pts','J','V','E','D','SG','Situação'];
    labels.forEach((h,index)=>{const teamIndex=view==='comparison'?0:1,rankIndex=view==='comparison'?1:0,statusIndex=view==='comparison'?6:8,pointsIndices=view==='comparison'?[3,4]:[2];const className=index===teamIndex?'standings-team':index===rankIndex?'standings-rank':index>=statusIndex?'standings-status':`standings-stat${pointsIndices.includes(index)?' standings-points':''}`;const th=element('th',h,className);th.scope='col';header.append(th);});thead.append(header);table.append(caption,thead);
    const body=element('tbody');
    const displayRows=view==='real'?rows:projectedRows;
    for(const item of displayRows){
      const {rank,teamName,stats}=item,zone=(view==='real'?realZones:predictedZones)[teamName],row=element('tr',undefined,zone?`zone-${zone.type}`:undefined);
      const actual=rows.find(real=>real.teamName===teamName);
      row.dataset.teamId=actual?.teamId||item.teamId||'';row.dataset.teamName=teamName;
      if(view==='comparison'){
        const diff=Number(stats.points)-Number(actual.stats.points),movement=actual.rank-rank;
        [teamName,actual.rank,`${rank}${item.tied?'*':''}${movement?` (${movement>0?'↑':'↓'}${Math.abs(movement)})`:''}`,actual.stats.points,stats.points,`${diff>0?'+':''}${diff}`].forEach(value=>row.append(element('td',String(value))));
        row.append(zoneCell(realZones[teamName],confirmed[teamName],details,teamName,'Tabela real'),zoneCell(zone,null,details,teamName,`Palpites de ${participant.name}`));
      }else{
        [view==='projection'&&item.tied?`${rank}*`:rank,teamName,stats.points,stats.gamesPlayed,stats.wins,stats.ties,stats.losses,stats.pointDifferential??stats.goalDifference].forEach(value=>row.append(element('td',value===undefined?'—':String(value))));
        row.append(zoneCell(zone,view==='real'?confirmed[teamName]:null,details,teamName,view==='real'?'Tabela real':`Palpites de ${participant.name}`));
      }
      const teamIndex=view==='comparison'?0:1,teamCell=element('th',undefined,'standings-team');teamCell.scope='row';
      const teamLine=element('span',undefined,'standings-team-line'),newsButton=createClubNewsButton(document,teamName,{provider:'espn',teamId:actual?.teamId||item.teamId});teamLine.append(newsButton||element('span',teamName));teamCell.append(teamLine);row.replaceChildren(...Array.from(row.children).map((child,index)=>index===teamIndex?teamCell:child));
      for(let index=0;index<row.children.length;index++)if(index!==teamIndex&&!row.children[index].className.includes('standing-zone'))row.children[index].className=index===(view==='comparison'?1:0)?'standings-rank':'standings-stat';
      row.children[view==='comparison'?3:2].className+=' standings-points';
      if(champion?.teamName===teamName){const badge=element('span','🏆','standings-champion-mark');badge.title=`Campeão real do Brasileirão ${season}`;badge.setAttribute('role','img');badge.setAttribute('aria-label',badge.title);teamLine.append(badge);}
      body.append(row);
    }
    table.append(body);const scroll=element('div',undefined,'table-scroll standings-scroll');scroll.tabIndex=0;scroll.setAttribute('tabindex','0');scroll.setAttribute('role','region');scroll.setAttribute('aria-label',`${caption.textContent}. Deslize para ver todas as colunas.`);scroll.append(table);$('standings').append(scroll,details.element,...supplementary);
    if(projection){
      const count=projection.appliedCount||0,played=projection.completedCount||0;
      $('comparison-status').textContent=`Simulação de ${participant.name}: ${count} palpite${count===1?'':'s'} aplicado${count===1?'':'s'} nas rodadas 37 e 38.${played?` Em ${played} jogo${played===1?' já realizado, o resultado real foi substituído':'s já realizados, os resultados reais foram substituídos'} pelo palpite nesta cópia.`:''}${projection.pendingCount?` ${projection.pendingCount} jogo${projection.pendingCount===1?' aguarda':'s aguardam'} palpite completo ou dados válidos.`:''}${projection.skippedCount?' Jogos ao vivo ficam fora do cálculo.':''}${!count?' Preencha os placares em “Bora palpitar!” e atualize os resultados.':''}${projection.tied?' * Desempate pendente: confronto direto, cartões ou outros dados não disponíveis; ordem real mantida como referência.':''} Projeção parcial; a tabela real permanece separada.`;
    }
  }
  $('zone-explanation').textContent=season==='2026'?`Vagas para 2027: projeção com ${view==='real'?'a classificação atual':'as posições de cada tabela'} e os desfechos possíveis das finais. Copa do Brasil é uma indicação sobreposta via permanência na Série A; outras vias de entrada também existem.`:'As regras de vagas desta temporada serão conferidas antes de marcar as zonas.';
  applyRegionalTableFilter();
  restoreStandingDetails($('standings'),previousDetails);
}
function renderIntercontinentalCalendar(calendar){
  if(calendar?.competition!=='intercontinental'||String(calendar.season)!==$('standings-season').value)return;
  const section=element('section',undefined,'intercontinental-calendar');section.id='intercontinental-calendar';
  section.append(element('h3','Calendário da Intercontinental'));
  const note=element('p',calendar.error||(calendar.stale?'Agenda guardada; não foi possível atualizar a fonte.':'Agenda e fases informadas pela ESPN. Os participantes ainda indefinidos estão identificados abaixo.'));
  section.append(note);
  if(calendar.fixtures?.length){
    const scroll=element('div',undefined,'table-scroll');scroll.tabIndex=0;scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Calendário da Intercontinental. Deslize para consultar os horários.');
    const table=element('table'),caption=element('caption',`Copa Intercontinental da FIFA · ${calendar.season}`),head=element('thead'),headers=element('tr');
    for(const text of ['Fase','Confronto','Brasília','Lisboa']){const th=element('th',text);th.scope='col';headers.append(th);}head.append(headers);table.append(caption,head);
    const body=element('tbody'),format=zone=>new Intl.DateTimeFormat('pt-BR',{timeZone:zone,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
    for(const game of calendar.fixtures){
      const row=element('tr'),home=competitionParticipantDisplay(game,'home'),away=competitionParticipantDisplay(game,'away'),match=element('td'),link=element('a',`${home.label} × ${away.label}`);
      link.href=`https://www.espn.com.br/futebol/partida/_/jogoId/${game.eventId}`;link.target='_blank';link.rel='noopener noreferrer';match.append(link);
      row.append(element('td',game.roundLabel),match,element('td',format('America/Sao_Paulo').format(new Date(game.kickoff))),element('td',format('Europe/Lisbon').format(new Date(game.kickoff))));body.append(row);
    }
    table.append(body);scroll.append(table);section.append(scroll);
  }else section.append(element('p','Nenhum confronto validado nesta consulta. Tente atualizar a agenda.'));
  $('standings').append(section);
}

async function refreshStandings({reset=false}={}) {
  const request=++standingsRequest,competition=$('competition').value,season=$('standings-season').value;
  syncPredictionShortcuts();
  const brazil=competition==='brasileirao'&&season!=='2025';
  $('standings-view').closest('label').hidden=!brazil;
  document.querySelector('.zone-rules').hidden=!brazil;
  $('board-round').closest('label').hidden=!brazil;
  if(!brazil){
    $('comparison-person-label').hidden=true;$('comparison-status').hidden=true;
    $('standings').replaceChildren();$('zone-legend').replaceChildren();$('zone-explanation').textContent='';$('standings-source').replaceChildren();
    $('standings-title').textContent=`Classificação · ${names[competition]} ${competitionSeasonLabel(competition,season)}`;
    $('standings-status').textContent=`Consultando ${names[competition]} ${season}…`;$('refresh-standings').disabled=true;
    try{
      const [data,calendar]=await Promise.all([fetchChampionshipStandings({competition,season,force:true}),competition==='intercontinental'?fetchCompetitionCalendar({competition,season,force:true}):Promise.resolve(null)]);
      if(request!==standingsRequest)return;
      $('standings-title').textContent=`${data.kind==='knockout'?'Fases e confrontos':'Classificação'} · ${names[competition]} ${competitionSeasonLabel(competition,season)}`;
      renderChampionshipStandings($('standings'),data);
      if(calendar)renderIntercontinentalCalendar(calendar);
      applyRegionalTableFilter();
      $('standings-status').textContent=data.stale?'Consulta indisponível; a cópia guardada está identificada abaixo.':data.kind==='unavailable'?'A fonte não forneceu uma tabela válida para esta seleção.':'Tabela e fase informadas pela fonte do campeonato.';
    }catch{if(request===standingsRequest)$('standings-status').textContent='Não foi possível consultar este campeonato agora. Tente atualizar.';}
    finally{if(request===standingsRequest)$('refresh-standings').disabled=false;}
    return;
  }
  if(reset||!latestStandingsTables.length){
    latestStandingsTables=[];
    $('comparison-status').hidden=true;$('comparison-status').textContent='';
    $('standings').replaceChildren();
    $('zone-legend').replaceChildren();$('zone-explanation').textContent='';
  }
  $('standings-source').replaceChildren();
  const url=`https://site.web.api.espn.com/apis/v2/sports/soccer/${leagues[competition]}/standings?season=${season}`;
  const cacheKey=`catimba:standings:${competition}:${season}`;
  $('standings-status').textContent=`Consultando ${names[competition]} ${season}…`;$('refresh-standings').disabled=true;
  const source=element('a','Fonte da classificação: ESPN');source.href=`https://www.espn.com.br/futebol/classificacao/_/liga/${leagues[competition]}/temporada/${season}`;source.target='_blank';source.rel='noopener noreferrer';$('standings-source').append(source);
  try {
    const response=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('http');
    const data=await response.json();
    if(String(data.season?.year??data.season)!==season)throw new Error('season');
    const tables=collectTables(data,season);if(!tables.length)throw new Error('empty');
    if(request!==standingsRequest)return;
    const fetchedAt=new Date().toISOString();latestStandingsTables=tables;requestStandingsRender();
    $('standings-status').textContent=`Classificação ${season} consultada em ${dateLabel(fetchedAt,'Europe/Lisbon')} (Lisboa).`;
    try{localStorage.setItem(cacheKey,JSON.stringify({season,tables,fetchedAt}));}catch{}
  } catch {
    if(request!==standingsRequest)return;
    let cache;try{cache=JSON.parse(localStorage.getItem(cacheKey));}catch{}
    if(cache?.season===season&&Array.isArray(cache.tables)&&cache.tables.length&&Number.isFinite(Date.parse(cache.fetchedAt))) {
      latestStandingsTables=cache.tables;requestStandingsRender();$('standings-status').textContent=`Sem conexão com a fonte agora. Exibindo cópia de ${dateLabel(cache.fetchedAt,'Europe/Lisbon')} (Lisboa). Tente atualizar.`;
    } else $('standings-status').textContent=season==='2027'?'A fonte ainda não forneceu uma classificação válida de 2027. Atualize quando a temporada estiver disponível.':'Não foi possível consultar a classificação agora. Tente atualizar ou abra o link da fonte abaixo.';
  } finally { if(request===standingsRequest)$('refresh-standings').disabled=false; }
}
$('refresh-standings').onclick=()=>autoRefreshController?.refresh();
$('standings-season').onchange=()=>{$('season').value=$('standings-season').value;changeCurrentSelection();};
$('board-round').onchange=()=>{renderBoardResults();refreshOfficialResults();};
$('standings-view').onchange=()=>{if(latestStandingsTables.length)renderStandings(latestStandingsTables);else $('comparison-person-label').hidden=$('standings-view').value==='real';syncTableMatchdayContext();};
$('comparison-person').onchange=()=>{if(latestStandingsTables.length)renderStandings(latestStandingsTables);};
// The portal's static mode attribute selects a readonly startup, never an identity.
// This placeholder is installed before the first games/standings render and before any SDK wait.
if(publicSharedOnly)getSharedPicksHooks().installSharedPolicy({fixtureIds:canonicalSharedFixtures().filter(game=>game.competition==='brasileirao'&&game.season==='2026'&&/^brasileirao:2026:(?:cbf|espn):\d+$/.test(game.id)).map(game=>game.id),publicSharedOnly:true,canEdit:()=>false,onDraft:()=>false});
configureCompetitions();
tableMatchdayController=mountTableMatchday($('table-matchday-room'),{opener:$('table-matchday-open')});
document.addEventListener('visibilitychange',syncTableMatchdayContext);
const initialSectionParams=new URLSearchParams(location.search),initialLegacySection=!initialSectionParams.has('secao')?({'#predictions-section':'picks','#central-navigation':'tables','#pitch':'pitches','#players-section':'players'}[location.hash]):null;
activateSiteSection(initialSectionParams.get('tv')==='1'?'tv':initialLegacySection||initialClubRoute.section,{scroll:false,refresh:false,preserveBroadcast:true,updateHistory:false});
renderOriginalLineups();renderMatchPitches();
renderComparisonPeople();renderRounds();renderGames();renderPitch();renderTitlePicks();renderBoardResults();renderSavedHistory();
const initialPredictionRecovery=restoreAdditionalPredictions();
autoRefreshController=startAutoRefresh({refreshResults:refreshOfficialResults,refreshStandings});
liveMatchView=mountLiveMatch($('live-match-panel'),{fixture:fixtures.find(game=>game.eventId==='401912519'),onRefresh:()=>liveMatchRefresh?.refresh()});
liveMatchRefresh=startAutoRefresh({refreshResults:refreshLiveMatch,refreshStandings:async()=>{},resultInterval:30000});
const xGallery=mountXGallery($('live-match-panel').querySelector('.live-match'),{posts:officialXPosts});
const archive=element('details');archive.id='final-archive';
const archiveSummary=element('summary','Final da Libertadores · ver detalhes');archiveSummary.id='final-archive-summary';
const finalPanel=$('live-match-panel').querySelector('.live-match');archive.append(archiveSummary,finalPanel,$('final-preview'));$('live-match-panel').append(archive);
centralNavigation=mountCentralNavigation({container:$('central-navigation'),filters:document.querySelector('#predictions-section .filters'),onNavigate:navigateCentral});
document.addEventListener('catimba:club-selected',event=>setSelectedClubContext(event.detail));
document.addEventListener('catimba:competition',event=>{
  const detail=event.detail||{};if(!COMPETITION_BY_ID[detail.competition])return;
  $('competition-area').value=COMPETITION_BY_ID[detail.competition].region;$('competition-region').value='';$('competition-state').value='';$('competition-city').value='';configureCompetitions();$('competition').value=detail.competition;if(/^202[567]$/.test(String(detail.season)))$('season').value=String(detail.season);$('standings-view').value='real';activateSiteSection('tables',{preserveStandings:true,refresh:false});changeCurrentSelection();$('standings-board').scrollIntoView({block:'start'});
});
document.addEventListener('catimba:club-news',()=>navigateCentral('news'));
for(const button of $('standings-switcher').querySelectorAll('[data-standings-shortcut]'))button.addEventListener('click',()=>navigateCentral(`brasileirao-${button.dataset.standingsShortcut}`));
syncPredictionShortcuts();
matchExplorer=mountMatchExplorer($('match-explorer'),{fixtures:currentFixtures(),getResults:()=>officialResults});
void loadOfficialTeamRegions().then(()=>{applyRegionalTableFilter();mountLiveTV($('live-tv-room'),{getOfficialLinks:getOfficialFootballLinks});});mountChronicles($('chronicles-room'));void mountOfficialBorderos($('borderos-room'));
for(const button of document.querySelectorAll('[data-edit-prediction-round]'))button.addEventListener('click',()=>{
  $('competition-area').value='Brasil';$('competition-region').value='';$('competition-state').value='';$('competition-city').value='';configureCompetitions();$('competition').value='brasileirao';$('season').value='2026';changeCurrentSelection({round:button.dataset.editPredictionRound});$('predictions-section').scrollIntoView({block:'start',behavior:'instant'});
});
broadcastController=mountBroadcastMode({panel:$('live-match-panel'),gallery:xGallery,onNavigate:navigateCentral,onChange:enabled=>{
  if(enabled){archiveWasOpen=archive.open;archive.open=true;}else archive.open=archiveWasOpen;
  liveMatchRefresh.setBackgroundUpdates(enabled);
}});
$('refresh-calendar').onclick=()=>ensureCalendar({force:true});
if(hasUnloadedSavedFixtures())void ensureCalendar();
if(new URLSearchParams(location.search).get('transmissao')!=='1'&&location.hash==='#central-navigation')$('central-navigation').scrollIntoView({block:'start'});

function navigateCentral(key){
  broadcastController?.exit();
  if(document.body.classList.contains('is-recording-mode'))setRecordingMode(false);
  centralNavigation?.setActive(key);
  if(['brasileirao-real','brasileirao-carlinhos','brasileirao-tiba'].includes(key)){
    const shortcut=key.slice('brasileirao-'.length),changed=$('competition').value!=='brasileirao'||$('season').value!=='2026';
    $('competition-area').value='Brasil';configureCompetitions();
    $('competition').value='brasileirao';$('season').value='2026';$('standings-season').value='2026';
    $('standings-view').value=shortcut==='real'?'real':'projection';
    if(shortcut!=='real')$('comparison-person').value=shortcut;
    activateSiteSection(shortcut==='real'?'tables':'picks',{preserveStandings:true,refresh:false,scroll:false});
    if(changed)changeCurrentSelection();
    else if(latestStandingsTables.length)renderStandings(latestStandingsTables);
    else void refreshStandings({reset:true});
    syncPredictionShortcuts();$('standings-switcher').scrollIntoView({block:'start',behavior:'instant'});return;
  }
  const route={table:'tables',clubs:'tables',history:'picks',chronicles:'picks',news:'news',predictions:'picks',tv:'tv',players:'players',pitches:'pitches',images:'tables',final:'tables'}[key];if(route)activateSiteSection(route,{scroll:false});
  if(key==='history')$('prediction-history-details').open=true;
  const targets={table:$('standings-board'),clubs:$('clubs-section'),history:$('saved-history-title'),tv:$('live-tv-section'),chronicles:$('chronicles-section'),news:$('noticias'),predictions:$('predictions-section'),players:$('players-section'),pitches:$('pitch'),images:$('live-match-panel').querySelector('.x-gallery'),final:$('live-match-panel')};
  if(key==='images'||key==='final')$('final-archive').open=true;
  if(key==='pitches'){const ownPitch=$('pitch').querySelector('details');if(ownPitch)ownPitch.open=true;}
  const target=targets[key]||$('central-navigation');
  target.scrollIntoView({block:'start',behavior:'instant'});
}
/** Read-only migration access to this app instance; the backup module verifies storage itself. */
export function getDomainMigrationHooks(){
  return Object.freeze({
    getCurrentState(){return JSON.parse(JSON.stringify(state));},
    validateState(value){return validateState(value);},
    async flush(){
      await initialPredictionRecovery;
      let pending=predictionStorage.flush();
      for(;;){
        const result=await pending;
        if(result?.ok===false)throw new Error(`Prediction queue did not drain: ${result.reason||'unavailable'}`);
        const next=predictionStorage.flush();
        if(next===pending)break;
        pending=next;
      }
      // The storage queue may settle with undefined after handling a failed replica
      // write. Draining it is not readback or a claim that data was persisted.
      return {drained:true,replicaWriteConfirmed:null};
    }
  });
}
export function setSelectedClubContext(detail){
  const club=getNewsClub(detail?.clubId);
  if(!club){selectedClubContext=null;return null;}
  const memberships=(club.memberships||[]).map(row=>typeof row==='string'?{competition:row}:row);
  const membership=memberships.find(row=>row?.competition===detail.competition)||memberships[0]||club;
  const competition=membership.competition;
  selectedClubContext={clubId:club.id,competition:COMPETITION_BY_ID[competition]?competition:null,season:/^202[567]$/.test(String(detail.season))?String(detail.season):String(membership.season||club.season||'2026')};
  return selectedClubContext;
}
export function activateSiteSection(section,{scroll=true,preserveStandings=false,refresh=true,preserveBroadcast=false,updateHistory=true}={}){
  if(!['tables','picks','news','tv','players','pitches'].includes(section))section='news';siteSection=section;
  if(!preserveBroadcast)broadcastController?.exit();if(document.body.classList.contains('is-recording-mode'))setRecordingMode(false);
  for(const node of document.querySelectorAll('[data-site-sections]'))node.hidden=!node.dataset.siteSections.split(' ').includes(section);
  siteNavigation?.setActive(section);document.body.dataset.siteSection=section;
  if((section==='tables'||section==='picks')&&!preserveStandings){
    if(section==='picks'){$('competition-area').value='Brasil';$('competition-region').value='';$('competition-state').value='';$('competition-city').value='';configureCompetitions();$('competition').value='brasileirao';$('season').value='2026';$('standings-season').value='2026';$('standings-view').value='confrontation';}
    else {$('standings-view').value='real';if(selectedClubContext&&COMPETITION_BY_ID[selectedClubContext.competition]){$('competition-area').value=COMPETITION_BY_ID[selectedClubContext.competition].region;$('competition-region').value='';$('competition-state').value='';$('competition-city').value='';configureCompetitions();$('competition').value=selectedClubContext.competition;$('season').value=String(selectedClubContext.season||'2026');$('standings-season').value=$('season').value;}}
    if(refresh)changeCurrentSelection();
  }
  $('board-title').textContent=section==='picks'?'Confronto de palpites':'Tabelas e classificação';
  if(!preserveBroadcast&&updateHistory)navigateArea(section);
  if(scroll)(section==='news'?$('noticias'):section==='picks'?$('standings-board'):section==='tv'?$('live-tv-section'):$('clubs-section')).scrollIntoView({block:'start',behavior:'instant'});
  notifySharedSelection();
  syncTableMatchdayContext();
}
document.addEventListener('click',event=>{if(event.target.closest?.('a[href="#saved-history-title"]')){$('prediction-history-details').open=true;activateSiteSection('picks',{preserveStandings:true,refresh:false,scroll:false});}});
function syncTableMatchdayContext(){
  tableMatchdayController?.setContext({active:siteSection==='tables'&&(['intercontinental','copa-brasil'].includes($('competition').value)||$('standings-view').value==='real')&&!document.hidden,competition:$('competition').value,season:$('standings-season').value,date:tvBrazilDate()});
}
function syncPredictionShortcuts(){
  const eligible=$('competition').value==='brasileirao'&&$('season').value==='2026';
  $('standings-switcher').hidden=!eligible;
  const active=eligible?$('standings-view').value==='real'?'real':$('standings-view').value==='projection'?$('comparison-person').value:'':'';
  for(const button of document.querySelectorAll('[data-standings-shortcut]'))button.setAttribute('aria-pressed',String(button.dataset.standingsShortcut===active));
}
function hasUnloadedSavedFixtures(){
  const prefix=`${$('competition').value}:${$('season').value}:espn:`;
  const loadedIds=new Set(fixtures.map(game=>game.id));
  return [...Object.keys(state.predictions),...Object.keys(state.results)].some(id=>id.startsWith(prefix)&&!loadedIds.has(id));
}
function changeCurrentSelection({round}={}){
  syncSeasonLabels();
  $('standings-season').value=$('season').value;
  syncTableMatchdayContext();
  renderRounds();
  if(round&&[...$('round').options].some(option=>option.value===round))$('round').value=round;
  renderGames();renderTitlePicks();renderBoardResults();renderSavedHistory();
  refreshStandings({reset:true});refreshOfficialResults();
  centralNavigation?.refresh();
  if(hasUnloadedSavedFixtures()||!fixtures.some(game=>game.competition===$('competition').value&&game.season===$('season').value&&!game.archived))void ensureCalendar();
  else $('calendar-status').textContent='Você pode buscar o calendário completo deste campeonato sem apagar seus palpites.';
}
function syncSeasonLabels(){
  for(const id of ['season','standings-season'])for(const option of $(id).options){const year=option.getAttribute('value')||option.value;option.value=year;option.textContent=competitionSeasonLabel($('competition').value,year);}
}
function configureCompetitions(){
  const selected=$('competition').value||'brasileirao';$('competition').replaceChildren();
  const area=$('competition-area').value,brazil=area==='Brasil';for(const id of ['competition-region-label','competition-state-label','competition-city-label'])$(id).hidden=!brazil;
  const brazilRegion=brazil?$('competition-region').value:'';if(!brazil){$('competition-region').value='';$('competition-state').value='';$('competition-city').value='';}
  const previousUF=$('competition-state').value,previousCity=$('competition-city').value;
  $('competition-state').replaceChildren();const anyState=element('option','Todos os estados');anyState.value='';$('competition-state').append(anyState);for(const [uf,label] of Object.entries(STATE_NAMES).filter(([uf])=>!brazilRegion||STATE_REGIONS[uf]===brazilRegion)){const option=element('option',`${label} · ${uf}`);option.value=uf;$('competition-state').append(option);}$('competition-state').value=previousUF;
  const uf=brazil?$('competition-state').value:'';const cities=knownFootballCities().filter(city=>(!brazilRegion||city.region===brazilRegion)&&(!uf||city.uf===uf));$('competition-city').replaceChildren();const anyCity=element('option','Todas as cidades · onde a sede está confirmada');anyCity.value='';$('competition-city').append(anyCity);for(const city of cities){const option=element('option',`${city.city} · ${city.uf}`);option.value=city.city;$('competition-city').append(option);}$('competition-city').value=cities.some(city=>city.city===previousCity)?previousCity:'';
  const available=COMPETITIONS.filter(item=>(!area||item.region===area)&&(!brazilRegion||!item.brRegion||item.brRegion===brazilRegion)&&(!uf||!item.uf||item.uf===uf));
  for(const region of [...new Set(available.map(item=>item.region))]){
    const group=element('optgroup');group.label=region;
    for(const item of available.filter(item=>item.region===region)){const option=element('option',item.label);option.value=item.id;group.append(option);names[item.id]=item.label;leagues[item.id]=item.league;}
    $('competition').append(group);
  }
  $('competition').value=available.some(item=>item.id===selected)?selected:available[0]?.id||'brasileirao';syncSeasonLabels();
}
function applyRegionalTableFilter(){
  const selected=$('competition-region').value,selectedUF=$('competition-state').value,selectedCity=$('competition-city').value,filtered=Boolean(selected||selectedUF||selectedCity),rows=[...$('standings').querySelectorAll('tbody tr')];let visible=0,unknown=0;
  for(const row of rows){
    const shortcut=row.querySelector('[data-club-news]'),club=shortcut?getNewsClub(shortcut.dataset.clubNews):findNewsClub((row.dataset.teamName||row.children[0]?.textContent||'').replace(/\bsaf\b/gi,'').trim());
    const team={id:row.dataset.teamId||club?.espnId,name:row.dataset.teamName||club?.name,uf:row.dataset.teamUf||club?.uf,city:club?.city,provider:row.dataset.teamProvider},region=resolveTeamRegion(team),uf=resolveTeamUF(team),city=resolveTeamCity(team);
    row.hidden=Boolean((selected&&region!==selected)||(selectedUF&&uf!==selectedUF)||(selectedCity&&city!==selectedCity));if(!row.hidden)visible++;else if(!region||(selectedCity&&!city))unknown++;
  }
  for(const table of $('standings').querySelectorAll('table')){const members=[...table.querySelectorAll('tbody tr')];table.hidden=Boolean(filtered&&members.length&&members.every(row=>row.hidden));}
  $('standings-region-status').textContent=filtered?`${[BRAZIL_REGIONS[selected],selectedUF,selectedCity].filter(Boolean).join(' · ')} · ${visible} linha${visible===1?'':'s'} com clube da seleção.${unknown?' Clubes sem origem confirmada para este filtro não são exibidos.':''} A classificação mantém as posições da tabela completa.`:'';
}
for(const id of ['competition-area','competition-region','competition-state','competition-city'])$(id).addEventListener('change',()=>{if(id==='competition-area'){$('competition-region').value='';$('competition-state').value='';$('competition-city').value='';}if(id==='competition-region'){$('competition-state').value='';$('competition-city').value='';}if(id==='competition-state')$('competition-city').value='';if(id==='competition-city'){const city=knownFootballCities().find(city=>city.city===$('competition-city').value);if(city){$('competition-region').value=city.region;$('competition-state').value=city.uf;}}configureCompetitions();changeCurrentSelection();});
function fixtureDateKey(game){
  const parts=new Intl.DateTimeFormat('en',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(game.kickoff));
  const part=key=>parts.find(value=>value.type===key)?.value;
  return `${game.competition}:${game.season}:${part('year')}-${part('month')}-${part('day')}:${canonicalTeamKey(game.home)}:${canonicalTeamKey(game.away)}`;
}
async function ensureCalendar({force=false}={}){
  const request=++calendarRequest,competition=$('competition').value,season=$('season').value;
  $('refresh-calendar').disabled=true;$('calendar-status').textContent=`Buscando jogos de ${names[competition]} ${season}…`;
  try{
    const data=await fetchCompetitionCalendar({competition,season,force});
    if(request!==calendarRequest||competition!==$('competition').value||season!==$('season').value)return;
    const identities=new Map(fixtures.filter(game=>!game.archived&&game.kickoff).map(game=>[fixtureDateKey(game),game]));
    for(const game of data.fixtures){
      const existing=fixtures.find(item=>item.id===game.id||item.eventId===game.eventId)||identities.get(fixtureDateKey(game));
      if(existing){if(!existing.eventId)existing.eventId=game.eventId;}
      else{fixtures.push(game);identities.set(fixtureDateKey(game),game);}
    }
    $('calendar-status').textContent=data.error||`${data.fixtures.length} jogos informados pela fonte${data.stale?' · cópia guardada':''}. Seus palpites anteriores foram mantidos.`;
    renderRounds();renderGames();renderBoardResults();renderSavedHistory();
    await refreshOfficialResults();
  }catch{if(request===calendarRequest)$('calendar-status').textContent='Não foi possível consultar o calendário agora. Os jogos e palpites já guardados continuam disponíveis.';}
  finally{if(request===calendarRequest)$('refresh-calendar').disabled=false;}
}
