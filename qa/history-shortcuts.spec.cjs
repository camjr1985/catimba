'use strict';
// Published portal/app only. Browser execution is restricted to the isolated runner.
require('./remote-only.cjs')();
const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),f=require('./news-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765',WIDTHS=[180,240,320,390,1280];
const seed={version:2,participants:[{id:'carlinhos',name:'Carlinhos'},{id:'tiba',name:'Tiba'}],predictions:{'brasileirao:2026:cbf:371':{carlinhos:[0,0],tiba:[1,0]}},results:{},champions:{},tournamentChampions:{},lineups:{},teamLineups:{},legacy:{},updatedAt:'2026-12-01T10:00:00.000Z'};
async function install(page){
 const errors=[];page.on('pageerror',error=>errors.push(error.message));await f.install(page,{clearStorage:false});
 await page.addInitScript(value=>{localStorage.clear();localStorage.setItem('catimba:v2',JSON.stringify(value));localStorage.setItem('catimba:qa:history-shortcuts','untouched');},seed);
 await page.route('**/*',route=>{const request=route.request(),url=new URL(request.url());if(url.origin===ORIGIN||/\/news(?:-editorial)?-data\.json$/.test(url.pathname))return route.fallback();if(['fetch','xhr'].includes(request.resourceType())){if(url.pathname.endsWith('/scoreboard'))return route.fulfill({json:{leagues:[{slug:url.pathname.match(/\/soccer\/([^/]+)\//)?.[1]||'bra.1'}],events:[]}});return route.fulfill({status:503,json:{fixture:'external transport isolated for published control QA'}});}if(request.resourceType()==='image')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#ddd"/></svg>'});return route.abort('blockedbyclient');});
 await page.goto('?secao=picks',{waitUntil:'domcontentloaded'});await expect(page.locator('body')).toHaveAttribute('data-site-section','picks');await expect(page.locator('#games>article')).toHaveCount(10,{timeout:20000});return errors;
}
async function capture(locator,info,name,state){const directory=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(directory,{recursive:true});await locator.screenshot({path:path.join(directory,`${info.project.name}-published-${name}.png`),animations:'disabled'});await f.attach(info,'published-'+name,state);}
function contrast(a,b){const rgb=value=>{const numbers=value.match(/[\d.]+/g);if(!numbers||numbers.length<3)throw Error('Unsupported computed color: '+value);return numbers.slice(0,3).map(Number);};const lum=value=>rgb(value).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
async function noOverflow(page){
 const dimensions=await page.evaluate(()=>{
  const client=document.documentElement.clientWidth,scroll=document.documentElement.scrollWidth;
  const offenders=[...document.querySelectorAll('body *')].map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);if(!r.width||!r.height||r.right<=client+1&&r.left>=-1&&el.scrollWidth<=el.clientWidth+1)return null;let clippedBy='';for(let p=el.parentElement;p&&p!==document.body;p=p.parentElement){const ps=getComputedStyle(p),pr=p.getBoundingClientRect();if(['hidden','clip','auto','scroll'].includes(ps.overflowX)&&(r.right>pr.right+1||r.left<pr.left-1)){clippedBy=p.id||p.className||p.tagName;break;}}return{tag:el.tagName,id:el.id,className:typeof el.className==='string'?el.className:'',text:el.children.length?'':el.textContent.trim().slice(0,100),left:r.left,right:r.right,width:r.width,clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,minWidth:s.minWidth,fontSize:s.fontSize,display:s.display,whiteSpace:s.whiteSpace,overflowWrap:s.overflowWrap,overflowX:s.overflowX,clippedBy};}).filter(Boolean).filter(row=>!row.clippedBy).sort((a,b)=>b.right-a.right).slice(0,30);
  return{client,scroll,offenders};
 });
 await f.attach(test.info(),'document-overflow-'+dimensions.client,dimensions);
 if(dimensions.scroll>dimensions.client+1)console.log('CONTROL_OVERFLOW '+JSON.stringify(dimensions));
 expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client+1);return dimensions;
}
async function buttonPaint(button){return button.evaluate(el=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();let parent=el.parentElement,surrounding='rgb(255,255,255)';while(parent){const bg=getComputedStyle(parent).backgroundColor;if(bg!=='transparent'&&!/rgba\([^)]*,\s*0\s*\)$/.test(bg)){surrounding=bg;break;}parent=parent.parentElement;}return{text:el.textContent.trim(),color:s.color,background:s.backgroundColor,outline:s.outlineColor,outlineStyle:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),surrounding,width:r.width,height:r.height,focusVisible:el.matches(':focus-visible')};});}
test.beforeEach(async({browser},info)=>{
 const app=fs.readFileSync(path.join(process.env.CATIMBA_SOURCE_DIR,'app.js'),'utf8');expect(app).not.toContain('getSharedPicksHooks');
 await f.attach(info,'published-controls-environment',{sourceRef:process.env.CUX_SOURCE_REF,browser:info.project.name,version:browser.version(),platform:process.platform,entry:'real published index/portal/app; no online candidate or replacement script',transport:'news fixtures; other external APIs unavailable; external media placeholders'});
});
test('@controles histórico tem contraste/toque/foco; atalhos e filtros permanecem legíveis de180a1280',async({page},info)=>{
 const errors=await install(page),disclosure=page.locator('.central-navigation-disclosure');await disclosure.locator(':scope>summary').click();await expect(disclosure).toHaveJSProperty('open',true);
 const central=disclosure.locator('.central-navigation'),history=central.locator('button.prediction-history-link');await page.locator('#competition-area').selectOption('Brasil');await expect(page.locator('#competition-region')).toBeVisible();await page.locator('#competition-region').selectOption('nordeste');
 const before=await page.evaluate(()=>localStorage.getItem('catimba:v2'));
 for(const width of WIDTHS){
  await page.setViewportSize({width,height:900});await history.scrollIntoViewIfNeeded();
  const normal=await buttonPaint(history);expect(normal.text).toBe('Ver palpites guardados');expect(normal.height).toBeGreaterThanOrEqual(44);expect(contrast(normal.color,normal.background)).toBeGreaterThanOrEqual(4.5);
  await history.hover();const hover=await buttonPaint(history);expect(contrast(hover.color,hover.background)).toBeGreaterThanOrEqual(4.5);
  await history.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');await expect(history).toBeFocused();const focused=await buttonPaint(history);expect(focused.focusVisible).toBe(true);expect(focused.outlineStyle).toBe('solid');expect(focused.outlineWidth).toBeGreaterThanOrEqual(3);expect(contrast(focused.outline,focused.surrounding)).toBeGreaterThanOrEqual(3);
  const state=await central.evaluate(el=>{
   const filters=el.querySelector('.filters'),shortcuts=el.querySelector('.prediction-shortcuts'),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   const controls=['competition-area','competition-region'].map(id=>{const select=el.querySelector('#'+id),s=getComputedStyle(select),r=select.getBoundingClientRect(),text=select.selectedOptions[0].textContent.trim();ctx.font=`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;return{id,text,width:r.width,left:r.left,right:r.right,height:r.height,fontSize:parseFloat(s.fontSize),usefulWidth:select.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),textWidth:ctx.measureText(text).width,firstWordWidth:ctx.measureText(text.split(/\s+/)[0]).width};});
   const buttons=[...shortcuts.querySelectorAll('button')].map(button=>{const s=getComputedStyle(button),r=button.getBoundingClientRect(),words=[];const walker=document.createTreeWalker(button,NodeFilter.SHOW_TEXT);let node;while(node=walker.nextNode())for(const match of node.textContent.matchAll(/[\p{L}\p{N}]+/gu)){const range=document.createRange();range.setStart(node,match.index);range.setEnd(node,match.index+match[0].length);const lines=new Set([...range.getClientRects()].filter(rect=>rect.width>0).map(rect=>Math.round(rect.top)));words.push({word:match[0],lines:lines.size});}return{text:button.textContent.trim(),height:r.height,width:r.width,client:button.clientWidth,scroll:button.scrollWidth,fontSize:parseFloat(s.fontSize),words};});
   const guest=document.getElementById('guest-name'),gr=guest.getBoundingClientRect(),gs=getComputedStyle(guest);
   return{filtersDisplay:getComputedStyle(filters).display,filterColumns:getComputedStyle(filters).gridTemplateColumns,shortcutColumns:getComputedStyle(shortcuts).gridTemplateColumns,controls,buttons,guest:{left:gr.left,right:gr.right,width:gr.width,height:gr.height,fontSize:parseFloat(gs.fontSize),visible:gr.width>0&&gr.height>0,formHidden:document.getElementById('guest-form').hidden}};
  });
  if(width<=260){expect(state.filtersDisplay).toBe('grid');expect(state.filterColumns.trim().split(/\s+/)).toHaveLength(1);expect(state.shortcutColumns.trim().split(/\s+/)).toHaveLength(1);}
  expect(state.guest.visible).toBe(true);expect(state.guest.formHidden).toBe(false);expect(state.guest.left).toBeGreaterThanOrEqual(-1);expect(state.guest.right).toBeLessThanOrEqual(width+1);if(width<=260){expect(state.guest.fontSize).toBeGreaterThanOrEqual(16);expect(state.guest.height).toBeGreaterThanOrEqual(44);}
  for(const control of state.controls){expect(control.height).toBeGreaterThanOrEqual(44);expect(control.fontSize).toBeGreaterThanOrEqual(16);expect(control.left).toBeGreaterThanOrEqual(-1);expect(control.right).toBeLessThanOrEqual(width+1);expect(control.usefulWidth,control.id+' readable selected value').toBeGreaterThanOrEqual(control.textWidth-1);}
  expect(state.buttons).toHaveLength(3);for(const button of state.buttons){expect(button.height).toBeGreaterThanOrEqual(44);expect(button.scroll).toBeLessThanOrEqual(button.client+1);for(const word of button.words)expect(word.lines,button.text+' / '+word.word+' must not wrap letter by letter').toBe(1);}
  await capture(central,info,`history-controls-${width}`,{normal,hover,focused,...state,document:await noOverflow(page)});
  await capture(page.locator('#guest-form'),info,`guest-form-${width}`,state.guest);
 }
 await history.click();await expect(page.locator('#prediction-history-details')).toHaveJSProperty('open',true);await expect(page.locator('#saved-history-title')).toBeVisible();await expect(page.locator('body')).toHaveAttribute('data-site-section','picks');
 expect(await page.evaluate(()=>localStorage.getItem('catimba:v2'))).toBe(before);expect(await page.evaluate(()=>localStorage.getItem('catimba:qa:history-shortcuts'))).toBe('untouched');expect(errors).toEqual([]);
});
test('@controles nome e placares ficam associados no desktop; link da fonte não cola no aviso',async({page},info)=>{
 const errors=await install(page),card=page.locator('#games>article').first();await expect(card.locator('[data-official-match]>a')).toBeVisible({timeout:20000});
 const goals=card.locator('.score-row').first().locator('.score-inputs input');
 for(const width of [180,390,1280]){
  await page.setViewportSize({width,height:900});
  for(const pair of [['0','0'],['99','12']]){
   await goals.nth(0).fill(pair[0]);await goals.nth(1).fill(pair[1]);await goals.nth(1).press('Tab');await expect(goals.nth(0)).toHaveValue(pair[0]);await expect(goals.nth(1)).toHaveValue(pair[1]);
   await card.scrollIntoViewIfNeeded();
   const state=await card.evaluate(el=>{
    const row=el.querySelector('.score-row'),name=row.querySelector(':scope>span:first-child'),scores=row.querySelector('.score-inputs'),versus=scores.querySelector(':scope>span'),notice=el.querySelector('[data-official-match]'),link=notice.querySelector(':scope>a'),strong=notice.querySelector(':scope>strong'),title=el.querySelector('h3'),range=document.createRange(),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};range.selectNodeContents(title);const glyphRange=document.createRange();glyphRange.selectNodeContents(versus);const vs=getComputedStyle(versus);let ancestor=versus,background='rgb(255,255,255)';while(ancestor){const bg=getComputedStyle(ancestor).backgroundColor;if(bg!=='transparent'&&!/rgba\([^)]*,\s*0\s*\)$/.test(bg)){background=bg;break;}ancestor=ancestor.parentElement;}
    const fields=[...scores.querySelectorAll('input')].map(input=>{const s=getComputedStyle(input);ctx.font=`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;return{...rect(input),value:input.value,fontSize:parseFloat(s.fontSize),usefulWidth:input.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),textWidth:ctx.measureText(input.value).width};});
    return{title:{fontSize:parseFloat(getComputedStyle(title).fontSize),card:rect(el),fragments:[...range.getClientRects()].filter(r=>r.width>0).map(r=>({left:r.left,right:r.right}))},row:{display:getComputedStyle(row).display,wrap:getComputedStyle(row).flexWrap,name:rect(name),scores:rect(scores)},fields,versus:{...rect(versus),text:versus.textContent.trim(),visibility:vs.visibility,fontSize:parseFloat(vs.fontSize),color:vs.color,background,glyph:rect(glyphRange)},source:{margin:parseFloat(getComputedStyle(link).marginInlineStart),link:rect(link),notice:rect(notice),strong:rect(strong)}};
   });
   expect(state.title.fontSize).toBeGreaterThanOrEqual(16);for(const fragment of state.title.fragments){expect(fragment.left).toBeGreaterThanOrEqual(state.title.card.x-1);expect(fragment.right).toBeLessThanOrEqual(state.title.card.right+1);}
   expect(state.fields).toHaveLength(2);expect(state.fields.map(field=>field.value)).toEqual(pair);
   for(const field of state.fields){expect(field.width).toBeGreaterThanOrEqual(44);expect(field.height).toBeGreaterThanOrEqual(44);expect(field.fontSize).toBeGreaterThanOrEqual(16);expect(field.usefulWidth).toBeGreaterThanOrEqual(field.textWidth+1);expect(field.x).toBeGreaterThanOrEqual(state.title.card.x-1);expect(field.right).toBeLessThanOrEqual(state.title.card.right+1);}
   expect(state.versus.text).toBe('×');expect(state.versus.visibility).toBe('visible');expect(state.versus.fontSize).toBeGreaterThanOrEqual(14);expect(contrast(state.versus.color,state.versus.background)).toBeGreaterThanOrEqual(4.5);expect(state.versus.glyph.width).toBeGreaterThan(0);expect(state.versus.glyph.height).toBeGreaterThan(0);expect(state.versus.glyph.x).toBeGreaterThanOrEqual(state.versus.x-1);expect(state.versus.glyph.right).toBeLessThanOrEqual(state.versus.right+1);expect(state.versus.glyph.y).toBeGreaterThanOrEqual(state.versus.y-1);expect(state.versus.glyph.bottom).toBeLessThanOrEqual(state.versus.bottom+1);expect(state.fields[0].right+2).toBeLessThanOrEqual(state.versus.x);expect(state.versus.right+2).toBeLessThanOrEqual(state.fields[1].x);
   if(width===1280){expect(state.row.display).toBe('grid');const gap=state.row.scores.x-state.row.name.right;expect(gap).toBeGreaterThanOrEqual(16);expect(gap).toBeLessThanOrEqual(32);expect(state.row.scores.right-state.row.name.x).toBeLessThan(560);}else{expect(state.row.display).toBe('flex');expect(state.row.wrap).toBe('wrap');expect(state.row.scores.y).toBeGreaterThanOrEqual(state.row.name.bottom-1);}
   expect(state.source.margin).toBeGreaterThanOrEqual(6);expect(state.source.link.right).toBeLessThanOrEqual(state.source.notice.right+1);if(Math.abs(state.source.link.y-state.source.strong.y)<4)expect(state.source.link.x-state.source.strong.right).toBeGreaterThanOrEqual(6);
   await capture(card,info,`score-association-${width}-${pair.join('-')}`,{...state,document:await noOverflow(page)});
  }
 }
 expect(errors).toEqual([]);
});
