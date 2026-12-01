'use strict';
// Repository/stylesheet contracts only. Actual pixels are checked by the isolated browser suite.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=__dirname,read=file=>fs.readFileSync(path.join(ROOT,file),'utf8');
const decode=value=>String(value).replace(/&(?:amp|lt|gt|quot|#39);/g,entity=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"}[entity]));
const attrs=tag=>Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(match=>[match[1].toLowerCase(),decode(match[2]??match[3])]));
const tags=(html,name)=>[...html.matchAll(new RegExp(`<${name}\\b[^>]*>`,'gi'))].map(match=>attrs(match[0]));
const text=value=>decode(String(value).replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
const hasRel=(tag,rel)=>(tag.rel||'').split(/\s+/).includes(rel);
function localAsset(entry,href){
 assert.ok(href,`${entry}: missing asset reference`);assert.doesNotMatch(href,/^(?:[a-z][\w+.-]*:|\/\/|\\)/i,`${entry}: identity assets must be local`);
 const url=new URL(href,new URL(entry,'https://catimbafutebol.com.br/'));
 assert.equal(url.origin,'https://catimbafutebol.com.br');
 const relative=decodeURIComponent(url.pathname.slice(1)),absolute=path.resolve(ROOT,relative);
 assert.ok(absolute.startsWith(ROOT+path.sep),`${entry}: identity asset escapes the site`);assert.ok(fs.statSync(absolute).isFile(),`${entry}: missing ${relative}`);return relative;
}
const {buildSnapshot}=require('./scripts/build-news-pages.cjs'),snapshot=buildSnapshot(JSON.parse(read('news-pages-data.json')));
const entries=['index.html','cronica-carlinhos.html','cronica-tiba.html',...snapshot.pages.map(page=>page.path+'index.html')];
assert.equal(entries.length,29);
const iconAssets=new Set();
for(const entry of entries){
 const head=read(entry).split('</head>')[0],links=tags(head,'link'),icons=links.filter(link=>hasRel(link,'icon'));
 assert.equal(icons.filter(link=>link.type==='image/svg+xml').length,1,`${entry}: one SVG tab icon`);
 assert.equal(icons.filter(link=>/image\/(?:x-icon|vnd\.microsoft\.icon)/.test(link.type||'')).length,1,`${entry}: one ICO fallback`);
 assert.equal(links.filter(link=>hasRel(link,'apple-touch-icon')).length,1,`${entry}: one Apple touch icon`);
 assert.equal(links.filter(link=>hasRel(link,'manifest')).length,1,`${entry}: one web manifest`);
 for(const link of [...icons,...links.filter(link=>hasRel(link,'apple-touch-icon')||hasRel(link,'manifest'))])iconAssets.add(localAsset(entry,link.href));
}
assert.deepEqual([...iconAssets].sort(),['apple-touch-icon.png','favicon.ico','favicon.svg','site.webmanifest']);
console.log('PASS all 29 HTML entries resolve the same local tab, fallback, touch and manifest assets.');

const manifest=JSON.parse(read('site.webmanifest'));
assert.match(manifest.name,/Catimba/i);assert.match(manifest.short_name||manifest.name,/Catimba/i);assert.ok(manifest.icons?.length>0);
for(const icon of manifest.icons)localAsset('site.webmanifest',icon.src);
for(const file of ['favicon.svg','assets/catimba-symbol.svg']){
 const svg=read(file);assert.match(svg,/<svg\b[^>]*viewBox=/i);assert.doesNotMatch(svg,/<(?:script|foreignObject|image)\b|\bon\w+\s*=|(?:href|src)\s*=\s*["'](?:https?:|\/\/)/i,`${file}: standalone vector identity`);
}
const ico=fs.readFileSync(path.join(ROOT,'favicon.ico'));assert.equal(ico.readUInt16LE(0),0);assert.equal(ico.readUInt16LE(2),1);assert.ok(ico.readUInt16LE(4)>0);
for(let index=0;index<ico.readUInt16LE(4);index++){const offset=6+index*16,length=ico.readUInt32LE(offset+8),start=ico.readUInt32LE(offset+12);assert.ok(length>0&&start>=6+ico.readUInt16LE(4)*16&&start+length<=ico.length,'ICO image directory stays within its file');}
const touch=fs.readFileSync(path.join(ROOT,'apple-touch-icon.png'));assert.equal(touch.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(touch.toString('ascii',12,16),'IHDR');assert.equal(touch.readUInt32BE(16),180);assert.equal(touch.readUInt32BE(20),180);
console.log('PASS local vector, ICO image directory, 180px touch PNG and manifest are readable and internally referenced.');

const html=read('index.html'),header=html.match(/<header\b[^>]*class="portal-header"[^>]*>[\s\S]*?<\/header>/)?.[0]||'';
const byline=header.match(/<p\b[^>]*class="portal-byline"[^>]*>[\s\S]*?<\/p>/)?.[0]||'',eyebrow=header.match(/<p\b[^>]*class="portal-eyebrow"[^>]*>[\s\S]*?<\/p>/)?.[0]||'';
assert.match(text(byline),/CARLINHOS E TIBA/i);assert.ok(eyebrow,'Editorial eyebrow remains available');assert.ok(header.indexOf(byline)<header.indexOf(eyebrow),'Names precede the editorial eyebrow in reading order');
const live=html.match(/<(p|div|aside|section)\b[^>]*class="portal-live-intro"[^>]*>[\s\S]*?<\/\1>/)?.[0]||'';
assert.match(text(live),/quartas/i);assert.match(text(live),/sextas/i);assert.match(text(live),/18h15 do Brasa/);assert.match(text(live),/22h15 de Portugal/);
const chronicleLinks=[...html.matchAll(/<a\b[^>]*class="brand-chronicle"[^>]*>[\s\S]*?<\/a>/g)].map(match=>match[0]);assert.equal(chronicleLinks.length,2);
const brandOrder=tags(html,'a').filter(link=>(link.class||'').split(/\s+/).some(name=>name==='brand-channel'||name==='brand-chronicle')).map(link=>link.href);
assert.deepEqual(brandOrder,['https://www.youtube.com/@resenhaesportesmais','https://www.youtube.com/@tibacast','./cronica-carlinhos.html','./cronica-tiba.html'],'Keyboard reading order follows both channels before the chronicles');
for(const name of ['Carlinhos','Tiba']){const card=chronicleLinks.find(link=>text(link).includes(name));assert.ok(card);assert.doesNotMatch(text(card),/Em breve|Em construção/i);const href=attrs(card.match(/^<a[^>]*>/)[0]).href;assert.equal(href,`./cronica-${name.toLowerCase()}.html`);}
console.log('PASS author names lead the masthead; Wednesday/Friday copy preserves the two user-confirmed literal times; top chronicle cards have no placeholder label.');

// Reuse the repository selector/cascade model on the actual static HTML tree,
// including ancestors: filtering a picture or parent changes its image too.
const helpers=read('club-picker-style-qa.cjs'),boundary=helpers.indexOf('\nconst index=fs.readFileSync(');assert.ok(boundary>0);
const sandbox={require,__dirname:ROOT,console};vm.runInNewContext(helpers.slice(0,boundary)+'\nglobalThis.model={rulesFrom,cascade,element};',sandbox,{timeout:1000});
const {rulesFrom,cascade,element}=sandbox.model,stack=[],nodes=[];
const voids=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
for(const token of html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'').matchAll(/<\/?([a-z][\w-]*)\b[^>]*>/gi)){
 const tag=token[1].toLowerCase();if(token[0].startsWith('</')){const index=stack.map(node=>node.tag).lastIndexOf(tag);if(index>=0)stack.length=index;continue;}
 const attributes=attrs(token[0]),node=element(tag,stack.at(-1)||null,{classes:attributes.class||'',attrs:attributes});nodes.push(node);if(!voids.has(tag)&&!token[0].endsWith('/>'))stack.push(node);
}
const hasAncestor=(node,cls)=>{for(let parent=node.parent;parent;parent=parent.parent)if(parent.classes.has(cls))return true;return false;};
const logos=nodes.filter(node=>node.tag==='img'&&hasAncestor(node,'brand-channel-logo')),photos=nodes.filter(node=>node.tag==='img'&&hasAncestor(node,'brand-chronicle'));assert.equal(logos.length,2);assert.equal(photos.length,2);
const stylesheetRefs=tags(html.split('</head>')[0],'link').filter(link=>hasRel(link,'stylesheet'));
const rules=stylesheetRefs.flatMap(link=>rulesFrom(read(decodeURIComponent(new URL(link.href,'https://catimbafutebol.com.br/').pathname.slice(1)))));
for(const image of [...logos,...photos]){
 const asset=localAsset('index.html',image.attrs.src);assert.match(asset,/^assets\/hosts\/[^/]+\.webp$/);
 const media=fs.readFileSync(path.join(ROOT,asset));assert.equal(media.toString('ascii',0,4),'RIFF');assert.equal(media.toString('ascii',8,12),'WEBP');
 for(const width of [180,320,390,1280])for(let target=image;target;target=target.parent)assert.equal(cascade(rules,target,width).get('filter')||'none','none',`${asset}: ${target.tag} preserves original color at ${width}px`);
}
console.log('PASS both channel logos and both author photos resolve checked local media and no filter wins on images or ancestors at four widths. Browser computed styles/pixels remain a separate gate.');
for(const name of ['carlinhos','tiba']){
 const entry=`cronica-${name}.html`,page=read(entry),htmlNode=element('html'),body=element('body',htmlNode),main=element('main',body,{classes:'chronicle-main',attrs:{id:'conteudo'}}),layout=element('div',main,{classes:'chronicle-layout'}),figure=element('figure',layout,{classes:'chronicle-author'});
 const imageTag=tags(page,'img').find(image=>(image.class||'').split(/\s+/).includes('chronicle-author-photo'));assert.ok(imageTag,`${entry}: author photograph remains available`);localAsset(entry,imageTag.src);
 const image=element('img',figure,{classes:imageTag.class,attrs:imageTag});
 const rules=tags(page.split('</head>')[0],'link').filter(link=>hasRel(link,'stylesheet')).flatMap(link=>rulesFrom(read(new URL(link.href,new URL(entry,'https://catimbafutebol.com.br/')).pathname.slice(1))));
 for(const width of [180,320,390,1280])for(let target=image;target;target=target.parent)assert.equal(cascade(rules,target,width).get('filter')||'none','none',`${entry}: original photo colors at ${width}px`);
}
console.log('PASS both standalone chronicles also preserve original author-photo colors in the full stylesheet cascade.');
