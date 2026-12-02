'use strict';
// Every player/coach/article below is synthetic. Only event/team identity and the
// published catalogue/seed structure are reused to exercise real validators.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const DAY='2026-12-02',CLOCK='2026-12-02T15:00:00Z';
const clone=value=>JSON.parse(JSON.stringify(value));
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const key=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
function teamKey(value){const k=key(value);return [['vasco','vascodagama'],['redbullbragantino','rbbragantino','bragantino'],['athleticopr','athleticoparanaense'],['atleticomg','atleticomineiro'],['botafogo','botafogofr']].find(list=>list.includes(k))?.[0]||k;}
function build(root){
 const seedRaw=fs.readFileSync(path.join(root,'probable-lineups-data.json'));
 const seed=JSON.parse(seedRaw),catalog=JSON.parse(fs.readFileSync(path.join(root,'club-catalog-data.json'),'utf8')).clubs;
 const clubs=catalog.filter(row=>(row.memberships||[]).some(m=>m.competition==='brasileirao'&&String(m.season||row.season)==='2026'));
 if(clubs.length!==20||seed.version!==1||seed.matches.length!==10||seed.matches.some(match=>match.matchDate!==DAY||match.teams.length!==2))throw Error('Fixtures require the frozen same-day ten-match/twenty-team seed and real catalogue.');
 const club=name=>{const found=clubs.filter(row=>teamKey(row.name)===teamKey(name));if(found.length!==1||!/^\d+$/.test(String(found[0].espnId)))throw Error('Ambiguous catalogue team '+name);return found[0];};
 const probable=clone(seed);probable.updatedAt=CLOCK;
 probable.matches.forEach(match=>match.teams.forEach(team=>{
  team.coach='QA Técnico '+team.name;team.sourceLabel='ge · fixture QA';team.asOf='02/12/2026';team.sourceUpdatedAt='2026-12-02T12:00:00Z';
  team.players=team.players.map((player,index)=>({...player,name:`QA ${team.name} titular ${index+1}`,alternatives:index===1?[`QA alternativa ${team.name}`]:undefined}));
  team.bench=[];team.notes=['QA: fixture sintética de interface; não representa notícia nem escalação real.','QA: posições ilustrativas; fonte e data devem continuar visíveis.'];
 }));
 const matches=probable.matches.map(match=>({...match,homeClub:club(match.home),awayClub:club(match.away)}));
 const events=matches.map(match=>({id:String(match.eventId),date:match.kickoff,name:`QA ${match.home} x ${match.away}`,season:{year:Number(match.season)},status:{type:{state:'pre',name:'STATUS_SCHEDULED',completed:false}},links:[{rel:['summary'],href:`https://www.espn.com.br/futebol/partida/_/jogoId/${match.eventId}`}],competitions:[{id:String(match.eventId),date:match.kickoff,status:{type:{state:'pre',name:'STATUS_SCHEDULED',completed:false}},competitors:[['home',match.homeClub,match.home],['away',match.awayClub,match.away]].map(([homeAway,record,name])=>({homeAway,score:'0',team:{id:String(record.espnId),displayName:name}})),venue:{fullName:'Estádio sintético de QA'}}]}));
 const ordered=[...clubs].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
 const entries=ordered.map((record,i)=>({team:{id:String(record.espnId),displayName:record.name,uf:record.uf},stats:Object.entries({rank:i+1,points:80-i*2,gamesPlayed:37,wins:20-i%4,ties:8+i%4,losses:9,pointsFor:60-i,pointsAgainst:30+i,pointDifferential:30-i*2}).map(([name,value])=>({name,value,displayValue:String(value)}))}));
 const game='brasileirao:2026:cbf:371';
 const state={version:2,participants:[{id:'carlinhos',name:'LEGACY_PRIVATE_CARLOS'},{id:'tiba',name:'LEGACY_PRIVATE_TIBA'},{id:'guest-qa-local',name:'LEGACY_PRIVATE_GUEST'}],predictions:{[game]:{carlinhos:[77,null],tiba:[88,88],'guest-qa-local':[66,66]}},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null};
 const url='https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/qa-table-matchday.ghtml';
 return{seedSha256:hash(seedRaw),matches,probable,state,entries:{'catimba:v2':JSON.stringify(state),'other-project:table-matchday-qa':'KEEP_EXACT_UNRELATED_BYTES'},
  standings:{slug:'bra.1',name:'Brasileirão QA',season:{year:2026},children:[{name:'Tabela QA',standings:{season:2026,entries}}]},
  news:{version:1,updatedAt:CLOCK,maxItems:1800,items:[{id:url,url,title:'QA Jogos de hoje: notícia sintética',sourceId:'ge',sourceName:'ge',publishedAt:CLOCK,topic:'futebol',region:'brasil',clubIds:['flamengo'],imageUrl:null,sourceBrief:'Fixture sintética; não representa notícia real.'}],clubFeeds:[{clubId:'flamengo',available:true}],sources:[{id:'ge',lastSuccessAt:CLOCK,error:null}]},
  editorial:{version:1,updatedAt:CLOCK,items:[{url,checkedAt:'QA sintética',paragraphs:['Texto artificial exclusivo para testar o portal.']}]},
  scoreboard(date=DAY.replaceAll('-',''),slug='bra.1'){return{leagues:[{slug,calendar:[CLOCK]}],events:date===DAY.replaceAll('-','')&&slug==='bra.1'?clone(events):[]};},
  summary(eventId,mode='probable'){
   const match=matches.find(row=>String(row.eventId)===String(eventId));if(!match)return null;
   const teams=[['home',match.homeClub,match.home],['away',match.awayClub,match.away]];
   const competitors=teams.map(([homeAway,record,name])=>({homeAway,score:'0',team:{id:String(record.espnId),displayName:name}}));
   const result={header:{id:String(eventId),season:{year:2026},league:{slug:'bra.1'},competitions:[{id:String(eventId),date:match.kickoff,status:{type:{state:'pre',name:'STATUS_SCHEDULED',completed:false}},competitors}],links:[{rel:['summary'],href:`https://www.espn.com/soccer/match/_/gameId/${eventId}`}]},rosters:teams.map(([side,record,name],index)=>({team:{id:String(record.espnId),displayName:name},...(index===0&&mode!=='probable'?{formation:'4-4-2',roster:Array.from({length:mode==='partial'?10:11},(_,i)=>({athlete:{id:String(Number(eventId)*100+i+1),displayName:`QA XI ESPN ${name} ${i+1}`},jersey:String(i+1),starter:true,formationPlace:i+1,position:{abbreviation:i===0?'GK':i<5?'D':i<9?'M':'F'},stats:[]}))}:{})})),boxscore:{teams:[]},keyEvents:[]};
   if(mode==='wrong-event')result.header.id='999999999';
   if(mode==='wrong-team-ids'){competitors[0].team.id='999999';result.rosters[0].team.id='999999';}
   if(mode==='wrong-home-away'){competitors[0].homeAway='away';competitors[1].homeAway='home';}
   if(mode==='wrong-kickoff')result.header.competitions[0].date=new Date(Date.parse(match.kickoff)+300000).toISOString();
   return result;
  }
 };
}
module.exports={DAY,CLOCK,clone,hash,teamKey,build};
