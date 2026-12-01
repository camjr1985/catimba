const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=__dirname;
const read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8'));
(async()=>{
 const {NEWS_CLUBS,CLUB_CATALOG_META,getNewsClub,findNewsClub,filterClubs,inferNewsClubIds}=await import('./news-clubs.js');
 const catalog=read('club-catalog-data.json'),official=read('official-clubs-data.json'),states=read('state-clubs-data.json');
 assert.deepEqual(NEWS_CLUBS,catalog.clubs,'browser and Python collector use exactly the same catalog');
 assert.equal(CLUB_CATALOG_META.sourceRowCount,official.clubs.length);
 assert.equal(new Set(NEWS_CLUBS.map(club=>club.id)).size,NEWS_CLUBS.length);
 assert.equal(new Set(NEWS_CLUBS.map(club=>club.uf)).size,27);
 assert.ok(Object.isFrozen(NEWS_CLUBS)&&NEWS_CLUBS.every(club=>Object.isFrozen(club)&&Object.isFrozen(club.aliases)&&Object.isFrozen(club.memberships)));
 for(const source of official.clubs){
  const matches=NEWS_CLUBS.filter(club=>club.cbfIds.includes(source.cbfId));assert.equal(matches.length,1,`${source.cbfId} is retained once`);
  assert.equal(matches[0].uf,source.uf);
  assert.ok(matches[0].memberships.some(row=>row.competition===source.competition&&row.season===source.season&&row.sourceUrl===source.sourceUrl));
  assert.ok(/^https:\/\/conteudo\.cbf\.com\.br\/clubes\/\d+\/escudo\.jpg$/.test(matches[0].logoUrl));
 }
 assert.equal(NEWS_CLUBS.filter(club=>club.cbfId).length,156);
 assert.deepEqual(getNewsClub('cbf-20281').cbfIds,['20281','64742']);
 assert.ok(getNewsClub('cbf-20281').identitySourceUrls.includes('https://ituanofc.com/noticias/coletiva-do-gestor-juninho-paulista'));
 console.log('OK all 157 national source identities, 27 UFs, immutable records, proven Ituano/SAF link, and browser/collector consistency');
 const oldIds=['athletico-pr','atletico-mg','bahia','botafogo','chapecoense','corinthians','coritiba','cruzeiro','flamengo','fluminense','gremio','internacional','mirassol','palmeiras','red-bull-bragantino','remo','santos','sao-paulo','vasco','vitoria'];
 oldIds.forEach(id=>assert.ok(getNewsClub(id),`preserves saved club ${id}`));
 assert.equal(getNewsClub('__proto__'),null);assert.equal(findNewsClub('__proto__'),null);assert.equal(findNewsClub('Estudiantes'),null);
 assert.equal(findNewsClub('Botafogo'),null);assert.equal(findNewsClub('Fluminense'),null);assert.equal(findNewsClub('América'),null);assert.equal(findNewsClub('Operário'),null);
 assert.equal(findNewsClub('Santos'),null);assert.equal(findNewsClub('Flamengo'),null);
 assert.equal(findNewsClub('Santos',{uf:'SP'}).id,'santos');assert.equal(findNewsClub('Flamengo',{uf:'RJ'}).id,'flamengo');assert.equal(findNewsClub('São Paulo',{uf:'SP'}).id,'sao-paulo');
 assert.equal(findNewsClub('Botafogo',{uf:'RJ'}).id,'botafogo');assert.equal(findNewsClub('Botafogo',{uf:'SP'}).id,'cbf-56654');assert.equal(findNewsClub('Botafogo',{uf:'PB'}).id,'cbf-63524');
 assert.equal(findNewsClub('América',{uf:'MG'}).id,'cbf-59897');assert.equal(findNewsClub('América',{uf:'RN'}).id,'cbf-62025');
 assert.equal(findNewsClub('Operário',{uf:'PR'}).id,'cbf-20106');assert.equal(findNewsClub('Operário',{uf:'MS'}).id,'cbf-20041');assert.equal(findNewsClub('Operário',{uf:'MT'}).id,'cbf-35079');
 assert.equal(findNewsClub('wrong name',{provider:'cbf',teamId:'64742'}).id,'cbf-20281');
 assert.equal(findNewsClub('Flamengo',{provider:'cbf',teamId:'20016',uf:'SP'}),null);
 assert.equal(findNewsClub('Flamengo',{provider:'cbf',teamId:'99999999'}),null);
 assert.equal(findNewsClub('Flamengo',{provider:'espn',teamId:'819'}).id,'flamengo');
 assert.equal(findNewsClub('Palmeiras',{provider:'ge',teamId:'275'}).id,'palmeiras');
 console.log('OK saved IDs remain stable; provider identities resolve safely and cross-state homonyms require context');
 for(const source of states.clubs){
  const found=NEWS_CLUBS.filter(club=>club.uf===source.uf&&(source.cbfId?club.cbfIds.includes(String(source.cbfId)):source.geId?club.geId===String(source.geId):club.fpfId===String(source.fpfId)));
  assert.equal(found.length,1,`${source.name}/${source.cbfId||source.geId||source.fpfId}/${source.uf} has one catalog identity`);
  assert.ok(found[0].memberships.some(row=>row.competition===source.competition&&row.season===String(source.season)&&row.sourceUrl===(source.membershipSourceUrl||source.sourceUrl)));
 }
 assert.equal(filterClubs({division:'a'}).length,20);assert.equal(filterClubs({division:'b'}).length,20);assert.equal(filterClubs({division:'c'}).length,20);assert.equal(filterClubs({division:'d'}).length,96);
 assert.ok(filterClubs({division:'pau-a2'}).length>=16);assert.ok(filterClubs({division:'pau-a3'}).length>=16);assert.ok(filterClubs({division:'pau-a4'}).length>=16);
 assert.ok(filterClubs({region:'nordeste',uf:'PE',division:'d'}).some(club=>club.name==='Maguary'));
 for(const name of ['Maguary','Retrô','Decisão'])assert.ok(filterClubs({region:'nordeste',uf:'PE',competition:'pernambucano',division:'d'}).some(club=>club.name===name),`${name} has an explicit Pernambucano and Série D membership`);
 assert.ok(filterClubs({region:'nordeste',uf:'PE',competition:'pernambucano'}).length>=24);
 assert.equal(filterClubs({region:'sul',uf:'PE'}).length,0);assert.equal(filterClubs({query:'magUARY'}).length,1);
 console.log('OK explicit state memberships, Paulista A2/A3/A4, national divisions and combined region/UF/league filters');
 const research=read('test-fixtures/club-news-research.json').clubs;
 assert.ok(NEWS_CLUBS.filter(club=>club.newsFeed).length>100);
 for(const club of NEWS_CLUBS.filter(club=>club.newsFeed)){
  const feed=new URL(club.newsFeed),news=new URL(club.newsUrl);assert.equal(feed.origin,'https://pox.globo.com');assert.equal(news.origin,'https://ge.globo.com');
  assert.equal(feed.pathname,'/rss/ge'+news.pathname);assert.ok(/\/futebol\/times\/[^/]+\/$/.test(news.pathname));
  assert.ok(inferNewsClubIds({url:club.newsUrl+'noticia/catalogo.ghtml'}).includes(club.id),`${club.id} retains attribution from its verified publisher path`);
  if(club.cbfId)assert.ok(research.some(row=>club.cbfIds.includes(row.cbfId)&&row.newsFeed===club.newsFeed&&row.newsUrl===club.newsUrl));
 }
 assert.equal(getNewsClub('cbf-21922').geSlug,'fc-cascavel','FC Cascavel does not use Cascavel CR news');
 assert.deepEqual(inferNewsClubIds({url:'https://ge.globo.com/pb/futebol/times/botafogo-pb/noticia/a.ghtml'}),['cbf-63524']);
 assert.deepEqual(inferNewsClubIds({url:'https://ge.globo.com/pr/futebol/times/fc-cascavel/noticia/a.ghtml'}),['cbf-21922']);
 assert.deepEqual(inferNewsClubIds({url:'https://ge.globo.com/pr/futebol/times/cascavel/noticia/a.ghtml'}),[]);
 assert.deepEqual(inferNewsClubIds({title:'Atleta Santos disputa competição',url:'https://ge.globo.com/esportes/noticia/a.ghtml'}),[]);
 assert.deepEqual(inferNewsClubIds({url:'https://ge.globo.com.evil.test/futebol/times/flamengo/noticia/a.ghtml'}),[]);
 assert.deepEqual(inferNewsClubIds({clubIds:['flamengo','__proto__','invalid']}),[],'Unattributed IDs alone are not club evidence');
 console.log('OK verified publisher feeds, FC Cascavel namesake protection and explicit/path-only news attribution');
})().catch(error=>{console.error(error);process.exitCode=1;});
