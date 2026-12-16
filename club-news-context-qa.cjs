/* Regression data comes from the verified public feed of 02/12/2026.
 * Tests use an isolated DOM/storage and never request Google, Firebase or a browser. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const REAL_FEED={
  "version": 1,
  "updatedAt": "2026-12-02T15:58:23Z",
  "maxItems": 1800,
  "items": [
    {
      "url": "https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/sobrevivente-do-incendio-no-ninho-dyogo-alves-estreara-em-2026-para-ser-campeao-com-flamengo.ghtml",
      "title": "Sobrevivente do incêndio no Ninho, Dyogo Alves estreará em 2026 para ser campeão com Flamengo",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T15:00:00Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "flamengo"
      ]
    },
    {
      "url": "https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/pedro-tem-caminho-livre-para-riscar-brasileirao-de-lista-de-artilharias-que-ainda-lhe-faltam-no-flamengo.ghtml",
      "title": "Pedro tem caminho livre para riscar Brasileirão de lista de artilharias que ainda lhe faltam no Flamengo",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T11:00:00Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "flamengo"
      ]
    },
    {
      "url": "https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/bastidores-falta-de-unanimidade-marca-fim-de-jardim-e-boto-no-flamengo.ghtml",
      "title": "Bastidores: falta de unanimidade marca fim de Jardim e Boto no Flamengo",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T07:00:00Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "flamengo"
      ]
    },
    {
      "url": "https://ge.globo.com/futebol/times/sao-paulo/noticia/2026/12/02/planejamento-2027-artur-prioriza-exterior-e-se-afasta-de-permanencia-no-sao-paulo.ghtml",
      "title": "Planejamento 2027: Artur prioriza exterior e se afasta de permanência no São Paulo",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T10:54:20Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "sao-paulo"
      ]
    },
    {
      "url": "https://ge.globo.com/pr/futebol/brasileirao-serie-a/noticia/2026/12/02/athletico-x-sao-paulo-onde-assistir-ao-vivo-horario-e-escalacoes.ghtml",
      "title": "Athletico x São Paulo: onde assistir ao vivo, horário e escalações",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T07:00:00Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "athletico-pr",
        "sao-paulo"
      ]
    },
    {
      "url": "https://ge.globo.com/futebol/times/sao-paulo/noticia/2026/12/02/situacao-nao-registra-chapa-portugal-gouvea-e-candidato-unico-e-sera-presidente-do-sao-paulo.ghtml",
      "title": "Situação não registra chapa, Portugal Gouvêa é candidato único e será presidente do São Paulo",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T03:04:44Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "sao-paulo"
      ]
    },
    {
      "url": "https://palmeiras.com.br/noticias/projeto-comunidade-na-academia-verdao-recebe-fundacao-eprocad-no-ct-da-base-2/",
      "title": "Projeto Comunidade na Academia: Verdão recebe Fundação Eprocad no CT da Base",
      "sourceId": "palmeiras",
      "publishedAt": "2026-12-02T15:25:04Z",
      "topic": "palmeiras",
      "region": "brasil",
      "clubIds": [
        "palmeiras"
      ]
    },
    {
      "url": "https://ge.globo.com/futebol/times/palmeiras/noticia/2026/12/02/nao-vale-nada-abel-estabelece-recorde-historico-como-ultima-meta-do-palmeiras-no-brasileirao.ghtml",
      "title": "Não vale nada? Abel estabelece recorde histórico como última meta do Palmeiras no Brasileirão",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T14:00:00Z",
      "topic": "palmeiras",
      "region": "brasil",
      "clubIds": [
        "palmeiras"
      ]
    },
    {
      "url": "https://ge.globo.com/futebol/times/palmeiras/noticia/2026/12/02/mercado-da-bola-palmeiras-prioriza-manutencao-do-elenco-e-reforcos-pontuais-para-2027.ghtml",
      "title": "Mercado da bola: Palmeiras prioriza manutenção do elenco e reforços pontuais para 2027",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T10:48:27Z",
      "topic": "palmeiras",
      "region": "brasil",
      "clubIds": [
        "palmeiras"
      ]
    },
    {
      "url": "https://ge.globo.com/pe/caruaru-regiao/futebol/times/central/noticia/2026/12/02/destaque-no-turno-forro-do-pernambucano-bruninho-deixa-o-central.ghtml",
      "title": "Destaque no Turno Forró do Pernambucano, Bruninho deixa o Central",
      "sourceId": "ge",
      "publishedAt": "2026-12-02T15:19:43Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "cbf-20112"
      ]
    },
    {
      "url": "https://ge.globo.com/pe/caruaru-regiao/futebol/times/central/noticia/2026/12/01/central-recebe-trofeu-de-campeao-do-turno-forro-do-pernambucano.ghtml",
      "title": "Central recebe troféu de campeão do Turno Forró do Pernambucano",
      "sourceId": "ge",
      "publishedAt": "2026-12-01T20:37:16Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "cbf-20112"
      ]
    },
    {
      "url": "https://ge.globo.com/pe/caruaru-regiao/futebol/times/central/noticia/2026/12/01/leandro-costa-confirma-permanencia-no-central-para-2027.ghtml",
      "title": "Leandro Costa confirma permanência no Central para 2027",
      "sourceId": "ge",
      "publishedAt": "2026-12-01T14:35:07Z",
      "topic": "futebol",
      "region": "brasil",
      "clubIds": [
        "cbf-20112"
      ]
    },
    {
      "url": "https://ge.globo.com/se/noticia/2026/12/01/club-sportivo-sergipe-inaugura-a-primeira-sala-de-imprensa-da-historia-do-clube.ghtml",
      "title": "Club Sportivo Sergipe inaugura a primeira sala de imprensa da história do clube",
      "sourceId": "ge",
      "publishedAt": "2026-12-01T17:47:11Z",
      "topic": "esportes",
      "region": "brasil",
      "clubIds": [
        "cbf-20034"
      ]
    },
    {
      "url": "https://ge.globo.com/ma/noticia/2026/11/29/lembra-dele-ex-vasco-bernardo-e-anunciado-como-reforco-do-moto-club-para-2027.ghtml",
      "title": "Lembra dele? Ex-Vasco, Bernardo é anunciado como reforço do Moto Club para 2027",
      "sourceId": "ge",
      "publishedAt": "2026-11-29T12:51:57Z",
      "topic": "esportes",
      "region": "brasil",
      "clubIds": [
        "cbf-20029"
      ]
    },
    {
      "url": "https://ge.globo.com/ap/noticia/2026/11/27/trem-alcanca-80a-posicao-no-ranking-nacional-de-clubes-da-cbf.ghtml",
      "title": "Trem alcança 80ª posição no Ranking Nacional de Clubes da CBF",
      "sourceId": "ge",
      "publishedAt": "2026-11-27T16:28:40Z",
      "topic": "esportes",
      "region": "brasil",
      "clubIds": [
        "cbf-20810"
      ]
    }
  ],
  "clubFeeds": [
    {
      "clubId": "flamengo",
      "available": true
    },
    {
      "clubId": "sao-paulo",
      "available": true
    },
    {
      "clubId": "palmeiras",
      "available": true
    },
    {
      "clubId": "cbf-20112",
      "available": true
    },
    {
      "clubId": "cbf-20034",
      "available": true
    },
    {
      "clubId": "cbf-20029",
      "available": true
    },
    {
      "clubId": "cbf-20810",
      "available": true
    },
    {
      "clubId": "cbf-20010",
      "available": true
    }
  ],
  "sources": [
    {
      "id": "ge"
    },
    {
      "id": "palmeiras"
    }
  ]
};
const h=require('./club-selection-qa.cjs');
const NOW=Date.parse(REAL_FEED.updatedAt)+1000;
const originals={Date:global.Date,fetch:global.fetch,document:global.document,setInterval:global.setInterval,clearInterval:global.clearInterval,storage:Object.getOwnPropertyDescriptor(global,'localStorage')};
const controllers=[];let passed=0;
const test=async(name,work)=>{await work();passed++;console.log(`ok ${passed} - ${name}`);};
const cls=(node,name)=>node.className.split(' ').includes(name);
const cards=root=>h.walk(root).filter(node=>cls(node,'news-card'));
const room=env=>h.byClass(env.container,'news-room');
const featured=env=>h.byClass(env.container,'news-featured');
const count=env=>h.byClass(env.container,'news-count');
const list=env=>h.byClass(env.container,'news-grid');
const status=env=>h.byClass(env.container,'news-status');
const index=(env,node)=>room(env).children.indexOf(node);
const stores=new Map([['catimba:v2','private predictions unchanged'],['catimba:news-editorial:v1','{"private":"saved author draft"}']]);
const removed=[];
const payload=items=>({version:1,updatedAt:REAL_FEED.updatedAt,maxItems:1800,items,clubFeeds:[],sources:[{id:'ge'}]});
const item=(title,url,clubIds,topic='esportes')=>({title,url,clubIds,topic,sourceId:'ge',publishedAt:new Date(NOW-1000).toISOString(),region:'brasil'});
(async()=>{
 try{
  global.Date=class extends originals.Date{constructor(...args){super(...(args.length?args:[NOW]));}static now(){return NOW;}};
  global.setInterval=()=>1;global.clearInterval=()=>{};
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem:key=>stores.get(key)??null,setItem:(key,value)=>stores.set(key,value),removeItem:key=>{removed.push(key);stores.delete(key);}}});
  const news=await import('./news.js'),routingSpecifier=/from '(\.\/news-routing\.js[^']*)'/.exec(fs.readFileSync(require.resolve('./news.js'),'utf8'))[1],routes=await import(routingSpecifier);
  const normalized=items=>news.normalizeNews(payload(items),{now:NOW});
  const editorial={version:1,updatedAt:REAL_FEED.updatedAt,items:[]};
  const immediateFetch=data=>{global.fetch=async value=>({ok:true,json:async()=>String(value).includes('news-editorial-data')?editorial:data});};
  const mount=async(env,data=REAL_FEED)=>{immediateFetch(data);global.document=env.doc;const controller=news.mountNews(env.container,{clubContainer:env.directory});controllers.push(controller);await h.flush();return controller;};

  await test('explicit football sections repair the topic before club attribution',()=>{
   const rows=[item('Trem anuncia seu próximo jogo','https://ge.globo.com/ap/futebol/noticia/2026/12/02/fixture-trem.ghtml',['cbf-20810']),item('São Bento vence partida feminina','https://ge.globo.com/sp/futebol-feminino/noticia/2026/12/02/fixture-sao-bento.ghtml',['ge-307'])];
   const clean=normalized(rows);assert.deepEqual(clean.items.map(x=>x.topic),['futebol','futebol']);assert.ok(clean.items[0].clubIds.includes('cbf-20810'));assert.ok(clean.items[1].clubIds.includes('ge-307'));
  });
  await test('verified Sergipe, Moto Club and Trem publications retain their original IDs',()=>{
   const clean=news.normalizeNews(REAL_FEED,{now:NOW});for(const id of ['cbf-20034','cbf-20029','cbf-20810']){const raw=REAL_FEED.items.find(x=>x.clubIds.includes(id)),next=clean.items.find(x=>x.url===raw.url);assert.equal(raw.topic,'esportes');assert.equal(next.topic,'futebol');assert.ok(next.clubIds.includes(id));}const moto=clean.items.find(x=>x.url.includes('ex-vasco-bernardo'));assert.ok(!moto.clubIds.includes('vasco'));
  });
  await test('cities, former clubs, broad tags and regional homonyms remain unassigned',()=>{
   const rows=[item('São Paulo recebe festival no centro da cidade','https://ge.globo.com/sp/noticia/2026/12/02/fixture-city.ghtml',['sao-paulo']),item('Ex-Moto Club, atleta inicia novo projeto','https://ge.globo.com/ma/noticia/2026/12/02/fixture-former.ghtml',['cbf-20029']),item('Club Sportivo Sergipe anuncia projeto','https://ge.globo.com/se/noticia/2026/12/02/fixture-broad.ghtml',['cbf-20034','flamengo','palmeiras']),item('Moto Club apresenta novo projeto','https://ge.globo.com/rr/noticia/2026/12/02/fixture-homonym.ghtml',['cbf-20029']),item('Trem integra ranking da CBFS','https://ge.globo.com/ap/noticia/2026/12/02/fixture-not-cbf.ghtml',['cbf-20810'])];
   for(const row of normalized(rows).items){assert.equal(row.topic,'esportes');assert.deepEqual(row.clubIds,[]);}
  });
  await test('non-football paths and titles never acquire the football topic',()=>{
   const rows=['basquete','futsal','volei','futebol-americano'].map((sport,i)=>item('Moto Club apresenta projeto esportivo',`https://ge.globo.com/ma/${sport}/noticia/2026/12/02/fixture-${i}.ghtml`,['cbf-20029']));rows.push(item('Trem disputa futsal no campeonato da CBF','https://ge.globo.com/ap/noticia/2026/12/02/fixture-futsal-title.ghtml',['cbf-20810']),item('Moto Club monta equipe de basquete','https://ge.globo.com/ma/futebol/noticia/2026/12/02/fixture-basketball-title.ghtml',['cbf-20029']));
   for(const row of normalized(rows).items){assert.equal(row.topic,'esportes');assert.deepEqual(row.clubIds,[]);}
  });
  await test('regional organizations in other modalities are not promoted, while verified football comparisons stay football',()=>{
   const rows=[item('Clube de Regatas do Flamengo conquista ouro na natação','https://ge.globo.com/rj/noticia/2026/12/02/fixture-flamengo-natacao.ghtml',['flamengo']),item('Moto Club anuncia equipe de handebol','https://ge.globo.com/ma/noticia/2026/12/02/fixture-moto-handebol.ghtml',['cbf-20029']),item('Club Sportivo Sergipe conquista título no judô','https://ge.globo.com/se/noticia/2026/12/02/fixture-sergipe-judo.ghtml',['cbf-20034'])];
   for(const sport of ['boxe','MMA','UFC','ginástica','atletismo','tênis','surfe','skate'])rows.push(item(`Moto Club anuncia projeto de ${sport}`,`https://ge.globo.com/ma/noticia/2026/12/02/fixture-modality-${rows.length}.ghtml`,['cbf-20029']));
   for(const row of normalized(rows).items){assert.equal(row.topic,'esportes');assert.deepEqual(row.clubIds,[]);}
   const comparison=item('Flamengo trabalha no futebol e técnico faz comparação com o basquete','https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/fixture-football-comparison.ghtml',['flamengo'],'futebol');const verified=normalized([comparison]).items[0];assert.equal(verified.topic,'futebol');assert.ok(verified.clubIds.includes('flamengo'));
   const palmeiras={...comparison,title:'Palmeiras mantém o foco no futebol e cita o basquete',url:'https://palmeiras.com.br/noticias/fixture-football-comparison/',clubIds:['palmeiras'],sourceId:'palmeiras',topic:'palmeiras'};assert.equal(normalized([palmeiras]).items[0].topic,'palmeiras');
   const remo=item('Remo entra na corrida pelo título e afina o tiro no treino','https://ge.globo.com/pa/futebol/noticia/2026/12/02/fixture-remo-football.ghtml',['remo']);const row=normalized([remo]).items[0];assert.equal(row.topic,'futebol');assert.ok(row.clubIds.includes('remo'));
   const explicitPath=item('Moto Club apresenta novo projeto','https://ge.globo.com/ma/natacao/noticia/2026/12/02/fixture-sport-path.ghtml',['cbf-20029'],'futebol');assert.equal(normalized([explicitPath]).items[0].topic,'esportes');
  });
  await test('normalization revision breaks only equal-date ties, never publication chronology',()=>{
   const raw=news.normalizeNews(REAL_FEED,{now:NOW}),old={...raw};delete old.normalizationRevision;
   const cached=news.normalizeNews(old,{now:NOW,fromCache:true});assert.equal(cached.normalizationRevision,0);assert.equal(raw.normalizationRevision,2);assert.equal(news.normalizeNews({...old,normalizationRevision:999},{now:NOW,fromCache:true}).normalizationRevision,0);
   assert.equal(news.chooseNewsSnapshot([cached,raw]),raw);assert.equal(news.chooseNewsSnapshot([raw,cached]),raw);const newer={...cached,updatedAt:new Date(NOW).toISOString()},older={...raw,updatedAt:new Date(NOW-2000).toISOString()};assert.equal(news.chooseNewsSnapshot([older,newer]),newer);
  });
  await test('audience stays before the cover while filtered results and managed roots keep their contracts',async()=>{
   const previousCache=stores.get('catimba:news:v1'),local=h.fixture('https://catimbafutebol.com.br/?secao=news'),audience=local.doc.createElement('aside'),audienceRoom=local.doc.createElement('div'),ad=local.doc.createElement('div'),managed=local.doc.createElement('details'),editorialHeading=local.doc.createElement('h2');
   audience.className='portal-audience';audience.setAttribute('data-site-sections','news');audienceRoom.id='audience-room';audience.append(audienceRoom);editorialHeading.id='editorial-heading';editorialHeading.textContent='Notícias do Catimba';local.doc.body.insertBefore(editorialHeading,local.container);local.doc.body.insertBefore(audience,editorialHeading);ad.id='brand-ad-slot';managed.textContent='managed React ad subtree';ad.append(managed);local.doc.body.append(ad);
   const {mountAudience}=await import('./audience.js'),counterRequests=[],audienceSnapshot={version:1,updatedAt:new Date(NOW).toISOString(),channels:[{handle:'resenhaesportesmais',channelId:'UC1PWCYHFa-T7z7SuWGU8ENw',sourceUrl:'https://www.youtube.com/@resenhaesportesmais',subscriberCountText:'4,42 mil inscritos',approximate:true,checkedAt:new Date(NOW).toISOString()},{handle:'tibacast',channelId:'UCx-W-a8cwn3ejV_BtELyABQ',sourceUrl:'https://www.youtube.com/@tibacast',subscriberCountText:'15,1 mil inscritos',approximate:true,checkedAt:new Date(NOW).toISOString()}]};
   const {PUBLIC_VISITS:visitsConfig}=await import('./audience-counter-config.js');
   const audienceAPI=mountAudience(audienceRoom,{location:local.view.location,storage:{getItem:()=> 'already-recorded',setItem(){throw Error('An existing visit session must not be changed');}},fetcher:async url=>{if(String(url)===visitsConfig.readUrl||String(url)===visitsConfig.incrementUrl){counterRequests.push(url);assert.equal(String(url),visitsConfig.readUrl);return{ok:true,json:async()=>({value:'123',key:visitsConfig.key})};}return{ok:true,json:async()=>audienceSnapshot};}});
   await audienceAPI.ready;const audienceText=audienceRoom.textContent,audienceCards=[...audienceRoom.children],channelAction=audienceCards[1];assert.equal(audienceCards[0].children[1].textContent,'246');assert.ok(audienceText.includes('4,42 mil inscritos')&&audienceText.includes('15,1 mil inscritos'));channelAction.focus();
   const extra=Array.from({length:6},(_,i)=>item(`Flamengo fixture adicional ${i}`,`https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/fixture-pager-${i}.ghtml`,['flamengo'],'futebol')),dense={...REAL_FEED,items:[...REAL_FEED.items,...extra]};
   const api=await mount(local,dense);assert.equal(local.doc.activeElement,channelAction,'Hydration must not detach the focused channel action');
   const audienceStable=()=>{assert.equal(audience.parentElement,local.doc.body,'The original audience aside must remain outside the news root');assert.ok(local.doc.body.children.indexOf(audience)<local.doc.body.children.indexOf(editorialHeading));assert.ok(local.doc.body.children.indexOf(audience)<local.doc.body.children.indexOf(local.container));assert.equal(audience.children[0],audienceRoom);assert.deepEqual(audienceRoom.children,audienceCards);assert.equal(audienceRoom.textContent,audienceText);assert.equal(h.walk(local.doc.body).filter(node=>node.id==='audience-room').length,1);assert.equal(counterRequests.length,1);};
   audienceStable();api.selectClub('flamengo');await h.flush();const root=room(local),toolbar=h.byClass(local.container,'news-toolbar'),heading=h.byClass(local.container,'news-results-heading'),more=h.button(local.container,'Ver mais notícias'),shortcuts=h.byClass(local.container,'news-club-shortcuts'),block=[heading,count(local),featured(local),list(local),more];
   assert.deepEqual(root.children.slice(root.children.indexOf(toolbar)+1,root.children.indexOf(toolbar)+1+block.length),block);for(const node of [ad,shortcuts])assert.ok(root.children.indexOf(more)<root.children.indexOf(node));assert.equal(ad.children[0],managed);assert.equal(ad.parentElement,root);audienceStable();
   const insertBefore=root.insertBefore.bind(root),moves=[];root.insertBefore=(node,anchor)=>{moves.push(node);return insertBefore(node,anchor);};assert.equal(more.hidden,false);more.focus();more.trigger('click');await h.flush();assert.equal(more.hidden,false);assert.equal(local.doc.activeElement,more);assert.equal(moves.length,0,'A correctly positioned result block must not be moved during pagination');assert.equal(cards(local.container).length,8);assert.equal(new Set(cards(local.container).map(card=>card.dataset.newsId)).size,8);audienceStable();
   api.selectClub('');await h.flush();const source=root.children.find(node=>node.className==='news-source-note'),latest=[heading,count(local),list(local),more],sourceIndex=root.children.indexOf(source);assert.deepEqual(root.children.slice(sourceIndex-latest.length,sourceIndex),latest);assert.ok(root.children.indexOf(shortcuts)<root.children.indexOf(heading));assert.equal(index(local,featured(local))+1,index(local,h.byClass(local.container,'news-regional-edition')));assert.equal(index(local,h.byClass(local.container,'news-regional-edition'))+1,index(local,status(local)));assert.equal(ad.children[0],managed);audienceStable();api.destroy();audienceAPI.destroy();if(previousCache===undefined)stores.delete('catimba:news:v1');else stores.set('catimba:news:v1',previousCache);
  });

  const env=h.fixture('https://catimbafutebol.com.br/?secao=news'),ad=env.doc.createElement('div'),managed=env.doc.createElement('details');ad.id='brand-ad-slot';managed.textContent='managed ad subtree';ad.append(managed);env.doc.body.append(ad);
  const controller=await mount(env),clean=news.normalizeNews(REAL_FEED,{now:NOW}),byId=new Map(clean.items.map(x=>[x.id,x]));
  await test('the general home keeps the headline before status and does not remount the ad root',()=>{assert.equal(index(env,featured(env))+1,index(env,h.byClass(env.container,'news-regional-edition')));assert.equal(index(env,h.byClass(env.container,'news-regional-edition'))+1,index(env,status(env)));assert.equal(ad.parentElement,room(env));assert.equal(ad.children[0],managed);});
  await test('four real-feed club selections retain every card below the controls with stable URL IDs and up to four highlights',async()=>{
   for(const id of ['flamengo','sao-paulo','palmeiras','cbf-20112']){
    assert.equal(controller.selectClub(id),true);await h.flush();assert.equal(routes.getNewsRoute(env.view).clubId,id);assert.equal(h.contexts(env).at(-1).clubId,id);assert.match(env.summary.textContent,/Trocar/);assert.equal(index(env,count(env))+1,index(env,featured(env)));assert.equal(index(env,featured(env))+1,index(env,list(env)));
    const expected=clean.items.filter(item=>item.clubIds.includes(id)),selected=cards(featured(env)),visible=cards(env.container),visibleIds=visible.map(card=>card.dataset.newsId);
    assert.equal(expected.length,3,'The immutable fixture contains three real reports for this club');
    assert.ok(selected.length>=1&&selected.length<=4,'Editorial relevance may move a corporate report out of the highlight slots');
    assert.ok(visible.every(card=>byId.get(card.dataset.newsId).clubIds.includes(id)),'Every visible card still concerns the selected club');
    assert.deepEqual([...visibleIds].sort(),expected.map(item=>item.id).sort(),'Every fixture article remains available exactly once, including reports moved to the general list');
    assert.equal(new Set(visibleIds).size,visible.length);assert.equal(cards(list(env)).length,expected.length-selected.length);assert.equal(h.button(env.container,'Ver mais notícias').hidden,true,'All three reports fit in the initial four-story selection');assert.equal(ad.children[0],managed);assert.equal(ad.parentElement,room(env));
   }
  });
  await test('zero coverage remains explicit, and clearing restores the original home order',async()=>{
   assert.equal(controller.selectClub('cbf-20010'),true);await h.flush();assert.equal(cards(env.container).length,0);assert.ok(featured(env).hidden);assert.match(list(env).textContent,/0 notícia/);assert.equal(routes.getNewsRoute(env.view).clubId,'cbf-20010');controller.selectClub('');await h.flush();assert.equal(index(env,featured(env))+1,index(env,h.byClass(env.container,'news-regional-edition')));assert.equal(index(env,h.byClass(env.container,'news-regional-edition'))+1,index(env,status(env)));assert.equal(ad.children[0],managed);const ids=h.walk(env.doc.body).map(node=>node.id).filter(Boolean);assert.equal(ids.length,new Set(ids).size);
  });
  controller.destroy();
  await test('a same-edition repair replaces an old cache immediately despite scroll and interaction',async()=>{
   const old=news.normalizeNews(REAL_FEED,{now:NOW});delete old.normalizationRevision;old.items=old.items.map(row=>['cbf-20034','cbf-20029','cbf-20810'].some(id=>row.clubIds.includes(id))?{...row,topic:'esportes',clubIds:[]}:row);stores.set('catimba:news:v1',JSON.stringify(old));
   const pending=[];global.fetch=async value=>String(value).includes('news-editorial-data')?{ok:true,json:async()=>editorial}:new Promise(resolve=>pending.push(resolve));const cachedEnv=h.fixture('https://catimbafutebol.com.br/?secao=news&clube=cbf-20810');cachedEnv.view.scrollY=1600;global.document=cachedEnv.doc;const repair=news.mountNews(cachedEnv.container,{clubContainer:cachedEnv.directory});controllers.push(repair);await h.flush();assert.equal(cards(cachedEnv.container).length,0);repair.selectClub('cbf-20810');assert.equal(routes.getNewsRoute(cachedEnv.view).clubId,'cbf-20810');assert.equal(pending.length,2);for(const resolve of pending)resolve({ok:true,json:async()=>REAL_FEED});await h.flush();assert.equal(cards(cachedEnv.container).length,1);assert.equal(cards(featured(cachedEnv))[0].dataset.newsId,REAL_FEED.items.find(x=>x.clubIds.includes('cbf-20810')).url);assert.equal(h.byClass(cachedEnv.container,'news-update-available').hidden,true);const saved=JSON.parse(stores.get('catimba:news:v1'));assert.equal(saved.normalizationRevision,2);assert.equal(saved.updatedAt,new Date(REAL_FEED.updatedAt).toISOString());assert.equal(index(cachedEnv,count(cachedEnv))+1,index(cachedEnv,featured(cachedEnv)));repair.destroy();
  });
  await test('a newer revision repair preserves an open reader and unsaved author fields',async()=>{
   const old=news.normalizeNews(REAL_FEED,{now:NOW});delete old.normalizationRevision;old.items=old.items.map(row=>['cbf-20034','cbf-20029','cbf-20810'].some(id=>row.clubIds.includes(id))?{...row,topic:'esportes',clubIds:[]}:row);stores.set('catimba:news:v1',JSON.stringify(old));
   const article=old.items.find(row=>row.clubIds.includes('flamengo')),pending=[];global.fetch=async value=>String(value).includes('news-editorial-data')?{ok:true,json:async()=>editorial}:new Promise(resolve=>pending.push(resolve));
   const readerEnv=h.fixture(`https://catimbafutebol.com.br/?secao=news&clube=flamengo&producao=1&noticia=${encodeURIComponent(article.id)}`),createElement=readerEnv.doc.createElement.bind(readerEnv.doc);readerEnv.doc.createElement=tag=>{const node=createElement(tag);if(tag==='dialog'){node.showModal=()=>node.setAttribute('open','');node.close=()=>{};}return node;};readerEnv.view.scrollY=1600;global.document=readerEnv.doc;const repair=news.mountNews(readerEnv.container,{clubContainer:readerEnv.directory});controllers.push(repair);await h.flush();
   const reader=h.byClass(readerEnv.doc.body,'news-reader'),form=h.byClass(readerEnv.doc.body,'news-reader-editor'),title=h.field(readerEnv.doc.body,'Chamada local do Catimba'),text=h.field(readerEnv.doc.body,'Rascunho local do Catimba');assert.ok(reader&&form&&title&&text);title.scrollIntoView=()=>{};h.button(readerEnv.doc.body,'Editar rascunho local').trigger('click');title.value='Unsaved local headline';text.value='Unsaved local author text';text.focus();assert.equal(form.hidden,false);
   const newer={...REAL_FEED,updatedAt:new Date(NOW).toISOString()};assert.equal(pending.length,2);for(const resolve of pending)resolve({ok:true,json:async()=>newer});await h.flush();assert.equal(h.byClass(readerEnv.doc.body,'news-reader'),reader);assert.equal(h.byClass(readerEnv.doc.body,'news-reader-editor'),form);assert.equal(form.hidden,false);assert.equal(title.value,'Unsaved local headline');assert.equal(text.value,'Unsaved local author text');assert.equal(readerEnv.doc.activeElement,text);assert.equal(h.byClass(readerEnv.container,'news-update-available').hidden,true);const saved=JSON.parse(stores.get('catimba:news:v1'));assert.equal(saved.updatedAt,newer.updatedAt);assert.equal(saved.normalizationRevision,2);repair.destroy();
  });
  await test('private state and the existing cache key survive the repair',()=>{assert.equal(stores.get('catimba:v2'),'private predictions unchanged');assert.equal(stores.get('catimba:news-editorial:v1'),'{"private":"saved author draft"}');assert.deepEqual(removed,[]);assert.ok(stores.has('catimba:news:v1'));assert.ok(!stores.has('catimba:news:v2'));});
  console.log(`${passed}/${passed} club news context regressions passed`);
 }finally{for(const controller of controllers)controller.destroy();global.Date=originals.Date;global.fetch=originals.fetch;global.document=originals.document;global.setInterval=originals.setInterval;global.clearInterval=originals.clearInterval;if(originals.storage)Object.defineProperty(global,'localStorage',originals.storage);else delete global.localStorage;}
})().catch(error=>{console.error(error);process.exitCode=1;});

