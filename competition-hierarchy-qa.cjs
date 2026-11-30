const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('app.js','utf8');
const extract=name=>source.match(new RegExp('(?:async )?function '+name+'\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'))[0];
const descendants=node=>[node,...node.children.flatMap(descendants)];
class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this._value='';this.attributes={};this.listeners={};this.hidden=false;this.textContent='';}
  get options(){return descendants(this).slice(1).filter(node=>node.tagName==='OPTION');}
  get value(){return this._value;}set value(value){value=String(value);this._value=this.tagName==='SELECT'&&!this.options.some(option=>option.value===value)?'':value;}
  append(...nodes){this.children.push(...nodes);if(this.tagName==='SELECT'&&!this.options.some(option=>option.value===this._value))this._value=this.options[0]?.value||'';}
  replaceChildren(...nodes){this.children=[...nodes];if(this.tagName==='SELECT')this._value=this.options[0]?.value||'';}
  setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}addEventListener(name,listener){this.listeners[name]=listener;}
}
(async()=>{
  const config=await import('./competition-config.js'),regions=await import('./football-regions.js');
  const ids=new Map(),doc={createElement:tag=>new Element(tag)},get=id=>{if(!ids.has(id))ids.set(id,new Element('div'));return ids.get(id);};
  function select(id,values){const node=new Element('select');for(const value of values){const option=new Element('option');option.value=value;option.setAttribute('value',value);node.append(option);}ids.set(id,node);return node;}
  select('competition-area',['','Brasil','América do Sul','Europa','Mundo']);select('competition-region',['',...Object.keys(regions.REGIONS)]);select('competition-state',['']);select('competition-city',['']);select('competition',['brasileirao']);select('season',['2025','2026','2027']);select('standings-season',['2025','2026','2027']);
  const store=new Map([['catimba:v2','forty private picks'],['catimba:before-import:1','private backup']]),before=JSON.stringify([...store]);let changes=0;
  const context={document:doc,$:get,COMPETITIONS:config.COMPETITIONS,STATE_NAMES:regions.STATE_NAMES,STATE_REGIONS:regions.STATE_REGIONS,knownFootballCities:regions.knownFootballCities,competitionSeasonLabel:config.competitionSeasonLabel,names:{},leagues:{},changeCurrentSelection(){changes++;},localStorage:{getItem:key=>store.get(key),setItem(){throw Error('The hierarchy must never write private picks.');}}};
  vm.createContext(context);vm.runInContext(source.match(/^function element[^\n]*$/m)[0]+'\n'+extract('syncSeasonLabels')+'\n'+extract('configureCompetitions'),context);
  const start=source.indexOf("for(const id of ['competition-area','competition-region','competition-state','competition-city'])");assert.ok(start>=0);vm.runInContext(source.slice(start,source.indexOf('function fixtureDateKey',start)),context);
  const configure=()=>vm.runInContext('configureCompetitions()',context),options=()=>get('competition').options.map(option=>config.COMPETITION_BY_ID[option.value]);
  configure();assert.equal(options().length,55);assert.equal(get('competition-region-label').hidden,true);
  get('competition-area').value='Brasil';get('competition-area').listeners.change();assert.equal(options().length,42);assert.equal(options().filter(item=>item.scope==='state').length,37);assert.ok(options().every(item=>item.region==='Brasil'));assert.equal(get('competition-state').options.length,28);assert.equal(get('competition-region-label').hidden,false);
  get('competition-region').value='nordeste';get('competition-region').listeners.change();assert.equal(options().length,14);assert.equal(options().filter(item=>item.scope==='state').length,9);assert.equal(options().filter(item=>item.scope==='national').length,5);assert.ok(options().filter(item=>item.uf).every(item=>regions.STATE_REGIONS[item.uf]==='nordeste'));assert.equal(get('competition-state').options.length,10);
  get('competition-state').value='BA';get('competition-state').listeners.change();assert.equal(options().length,6);assert.deepEqual(options().filter(item=>item.scope==='state').map(item=>item.id),['baiano']);assert.ok(get('competition-city').options.some(option=>option.value==='Salvador'));
  get('competition-city').value='Salvador';get('competition-city').listeners.change();assert.equal(get('competition-region').value,'nordeste');assert.equal(get('competition-state').value,'BA');assert.equal(get('competition-city').value,'Salvador');assert.equal(options().length,6);configure();assert.equal(get('competition-city').value,'Salvador');
  assert.equal(regions.resolveTeamUF({id:'9967',provider:'espn'}),'BA');assert.equal(regions.resolveTeamCity({id:'9967',provider:'espn'}),'Salvador');assert.equal(regions.resolveTeamCity({id:'99999999',provider:'cbf',name:'Clube apenas com UF BA',uf:'BA'}),null);
  console.log('OK real hierarchy narrows 55 competitions to 42 Brazilian, 9 Northeast state championships plus 5 national cups/divisions, then 1 Bahia state championship plus 5 national choices; Salvador preserves confirmed city/UF');
  get('competition-region').value='sudeste';get('competition-region').listeners.change();assert.equal(get('competition-state').value,'');assert.equal(get('competition-city').value,'');assert.equal(options().filter(item=>item.scope==='state').length,11);assert.ok(!get('competition-city').options.some(option=>option.value==='Salvador'));
  get('competition-area').value='Europa';get('competition-area').listeners.change();assert.equal(options().length,9);assert.equal(get('competition-region').value,'');assert.equal(get('competition-state').value,'');assert.equal(get('competition-city').value,'');assert.equal(get('competition-state-label').hidden,true);
  get('competition-area').value='';get('competition-area').listeners.change();assert.equal(options().length,55);assert.ok(changes>=7);assert.equal(JSON.stringify([...store]),before);
  console.log('OK incompatible parent selections clear state/city, international areas hide Brazilian controls, returning to all restores every tournament, and private picks/backups stay untouched');
})().catch(error=>{console.error(error);process.exitCode=1;});
