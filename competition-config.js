/** ESPN competition identifiers and season conventions verified against the public source. */
export const COMPETITIONS=Object.freeze([
  {id:'brasileirao',label:'Brasileirão Série A',league:'bra.1',region:'Brasil',seasonMode:'calendar',names:['brazilianseriea','campeonatobrasileiroseriea'],format:'league'},
  {id:'libertadores',label:'Libertadores',league:'conmebol.libertadores',region:'América do Sul',seasonMode:'calendar',names:['conmebollibertadores','copalibertadores'],format:'cup'},
  {id:'copa-brasil',label:'Copa do Brasil',league:'bra.copa_do_brazil',region:'Brasil',seasonMode:'calendar',names:['copadobrasil','copadobrazil'],format:'cup',knockout:true},
  {id:'sul-americana',label:'Copa Sul-Americana',league:'conmebol.sudamericana',region:'América do Sul',seasonMode:'calendar',names:['conmebolsudamericana','copasudamericana'],format:'cup'},
  {id:'carioca',label:'Campeonato Carioca',league:'bra.camp.carioca',region:'Brasil',seasonMode:'calendar',names:['braziliancampeonatocarioca','brazilcarioca','campeonatocarioca'],format:'cup'},
  {id:'paulista',label:'Campeonato Paulista',league:'bra.camp.paulista',region:'Brasil',seasonMode:'calendar',names:['braziliancampeonatopaulista','brazilpaulista','campeonatopaulista'],format:'cup'},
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
  {id:'copa-do-mundo',label:'Copa do Mundo',league:'fifa.world',region:'Mundo',seasonMode:'calendar',names:['fifaworldcup'],format:'cup'}
].map(value=>Object.freeze({...value,names:Object.freeze(value.names.map(name=>name.replace(/\s/g,'')))})));
export const COMPETITION_BY_ID=Object.freeze(Object.fromEntries(COMPETITIONS.map(value=>[value.id,value])));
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
