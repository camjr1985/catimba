const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('app.js','utf8');
const regionImport=source.match(/from ['"]([^'"]*football-regions\.js[^'"]*)['"]/)[1];
const extract=name=>source.match(new RegExp('(?:async )?function '+name+'\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'))[0];
class Element{
  constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.dataset={};this.style={};this.ownText='';this.hidden=false;}
  set textContent(value){this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(child=>child.textContent||'').join('');}
  append(...children){for(const child of children){if(typeof child==='object')child.parent=this;this.children.push(child);}}replaceChildren(...children){this.children=[];this.ownText='';this.append(...children);}setAttribute(){}addEventListener(){}
  querySelectorAll(selector){return descendants(this).slice(1).filter(node=>selector==='table'?node.tagName==='TABLE':selector==='tbody tr'?node.tagName==='TR'&&node.parent?.tagName==='TBODY':selector==='[data-club-news]'?!!node.dataset.clubNews:false);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
const descendants=node=>[node,...node.children.filter(child=>child instanceof Element).flatMap(descendants)];
(async()=>{
  const regions=await import(regionImport),tv=await import('./live-tv-data.js');
  const clubs=JSON.parse(fs.readFileSync('official-clubs-data.json','utf8'));assert.ok(regions.installOfficialTeamRegions(clubs)>100);
  const club=clubs.clubs.find(club=>club.uf==='BA'&&!/^(Bahia|Vitória)$/i.test(club.name));assert.ok(club);
  const date='2026-11-29',event={id:'9999999997',date:date+'T19:00:00Z',season:{year:2026},competitions:[{id:'9999999997',status:{type:{state:'pre',completed:false}},competitors:[{homeAway:'home',team:{id:'9999999998',displayName:club.name}},{homeAway:'away',team:{id:'9999999999',displayName:'Clube sem UF conhecida'}}]}]};
  const fixture=tv.normalizeTVSchedule({leagues:[{slug:'bra.4'}],events:[event]},{competition:'brasileirao-d',date}).games[0];
  assert.equal(regions.resolveTeamRegion({id:'9999999998',provider:'espn',name:club.name}),'nordeste');
  assert.equal(fixture.homeTeam.region,'nordeste','The TV must use the same installed official club-region registry as app.js, including its exact module URL query.');
  console.log('OK the actual app and TV share the installed regional registry for a lower-division club outside the original twenty ESPN IDs');

  const {normalizeOfficialBrazilStandings,renderChampionshipStandings}=await import('./championship-standings.js');
  const {getNewsClub,findNewsClub}=await import('./news-clubs.js');
  const payload=JSON.parse(fs.readFileSync('official-standings-data.json','utf8')),data=normalizeOfficialBrazilStandings(payload,{competition:'brasileirao-d',season:'2026'});
  assert.ok(data);const allRows=data.tables.flatMap(group=>group.rows);assert.equal(allRows.length,96);
  const document={createElement(tag){return new Element(tag,this);}},container=document.createElement('div');renderChampionshipStandings(container,data);
  const selection={value:'nordeste'},selectedState={value:''},selectedCity={value:''},status={textContent:''},context={BRAZIL_REGIONS:regions.REGIONS,resolveTeamRegion:regions.resolveTeamRegion,resolveTeamUF:regions.resolveTeamUF,resolveTeamCity:regions.resolveTeamCity,getNewsClub,findNewsClub,$:id=>id==='competition-region'?selection:id==='competition-state'?selectedState:id==='competition-city'?selectedCity:id==='standings'?container:status};
  vm.createContext(context);vm.runInContext(extract('applyRegionalTableFilter'),context);vm.runInContext('applyRegionalTableFilter()',context);
  const rows=container.querySelectorAll('tbody tr'),visible=rows.filter(row=>!row.hidden),expected=allRows.filter(row=>regions.STATE_REGIONS[row.uf]==='nordeste');
  assert.equal(visible.length,expected.length);assert.ok(visible.length>0);assert.ok(visible.every(row=>regions.STATE_REGIONS[row.dataset.teamUf]==='nordeste'&&row.dataset.teamProvider==='cbf'));
  assert.equal(regions.resolveTeamRegion({id:'819',name:'Clube CBF',uf:'BA',provider:'cbf'}),'nordeste');
  assert.ok(rows.every(row=>row.dataset.teamId&&row.dataset.teamName&&row.dataset.teamUf));
  console.log(`OK the real Série D snapshot exposes all 96 row identities and the root table filter shows exactly ${visible.length} Northeast rows without conflating CBF and ESPN club IDs`);
})().catch(error=>{console.error(error);process.exitCode=1;});
