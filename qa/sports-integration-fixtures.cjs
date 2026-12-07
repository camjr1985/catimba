'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const clone=value=>JSON.parse(JSON.stringify(value));
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
function build(root,clock){
 const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures',name),'utf8'));
 const ic=read('sports-ic-2026-scoreboard.json'),icSummary=read('sports-ic-summary-401931552.json'),cup=read('sports-cup-scoreboard-20261206.json');
 const cupSummary=JSON.parse(fs.readFileSync(path.join(root,'qa/fixtures/espn-match-events-401913106.json'),'utf8'));
 if(ic.leagues[0].slug!=='fifa.intercontinental_cup'||cupSummary.header.id!=='401913106'||cupSummary.header.league.slug!=='bra.copa_do_brazil')throw Error('Wrong factual sports fixtures');
 const game='brasileirao:2026:cbf:371',state={version:2,participants:[{id:'carlinhos',name:'LEGACY_PRIVATE_CARLOS'},{id:'tiba',name:'LEGACY_PRIVATE_TIBA'}],predictions:{[game]:{carlinhos:[77,null],tiba:[88,88]}},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null};
 const url='https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/07/qa-isolated-sports.ghtml';
 const clubs=JSON.parse(fs.readFileSync(path.join(root,'club-catalog-data.json'),'utf8')).clubs.filter(row=>(row.memberships||[]).some(m=>m.competition==='brasileirao'&&String(m.season||row.season)==='2026'));
 const standings={slug:'bra.1',name:'Brasileirão QA',season:{year:2026},children:[{name:'Tabela QA sintética',standings:{season:2026,entries:clubs.map((c,i)=>({team:{id:String(c.espnId),displayName:c.name,uf:c.uf},stats:Object.entries({rank:i+1,points:80-i,gamesPlayed:37,wins:20,ties:8,losses:9,pointsFor:50,pointsAgainst:30,pointDifferential:20}).map(([name,value])=>({name,value}))}))}}]};
 return{clock,state,factualSummary:cupSummary,entries:{'catimba:v2':JSON.stringify(state),'other-project:sports-qa':'KEEP_EXACT_UNRELATED_BYTES'},
  hashes:{intercontinental:hash(JSON.stringify(ic)),cup:hash(JSON.stringify(cup)),cupSummary:hash(JSON.stringify(cupSummary))},
  news:{version:1,updatedAt:clock,maxItems:1800,items:[{id:url,url,title:'QA: notícia sintética para isolar a interface esportiva',sourceId:'ge',sourceName:'ge',publishedAt:clock,topic:'futebol',region:'brasil',clubIds:['flamengo'],imageUrl:null,sourceBrief:'Fixture sintética para o navegador.'}],clubFeeds:[{clubId:'flamengo',available:true}],sources:[{id:'ge',lastSuccessAt:clock,error:null}]},
  editorial:{version:1,updatedAt:clock,items:[]},
  standing(slug,season){return slug==='bra.1'?clone(standings):{name:slug==='fifa.intercontinental_cup'?'FIFA Intercontinental Cup':'Copa do Brasil',slug,season:{year:Number(season)},children:[]};},
  scoreboard(date,slug){const actual=slug==='fifa.intercontinental_cup'?ic:slug==='bra.copa_do_brazil'?cup:null;if(!actual)return {leagues:[{slug,calendar:[]}],events:[]};const value=clone(actual);if(date.length===8)value.events=value.events.filter(e=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date(e.date)).replaceAll('-','')===date);if(date.length===4)value.events=value.events.filter(e=>String(e.season.year)===date);return value;},
  summary(id){return String(id)==='401913106'?clone(cupSummary):String(id)==='401931552'?clone(icSummary):null;}
 };
}
module.exports={build,clone,hash};
