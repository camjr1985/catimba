const {test,expect}=require('@playwright/test'),fs=require('node:fs'),path=require('node:path');
const origin='http://127.0.0.1:8765';
test('PR84 · borderô paulista, desconhecido/zero e layout em três larguras',async({page},info)=>{
 const root=process.env.CATIMBA_SOURCE_DIR,read=name=>JSON.parse(fs.readFileSync(path.join(root,name),'utf8')),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),file=u.pathname.split('/').pop();
  if(['official-borderos-data.json','official-state-documents-data.json','uefa-reports-data.json'].includes(file))return route.fulfill({json:read(file)});
  if(u.origin!==origin){if(file==='scoreboard')return route.fulfill({json:{leagues:[],events:[]}});return route.abort();}return route.fallback();
 });
 await page.goto('/?secao=tv',{waitUntil:'domcontentloaded'});
 const panel=page.locator('.borderos-panel');await expect(panel).toBeVisible();await expect(panel.locator('[role=status]')).not.toContainText(/Carregando|Consultando/);
 await panel.getByLabel('Campeonato',{exact:true}).selectOption('paulista-a2');
 await panel.getByText('Ver relatórios e fontes',{exact:true}).click();
 const card=panel.locator('.borderos-panel__card');await expect(card).toHaveCount(1);await expect(card).toContainText('Juventus-SP × Taubaté');
 const group=label=>card.locator('.borderos-panel__numbers > div').filter({has:page.getByText(label,{exact:true})});
 await expect(group('Ingressos vendidos')).toContainText('775');await expect(group('Público total')).toContainText('Não informado pela fonte');
 await expect(group('Renda bruta')).toContainText('23.620,00');await expect(group('Renda líquida')).toContainText('1.228,85');
 await expect(group('Capacidade do estádio')).toContainText('Não informado pela fonte');
 await expect(card).toContainText('Federação Paulista de Futebol');await expect(panel.locator('[data-metric=attendance]')).toContainText('Indisponível');
 const dir=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(dir,{recursive:true});
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:900});await card.scrollIntoViewIfNeeded();
  const bounds=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));expect(bounds.scroll).toBeLessThanOrEqual(bounds.client+1);
  await expect(card).toBeVisible();await expect(card.locator('.borderos-panel__numbers > div')).toHaveCount(7);
  for(const node of await card.locator('.borderos-panel__numbers dd').all()){const b=await node.boundingBox();expect(b.x).toBeGreaterThanOrEqual(0);expect(b.x+b.width).toBeLessThanOrEqual(width+1);}
  await page.screenshot({path:path.join(dir,`${info.project.name}-pr84-${width}.png`)});
 }
 expect(errors).toEqual([]);
});
