const assert=require('node:assert/strict');
const fs=require('node:fs');
class Element{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.attributes={};this.style={};this.listeners={};this.hidden=false;this.textContent='';}
 append(...nodes){this.children.push(...nodes);}
 setAttribute(name,value){this.attributes[name]=String(value);}
 addEventListener(name,listener){this.listeners[name]=listener;}
}
const doc={createElement:tag=>new Element(tag)};
(async()=>{
 const {NEWS_CLUBS,getNewsClub}=await import('./news-clubs.js');
 const {createClubLogo,getClubLogoSources,CLUB_LOGO_COVERAGE}=await import('./club-logos.js');
 const {CLUB_LOGO_DATA}=await import('./club-logo-data.js?v=20261130-escudos');
 const stateRows=JSON.parse(fs.readFileSync('state-clubs-data.json','utf8')).clubs;
 assert.equal(CLUB_LOGO_COVERAGE.catalogClubs,NEWS_CLUBS.length);assert.equal(Object.keys(CLUB_LOGO_DATA).length,NEWS_CLUBS.length);
 assert.ok(CLUB_LOGO_COVERAGE.geClubs>=415);assert.ok(CLUB_LOGO_COVERAGE.httpVerifiedGeClubs>=415);assert.equal(CLUB_LOGO_COVERAGE.localClubs,20);
 for(const club of NEWS_CLUBS){
  const sources=getClubLogoSources(club),record=CLUB_LOGO_DATA[club.id];assert.equal(new Set(sources).size,sources.length);
  for(const source of sources){
   if(source.startsWith('./assets/clubs/')){assert.ok(/^\.\/assets\/clubs\/[a-z0-9-]+\.(svg|png)$/.test(source));assert.ok(fs.existsSync(source));continue;}
   const url=new URL(source);assert.equal(url.protocol,'https:');assert.ok(!url.port&&!url.username&&!url.password);
   assert.ok(url.hostname==='s.sde.globo.com'&&/^\/media\/(organizations|teams)\//.test(url.pathname)||url.hostname==='a.espncdn.com'&&club.espnId&&url.pathname===`/i/teamlogos/soccer/500/${club.espnId}.png`||url.hostname==='conteudo.cbf.com.br'&&source===club.logoUrl);
  }
  const cbf=sources.findIndex(url=>url.includes('conteudo.cbf.com.br'));if(cbf>=0)assert.equal(cbf,sources.length-1);
  const state=stateRows.find(row=>row.geId===club.geId&&row.uf===club.uf&&row.logoUrl);
  if(state)assert.ok(sources.includes(state.logoUrl),club.name);
  if(record.urls.some(url=>url.startsWith('https://s.sde.globo.com/'))){assert.ok(/^\d+$/.test(record.geId));assert.equal(new URL(record.sourceUrl).hostname,'ge.globo.com');}
  if(club.memberships.some(row=>row.competition==='brasileirao'))assert.ok(sources[0].startsWith('./assets/clubs/'));
 }
 console.log('OK every catalogue identity has a reviewed fallback record; real GE sources, verified ESPN IDs, local Serie A badges and CBF last');
 const club=getNewsClub('palmeiras'),sources=getClubLogoSources(club),logo=createClubLogo(doc,club,{size:40,alt:'Escudo do Palmeiras'});
 const [fallback,image]=logo.children;assert.equal(image.src,sources[0]);assert.equal(fallback.hidden,false);assert.equal(image.width,40);assert.equal(logo.attributes['aria-label'],'Escudo do Palmeiras');
 const copy=getClubLogoSources(club);copy.push('https://evil.test/fake.svg');assert.deepEqual(getClubLogoSources(club),sources);
 image.listeners.error();assert.equal(image.src,sources[1]);assert.equal(fallback.hidden,false);assert.equal(logo.children.length,2);
 image.listeners.load();assert.equal(image.style.opacity,'1');assert.equal(fallback.hidden,true);assert.equal(fallback.style.display,'none');assert.equal(fallback.style.visibility,'hidden');assert.equal(logo.attributes['data-logo-state'],'loaded');
 for(let index=1;index<sources.length;index++)image.listeners.error();
 assert.equal(logo.attributes['data-logo-state'],'fallback');assert.equal(fallback.hidden,false);assert.equal(fallback.style.display,'flex');assert.equal(fallback.style.visibility,'visible');assert.equal(fallback.children[0].textContent,'PAL');assert.equal(fallback.children[1].textContent,'SP');assert.match(logo.title,/Palmeiras.*escudo indisponível/);
 console.log('OK load/error sequence advances through real sources and always leaves a visible, labelled monogram when all images fail');
 const unknown=createClubLogo(doc,{id:'not-a-club',name:'Clube Exemplo',uf:'XX',logoUrl:'https://evil.test/fake.svg'});
 assert.equal(unknown.children.length,1);assert.equal(unknown.attributes['data-logo-state'],'fallback');assert.equal(unknown.children[0].hidden,false);assert.equal(getClubLogoSources({id:'not-a-club',logoUrl:'https://evil.test/fake.svg'}).length,0);
 assert.deepEqual(getClubLogoSources({provider:'espn',id:'819',uf:'RJ'}),getClubLogoSources('flamengo'));
 console.log('OK unknown URLs are ignored, provider identities remain separate and failure never removes the visible club marker');
})().catch(error=>{console.error(error);process.exitCode=1;});
