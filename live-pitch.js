let pitchSequence=0;
const clean=value=>typeof value==='string'?value.trim().slice(0,100):'';
const metricDefinitions=[['ballPossession','Posse','%'],['totalShots','Finalizações',''],['shotsOnTarget','No alvo',''],['cornerKicks','Escanteios','']];
const formatter=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const text=(node,value)=>{const next=String(value??'');if(node.textContent!==next)node.textContent=next;};

function playerRow(player) {
  const position=clean(player.position).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if(/^(g|gk)$|goleiro|goalkeeper/.test(position))return 0;
  if(/^(d|df|cb|lb|rb|lwb|rwb)$|defend|defensor|zagueiro|lateral/.test(position))return 1;
  if(/^(f|fw|st|cf|lw|rw)$|forward|atacante|striker/.test(position))return 3;
  return 2;
}

function teamPlayers(team) {
  return (Array.isArray(team?.players)?team.players:[]).filter(player=>player&&clean(player.name)&&String(player.id??''));
}

function fieldPlayers(players) {
  const current=players.filter(player=>player.onField===true);
  if(players.length&&players.every(player=>typeof player.onField==='boolean')&&current.length>0&&current.length<=11)return {players:current,current:true};
  return {players:players.filter(player=>player.starter===true),current:false};
}

function fieldLayout(all,chosen) {
  const starters=all.filter(player=>player.starter===true);
  const groups=[0,1,2,3].map(row=>starters.filter(player=>playerRow(player)===row));
  const slots=groups.flatMap((group,row)=>group.map((player,index)=>({id:String(player.id),row,y:(index+1)/(group.length+1)*100})));
  const currentIds=new Set(chosen.map(player=>String(player.id)));
  const free=slots.filter(slot=>!currentIds.has(slot.id));
  return chosen.map(player=>{
    let slot=slots.find(candidate=>candidate.id===String(player.id));
    if(!slot){
      const row=playerRow(player),matching=free.findIndex(candidate=>candidate.row===row);
      slot=free.splice(matching<0?0:matching,1)[0];
    }
    return {player,row:slot?.row??playerRow(player),y:slot?.y??50};
  });
}

/** A source-driven lineup, separate from the participants' editable campinhos. */
export function mountLivePitch(container,{fixture={}}={}) {
  const document=container.ownerDocument;
  const make=(tag,className,value)=>{const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=value;return node;};
  const instance=++pitchSequence;
  const root=make('section','live-pitch');
  const heading=make('h4','live-pitch__heading','Campinho e números do jogo');heading.id=`live-pitch-heading-${instance}`;
  root.setAttribute('aria-labelledby',heading.id);
  const instruction=make('p','live-pitch__instruction','Clique em um botão para ver os números do jogador. No celular, deslize o campo para os lados.');
  const comparisons=make('div','live-pitch__comparisons');
  const scroll=make('div','live-pitch__scroll');scroll.tabIndex=0;
  scroll.setAttribute('role','region');scroll.setAttribute('aria-label','Campinho horizontal com as escalações; deslize para ver os dois times');
  const canvas=make('div','live-pitch__canvas');
  const field=make('div','live-pitch__field');
  for(const side of ['home','away'])for(const line of ['area','small-area','goal'])field.append(make('span',`live-pitch__${line} live-pitch__${line}--${side}`));
  const center=make('span','live-pitch__brand','CATIMBA');field.append(center);
  const teamNodes={};
  for(const side of ['home','away']){
    const summary=make('div',`live-pitch__summary live-pitch__summary--${side}`);
    const name=make('strong','live-pitch__team-name',clean(fixture[side])||(side==='home'?'Palmeiras':'Estudiantes'));
    const teamMeta=make('span','live-pitch__team-meta','Escalação aguardando a fonte');
    const metrics=make('dl','live-pitch__metrics'),values=new Map();
    for(const [key,label] of metricDefinitions){const item=make('div','live-pitch__metric');const value=make('dd','live-pitch__metric-value','—');item.append(make('dt','live-pitch__metric-label',label),value);metrics.append(item);values.set(key,value);}
    summary.append(name,teamMeta,metrics);comparisons.append(summary);
    const half=make('div',`live-pitch__half live-pitch__half--${side}`);field.append(half);
    const empty=make('p',`live-pitch__empty live-pitch__empty--${side}`,'Escalação ainda não informada.');field.append(empty);
    teamNodes[side]={name,teamMeta,values,half,empty,buttons:new Map()};
  }
  canvas.append(field);scroll.append(canvas);
  const note=make('p','live-pitch__note','A disposição no campo é ilustrativa. Números e estatísticas vêm da fonte do jogo.');
  const roster=make('details','live-pitch__roster');
  roster.append(make('summary','','Ver todos os jogadores e reservas'));
  const rosterTeams=make('div','live-pitch__roster-teams');roster.append(rosterTeams);
  const rosterNodes={};
  for(const side of ['home','away']){
    const group=make('div',`live-pitch__roster-team live-pitch__roster-team--${side}`),title=make('h5','live-pitch__roster-title',teamNodes[side].name.textContent),list=make('div','live-pitch__roster-list');
    group.append(title,list);rosterTeams.append(group);rosterNodes[side]={list,buttons:new Map()};
  }
  const detail=make('div','live-pitch__detail');detail.setAttribute('aria-live','polite');detail.setAttribute('aria-atomic','true');
  const detailTitle=make('h5','live-pitch__detail-title','Estatísticas individuais');
  const detailMeta=make('p','live-pitch__detail-meta','Selecione um jogador no campinho ou na lista de reservas.');
  const detailStats=make('dl','live-pitch__player-stats');
  const detailEmpty=make('p','live-pitch__detail-empty');detailEmpty.hidden=true;
  detail.append(detailTitle,detailMeta,detailStats,detailEmpty);
  root.append(heading,instruction,comparisons,scroll,note,roster,detail);container.append(root);
  let selected='',latest=null,lastDetail='';
  const allPlayers=new Map();

  function select(key){selected=key;renderDetail();}
  function renderDetail(){
    for(const nodes of Object.values(teamNodes))for(const [key,entry] of nodes.buttons)entry.button.setAttribute('aria-pressed',String(key===selected));
    for(const nodes of Object.values(rosterNodes))for(const [key,entry] of nodes.buttons)entry.button.setAttribute('aria-pressed',String(key===selected));
    const record=allPlayers.get(selected);
    if(!record){
      text(detailTitle,'Estatísticas individuais');text(detailMeta,'Selecione um jogador no campinho ou na lista de reservas.');
      if(lastDetail){detailStats.replaceChildren();lastDetail='';}detailEmpty.hidden=true;return;
    }
    const {player,teamName}=record,number=player.number===null||player.number===undefined||player.number===''?'':` · camisa ${player.number}`;
    text(detailTitle,`${clean(player.name)}${number}`);
    const status=player.onField===true?(latest?.state==='post'?'Terminou em campo':'Em campo'):player.onField===false?(player.starter===true?'Titular · fora do campo':'Reserva · fora do campo'):player.starter===true?'Titular da fonte':'Reserva da fonte';
    text(detailMeta,[teamName,clean(player.position),status].filter(Boolean).join(' · '));
    const stats=(Array.isArray(player.stats)?player.stats:[]).filter(stat=>stat&&clean(stat.label)&&stat.value!==null&&stat.value!==undefined&&stat.value!==''&&((typeof stat.value==='number'&&Number.isFinite(stat.value))||typeof stat.value==='string'));
    const signature=JSON.stringify(stats);
    if(signature!==lastDetail){lastDetail=signature;detailStats.replaceChildren(...stats.map(stat=>{
      const item=make('div','live-pitch__player-stat');
      const value=typeof stat.value==='number'?formatter.format(stat.value):String(stat.value).slice(0,40);
      item.append(make('dt','',clean(stat.label)),make('dd','',`${value}${stat.unit==='%'?'%':''}`));return item;
    }));}
    text(detailEmpty,latest?.state==='pre'?'As estatísticas individuais aparecerão quando a fonte informar.':'A fonte ainda não informou estatísticas individuais para este jogador.');detailEmpty.hidden=stats.length>0;
  }

  function playerButton(key,side,compact=false){
    const button=make('button',compact?'live-pitch__reserve':'live-pitch__button');button.type='button';button.dataset.player=key;button.setAttribute('aria-pressed','false');
    const disk=make('span',compact?'live-pitch__reserve-number':'live-pitch__disk','—');
    const name=make('span',compact?'live-pitch__reserve-name':'live-pitch__player-name');
    button.append(disk,name);button.addEventListener('click',()=>select(key));return {button,disk,name};
  }

  function update(data={}){
    if(data.fixtureId&&fixture.id&&data.fixtureId!==fixture.id)return false;
    latest=data;allPlayers.clear();
    let any=false,bothCurrent=true;
    const stats=new Map((Array.isArray(data.stats)?data.stats:[]).filter(Boolean).map(stat=>[stat.key,stat]));
    for(const side of ['home','away']){
      const team=data.lineups?.[side],nodes=teamNodes[side],rosterGroup=rosterNodes[side];
      const teamName=clean(fixture[side])||clean(team?.name)||nodes.name.textContent;
      text(nodes.name,teamName);
      for(const [key,,unit] of metricDefinitions){const value=stats.get(key)?.[side];text(nodes.values.get(key),typeof value==='number'&&Number.isFinite(value)&&value>=0&&(['in','post'].includes(data.state))?`${formatter.format(value)}${unit}`:'—');}
      const players=teamPlayers(team),display=fieldPlayers(players);
      any=any||display.players.length>0;bothCurrent=bothCurrent&&display.current;
      const coach=clean(team?.coach),formation=clean(team?.formation);
      text(nodes.teamMeta,players.length?[formation,coach?`Téc. ${coach}`:''].filter(Boolean).join(' · ')||'Escalação informada pela fonte':'Escalação aguardando a fonte');
      nodes.empty.hidden=display.players.length>0;
      const keys=new Set(),rosterKeys=new Set();
      const layout=fieldLayout(players,display.players);
      for(const player of players){
        const key=`${side}:${String(player.id)}`;rosterKeys.add(key);allPlayers.set(key,{player,teamName});
        let entry=rosterGroup.buttons.get(key);if(!entry){entry=playerButton(key,side,true);rosterGroup.buttons.set(key,entry);rosterGroup.list.append(entry.button);}
        const jersey=player.number===null||player.number===undefined||player.number===''?'—':String(player.number).slice(0,3);
        text(entry.disk,jersey);text(entry.name,clean(player.name));
        entry.button.setAttribute('aria-label',`${teamName}, ${clean(player.name)}, ${jersey==='—'?'número não informado':`camisa ${jersey}`}. Ver estatísticas`);
      }
      for(const {player,row,y} of layout){
        const key=`${side}:${String(player.id)}`;keys.add(key);
        let entry=nodes.buttons.get(key);if(!entry){entry=playerButton(key,side);nodes.buttons.set(key,entry);nodes.half.append(entry.button);}
        const jersey=player.number===null||player.number===undefined||player.number===''?'—':String(player.number).slice(0,3);
        text(entry.disk,jersey);text(entry.name,clean(player.name));
        entry.button.setAttribute('aria-label',`${teamName}, ${clean(player.name)}, ${jersey==='—'?'número não informado':`camisa ${jersey}`}. Ver estatísticas`);
        entry.button.style.setProperty('--player-x',`${[11,36,62,87][row]}%`);
        entry.button.style.setProperty('--player-y',`${y}%`);
        entry.button.classList.toggle('live-pitch__button--keeper',row===0);
      }
      for(const [key,entry] of nodes.buttons)if(!keys.has(key)){
        const focused=document.activeElement===entry.button;
        entry.button.remove();nodes.buttons.delete(key);
        if(focused&&rosterGroup.buttons.has(key)){roster.open=true;rosterGroup.buttons.get(key).button.focus({preventScroll:true});}
      }
      for(const [key,entry] of rosterGroup.buttons)if(!rosterKeys.has(key)){entry.button.remove();rosterGroup.buttons.delete(key);}
    }
    text(note,any?`${bothCurrent?(data.state==='post'?'Jogadores que terminaram em campo segundo a fonte.':'Jogadores em campo segundo a fonte.'):'Titulares informados pela fonte; o campo pode não refletir todas as substituições.'} A disposição tática é ilustrativa. Os números são das camisas; “—” indica dado não informado.`:'A fonte ainda não informou as escalações. O campinho será preenchido automaticamente quando os dados chegarem.');
    roster.hidden=allPlayers.size===0;
    if(selected&&!allPlayers.has(selected))selected='';renderDetail();return true;
  }
  return {update};
}
