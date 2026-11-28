const CONFIG={
  libertadores:{league:'conmebol.libertadores',label:'Libertadores',names:['conmebollibertadores','copalibertadores']},
  'copa-brasil':{league:'bra.copa_do_brazil',label:'Copa do Brasil',names:['copadobrasil','copadobrazil'],knockout:true},
  carioca:{league:'bra.camp.carioca',label:'Campeonato Carioca',names:['braziliancampeonatocarioca','brazilcarioca','campeonatocarioca']},
  paulista:{league:'bra.camp.paulista',label:'Campeonato Paulista',names:['braziliancampeonatopaulista','brazilpaulista','campeonatopaulista']}
};
const TTL=180_000,memory=new Map(),inFlight=new Map();
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const plain=(value,max=120)=>typeof value==='string'?value.trim().slice(0,max):'';
const yearOf=value=>value&&typeof value==='object'?value.year:value;
const STAT_FIELDS={points:['points'],played:['gamesPlayed'],wins:['wins'],draws:['ties','draws'],losses:['losses'],goalsFor:['pointsFor','goalsFor'],goalsAgainst:['pointsAgainst','goalsAgainst'],goalDifference:['pointDifferential','goalDifference']};

function integer(value,{signed=false}={}){
  if(typeof value==='string'){
    value=value.trim();if(!/^[+-]?\d+$/.test(value))return null;value=Number(value);
  }
  return Number.isInteger(value)&&value>=(signed?-9999:0)&&value<=9999?value:null;
}
function groupName(value){return plain(value)||'Classificação';}
function translated(value){return groupName(value).replace(/^Group\s+/i,'Grupo ').replace(/^League Phase$/i,'Fase de liga').replace(/^Overall$/i,'Classificação geral');}
function source(config,season){return config.knockout?`https://www.espn.com.br/futebol/calendario/_/liga/${config.league}`:`https://www.espn.com.br/futebol/classificacao/_/liga/${config.league}/temporada/${season}`;}
function base(competition,season,config){return {competition,season,label:config?.label||'Campeonato',kind:'unavailable',tables:[],sourceUrl:config?source(config,season):'',fetchedAt:null,stale:false,message:'A fonte ainda não forneceu uma tabela confirmada para este campeonato e temporada.'};}

function normalizePayload(payload,competition,season,config){
  if(!payload||typeof payload!=='object'||String(yearOf(payload.season))!==season)throw Error('Temporada não confirmada.');
  const slugs=[payload.slug,payload.league?.slug].filter(value=>typeof value==='string');
  if(slugs.some(value=>value!==config.league))throw Error('Campeonato não confirmado.');
  const identities=[payload.name,payload.abbreviation,payload.league?.name].map(normalize).filter(Boolean);
  if(identities.length&&!identities.some(name=>config.names.includes(name)))throw Error('Campeonato não confirmado.');
  if(!identities.length&&!slugs.length)throw Error('Identidade da fonte ausente.');
  const tables=[],visited=new Set();
  function collect(node,depth=0){
    if(!node||typeof node!=='object'||visited.has(node)||depth>8)return;
    visited.add(node);
    const table=node.standings||((Array.isArray(node.entries))?node:null);
    if(table&&Array.isArray(table.entries)&&table.entries.length){
      if(table.season!==undefined&&String(yearOf(table.season))!==season)throw Error('Grupo de outra temporada.');
      if(table.entries.length>128||tables.length>=64)throw Error('Tabela fora do limite.');
      const ids=new Set();
      const rows=table.entries.map(entry=>{
        const teamId=String(entry?.team?.id??''),teamName=plain(entry?.team?.displayName||entry?.team?.name);
        if(!/^\d{1,25}$/.test(teamId)||!teamName||ids.has(teamId))throw Error('Equipe não confirmada.');
        ids.add(teamId);
        const stats=Array.isArray(entry.stats)?entry.stats:[];
        function stat(names,signed=false){const matches=stats.filter(item=>names.includes(item?.name));return matches.length===1?integer(matches[0].value??matches[0].displayValue,{signed}):null;}
        const rank=stat(['rank']);
        const row={teamId,teamName,rank:rank>0?rank:null};
        for(const [field,names] of Object.entries(STAT_FIELDS))row[field]=stat(names,['points','goalDifference'].includes(field));
        return row;
      }).sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity));
      tables.push({name:translated(node.name||table.displayName||table.name),rows});
    }
    for(const child of Array.isArray(node.children)?node.children:[])collect(child,depth+1);
  }
  collect(payload);
  const data=base(competition,season,config);data.fetchedAt=new Date().toISOString();
  if(tables.length){data.kind='tables';data.tables=tables;data.message=tables.length>1?'Classificação por grupos informada pela fonte.':'Classificação informada pela fonte.';}
  else if(config.knockout){data.kind='knockout';data.message='Competição em fases eliminatórias. Consulte os confrontos e resultados; não há tabela de pontos para exibir.';}
  return data;
}

function validCache(value,competition,season,config){
  const data=value?.data;
  if(value?.version!==1||data?.competition!==competition||data.season!==season||data.label!==config.label||data.sourceUrl!==source(config,season)
    ||!Number.isFinite(Date.parse(data.fetchedAt))||Date.parse(data.fetchedAt)>Date.now()+300_000||!['tables','knockout'].includes(data.kind)
    ||typeof data.message!=='string'||data.message.length>500||!Array.isArray(data.tables)||data.tables.length>64)return false;
  if(data.kind==='knockout')return config.knockout===true&&data.tables.length===0;
  return data.tables.length>0&&data.tables.every(group=>{
    if(typeof group?.name!=='string'||group.name.length>120||!Array.isArray(group.rows)||!group.rows.length||group.rows.length>128)return false;
    const ids=new Set();return group.rows.every(row=>{
      if(typeof row?.teamId!=='string'||!/^\d{1,25}$/.test(row.teamId)||ids.has(row.teamId)||typeof row.teamName!=='string'||!row.teamName.trim()||row.teamName.length>120)return false;
      ids.add(row.teamId);
      return (row.rank===null||(integer(row.rank)===row.rank&&row.rank>0))&&Object.keys(STAT_FIELDS).every(field=>row[field]===null||integer(row[field],{signed:['points','goalDifference'].includes(field)})===row[field]);
    });
  });
}

/** Read-only league-specific standings. It never reads or modifies prediction state. */
export async function fetchChampionshipStandings({competition,season,force=false}={}){
  season=String(season??'');const config=CONFIG[competition];
  if(!config||!/^20\d{2}$/.test(season))return {...base(competition,season,config),message:'Escolha um campeonato e uma temporada válidos.'};
  const key=`catimba:championship-standings:v1:${config.league}:${season}`;
  let cached=memory.get(key);
  if(!cached){try{cached=JSON.parse(globalThis.localStorage?.getItem(key)||'null');}catch{}}
  if(!validCache(cached,competition,season,config))cached=null;
  if(cached)memory.set(key,cached);
  const age=cached?Date.now()-Date.parse(cached.data.fetchedAt):Infinity;
  if(!force&&age>=0&&age<TTL)return {...cached.data,stale:false};
  if(inFlight.has(key))return inFlight.get(key);
  const task=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12_000);
    try{
      const response=await fetch(`https://site.web.api.espn.com/apis/v2/sports/soccer/${config.league}/standings?season=${season}`,{signal:controller.signal,cache:'no-store'});
      if(!response.ok)throw Error('Fonte indisponível.');
      const data=normalizePayload(await response.json(),competition,season,config);
      if(data.kind!=='unavailable'){
        const entry={version:1,data};memory.set(key,entry);
        try{globalThis.localStorage?.setItem(key,JSON.stringify(entry));}catch{}
      }
      return data;
    }catch{
      if(cached)return {...cached.data,stale:true,message:'Não foi possível atualizar a fonte agora. Exibindo a última cópia guardada deste campeonato e temporada.'};
      return {...base(competition,season,config),message:`Não foi possível consultar uma tabela confirmada de ${config.label} ${season} agora. Tente atualizar ou confira a fonte.`};
    }finally{clearTimeout(timer);}
  })();
  inFlight.set(key,task);try{return await task;}finally{inFlight.delete(key);}
}

/** Renders groups independently; Brazilian Série A qualification zones are never applied. */
export function renderChampionshipStandings(container,data){
  const document=container.ownerDocument;
  const make=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node;};
  const root=make('div',undefined,'generic-standings');
  const message=make('p',data?.message||'Aguardando a fonte.','muted');message.setAttribute('role','status');root.append(message);
  if(data?.kind==='tables')for(const group of data.tables||[]){
    const scroll=make('div',undefined,'table-scroll'),table=make('table');
    table.append(make('caption',`${data.label} ${data.season} · ${group.name}`));
    const head=make('thead'),headers=make('tr');
    for(const label of ['Pos.','Time','Pts','J','V','E','D','GP','GC','SG']){const th=make('th',label);th.scope='col';headers.append(th);}head.append(headers);table.append(head);
    const body=make('tbody');
    for(const row of group.rows){const tr=make('tr');for(const value of [row.rank,row.teamName,row.points,row.played,row.wins,row.draws,row.losses,row.goalsFor,row.goalsAgainst,row.goalDifference])tr.append(make('td',value===null||value===undefined?'—':String(value)));body.append(tr);}
    table.append(body);scroll.append(table);root.append(scroll);
  }
  if(data?.fetchedAt&&Number.isFinite(Date.parse(data.fetchedAt))){const date=new Intl.DateTimeFormat('pt-BR',{timeZone:'Europe/Lisbon',dateStyle:'short',timeStyle:'short'}).format(new Date(data.fetchedAt));root.append(make('p',`${data.stale?'Cópia consultada':'Última consulta'}: ${date} (Lisboa).`,'muted'));}
  try{
    const url=new URL(data?.sourceUrl);
    if(url.protocol==='https:'&&url.hostname==='www.espn.com.br'){
      const link=make('a',data?.kind==='knockout'?'Conferir confrontos e resultados na ESPN':'Conferir classificação na ESPN');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';root.append(link);
    }
  }catch{}
  container.replaceChildren(root);return root;
}
export const mountGenericStandings=renderChampionshipStandings;
