'use strict';
// Node regression for the catalogue startup path that failed in Firefox.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const ROOT=__dirname,VERSION='20261201-dominio-1',read=name=>fs.readFileSync(path.join(ROOT,name),'utf8');
const release=JSON.parse(read('site-version.json')),versionFor=name=>release.moduleVersions?.[name]||VERSION;
const source=read('news-clubs.js'),template=read('scripts/club-catalog-facade.txt');
assert.equal(source,template,'Regeneration must retain the iterative browser facade');
const start=source.indexOf('const nameKey='),end=source.indexOf('export function getNewsClub');
assert.ok(start>=0&&end>start);const initialization=source.slice(start,end),normalizer=initialization.slice(0,initialization.indexOf('\n'));
assert.ok(!/\.(?:flatMap|map|forEach)\s*\(/.test(initialization),'Startup must not reintroduce the nested array callbacks from the Firefox failure');
const specifier=(text,name)=>new RegExp(`['"](\\./${name.replace(/\./g,'\\.')}(?:\\?[^'"]*)?)['"]`).exec(text)?.[1];
const importLocal=reference=>import(new URL(reference,pathToFileURL(path.join(ROOT,'index.html'))).href);
(async()=>{
 const runtime=await importLocal(specifier(source,'club-catalog-runtime.js')),world=await importLocal(specifier(source,'world-clubs.js'));
 const {NEWS_CLUBS}=runtime;assert.equal(NEWS_CLUBS.length,435);
 // The old initializer is the equivalence oracle, executed only in Node.
 const oracle={NEWS_CLUBS};vm.runInNewContext(normalizer+"\nconst brazilNames=new Set(NEWS_CLUBS.flatMap(club=>[club.name,club.officialName,club.fullName,...club.aliases].map(nameKey)));globalThis.expected=Array.from(brazilNames);",oracle);
 const callbackGuard=array=>new Proxy(array,{get(target,key,receiver){if(['flatMap','map','forEach'].includes(key))throw Error('Array startup callback forbidden: '+key);return Reflect.get(target,key,receiver);}});
 const guarded=[];let names=0;
 for(const club of NEWS_CLUBS){names+=3+club.aliases.length;guarded.push({...club,aliases:callbackGuard(club.aliases)});}
 assert.equal(names,2580);assert.equal(oracle.expected.length,1206);
 const context={NEWS_CLUBS:callbackGuard(guarded)};vm.runInNewContext(initialization+'\nglobalThis.actual=Array.from(brazilNames);globalThis.normalize=nameKey;',context);
 assert.deepEqual(Array.from(context.actual),Array.from(oracle.expected),'All normalized keys and Set insertion order must match the former initializer');
 assert.equal(context.normalize(' São Paulo / SP '),'sao-paulo-sp');assert.equal(context.normalize('Grêmio'),'gremio');assert.equal(context.normalize(undefined),'');

 // Exercise the real versioned facade; its catalogue objects and lookup decisions stay intact.
 const news=read('news.js'),facadeRef=specifier(news,'news-clubs.js');assert.equal(facadeRef,`./news-clubs.js?v=${VERSION}`);const facade=await importLocal(facadeRef);
 assert.equal(facade.NEWS_CLUBS,NEWS_CLUBS);assert.equal(facade.WORLD_NEWS_CLUBS,world.WORLD_NEWS_CLUBS);
 for(const club of NEWS_CLUBS)assert.equal(facade.getNewsClub(club.id),runtime.getNewsClub(club.id));
 const reference={brazilNames:new Set(oracle.expected),getBrazilClub:runtime.getNewsClub,findBrazilClub:runtime.findNewsClub,getWorldNewsClub:world.getWorldNewsClub,findWorldNewsClub:world.findWorldNewsClub};
 vm.runInNewContext(normalizer+'\n'+source.slice(end).replace(/export function/g,'function')+'\nglobalThis.find=findNewsClub;',reference);
 let lookups=0;
 for(const name of ['Juventus','Santos','Flamengo','Botafogo','América','Operário','Barcelona','Real Madrid','__proto__'])for(const context of [{},{scope:'world'},{uf:'SP'},{uf:'RJ'}]){assert.equal(facade.findNewsClub(name,context),reference.find(name,context));lookups++;}
 for(const club of world.WORLD_NEWS_CLUBS)for(const context of [{},{scope:'world'},{provider:'espn',teamId:club.espnId}]){assert.equal(facade.findNewsClub(club.name,context),reference.find(club.name,context));lookups++;}
 assert.equal(facade.findNewsClub('Juventus'),null);assert.equal(facade.findNewsClub('Juventus',{scope:'world'}).id,'world-espn-111');
 console.log(`PASS iterative startup: 435 clubs, 2580 names and 1206 ordered normalized keys; callbacks blocked; ${lookups} lookup decisions and catalogue identities unchanged.`);

 // Follow only the real browser entry graph, excluding tests and historical output.
 const changed=new Set(['news-clubs.js','app.js','news.js','news-reader.js','news-home.js','borderos-panel.js','club-logos.js','club-news-link.js','championship-standings.js','prediction-comparison.js']);
 const entry='https://catimbafutebol.com.br/',queue=[],seen=new Set(),facadeParents=new Set();let cacheEdges=0;
 for(const match of read('index.html').matchAll(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/g))queue.push(new URL(match[1],entry));
 while(queue.length){const url=queue.shift(),relative=url.pathname.slice(1);if(seen.has(relative))continue;seen.add(relative);assert.ok(fs.existsSync(path.join(ROOT,relative)),`Module exists: ${relative}`);if(changed.has(relative))assert.equal(url.searchParams.get('v'),versionFor(relative),`Fresh entry URI for ${relative}`);const text=read(relative);
  for(const match of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"](\.\.?\/[^'"]+)['"]/g)){const dependency=new URL(match[1],url),target=dependency.pathname.slice(1);if(!target.endsWith('.js'))continue;if(changed.has(target)){assert.equal(dependency.searchParams.get('v'),versionFor(target),`${relative} must load corrected ${target}`);cacheEdges++;}if(target==='news-clubs.js')facadeParents.add(relative);queue.push(dependency);}
 }
 assert.deepEqual([...facadeParents].sort(),['app.js','borderos-panel.js','club-logos.js','club-news-link.js','news-home.js','news-major-titles.js','news-reader.js','news-time.js','news.js']);
 console.log(`PASS cache graph: all 9 direct facade importers and ${cacheEdges} affected entry/dependency references use the exact manifest version; the facade singleton remains ${VERSION}.`);
 console.log('Node-only verification. Confirming the Firefox engine failure is resolved requires the isolated remote rerun.');
})().catch(error=>{console.error(error);process.exitCode=1;});
