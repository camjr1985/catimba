export const PROBABLES_REMOTE_URL = 'https://raw.githubusercontent.com/camjr1985/catimba/codex/sports-lineups-feed/probable-lineups-data.json';
export const LAYOUT_PREFIX = 'catimba:table-matchday-layout:v1:';
const MAX_BYTES = 2_000_000;
const clean = (value, max = 180) => typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null;
export const nameKey = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export function teamKey(value) {
  const key = nameKey(value);
  const groups = [['athleticopr','athleticoparanaense','atleticoparanaense'], ['atleticomg','atleticomineiro'], ['redbullbragantino','rbbragantino','bragantino'], ['vasco','vascodagama','crvascodagama'], ['botafogo','botafogofr'], ['gremio','gremioportoalegre'], ['corinthians','sccorinthianspaulista'], ['internacional','scinternacional'], ['palmeiras','sepalmeiras'], ['saopaulo','saopaulofc'], ['flamengo','crflamengo'], ['chapecoense','achapecoense'], ['coritiba','coritibafc'], ['cruzeiro','cruzeiroec'], ['mirassol','mirassolfc'], ['bahia','ecbahia'], ['vitoria','ecvitoria'], ['santos','santosfc'], ['remo','clubedoremo']];
  return groups.find(names => names.includes(key))?.[0] || key;
}
export function brazilDate(value = Date.now()) {
  try { const parts = new Intl.DateTimeFormat('en', { timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit' }).formatToParts(new Date(value)); return ['year','month','day'].map(key => parts.find(part => part.type === key)?.value).join('-'); } catch { return ''; }
}
export function validDate(value) { return typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T12:00Z`)) && new Date(`${value}T12:00Z`).toISOString().slice(0,10) === value; }
function iso(value) { return typeof value === 'string' && /^20\d{2}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value)); }
export function safeSource(value) {
  try { const url = new URL(value); if (url.protocol === 'https:' && !url.username && !url.password && !url.port && /(^|\.)(ge\.globo\.com|espn\.com|espn\.com\.br)$/.test(url.hostname)) return url.href; } catch {}
  return null;
}
function validTeam(team) {
  if (!team || !clean(team.name) || !clean(team.coach) || !clean(team.formation,80) || team.status !== 'probable' || !/^\d{2}\/\d{2}\/20\d{2}$/.test(team.asOf) || !validDate(team.asOf.split('/').reverse().join('-')) || !safeSource(team.sourceUrl) || !clean(team.sourceLabel,80) || !Array.isArray(team.players) || team.players.length !== 11 || !Array.isArray(team.bench) || team.bench.length > 40) return false;
  const names = new Set();
  const playerValid = player => { if (!player || !clean(player.name,100) || !clean(player.position,100) || !Number.isInteger(player.row) || player.row < 0 || player.row > 3 || names.has(nameKey(player.name))) return false; names.add(nameKey(player.name)); return player.alternatives === undefined || (Array.isArray(player.alternatives) && player.alternatives.length <= 8 && player.alternatives.every(name => clean(name,100))); };
  if (!team.players.every(playerValid) || team.players.filter(player => player.row === 0).length !== 1 || !team.bench.every(playerValid)) return false;
  return (team.notes === undefined || (Array.isArray(team.notes) && team.notes.length <= 20 && team.notes.every(note => clean(note,1500)))) && (!team.coachSourceUrl || safeSource(team.coachSourceUrl)) && (!team.sourceUpdatedAt || iso(team.sourceUpdatedAt)) && (!team.coachSourceUpdatedAt || iso(team.coachSourceUpdatedAt));
}
export function validateProbableDataset(dataset) {
  if (!dataset || dataset.version !== 1 || !iso(dataset.updatedAt) || dataset.competition !== 'brasileirao' || !/^20\d{2}$/.test(String(dataset.season)) || !Array.isArray(dataset.matches) || dataset.matches.length > 100) throw Error('invalid-probables');
  const ids = new Set(), pairs = new Set();
  for (const match of dataset.matches) {
    const hasHomeId = Object.hasOwn(match,'homeTeamId'), hasAwayId = Object.hasOwn(match,'awayTeamId');
    if (hasHomeId !== hasAwayId || (hasHomeId && (!/^\d{1,25}$/.test(String(match.homeTeamId)) || !/^\d{1,25}$/.test(String(match.awayTeamId)) || String(match.homeTeamId) === String(match.awayTeamId)))) throw Error('invalid-probables');
    const pair = JSON.stringify([match.matchDate,teamKey(match.home),teamKey(match.away)]);
    if (match.competition !== dataset.competition || String(match.season) !== String(dataset.season) || !/^\d{1,25}$/.test(String(match.eventId)) || ids.has(String(match.eventId)) || pairs.has(pair) || !validDate(match.matchDate) || !iso(match.kickoff) || brazilDate(match.kickoff) !== match.matchDate || !clean(match.home) || !clean(match.away) || teamKey(match.home) === teamKey(match.away) || !Array.isArray(match.teams) || match.teams.length !== 2 || !match.teams.every(validTeam) || teamKey(match.teams[0].name) !== teamKey(match.home) || teamKey(match.teams[1].name) !== teamKey(match.away)) throw Error('invalid-probables');
    ids.add(String(match.eventId)); pairs.add(pair);
  }
  return dataset;
}
export function joinProbableMatch(dataset, fixture, date = brazilDate(fixture?.kickoff)) {
  if (!dataset || dataset.competition !== fixture?.competition || String(dataset.season) !== String(fixture.season) || brazilDate(fixture.kickoff) !== date) return null;
  const matches = dataset.matches.filter(match => String(match.eventId) === String(fixture.eventId) && match.competition === fixture.competition && String(match.season) === String(fixture.season) && match.matchDate === date && Date.parse(match.kickoff) === Date.parse(fixture.kickoff) && (Object.hasOwn(match,'homeTeamId') || Object.hasOwn(match,'awayTeamId')
    ? /^\d{1,25}$/.test(String(match.homeTeamId)) && /^\d{1,25}$/.test(String(match.awayTeamId)) && String(match.homeTeamId) !== String(match.awayTeamId) && String(match.homeTeamId) === String(fixture.homeTeam?.id) && String(match.awayTeamId) === String(fixture.awayTeam?.id)
    : teamKey(match.home) === teamKey(fixture.home) && teamKey(match.away) === teamKey(fixture.away)));
  return matches.length === 1 ? matches[0] : null;
}
function matchesSummary(summary, fixture) {
  const identity = summary?.sourceIdentity;
  return Boolean(identity && identity.homeAwayValid === true && String(identity.eventId) === String(fixture.eventId) && String(identity.season) === String(fixture.season) && Date.parse(identity.kickoff) === Date.parse(fixture.kickoff) && String(identity.homeTeamId) === String(fixture.homeTeam?.id) && String(identity.awayTeamId) === String(fixture.awayTeam?.id) && /^\d+$/.test(String(identity.homeTeamId)) && /^\d+$/.test(String(identity.awayTeamId)) && (!summary.fixtureId || summary.fixtureId === fixture.id));
}
/** Read-only match information, independent of whether an XI has been published. */
export function selectMatchState(fixture, summary) {
  if (!matchesSummary(summary,fixture) || !['pre','in','post'].includes(summary.state)) return null;
  const active = ['in','post'].includes(summary.state);
  const value = input => typeof input === 'number' && Number.isFinite(input) && input >= 0 && input <= 999 ? input : null;
  const stats = (Array.isArray(summary.stats) ? summary.stats : []).filter(stat => stat && clean(stat.key,80)).slice(0,20).map(stat => ({key:stat.key,home:active?value(stat.home):null,away:active?value(stat.away):null,unit:stat.unit === '%' ? '%' : ''}));
  const players = Object.fromEntries(['home','away'].map(side => {
    const roster = summary.lineups?.[side];
    const rows = roster?.name === fixture[side] && Array.isArray(roster.players) ? roster.players : [];
    const ids = new Set();
    const valid = rows.length <= 60 && rows.every(player => { const id = String(player?.id || ''); if (!/^\d{1,25}$/.test(id) || ids.has(id) || !clean(player.name,100)) return false; ids.add(id); return true; });
    return [side,valid ? rows.map(player => ({id:String(player.id),name:player.name,starter:player.starter === true,onField:[true,false].includes(player.onField)?player.onField:null,stats:active && Array.isArray(player.stats) ? player.stats.filter(stat => stat && clean(stat.key,80)).map(stat => ({key:stat.key,value:value(stat.value)})) : []})) : []];
  }));
  const structured = Array.isArray(summary.matchEvents);
  const events = active ? (structured ? summary.matchEvents : [...(summary.events || [])].reverse()).filter(event => event && clean(event.id,100) && clean(event.text,500)).slice(-300).map(event => ({id:event.id,minute:clean(event.minute,24) || '—',text:event.text,team:clean(event.team,180) || null,type:clean(event.type,80) || null})) : [];
  return {eventId:String(fixture.eventId),fixtureId:fixture.id,homeTeamId:String(fixture.homeTeam.id),awayTeamId:String(fixture.awayTeam.id),kickoff:fixture.kickoff,
    state:summary.state,statusText:clean(summary.statusText,180) || 'Aguardando a fonte',clock:clean(summary.clock,24) || '',
    home:{name:fixture.home,score:active?value(summary.home?.score):null},away:{name:fixture.away,score:active?value(summary.away?.score):null},
    stats,players,events,eventsComplete:structured && summary.eventsComplete === true,stale:summary.stale === true,
    fetchedAt:typeof summary.fetchedAt === 'string' && Number.isFinite(Date.parse(summary.fetchedAt)) ? summary.fetchedAt : null,sourceUrl:safeSource(summary.sourceUrl)};
}
function confirmedSide(summary, fixture, side) {
  if (!matchesSummary(summary,fixture) || summary.stale !== false) return null;
  const lineup = summary.lineups?.[side], starters = lineup?.players?.filter(player => player.starter === true);
  if (!Array.isArray(starters) || starters.length !== 11 || new Set(starters.map(player => String(player.id))).size !== 11 || new Set(starters.map(player => nameKey(player.name))).size !== 11 || !starters.every(player => /^\d{1,25}$/.test(String(player.id)) && clean(player.name,100))) return null;
  const row = code => /^(G|GK)$/.test(code) ? 0 : /^(D|CD|LD|RD|LB|RB)/.test(code) ? 1 : /^(F|CF|LF|RF)/.test(code) ? 3 : 2;
  return { name:fixture[side], status:'confirmed', coach:clean(lineup.coach) || 'Não informado pela fonte', formation:clean(lineup.formation,80) || 'Não informada', sourceUrl:safeSource(summary.sourceUrl) || `https://www.espn.com.br/futebol/partida/_/jogoId/${fixture.eventId}`, sourceLabel:'ESPN', asOf:null, fetchedAt:summary.fetchedAt || null,
    players:starters.map(player => ({name:player.name,position:clean(player.position,100) || 'Posição não informada',row:row(player.positionCode || ''),id:String(player.id)})), bench:[], notes:['XI inicial informado pela ESPN. Este campo não representa quem está em campo neste momento.', 'Posições no desenho são ilustrativas.'] };
}
export function selectMatchLineups(fixture, summary, probableEnvelope, date = brazilDate(fixture?.kickoff)) {
  const sameDate = brazilDate(fixture?.kickoff) === date;
  const probable = sameDate ? joinProbableMatch(probableEnvelope?.dataset, fixture, date) : null;
  return ['home','away'].map((side,index) => (sameDate && confirmedSide(summary, fixture, side)) || (probable ? {...probable.teams[index], stale:probableEnvelope.stale === true} : {name:fixture[side],status:'unavailable',players:[],bench:[],notes:['A fonte ainda não informou uma escalação válida para este jogo.']}));
}
export function matchTimes(kickoff) {
  const format = zone => new Intl.DateTimeFormat('pt-BR', { timeZone:zone, day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23' }).format(new Date(kickoff));
  try { return {brazil:format('America/Sao_Paulo'),portugal:format('Europe/Lisbon')}; } catch { return {brazil:'Horário não informado',portugal:'Horário não informado'}; }
}
export function createProbableLoader({fetchImpl = globalThis.fetch, now = () => Date.now(), remoteUrl = PROBABLES_REMOTE_URL, fallbackUrl = './probable-lineups-data.json', timeoutMs = 8000, maxBytes = MAX_BYTES} = {}) {
  const cache = new Map(), flights = new Map();
  if (remoteUrl !== PROBABLES_REMOTE_URL || fallbackUrl !== './probable-lineups-data.json') throw Error('unsafe-snapshot-url');
  async function read(url) {
    const controller = new AbortController(); let timer;
    const timeout = new Promise((_,reject) => { timer = setTimeout(() => { controller.abort(); reject(Error('probables-timeout')); },timeoutMs); });
    try { return await Promise.race([(async () => { const response = await fetchImpl(url,{signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error'}); if (!response.ok || Number(response.headers?.get?.('content-length')) > maxBytes) throw Error('probables-unavailable'); const raw = await response.text(); if (new TextEncoder().encode(raw).length > maxBytes) throw Error('probables-too-large'); return validateProbableDataset(JSON.parse(raw)); })(),timeout]); } finally { clearTimeout(timer); }
  }
  return async function load({date = brazilDate(now()),competition = 'brasileirao',season = String(new Date(now()).getUTCFullYear()),force = false} = {}) {
    if (!validDate(date) || competition !== 'brasileirao' || !/^20\d{2}$/.test(String(season))) throw Error('invalid-probables-context');
    const key = JSON.stringify([competition,String(season),date]), cached = cache.get(key);
    if (!force && cached && now() - cached.checkedAt < 300000) return cached.envelope;
    if (flights.has(key)) return flights.get(key);
    const task = (async () => {
      const keepCached = warning => {
        const envelope = {...cached.envelope,stale:true,warning};
        cache.set(key,{checkedAt:now(),envelope});
        return envelope;
      };
      for (const [sourceKind,url] of [['remote',remoteUrl],['bundled',fallbackUrl]]) {
        try {
          const dataset = await read(url);
          if (String(dataset.season) !== String(season) || !dataset.matches.some(match => match.matchDate === date)) throw Error('probables-wrong-day');
          if (sourceKind === 'bundled' && cached && Date.parse(dataset.updatedAt) <= Date.parse(cached.envelope.dataset.updatedAt)) return keepCached('Sem atualização remota. Mantida a última prévia válida desta data; a cópia local não é mais recente.');
          const envelope = {dataset,sourceKind,stale:sourceKind !== 'remote',fetchedAt:new Date(now()).toISOString(),warning:sourceKind === 'remote' ? '' : 'Sem atualização remota. Prévia da cópia local; confira a data e a fonte.'};
          cache.set(key,{checkedAt:now(),envelope}); return envelope;
        } catch {}
      }
      if (cached) return keepCached('Não foi possível atualizar. Mantida a última prévia válida desta data.');
      return {dataset:null,sourceKind:'unavailable',stale:true,fetchedAt:null,warning:'Prévias indisponíveis para esta data. Nenhuma escalação de outro dia foi reutilizada.'};
    })().finally(() => flights.delete(key));
    flights.set(key,task); return task;
  };
}
export const loadProbableLineups = createProbableLoader();
export function rosterFingerprint(team) { return JSON.stringify([team.formation,(team.players || []).map(player => [nameKey(player.name),player.id || '',player.position,player.row])]); }
export function layoutKey(fixture, team) { return LAYOUT_PREFIX + encodeURIComponent(JSON.stringify([fixture.competition,String(fixture.season),String(fixture.eventId),fixture.kickoff,teamKey(fixture.home),teamKey(fixture.away),teamKey(team.name)])); }
export function validLayout(lineup, team) {
  if (!lineup || !Array.isArray(lineup.players) || lineup.players.length !== team.players.length || lineup.players.length !== 11) return false;
  if (lineup.formation !== team.formation) return false;
  return lineup.players.every((player,index) => { const original = team.players[index]; return player?.name === original.name && player.position === original.position && player.row === original.row && ((player.x === undefined && player.y === undefined) || (Number.isFinite(player.x) && Number.isFinite(player.y) && player.x >= 0 && player.x <= 100 && player.y >= 0 && player.y <= 100)); });
}
export function readLayout(storage, fixture, team) {
  try { const saved = JSON.parse(storage?.getItem(layoutKey(fixture,team)) || 'null'); return saved?.version === 1 && saved.fingerprint === rosterFingerprint(team) && validLayout(saved.lineup,team) ? saved.lineup : null; } catch { return null; }
}
export function saveLayout(storage, fixture, team, lineup) {
  if (!validLayout(lineup,team)) return false;
  try { const key = layoutKey(fixture,team), raw = JSON.stringify({version:1,fingerprint:rosterFingerprint(team),lineup}); storage.setItem(key,raw); return storage.getItem(key) === raw; } catch { return false; }
}
