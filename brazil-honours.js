const CBF_2026='https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro-serie-a/a/flamengo-conquista-brasileirao-2026';
const key=name=>String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const integer=value=>typeof value==='number'&&Number.isInteger(value)?value:
  typeof value==='string'&&/^\d+$/.test(value.trim())?Number(value):null;
function checked(rows){
  if(!Array.isArray(rows)||rows.length!==20||rows.some(row=>!row||typeof row.teamName!=='string'||!key(row.teamName)
    ||!Number.isInteger(row.rank)||row.rank<1||row.rank>20)
    ||new Set(rows.map(row=>key(row.teamName))).size!==20||new Set(rows.map(row=>row.rank)).size!==20)return null;
  const values=rows.map(row=>({...row,points:integer(row.stats?.points),played:integer(row.stats?.gamesPlayed)}));
  if(!values.every(row=>Number.isInteger(row.points)&&row.points>=0&&Number.isInteger(row.played)
    &&row.played>=0&&row.played<=38&&row.points<=3*row.played))return null;
  const ordered=[...values].sort((a,b)=>a.rank-b.rank);
  // A contradictory points order cannot certify a title or a qualification.
  if(ordered.some((row,index)=>index>0&&row.points>ordered[index-1].points))return null;
  return values;
}

/** A first place becomes a title only with a confirmed source or an unassailable points lead. */
export function brazilChampion(rows,{season}={}){
  const values=checked(rows);if(!values||!['2025','2026'].includes(String(season)))return null;
  const leader=values.find(row=>row.rank===1);if(!leader)return null;
  const completed=values.every(row=>row.played===38);
  if(String(season)==='2026'&&key(leader.teamName)==='flamengo'&&leader.points>=80)
    return {teamName:leader.teamName,completed,sourceUrl:CBF_2026,explanation:'Título confirmado pela CBF.'};
  const others=values.filter(row=>row!==leader);
  if(!completed&&!others.every(row=>leader.points>row.points+3*(38-row.played)))return null;
  return {teamName:leader.teamName,completed,sourceUrl:`https://www.espn.com.br/futebol/classificacao/_/liga/bra.1/temporada/${season}`,
    explanation:completed?'Primeiro colocado na classificação final.':'Vantagem de pontos que não pode mais ser alcançada.'};
}

/** Conservative bounds: ties count against the team, so provisional zones stay provisional. */
export function confirmedBrazilDestinations(rows,{season,libertadoresWinner=null}={}){
  const values=checked(rows),result={};if(!values||String(season)!=='2026')return result;
  const completed=values.every(row=>row.played===38);
  for(const row of values){
    const worstRank=completed?row.rank:1+values.filter(other=>other!==row&&other.points+3*(38-other.played)>=row.points).length;
    const destinations=[];
    if(worstRank<=4||worstRank<=16&&libertadoresWinner&&key(row.teamName)===key(libertadoresWinner))destinations.push('Libertadores 2027 · fase de grupos');
    if(worstRank<=16)destinations.push('Copa do Brasil 2027 · via Série A');
    result[row.teamName]={destinations,worstRank};
  }
  return result;
}
