import { fetchTVSchedule, tvBrazilDate } from './live-tv-data.js?v=d1207';
import { fetchLiveMatch } from './live-match-data.js?v=d1209';
import { mountMatchPitches, mountMatchEvents } from './match-pitches.js?v=d1207';
import { loadProbableLineups, selectMatchLineups, selectMatchState, matchTimes, readLayout, saveLayout, brazilDate } from './table-matchday-data.js?v=d1207';
import { competitionParticipantDisplay } from './competition-config.js?v=d1207';

const make = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
const safeLogo = value => { try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'a.espncdn.com' && /^\/i\/teamlogos\/soccer\//.test(url.pathname) && !url.username && !url.password ? url.href : null; } catch { return null; } };

/** Disclosure is mounted below the classification. No reads or requests occur until setContext. */
export function mountTableMatchday(container, { opener, fetchSchedule = fetchTVSchedule, fetchMatch = fetchLiveMatch, loadProbables = loadProbableLineups, mountPitch = mountMatchPitches, mountEvents = mountMatchEvents, now = () => Date.now(), storage } = {}) {
  if (!container) throw Error('matchday-container-required');
  let context = null, generation = 0, destroyed = false, games = [], selectedId = '', schedule = null, summary = null, probables = null;
  let pitch = null, renderedPitchKey = '', pendingPitch = null, refreshFlight = null, detailFlight = null, timer = null, rollover = null;
  let liveEvents = null, liveEventsKey = '';
  let localStorageRef = storage;
  const disclosure = make('details','table-matchday'), heading = make('summary','table-matchday__summary','Jogos de hoje e campinhos');
  const body = make('div','table-matchday__body'), intro = make('p','table-matchday__intro','Selecione um jogo para consultar a prévia ou o XI inicial informado. Ajustes de posição ficam somente neste navegador: não são sincronizados nem incluídos na cópia atual de dados.');
  const status = make('p','table-matchday__status','Aguardando a agenda de hoje.'); status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
  const controls = make('div','table-matchday__controls'), selectLabel = make('label','table-matchday__label','Jogo de hoje'), select = make('select','table-matchday__select'), update = make('button','table-matchday__refresh','Atualizar');
  update.type = 'button'; selectLabel.append(select); controls.append(selectLabel,update);
  const list = make('ul','table-matchday__games'), detail = make('section','table-matchday__detail'), detailTitle = make('h3','table-matchday__title'), detailStatus = make('p','table-matchday__detail-status'), eventsHost = make('div','table-matchday__events'), pitchHost = make('div','table-matchday__pitches');
  detail.append(detailTitle,detailStatus,eventsHost,pitchHost); body.append(intro,status,controls,list,detail); disclosure.append(heading,body); container.replaceChildren(disclosure); container.hidden = true;
  if (opener) { opener.hidden = true; opener.setAttribute('aria-controls',container.id || 'table-matchday-room'); opener.setAttribute('aria-expanded','false'); }

  function currentDate() { return tvBrazilDate(now()) || brazilDate(now()); }
  function eligible() { const date = currentDate(); return !destroyed && context?.active === true && ['brasileirao','copa-brasil','intercontinental'].includes(context.competition) && String(context.season) === date.slice(0,4) && (context.date || date) === date; }
  function visible() { return document.visibilityState !== 'hidden'; }
  function active() { return eligible() && visible(); }
  function signature() { return JSON.stringify([context?.competition,String(context?.season),currentDate()]); }
  function validRun(token,key) { return token === generation && active() && key === signature(); }
  function fixture() { return games.find(game => String(game.eventId) === selectedId); }
  function fixtureIdentity(game) { return JSON.stringify([game?.competition,String(game?.season),String(game?.eventId),Date.parse(game?.kickoff),String(game?.homeTeam?.id),String(game?.awayTeam?.id),game?.home,game?.away]); }
  function stopPitch() { if (pitch?.destroy) pitch.destroy(); else pitch?.remove?.(); pitch = null; renderedPitchKey = ''; pendingPitch = null; pitchHost.replaceChildren(); }
  function stopEvents() { liveEvents?.destroy(); liveEvents = null; liveEventsKey = ''; eventsHost.replaceChildren(); }
  function invalidate(clear = false) { generation++; refreshFlight = null; detailFlight = null; clearTimeout(timer); clearTimeout(rollover); timer = null; rollover = null; pendingPitch = null; if (clear) { stopPitch(); stopEvents(); games = []; selectedId = ''; schedule = null; summary = null; probables = null; list.replaceChildren(); select.replaceChildren(); detail.hidden = true; } }
  function storageForLayout() { if (localStorageRef !== undefined) return localStorageRef; try { localStorageRef = globalThis.localStorage; } catch { localStorageRef = null; } return localStorageRef; }
  function nextTimers() {
    clearTimeout(timer); clearTimeout(rollover);
    if (!active()) return;
    timer = setTimeout(() => { if (!active()) return syncContext(); refresh(); },60000);
    const tomorrow = new Date(`${currentDate()}T03:00:00Z`); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    rollover = setTimeout(() => { if (destroyed) return; if (context?.date) context = {...context,date:currentDate()}; invalidate(true); syncContext(); },Math.max(1,tomorrow.getTime() - now() + 5));
  }
  function syncContext() {
    const allowed = eligible(); container.hidden = !allowed; if (opener) opener.hidden = !allowed;
    if (!active()) { invalidate(!allowed); return; }
    nextTimers(); refresh();
  }
  function showPitch(teams, game, token, key) {
    if (!validRun(token,key) || !disclosure.open || !game || fixtureIdentity(game) !== fixtureIdentity(fixture())) return;
    const visualTeams = teams.map((team,index) => { const side = game[index === 0 ? 'homeTeam' : 'awayTeam']; return {...team,logoUrl:safeLogo(side?.logoUrl),espnId:String(side?.espnId || side?.id || '')}; });
    const pitchKey = JSON.stringify([game.eventId,game.kickoff,visualTeams.map(({fetchedAt,...team}) => team)]);
    if (pitch?.isInteracting?.()) { pendingPitch = {teams,game,token,key}; return; }
    const matchState = selectMatchState(game,summary);
    if (pitchKey === renderedPitchKey) { pitch?.updateMatchState?.(matchState); return; }
    stopPitch(); renderedPitchKey = pitchKey;
    const available = teams.filter(team => team.status !== 'unavailable');
    if (!available.length) { pitchHost.append(make('p','table-matchday__empty','Escalações ainda não informadas para este jogo. A agenda continuará sendo atualizada.')); return; }
    const layoutEdits = {};
    available.forEach(team => { const saved = readLayout(storageForLayout(),game,team); if (saved) layoutEdits[team.name] = saved; });
    pitch = mountPitch(pitchHost,visualTeams,{layoutOnly:true,layoutEdits,eventId:String(game.eventId),matchState,competitionLabel:context.competition === 'intercontinental' ? 'COPA INTERCONTINENTAL FIFA' : context.competition === 'copa-brasil' ? 'COPA DO BRASIL' : 'BRASILEIRÃO · SÉRIE A',kickoffLabel:`${matchTimes(game.kickoff).brazil} BR · ${matchTimes(game.kickoff).portugal} PT`,
      onLayoutSave(teamName,lineup) { if (!active() || !disclosure.open || fixtureIdentity(game) !== fixtureIdentity(fixture())) return false; const team = available.find(item => item.name === teamName); return Boolean(team && saveLayout(storageForLayout(),game,team,lineup)); },
      onInteractionChange(interacting) { if (!interacting && pendingPitch) { const pending = pendingPitch; pendingPitch = null; queueMicrotask(() => showPitch(pending.teams,pending.game,pending.token,pending.key)); } }
    });
  }
  function renderSelected() {
    const game = fixture(); detail.hidden = !game;
    if (!game) { stopPitch(); stopEvents(); return; }
    const time = matchTimes(game.kickoff), homeDisplay = competitionParticipantDisplay(game,'home'), awayDisplay = competitionParticipantDisplay(game,'away'); detailTitle.textContent = `${homeDisplay.label} × ${awayDisplay.label}`;
    const teams = selectMatchLineups(game,summary,probables,currentDate());
    const state = teams.map(team => `${team.name}: ${team.status === 'confirmed' ? 'XI inicial informado' : team.status === 'probable' ? 'provável' : 'escalação indisponível'}`).join(' · ');
    const matchState = selectMatchState(game,summary);
    detailStatus.textContent = `${time.brazil} BR · ${time.portugal} PT · ${matchState?.statusText || game.statusText || 'Agendado'}. ${homeDisplay.pending || awayDisplay.pending ? 'Participantes a definir; o campinho aguarda a confirmação das equipes.' : state}${probables?.warning ? `. ${probables.warning}` : ''}${matchState?.stale ? '. ESPN sem atualização nesta consulta; nenhuma confirmação antiga foi usada.' : ''}`;
    if (disclosure.open) {
      const eventKey = fixtureIdentity(game);
      if (liveEventsKey !== eventKey) { stopEvents(); liveEvents = mountEvents(eventsHost,{fixture:game}); liveEventsKey = eventKey; }
      liveEvents.update(matchState);
    }
    if (disclosure.open) showPitch(teams,game,generation,signature());
  }
  function renderAgenda() {
    status.textContent = `${schedule?.stale ? 'Agenda da última consulta desta data. ' : ''}${games.length ? `${games.length} jogos hoje. Horários de Brasília (BR) e Portugal (PT).` : schedule?.message || 'Sem jogos informados para hoje.'}`;
    const selection = selectedId; select.replaceChildren(); list.replaceChildren();
    for (const game of games) {
      const option = make('option','',`${competitionParticipantDisplay(game,'home').label} × ${competitionParticipantDisplay(game,'away').label}`); option.value = String(game.eventId); select.append(option);
      const item = make('li','table-matchday__game'), button = make('button','table-matchday__game-button'); button.type = 'button'; button.setAttribute('aria-pressed',String(game.eventId) === selection ? 'true' : 'false');
      const teams = make('span','table-matchday__game-teams');
      for (const side of ['home','away']) { const display = competitionParticipantDisplay(game,side), team = make('span','table-matchday__club'); const logo = display.pending ? null : safeLogo(game[`${side}Team`]?.logoUrl); if (logo) { const image = make('img','table-matchday__crest'); image.src = logo; image.alt = ''; image.width = 24; image.height = 24; image.loading = 'lazy'; team.append(image); } team.append(make('span','',display.label)); teams.append(team); }
      const time = matchTimes(game.kickoff); button.append(teams,make('span','table-matchday__game-time',`${time.brazil} BR · ${time.portugal} PT`),make('span','table-matchday__game-state',game.statusText || 'Agendado'));
      button.addEventListener('click',() => choose(game.eventId)); item.append(button); list.append(item);
    }
    select.value = selection; select.disabled = !games.length; update.disabled = Boolean(refreshFlight || detailFlight);
    if (opener) opener.textContent = games.length ? `Jogos de hoje (${games.length}) e campinhos` : 'Jogos de hoje e campinhos';
    renderSelected();
  }
  function choose(id) {
    if (!active() || String(id) === selectedId) return;
    generation++; detailFlight = null; refreshFlight = null; selectedId = String(id); summary = null; stopPitch(); stopEvents(); renderAgenda(); loadDetail();
  }
  async function loadDetail(force = false) {
    if (!active() || !disclosure.open || !fixture()) return;
    if (detailFlight) return detailFlight;
    const game = fixture(), token = generation, key = signature();
    if (['home','away'].some(side => competitionParticipantDisplay(game,side).pending)) { summary = null; probables = {dataset:null,stale:false,warning:''}; renderSelected(); return; }
    update.disabled = true;
    detailFlight = (async () => {
      const results = await Promise.allSettled([fetchMatch(game,{force}),context.competition === 'brasileirao' ? loadProbables({competition:context.competition,season:String(context.season),date:currentDate(),force}) : Promise.resolve({dataset:null,stale:false,warning:''})]);
      if (!validRun(token,key) || !disclosure.open || fixtureIdentity(game) !== fixtureIdentity(fixture())) return;
      summary = results[0].status === 'fulfilled' ? results[0].value : null;
      probables = results[1].status === 'fulfilled' ? results[1].value : {dataset:null,stale:true,warning:'Prévias indisponíveis nesta consulta.'};
      renderSelected();
    })().finally(() => { if (token === generation) { detailFlight = null; if (!refreshFlight) update.disabled = false; } }); return detailFlight;
  }
  async function refresh({force = false} = {}) {
    if (!active()) return;
    if (refreshFlight) return refreshFlight;
    const token = generation, key = signature(), date = currentDate(); update.disabled = true;
    refreshFlight = (async () => {
      try {
        const data = await fetchSchedule({competition:context.competition,date,force});
        if (!validRun(token,key)) return;
        if (data?.competition !== context.competition || data.date !== date || !Array.isArray(data.games)) throw Error('schedule-context-mismatch');
        schedule = data; const ids = new Set();
        games = data.games.filter(game => { const id = String(game?.eventId || ''); if (!/^\d+$/.test(id) || ids.has(id) || game.competition !== context.competition || String(game.season) !== String(context.season) || brazilDate(game.kickoff) !== date || !game.homeTeam?.id || !game.awayTeam?.id) return false; ids.add(id); return true; });
        if (!games.some(game => String(game.eventId) === selectedId)) { selectedId = String(games[0]?.eventId || ''); summary = null; stopPitch(); }
        renderAgenda(); await loadDetail(force);
      } catch { if (validRun(token,key)) { status.textContent = games.length ? 'Não foi possível atualizar a agenda. Mantida a última consulta desta data.' : 'Não foi possível consultar os jogos de hoje. Tente atualizar.'; update.disabled = false; } }
      finally { if (token === generation) { refreshFlight = null; update.disabled = false; nextTimers(); } }
    })(); return refreshFlight;
  }
  function onToggle() { if (opener) opener.setAttribute('aria-expanded',disclosure.open ? 'true' : 'false'); if (disclosure.open) { renderSelected(); loadDetail(); } else { generation++; detailFlight = null; refreshFlight = null; stopPitch(); stopEvents(); nextTimers(); } }
  function open() { if (!eligible()) return; disclosure.open = true; if (opener) opener.setAttribute('aria-expanded','true'); if (container.scrollIntoView) container.scrollIntoView({block:'start',behavior:'smooth'}); renderSelected(); loadDetail(); }
  const selectChange = () => choose(select.value), updateClick = () => refresh({force:true}), openClick = () => open(), visibility = () => { if (visible()) syncContext(); else invalidate(); };
  disclosure.addEventListener('toggle',onToggle); select.addEventListener('change',selectChange); update.addEventListener('click',updateClick); opener?.addEventListener('click',openClick); document.addEventListener('visibilitychange',visibility);
  return {
    setContext(value) { if (destroyed) return; const previous = JSON.stringify(context); context = {...value,season:String(value?.season || ''),date:value?.date || currentDate()}; if (previous !== JSON.stringify(context)) { invalidate(true); syncContext(); } },
    refresh,open,
    destroy() { if (destroyed) return; invalidate(true); destroyed = true; disclosure.removeEventListener('toggle',onToggle); select.removeEventListener('change',selectChange); update.removeEventListener('click',updateClick); opener?.removeEventListener('click',openClick); document.removeEventListener('visibilitychange',visibility); container.replaceChildren(); container.hidden = true; if (opener) { opener.hidden = true; opener.setAttribute('aria-expanded','false'); } }
  };
}
