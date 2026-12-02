import {projectStandings} from './standings-projection.js?v=20261128-tabela';
import {createClubNewsButton} from './club-news-link.js?v=20261201-dominio-1';

/** Compares independent copies of the real standings; never changes scores or source rows. */
export function renderPredictionComparison(container,{tables=[],fixtures=[],predictions={},officialResults={},season='2026',publicConfirmedOnly=false,hasServerSnapshot=false}={}){
  const doc=container.ownerDocument,make=(tag,text,className)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('div',undefined,'prediction-confrontation');
  root.append(make('p','A tabela real é a referência. Cada simulação aplica somente os placares completos e os jogos com dados confirmados, sem alterar o resultado oficial.','prediction-confrontation-note'));
  for(const group of tables){
    const rows=(group.entries||[]).map((entry,index)=>{const stats=Object.fromEntries((entry.stats||[]).map(stat=>[stat.name,stat.value??stat.displayValue]));return{teamId:String(entry.team?.id||''),teamName:entry.team?.displayName||entry.team?.name||'—',rank:Number(stats.rank??index+1),stats};}).sort((a,b)=>a.rank-b.rank);
    if(tables.length>1)root.append(make('h4',group.name||'Grupo'));
    const projections=['carlinhos','tiba'].map(participantId=>projectStandings(rows,{fixtures,predictions,participantId,officialResults,season}));
    const columns=make('div',undefined,'prediction-confrontation-columns');
    for(const [index,label] of ['Tabela real','Palpites do Carlinhos','Palpites do Tiba'].entries()){
      const projection=index?projections[index-1]:null,display=projection?.rows||rows;
      const participantId=index===1?'carlinhos':index===2?'tiba':null;
      const publishedCount=participantId?fixtures.filter(game=>game.competition==='brasileirao'&&String(game.season)===String(season)&&['37','38'].includes(String(game.round))&&Array.isArray(predictions[game.id]?.[participantId])&&predictions[game.id][participantId].length===2&&predictions[game.id][participantId].every(value=>Number.isInteger(value)&&value>=0&&value<=99)).length:0;
      const emptyPublic=Boolean(publicConfirmedOnly&&index&&(!hasServerSnapshot||publishedCount===0||!projection.appliedCount));
      const card=make('section',undefined,`prediction-confrontation-card prediction-confrontation-card--${index}`);card.append(make('h4',label));
      if(emptyPublic){
        card.append(make('p',hasServerSnapshot?`${publishedCount} palpite${publishedCount===1?' publicado':'s publicados'}.`:'Publicações ainda não disponíveis.','prediction-confrontation-meta'));
        card.append(make('p',!hasServerSnapshot?'Os palpites publicados ainda não estão disponíveis nesta consulta.':publishedCount===0?`${index===1?'Carlinhos':'Tiba'} ainda não publicou palpites nesta temporada.`:'Há palpites publicados; aguardando dados confirmados para calcular esta projeção.','prediction-confrontation-empty'));
        columns.append(card);continue;
      }
      card.append(make('p',index?`${projection.appliedCount} palpite${projection.appliedCount===1?' aplicado':'s aplicados'}. ${projection.pendingCount} aguardando placar ou dados válidos.`:'Classificação informada pela fonte.','prediction-confrontation-meta'));
      const noPicks=index&&!projection.appliedCount,notice=make('p',noPicks?'Sem palpites aplicados: posições e pontos permanecem iguais à referência.':'','prediction-confrontation-empty');if(!noPicks){notice.className+=' prediction-confrontation-placeholder';notice.setAttribute('aria-hidden','true');}card.append(notice);
      const table=make('table'),caption=make('caption',`${label} · Brasileirão ${season}`);table.append(caption);const head=make('thead'),tr=make('tr');for(const title of ['Pos.','Clube','Pts','SG']){const th=make('th',title);th.scope='col';tr.append(th);}head.append(tr);table.append(head);const body=make('tbody');
      for(const row of display){const tr=make('tr');tr.dataset.teamName=row.teamName;const actual=rows.find(item=>item.teamName===row.teamName);tr.dataset.teamId=actual?.teamId||row.teamId||'';const team=make('td'),button=createClubNewsButton(doc,row.teamName,{teamId:actual?.teamId,provider:'espn'});if(button)team.append(button);else team.textContent=row.teamName;tr.append(make('td',`${row.rank}${row.tied?'*':''}`),team,make('td',row.stats.points??'—'),make('td',row.stats.pointDifferential??row.stats.goalDifference??'—'));body.append(tr);}table.append(body);
      const scroll=make('div',undefined,'prediction-confrontation-scroll');scroll.tabIndex=0;scroll.setAttribute('tabindex','0');scroll.setAttribute('role','region');scroll.setAttribute('aria-label',`${label} · Brasileirão ${season}. Deslize para ver todas as colunas.`);scroll.append(table);card.append(scroll);columns.append(card);
    }
    root.append(columns);
  }
  container.replaceChildren(root);return root;
}
