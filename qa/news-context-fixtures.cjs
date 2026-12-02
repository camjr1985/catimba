'use strict';
// Every article, image and pick below is synthetic. No real reporting is fetched.
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const CLOCK='2026-12-02T15:00:00.000Z',CACHE_KEY='catimba:news:v1',CENTRAL='cbf-20112';
const clone=value=>JSON.parse(JSON.stringify(value));
const hash=raw=>crypto.createHash('sha256').update(raw).digest('hex');
const url=(section,slug)=>`https://ge.globo.com/${section}/noticia/2026/12/02/${slug}.ghtml`;
function story(section,slug,title,{clubIds=[],topic='futebol',region='brasil',minute=0}={}){
 const href=url(section,slug);return{id:href,url:href,title,sourceId:'ge',sourceName:'ge',publishedAt:new Date(Date.parse(CLOCK)-minute*60000).toISOString(),topic,region,clubIds,imageUrl:`https://s2-ge.glbimg.com/qa-context/${slug}.png`,imageCredit:'Imagem sintética exclusiva do QA',sourceBrief:'Conteúdo artificial de teste. Não representa uma notícia real.',author:null};
}
function build(root){
 const catalog=JSON.parse(fs.readFileSync(path.join(root,'club-catalog-data.json'),'utf8')).clubs;
 const central=catalog.find(row=>row.id===CENTRAL),flamengo=catalog.find(row=>row.id==='flamengo');
 if(!central||central.name!=='Central de Caruaru'||!flamengo)throw Error('Published club IDs are required.');
 const items=[
  story('futebol/times/flamengo','qa-fla-1','Flamengo prepara o jogo',{clubIds:['flamengo'],minute:0}),
  story('futebol/times/flamengo','qa-fla-2','Flamengo treina para a rodada',{clubIds:['flamengo'],minute:1}),
  story('futebol/times/flamengo','qa-fla-3','Flamengo apresenta a agenda',{clubIds:['flamengo'],minute:2}),
  story('futebol/times/flamengo','qa-fla-4','Flamengo confirma o próximo treino',{clubIds:['flamengo'],minute:3}),
  story('pe/caruaru-regiao','qa-central-1','Central prepara a equipe para a Série D',{clubIds:[CENTRAL],topic:'esportes',minute:4}),
  story('pe/caruaru-regiao','qa-central-2','Central Sport Club treina em Caruaru',{clubIds:[CENTRAL],topic:'esportes',minute:5}),
  story('futebol/futebol-internacional','qa-world','Futebol mundial abre nova rodada',{region:'mundo',minute:6}),
  story('basquete/nba','qa-nba','Flamengo é citado em notícia de basquete da NBA',{clubIds:['flamengo'],topic:'esportes',minute:7}),
  story('futebol','qa-ex-fla','Ex-Flamengo, atleta chega ao futebol europeu',{clubIds:['flamengo'],minute:8})
 ];
 const fresh={version:1,updatedAt:CLOCK,maxItems:1800,items,clubFeeds:[{clubId:'flamengo',available:true},{clubId:CENTRAL,available:true}],sources:[{id:'ge',lastSuccessAt:CLOCK,error:null}]};
 // This models the old normalized copy: raw regional provenance has already
 // been lost. The network carries exactly the same edition/time and item count.
 // No candidate-specific revision key is fabricated here.
 const old=clone(fresh);
 for(const item of old.items)if(item.clubIds.includes(CENTRAL))item.clubIds=[];
 for(const item of old.items)if(item.id.endsWith('/qa-nba.ghtml')||item.id.endsWith('/qa-ex-fla.ghtml'))item.clubIds=[];
 const game='brasileirao:2026:cbf:371';
 const state={version:2,participants:[{id:'carlinhos',name:'LEGACY_PRIVATE_CARLOS'},{id:'tiba',name:'LEGACY_PRIVATE_TIBA'},{id:'guest-qa-local',name:'LEGACY_PRIVATE_GUEST'}],predictions:{[game]:{carlinhos:[77,null],tiba:[88,88],'guest-qa-local':[66,66]}},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:null};
 const preservedEntries={'catimba:v2':JSON.stringify(state),'other-project:news-context-qa':'KEEP_EXACT_UNRELATED_BYTES'};
 const ids={flamengo:items.slice(0,4).map(row=>row.id),flamengoFeatured:items.slice(0,3).map(row=>row.id),flamengoMore:items[3].id,central:items.slice(4,6).map(row=>row.id),nba:items[7].id,exClub:items[8].id,world:items[6].id};
 return{fresh,old,ids,state,preservedEntries,entries:{...preservedEntries,[CACHE_KEY]:JSON.stringify(old)},editorial:{version:1,updatedAt:CLOCK,items:[]},
  scoreboard:{leagues:[{slug:'bra.1'}],events:[]},standings:{slug:'bra.1',name:'QA sintético',season:{year:2026},children:[]}};
}
function check(root){
 const data=build(root),assert=require('node:assert/strict');
 assert.equal(data.fresh.updatedAt,data.old.updatedAt);assert.equal(data.fresh.items.length,9);assert.equal(data.old.items.length,9);
 assert.equal(data.ids.flamengo.length,4);assert.equal(data.ids.flamengoFeatured.length,3);assert.deepEqual(data.ids.flamengo.slice(0,3),data.ids.flamengoFeatured);assert.equal(data.ids.flamengo[3],data.ids.flamengoMore);assert.equal(data.ids.central.length,2);
 for(const id of data.ids.central){const fresh=data.fresh.items.find(row=>row.id===id),old=data.old.items.find(row=>row.id===id);assert.deepEqual(fresh.clubIds,[CENTRAL]);assert.deepEqual(old.clubIds,[]);assert.equal(fresh.topic,'esportes');assert(!/\/futebol\/|\/times\//.test(new URL(id).pathname));}
 assert.equal(new Set(data.fresh.items.map(row=>row.id)).size,9);assert(!Object.keys(data.old).some(key=>/revision|normaliz/i.test(key)));
 assert.equal(data.fresh.items.find(row=>row.id===data.ids.nba).topic,'esportes');assert.match(data.fresh.items.find(row=>row.id===data.ids.exClub).title,/^Ex-Flamengo/);
 return{ok:true,articles:9,flamengo:4,flamengoFeatured:3,flamengoLowerGrid:1,regionalCentral:2,sameEdition:true,oldCacheBytes:Buffer.byteLength(data.entries[CACHE_KEY]),preservedKeys:Object.keys(data.preservedEntries),oldCacheSha256:hash(data.entries[CACHE_KEY]),freshSha256:hash(JSON.stringify(data.fresh))};
}
if(require.main===module){if(!process.argv[2])throw Error('Pass the immutable runtime directory.');process.stdout.write(JSON.stringify(check(fs.realpathSync(process.argv[2])),null,2)+'\n');}
module.exports={CLOCK,CACHE_KEY,CENTRAL,clone,hash,build,check};
