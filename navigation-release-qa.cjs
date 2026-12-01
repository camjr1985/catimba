'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const release=JSON.parse(fs.readFileSync('site-version.json','utf8')),origin='https://catimbafutebol.com.br/';
const queue=[...fs.readFileSync('index.html','utf8').matchAll(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/g)].map(m=>new URL(m[1],origin));
const references=new Map(),seen=new Set();
while(queue.length){const url=queue.shift(),name=url.pathname.slice(1);if(!name.endsWith('.js'))continue;if(!references.has(name))references.set(name,new Set());references.get(name).add(url.href);if(seen.has(url.href))continue;seen.add(url.href);
 const text=fs.readFileSync(name,'utf8');for(const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\.\.?\/[^'"]+)['"]/g))queue.push(new URL(m[1],url));
}
for(const name of ['app.js','news-routing.js','news-store.js','news-reader.js','audience.js','news.js'])assert.equal(references.get(name)?.size,1,'Exactly one module identity for '+name);
for(const[name,version]of Object.entries(release.moduleVersions||{})){
 assert.match(version,/^[\w.-]+$/);const urls=references.get(name);assert.equal(urls?.size,1,name+' is reachable once');assert.equal(new URL([...urls][0]).searchParams.get('v'),version,name+' uses its declared content revision');
}
assert.equal(fs.readFileSync('CNAME','utf8'),'catimbafutebol.com.br\n');
assert.match(fs.readFileSync('news.css','utf8'),/object-fit:contain/);assert.match(fs.readFileSync('news-reader.css','utf8'),/object-fit:contain/);
console.log(`PASS exact browser module identities and declared revisions (${seen.size} URLs), CNAME and photo containment preserved.`);
