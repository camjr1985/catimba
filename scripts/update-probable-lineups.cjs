'use strict';
const fs=require('node:fs');
const MAX_BYTES=2_000_000;
const aliases=[['Athletico-PR','Athletico','Atletico-PR'],['Atlético-MG','Atletico-MG'],['Bahia'],['Botafogo'],['Red Bull Bragantino','Bragantino','RB Bragantino'],['Chapecoense'],['Corinthians'],['Coritiba'],['Cruzeiro'],['Flamengo'],['Fluminense'],['Grêmio','Gremio'],['Internacional','Inter'],['Mirassol'],['Palmeiras'],['Remo'],['Santos'],['São Paulo','Sao Paulo'],['Vasco da Gama','Vasco'],['Vitória','Vitoria']];
const key=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const plainObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const validDate=s=>/^20\d{2}-\d{2}-\d{2}$/.test(s||'')&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const brazilDate=(value=Date.now())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const safeText=(s,max=150)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[<>\u0000-\u0008]/.test(s);
function validateClubCatalog(data){
  if(!plainObject(data)||data.version!==1||!iso(data.updatedAt)||!Array.isArray(data.clubs)||!data.clubs.length||data.clubs.length>2000||Buffer.byteLength(JSON.stringify(data))>MAX_BYTES)throw Error('Catálogo de clubes inválido.');
  const ids=new Set(),espnIds=new Set();
  for(const club of data.clubs){
    if(!plainObject(club)||!safeText(club.id,80)||!key(club.id)||ids.has(club.id)||!safeText(club.name,150)||!key(club.name)||!Array.isArray(club.aliases)||club.aliases.length>40||!club.aliases.every(x=>safeText(x,150)&&key(x)))throw Error('Clube do catálogo inválido.');
    ids.add(club.id);
    if(club.espnId!==undefined&&club.espnId!==null){if(typeof club.espnId!=='string'||!/^\d{1,25}$/.test(club.espnId)||espnIds.has(club.espnId))throw Error('Identificador ESPN do catálogo inválido.');espnIds.add(club.espnId);}
  }
  return true;
}
function createClubRegistry(catalog){
  validateClubCatalog(catalog);
  // Keep the already published twenty names stable. Other homonyms do not
  // acquire their reserved aliases; every additional alias must be unique.
  const profiles=aliases.map(names=>({name:names[0],names:[...names],espnId:null,catalogId:null})),reserved=new Map();
  for(const profile of profiles)for(const name of profile.names)reserved.set(key(name),profile);
  for(const club of catalog.clubs){
    const legacyName=aliases.find(names=>key(names[0])===key(club.name))?.[0];let profile=legacyName?profiles.find(p=>p.name===legacyName):null;
    if(profile){if(profile.catalogId)throw Error('Clube canônico legado ambíguo.');profile.catalogId=club.id;profile.espnId=club.espnId==null?null:String(club.espnId);profile.names.push(club.name,...club.aliases);}
    else {profile={name:club.name,names:[club.name,...club.aliases],espnId:club.espnId==null?null:String(club.espnId),catalogId:club.id,uf:typeof club.uf==='string'&&/^[A-Z]{2}$/.test(club.uf)?club.uf:null};profiles.push(profile);}
  }
  const canonicalOwners=new Map(),owners=new Map();
  for(const profile of profiles){const k=key(profile.name);if(!canonicalOwners.has(k))canonicalOwners.set(k,new Set());canonicalOwners.get(k).add(profile);}
  for(const profile of profiles)for(const name of profile.names){const k=key(name);if(reserved.has(k)&&reserved.get(k)!==profile)continue;if(!owners.has(k))owners.set(k,new Set());owners.get(k).add(profile);}
  const eligible=new Set();
  for(const profile of profiles){
    if(canonicalOwners.get(key(profile.name)).size!==1)continue;
    const unique=name=>owners.get(key(name))?.size===1&&owners.get(key(name)).has(profile);
    if(!unique(profile.name)){const qualified=profile.names.find(name=>unique(name)&&profile.uf&&/[- (]([A-Z]{2})\)?$/i.exec(name)?.[1].toUpperCase()===profile.uf);if(!qualified)continue;profile.name=qualified;}
    eligible.add(profile);
  }
  const lookup=new Map(),accepted=new Map();
  for(const [k,candidates]of owners){if(candidates.size!==1)continue;const profile=[...candidates][0];if(!eligible.has(profile))continue;lookup.set(k,profile);if(!accepted.has(profile))accepted.set(profile,[]);accepted.get(profile).push(profile.names.find(name=>key(name)===k));}
  return Object.freeze({teamName:s=>lookup.get(key(s))?.name||null,espnId:s=>lookup.get(key(s))?.espnId||null,aliasesFor:s=>[...(accepted.get(lookup.get(key(s)))||[])]});
}
function loadClubRegistry(){const path=require('node:path').resolve(__dirname,'..','club-catalog-data.json');if(fs.statSync(path).size>MAX_BYTES)throw Error('Catálogo excessivo.');return createClubRegistry(JSON.parse(fs.readFileSync(path,'utf8')));}
const clubRegistry=loadClubRegistry();
const teamName=s=>clubRegistry.teamName(s);
function safeSource(s){try{const u=new URL(s);return u.protocol==='https:'&&u.hostname==='ge.globo.com'&&!u.port&&!u.username&&!u.password&&u.pathname.endsWith('.ghtml')&&!u.search&&!u.hash;}catch{return false;}}
function validateSnapshot(data){
  if(!plainObject(data)||data.version!==1||!iso(data.updatedAt)||data.competition!=='brasileirao'||!/^20\d{2}$/.test(data.season)||!Array.isArray(data.matches)||data.matches.length>100)throw Error('Snapshot inválido.');
  const seen=new Set();
  for(const m of data.matches){
    const identity=JSON.stringify([m.matchDate,m.home,m.away]);
    if(!plainObject(m)||m.competition!=='brasileirao'||m.season!==data.season||!validDate(m.matchDate)||!iso(m.kickoff)||brazilDate(m.kickoff)!==m.matchDate||!/^\d{1,25}$/.test(m.eventId||'')||!safeText(m.round,60)||teamName(m.home)!==m.home||teamName(m.away)!==m.away||m.home===m.away||seen.has(identity)||!Array.isArray(m.teams)||m.teams.length!==2)throw Error('Confronto inválido.');
    if((m.homeTeamId!==undefined||m.awayTeamId!==undefined)&&(typeof m.homeTeamId!=='string'||typeof m.awayTeamId!=='string'||!/^\d{1,25}$/.test(m.homeTeamId)||!/^\d{1,25}$/.test(m.awayTeamId)||m.homeTeamId===m.awayTeamId||(clubRegistry.espnId(m.home)&&clubRegistry.espnId(m.home)!==m.homeTeamId)||(clubRegistry.espnId(m.away)&&clubRegistry.espnId(m.away)!==m.awayTeamId)))throw Error('Identidade dos clubes inválida.');
    seen.add(identity);
    for(let i=0;i<2;i++){
      const t=m.teams[i];
      if(!plainObject(t)||t.name!==[m.home,m.away][i]||!safeText(t.coach,100)||!safeText(t.formation,70)||!/^\d{2}\/\d{2}\/20\d{2}$/.test(t.asOf||'')||t.status!=='probable'||!safeSource(t.sourceUrl)||!safeText(t.sourceLabel,80)||!Array.isArray(t.players)||t.players.length!==11||!Array.isArray(t.bench)||t.bench.length>40)throw Error('Equipe inválida.');
      if(t.coachSourceUrl!==undefined&&!safeSource(t.coachSourceUrl))throw Error('Fonte do treinador inválida.');
      for(const field of ['sourceUpdatedAt','coachSourceUpdatedAt'])if(t[field]!==undefined&&!iso(t[field]))throw Error('Data da fonte inválida.');
      if(t.notes!==undefined&&(!Array.isArray(t.notes)||t.notes.length>12||!t.notes.every(n=>safeText(n,1200))))throw Error('Notas inválidas.');
      const names=new Set();let keepers=0;
      for(const p of [...t.players,...t.bench]){
        if(!plainObject(p)||!safeText(p.name,100)||!safeText(p.position,100)||!Number.isInteger(p.row)||p.row<0||p.row>3||names.has(key(p.name)))throw Error('Jogador inválido ou duplicado.');
        names.add(key(p.name));if(t.players.includes(p)&&p.row===0)keepers++;
        if(p.alternatives!==undefined&&(!Array.isArray(p.alternatives)||p.alternatives.length>3||!p.alternatives.every(n=>safeText(n,100)&&key(n)!==key(p.name))))throw Error('Alternativa inválida.');
      }
      if(keepers!==1)throw Error('Goleiro não identificado de forma única.');
    }
  }
  if(Buffer.byteLength(JSON.stringify(data))>MAX_BYTES)throw Error('Snapshot excessivo.');
  return true;
}
function decode(s){return String(s).replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>{const x=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return x>0&&x<=0x10ffff?String.fromCodePoint(x):'';}).replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&ndash;/gi,'–').replace(/&mdash;/gi,'—');}
function strip(s){return decode(s.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,' ')).replace(/[\t\r ]+/g,' ').replace(/ *\n */g,'\n').trim();}
function attrs(tag){const result={};for(const match of tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g))result[match[1].toLowerCase()]=decode(match[2]);return result;}
function article(html,url,now=Date.now()){
  if(!safeSource(url)||typeof html!=='string'||Buffer.byteLength(html)>3_000_000)throw Error('Publicação inválida.');
  // Some source mirrors return globally escaped HTML attributes. This is data-only normalization.
  if(/^<!doctype[^>]*><html[^>]*\\"/i.test(html.slice(0,600)))html=html.replace(/\\"/g,'"');
  const meta=[...html.matchAll(/<meta\b[^>]*>/gi)].map(x=>attrs(x[0]));
  const published=meta.find(x=>x.itemprop==='datePublished')?.content;
  const updated=meta.find(x=>x.itemprop==='dateModified')?.content||published;
  if(!iso(published)||!iso(updated)||Date.parse(updated)<Date.parse(published)||Date.parse(updated)>now+300000)throw Error('Data editorial não confirmada.');
  const title=strip(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'');
  const body=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'');
  const blocks=[...body.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)].filter(x=>/content-text__container/.test(x[1])).map(x=>({html:x[2],text:strip(x[2])}));
  if(!title||!blocks.length)throw Error('Corpo editorial não localizado.');
  return {url,title,published,updated,blocks};
}
function splitNames(s){
  const result=[];let depth=0,part='';
  for(let i=0;i<s.length;i++){
    const c=s[i];if(c==='(')depth++;if(c===')')depth--;
    if(depth<0)throw Error('Parênteses inválidos.');
    const and=depth===0&&s.slice(i,i+3)===' e ';
    if(depth===0&&(c===','||and)){if(part.trim())result.push(part.trim());part='';if(and)i+=2;}else part+=c;
  }
  if(depth!==0)throw Error('Alternativa incompleta.');if(part.trim())result.push(part.trim());return result;
}
function playerToken(token){
  token=token.trim().replace(/[.\s]+$/,'');
  const option=token.match(/^([^()]+?)\s*\(([^()]+)\)$/);
  let alternatives=[],name=token;
  if(option){name=option[1].trim();alternatives=option[2].split(/\s+ou\s+|\s*\/\s*/i).map(x=>x.trim());}
  else if(/\s+ou\s+/i.test(token)){[name,...alternatives]=token.split(/\s+ou\s+/i).map(x=>x.trim());}
  const valid=s=>s.length<=80&&/^[\p{L}\p{M}][\p{L}\p{M} .’'\-]{0,79}$/u.test(s)&&s.split(/\s+/).length<=6&&!/\b(suspenso|lesionado|desfalque|ningu[eé]m|t[eé]cnico|prov[aá]vel|op[cç][aã]o|fora|n[aã]o)\b/i.test(s);
  if(!valid(name)||alternatives.length>3||alternatives.some(x=>!valid(x)))throw Error('Nome de jogador não confirmado.');
  alternatives=[...new Set(alternatives.filter(x=>key(x)!==key(name)))];return {name,...(alternatives.length?{alternatives}:{})};
}
function parseXI(line){
  line=line.split(/\n(?:Suspensos|Lesionados|Desfalques|Quem est[aá] fora|Pendurados)/i)[0].trim();
  const groups=line.split(';').map(s=>splitNames(s)).filter(x=>x.length);
  if(groups.length<3||groups.length>5)throw Error('Faixas da escalação não identificadas.');
  const players=[];
  groups.forEach((group,g)=>group.forEach((token,i)=>{
    const row=g===0?(i===0?0:1):g===groups.length-1?3:(groups[0].length>1?2:g===1?1:2);
    players.push({...playerToken(token),position:['Goleiro','Defensor','Meio-campista','Atacante'][row],row});
  }));
  if(players.length!==11||new Set(players.map(x=>key(x.name))).size!==11||players.filter(x=>x.row===0).length!==1)throw Error('Onze inválido.');
  return {players,formation:[1,2,3].map(r=>players.filter(x=>x.row===r).length).join('-')};
}
function pageRecords(page){
  const records=new Map();let heading=null;
  for(const block of page.blocks){
    const coach=block.text.match(/^(.+?)\s*[-–—]\s*t[eé]cnico\s*:?\s*(.+)$/i);
    if(coach){const name=teamName(coach[1]);heading=name&&safeText(coach[2],100)?{name,coach:coach[2].trim()}:null;continue;}
    const match=block.text.match(/(?:Time prov[aá]vel(?: d[oa]s? ([^:\n]+))?|Prov[aá]vel (?:time|escala[cç][aã]o))\s*:\s*([^]*)/i);
    if(!match)continue;
    const label=strip(block.html.match(/<strong\b[^>]*>([^]*?)<\/strong>/i)?.[1]||'').split('\n')[0];
    const name=teamName(match[1])||heading?.name||teamName(label);
    if(!name)continue;
    try{const parsed=parseXI(match[2]);if(records.has(name))records.set(name,null);else records.set(name,{name,...parsed,...(heading?.name===name?{coach:heading.coach}:{}),sourceUrl:page.url,sourceUpdatedAt:page.updated});}catch{}
  }
  return records;
}
function schedule(payload,date,warnings=[]){
  if(!validDate(date)||!payload?.leagues?.some(x=>x.slug==='bra.1')||!Array.isArray(payload.events)||payload.events.length>100)throw Error('Agenda inválida.');
  const result=[],seen=new Set();
  for(const e of payload.events){
    if(!/^\d{1,25}$/.test(e.id||'')||seen.has(e.id)||String(e.season?.year)!==date.slice(0,4)||!iso(e.date)||brazilDate(e.date)!==date)continue;
    const contests=e.competitions?.filter(x=>String(x.id)===String(e.id)&&x.competitors?.length===2);if(contests?.length!==1)continue;
    const c=contests[0],h=c.competitors.filter(x=>x.homeAway==='home'),a=c.competitors.filter(x=>x.homeAway==='away');if(h.length!==1||a.length!==1)continue;
    const homeTeamId=String(h[0].team?.id||''),awayTeamId=String(a[0].team?.id||'');if(!/^\d{1,25}$/.test(homeTeamId)||!/^\d{1,25}$/.test(awayTeamId)||homeTeamId===awayTeamId)continue;
    const home=teamName(h[0].team?.displayName),away=teamName(a[0].team?.displayName);
    if(!home||!away){warnings.push('Cobertura da agenda: confronto '+e.id+' tem clube desconhecido ou nome ambíguo no catálogo.');continue;}
    if(home===away)continue;
    if((clubRegistry.espnId(home)&&clubRegistry.espnId(home)!==homeTeamId)||(clubRegistry.espnId(away)&&clubRegistry.espnId(away)!==awayTeamId)){warnings.push('Cobertura da agenda: identificador ESPN divergente no confronto '+e.id+'.');continue;}
    seen.add(e.id);result.push({competition:'brasileirao',season:date.slice(0,4),eventId:String(e.id),round:String(e.week?.number||''),matchDate:date,kickoff:new Date(e.date).toISOString(),home,away,homeTeamId,awayTeamId});
  }
  return result;
}
function hasMatchContext(page,m){
  if(brazilDate(page.published)!==m.matchDate&&brazilDate(page.published)!==new Date(Date.parse(m.matchDate+'T12:00:00Z')-86400000).toISOString().slice(0,10))return false;
  const body=page.blocks.map(x=>x.text).join('\n'),day=m.matchDate.slice(8)+'/'+m.matchDate.slice(5,7),homeAliases=clubRegistry.aliasesFor(m.home),awayAliases=clubRegistry.aliasesFor(m.away);
  const pairIn=s=>homeAliases.some(h=>awayAliases.some(a=>key(s).includes(key(h+' x '+a))));
  const pair=pairIn(body)||pairIn(page.title);
  if(!pair||!(/Brasileir|Campeonato Brasileiro|S[eé]rie A|Cartola/i.test(body+' '+page.title))||new Date(page.published).getUTCFullYear()!==Number(m.season))return false;
  if(pairIn(page.title)){
    const intro=page.blocks.find(b=>homeAliases.some(n=>key(b.text).includes(key(n)))&&awayAliases.some(n=>key(b.text).includes(key(n))))?.text||page.blocks.slice(0,3).filter(b=>!/Time prov[aá]vel|T[eé]cnico\s*:/i.test(b.text)).map(b=>b.text).join(' ');
    const dates=[...intro.matchAll(/\b(\d{1,2})\/(\d{2})(?:\/(20\d{2}))?\b/g)].map(x=>x[1].padStart(2,'0')+'/'+x[2]);
    if(dates.length&&!dates.includes(day))return false;
    if(/amanh[ãa]/i.test(intro)&&brazilDate(page.published)===m.matchDate)return false;
    const weekday=intro.normalize('NFD').replace(/[\u0300-\u036f]/g,'').match(/(?:nesta|neste)\s+(domingo|segunda|terca|quarta|quinta|sexta|sabado)/i)?.[1].toLowerCase();
    const expected=['domingo','segunda','terca','quarta','quinta','sexta','sabado'][new Date(m.matchDate+'T12:00:00Z').getUTCDay()];
    if(weekday&&weekday!==expected)return false;
    return dates.includes(day)||(brazilDate(page.published)===m.matchDate&&/onde assistir|escala[cç][oõ]es/i.test(page.title));
  }
  // Multi-game bulletins must associate the pair with its own agenda date,
  // rather than borrowing a date from another match elsewhere in the article.
  let agendaDate='';
  for(const block of page.blocks){
    const dates=[...block.text.matchAll(/\b(\d{1,2})\/(\d{2})\b/g)];
    if(pairIn(block.text)){
      const folded=block.text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      let pairAt=-1;
      for(const h of homeAliases)for(const a of awayAliases){
        const wanted=(h+' x '+a).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
        const at=folded.indexOf(wanted);if(at>=0&&(pairAt<0||at<pairAt))pairAt=at;
      }
      const prior=dates.filter(x=>x.index<pairAt).at(-1);
      const relevant=prior?prior[1].padStart(2,'0')+'/'+prior[2]:agendaDate;
      if(relevant===day)return true;
    }
    if(dates.length)agendaDate=dates.at(-1)[1].padStart(2,'0')+'/'+dates.at(-1)[2];
  }
  return false;
}
function sourceTime(t){return Date.parse(t.sourceUpdatedAt||t.asOf.split('/').reverse().join('-')+'T00:00:00Z')||0;}
function mergeSnapshot(previous,games,pages,now=Date.now()){
  validateSnapshot(previous);const next=structuredClone(previous);let changes=0,verified=0;
  for(const fixture of games){
    const old=previous.matches.find(m=>m.eventId===fixture.eventId&&m.matchDate===fixture.matchDate&&m.home===fixture.home&&m.away===fixture.away&&m.season===fixture.season);
    const candidates=pages.filter(page=>hasMatchContext(page,fixture)).map(page=>({page,records:pageRecords(page)}));
    const teams=[];
    for(const name of [fixture.home,fixture.away]){
      const prior=old?.teams.find(t=>t.name===name);let chosen=prior?structuredClone(prior):null;
      const found=candidates.map(x=>({page:x.page,record:x.records.get(name)})).filter(x=>x.record).sort((a,b)=>Date.parse(b.page.updated)-Date.parse(a.page.updated));
      if(found.length){
        const {page,record}=found[0],coaches=found.filter(x=>x.record.coach);
        const sameCoachSource=prior&&(!prior.coachSourceUrl||prior.coachSourceUrl===prior.sourceUrl);
        const previousCoachSourceDate=prior?.coachSourceUpdatedAt||(sameCoachSource?prior?.sourceUpdatedAt:undefined);
        const previousCoachTime=prior?Date.parse(previousCoachSourceDate||prior.asOf.split('/').reverse().join('-')+'T00:00:00Z'):0;
        const coachCandidate=coaches[0]&&(!prior||Date.parse(coaches[0].page.updated)>=previousCoachTime)?coaches[0]:null;
        const coach=coachCandidate?.record.coach||prior?.coach;
        if(coach&&(!prior||Date.parse(page.updated)>=sourceTime(prior))){
          const coachSource=coachCandidate?.page.url||prior?.coachSourceUrl||prior?.sourceUrl;
          const coachTime=coachCandidate?.page.updated||previousCoachSourceDate;
          const date=brazilDate(page.updated).split('-').reverse().join('/');
          const doubts=record.players.filter(p=>p.alternatives).map(p=>p.name+' ou '+p.alternatives.join(' ou '));
          const main=new Set(record.players.map(p=>key(p.name))),coupled=record.players.some(p=>p.alternatives?.some(n=>main.has(key(n))));
          const notes=['Escalação provável, sujeita à confirmação dos clubes.','Formação e posições são uma disposição ilustrativa dos nomes publicados.','A fonte não fornece relação completa de reservas para este jogo.',...(doubts.length?['Dúvidas da prévia: '+doubts.join('; ')+'.']:[]),...(coupled?['As alternativas são ligadas: um jogador não pode ocupar duas vagas ao mesmo tempo.']:[])];
          chosen={name,coach,formation:record.formation,asOf:date,sourceUrl:page.url,sourceLabel:'ge',status:'probable',players:record.players,bench:[],notes,sourceUpdatedAt:page.updated,...(coachSource&&coachSource!==page.url?{coachSourceUrl:coachSource}:{}),...(coachTime?{coachSourceUpdatedAt:coachTime}:{})};
          if(prior?.sourceUrl===chosen.sourceUrl&&JSON.stringify(prior.players)===JSON.stringify(chosen.players))chosen.notes=[...new Set([...chosen.notes,...(prior.notes||[])])].slice(0,12);
          verified++;
        }
      }
      teams.push(chosen);
    }
    if(teams.some(t=>!t))continue;
    const record={...fixture,round:fixture.round||old?.round||'date:'+fixture.matchDate,teams};
    const index=next.matches.findIndex(m=>m.eventId===fixture.eventId&&m.matchDate===fixture.matchDate);
    if(index>=0){if(JSON.stringify(next.matches[index])!==JSON.stringify(record)){next.matches[index]=record;changes++;}}
    else {next.matches.push(record);changes++;}
  }
  if(changes&&verified){next.updatedAt=new Date(now).toISOString();next.season=games[0]?.season||previous.season;next.matches=next.matches.filter(m=>m.season===next.season).slice(-100);validateSnapshot(next);return {snapshot:next,changes,verified};}
  return {snapshot:previous,changes:0,verified};
}
function candidateSources(previous,news,date){
  const urls=new Set();for(const m of previous.matches.filter(m=>m.matchDate===date))for(const t of m.teams)for(const u of [t.sourceUrl,t.coachSourceUrl])if(safeSource(u))urls.add(u);
  const items=Array.isArray(news?.items)?news.items:[];
  for(const item of items){if(!safeSource(item.url)||!iso(item.publishedAt)||Math.abs(Date.parse(date+'T12:00:00Z')-Date.parse(item.publishedAt))>48*3600000)continue;if(/escala[cç][oõ]es prov[aá]veis|suspensos.*lesionados|onde assistir.*escala[cç][oõ]es/i.test(item.title||''))urls.add(item.url);}
  return [...urls].slice(0,36);
}
async function get(url,kind,fetchImpl=fetch){
  const u=new URL(url);if(u.protocol!=='https:'||u.port||u.username||u.password||!(safeSource(url)||u.hostname==='site.api.espn.com'||(u.hostname==='raw.githubusercontent.com'&&u.pathname==='/camjr1985/catimba/codex/news-feed/news-data.json')))throw Error('Destino não permitido.');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{const r=await fetchImpl(url,{signal:controller.signal,redirect:'error'});if(!r.ok)throw Error('HTTP '+r.status);const reader=r.body?.getReader();let text='';if(reader){const chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>(kind==='html'?3_000_000:4_000_000)){await reader.cancel();throw Error('Fonte excessiva.');}chunks.push(value);}text=Buffer.concat(chunks).toString('utf8');}else {text=await r.text();if(Buffer.byteLength(text)>4_000_000)throw Error('Fonte excessiva.');}return kind==='json'?JSON.parse(text):text;}finally{clearTimeout(timer);}
}
async function collect(previous,{date=brazilDate(),news=null,fetchImpl=fetch,now=Date.now()}={}){
  validateSnapshot(previous);if(!validDate(date))throw Error('Data inválida.');const warnings=[];
  let games;try{games=schedule(await get('https://site.api.espn.com/apis/site/v2/sports/soccer/bra.1/scoreboard?dates='+date.replaceAll('-','')+'&limit=100','json',fetchImpl),date,warnings);}catch(e){return {snapshot:previous,changes:0,verified:0,warnings:['Agenda indisponível: '+e.message]};}
  if(!games.length)return {snapshot:previous,changes:0,verified:0,warnings:warnings.length?warnings:['Sem jogos identificados hoje; cópia anterior preservada com suas datas.']};
  if(!news)try{news=await get('https://raw.githubusercontent.com/camjr1985/catimba/codex/news-feed/news-data.json','json',fetchImpl);}catch{warnings.push('Feed de notícias indisponível.');}
  const sources=candidateSources(previous,news,date),pages=[];let cursor=0;
  await Promise.all(Array.from({length:Math.min(4,sources.length)},async()=>{while(cursor<sources.length){const url=sources[cursor++];try{pages.push(article(await get(url,'html',fetchImpl),url,now));}catch(e){warnings.push(url+' · '+e.message);}}}));
  return {...mergeSnapshot(previous,games,pages,now),warnings,pagesRead:pages.length,games:games.length};
}
async function main(args=process.argv.slice(2)){
  const flags={};for(let i=0;i<args.length;i+=2){if(!['--input','--output','--news','--date','--validate'].includes(args[i])||!args[i+1])throw Error('Argumentos inválidos.');flags[args[i]]=args[i+1];}
  if(flags['--validate']){validateSnapshot(JSON.parse(fs.readFileSync(flags['--validate'],'utf8')));console.log('Snapshot validado.');return;}
  const input=flags['--input']||'probable-lineups-data.json',output=flags['--output']||input;
  if(fs.statSync(input).size>MAX_BYTES)throw Error('Cópia excessiva.');const previous=JSON.parse(fs.readFileSync(input,'utf8'));
  const news=flags['--news']?JSON.parse(fs.readFileSync(flags['--news'],'utf8')):null;
  const result=await collect(previous,{date:flags['--date']||brazilDate(),news});
  fs.writeFileSync(output,JSON.stringify(result.snapshot,null,2)+'\n');
  console.log(JSON.stringify({changes:result.changes,verified:result.verified,pagesRead:result.pagesRead||0,games:result.games||0,updatedAt:result.snapshot.updatedAt,warnings:result.warnings}));
}
module.exports={validateClubCatalog,createClubRegistry,validateSnapshot,article,pageRecords,parseXI,schedule,hasMatchContext,mergeSnapshot,candidateSources,collect,brazilDate,teamName};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
