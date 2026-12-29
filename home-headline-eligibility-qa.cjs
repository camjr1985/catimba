'use strict';
const assert=require('node:assert/strict');
(async()=>{
 const home=await import('./news-home.js');
 const NOW=Date.parse('2026-12-29T16:25:00Z'),HOUR=3600000,tests=[];
 const story=(id,club,title,extra={})=>({id,url:'https://ge.globo.com/futebol/noticia/2026/12/29/'+id+'.ghtml',sourceId:'ge',sourceName:'ge',topic:'futebol',region:'brasil',publishedAt:new Date(NOW-HOUR).toISOString(),title,clubIds:club?[club]:[],...extra});
 const athletic=()=>story('athletic','cbf-59896','Hudson assume direção do Athletic',{clubIds:['cbf-59896','sao-paulo'],url:'https://ge.globo.com/mg/zona-da-mata-centro-oeste/futebol/times/athletic-club/noticia/2026/12/29/novo-diretor.ghtml',sourceBrief:'Ex-volante assume novo cargo no clube mineiro.'});
 const women=()=>story('women','palmeiras','Palmeiras recebe propostas por Tainá Maranhão',{topic:'palmeiras',sourceBrief:'Atacante de 22 anos pretende se tornar ainda mais valorizada.'});
 const men=()=>[
  story('flu','fluminense','Fluminense anuncia contratação de lateral'),
  story('santos','santos','Santos acerta contratação de zagueiro'),
  story('galo','atletico-mg','Atlético-MG confirma contratação de atacante'),
  story('corinthians','corinthians','Corinthians anuncia contratação de meia')
 ];
 const test=(name,run)=>tests.push({name,run});
 test('Athletic canonical ID is excluded even when former São Paulo is also tagged',()=>assert.equal(home.isMainHomeHighlightEligible(athletic()),false));
 test('Athletic source path remains excluded if its current club ID is absent',()=>assert.equal(home.isMainHomeHighlightEligible({...athletic(),clubIds:['sao-paulo']}),false));
 test('Atlético-MG and Athletico-PR are distinct eligible identities',()=>{assert.equal(home.isMainHomeHighlightEligible(men()[2]),true);assert.equal(home.isMainHomeHighlightEligible(story('cap','athletico-pr','Athletico-PR anuncia reforço')),true);});
 test('a foreign Athletic name is not confused with the Minas catalogue identity',()=>assert.equal(home.isMainHomeHighlightEligible(story('bilbao','world-espn-93','Athletic Bilbao anuncia reforço',{url:'https://ge.globo.com/futebol/futebol-internacional/times/athletic-bilbao/noticia/2026/12/29/reforco.ghtml'})),true));
 test('a supplied women-football source path is a reliable category signal',()=>assert.equal(home.isWomensFootballArticle(story('category','palmeiras','Clube confirma reforço',{url:'https://ge.globo.com/futebol/futebol-feminino/noticia/2026/12/29/reforco.ghtml'})),true));
 test('explicit feminine competition wording is recognized with accents',()=>assert.equal(home.isWomensFootballArticle(story('competition','palmeiras','Seleção feminina anuncia convocação')),true));
 test('a feminine player subject in the supplied brief does not need a name list',()=>assert.equal(home.isWomensFootballArticle(story('role','flamengo','Clube anuncia renovação',{sourceBrief:'Artilheira do elenco assina novo contrato.'})),true));
 test('the actual supplied reflexive feminine brief identifies the referenced Palmeiras story',()=>{assert.equal(home.isWomensFootballArticle(women()),true);assert.equal(home.isMainHomeHighlightEligible(women()),false);});
 test('renaming a player never changes the source-based feminine classification',()=>assert.equal(home.isWomensFootballArticle({...women(),title:'Clube recebe propostas por nova atleta'}),true));
 test('a person name alone never guesses a gender or football category',()=>{assert.equal(home.isWomensFootballArticle(story('name','palmeiras','Marta fala sobre o novo projeto')),false);assert.equal(home.isWomensFootballArticle({...women(),sourceBrief:'Atacante analisa propostas e deseja seguir no clube.'}),false);});
 test('a male story quoting a player or women-football remark remains eligible',()=>{const item=story('quoted','flamengo','Atacante comenta: “A jogadora merece apoio no futebol feminino”',{sourceBrief:"Jogador explica: 'A artilheira foi importante no projeto'."});assert.equal(home.isWomensFootballArticle(item),false);assert.equal(home.isMainHomeHighlightEligible(item),true);});
 test('female words in the URL query do not classify a normal source path',()=>assert.equal(home.isWomensFootballArticle(story('query','flamengo','Flamengo anuncia contratação',{url:'https://ge.globo.com/futebol/noticia/2026/12/29/reforco.ghtml?next=/futebol-feminino/'})),false));
 test('the direct main cover never admits excluded rows through recent fallback',()=>{const excluded=[athletic(),women()],out=home.selectDirectHomeHighlights([...excluded,...men()],{now:NOW});assert.equal(out.length,4);assert(out.every(row=>!excluded.includes(row)));assert(out.some(row=>row.clubIds.includes('atletico-mg')));});
 test('a sparse direct edition does not refill with excluded rows',()=>{const only=men()[0],out=home.selectDirectHomeHighlights([athletic(),women(),only],{now:NOW});assert.deepEqual(out,[only]);assert.deepEqual(home.selectDirectHomeHighlights([athletic(),women()],{now:NOW}),[]);});
 test('a women subject cannot bypass the main exclusion through a major-title slot',()=>{const item=story('world-title','palmeiras','Palmeiras é campeã mundial',{sourceBrief:'Jogadoras celebram a conquista internacional.'});assert.equal(home.isMajorInternationalTitle(item,{now:NOW}),true);assert(!home.selectDirectHomeHighlights([item,...men()],{now:NOW}).includes(item));});
 test('the home wrapper applies the rule in both direct and impact cover modes',()=>{for(const direct of [true,false]){const excluded=[athletic(),women()],out=home.selectHomeEdition([...excluded,...men()],{now:NOW,direct});assert(out.highlights.every(row=>!excluded.includes(row)));}});
 test('the old home-only selector also cannot refill with excluded rows',()=>assert.deepEqual(home.selectHomeHighlights([athletic(),women()],{limit:3}),[]));
 test('club-filtered impact results keep both kinds of source material available',()=>{for(const item of [athletic(),women()])assert(home.selectImpactHighlights([item],{now:NOW,diversifyClubs:false}).includes(item));});
 test('regional coverage and the home reading list retain excluded sources',()=>{const input=[athletic(),women()],out=home.selectHomeEdition(input,{now:NOW,direct:true});assert.equal(out.highlights.length,0);const regions=out.regions.flatMap(row=>row.items);assert(input.every(item=>regions.includes(item)));assert(input.every(item=>out.recentItems.includes(item)));});
 test('selection preserves source objects, dates, credits, authored content and metadata',()=>{const input=[athletic(),women(),...men()].map((item,i)=>({...item,imageCredit:'Crédito original '+i,paragraphs:['Texto original '+i],commentary:'Comentário original '+i,impactStartedAt:'2026-12-29T15:00:00Z',impactUntil:'2026-12-31T15:00:00Z'})),before=JSON.stringify(input);const out=home.selectHomeEdition(input,{now:NOW,direct:true});assert.equal(JSON.stringify(input),before);assert(out.highlights.every(item=>input.includes(item)));assert(out.regions.flatMap(row=>row.items).every(item=>input.includes(item)));});
 test('empty and explicit zero/small-limit direct calls stay bounded',()=>{assert.deepEqual(home.selectDirectHomeHighlights([],{now:NOW}),[]);assert.deepEqual(home.selectDirectHomeHighlights(men(),{now:NOW,limit:0}),[]);assert.equal(home.selectDirectHomeHighlights(men(),{now:NOW,limit:2}).length,2);});
 let passed=0;
 for(const {name,run}of tests){try{run();console.log('PASS '+name);passed++;}catch(error){console.error('FAIL '+name);throw error;}}
 console.log(JSON.stringify({ok:true,passed,total:tests.length,scope:'Main home headlines only; isolated Node assertions, no network/browser/publication.'}));
})().catch(error=>{console.error(error);process.exitCode=1;});
