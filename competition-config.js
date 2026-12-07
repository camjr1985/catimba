import {BRAZIL_FEDERATIONS} from './official-football-sources.js?v=20261130-todas-series';
import {STATE_REGIONS} from './football-regions.js?v=20261130-regioes';
import {STATE_COMPETITION_SOURCES,STATE_COMPETITION_SOURCE_BY_ID} from './state-competition-sources.js?v=20261130-estaduais';

const STATE_IDS={AC:'acreano',AL:'alagoano',AP:'amapaense',AM:'amazonense',BA:'baiano',CE:'cearense',DF:'brasiliense',ES:'capixaba',GO:'goiano',MA:'maranhense',MT:'mato-grossense',MS:'sul-mato-grossense',MG:'mineiro',PA:'paraense',PB:'paraibano',PR:'paranaense',PE:'pernambucano',PI:'piauiense',RJ:'carioca',RN:'potiguar',RS:'gaucho',RO:'rondoniense',RR:'roraimense',SC:'catarinense',SP:'paulista',SE:'sergipano',TO:'tocantinense'};
// Only these four state feeds were confirmed in the publisher's competition selector and API.
const STATE_FEEDS={
  RJ:{league:'bra.camp.carioca',names:['braziliancampeonatocarioca','brazilcarioca','campeonatocarioca']},
  SP:{league:'bra.camp.paulista',names:['braziliancampeonatopaulista','brazilpaulista','campeonatopaulista']},
  MG:{league:'bra.camp.mineiro',names:['braziliancampeonatomineiro']},
  RS:{league:'bra.camp.gaucho',names:['braziliancampeonatogaucho']}
};
const states=BRAZIL_FEDERATIONS.map(federation=>({
  id:STATE_IDS[federation.uf],label:federation.competitionLabel,region:'Brasil',seasonMode:'calendar',format:'cup',
  uf:federation.uf,brRegion:STATE_REGIONS[federation.uf],scope:'state',
  league:STATE_FEEDS[federation.uf]?.league||null,names:STATE_FEEDS[federation.uf]?.names||[],
  officialUrl:federation.officialUrl,standingsUrl:federation.standingsUrl||federation.officialUrl,standingsBySeason:federation.standingsBySeason,sourceName:federation.name,
  stateDivision:'Principal',stateTableUrl:STATE_COMPETITION_SOURCE_BY_ID[STATE_IDS[federation.uf]]?.sourceUrl
})).sort((a,b)=>a.label.localeCompare(b.label,'pt-BR'));
const lowerStates=STATE_COMPETITION_SOURCES.filter(row=>row.stateDivision!=='Principal').map(row=>{
  const federation=BRAZIL_FEDERATIONS.find(value=>value.uf===row.uf);
  return {id:row.id,label:row.label,region:'Brasil',seasonMode:'calendar',format:'cup',uf:row.uf,brRegion:STATE_REGIONS[row.uf],scope:'state',stateDivision:row.stateDivision,stateTableUrl:row.sourceUrl,league:null,names:[],officialUrl:federation.officialUrl,standingsUrl:federation.standingsUrl,sourceName:federation.name};
});

/** Confirmed identifiers only. A state without an API feed still links to its federation. */
export const COMPETITIONS=Object.freeze([
  {id:'brasileirao',label:'Brasileirão Série A',league:'bra.1',region:'Brasil',seasonMode:'calendar',names:['brazilianseriea','campeonatobrasileiroseriea'],format:'league',scope:'national',division:'A'},
  // Do not infer lower-division titles from Série A's double round-robin formula.
  {id:'brasileirao-b',label:'Brasileirão Série B',league:'bra.2',region:'Brasil',seasonMode:'calendar',names:['brazilianserieb'],format:'mixed',scope:'national',division:'B'},
  {id:'brasileirao-c',label:'Brasileirão Série C',league:'bra.3',region:'Brasil',seasonMode:'calendar',names:['brazilianseriec'],format:'mixed',finalDecidesTitle:true,scope:'national',division:'C'},
  {id:'brasileirao-d',label:'Brasileirão Série D',league:'bra.4',region:'Brasil',seasonMode:'calendar',names:['brazilianseried'],format:'mixed',finalDecidesTitle:true,scope:'national',division:'D'},
  {id:'copa-brasil',label:'Copa do Brasil',league:'bra.copa_do_brazil',region:'Brasil',seasonMode:'calendar',names:['copadobrasil','copadobrazil'],format:'cup',knockout:true,scope:'national'},
  ...states,
  ...lowerStates,
  {id:'libertadores',label:'Libertadores',league:'conmebol.libertadores',region:'América do Sul',seasonMode:'calendar',names:['conmebollibertadores','copalibertadores'],format:'cup'},
  {id:'sul-americana',label:'Copa Sul-Americana',league:'conmebol.sudamericana',region:'América do Sul',seasonMode:'calendar',names:['conmebolsudamericana','copasudamericana'],format:'cup'},
  {id:'argentina',label:'Campeonato Argentino',league:'arg.1',region:'América do Sul',seasonMode:'calendar',names:['argentineprimeradivision','argentineliga profesionaldefutbol','argentineligaprofesionaldefutbol'],format:'cup'},
  {id:'premier-league',label:'Premier League · Inglaterra',league:'eng.1',region:'Europa',seasonMode:'split',names:['englishpremierleague'],format:'league'},
  {id:'la-liga',label:'La Liga · Espanha',league:'esp.1',region:'Europa',seasonMode:'split',names:['spanishlaliga','spanishprimeradivision'],format:'league'},
  {id:'liga-portugal',label:'Liga Portugal',league:'por.1',region:'Europa',seasonMode:'split',names:['portugueseprimeiraliga','portugueseliga'],format:'league'},
  {id:'serie-a-italiana',label:'Serie A · Itália',league:'ita.1',region:'Europa',seasonMode:'split',names:['italianseriea'],format:'league'},
  {id:'bundesliga',label:'Bundesliga · Alemanha',league:'ger.1',region:'Europa',seasonMode:'split',names:['germanbundesliga'],format:'league'},
  {id:'ligue-1',label:'Ligue 1 · França',league:'fra.1',region:'Europa',seasonMode:'split',names:['frenchligue1'],format:'league'},
  {id:'champions-league',label:'Champions League',league:'uefa.champions',region:'Europa',seasonMode:'split',names:['uefachampionsleague'],format:'cup'},
  {id:'europa-league',label:'Europa League',league:'uefa.europa',region:'Europa',seasonMode:'split',names:['uefaeuropaleague'],format:'cup'},
  {id:'conference-league',label:'Conference League',league:'uefa.europa.conf',region:'Europa',seasonMode:'split',names:['uefaconferenceleague','uefaeuropaconferenceleague'],format:'cup'},
  {id:'copa-do-mundo',label:'Copa do Mundo',league:'fifa.world',region:'Mundo',seasonMode:'calendar',names:['fifaworldcup'],format:'cup'},
  // Annual club competition; the dot-only slug belongs to a different tournament in India.
  {id:'intercontinental',label:'Copa Intercontinental da FIFA',league:'fifa.intercontinental_cup',region:'Mundo',seasonMode:'calendar',names:['fifaintercontinentalcup'],format:'cup',knockout:true}
].map(value=>Object.freeze({...value,names:Object.freeze(value.names.map(name=>name.replace(/\s/g,'')))})));
export const COMPETITION_BY_ID=Object.freeze(Object.fromEntries(COMPETITIONS.map(value=>[value.id,value])));
/** Display text never replaces the source name used to confirm a match's identity. */
export function competitionParticipantDisplay(fixture,side){
  const name=['home','away'].includes(side)&&typeof fixture?.[side]==='string'?fixture[side].trim().slice(0,140):'';
  if(fixture?.competition!=='intercontinental'||!/^TBD(?: Home| Away)?$/i.test(name))return {label:name||'Time não informado',pending:!name};
  const phase=fixture.round;
  const label=phase==='phase:playoff'?'Vencedor do Dérbi das Américas':phase==='final'?'Vencedor da Copa Challenger':'Time a definir';
  return {label,pending:true};
}
export function competitionSeasonLabel(competition,season){
  const year=String(season??'');
  return COMPETITION_BY_ID[competition]?.seasonMode==='split'&&/^20\d{2}$/.test(year)?`${year}/${String(Number(year)+1).slice(-2)}`:year;
}
/** A split season starts in June/July; the event's own season identity must also be checked. */
export function seasonDateMatches(competition,season,kickoff){
  const config=COMPETITION_BY_ID[competition],year=Number(season),time=Date.parse(kickoff);
  if(!config||!/^20\d{2}$/.test(String(season))||!Number.isFinite(time))return false;
  if(config.seasonMode==='calendar')return new Date(time).getUTCFullYear()===year;
  return time>=Date.UTC(year,5,1)&&time<Date.UTC(year+1,7,1);
}
