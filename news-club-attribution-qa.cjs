/* Club precision checks use the real normalizer/filter and publisher paths. */
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const {NEWS_CLUBS,WORLD_NEWS_CLUBS,getNewsClub,findNewsClub,inferNewsClubIds}=await import('./news-clubs.js');
 const {normalizeNews,filterNews}=await import('./news.js');
 const stamp=new Date().toISOString(),source='https://ge.globo.com/';
 const make=(key,title,path,clubIds)=>({title,url:source+path+key+'.ghtml',sourceId:'ge',publishedAt:stamp,region:'brasil',topic:'futebol',clubIds});
 const clubPath=club=>`futebol/times/${club}/noticia/2026/12/01/`;
 const broad=make('league','Classificação do segundo turno: Cruzeiro seguido de Flamengo e Santos','gato-mestre/noticia/2026/12/01/',NEWS_CLUBS.filter(club=>club.division==='a').map(club=>club.id));
 const ex=make('former','João Gomes, ex-Flamengo, marca na Premier League','futebol/futebol-internacional/noticia/2026/12/01/',['flamengo']);
 const clash=make('match','Flamengo x Santos: veja horário e escalações','futebol/brasileirao-serie-a/noticia/2026/12/01/',['flamengo','santos']);
 const flamengo=make('flamengo','Flamengo prepara o próximo jogo',clubPath('flamengo'),['flamengo','santos']);
 const santos=make('santos','Santos confirma o novo treinamento','sp/santos-e-regiao/'+clubPath('santos'),['santos','flamengo']);
 const vasco=make('vasco','Vasco anuncia os relacionados',clubPath('vasco'),[]);
 const other=make('corinthians','Corinthians anuncia os relacionados',clubPath('corinthians'),['flamengo']);
 const noTag=make('untagged','Flamengo e Santos estão no título, mas não há atribuição confirmada','futebol/noticia/2026/12/01/',[]);
 const renewed=make('renewed','Ex-Flamengo, atleta negocia retorno ao Flamengo','futebol/noticia/2026/12/01/',['flamengo']);
 const data=normalizeNews({version:1,updatedAt:stamp,items:[broad,ex,clash,flamengo,santos,vasco,other,noTag,renewed]});
 const ids=club=>filterNews(data.items,{clubId:club}).map(item=>item.url);
 assert.deepEqual(new Set(ids('flamengo')),new Set([clash.url,flamengo.url,renewed.url]));
 assert.deepEqual(new Set(ids('santos')),new Set([clash.url,santos.url]));
 assert.deepEqual(ids('vasco'),[vasco.url]);
 assert.ok(filterNews(data.items).some(item=>item.url===broad.url),'General coverage remains available outside club filters');
 for(const item of [broad,ex,noTag])assert.deepEqual(inferNewsClubIds(item),[]);
 assert.deepEqual(inferNewsClubIds({...flamengo,url:'https://ge.globo.com.evil.example/futebol/times/flamengo/noticia/a.ghtml'}),[]);
 const official={...make('official','Preparação para a próxima rodada','noticias/',[]),sourceId:'palmeiras',url:'https://palmeiras.com.br/noticias/rodada/'};
 assert.deepEqual(inferNewsClubIds(official),['palmeiras']);
 for(const [name,mainId] of [['Santos','santos'],['Flamengo','flamengo']]){
  const namesake=NEWS_CLUBS.find(club=>club.id!==mainId&&club.newsUrl&&club.name.toLowerCase().startsWith(name.toLowerCase()));
  assert.ok(namesake,`${name} has a checked namesake fixture`);
  const item={url:namesake.newsUrl+'noticia/2026/12/01/namesake.ghtml',title:namesake.name+' confirma treinamento',clubIds:[mainId],sourceId:'ge',topic:'futebol'};
  assert.deepEqual(inferNewsClubIds(item),[namesake.id],'Publisher identity cannot leak into a same-name club in another state');
 }
 const current=JSON.parse(fs.readFileSync('news-data.json','utf8')),normalized=normalizeNews(current);
 const leaked=current.items.find(item=>item.clubIds?.length>=20&&/segundo turno/i.test(item.title));
 if(leaked){assert.ok(!filterNews(normalized.items,{clubId:'vasco'}).some(item=>item.url===leaked.url),'An actual old broad-tagged record is cleaned at the client boundary');}
 assert.ok(fs.readFileSync('scripts/build-club-catalog.cjs','utf8').includes("'club-catalog-runtime.js'"),'The generator retains the facade/runtime split');
 assert.equal(NEWS_CLUBS.length,435);assert.ok(WORLD_NEWS_CLUBS.length>100);
 const worldMatch=make('world','Manchester City enfrenta o Real Madrid','futebol/futebol-internacional/noticia/2026/12/01/',[]);worldMatch.region='mundo';
 assert.deepEqual(new Set(inferNewsClubIds(worldMatch)),new Set(['world-espn-382','world-espn-86']));
 assert.equal(getNewsClub('world-espn-111').espnId,'111');assert.equal(findNewsClub('Juventus'),null,'Unqualified names cannot choose Italy over the Brazilian namesakes');assert.equal(findNewsClub('Juventus',{scope:'world'}).id,'world-espn-111');assert.equal(findNewsClub('ignored',{provider:'espn',teamId:'111'}).id,'world-espn-111');
 assert.equal(findNewsClub('ignored',{provider:'cbf',teamId:'world-espn-111'}),null,'Provider identities cannot cross namespaces');
 const juventusBrazil=getNewsClub('ge-301');assert.deepEqual(inferNewsClubIds({url:juventusBrazil.newsUrl+'noticia/2026/12/01/jogo.ghtml',title:'Juventus confirma treinamento',clubIds:['world-espn-111'],topic:'futebol'}),['ge-301']);
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'Barcelona de Guayaquil confirma contratação'}),[]);
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'Barcelona vence Juventus'}).sort(),['world-espn-111','world-espn-83']);
 for(const [title,id]of [['Mercado: Juventus prepara contratação','world-espn-111'],['Champions: Barcelona prepara o próximo jogo','world-espn-83'],['Veja como Juventus chegou à decisão','world-espn-111'],['Como Juventus chegou à decisão','world-espn-111']])assert.deepEqual(inferNewsClubIds({...worldMatch,title}),[id],'Editorial prefixes preserve the club subject');
 assert.deepEqual(new Set(inferNewsClubIds({...worldMatch,title:'Como vence Juventus',clubIds:['world-espn-2572']})),new Set(['world-espn-2572','world-espn-111']),'A directly attributed Como club story retains both match participants');
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'Como Juventus chegou à decisão',clubIds:['world-espn-2572']}),['world-espn-111'],'The interrogative Como is not the Italian club even when an old tag says so');
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'Ex-Real Madrid, atacante marca no exterior',clubIds:['world-espn-86']}),[]);
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'City enfrenta United'}),[],'Short aliases do not create international tags');
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'PSG anuncia os relacionados'}),['world-espn-160']);
 for(const title of ['psg anuncia os relacionados','Ex-PSG, atacante marca no exterior','PSG-SP confirma treinamento'])assert.deepEqual(inferNewsClubIds({...worldMatch,title}),[]);
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'Enner Valencia faz gol decisivo, e Boca Juniors vence'}),['world-espn-5'],'A player surname does not attribute the article to Valencia CF');
 assert.deepEqual(inferNewsClubIds({...worldMatch,title:'Everton Ribeiro fala sobre a rodada'}),[],'A player first name is not Everton FC');
 const normalizedWorld=normalizeNews({version:1,updatedAt:stamp,items:[worldMatch]});assert.equal(filterNews(normalizedWorld.items,{clubId:'world-espn-382'}).length,1);assert.equal(filterNews(normalizedWorld.items,{clubId:'flamengo'}).length,0);
 console.log('PASS precise Flamengo/Santos/Vasco filters, broad-feed cleanup, ex-club exclusion, two-club matches, official identity and homonym paths. General stories remain general; no club tags are fabricated.');
 console.log('PASS separate international catalogue, strong international attribution, Brazilian Juventus protection, explicit world identities and rejection of conflicting/short names.');
})().catch(error=>{console.error(error);process.exitCode=1;});
