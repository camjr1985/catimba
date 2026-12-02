'use strict';
require('./remote-only.cjs')();
const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path');
const {install}=require('./navigation-fixtures.cjs');
const root=()=>process.env.CATIMBA_SOURCE_DIR;
async function shot(page,info,label,locator){
 const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});
 const target=locator||page;
 await target.screenshot({path:path.join(dir,`${info.project.name}-navigation-${label}.png`),...(locator?{}:{fullPage:true}),animations:'disabled'});
}
async function geometry(page){
 const g=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
 const words=await page.locator('.portal-header .portal-wordmark a, .portal-header .site-sections-links a').evaluateAll(elements=>elements.flatMap(el=>{
  const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),rows=[];let text;
  while(text=walker.nextNode()){if(!text.textContent.trim())continue;const range=document.createRange();range.selectNodeContents(text);const rects=[...range.getClientRects()].filter(r=>r.width>0&&r.height>0);if(rects.length)rows.push({text:text.textContent.trim(),lines:new Set(rects.map(r=>Math.round(r.top))).size});}return rows;
 }));
 for(const word of words)expect(word.lines,`Header word must stay whole: ${word.text}`).toBe(1);
 expect(g.scroll,'No horizontal overflow of the document; table-local scrolling is allowed').toBeLessThanOrEqual(g.width+1);return g;
}
async function ready(page,section='news'){
 await page.goto('/?secao='+section,{waitUntil:'domcontentloaded'});
 await expect(page.locator('body')).toHaveAttribute('data-site-section',section);
 if(section==='news')await expect(page.locator('.news-card').first()).toBeVisible();
 else await expect(page.locator('.central-navigation')).toHaveCount(1);
}
async function openClubs(page){
 const p=page.locator('#club-selection');if(!(await p.evaluate(el=>el.open)))await page.getByRole('button',{name:'Encontrar clube',exact:true}).click();
 await expect(p.getByRole('searchbox',{name:'Buscar clube',exact:true})).toBeVisible();return p;
}
async function subtleClubLinks(locator){
 const g=await locator.evaluateAll(nodes=>nodes.map(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return{text:el.textContent,bg:s.backgroundColor,color:s.color,height:r.height,scroll:el.scrollWidth,width:el.clientWidth};}));
 expect(g.length).toBeGreaterThan(0);
 for(const row of g){expect(row.bg,row.text+' must be an unfilled club link').toMatch(/rgba\(0, 0, 0, 0\)|transparent/);expect(row.height).toBeGreaterThanOrEqual(44);expect(row.scroll).toBeLessThanOrEqual(row.width+1);}
 return g;
}
test.beforeEach(async({browser},info)=>{await info.attach('environment.json',{body:Buffer.from(JSON.stringify({source:process.env.CUX_SOURCE_REF,runtime:process.env.CUX_RUNTIME_REF,browser:info.project.name,version:browser.version(),platform:process.platform,scope:'Synthetic deterministic data, isolated Linux; no Google production login or API health claim'})),contentType:'application/json'});});

test('clubes começam pela Série A e busca encontra todo o catálogo sem paginadores grandes',async({page},info)=>{
 const run=await install(page);await ready(page);
 const audience=page.locator('.portal-audience');await expect(audience.locator('.audience-card')).toHaveCount(3);for(const card of await audience.locator('.audience-card').all())await expect(card).toBeVisible();await expect(audience.locator('.audience-card--visits .audience-value')).toHaveText('Indisponível');await shot(page,info,'audience-initial-390',audience);
 const p=await openClubs(page);
 await expect(p.locator('.news-club-button')).toHaveCount(20);
 await expect(p.getByRole('button',{name:'Clubes anteriores',exact:true})).toHaveCount(0);
 await expect(p.getByRole('button',{name:'Próximos clubes',exact:true})).toHaveCount(0);
 await expect(p.getByRole('button',{name:'Todos os clubes desta seleção',exact:true})).toHaveCount(0);
 for(const w of [180,240,320,390,768,1280]){await page.setViewportSize({width:w,height:900});await geometry(page);const label=p.getByRole('button',{name:'Notícias do Chapecoense',exact:true}).locator(':scope>span:last-child');const lines=await label.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el.firstChild);return new Set([...r.getClientRects()].map(r=>Math.round(r.top))).size;});expect(lines,'Chapecoense must not split into isolated letters').toBe(1);if([180,240,390,1280].includes(w))await shot(page,info,'clubs-serie-a-'+w,p);}
 await page.getByRole('button',{name:'Interior e amador',exact:true}).click();await expect(p).toHaveJSProperty('open',true);await expect(p.locator('[data-finder-scope="interior"]')).toHaveAttribute('aria-pressed','true');expect(new URL(page.url()).searchParams.get('regiao')).toBe('interior');
 const interiorIds=await p.locator('.news-club-button [data-club-logo]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-club-logo')).sort());
 expect(interiorIds).toHaveLength(20);expect(interiorIds.every(id=>!id.startsWith('world-espn-'))).toBe(true);
 const clubSearch=p.getByRole('searchbox',{name:'Buscar clube',exact:true});await expect(clubSearch).toBeFocused();await clubSearch.fill('Caruaru');await expect(p.getByRole('button',{name:'Notícias do Central de Caruaru',exact:true})).toBeVisible();await expect(p.locator('.news-club-button [data-club-logo="cbf-20112"]')).toHaveCount(1);
 await p.locator('[data-finder-scope="serie-a"]').click();await expect(clubSearch).toHaveValue('');await expect(p.locator('[data-finder-scope="serie-a"]')).toHaveAttribute('aria-pressed','true');await expect(p.locator('.news-club-button')).toHaveCount(20);await geometry(page);
 await info.attach('interior-coverage.json',{body:Buffer.from(JSON.stringify({interiorIds,cityDataScope:'Access to the full Brazilian regional catalogue, without excluding teams with unknown cities or claiming all clubs are amateur.',caruaruMatch:'cbf-20112 via confirmed club name; city is unavailable in this catalogue',returnedSerieACount:20})),contentType:'application/json'});
 await p.getByRole('searchbox',{name:'Buscar clube',exact:true}).fill('clube inexistente zqxv');await expect(p.locator('.news-club-button')).toHaveCount(0);await expect(p.locator('.news-club-grid>.empty')).toBeVisible();
 await page.setViewportSize({width:320,height:900});const empty=await p.locator('.news-club-grid>.empty').evaluate(el=>({width:el.getBoundingClientRect().width,grid:el.parentElement.getBoundingClientRect().width}));expect(empty.width).toBeGreaterThanOrEqual(empty.grid-1);await shot(page,info,'clubs-empty-320',p);
 await p.getByRole('searchbox',{name:'Buscar clube',exact:true}).fill('Real Madrid');
 await expect(p.getByRole('button',{name:'Notícias do Real Madrid',exact:true})).toBeVisible();
 await p.getByRole('button',{name:'Notícias do Real Madrid',exact:true}).click();
 expect(new URL(page.url()).searchParams.get('clube')).toBe('world-espn-86');
 await expect(page.locator('.news-card')).toHaveCount(1);await expect(page.locator('.news-card')).toContainText('Real Madrid');
 expect(run.pageErrors).toEqual([]);
});

test('notícias por clube são estritas e voltar preserva a escolha',async({page},info)=>{
 const run=await install(page);await ready(page);
 for(const [club,name,keys]of [['flamengo','Flamengo',['qa-flamengo','qa-confronto']],['santos','Santos',['qa-santos','qa-confronto']],['vasco','Vasco da Gama',['qa-vasco']]]){
  const p=await openClubs(page);await p.getByRole('searchbox',{name:'Buscar clube',exact:true}).fill(name);
  await p.getByRole('button',{name:`Notícias do ${name}`,exact:true}).click();
  expect(new URL(page.url()).searchParams.get('clube')).toBe(club);await expect(page.locator('.news-card')).toHaveCount(keys.length);
  const ids=await page.locator('.news-card').evaluateAll(nodes=>nodes.map(n=>n.dataset.newsId).sort());
  expect(ids).toEqual(run.items.filter(item=>keys.includes(item.id)).map(item=>item.url).sort());
 }
 await page.goBack();await expect.poll(()=>new URL(page.url()).searchParams.get('clube')).toBe('santos');await expect(page.locator('.news-card')).toHaveCount(2);
 await shot(page,info,'strict-club-back');expect(run.pageErrors).toEqual([]);
});

test('tabelas escolhem campeonato sem pedir clube e copas não inventam classificação de liga',async({page},info)=>{
 const run=await install(page);await ready(page,'tables');
 await expect(page.locator('#club-selection')).toBeHidden();
 const nav=page.locator('.competition-navigation');await expect(nav).toBeVisible();
 for(const [id,label,slug]of [['brasileirao','Brasileirão','bra.1'],['libertadores','Libertadores','conmebol.libertadores'],['copa-brasil','Copa do Brasil','bra.copa_do_brazil']]){
  await nav.locator(`[data-competition="${id}"]`).click();await expect(page.locator('#competition')).toHaveValue(id);
  await expect(page.locator('body')).toHaveAttribute('data-site-section','tables');await expect(page.locator('#standings-title')).toContainText(label);
  await expect(page.locator('#club-selection')).toBeHidden();await geometry(page);
  if(id==='copa-brasil'){await expect(page.locator('#standings')).not.toContainText('Classificação real do Brasileirão');await expect(page.locator('#standings tbody tr')).toHaveCount(0);}
  await shot(page,info,'competition-'+id);
 }
 expect(new URL(page.url()).searchParams.get('tabela')).toBe('copa-brasil');
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#competition')).toHaveValue('copa-brasil');await expect(page.locator('#club-selection')).toBeHidden();
 await page.goBack();await expect(page.locator('#competition')).toHaveValue('libertadores');expect(new URL(page.url()).searchParams.get('tabela')).toBe('libertadores');
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#competition')).toHaveValue('libertadores');await shot(page,info,'competition-history-restored');
 const advanced=page.locator('.central-navigation-disclosure');if(!(await advanced.evaluate(el=>el.open)))await advanced.locator(':scope>summary').click();
 await page.locator('#season').selectOption('2027');await expect.poll(()=>new URL(page.url()).searchParams.get('ano-tabela')).toBe('2027');
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('#season')).toHaveValue('2027');await expect(page.locator('#competition')).toHaveValue('libertadores');
 await page.goBack();await expect(page.locator('#season')).toHaveValue('2026');await expect(page.locator('#competition')).toHaveValue('libertadores');
 expect(run.pageErrors).toEqual([]);
});

test('comparação real e palpites usa escudos com nomes e três tabelas sem blocos pretos',async({page},info)=>{
 const run=await install(page);await ready(page,'picks');const comparison=page.locator('.prediction-confrontation');await expect(comparison.locator('tbody tr')).toHaveCount(60,{timeout:20000});
 for(const width of [180,240,320,390,768,1280,1920]){
  await page.setViewportSize({width,height:900});await subtleClubLinks(comparison.locator('.team-news-link'));await geometry(page);
  if([240,390,1280].includes(width))await shot(page,info,'comparison-'+width,comparison);
 }
 await expect(comparison.locator('.prediction-confrontation-empty').filter({hasText:'Sem palpites'})).toHaveCount(2);
 expect(run.pageErrors).toEqual([]);
});

test('campeões têm seletores legíveis e gravação local confirmada após recarga',async({page},info)=>{
 const run=await install(page);await ready(page,'picks');await page.locator('#prediction-history-details>summary').click();
 const cards=page.locator('.title-picks__card');await expect(cards).toHaveCount(2);
 for(const width of [240,320,390,768,1280]){
  await page.setViewportSize({width,height:900});const controls=cards.locator('select');
  const g=await controls.evaluateAll(nodes=>nodes.map(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect(),ctx=document.createElement('canvas').getContext('2d');ctx.font=s.font;return{width:r.width,height:r.height,need:ctx.measureText(el.selectedOptions[0]?.textContent||'').width+parseFloat(s.paddingLeft)+parseFloat(s.paddingRight)+2,text:el.selectedOptions[0]?.textContent};}));
  for(const row of g){expect(row.height).toBeGreaterThanOrEqual(44);expect(row.width,row.text+' must fit').toBeGreaterThanOrEqual(row.need-1);}
  await geometry(page);if([390,1280].includes(width))await shot(page,info,'champions-'+width,page.locator('#title-picks'));
 }
 const select=cards.first().locator('select').first();const value=await select.locator('option').evaluateAll(nodes=>nodes.filter(n=>n.value).sort((a,b)=>b.textContent.length-a.textContent.length)[0]?.value);expect(value).toBeTruthy();await select.selectOption(value);
 await expect(cards.first().locator('.title-picks__status')).toContainText('salvo neste navegador');
 for(const width of [240,320]){await page.setViewportSize({width,height:900});const output=cards.first().locator('.title-picks__champion').first();await expect(output).toHaveText(value);await expect(output).toBeVisible();const g=await output.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));expect(g.scroll).toBeLessThanOrEqual(g.width+1);await shot(page,info,'champions-long-choice-'+width,page.locator('#title-picks'));}
 await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('.central-navigation')).toHaveCount(1);await page.locator('#prediction-history-details>summary').click();await expect(cards.first().locator('select').first()).toHaveValue(value);
 expect(run.pageErrors).toEqual([]);
});

test('salvar placares mantém Carlinhos e Tiba separados sem aviso de online inexistente',async({page},info)=>{
 const run=await install(page);await ready(page,'picks');await expect(page.locator('#games .catimba-score-input').first()).toBeVisible();
 const first=page.locator('#games>article').first();const inputs=first.locator('.catimba-score-input');await expect(inputs).toHaveCount(4);
 const identities=await inputs.evaluateAll(nodes=>nodes.map(el=>({match:el.dataset.matchId,participant:el.dataset.participantId,index:el.dataset.scoreIndex})));
 expect(new Set(identities.map(row=>row.match)).size).toBe(1);expect(identities.map(row=>row.participant)).toEqual(['carlinhos','carlinhos','tiba','tiba']);expect(identities.map(row=>row.index)).toEqual(['0','1','0','1']);
 for(const [i,value]of ['9','2','1','3'].entries()){await inputs.nth(i).fill(value);await inputs.nth(i).blur();}
 await page.locator('#save').click();await expect(page.locator('#status')).toContainText(/navegador|salv/i);
 const snapshot=await page.evaluate(()=>localStorage.getItem('catimba:v2'));expect(snapshot).toBeTruthy();
 await page.reload({waitUntil:'domcontentloaded'});for(const[i,value]of ['9','2','1','3'].entries())await expect(first.locator('.catimba-score-input').nth(i)).toHaveValue(value);
 await expect(page.locator('#status')).not.toContainText(/salvo online/i);await shot(page,info,'local-saving',first);expect(run.pageErrors).toEqual([]);
});

for(const palette of ['default','alternate'])test(`varredura das seis áreas em celular e desktop · ${palette}`,async({page},info)=>{
 const run=await install(page);await ready(page);
 if(palette==='alternate')await page.addStyleTag({content:':root{--catimba-background:#151515;--catimba-surface:#202020;--catimba-surface-alt:#2b2b2b;--catimba-text:#fafafa;--catimba-muted:#ccc;--catimba-border:#888;--catimba-divider:#555;--catimba-action:#fafafa;--catimba-action-text:#111;--catimba-focus:#ffe24a;--catimba-selected:#fafafa;--catimba-selected-text:#111;--catimba-selected-muted:#444}'});
 for(const section of ['news','tables','picks','tv','players','pitches']){
  if(['news','tables','picks','tv'].includes(section))await page.locator(`.portal-header .site-sections-links a[data-site-area="${section}"]`).click();
  else{await page.locator('.portal-header .site-sections-links a[data-site-area="picks"]').click();const panel=page.locator('.central-navigation-disclosure');if(!(await panel.evaluate(el=>el.open)))await panel.locator(':scope>summary').click();await panel.locator(`button[data-section="${section}"]`).click();}
  await expect(page.locator('body')).toHaveAttribute('data-site-section',section);
  for(const width of [180,240,320,390,768,1280]){await page.setViewportSize({width,height:900});await geometry(page);if([390,1280].includes(width))await shot(page,info,`sweep-${palette}-${section}-${width}`);}
 }
 expect(run.pageErrors).toEqual([]);expect(await page.evaluate(()=>localStorage.getItem('catimba:qa:sentinel'))).toBe('untouched');
});

test('crédito profissional funciona no portal, crônicas e resumos publicados',async({page},info)=>{
 const run=await install(page);
 const index=fs.readFileSync(path.join(root(),'news-page-index.js'),'utf8');const firstPath=/":\s*"(noticias\/[^\"]+)"/.exec(index)?.[1];expect(firstPath).toBeTruthy();
 const paths=['/','/cronica-carlinhos.html','/cronica-tiba.html'];
 if(firstPath)paths.push('/'+firstPath);
 for(const p of paths){await page.goto(p,{waitUntil:'domcontentloaded'});const credit=page.locator('.site-credit a');await expect(credit).toHaveAttribute('href','https://digitalagiletechnology.com/');await expect(credit).toContainText('Digital Agile Technology');await credit.focus();await expect(credit).toBeFocused();await geometry(page);}
 const files=fs.readdirSync(path.join(root(),'noticias')).filter(name=>fs.existsSync(path.join(root(),'noticias',name,'index.html')));
 expect(files).toHaveLength(26);for(const name of files)expect(fs.readFileSync(path.join(root(),'noticias',name,'index.html'),'utf8')).toContain('class="site-credit"');
 await shot(page,info,'footer-credit');expect(run.pageErrors).toEqual([]);
});

test('Mundo filtra o país da liga e mostra os 36 clubes da Champions cumulativamente, inclusive após recarga',async({page},info)=>{
 const run=await install(page);
 const localState={version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{'brasileirao:2026:cbf:371':{carlinhos:[0,0],tiba:[2,1]}},results:{},champions:{tiba:'Palmeiras'},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:'2026-12-01T10:00:00.000Z'};
 await page.addInitScript(state=>{if(!localStorage.getItem('catimba:qa:initialized')){localStorage.clear();localStorage.setItem('catimba:qa:sentinel','untouched');localStorage.setItem('catimba:qa:initialized','yes');}if(!localStorage.getItem('catimba:v2'))localStorage.setItem('catimba:v2',JSON.stringify(state));},localState);
 const world=JSON.parse(fs.readFileSync(path.join(root(),'world-clubs-data.json'),'utf8'));
 const countries=new Map(world.coverage.competitions.map(row=>[row.competition,row.countryGroup?.key]));
 const spain=world.clubs.filter(club=>club.memberships.some(row=>countries.get(row.competition)==='spain'));
 const champions=world.clubs.filter(club=>club.memberships.some(row=>row.competition==='champions-league'));
 expect(champions).toHaveLength(36);
 const names=clubs=>clubs.map(club=>'Notícias do '+club.name).sort();
 const visibleNames=picker=>picker.locator('.news-club-button').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')).sort());
 await ready(page);let picker=await openClubs(page);
 const before=await page.evaluate(()=>({raw:localStorage.getItem('catimba:v2'),sentinel:localStorage.getItem('catimba:qa:sentinel')}));
 expect(before).toEqual({raw:JSON.stringify(localState),sentinel:'untouched'});
 await picker.locator('.club-finder__tabs [data-finder-scope="mundo"]').click();
 await expect(picker.locator('[data-finder-scope="mundo"]')).toHaveAttribute('aria-pressed','true');
 const initialWorld=await visibleNames(picker);expect(initialWorld).toHaveLength(Math.min(20,world.clubs.length));for(const name of initialWorld)expect(names(world.clubs)).toContain(name);
 const quick=picker.locator('.club-finder__quick');await quick.locator(':scope>summary').click();
 await picker.locator('[data-finder-filter="country:spain"]').click();
 await expect(picker.getByLabel('País das ligas dos clubes',{exact:true})).toHaveValue('world:spain');
 await expect(picker.locator('[data-finder-filter="country:spain"]')).toHaveAttribute('aria-pressed','true');
 while(await picker.locator('.club-finder__more').isVisible()&&await picker.locator('.club-finder__more').isEnabled()){const count=await picker.locator('.news-club-button').count();await picker.locator('.club-finder__more').click();await expect.poll(()=>picker.locator('.news-club-button').count()).toBeGreaterThan(count);}
 expect(await visibleNames(picker)).toEqual(names(spain));
 await picker.locator('[data-finder-filter="competition:champions-league"]').click();
 await expect(picker.getByLabel('País das ligas dos clubes',{exact:true})).toHaveValue('');
 await expect(picker.getByLabel('Liga ou competição internacional',{exact:true})).toHaveValue('champions-league');
 await expect(picker.locator('[data-finder-filter="competition:champions-league"]')).toHaveAttribute('aria-pressed','true');
 const firstTwenty=await visibleNames(picker);expect(firstTwenty).toHaveLength(20);for(const name of firstTwenty)expect(names(champions)).toContain(name);
 await picker.locator('.club-finder__more').click();await expect(picker.locator('.news-club-button')).toHaveCount(36);
 const full=await visibleNames(picker);expect(full).toEqual(names(champions));for(const name of firstTwenty)expect(full).toContain(name);expect(new Set(full).size).toBe(36);await expect(picker.locator('.club-finder__more')).toBeDisabled();
 for(const width of [240,390,1280]){await page.setViewportSize({width,height:900});await geometry(page);if(width!==240)await shot(page,info,'world-champions-'+width,picker);}
 const address=page.url();await page.reload({waitUntil:'domcontentloaded'});await expect(page.locator('.news-card').first()).toBeVisible();expect(page.url()).toBe(address);picker=await openClubs(page);
 await expect(picker.locator('[data-finder-scope="mundo"]')).toHaveAttribute('aria-pressed','true');await expect(picker.getByLabel('Liga ou competição internacional',{exact:true})).toHaveValue('champions-league');
 await picker.locator('.club-finder__more').click();await expect(picker.locator('.news-club-button')).toHaveCount(36);expect(await visibleNames(picker)).toEqual(names(champions));
 expect(await page.evaluate(()=>({raw:localStorage.getItem('catimba:v2'),sentinel:localStorage.getItem('catimba:qa:sentinel')}))).toEqual(before);
 expect(run.pageErrors).toEqual([]);
 await info.attach('world-country-champions.json',{body:Buffer.from(JSON.stringify({worldCount:world.clubs.length,countryGroup:'spain',countryPolicy:world.coverage.countryGroupPolicy,spainCount:spain.length,championsCount:champions.length,firstCount:firstTwenty.length,cumulativeCount:full.length,filterURL:address,localAuthorBytesPreserved:true},null,2)),contentType:'application/json'});
});
