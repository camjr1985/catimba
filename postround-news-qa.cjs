'use strict';
const assert=require('node:assert/strict');
const NOW=Date.parse('2026-12-03T09:00:00Z'),HOUR=3600000;
const story=(id,title,clubIds=['flamengo'],age=1,extra={})=>({id,url:'https://ge.globo.com/futebol/noticia/2026/12/03/'+id+'.ghtml',sourceId:'ge',title,topic:'futebol',region:'brasil',clubIds,publishedAt:new Date(NOW-age*HOUR).toISOString(),...extra});
(async()=>{
 const impact=await import('./news-impact.js'),home=await import('./news-home.js'),options={now:NOW};let passed=0;
 const check=(name,fn)=>{fn();passed++;console.log('PASS '+name);},info=item=>impact.getNewsImpact(item,options),kind=title=>info(story('probe',title)).postRoundKind;
 check('affirmative current title and trophy coverage keep the existing decisive category',()=>{
  for(const title of ['Flamengo é campeão brasileiro','Flamengo conquista o título do Brasileirão','Flamengo celebra título do Brasileirão','Flamengo levanta a taça do Brasileirão','Flamengo faz festa da taça do Brasileirão']){const item=story('champ',title);assert.equal(info(item).postRoundKind,'champion',title);assert.equal(info(item).kind,'decisive',title);assert(impact.isImportantImpact(item,options));}
 });
 check('relegation recognizes direct state, descent and confirmed outcome forms',()=>{
  for(const title of ['Internacional é rebaixado no Brasileirão','Internacional cai à Série B após empate','Botafogo volta à Série B','Internacional tem a queda confirmada','Rebaixamento do Inter: clube confirma o rebaixamento'])assert.equal(kind(title),'relegation',title);
 });
 check('negation and conditional outcomes cannot become confirmed sporting events',()=>{
  for(const title of ['Flamengo não é campeão','Flamengo não foi campeão','Flamengo não conquista título','Flamengo pode ser campeão','Flamengo será campeão','Flamengo garante título se vencer','Flamengo é campeão caso o rival perca','Se Flamengo vencer, é campeão','Flamengo é campeão virtual','Flamengo é campeão moral','Simulação: Flamengo é campeão','Internacional não cai à Série B','Internacional não foi rebaixado','Internacional evita rebaixamento','Internacional escapa de cair à Série B','Internacional pode voltar à Série B','Internacional cai à Série B se perder','Clube desmente que é campeão','CBF nega que Flamengo é campeão','Fake news: Flamengo é campeão']){const item=story('neg',title);assert.equal(info(item).postRoundKind,null,title);assert.notEqual(info(item).kind,'decisive',title);}
 });
 check('an unrelated negative clause does not erase an affirmative result',()=>{
  assert.equal(kind('Flamengo não vence, mas é campeão brasileiro'),'champion');assert.equal(kind('Flamengo é campeão e não jogará outra competição'),'champion');assert.equal(kind('Grêmio escapa e Internacional é rebaixado'),'relegation');
 });
 check('historic, biographical and junior titles never reserve post-round positions',()=>{
  for(const title of ['Flamengo foi campeão em 2021','Flamengo celebra título de 2025','Homenagem ao Flamengo que foi campeão','Ex-campeão, Flamengo prepara o próximo jogo','Campeão de novo com o Flamengo, Bruno Henrique não pensa em aposentadoria','Flamengo sub-17 é campeão do torneio','Flamengo feminino conquista título','Flamengo recebe título de cidadão honorário'])assert.equal(kind(title),null,title);
 });
 const celebration=story('celebration','Análise: Flamengo festeja com a torcida, mas se vê cercado de incertezas',['flamengo'],1,{sourceBrief:'Fla e Chape fazem jogo preguiçoso com situações já resolvidas; Maracanã vive clima de celebração pelo décimo título'});
 check('supplied current title-celebration excerpt explains the actual headline without rewriting it',()=>{
  const before=JSON.stringify(celebration);assert.equal(info(celebration).postRoundKind,'champion');assert.equal(info({...celebration,sourceBrief:'Torcedores comentam o futebol e as próximas férias.'}).postRoundKind,null);assert.equal(info({...celebration,sourceBrief:'Maracanã vive clima de celebração pelo título de 2021.'}).postRoundKind,null);assert.equal(info({...celebration,title:'Flamengo celebra título',sourceBrief:'O clube relembra a conquista do título de 2021.'}).postRoundKind,null);assert.equal(info({...celebration,title:'Campeão de novo com o Flamengo, Bruno Henrique não pensa em aposentadoria'}).postRoundKind,null);assert.equal(JSON.stringify(celebration),before);
 });
 const cup=story('cup','Grêmio e Palmeiras decidem Copa do Brasil no domingo',['gremio','palmeiras']);
 check('Cup previews rank above routine training but never assert a winner or start severe retention',()=>{
  assert.equal(info(cup).postRoundKind,'cup-preview');assert.equal(info(cup).kind,'stakes');assert(info(cup).importance<80);assert.equal(impact.isImportantImpact(cup,options),false);assert(info(cup).score>info(story('training','Palmeiras treina para o próximo jogo',['palmeiras'])).score);assert.equal(info({...cup,publishedAt:new Date(NOW-49*HOUR).toISOString()}).postRoundKind,null);assert.equal(info({...cup,publishedAt:new Date(NOW-49*HOUR).toISOString()}).lowPriority,true);
 });
 check('Cup results remain results, and old editions are not current previews',()=>{
  const result=story('cup-result','Palmeiras vence o Grêmio na final da Copa do Brasil',['palmeiras','gremio']);assert.equal(info(result).kind,'performance');assert.equal(info(result).postRoundKind,null);assert.equal(kind('Relembre a final da Copa do Brasil de 2021'),null);assert.equal(info({...cup,title:'Palmeiras é campeão da Copa do Brasil'}).postRoundKind,'champion');
 });
 check('publication freshness and football topic are required independently of title words',()=>{
  for(const extra of [{topic:'esportes'},{publishedAt:new Date(NOW-8*24*HOUR).toISOString()},{publishedAt:new Date(NOW+HOUR).toISOString()},{publishedAt:'not-a-date'}])assert.equal(info(story('stale','Flamengo é campeão brasileiro',['flamengo'],1,extra)).postRoundKind,null);
 });
 const held=(item,started=3)=>({...item,impactStartedAt:new Date(NOW-started*HOUR).toISOString(),impactUntil:new Date(NOW+(48-started)*HOUR).toISOString()});
 const doping=held(story('doping','Segundo ge, Jorginho teve antidoping positivo',['flamengo'],24)),death=held(story('death','Morre Palhinha, ídolo do São Paulo',['sao-paulo'],4)),champion=story('champion','Flamengo é campeão do Brasileirão'),relegated=story('relegated','Internacional cai à Série B',['internacional']);
 check('current title/relegation join the recent prefix without duplicating a club for a prior hold',()=>{
  const items=[doping,death,champion,relegated,cup],before=JSON.stringify(items),page=home.selectImpactHighlights(items,options);assert(page.slice(0,3).every(item=>[death,champion,relegated].includes(item)));assert.equal(page[3],cup);assert(!page.includes(doping));assert(page.includes(death));assert.equal(JSON.stringify(items),before);assert.deepEqual(impact.validateImpactHold(doping,{...options,activeOnly:true}),{startedAt:doping.impactStartedAt,until:doping.impactUntil});assert.deepEqual(impact.validateImpactHold(death,{...options,activeOnly:true}),{startedAt:death.impactStartedAt,until:death.impactUntil});
 });
 check('the initial sporting positions diversify themes and club identities',()=>{
  const anotherChampion=story('other-champ','Palmeiras é campeão da Libertadores',['palmeiras'],.5),anotherRelegated=story('other-drop','Botafogo cai à Série B',['botafogo'],.5),top=home.selectImpactHighlights([champion,anotherChampion,relegated,anotherRelegated,doping,death],{...options,limit:2});assert.equal(top.length,2);assert.equal(info(top[0]).postRoundKind,'champion');assert.equal(info(top[1]).postRoundKind,'relegation');assert.equal(new Set(top.flatMap(x=>x.clubIds)).size,2);
 });
 const photo='https://s2-ge.glbimg.com/supplied-champion-photo.jpg',rich=story('rich','Flamengo levanta a taça do Brasileirão',['flamengo'],2,{imageUrl:photo,imageCredit:'Crédito informado pela publicação'}),withoutPhoto=story('bare','Flamengo é campeão brasileiro',['flamengo'],.5);
 check('a supplied photo wins only among coverage of the same identified club and competition event',()=>{
  const unrelated=story('other-photo','Palmeiras anuncia contratação',['palmeiras'],0,{imageUrl:'https://s2-ge.glbimg.com/unrelated.jpg'}),input=[withoutPhoto,rich,unrelated],before=JSON.stringify(input),top=home.selectImpactHighlights(input,{...options,editorialUrls:new Set([withoutPhoto.url])});assert.equal(top[0],rich);assert(!top.includes(withoutPhoto));assert.equal(top[0].imageUrl,photo);assert.equal(JSON.stringify(input),before);
 });
 check('different competitions and ambiguous multi-club reports are not merged as one title',()=>{
  const otherCup=story('other-cup','Flamengo é campeão da Copa do Brasil',['flamengo'],.1),ambiguous=story('ambiguous','Flamengo vence Chapecoense e conquista o título brasileiro',['flamengo','chapecoense'],.1);const all=[withoutPhoto,rich,otherCup,ambiguous],page=home.selectHomeEdition(all,{...options,limit:0}),used=page.regions.flatMap(x=>x.items);assert(used.some(x=>x===otherCup||x===ambiguous));assert(!used.includes(withoutPhoto)||!used.includes(rich),'The exactly identified Brazilian title has one representative');
 });
 check('expired post-round freshness does not reserve the first positions or mutate hold history',()=>{
  const old={...champion,publishedAt:new Date(NOW-49*HOUR).toISOString()},before=JSON.stringify([old,doping,death]),top=home.selectImpactHighlights([old,doping,death,cup],options);assert.deepEqual(new Set(top.slice(0,2)),new Set([death,cup]));assert(top.includes(doping));assert.equal(JSON.stringify([old,doping,death]),before);assert.equal(home.selectImpactHighlights([champion,relegated],{...options,limit:0}).length,0);
 });
 check('Cup and regional coverage remain available without duplicating articles or changing the input',()=>{
  const items=[champion,relegated,cup,doping,death],before=JSON.stringify(items),edition=home.selectHomeEdition(items,options),shown=[...edition.highlights,...edition.regions.flatMap(x=>x.items)];assert(shown.includes(cup));assert.equal(new Set(shown.map(x=>x.url)).size,shown.length);assert.equal(JSON.stringify(items),before);assert.equal(impact.validateImpactHold(cup,options),null);
 });
 check('negated or future nominal trophy ceremonies never become confirmed title coverage',()=>{
  for(const title of ['Flamengo não terá festa da taça do Brasileirão','Flamengo terá entrega da taça do Brasileirão no domingo','Flamengo terá uma festa da taça do Brasileirão','Não haverá festa da taça do Brasileirão','Flamengo fará entrega da taça do Brasileirão no domingo','Flamengo pode fazer festa da taça do Brasileirão','Flamengo prepara uma entrega da taça do Brasileirão','Flamengo terá no domingo entrega da taça do Brasileirão']){const item=story('ceremony',title);assert.equal(info(item).postRoundKind,null,title);assert.equal(impact.isImportantImpact(item,options),false,title);}
  assert.equal(info(celebration).postRoundKind,'champion');assert.equal(kind('Flamengo faz festa da taça do Brasileirão'),'champion');
 });
 check('a next-season consequence does not erase the confirmed current relegation',()=>{
  for(const title of ['Internacional é rebaixado e jogará a Série B em 2027','Botafogo é rebaixado pela quarta vez e disputará a Série B em 2027','Internacional é rebaixado pela primeira vez desde 2016']){const item=story('next-season',title,['internacional']);assert.equal(info(item).postRoundKind,'relegation',title);assert.equal(impact.isImportantImpact(item,options),true,title);}
  for(const title of ['Internacional foi rebaixado em 2016','Flamengo foi campeão brasileiro em 2021','Flamengo celebra título de 2025'])assert.equal(kind(title),null,title);
 });
 check('a headline mentioning two competitions cannot borrow the photographed winner of either',()=>{
  const mixed=story('mixed','Flamengo é campeão brasileiro e prepara a final da Copa do Brasil'),cupWinner=story('cup-winner','Flamengo é campeão da Copa do Brasil',['flamengo'],1,{imageUrl:'https://s2-ge.glbimg.com/different-cup-photo.jpg'}),before=JSON.stringify([mixed,cupWinner]);
  const shown=home.selectImpactHighlights([mixed,cupWinner],{...options,diversifyClubs:false});assert.equal(shown.length,2);assert(shown.includes(mixed));assert(shown.includes(cupWinner));assert.equal(mixed.imageUrl,undefined);assert.equal(JSON.stringify([mixed,cupWinner]),before);
 });
 check('Decisão as a club name is not a Cup-final preview',()=>{
  const item=story('decisao-goiana','Decisão Goiana garante vaga inédita na disputa da Copa do Brasil',[]);assert.equal(info(item).postRoundKind,null);assert.equal(info(item).kind,'qualification');assert.equal(impact.isImportantImpact(item,options),false);
  assert.equal(info({...cup,title:'Grêmio e Palmeiras: ingressos para a decisão da Copa do Brasil'}).postRoundKind,'cup-preview');assert.equal(info({...cup,title:'Grêmio x Palmeiras: ingressos para a final da Copa do Brasil começam a ser vendidos nesta quinta-feira'}).postRoundKind,'cup-preview');
 });
 check('the actual supplied25-word RSS celebration is affirmative despite an unrelated coach negative',()=>{
  const sourceBrief='Leonardo Jardim confirma que não continua no Flamengo Depois de comemorar no Nubank Parque e em festas particulares, o Flamengo enfim conseguiu celebrar o título',item={...celebration,sourceBrief},before=JSON.stringify(item);assert.equal(sourceBrief.split(/\s+/).length,25);assert.equal(info(item).postRoundKind,'champion');assert.equal(info(item).kind,'decisive');assert.equal(info({...item,sourceBrief:sourceBrief.replace('enfim conseguiu','não conseguiu')}).postRoundKind,null);assert.equal(JSON.stringify(item),before);
 });
 console.log(`${passed}/${passed} post-round editorial groups passed; synthetic coverage only, no network, authored text, storage or result fabrication.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
