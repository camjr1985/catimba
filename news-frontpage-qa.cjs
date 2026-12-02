'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const h=require('./club-selection-qa.cjs'),{fixture,walk,flush,byClass,button,field}=h;
const cards=node=>walk(node).filter(node=>(node.className||'').split(' ').includes('news-card'));
function verifyFrontpageCascade(){
 const shared=fs.readFileSync(path.join(__dirname,'club-picker-style-qa.cjs'),'utf8'),boundary=shared.indexOf("\nconst index=fs.readFileSync(");
 assert.ok(boundary>0,'Reuse only the established selector/cascade declarations');
 const sandbox={require,__dirname,console};vm.runInNewContext(shared.slice(0,boundary)+'\nglobalThis.model={rulesFrom,cascade,element};',sandbox,{timeout:1000});
 const {rulesFrom,cascade,element}=sandbox.model,index=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
 const files=[...index.matchAll(/<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="([^"]+)")[^>]*>/g)].map(match=>match[1].split('?')[0]);
 assert.equal(files.filter(name=>name==='news-frontpage.css').length,1);assert.ok(files.includes('news-editorial.css'),'The real legacy editorial stylesheet must participate');assert.ok(files.indexOf('news-frontpage.css')<files.indexOf('site-theme.css'),'Keep the shared palette after the layout stylesheet');
 const rules=files.flatMap(name=>rulesFrom(fs.readFileSync(path.join(__dirname,name),'utf8'))),baseline=files.filter(name=>name!=='news-frontpage.css').flatMap(name=>rulesFrom(fs.readFileSync(path.join(__dirname,name),'utf8')));
 const html=element('html'),body=element('body',html,{attrs:{'data-site-section':'news'}}),main=element('main',body,{attrs:{id:'main-content'}}),section=element('section',main,{attrs:{id:'noticias'},classes:'news-section'}),host=element('div',section,{attrs:{id:'news-room'}}),room=element('div',host,{classes:'news-room news-room--ready'});
 const featured=element('section',room,{classes:'news-featured'}),hero=element('div',featured,{classes:'news-featured-list'}),regional=element('section',room,{classes:'news-regional-edition'}),region=element('section',regional,{classes:'news-region'}),regionalGrid=element('div',region,{classes:'news-region-grid'}),latest=element('div',room,{classes:'news-grid'});
 function card(parent,{lead=false,highlight=false,portrait=false}={}){
  const article=element('article',parent,{classes:'news-card news-card--illustrated'+(highlight?' news-card--featured':'')+(lead?' news-card--lead':'')}),kicker=element('p',article,{classes:'news-kicker'}),meta=element('p',article,{classes:'news-meta'}),heading=element(lead?'h3':'h4',article),time=element('time',article),figure=element('figure',article,{classes:'news-picture'+(portrait?' news-picture--portrait':'')}),image=element('img',figure),caption=element('figcaption',figure),preview=element('div',article,{classes:'news-card-reading'}),label=element('p',preview,{classes:'news-card-reading-label'}),summary=element('p',preview,{classes:'news-card-summary'}),commentary=element('section',article,{classes:'news-card-commentary'}),tags=element('div',article,{classes:'news-tags'}),actions=element('div',article,{classes:'news-actions'});
  return{article,heading,image,summary,figure,preview,children:[kicker,meta,heading,time,figure,preview,commentary,tags,actions]};
 }
 const lead=card(hero,{lead:true,highlight:true}),second=card(hero,{highlight:true}),regionalCard=card(regionalGrid),latestCard=card(latest),portrait=card(regionalGrid,{portrait:true});
 assert.equal(cascade(baseline,hero,1280).get('grid-template-columns'),'minmax(0,2fr) minmax(0,1fr)','Baseline reproduces the unequal lead/sidebar columns');
 assert.equal(cascade(baseline,second.article,1280).get('grid-column'),'2');assert.equal(cascade(baseline,lead.article,1280).get('grid-row'),'1/span 2');
 for(const fixture of [second,regionalCard,latestCard])assert.equal(cascade(baseline,fixture.image,1280).get('max-height'),'145px','Baseline must reproduce the observed small photos');
 assert.equal(cascade(baseline,latestCard.article,1280).get('display'),'grid','Baseline reproduces the illustrated list layout');
 assert.equal(cascade(baseline,regionalCard.heading,1280).get('order'),'2');assert.equal(cascade(baseline,regionalCard.figure,1280).get('order'),'4');assert.equal(cascade(baseline,regionalCard.preview,1280).get('order'),undefined,'The unnumbered preview defaults before legacy orders 1–8');
 let checks=0;
 for(const width of [240,390,1280]){
  for(const grid of [hero,regionalGrid,latest]){assert.equal(cascade(rules,grid,width).get('grid-template-columns'),width>700?'repeat(2,minmax(0,1fr))':'minmax(0,1fr)','Every actual card grid follows the intended responsive columns');checks++;}
  for(const fixture of [lead,second,regionalCard,latestCard,portrait]){
   const style=cascade(rules,fixture.article,width),photo=cascade(rules,fixture.image,width),heading=cascade(rules,fixture.heading,width),text=cascade(rules,fixture.summary,width);
   assert.equal(style.get('display'),'flex');assert.equal(style.get('flex-direction'),'column');assert.equal(style.get('grid-column'),'auto');assert.equal(style.get('grid-row'),'auto');assert.equal(style.get('grid-template-columns'),'none');
   assert.equal(photo.get('display'),'block');assert.equal(photo.get('width'),'100%');assert.equal(photo.get('height'),'auto');assert.equal(photo.get('max-height'),'none');assert.equal(photo.get('object-fit'),'contain');assert.equal(photo.get('aspect-ratio'),fixture===portrait?'3/4':'16/10');
   assert.equal(heading.get('font-size'),width<=700||fixture===regionalCard||fixture===portrait?'1.5rem':'clamp(1.5rem,2.4vw,2rem)');assert.equal(text.get('font-size'),'1rem');
   for(const child of fixture.children){const flow=cascade(rules,child,width);assert.equal(flow.get('order'),'0','Every direct child retains DOM reading order');assert.equal(flow.get('grid-column'),'auto');assert.equal(flow.get('grid-row'),'auto');}
   checks++;
  }
 }
 console.log(`OK full index CSS cascade: legacy 145px/sidebar/preview-order defect reproduced, then ${checks} card/grid cases pass at 240/390/1280px. Static declarations do not certify rendered geometry.`);
}
(async()=>{
 const original={fetch:global.fetch,document:global.document,setInterval:global.setInterval,clearInterval:global.clearInterval,storage:Object.getOwnPropertyDescriptor(global,'localStorage')},controllers=[];
 try{
  const {NEWS_CLUBS}=await import('./news-clubs.js');
  const now=Date.now(),clubs=['flamengo','vasco','fluminense','botafogo','cruzeiro','atletico-mg','sao-paulo','palmeiras','gremio','internacional','bahia','vitoria','cbf-20112'];
  const names=new Map(NEWS_CLUBS.map(c=>[c.id,c.name])),items=[];
  for(const id of clubs){assert.ok(names.has(id),'Known club fixture '+id);for(let n=0;n<(id==='flamengo'?5:1);n++){const url=`https://ge.globo.com/futebol/times/${id}/noticia/2026/12/02/frontpage-${id}-${n}.ghtml`;items.push({id:url,url,title:`${names.get(id)} prepara confronto de futebol ${n}`,sourceId:'ge',sourceName:'ge',publishedAt:new Date(now-items.length*60000).toISOString(),region:'brasil',topic:'futebol',clubIds:[id],imageUrl:'https://s2-ge.glbimg.com/frontpage-qa.jpg',imageCredit:'Imagem sintética exclusiva de QA',sourceBrief:'Chamada sintética fornecida pela fonte para acompanhar o jogo, sem afirmar fatos reais.'});}}
  const editorial={version:1,updatedAt:new Date(now).toISOString(),items:items.map((item,index)=>index===7?{url:item.url,kind:'source-excerpt',generatedBy:'catimba-source-excerpt-v1',excerpt:item.sourceBrief}:{url:item.url,checkedAt:'fixture QA',paragraphs:[`RESUMO PRÓPRIO ${index}. `+Array.from({length:105},(_,n)=>'contexto'+n).join(' ')],commentary:`COMENTÁRIO EDITORIAL ${index}. Esta é uma opinião sintética usada apenas para validar a apresentação do Catimba.`})};
  const payload={version:1,updatedAt:new Date(now).toISOString(),maxItems:1800,items,clubFeeds:clubs.map(clubId=>({clubId,available:true})),sources:[{id:'ge'}]};
  const stores=new Map([['catimba:v2','KEEP_PRIVATE_PICKS'],['other-project:frontpage','KEEP_OTHER_BYTES']]);
  Object.defineProperty(global,'localStorage',{configurable:true,value:{getItem:key=>stores.get(key)??null,setItem:(key,value)=>stores.set(key,value),removeItem:key=>stores.delete(key)}});global.setInterval=()=>1;global.clearInterval=()=>{};
  let edition=editorial;global.fetch=async value=>({ok:true,json:async()=>String(value).includes('news-editorial-data')?edition:payload});
  let env=fixture();global.document=env.doc;const api=await import('./news.js'),source=fs.readFileSync('news.js','utf8'),reader=await import(source.match(/from '(\.\/news-reader\.js[^']*)'/)[1]);
  let controller=api.mountNews(env.container,{clubContainer:env.directory});controllers.push(controller);await flush();
  const featured=byClass(env.container,'news-featured-list'),regional=byClass(env.container,'news-regional-edition');
  assert.equal(cards(featured).length,4,'The public front page has four large headlines');assert.equal(regional.hidden,false);assert.ok(walk(regional).some(node=>node.getAttribute?.('data-news-region')==='nordeste'));
  const all=cards(env.container);assert.equal(new Set(all.map(node=>node.dataset.newsId)).size,all.length,'An article appears once across hero, regional coverage and the general list');
  const remainingCount=items.length-cards(featured).length-cards(regional).length;assert.ok(remainingCount>0);assert.equal(cards(byClass(env.container,'news-grid')).length,Math.min(4,remainingCount),'Latest news is populated below the regional edition instead of leaving an empty heading');
  for(const card of all){const record=reader.getNewsEditorial(card.dataset.newsId);assert.ok(byClass(card,'news-card-reading'),'Every available excerpt or summary is readable on the card');if(record?.kind==='catimba-summary'){assert.equal(byClass(card,'news-card-reading-label').textContent,'Resumo do Catimba');assert.ok(byClass(card,'news-card-summary').textContent.split(/\s+/u).length<=90);assert.equal(byClass(card,'news-card-commentary').textContent,'Na resenha do Catimba'+record.commentary);}else{assert.equal(byClass(card,'news-card-reading-label').textContent,'Extrato da fonte');assert.equal(byClass(card,'news-card-commentary'),undefined);}}
  const photo=walk(featured).find(node=>node.tagName==='IMG');photo.naturalWidth=300;photo.naturalHeight=500;photo.trigger('load');assert.ok((photo.parentElement.className||'').includes('news-picture--portrait'));
  controller.selectClub('flamengo');await flush();assert.equal(cards(featured).length,4);assert.equal(regional.hidden,true);assert.ok(cards(env.container).every(node=>items.find(item=>item.id===node.dataset.newsId).clubIds.includes('flamengo')));assert.ok(button(env.container,'Ver mais notícias'));button(env.container,'Ver mais notícias').trigger('click');assert.equal(cards(env.container).length,5,'One click exposes the remaining club story');
  const root=byClass(env.container,'news-room'),toolbar=byClass(root,'news-toolbar'),children=[...root.children],index=children.indexOf(toolbar);assert.deepEqual(children.slice(index+1,index+6).map(node=>node.className),['news-results-heading','news-count','news-featured','news-grid','news-more'],'Filtered results remain contiguous immediately after the controls');
  controller.destroy();env=fixture('https://catimbafutebol.com.br/?secao=news&producao=1&clube=flamengo');const create=env.doc.createElement.bind(env.doc);env.doc.createElement=tag=>{const node=create(tag);node.scrollIntoView=options=>{node.scrollOptions=options;};return node;};global.document=env.doc;controller=api.mountNews(env.container,{clubContainer:env.directory});controllers.push(controller);await flush();
  let card=cards(byClass(env.container,'news-featured-list'))[0];walk(card).find(node=>node.getAttribute?.('data-news-action')==='read').trigger('click');await flush();
  const page=byClass(env.doc.body,'news-reader'),body=byClass(page,'news-reader-body'),editor=byClass(page,'news-reader-editor');assert.ok(page&&editor);assert.ok(byClass(body,'news-reader-commentary'));
  button(page,'Editar rascunho local').trigger('click');const draft=field(page,'Rascunho local do Catimba');draft.value='UNSAVED_DRAFT_0_<texto>';draft.focus();page.scrollTop=299;const previousBody=body.textContent,previousCardId=page.dataset.newsId;
  edition={...editorial,updatedAt:new Date(now+1000).toISOString(),items:editorial.items.map(record=>record.url===previousCardId?{...record,commentary:'COMENTÁRIO NOVO. Somente uma ação explícita troca a leitura aberta.'}:record)};
  await reader.loadNewsEditorial({force:true});await flush();assert.equal(byClass(env.doc.body,'news-reader'),page);assert.equal(byClass(page,'news-reader-editor'),editor);assert.equal(body.textContent,previousBody);assert.equal(env.doc.activeElement,draft);assert.equal(draft.value,'UNSAVED_DRAFT_0_<texto>');assert.equal(page.scrollTop,299);
  const offered=button(page,'Ler resumo do Catimba');assert.equal(offered.hidden,false);offered.trigger('click');assert.ok(body.textContent.includes('COMENTÁRIO NOVO'));assert.equal(byClass(page,'news-reader-editor'),editor);assert.equal(draft.value,'UNSAVED_DRAFT_0_<texto>');
  assert.equal(stores.get('catimba:v2'),'KEEP_PRIVATE_PICKS');assert.equal(stores.get('other-project:frontpage'),'KEEP_OTHER_BYTES');
  verifyFrontpageCascade();
  console.log('OK front page: four large headlines, regional coverage, visible attributed previews/comments, portrait handling, club-only pagination, contiguous filtered results and reader drafts preserved. Browser geometry remains a separate check.');
 }finally{for(const controller of controllers)controller.destroy();global.fetch=original.fetch;global.document=original.document;global.setInterval=original.setInterval;global.clearInterval=original.clearInterval;if(original.storage)Object.defineProperty(global,'localStorage',original.storage);else delete global.localStorage;}
})().catch(error=>{console.error(error);process.exitCode=1;});
