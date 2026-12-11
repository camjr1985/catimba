'use strict';
// Node-only publishing contracts: no browser, network or account access.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {createHash}=require('node:crypto');
const search=require('./scripts/build-search-index.cjs');
const {buildSnapshot}=require('./scripts/build-news-pages.cjs');
const {SITE_BASE,MARKER}=search;
const input=JSON.parse(fs.readFileSync(path.join(search.ROOT,'news-pages-data.json'),'utf8').replace(/^\uFEFF/,''));
const snapshot=buildSnapshot(input),tests=[];
const test=(name,fn)=>{fn();tests.push(name);};
const html=(url,robots='index,follow')=>'<!doctype html><html lang="pt-BR"><head><link rel="canonical" href="'+url+'"><meta name="robots" content="'+robots+'"></head><body>Published text.</body></html>';
const record=(relative,url)=>({path:relative,url});
const home=record('index.html',SITE_BASE),articleURL=SITE_BASE+'noticias/0123456789abcdef/',article=record('noticias/0123456789abcdef/index.html',articleURL);
const readFixture=rows=>relative=>{if(!Object.hasOwn(rows,relative))throw Error('Missing fixture page '+relative);return rows[relative];};
const digest=raw=>createHash('sha256').update(raw).digest('hex');

test('Inventory covers the archive, official selection, published summaries and conditional chronicles',()=>{
 const records=search.publicPageRecords(input);
 assert.equal(records.length,snapshot.pages.length+6);
 assert.deepEqual(records.slice(0,6).map(row=>row.path),['index.html','cronica-carlinhos.html','cronica-tiba.html','noticias/index.html','selecao-campeonato.html','mercado-da-bola.html']);
 assert.deepEqual(records.slice(6).map(row=>row.url),snapshot.pages.map(row=>row.canonical));
 for(const row of records)assert.ok(fs.statSync(path.join(search.ROOT,row.path)).isFile());
 assert.throws(()=>search.publicPageRecords({...input,siteBase:'https://example.com/'}),/production HTTPS apex/);
});

test('Current sitemap lists home and actual summaries while leaving placeholders out',()=>{
 const outputs=search.createOutputs();
 assert.equal(outputs.urls.length,snapshot.pages.length+4);
 assert.equal(outputs.urls[0],SITE_BASE);
 assert.deepEqual(new Set(outputs.urls),new Set([SITE_BASE,SITE_BASE+'noticias/',SITE_BASE+'selecao-campeonato.html',SITE_BASE+'mercado-da-bola.html',...snapshot.pages.map(page=>page.canonical)]));
 assert.ok(!outputs.urls.some(url=>/cronica-|homologacao|\?|#/.test(url)));
 for(const row of outputs.files)assert.equal(fs.readFileSync(path.join(search.ROOT,row.path),'utf8'),row.content,'Generated discovery file is stale: '+row.path);
});

test('Every sitemap location is a unique canonical production URL and metadata is not invented',()=>{
 const xml=search.createOutputs().files.find(row=>row.path==='sitemap.xml').content;
 assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
 assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
 const urls=[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(row=>row[1]);
 assert.equal(urls.length,snapshot.pages.length+4);
 assert.equal(new Set(urls).size,urls.length);
 for(const url of urls)assert.equal(search.canonicalURL(url),url);
 assert.ok(!/<(?:lastmod|changefreq|priority|news:)/i.test(xml),'Unknown publication dates and News sitemap metadata stay absent');
 assert.deepEqual(search.createOutputs(),search.createOutputs(),'The builder must be byte deterministic');
});

test('Chronicles become discoverable only after an intentional indexability change',()=>{
 const records=search.publicPageRecords(input),read=relative=>fs.readFileSync(path.join(search.ROOT,relative),'utf8');
 const now=search.collectURLs(records,{readPage:read});
 assert.ok(!now.includes(SITE_BASE+'cronica-carlinhos.html'));
 const future=search.collectURLs(records,{readPage:relative=>/^cronica-/.test(relative)?read(relative).replace('content="noindex,follow"','content="index,follow"'):read(relative)});
 assert.equal(future.length,now.length+2);
 assert.ok(future.includes(SITE_BASE+'cronica-carlinhos.html'));
 assert.ok(future.includes(SITE_BASE+'cronica-tiba.html'));
});

test('Noindex applies by robots or Googlebot directives and does not block crawling',()=>{
 for(const value of ['noindex,follow','NOINDEX, FOLLOW','none','index, noindex'])assert.equal(search.isNoindex(html(articleURL,value)),true);
 assert.equal(search.isNoindex(html(articleURL,'noindexify,index,follow')),false);
 assert.equal(search.isNoindex(html(articleURL).replace('name="robots"','name="GoogleBot"').replace('index,follow','noindex')),true);
 const outside=html(articleURL).replace('</body>','<meta name="robots" content="noindex"></body>');
 assert.equal(search.isNoindex(outside),false,'Only document head directives count');
 const robots=search.robotsTXT();
 assert.match(robots,/^User-agent: \*$/m);assert.match(robots,/^Allow: \/$/m);
 assert.match(robots,/^Sitemap: https:\/\/catimbafutebol\.com\.br\/sitemap\.xml$/m);
 assert.ok(!/^Disallow:/m.test(robots),'Google must still crawl placeholder and noindex documents and render assets');
});

test('Noindex filtering does not conceal duplicate, missing or mismatched canonical pages',()=>{
 const read=readFixture({'index.html':html(SITE_BASE),[article.path]:html(articleURL,'noindex,follow')});
 assert.deepEqual(search.collectURLs([home,article],{readPage:read}),[SITE_BASE]);
 assert.throws(()=>search.collectURLs([home,article,article],{readPage:read}),/Duplicate canonical/);
 assert.throws(()=>search.collectURLs([home,{...article,path:'other.html'}],{readPage:read}),/path does not match/);
 assert.throws(()=>search.collectURLs([home,article],{readPage:relative=>relative===article.path?html(SITE_BASE):read(relative)}),/canonical differs/);
 assert.throws(()=>search.collectURLs([home],{readPage:()=>html(SITE_BASE,'noindex,follow')}),/homepage must remain indexable/);
 assert.throws(()=>search.canonicalFromHTML('<!doctype html><html><head></head><body></body></html>'),/exactly one canonical/);
 assert.throws(()=>search.canonicalFromHTML(html(SITE_BASE).replace('</head>','<link rel="canonical" href="'+SITE_BASE+'"></head>')),/exactly one canonical/);
});

test('Foreign, insecure, private, query, hash and traversal URLs fail closed',()=>{
 for(const url of ['http://catimbafutebol.com.br/','https://www.catimbafutebol.com.br/','https://example.com/','https://user:pass@catimbafutebol.com.br/','https://catimbafutebol.com.br:443/','https://catimbafutebol.com.br/?secao=picks','https://catimbafutebol.com.br/#picks','https://catimbafutebol.com.br/homologacao-acesso.html','https://catimbafutebol.com.br/noticias/../','https://catimbafutebol.com.br/noticias/%2e%2e/','https://catimbafutebol.com.br/noticias/0123456789abcdef/?x=1'])assert.throws(()=>search.canonicalURL(url),undefined,url);
 assert.throws(()=>search.collectURLs([home,record('../index.html',articleURL)],{readPage:()=>html(SITE_BASE)}),/path does not match/);
 assert.throws(()=>search.attributes('<link href="a" href="b">'),/Duplicate HTML attribute/);
});

test('XML writer escapes reserved characters and rejects duplicate or out of scope locations',()=>{
 assert.equal(search.escapeXML('A&B<"\'>'),'A&amp;B&lt;&quot;&apos;&gt;');
 assert.throws(()=>search.sitemapXML([]),/1–50000/);
 assert.throws(()=>search.sitemapXML([SITE_BASE,SITE_BASE]),/Duplicate sitemap/);
 assert.throws(()=>search.sitemapXML([SITE_BASE,'https://example.com/']),/outside/);
});

test('Homepage structured data describes the real site without invented news dates or people',()=>{
 const source=fs.readFileSync(path.join(search.ROOT,'index.html'),'utf8'),head=search.pageHead(source),tags=[...head.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
 assert.equal(tags.length,1);const data=JSON.parse(tags[0][1]);assert.equal(data['@context'],'https://schema.org');
 assert.equal(data['@graph'].length,2);const org=data['@graph'].find(row=>row['@type']==='Organization'),site=data['@graph'].find(row=>row['@type']==='WebSite');
 assert.ok(org&&site);assert.equal(org.name,'Catimba');assert.equal(org.url,SITE_BASE);assert.equal(site.url,SITE_BASE);assert.equal(site.publisher['@id'],org['@id']);assert.equal(site.inLanguage,'pt-BR');
 assert.equal(org.logo.url,SITE_BASE+'assets/catimba-512.png');
 const image=fs.readFileSync(path.join(search.ROOT,'assets/catimba-512.png'));
 assert.equal(image.readUInt32BE(16),org.logo.width);assert.equal(image.readUInt32BE(20),org.logo.height);
 for(const token of ['datePublished','dateModified','foundingDate','streetAddress','telephone','email','NewsArticle','Person'])assert.ok(!tags[0][1].includes('"'+token+'"'),'Unsupported entity or invented information: '+token);
 assert.equal(site.about.name,'Futebol');assert.ok(org.knowsAbout.includes('Futebol do interior'));assert.ok(org.knowsAbout.includes('Futebol amador'));
 assert.ok(!tags[0][1].includes('</script'),'Structured JSON cannot terminate its own script element');
});

test('Article metadata allows previews without fabricating independent Catimba publication dates',()=>{
 for(const page of snapshot.pages){const source=fs.readFileSync(path.join(search.ROOT,page.path,'index.html'),'utf8'),head=search.pageHead(source);assert.match(head,/<meta name="robots" content="index,follow,max-image-preview:large">/);assert.deepEqual([...source.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/gi)].map(match=>match[0]),['<script type="module" src="../../analytics.js?v=20261203-medicao-2"></script>'],'Only optional consent-controlled measurement accompanies independent reading');assert.equal((source.match(/<script\b/gi)||[]).length,1);assert.ok(!/datePublished|article:published_time/.test(head),'Original publisher date is not a fabricated Catimba publication time');}
 for(const name of ['cronica-carlinhos.html','cronica-tiba.html']){const source=fs.readFileSync(path.join(search.ROOT,name),'utf8');assert.equal(search.isNoindex(source),true);assert.ok(/noindex,follow/.test(search.pageHead(source)));}
});

test('The public HTML archive links every summary and is reachable from the homepage without JavaScript',()=>{
 const outputs=search.createOutputs(),archive=outputs.files.find(row=>row.path==='noticias/index.html').content,archiveURL=SITE_BASE+'noticias/';
 assert.equal(fs.readFileSync(path.join(search.ROOT,'noticias','index.html'),'utf8'),archive);
 assert.equal(search.canonicalFromHTML(archive),archiveURL);assert.equal(search.isNoindex(archive),false);
 const links=[...archive.matchAll(/<a\b[^>]*>/gi)].map(match=>search.attributes(match[0]).href).filter(Boolean).map(href=>new URL(href,archiveURL).href);
 const articleLinks=links.filter(url=>/^https:\/\/catimbafutebol\.com\.br\/noticias\/[a-f0-9]{16}\/$/.test(url));
 assert.equal(articleLinks.length,snapshot.pages.length);assert.equal(new Set(articleLinks).size,articleLinks.length);
 assert.deepEqual(new Set(articleLinks),new Set(snapshot.pages.map(page=>page.canonical)));
 for(const item of snapshot.items)assert.ok(archive.includes('datetime="'+item.publishedAt+'"'),'Archive date is the source timestamp');
 assert.ok(archive.includes('Publicação na fonte:'));assert.ok(!/datePublished|dateModified|lastmod/.test(archive));
 assert.ok(!/<(?:iframe|input|form|textarea)\b/i.test(archive));
 const home=fs.readFileSync(path.join(search.ROOT,'index.html'),'utf8').replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi,'');
 const homeLinks=[...home.matchAll(/<a\b[^>]*>/gi)].map(match=>search.attributes(match[0]).href).filter(Boolean).map(href=>new URL(href,SITE_BASE).href);
 assert.ok(homeLinks.includes(archiveURL),'An ordinary HTML anchor exposes the archive before scripts run');
 assert.ok(links.includes(SITE_BASE+'selecao-campeonato.html'));
});

test('CLI validates its contract without writes or unrelated arguments',()=>{
 assert.throws(()=>search.main(['--unknown']),/Usage/);
 assert.throws(()=>search.main(['--check','--check']),/Usage/);
});

test('Write preflight, read-only checks and stale detection never overwrite unrelated files',()=>{
 const realBase=fs.realpathSync(os.tmpdir()),temp=fs.mkdtempSync(path.join(realBase,'catimba-search-qa-')),realTemp=fs.realpathSync(temp);
 assert.ok(realTemp.startsWith(realBase+path.sep)&&path.basename(realTemp).startsWith('catimba-search-qa-'),'Verified temporary target');
 try{
  const outputs={urls:[SITE_BASE],files:[{path:'robots.txt',content:search.robotsTXT()},{path:'sitemap.xml',content:search.sitemapXML([SITE_BASE])},{path:'noticias/index.html',content:'<!-- '+MARKER+' -->\n'+html(SITE_BASE+'noticias/')}]};
  assert.throws(()=>search.persistOutputs(outputs,{rootDir:realTemp,check:true}),/stale or missing/);assert.deepEqual(fs.readdirSync(realTemp),[],'Check must not create missing files');
  assert.equal(search.persistOutputs(outputs,{rootDir:realTemp}),1);
  const signatures=()=>outputs.files.map(row=>{const target=path.join(realTemp,row.path);return{path:row.path,sha:digest(fs.readFileSync(target)),mtime:fs.statSync(target).mtimeMs};});
  const before=signatures();assert.equal(search.persistOutputs(outputs,{rootDir:realTemp,check:true}),1);assert.deepEqual(signatures(),before);
  const sitemap=path.join(realTemp,'sitemap.xml');fs.writeFileSync(sitemap,'<!-- '+MARKER+' -->\nstale');const stale=signatures();assert.throws(()=>search.persistOutputs(outputs,{rootDir:realTemp,check:true}),/stale/);assert.deepEqual(signatures(),stale);
  fs.writeFileSync(sitemap,'Unrelated manual sitemap');const unrelated=signatures();assert.throws(()=>search.persistOutputs(outputs,{rootDir:realTemp}),/unrelated file/);assert.deepEqual(signatures(),unrelated,'Preflight must finish before writing either output');
  const invalid={...outputs,files:[{...outputs.files[0],path:'../robots.txt'},outputs.files[1]]};assert.throws(()=>search.persistOutputs(invalid,{rootDir:realTemp}),/Only the search discovery/);assert.deepEqual(signatures(),unrelated);
 }finally{assert.ok(realTemp.startsWith(realBase+path.sep)&&path.basename(realTemp).startsWith('catimba-search-qa-'));fs.rmSync(realTemp,{recursive:true,force:true});}
});

console.log(tests.length+'/'+tests.length+' search publishing regressions passed; sitemap contains '+search.createOutputs().urls.length+' current canonical pages.');
