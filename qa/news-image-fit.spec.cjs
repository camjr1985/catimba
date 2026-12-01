'use strict';
// SVGs below are synthetic QA fixtures. No production photo or asset is changed.
require('./remote-only.cjs')();
const {test,expect}=require('@playwright/test');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const f=require('./news-fixtures.cjs');
const ORIGIN='http://127.0.0.1:8765',IMAGE_HOST='s2-ge.glbimg.com',IMAGE_PATH='/catimba-qa-images/';
const WIDTHS=[240,320,390,768,1280];
const RATIOS={portrait:[600,900],square:[600,600],wide:[1800,600],landscape:[1600,900]};
const MARKERS=[
 {name:'TOPO',x:.8,y:.04,rgb:[232,40,50]}, {name:'BASE',x:.8,y:.96,rgb:[30,80,230]},
 {name:'top-left',x:.05,y:.05,rgb:[255,0,180]}, {name:'top-right',x:.95,y:.05,rgb:[0,200,70]},
 {name:'bottom-left',x:.05,y:.95,rgb:[255,140,0]}, {name:'bottom-right',x:.95,y:.95,rgb:[0,190,230]},
 {name:'complete-head-center',x:.5,y:.22,rgb:[255,209,157]}
];
function svg(kind){
 const[w,h]=RATIOS[kind],r=Math.min(w,h)*.08,cx=w/2,cy=h*.22,font=Math.min(w,h)*.06;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
 <rect width="${w}" height="${h}" fill="#e9edf0"/><rect width="${w}" height="${h*.1}" fill="rgb(232,40,50)"/>
 <rect y="${h*.9}" width="${w}" height="${h*.1}" fill="rgb(30,80,230)"/>
 <rect width="${w*.1}" height="${h*.1}" fill="rgb(255,0,180)"/><rect x="${w*.9}" width="${w*.1}" height="${h*.1}" fill="rgb(0,200,70)"/>
 <rect y="${h*.9}" width="${w*.1}" height="${h*.1}" fill="rgb(255,140,0)"/><rect x="${w*.9}" y="${h*.9}" width="${w*.1}" height="${h*.1}" fill="rgb(0,190,230)"/>
 <text x="${w*.18}" y="${h*.08}" font-family="Arial,sans-serif" font-size="${font}" font-weight="700" fill="white">TOPO · ${kind}</text>
 <text x="${w*.18}" y="${h*.98}" font-family="Arial,sans-serif" font-size="${font}" font-weight="700" fill="white">BASE · ${w}×${h}</text>
 <path d="M ${cx-r*1.1} ${cy+r*1.1} L ${cx+r*1.1} ${cy+r*1.1} L ${cx+r*1.5} ${h*.82} L ${cx-r*1.5} ${h*.82} Z" fill="#1c2738"/>
 <circle cx="${cx}" cy="${cy}" r="${r}" fill="rgb(255,209,157)"/>
 <path d="M ${cx-r} ${cy-r*.2} A ${r} ${r} 0 0 1 ${cx+r} ${cy-r*.2} Q ${cx} ${cy-r*.8} ${cx-r} ${cy-r*.2}" fill="#253342"/>
 <text x="${cx}" y="${h*.62}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${font}" fill="white">QA</text></svg>`;
}
function fixture(){
 const base=f.payload(),kinds=['portrait','square','wide','landscape','portrait','square','wide','landscape','broken'];
 base.items=kinds.map((kind,index)=>{const url=`https://ge.globo.com/futebol/times/flamengo/noticia/2026/12/01/qa-foto-${kind}-${index}.ghtml`;return{
  id:url,url,title:`Flamengo: QA ${kind==='broken'?'foto indisponível':kind} ${index+1}`,sourceId:'ge',
  publishedAt:new Date(Date.now()-index*1000).toISOString(),topic:'futebol',region:'brasil',clubIds:['flamengo'],
  sourceBrief:'Chamada sintética para avaliar imagem integral, sem representar reportagem real.',author:'QA sintético',
  imageUrl:`https://${IMAGE_HOST}${IMAGE_PATH}${kind}.svg`,imageCredit:`QA sintética · ${kind} · imagem integral sem foto real`
 };});base.maxItems=1800;return base;
}
async function install(page){
 const feed=fixture(),requests=[],blocked=[],errors=[];page.on('pageerror',error=>errors.push(error.message));
 await f.install(page,{local:feed,remote:feed});
 await page.context().route('**/*',route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.hostname===IMAGE_HOST&&url.pathname.startsWith(IMAGE_PATH)){
   const kind=url.pathname.slice(IMAGE_PATH.length).replace(/\.svg$/,'');requests.push({kind,url:url.href});
   return kind==='broken'?route.fulfill({status:404,contentType:'text/plain',body:'Synthetic image failure'}):Object.hasOwn(RATIOS,kind)?route.fulfill({contentType:'image/svg+xml',body:svg(kind)}):route.abort('blockedbyclient');
  }
  if(url.origin===ORIGIN)return route.fallback();
  blocked.push({url:url.href,resource:request.resourceType()});return route.abort('blockedbyclient');
 });
 return{feed,requests,blocked,errors};
}
const card=(page,item)=>page.locator(`.news-card[data-news-id="${item.id}"]`);
async function home(page,run,query='?secao=news'){
 await page.goto('/'+query,{waitUntil:'domcontentloaded'});await expect(f.headline(page,run.feed.items[0].title)).toBeVisible();
 await expect(page.locator('.news-room')).toHaveAttribute('aria-busy','false');
}
async function allCards(page){const more=page.getByRole('button',{name:'Ver mais notícias',exact:true});if(await more.isVisible())await more.click();await expect(page.locator('.news-card')).toHaveCount(9);}
async function noOverflow(page){const value=await page.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));expect(value.scroll).toBeLessThanOrEqual(value.client+1);return value;}
async function imageGeometry(image,{scroll=true}={}){
 if(scroll)await image.scrollIntoViewIfNeeded();await expect.poll(()=>image.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
 return image.evaluate(el=>{
  const s=getComputedStyle(el),b=el.getBoundingClientRect(),num=value=>parseFloat(value)||0,rect=r=>({x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height});
  const left=num(s.borderLeftWidth)+num(s.paddingLeft),top=num(s.borderTopWidth)+num(s.paddingTop),width=b.width-left-num(s.borderRightWidth)-num(s.paddingRight),height=b.height-top-num(s.borderBottomWidth)-num(s.paddingBottom);
  const scale=s.objectFit==='cover'?Math.max(width/el.naturalWidth,height/el.naturalHeight):Math.min(width/el.naturalWidth,height/el.naturalHeight);
  const paintedWidth=el.naturalWidth*scale,paintedHeight=el.naturalHeight*scale,position=s.objectPosition.split(/\s+/),offset=(value,space)=>value?.endsWith('%')?num(value)/100*space:num(value);
  const paint={x:b.x+left+offset(position[0],width-paintedWidth),y:b.y+top+offset(position[1]||position[0],height-paintedHeight),width:paintedWidth,height:paintedHeight};paint.right=paint.x+paint.width;paint.bottom=paint.y+paint.height;
  // CSS Overflow 3, §2 and §3.3: DOM ancestry alone is not the clipping
  // chain. Root/BODY overflow can propagate to the viewport, and a fixed
  // scene escapes ordinary ancestors only when its CB is proven viewport.
  // https://www.w3.org/TR/css-overflow-3/#overflow-propagation
  const describe=node=>{const style=getComputedStyle(node);return{tag:node.tagName,id:node.id,className:typeof node.className==='string'?node.className:'',rect:rect(node.getBoundingClientRect()),position:style.position,display:style.display,overflowX:style.overflowX,overflowY:style.overflowY,contain:style.contain,transform:style.transform,translate:style.translate,rotate:style.rotate,scale:style.scale,perspective:style.perspective,filter:style.filter,backdropFilter:style.backdropFilter||'none',willChange:style.willChange,contentVisibility:style.contentVisibility||'visible',containerType:style.containerType||'normal'};};
  const root=document.documentElement,body=document.body,rootStyle=describe(root),bodyStyle=body?describe(body):null;
  const bodyPropagates=root.tagName==='HTML'&&rootStyle.display!=='none'&&rootStyle.overflowX==='visible'&&rootStyle.overflowY==='visible'&&body?.parentElement===root&&bodyStyle?.display!=='none'&&rootStyle.contain==='none'&&bodyStyle.contain==='none';
  const viewport={x:0,y:0,right:innerWidth,bottom:innerHeight,width:innerWidth,height:innerHeight,clientWidth:root.clientWidth,clientHeight:root.clientHeight,visual:globalThis.visualViewport?{width:visualViewport.width,height:visualViewport.height,offsetLeft:visualViewport.offsetLeft,offsetTop:visualViewport.offsetTop}:null};
  const viewportOverflow={source:bodyPropagates?'BODY':'HTML',overflowX:(bodyPropagates?bodyStyle:rootStyle).overflowX,overflowY:(bodyPropagates?bodyStyle:rootStyle).overflowY};
  let fixed=null;for(let node=el;node;node=node.parentElement)if(getComputedStyle(node).position==='fixed'){fixed=node;break;}
  const blockers=[];
  if(fixed)for(let parent=fixed.parentElement;parent;parent=parent.parentElement){const d=describe(parent),reasons=[];
   for(const name of ['transform','translate','rotate','scale','perspective','filter','backdropFilter'])if(d[name]&&d[name]!=='none')reasons.push(name);
   if(/(?:^|\s)(?:layout|paint|strict|content)(?:\s|$)/.test(d.contain))reasons.push('contain');
   if(/(?:^|,|\s)(?:transform|translate|rotate|scale|perspective|filter|backdrop-filter|contain)(?:,|\s|$)/.test(d.willChange))reasons.push('will-change');
   if(d.contentVisibility!=='visible')reasons.push('content-visibility');if(d.containerType!=='normal')reasons.push('container-type');
   if(reasons.length)blockers.push({...d,reasons});
  }
  const fixedViewport=Boolean(fixed)&&blockers.length===0,fixedContainingBlock=fixed?{scene:describe(fixed),provenViewport:fixedViewport,blockers,mode:fixedViewport?'viewport':'conservative-ancestor-checks'}:null;
  const clips=[],ancestors=[];let verticalScroll=false,outsideFixedChain=fixedViewport&&fixed===el;
  for(let parent=el.parentElement;parent;parent=parent.parentElement){const ps=getComputedStyle(parent),d=describe(parent),r=parent.getBoundingClientRect();
   if(outsideFixedChain){ancestors.push({...d,clipBasis:'outside-viewport-fixed-containing-block-chain'});continue;}
   if(parent===root||parent===body&&bodyPropagates){ancestors.push({...d,clipBasis:'overflow-propagated-to-viewport'});if(parent===fixed)outsideFixedChain=fixedViewport;continue;}
   ancestors.push({...d,clipBasis:'local-padding-box'});if(['auto','scroll'].includes(ps.overflowY)&&parent.scrollHeight>parent.clientHeight+1)verticalScroll=true;
   const box={x:r.left+parent.clientLeft,y:r.top+parent.clientTop,right:r.left+parent.clientLeft+parent.clientWidth,bottom:r.top+parent.clientTop+parent.clientHeight,width:parent.clientWidth,height:parent.clientHeight};
   if(['hidden','clip','auto','scroll'].includes(ps.overflowX)&&(paint.x<box.x-1||paint.right>box.right+1))clips.push({axis:'x',tag:parent.tagName,id:parent.id,className:parent.className,rect:box});
   if(!verticalScroll&&['hidden','clip'].includes(ps.overflowY)&&(paint.y<box.y-1||paint.bottom>box.bottom+1))clips.push({axis:'y',tag:parent.tagName,id:parent.id,className:parent.className,rect:box});
   if(parent===fixed)outsideFixedChain=fixedViewport;
  }
  // A fixed image scene must fit the actual viewport even when BODY's used
  // overflow is visible after propagation. Never substitute BODY's 62px box.
  if(fixed){for(const axis of ['x','y'])if(axis==='x'?(paint.x<viewport.x-1||paint.right>viewport.right+1):!verticalScroll&&(paint.y<viewport.y-1||paint.bottom>viewport.bottom+1))clips.push({axis,tag:'VIEWPORT',id:'',className:'',rect:viewport});}
  const figure=el.closest('figure'),article=el.closest('.news-card');
  return{src:el.currentSrc||el.src,naturalWidth:el.naturalWidth,naturalHeight:el.naturalHeight,objectFit:s.objectFit,objectPosition:s.objectPosition,aspectRatio:s.aspectRatio,maxHeight:s.maxHeight,
   box:rect(b),content:{x:b.x+left,y:b.y+top,width,height,right:b.x+left+width,bottom:b.y+top+height},paint,clips,ancestors,rootStyle,bodyStyle,bodyPropagates,viewport,viewportOverflow,fixedContainingBlock,viewportVerticalScrollExempt:Boolean(fixed)&&verticalScroll,figure:figure?rect(figure.getBoundingClientRect()):null,
   lead:article?.classList.contains('news-card--lead')||false,featured:article?.classList.contains('news-card--featured')||false};
 });
}
function assertGeometry(g,{cap=false}={}){
 expect(g.objectFit).toBe('contain');expect(g.naturalWidth).toBeGreaterThan(0);expect(g.naturalHeight).toBeGreaterThan(0);
 expect(g.paint.x).toBeGreaterThanOrEqual(g.content.x-1);expect(g.paint.y).toBeGreaterThanOrEqual(g.content.y-1);expect(g.paint.right).toBeLessThanOrEqual(g.content.right+1);expect(g.paint.bottom).toBeLessThanOrEqual(g.content.bottom+1);
 expect(Math.abs(g.paint.width/g.naturalWidth-g.paint.height/g.naturalHeight)).toBeLessThan(.001);expect(g.clips).toEqual([]);
 if(g.figure){expect(g.paint.x).toBeGreaterThanOrEqual(g.figure.x-1);expect(g.paint.right).toBeLessThanOrEqual(g.figure.right+1);expect(g.paint.y).toBeGreaterThanOrEqual(g.figure.y-1);expect(g.paint.bottom).toBeLessThanOrEqual(g.figure.bottom+1);}
 if(cap){const expected=g.lead?300:145;expect(parseFloat(g.maxHeight)).toBe(expected);expect(g.box.height).toBeLessThanOrEqual(expected+1);expect(g.aspectRatio.replace(/\s/g,'')).toBe('16/9');}
}
// Minimal decoder for the native RGB/RGBA 8-bit PNG screenshots. No image is edited.
function pngPixel(buffer){
 expect(buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))).toBe(true);
 let width,height,channels,bitDepth,interlace;const chunks=[];
 for(let offset=8;offset<buffer.length;){const length=buffer.readUInt32BE(offset),type=buffer.toString('ascii',offset+4,offset+8),data=buffer.subarray(offset+8,offset+8+length);if(type==='IHDR'){width=data.readUInt32BE(0);height=data.readUInt32BE(4);bitDepth=data[8];channels=data[9]===6?4:data[9]===2?3:0;interlace=data[12];}if(type==='IDAT')chunks.push(data);offset+=length+12;}
 expect(bitDepth).toBe(8);expect(channels).toBeGreaterThan(0);expect(interlace).toBe(0);
 const raw=zlib.inflateSync(Buffer.concat(chunks)),stride=width*channels,pixels=Buffer.alloc(height*stride);let input=0;
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){const filter=raw[input++];expect(filter).toBeLessThanOrEqual(4);for(let x=0;x<stride;x++){const left=x>=channels?pixels[y*stride+x-channels]:0,up=y?pixels[(y-1)*stride+x]:0,diagonal=y&&x>=channels?pixels[(y-1)*stride+x-channels]:0;pixels[y*stride+x]=(raw[input++]+(filter===0?0:filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,diagonal)))&255;}}
 const at=Math.floor(height/2)*stride+Math.floor(width/2)*channels;return[...pixels.subarray(at,at+3)];
}
async function realClipNegative(page,info){
 // QA-only DOM: a local clipping box inside a viewport-fixed host. This must
 // still be detected after correcting the BODY/viewport false positive.
 await page.evaluate(src=>{const host=document.createElement('div');host.id='qa-real-image-clip-host';host.style.cssText='position:fixed;left:8px;top:8px;width:120px;height:180px;padding:0;border:0;z-index:1000000;background:rgb(11,22,33)';const clip=document.createElement('div');clip.id='qa-real-image-clip';clip.style.cssText='width:100px;height:50px;overflow:hidden;padding:0;border:0';const img=document.createElement('img');img.id='qa-real-image-clip-photo';img.src=src;img.alt='Synthetic negative clipping probe';img.style.cssText='display:block;width:100px;height:150px;max-width:none;max-height:none;object-fit:contain;object-position:50% 50%';clip.append(img);host.append(clip);document.body.append(host);},`https://${IMAGE_HOST}${IMAGE_PATH}portrait.svg`);
 try{
  const image=page.locator('#qa-real-image-clip-photo'),clipped=await imageGeometry(image,{scroll:false});
  expect(clipped.fixedContainingBlock.provenViewport).toBe(true);expect(clipped.clips.some(row=>row.id==='qa-real-image-clip'&&row.axis==='y')).toBe(true);
  const marker=MARKERS.find(row=>row.name==='BASE'),point=g=>({x:g.paint.x+g.paint.width*marker.x,y:g.paint.y+g.paint.height*marker.y});
  const before=point(clipped),hiddenPixel=pngPixel(await page.screenshot({clip:{x:before.x-1,y:before.y-1,width:3,height:3},type:'png',animations:'disabled'}));
  for(let i=0;i<3;i++)expect(Math.abs(hiddenPixel[i]-[11,22,33][i]),'Real clip hides BASE behind host background').toBeLessThanOrEqual(8);
  await page.locator('#qa-real-image-clip').evaluate(el=>{el.style.overflow='visible';});
  const unclipped=await imageGeometry(image,{scroll:false});expect(unclipped.clips).toEqual([]);const after=point(unclipped),visiblePixel=pngPixel(await page.screenshot({clip:{x:after.x-1,y:after.y-1,width:3,height:3},type:'png',animations:'disabled'}));
  for(let i=0;i<3;i++)expect(Math.abs(visiblePixel[i]-marker.rgb[i]),'Removing only the QA clip restores BASE paint').toBeLessThanOrEqual(24);
  await f.attach(info,'negative-real-local-image-clip',{clipped,unclipped,hiddenPixel,visiblePixel,scope:'Only this temporary QA fixture is changed; production DOM/styles are untouched.'});
 }finally{await page.locator('#qa-real-image-clip-host').evaluate(el=>el.remove());}
}
async function pointOnScreen(image,marker){
 return image.evaluate((el,marker)=>{
  const point=()=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el),num=value=>parseFloat(value)||0,left=num(s.borderLeftWidth)+num(s.paddingLeft),top=num(s.borderTopWidth)+num(s.paddingTop),w=r.width-left-num(s.borderRightWidth)-num(s.paddingRight),h=r.height-top-num(s.borderBottomWidth)-num(s.paddingBottom),scale=Math.min(w/el.naturalWidth,h/el.naturalHeight),pw=el.naturalWidth*scale,ph=el.naturalHeight*scale,pos=s.objectPosition.split(/\s+/),offset=(v,space)=>v?.endsWith('%')?num(v)/100*space:num(v);return{x:r.x+left+offset(pos[0],w-pw)+pw*marker.x,y:r.y+top+offset(pos[1]||pos[0],h-ph)+ph*marker.y};};
  for(let parent=el.parentElement;parent;parent=parent.parentElement){const ps=getComputedStyle(parent);if(['auto','scroll'].includes(ps.overflowY)&&parent.scrollHeight>parent.clientHeight+1){const p=point(),r=parent.getBoundingClientRect();parent.scrollTop+=p.y-(r.top+parent.clientHeight/2);}if(parent.tagName==='DIALOG')break;}
  if(!el.closest('dialog')){const p=point();window.scrollBy(0,p.y-innerHeight/2);}
  return point();
 },marker);
}
async function pixelProof(page,image){
 const samples=[];
 for(const marker of MARKERS){await pointOnScreen(image,marker);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const point=await pointOnScreen(image,marker),viewport=page.viewportSize();
  expect(point.x).toBeGreaterThan(2);expect(point.y).toBeGreaterThan(2);expect(point.x).toBeLessThan(viewport.width-2);expect(point.y).toBeLessThan(viewport.height-2);
  const pixel=pngPixel(await page.screenshot({clip:{x:point.x-1,y:point.y-1,width:3,height:3},type:'png',animations:'disabled'}));
  for(let i=0;i<3;i++)expect(Math.abs(pixel[i]-marker.rgb[i]),marker.name+' painted RGB').toBeLessThanOrEqual(24);samples.push({marker:marker.name,point,expected:marker.rgb,observed:pixel});
 }return samples;
}
async function capture(page,info,label,figure,{viewport=false}={}){
 const directory=path.join(process.env.CUX_ARTIFACTS_DIR,'visuals');fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,`${info.project.name}-news-image-${label}.png`);
 if(viewport)await page.screenshot({path:file,animations:'disabled'});else{await figure.scrollIntoViewIfNeeded();await figure.screenshot({path:file,animations:'disabled'});}await info.attach(label,{path:file,contentType:'image/png'});
}
test.beforeEach(async({browser},info)=>{await f.attach(info,'news-image-environment',{sourceRef:process.env.CUX_SOURCE_REF,browser:info.project.name,version:browser.version(),platform:process.platform,fixtures:RATIOS,paintProof:'Native screenshot RGB samples at top, base, four corners and full head; computed content/paint/ancestor geometry.',limits:'Synthetic SVGs only; does not prove that the source publisher supplied an uncropped original photo. No real Auth, SDK or external service.'});});

test('capas e cards preservam foto inteira em quatro proporções e cinco larguras, mantendo molduras',async({page},info)=>{
 const run=await install(page);await home(page,run);await allCards(page);const measurements=[];
 for(const width of WIDTHS){await page.setViewportSize({width,height:900});const images=page.locator('.news-card .news-picture img'),seen=new Set();
  for(let i=0;i<await images.count();i++){const image=images.nth(i),src=await image.getAttribute('src');if(src.includes('broken')||!await image.isVisible())continue;const g=await imageGeometry(image);assertGeometry(g,{cap:true});const kind=new URL(g.src).pathname.split('/').pop().replace('.svg','');seen.add(kind);measurements.push({width,kind,...g});}
  expect([...seen].sort()).toEqual(Object.keys(RATIOS).sort());
  const lead=page.locator('.news-card--lead .news-picture img');const proof=await pixelProof(page,lead);await f.attach(info,'lead-portrait-paint-'+width,{width,proof,document:await noOverflow(page)});await capture(page,info,'lead-portrait-'+width,lead.locator('..'));
  if(width===1280)for(const kind of ['square','wide','landscape']){const image=page.locator(`.news-picture img[src$="/${kind}.svg"]:visible`).first();const proof=await pixelProof(page,image);await f.attach(info,kind+'-paint-1280',{proof});await capture(page,info,kind+'-1280',image.locator('..'));}
 }expect(run.errors).toEqual([]);await f.attach(info,'card-image-measurements',{measurements,requests:run.requests,blocked:run.blocked});
});

test('Ler notícia abre portrait e wide integrais com crédito e retorna aos filtros, foco e posição',async({page},info)=>{
 const run=await install(page);await home(page,run,'?secao=news&clube=flamengo&busca=QA');
 for(const width of [320,390,1280]){await page.setViewportSize({width,height:900});for(const index of [0,2]){const item=run.feed.items[index],trigger=card(page,item).getByRole('link',{name:'Ler notícia',exact:true});await trigger.scrollIntoViewIfNeeded();const context={url:page.url(),scroll:await page.evaluate(()=>scrollY)};await trigger.click();const reader=page.locator('.news-reader--page');await expect(reader).toBeVisible();await expect(reader.locator('h2')).toHaveText(item.title);await expect(reader.locator('figcaption')).toHaveText(item.imageCredit);await expect(reader.locator('.news-reader-source')).toHaveAttribute('href',item.url);const image=reader.locator('figure img'),g=await imageGeometry(image);assertGeometry(g);const proof=await pixelProof(page,image);await f.attach(info,`reader-${index}-${width}`,{geometry:g,proof,context,document:await noOverflow(page)});
   if(index===0){await pointOnScreen(image,MARKERS[0]);await capture(page,info,'reader-portrait-top-'+width,reader,{viewport:true});await pointOnScreen(image,MARKERS[1]);await capture(page,info,'reader-portrait-base-'+width,reader,{viewport:true});}else if(width===1280)await capture(page,info,'reader-wide-1280',image.locator('..'));
   await reader.getByRole('button',{name:'Voltar às notícias',exact:true}).click();await expect(reader).toHaveCount(0);expect(page.url()).toBe(context.url);await expect(page.getByRole('searchbox',{name:'Buscar notícia',exact:true})).toHaveValue('QA');await expect(trigger).toBeFocused();expect(Math.abs(await page.evaluate(()=>scrollY)-context.scroll)).toBeLessThanOrEqual(4);
  }}expect(run.errors).toEqual([]);
});

test('transmissão real preserva a foto e erro de imagem mantém fallback, título e fonte utilizáveis',async({page},info)=>{
 const run=await install(page);await page.setViewportSize({width:1920,height:1080});await home(page,run,'?secao=news&producao=1');await allCards(page);
 await card(page,run.feed.items[0]).getByRole('button',{name:'Transmitir notícia',exact:true}).click();await expect(page.locator('body')).toHaveClass(/broadcast-scene-news/);const stage=page.locator('.broadcast-news');await expect(stage).toBeVisible();await page.getByRole('button',{name:'Ocultar controles',exact:true}).click();
 await realClipNegative(page,info);
 for(const[width,height]of[[1920,1080],[1280,720]]){await page.setViewportSize({width,height});const image=stage.locator('.broadcast-news__image'),g=await imageGeometry(image);assertGeometry(g);await expect(stage.locator('.broadcast-news__credit')).toHaveText(run.feed.items[0].imageCredit);const proof=await pixelProof(page,image);await f.attach(info,'broadcast-'+width,{geometry:g,proof,document:await noOverflow(page)});await capture(page,info,'broadcast-portrait-'+width,stage.locator('figure'));}
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Voltar ao site',exact:true}).click();await expect(page.locator('body')).not.toHaveClass(/is-broadcast/);await page.getByRole('searchbox',{name:'Buscar notícia',exact:true}).fill('foto indisponível');
 const item=run.feed.items[8],failed=card(page,item);await expect(failed.locator('.news-image-fallback')).toBeVisible();await expect(failed.locator('img')).toBeHidden();await expect(failed.locator('.news-headline')).toHaveText(item.title);
 for(const width of [320,1280]){await page.setViewportSize({width,height:900});await failed.getByRole('link',{name:'Ler notícia',exact:true}).click();const reader=page.locator('.news-reader--page');await expect(reader.locator('.news-reader-image-fallback')).toBeVisible();await expect(reader.locator('h2')).toHaveText(item.title);await expect(reader.locator('.news-reader-source')).toHaveAttribute('href',item.url);await expect(reader.locator('figure img')).toBeHidden();await noOverflow(page);await capture(page,info,'reader-failed-'+width,reader,{viewport:true});await reader.getByRole('button',{name:'Voltar às notícias',exact:true}).click();await expect(reader).toHaveCount(0);}
 await failed.getByRole('button',{name:'Transmitir notícia',exact:true}).click();await expect(stage).toBeVisible();await expect(stage.locator('.broadcast-news__image-fallback')).toBeVisible();await expect(stage.locator('.broadcast-news__title')).toHaveText(item.title);await expect(stage.locator('.broadcast-news__source')).toHaveAttribute('href',item.url);await expect(stage.locator('.broadcast-news__image')).toBeHidden();await noOverflow(page);await capture(page,info,'broadcast-failed-1280',stage,{viewport:true});expect(run.errors).toEqual([]);await f.attach(info,'image-failure-transport',{requests:run.requests,blocked:run.blocked});
});
