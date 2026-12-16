const assert=require('node:assert/strict');
const fs=require('node:fs');
const seed=JSON.parse(fs.readFileSync('news-data.json','utf8'));
const NOW=Date.parse(seed.updatedAt)+1000,WEEK=7*24*60*60*1000;
const payload=items=>({...seed,updatedAt:new Date(NOW).toISOString(),items});
const first=seed.items.find(item=>item.sourceId==='ge');

class Element {
  constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.attributes={};this.listeners={};this.style={};this.value='';this.hidden=false;this.className='';this.ownText='';}
  set textContent(text){this.ownText=String(text);this.children=[];}
  get textContent(){return this.ownText+this.children.map(child=>typeof child==='string'?child:child.textContent).join('');}
  append(...children){this.children.push(...children);}
  insertBefore(node,before){if(node===before)return node;const existing=this.children.indexOf(node);if(existing>=0)this.children.splice(existing,1);const index=this.children.indexOf(before);assert.ok(index>=0,'Reference child belongs to parent');this.children.splice(index,0,node);return node;}
  replaceChildren(...children){this.ownText='';this.children=[...children];}
  setAttribute(name,value){this.attributes[name]=String(value);}
  addEventListener(name,listener){this.listeners[name]=listener;}
  scrollIntoView(){}
}
function descendants(node){return [node,...node.children.filter(child=>typeof child!=='string').flatMap(descendants)];}

(async()=>{
 const {normalizeNews,filterNews,filterNewsClubs,clubCompetitions,mountNews,newsImageUrl,chooseNewsSnapshot,MAX_NEWS_ITEMS,MAX_NEWS_BYTES,CLUB_DIRECTORY}=await import('./news.js');
 const chooseAtFixture=choices=>{const actualNow=Date.now;try{Date.now=()=>NOW;return chooseNewsSnapshot(choices);}finally{Date.now=actualNow;}};
 const {NEWS_CLUBS,findNewsClub,getNewsClub,inferNewsClubIds}=await import('./news-clubs.js');
 const {getClubLogoSources}=await import('./club-logos.js');
 const store=await import('./news-store.js?v=20261130-noticias-tv');
 assert.ok(NEWS_CLUBS.length>=150);assert.equal(new Set(NEWS_CLUBS.map(club=>club.id)).size,NEWS_CLUBS.length);
 assert.equal(findNewsClub('Athletico Paranaense').id,'athletico-pr');assert.equal(findNewsClub('SÃO PAULO').id,'sao-paulo');assert.equal(getNewsClub('__proto__'),null);
 assert.ok(NEWS_CLUBS.every(club=>!club.logoUrl||/^https:\/\//.test(club.logoUrl)));
 assert.deepEqual(inferNewsClubIds({clubIds:['flamengo','invalid','__proto__'],url:'https://ge.globo.com/futebol/noticia/a.ghtml'}),[],'Saved feed tags require supporting context');
 assert.deepEqual(inferNewsClubIds({title:'Flamengo prepara o próximo jogo',clubIds:['flamengo','invalid','__proto__'],url:'https://ge.globo.com/futebol/noticia/a.ghtml'}),['flamengo']);
 assert.deepEqual(inferNewsClubIds({title:'Atleta Santos disputa competição internacional',url:'https://ge.globo.com/esportes/noticia/a.ghtml'}),[]);
 assert.deepEqual(inferNewsClubIds({url:'https://ge.globo.com/futebol/times/vasco/noticia/a.ghtml'}),['vasco']);
 const clean=normalizeNews(seed,{now:NOW});
 assert.ok(clean.items.length>=60&&clean.items.length<=MAX_NEWS_ITEMS);assert.equal(new Set(clean.items.map(item=>item.url)).size,clean.items.length);
 assert.ok(clean.items.every(item=>Date.parse(item.publishedAt)>=NOW-WEEK&&Date.parse(item.publishedAt)<=NOW+300000));
 assert.deepEqual(new Set(clean.items.map(item=>item.region)),new Set(['brasil','america-do-sul','mundo']));
 assert.deepEqual(new Set(clean.items.map(item=>item.topic)),new Set(['palmeiras','futebol','esportes']));
 assert.ok(clean.items.every(item=>['ge','palmeiras'].includes(item.sourceId)&&item.sourceName));
 console.log('OK real seed: attributed headlines, dates, three regions/topics and unique items within the club-aware limit');
 const enriched={...clean,maxItems:180,clubFeeds:[{clubId:'flamengo',available:true}]};
 const general={...clean,maxItems:60,clubFeeds:[],updatedAt:new Date(NOW).toISOString()};
 assert.equal(chooseAtFixture([general,enriched]),general);assert.equal(chooseAtFixture([enriched,general]),general);
 const latest={...enriched,updatedAt:new Date(NOW).toISOString()};assert.equal(chooseAtFixture([enriched,latest]),latest);
 assert.equal(normalizeNews(enriched,{now:NOW}).maxItems,180);assert.equal(normalizeNews(enriched,{now:NOW}).clubFeeds[0].clubId,'flamengo');
 const expanded={...clean,maxItems:MAX_NEWS_ITEMS,clubFeeds:clean.clubFeeds,updatedAt:new Date(NOW).toISOString()};assert.equal(chooseAtFixture([enriched,expanded]),expanded);
 const realClock=Date.now;try{Date.now=()=>NOW+WEEK+3600000;assert.equal(chooseNewsSnapshot([general,enriched]),null,'Expired snapshots are still rejected at the explicit late clock');}finally{Date.now=realClock;}
 console.log('OK the newest validated snapshot wins independently of edition coverage, while cached metadata remains usable');

 const invalid=[{...first,publishedAt:null},{...first,publishedAt:'invalid'},{...first,publishedAt:new Date(NOW-WEEK-1).toISOString()},
  {...first,publishedAt:new Date(NOW+300001).toISOString()},...['http://ge.globo.com/a','javascript:alert(1)','https://ge.globo.com.evil.test/a','https://evil.test/a','https://name:password@ge.globo.com/a','https://ge.globo.com:444/a'].map(url=>({...first,url})),
  {...first,sourceId:'__proto__'},{...first,sourceId:'toString'},{...first,sourceId:'constructor'},{...first,title:''}];
 assert.equal(normalizeNews(payload(invalid),{now:NOW}).items.length,0);
 assert.throws(()=>normalizeNews({...payload([]),updatedAt:new Date(NOW+300001).toISOString()},{now:NOW}));
 assert.throws(()=>normalizeNews({...payload([]),items:Array(MAX_NEWS_ITEMS+1).fill(first)},{now:NOW}));
 assert.throws(()=>normalizeNews({...payload([]),oversized:'á'.repeat(MAX_NEWS_BYTES/2+1)},{now:NOW}));
 assert.throws(()=>normalizeNews({...payload([]),version:2},{now:NOW}));
 console.log('OK old/future/missing dates, unsafe URLs and inherited publisher names rejected');

 const duplicate=normalizeNews(payload([first,{...first,url:first.url+'?utm_source=copy#fragment'}]),{now:NOW});
 assert.equal(duplicate.items.length,1);assert.equal(duplicate.items[0].url,first.url);
 const inherited=normalizeNews(payload([{...first,url:'https://ge.globo.com/esportes/noticia/inherited-topic-fixture.ghtml',topic:'__proto__',region:'toString'}]),{now:NOW});
 assert.equal(inherited.items[0].topic,'esportes');assert.equal(inherited.items[0].region,'mundo');
 const spoof=normalizeNews(payload([{...first,sourceName:'Fake publisher'}]),{now:NOW});assert.equal(spoof.items[0].sourceName,'ge');
 console.log('OK canonical deduplication and publisher labels controlled by the source registry');

 const geImage='https://s2-ge.glbimg.com/fixtures/noticia.jpg';
 const palImage='https://www.palmeiras.com.br/wp-content/uploads/2026/11/noticia.jpg';
 assert.equal(newsImageUrl(geImage,'ge'),geImage);assert.equal(newsImageUrl(palImage,'palmeiras'),palImage);
 assert.equal(newsImageUrl('https://palmeiras.com.br/wp-content/uploads/noticia.png','palmeiras'),'https://palmeiras.com.br/wp-content/uploads/noticia.png');
 for(const [sourceId,value] of [
   ['ge','http://s2-ge.glbimg.com/a.jpg'],['ge','data:image/png;base64,AA'],['ge','javascript:alert(1)'],
   ['ge','https://s2-ge.glbimg.com:444/a.jpg'],['ge','https://s2-ge.glbimg.com.evil.test/a.jpg'],
   ['ge','https://user:password@s2-ge.glbimg.com/a.jpg'],['ge',palImage],['palmeiras',geImage],
   ['palmeiras','https://palmeiras.com.br.evil.test/wp-content/uploads/a.jpg'],
   ['palmeiras','https://palmeiras.com.br:444/wp-content/uploads/a.jpg'],
   ['palmeiras','https://palmeiras.com.br/private/a.jpg'],['palmeiras','https://palmeiras.com.br/wp-content/uploads.evil/a.jpg'],
   ['__proto__',geImage],['ge',null],['ge','https://s2-ge.glbimg.com/'+ 'a'.repeat(2500)]
 ])assert.equal(newsImageUrl(value,sourceId),null,`${sourceId}: ${value}`);
 const pictured=normalizeNews(payload([{...first,imageUrl:geImage,imageCredit:' Foto: fonte original '}]),{now:NOW}).items[0];
 assert.equal(pictured.imageUrl,geImage);assert.equal(pictured.imageCredit,'Foto: fonte original');
 const wrongImage=normalizeNews(payload([{...first,imageUrl:palImage,imageCredit:123}]),{now:NOW}).items[0];
 assert.equal(wrongImage.imageUrl,null);assert.equal(wrongImage.imageCredit,null);
 const shortBrief=normalizeNews(payload([{...first,sourceBrief:Array(100).fill('palavra').join(' '),author:'a'.repeat(300)}]),{now:NOW}).items[0];assert.equal(shortBrief.sourceBrief,null,'An overlong fragment is omitted instead of cut mid-sentence');assert.equal(shortBrief.author.length,160);
 console.log('OK publisher-specific image allowlists reject unsafe URLs, ports, lookalikes and cross-source images while retaining the headline');
 const holdRaw={...first,url:'https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/02/fixture-hold.ghtml',title:'Atleta de teste tem resultado analítico adverso em antidoping',topic:'futebol',region:'brasil',clubIds:['flamengo'],publishedAt:new Date(NOW-2*3600000).toISOString(),impactStartedAt:new Date(NOW-3600000).toISOString(),impactUntil:new Date(NOW+47*3600000).toISOString(),impactPriority:'not-authorized'};
 const held=normalizeNews(payload([holdRaw]),{now:NOW}).items[0];assert.equal(held.impactStartedAt,holdRaw.impactStartedAt);assert.equal(held.impactUntil,holdRaw.impactUntil);assert.equal(Object.hasOwn(held,'impactPriority'),false);
 const expired={...holdRaw,publishedAt:new Date(NOW-50*3600000).toISOString(),impactStartedAt:new Date(NOW-49*3600000).toISOString(),impactUntil:new Date(NOW-3600000).toISOString()},historic=normalizeNews(payload([expired]),{now:NOW}).items[0];assert.equal(historic.impactStartedAt,expired.impactStartedAt);assert.equal(historic.impactUntil,expired.impactUntil,'Expired metadata is retained as history without restarting a hold');
 for(const raw of [{...holdRaw,impactStartedAt:null},{...holdRaw,impactUntil:new Date(NOW-2*3600000).toISOString()},{...holdRaw,impactUntil:new Date(NOW+48*3600000).toISOString()},{...holdRaw,impactStartedAt:new Date(NOW+600000).toISOString()},{...holdRaw,publishedAt:new Date(NOW).toISOString()},{...holdRaw,title:'Atleta de teste nega resultado positivo em antidoping'}]){const item=normalizeNews(payload([raw]),{now:NOW}).items[0];assert.equal(Object.hasOwn(item,'impactStartedAt'),false);assert.equal(Object.hasOwn(item,'impactUntil'),false);}
 const metadataRaw={...first,url:'https://ge.globo.com/futebol/futebol-internacional/noticia/2026/12/02/fixture-time.ghtml',title:'Futebol internacional em uma notícia sintética',topic:'futebol',region:'mundo',clubIds:[],displayTimeZone:'America/New_York',displayTimeZoneLabel:'Nova York'};
 const configured=normalizeNews(payload([metadataRaw]),{now:NOW}).items[0];assert.equal(configured.displayTimeZone,'America/New_York');assert.equal(configured.displayTimeZoneLabel,'Nova York');
 for(const raw of [{...metadataRaw,displayTimeZone:'Pacific/Honolulu',displayTimeZoneLabel:'Nova York'},{...metadataRaw,displayTimeZone:'Europe/Lisbon'},{...metadataRaw,displayTimeZoneLabel:null}]){const item=normalizeNews(payload([raw]),{now:NOW}).items[0];assert.equal(Object.hasOwn(item,'displayTimeZone'),false);assert.equal(Object.hasOwn(item,'displayTimeZoneLabel'),false);}
 const brazilZone=normalizeNews(payload([{...holdRaw,displayTimeZone:'America/New_York',displayTimeZoneLabel:'Nova York'}]),{now:NOW}).items[0];assert.equal(brazilZone.displayTimeZone,'America/Sao_Paulo');assert.equal(brazilZone.displayTimeZoneLabel,'Brasília','Known Brazilian club evidence overrides supplied foreign display metadata');
 console.log('OK only validated48-hour impact dates and the three canonical timezone pairs survive normalization; history remains unchanged and publication UTC stays intact');

 assert.ok(filterNews(clean.items,{topic:'futebol'}).some(item=>item.topic==='palmeiras'));
 assert.ok(filterNews(clean.items,{topic:'esportes'}).every(item=>item.topic==='esportes'));
 assert.ok(filterNews(clean.items,{region:'america-do-sul'}).every(item=>item.region==='america-do-sul'));
 assert.ok(filterNews([{title:'São Paulo e vôlei',sourceName:'ge',topic:'esportes',region:'brasil'}],{query:'SAO paulo'}).length===1);
 assert.equal(filterNews(clean.items,{region:'brasil',topic:'esportes',query:'not-found-zzzz'}).length,0);
 console.log('OK topic, regional and accent-insensitive text filters');
 const northeastB=filterNewsClubs(NEWS_CLUBS,{region:'nordeste',competition:'brasileirao-b'});
 assert.ok(northeastB.length>=4);assert.ok(northeastB.every(club=>club.region==='nordeste'&&clubCompetitions(club).some(row=>row.competition==='brasileirao-b')));
 const ceara=filterNewsClubs(NEWS_CLUBS,{query:'CEARA'});assert.ok(ceara.some(club=>club.name==='Ceará'));
 for(const name of ['Náutico','Ceará','Sport','CRB']){const club=NEWS_CLUBS.find(club=>club.name===name);assert.ok(club);const stories=filterNews(clean.items,{clubId:club.id});assert.ok(stories.length>=3,name);assert.ok(stories.every(item=>inferNewsClubIds(item).includes(club.id)));}
 const northeastStories=filterNews(clean.items,{clubRegion:'nordeste',clubCompetition:'brasileirao-b'});assert.ok(northeastStories.length);assert.ok(northeastStories.every(item=>inferNewsClubIds(item).some(id=>northeastB.some(club=>club.id===id))));
 console.log('OK shared catalogue and real lower-division Northeast club coverage; club matching never substitutes Série A or another region');

 const storage=new Map([['catimba:v2','private-predictions'],['catimba','legacy-predictions'],['catimba:backup:test','prior-backup']]);
 const privateSnapshot=[...storage.entries()];
 global.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
 const savedNow=Date.now,savedFetch=global.fetch,savedInterval=global.setInterval,savedClear=global.clearInterval;
 const viewSeed=JSON.parse(JSON.stringify(seed));
 viewSeed.items=Array.from({length:8},(_,index)=>({...first,title:`Notícia de teste ${index}`,url:`https://ge.globo.com/futebol/times/${index<4?'flamengo':'palmeiras'}/noticia/2026/11/30/teste-${index}.ghtml`,publishedAt:new Date(NOW-1000-index*1000).toISOString(),sourceId:'ge',topic:'futebol',region:'brasil',clubIds:[index<4?'flamengo':'palmeiras'],imageUrl:`${geImage}?item=${index}`,imageCredit:'Fotógrafo de teste / ge'}));
 Date.now=()=>NOW;global.fetch=async()=>({ok:true,json:async()=>JSON.parse(JSON.stringify(viewSeed))});global.setInterval=()=>123;global.clearInterval=()=>{};
 const doc={hidden:false,defaultView:{location:{href:'https://camjr1985.github.io/catimba/?secao=news&producao=1'}},listeners:{},events:[],createElement(tag){return new Element(tag,this);},addEventListener(name,listener){this.listeners[name]=listener;},removeEventListener(name){delete this.listeners[name];},dispatchEvent(event){this.events.push(event);this.listeners[event.type]?.(event);}};
 const root=new Element('div',doc);const controller=mountNews(root);await controller.refresh();
 assert.equal(descendants(root).filter(node=>node.className==='news-club-button').length,20);
 const pickerSearch=descendants(root).find(node=>node.attributes['aria-label']==='Buscar clube');pickerSearch.value='Ceará';pickerSearch.listeners.input();assert.equal(descendants(root).filter(node=>node.className==='news-club-button').length,1);assert.ok(descendants(root).some(node=>node.attributes['aria-label']==='Notícias do Ceará'));pickerSearch.value='';pickerSearch.listeners.input();
 const subject=descendants(root).find(node=>node.attributes['aria-label']==='Assunto');assert.ok(!descendants(subject).some(node=>node.textContent==='Palmeiras'));
 const pickerRegion=descendants(root).find(node=>node.attributes['aria-label']==='Região dos clubes nas notícias'),pickerUf=descendants(root).find(node=>node.attributes['aria-label']==='Estado dos clubes nas notícias'),pickerDivision=descendants(root).find(node=>node.attributes['aria-label']==='Campeonato ou divisão dos clubes nas notícias');
 pickerRegion.value='nordeste';pickerRegion.listeners.change();pickerUf.value='PE';pickerUf.listeners.change();pickerDivision.value='brasileirao-b';pickerDivision.listeners.change();
 const northeastButtons=descendants(root).filter(node=>node.className==='news-club-button');assert.ok(northeastButtons.length>0&&northeastButtons.length<=20);assert.ok(northeastButtons.every(node=>!node.attributes['aria-label'].includes('Flamengo')));
 pickerRegion.value='';pickerRegion.listeners.change();
 assert.match(root.textContent,/notícias? dos últimos sete dias/);
 const allCards=descendants(root).filter(node=>node.className.split(' ').includes('news-card'));
 const cards=allCards.filter(node=>!node.className.split(' ').includes('news-card--featured'));assert.ok(cards.length>0);
 assert.ok(descendants(cards[0]).some(node=>node.tagName==='IMG'&&node.src));
 assert.ok(descendants(cards[0]).some(node=>node.tagName==='FIGCAPTION'&&node.textContent.startsWith('Fonte: ge · Foto: Fotógrafo de teste / ge · Publicação: ')&&node.textContent.endsWith('(Brasília)')));
 assert.ok(descendants(cards[0]).some(node=>node.className==='news-meta'&&/^(ge|Palmeiras · oficial) ·/.test(node.textContent)));
 const internalRead=descendants(cards[0]).find(node=>node.tagName==='A'&&node.textContent==='Ler notícia');assert.ok(internalRead?.listeners.click);assert.equal(internalRead.target,undefined);assert.ok(new URL(internalRead.href).searchParams.has('noticia'));assert.ok(!descendants(cards[0]).some(node=>node.tagName==='A'&&node.target==='_blank'));
 assert.ok(!descendants(root).some(node=>node.tagName==='BUTTON'&&node.textContent==='Atualizar notícias'));
 const image=descendants(cards[0]).find(node=>node.tagName==='IMG');image.listeners.error();assert.equal(image.hidden,true);
 assert.ok(descendants(cards[0]).some(node=>node.className==='news-image-fallback'&&!node.hidden));
 const requests=[],unsubscribe=store.subscribeNewsBroadcastRequests(id=>requests.push(id));
 const transmit=descendants(cards[0]).find(node=>node.tagName==='BUTTON'&&node.textContent==='Transmitir notícia');assert.ok(transmit);
 const expectedId=new URL(descendants(cards[0]).find(node=>node.tagName==='A')?.href).searchParams.get('noticia');
 transmit.listeners.click();assert.equal(requests.at(-1),expectedId);assert.equal(store.getNewsSnapshot().selectedId,expectedId);unsubscribe();
 console.log('OK illustrated headline/source, image failure fallback, broadcast selection and absence of a manual update button');
 const firstPin=descendants(root).find(node=>node.attributes?.['data-news-id']===viewSeed.items[3].url&&node.tagName==='ARTICLE');assert.ok(firstPin);const spotlight=descendants(firstPin).find(node=>node.tagName==='BUTTON'&&node.textContent==='Destacar');spotlight.listeners.click();
 assert.ok(storage.get('catimba:news-featured:v1'));
 let pins=descendants(root).filter(node=>node.className.split(' ').includes('news-card--featured'));assert.equal(pins.length,1);
 const second=descendants(root).filter(node=>node.className.split(' ').includes('news-card')&&!node.className.split(' ').includes('news-card--featured'))[1];
 descendants(second).find(node=>node.tagName==='BUTTON'&&node.textContent==='Destacar').listeners.click();
 pins=descendants(root).filter(node=>node.className.split(' ').includes('news-card--featured'));assert.equal(pins.length,2);assert.equal(JSON.parse(storage.get('catimba:news-featured:v2')).length,2);
 controller.selectClub(NEWS_CLUBS.find(club=>club.name==='Ceará').id);assert.match(root.textContent,/A fonte disponibilizou 0 notícias recentes nos últimos sete dias/);assert.equal(descendants(root).filter(node=>node.className.split(' ').includes('news-card')).length,0);
 assert.equal(controller.selectClub('flamengo'),true);
 let currentCards=descendants(root).filter(node=>node.className.split(' ').includes('news-card'));assert.equal(currentCards.length,4);
 assert.match(root.textContent,/Últimas do Flamengo/);assert.match(root.textContent,/Mostrando 4 notícias para acompanhar/);
 const chosen=descendants(root).find(node=>node.attributes['aria-label']==='Notícias do Flamengo');assert.equal(chosen.attributes['aria-pressed'],'true');
 const chosenLogo=descendants(chosen).find(node=>node.attributes['data-club-logo']==='flamengo'),chosenImage=descendants(chosenLogo).find(node=>node.tagName==='IMG'),logoSources=getClubLogoSources('flamengo');
 assert.equal(chosenImage.src,logoSources[0]);assert.equal(chosenLogo.attributes['data-logo-state'],'loading');
 chosenImage.listeners.load();assert.equal(chosenLogo.attributes['data-logo-state'],'loaded');
 for(let index=0;index<logoSources.length;index++)chosenImage.listeners.error();
 assert.equal(chosenLogo.attributes['data-logo-state'],'fallback');assert.equal(chosenLogo.children[0].hidden,false);assert.match(chosenLogo.textContent,/FLA/);assert.ok(chosen.textContent.includes('Flamengo'));
 descendants(root).find(node=>node.tagName==='BUTTON'&&node.textContent==='Ver tabela').listeners.click();assert.deepEqual(doc.events.at(-1).detail,{competition:'brasileirao',season:'2026'});
 descendants(root).find(node=>node.tagName==='BUTTON'&&node.textContent==='Ver notícias').listeners.click();assert.deepEqual(doc.events.at(-1).detail,{section:'news'});
 doc.listeners['catimba:club-news']({detail:{clubId:'palmeiras'}});assert.match(root.textContent,/Últimas do Palmeiras/);assert.equal(storage.get('catimba:news-club:v1'),'palmeiras');
 assert.equal(controller.selectClub('not-a-club'),false);assert.match(root.textContent,/Últimas do Palmeiras/);
 currentCards=descendants(root).filter(node=>node.className.split(' ').includes('news-card'));assert.equal(currentCards.length,4);assert.equal(descendants(root).filter(node=>node.className.split(' ').includes('news-card--featured')).length,4);assert.match(root.textContent,/MANCHETE/);assert.equal(JSON.parse(storage.get('catimba:news-featured:v2')).length,2);
 console.log('OK paginated club picker, internal reading, table/news navigation, automatic four club stories and private highlights scoped without deleting saved picks');
 for(const [key,value] of privateSnapshot)assert.equal(storage.get(key),value);
 assert.deepEqual([...storage.keys()].filter(key=>!privateSnapshot.some(([old])=>old===key)).sort(),['catimba:news-club:v1','catimba:news-featured:v1','catimba:news-featured:v2','catimba:news:v1']);
 const editedId=viewSeed.items[4].url;storage.set('catimba:news-editorial:v1',JSON.stringify({[editedId]:{title:'Chamada própria da resenha',text:'Comentário local conferido por Tiba.',author:'Tiba',updatedAt:new Date(NOW).toISOString()}}));doc.listeners['catimba:news-edited']({detail:{id:editedId}});
 assert.match(root.textContent,/Chamada própria da resenha/);assert.match(root.textContent,/Rascunho local do Catimba · Tiba/);assert.equal(store.getNewsSnapshot().items.find(item=>item.id===editedId).title,'Chamada própria da resenha');assert.equal(store.getNewsSnapshot().items.find(item=>item.id===editedId).sourceTitle,viewSeed.items[4].title);
 storage.delete('catimba:news-editorial:v1');doc.listeners['catimba:news-edited']({detail:{id:editedId}});
 console.log('OK identified local edits immediately update cards and transmission while preserving the original source title');
 controller.destroy();
 const linkedId=viewSeed.items[2].url;doc.defaultView={location:{href:`https://camjr1985.github.io/catimba/?secao=news&producao=1&clube=palmeiras&transmissao=1&cena=noticias&noticia=${encodeURIComponent(linkedId)}`,search:`?transmissao=1&cena=noticias&noticia=${encodeURIComponent(linkedId)}`}};
 const restored=mountNews(root);await restored.refresh();
 assert.match(root.textContent,/Últimas do Palmeiras/);assert.equal(descendants(root).filter(node=>node.className.split(' ').includes('news-card--featured')).length,4);
 assert.ok(!descendants(root).some(node=>node.tagName==='BUTTON'&&node.textContent==='Retirar destaque'));
 assert.ok(store.getNewsSnapshot().items.some(item=>item.id===linkedId));
 assert.equal(store.getNewsSnapshot().items.length,7); // 4 Palmeiras, 2 pinned Flamengo, 1 requested Flamengo.
 const unknown='https://evil.test/noticia';doc.defaultView.location.search=`?cena=noticias&noticia=${encodeURIComponent(unknown)}`;await restored.refresh();
 assert.ok(!store.getNewsSnapshot().items.some(item=>item.id===unknown));assert.equal(store.getNewsSnapshot().items.length,6);
 console.log('OK a valid news deep link stays available despite a different persisted club filter; unknown URLs do not enter the snapshot');
 const palmeirasCard=descendants(root).find(node=>node.className.split(' ').includes('news-card--featured'));
 descendants(palmeirasCard).find(node=>node.tagName==='BUTTON'&&node.textContent==='Destacar').listeners.click();
 const savedPins=storage.get('catimba:news-featured:v2');assert.ok(JSON.parse(savedPins).some(id=>id.includes('/times/palmeiras/')));
 descendants(root).find(node=>node.className==='news-clear-club').listeners.click();
 const restoredRegion=descendants(root).find(node=>node.attributes['aria-label']==='Região dos clubes nas notícias');
 const restoredClubSearch=descendants(root).find(node=>node.attributes['aria-label']==='Buscar clube'),restoredUf=descendants(root).find(node=>node.attributes['aria-label']==='Estado dos clubes nas notícias'),restoredDivision=descendants(root).find(node=>node.attributes['aria-label']==='Campeonato ou divisão dos clubes nas notícias');
 for(const [selectedRegion,minClubs] of [['norte',60],['nordeste',106]]){
   restoredClubSearch.value='Palmeiras';restoredClubSearch.listeners.input();
   restoredRegion.value=selectedRegion;restoredRegion.listeners.change();
   assert.equal(restoredClubSearch.value,'');
   const clubsInRegion=filterNewsClubs(NEWS_CLUBS,{region:selectedRegion});assert.ok(clubsInRegion.length>=minClubs);
   assert.equal(descendants(root).find(node=>node.className==='news-club-summary').textContent,`${clubsInRegion.length} clubes nesta seleção.`);
   assert.equal(descendants(root).filter(node=>node.className==='news-club-button').length,20);
   assert.ok(clubsInRegion.some(club=>club.id!=='remo'));
   assert.equal(descendants(root).filter(node=>node.className.split(' ').includes('news-card--featured')).length,0);
   assert.equal(descendants(root).filter(node=>node.className.split(' ').includes('news-card')).length,0);
   assert.equal(storage.get('catimba:news-featured:v2'),savedPins);
 }
 restoredClubSearch.value='Palmeiras';restoredClubSearch.listeners.input();restoredUf.value='AL';restoredUf.listeners.change();assert.equal(restoredClubSearch.value,'');assert.equal(restoredRegion.value,'nordeste');assert.equal(restoredUf.value,'AL');
 restoredClubSearch.value='Palmeiras';restoredClubSearch.listeners.input();restoredDivision.value='brasileirao-b';restoredDivision.listeners.change();assert.equal(restoredClubSearch.value,'');assert.equal(restoredRegion.value,'nordeste');assert.equal(restoredUf.value,'AL');assert.equal(restoredDivision.value,'brasileirao-b');assert.ok(descendants(root).some(node=>node.attributes['aria-label']==='Notícias do CRB'));
 restoredClubSearch.value='Palmeiras';restoredClubSearch.listeners.input();restoredClubSearch.value='';restoredClubSearch.listeners.input();assert.equal(restoredClubSearch.value,'');assert.equal(restoredRegion.value,'nordeste');assert.equal(restoredUf.value,'AL');assert.equal(restoredDivision.value,'brasileirao-b');assert.ok(descendants(root).some(node=>node.attributes['aria-label']==='Notícias do CRB'));assert.match(descendants(root).find(node=>node.className==='news-club-pager').textContent,/1 de 1/);
 console.log('OK changing region, state or competition clears an old club search; all clubs clears that search and resets pagination while keeping geography and competition');
 restoredRegion.value='';restoredRegion.listeners.change();restored.selectClub('palmeiras');
 assert.equal(descendants(root).filter(node=>node.className.split(' ').includes('news-card--featured')).length,1);
 assert.equal(storage.get('catimba:news-featured:v2'),savedPins);
 const unpin=descendants(root).find(node=>node.tagName==='BUTTON'&&node.textContent==='Retirar destaque');unpin.listeners.click();
 console.log('OK Palmeiras → all clubs → North/Northeast never leaks a saved Palmeiras highlight; full regional catalogues stay selectable and saved pins return intact');
 Date.now=()=>NOW+WEEK+3600000;global.fetch=async()=>{throw Error('Offline');};await restored.refresh();
 assert.match(root.textContent,/0 notícias dos últimos sete dias/);assert.equal(descendants(root).filter(node=>node.className.includes('news-card')).length,0);
 restored.destroy();Date.now=savedNow;global.fetch=savedFetch;global.setInterval=savedInterval;global.clearInterval=savedClear;
 console.log('OK mounted view preserves private predictions and expires old headlines even while offline');
})().catch(error=>{console.error(error);process.exitCode=1;});
