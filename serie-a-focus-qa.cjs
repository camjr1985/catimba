'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const NOW=Date.parse('2026-12-07T13:40:00Z'),H=3600000,source=process.env.CATIMBA_NEWS_SOURCE_DIR||__dirname;
const story=(id,title,clubIds=['palmeiras'],age=1,extra={})=>({id,url:`https://ge.globo.com/futebol/noticia/2026/12/07/${id}.ghtml`,title,clubIds,publishedAt:new Date(NOW-age*H).toISOString(),region:'brasil',topic:'futebol',sourceId:'ge',...extra});
(async()=>{
 const impact=await import(pathToFileURL(path.join(source,'news-impact.js'))),home=await import(pathToFileURL(path.join(source,'news-home.js'))),options={now:NOW},info=i=>impact.getNewsImpact(i,options);let passed=0;
 const check=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
 check('compound confirmed championship forms retain sporting meaning',()=>{
  for(const prefix of['bi','tri','tetra','penta','hexa','hepta','octa','enea','deca'])for(const suffix of['campeão','campeã'])assert.equal(info(story('title','Clube se torna '+prefix+suffix+' da Copa do Brasil')).postRoundKind,'champion');
 });
 check('compound titles respect negation, speculation, vice and original edition',()=>{
  for(const title of['Clube não é pentacampeão da Copa do Brasil','Clube não se torna pentacampeão da Copa do Brasil','Clube pode ser pentacampeão da Copa do Brasil','Clube será pentacampeão da Copa do Brasil','Se vencer, clube é pentacampeão','Clube é pentacampeão se vencer','Clube desmente que é pentacampeão','Clube é pentacampeão virtual','Clube é vice-campeão da Copa do Brasil','Clube foi pentacampeão da Copa do Brasil em 2015','Clube sub-17 é pentacampeão','Clube feminino é pentacampeão'])assert.equal(info(story('negative',title)).postRoundKind,null,title);
 });
 check('post-match reports cannot become pre-match Cup coverage',()=>{
  for(const title of['Atuações do clube: atacante é destaque na final da Copa do Brasil; dê suas notas','Final da Copa do Brasil quebra recordes de público e renda','Zagueiro é expulso no banco na final da Copa do Brasil','Veja lance de pênalti na final da Copa do Brasil','Clube vence rival na final da Copa do Brasil'])assert.equal(info(story('post',title)).postRoundKind,null,title);
  for(const title of['Clubes decidem Copa do Brasil no domingo','Final da Copa do Brasil: onde assistir, horário e escalações','Clube disputa final da Copa do Brasil'])assert.equal(info(story('preview',title)).postRoundKind,'cup-preview',title);
 });
 check('sporting continental preparation ranks ahead of transport trivia',()=>{
  const preparation=story('prep','Clube controla festa por título e inicia atividades com foco no Intercontinental'),plane=story('plane','Avião que leva clube ao Intercontinental tem assentos que viram cama',undefined,.5);
  assert.equal(info(preparation).kind,'stakes');assert.equal(info(preparation).postRoundKind,null);assert(info(preparation).score>info(plane).score);assert.equal(info(plane).kind,'routine');
  for(const title of['Clube treina para o Intercontinental','Clube divulga inscritos no Intercontinental','Clube confirma convocados para o Mundial de Clubes'])assert.equal(info(story('training',title)).kind,'stakes',title);
 });
 check('travel, corporate, hypothetical and stale preparation never earn sporting priority',()=>{
  for(const title of['Hotel do clube para o Intercontinental tem piscina','Avião do clube ao Mundial de Clubes tem 272 lugares','Conselho deliberativo inicia atividades para o Intercontinental','Clube pode retomar atividades para o Intercontinental'])assert.notEqual(info(story('trivia',title)).kind,'stakes',title);
  assert.equal(info(story('stale','Clube treina para o Intercontinental',undefined,49)).lowPriority,true);
 });
 const recent=[story('fresh1','Grêmio renova contrato com jogador',['gremio'],1),story('fresh2','Flamengo anuncia contratação de atacante',['flamengo'],2),story('fresh3','Vasco contrata goleiro',['vasco'],3)],champion=story('champion','Palmeiras se torna pentacampeão da Copa do Brasil',['palmeiras'],18),preparation=story('pal-prep','Palmeiras inicia atividades com foco no Intercontinental',['palmeiras'],.5),local=story('local','Icasa é campeão da Fares Lopes',['ge-1390'],20);
 check('national membership is the identified 20 clubs of Serie A 2026',()=>{
  assert.equal(home.HOME_CLUBS.length,20);assert(home.HOME_CLUBS.every(c=>c.memberships.some(m=>m.competition==='brasileirao'&&m.division==='a'&&m.season==='2026')));assert(!home.HOME_CLUBS.some(c=>c.id==='ge-1390'));
 });
 check('Serie A leads recent coverage while genuine urgent facts remain first',()=>{
  const foreign=story('foreign','PSG anuncia contratação de atacante',['world-espn-160'],.1,{region:'mundo'}),page=home.selectImpactHighlights([...recent,foreign],options);assert.deepEqual(new Set(page.slice(0,3)),new Set(recent));
  const urgent=story('urgent','Jogador sofre fratura e lesão grave',['world-espn-160'],3,{region:'mundo'});assert.equal(home.selectImpactHighlights([...recent,urgent],options)[0],urgent);
 });
 check('one previous confirmed Serie A outcome reserves fourth without stealing three recent events',()=>{
  const input=[champion,preparation,local,...recent],before=JSON.stringify(input),page=home.selectImpactHighlights(input,options);
  assert.deepEqual(new Set(page.slice(0,3)),new Set(recent));assert.equal(page[3],champion);assert.equal(new Set(page.flatMap(i=>i.clubIds)).size,4);assert.equal(JSON.stringify(input),before);
 });
 check('a current urgent fact of the champion club overrides the previous result reservation',()=>{
  const urgent=story('urgent-champion','Jogador do Palmeiras sofre fratura e lesão grave',['palmeiras'],1),input=[champion,urgent,...recent],before=JSON.stringify(input),page=home.selectImpactHighlights(input,options);
  assert.equal(page[0],urgent);assert(!page.includes(champion));assert.equal(JSON.stringify(input),before);
  const noCurrentUrgency=home.selectImpactHighlights([champion,{...urgent,publishedAt:new Date(NOW-13*H).toISOString()},...recent],options);assert.equal(noCurrentUrgency[3],champion);
 });
 check('reserve cannot be triggered by an old title, a projected fall, an incident or an unknown club',()=>{
  for(const held of[story('expired','Palmeiras é campeão da Copa do Brasil',['palmeiras'],49),story('projected','Palmeiras pode ser campeão da Copa do Brasil',['palmeiras'],18),story('denied','Palmeiras não é campeão da Copa do Brasil',['palmeiras'],18),story('violence','Torcedor morre após a final',['palmeiras'],18),local]){
   const page=home.selectImpactHighlights([held,preparation,...recent],options);assert(page.slice(0,3).includes(preparation),held.title);
  }
 });
 check('sparse and single-club editions keep available recent coverage',()=>{
  assert(home.selectImpactHighlights([champion,preparation,recent[0]],options).includes(preparation));
  const filtered=home.selectImpactHighlights([champion,preparation],{...options,diversifyClubs:false});assert.equal(filtered[0],preparation);assert(filtered.includes(champion));
 });
 check('regional and interior coverage survive the new cover reservation without input mutation',()=>{
  const incident=story('incident','Morre ex-jogador do Palmeiras',['palmeiras'],20),input=[champion,preparation,local,incident,...recent],before=JSON.stringify(input),edition=home.selectHomeEdition(input,options),regional=edition.regions.flatMap(r=>r.items);
  assert(regional.includes(preparation));assert(regional.includes(local));assert.equal(JSON.stringify(input),before);assert.equal(new Set([...edition.highlights,...regional].map(i=>i.url)).size,edition.highlights.length+regional.length);
 });
 console.log(JSON.stringify({passed,total:12,scope:'Confirmed compound titles, preview distinction, sporting preparation, 20 verified clubs and bounded fourth cover reservation; no network, writes or AI.'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
