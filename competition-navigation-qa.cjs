'use strict';
// Node-only: real navigation module/catalog and actual app competition event.
// This does not execute the app bootstrap, fetch standings or certify geometry.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const walk=node=>[node,...node.children.flatMap(walk)];
class Element{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.parentNode=null;this.dataset={};this.attributes={};this.listeners={};this.className='';this._value='';this.ownText='';this.hidden=false;this.disabled=false;this.style={};}
 append(...nodes){for(const node of nodes){if(node.parentNode)node.parentNode.children=node.parentNode.children.filter(value=>value!==node);node.parentNode=this;this.children.push(node);}if(this.tagName==='SELECT'&&!this.options.some(option=>option.value===this._value))this._value=this.options[0]?.value||'';}
 replaceChildren(...nodes){for(const child of this.children)child.parentNode=null;this.children=[];this.ownText='';this.append(...nodes);}
 set textContent(value){this.replaceChildren();this.ownText=String(value);}get textContent(){return this.ownText+this.children.map(node=>node.textContent).join('');}
 get options(){return walk(this).slice(1).filter(node=>node.tagName==='OPTION');}get selectedOptions(){return this.options.filter(node=>node.value===this.value);}
 set value(value){value=String(value);this._value=this.tagName==='SELECT'&&!this.options.some(option=>option.value===value)?'':value;}get value(){return this._value;}
 setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}removeAttribute(key){delete this.attributes[key];}
 addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);}dispatchEvent(event){for(const fn of this.listeners[event.type]||[])fn(event);return true;}click(){this.dispatchEvent({type:'click',target:this});}
 querySelectorAll(selector){return walk(this).slice(1).filter(node=>selector.startsWith('#')?node.id===selector.slice(1):selector.startsWith('.')?node.className.split(/\s+/).includes(selector.slice(1)):selector==='select'?node.tagName==='SELECT':false);}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 focus(){this.ownerDocument.activeElement=this;}scrollIntoView(){this.scrolled=true;}
}
(async()=>{
 const {mountCentralNavigation,filterCompetitionCatalog}=await import('./central-navigation.js');
 const {COMPETITIONS,COMPETITION_BY_ID,competitionSeasonLabel}=await import('./competition-config.js');
 const regions=await import('./football-regions.js');
 assert.equal(filterCompetitionCatalog().length,COMPETITIONS.length);
 assert.deepEqual(filterCompetitionCatalog('Brasileirão SÉRIE B').map(item=>item.id),['brasileirao-b']);
 assert.ok(filterCompetitionCatalog('SÉRIE B').some(item=>item.id==='paranaense-serie-b'));assert.ok(!filterCompetitionCatalog('SÉRIE B').some(item=>['brasileirao-c','brasileirao-d'].includes(item.id)));
 assert.deepEqual(filterCompetitionCatalog('Inglaterra').map(item=>item.id),['premier-league']);
 assert.deepEqual(filterCompetitionCatalog('Portugal').map(item=>item.id),['liga-portugal']);
 assert.ok(filterCompetitionCatalog('PE').length);assert.ok(filterCompetitionCatalog('PE').every(item=>item.uf==='PE'));
 assert.equal(filterCompetitionCatalog('campeonato-inexistente-qa').length,0);
 console.log('PASS real catalog search: all identities, accents, country, exact UF and single-letter division.');

 const nodes=new Map(),listeners=new Map(),events=[],requests=[],nativeChanges=[],doc={activeElement:null,defaultView:{CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}}},createElement(tag){return new Element(tag,this);},getElementById(id){if(!nodes.has(id)){const node=this.createElement('div');node.id=id;nodes.set(id,node);}return nodes.get(id);},addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},dispatchEvent(event){events.push({type:event.type,detail:event.detail});for(const fn of listeners.get(event.type)||[])fn(event);return true;}};
 const filters=doc.createElement('div'),container=doc.createElement('div');
 function select(id,options,value){const node=doc.createElement('select');node.id=id;for(const [value,text]of options.map(row=>Array.isArray(row)?row:[row,row])){const option=doc.createElement('option');option.value=value;option.setAttribute('value',value);option.textContent=text;node.append(option);}node.value=value;filters.append(node);nodes.set(id,node);return node;}
 const competition=select('competition',COMPETITIONS.map(item=>[item.id,item.label]),'premier-league');
 select('competition-area',['','Brasil','América do Sul','Europa','Mundo'],'Europa');select('competition-region',['','nordeste'],'nordeste');select('competition-state',['','PE'],'PE');select('competition-city',['','Recife'],'Recife');select('season',['2025','2026','2027'],'2026');select('standings-season',['2025','2026','2027'],'2026');select('round',['37','38'],'38');select('standings-view',['real','projection'],'projection');
 competition.addEventListener('change',()=>nativeChanges.push('existing-native-listener'));
 const navigation=mountCentralNavigation({container,filters,onNavigate:(...args)=>requests.push(args),onCompetitionChange:(selection,field)=>nativeChanges.push(field)});
 const availability=container.querySelector('.competition-navigation__availability');assert.equal(availability.textContent,'');assert.equal(availability.hidden,true,'Normal league selection has no generic paragraph before the standings');
 const app=fs.readFileSync('app.js','utf8'),start=app.indexOf("document.addEventListener('catimba:competition',event=>{");assert.ok(start>=0);const end=app.indexOf('\n});',start)+4;
 const extract=name=>{const match=app.match(new RegExp('function '+name+'\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}'));assert.ok(match,name+' boundary');return match[0];};
 const localBytes='private-local-history-and-backups-preserved';let selections=0;
 const context={document:doc,$:id=>doc.getElementById(id),COMPETITIONS,COMPETITION_BY_ID,competitionSeasonLabel,STATE_NAMES:regions.STATE_NAMES,STATE_REGIONS:regions.STATE_REGIONS,knownFootballCities:regions.knownFootballCities,names:{},leagues:{},activateSiteSection:(section,options)=>requests.push({section,options}),changeCurrentSelection(){selections++;navigation.refresh();},localStorage:{getItem:()=>localBytes,setItem(){throw Error('Competition navigation must not write history.');},removeItem(){throw Error('Competition navigation must not delete history.');}}};
 vm.createContext(context);vm.runInContext(app.match(/^function element[^\n]*$/m)[0]+'\n'+extract('syncSeasonLabels')+'\n'+extract('configureCompetitions')+'\n'+app.slice(start,end),context);
 const featuredIds=['brasileirao','libertadores','copa-brasil','brasileirao-b','sul-americana','copa-do-mundo'];
 const chips=walk(container).filter(node=>node.className==='competition-navigation__chip');assert.deepEqual(chips.map(node=>node.dataset.competition),featuredIds);
 const primary=container.querySelector('.competition-navigation__primary');assert.equal(primary.children.length,6);
 for(const button of chips){assert.equal(button.parentNode,primary,'All six featured competitions remain outside the disclosure');assert.ok(button.textContent.includes('Ver tabela'));assert.equal(button.getAttribute('aria-label'),COMPETITION_BY_ID[button.dataset.competition].label);const icons=walk(button).filter(node=>node.tagName==='SVG');assert.equal(icons.length,1);assert.equal(icons[0].getAttribute('aria-hidden'),'true');assert.equal(walk(button).filter(node=>node.tagName==='IMG').length,0,'Generic code SVGs do not depend on official badge media');}
 const categories=walk(container).filter(node=>node.className==='competition-navigation__category');assert.deepEqual(categories.map(node=>node.textContent),['Nacionais','Internacionais','Regionais e Estaduais']);assert.equal(categories[0].getAttribute('aria-pressed'),'true');
 const shortcutButtons=walk(container).filter(node=>node.dataset.standingsShortcut);assert.deepEqual(shortcutButtons.map(node=>node.dataset.standingsShortcut),['real','carlinhos','tiba']);assert.equal(walk(container).filter(node=>node===filters).length,1);
 const copa=chips.find(node=>node.dataset.competition==='copa-brasil');copa.focus();copa.click();
 assert.equal(events.at(-1).type,'catimba:competition');assert.deepEqual(events.at(-1).detail,{competition:'copa-brasil',season:'2026'});
 assert.equal(competition.value,'copa-brasil');assert.equal(doc.getElementById('competition-area').value,'Brasil');for(const id of ['competition-region','competition-state','competition-city'])assert.equal(doc.getElementById(id).value,'');
 assert.equal(doc.getElementById('standings-view').value,'real');assert.equal(copa.getAttribute('aria-pressed'),'true');assert.equal(doc.activeElement,copa);assert.equal(selections,1);assert.ok(container.textContent.includes('Mata-mata'));assert.ok(container.textContent.includes('não tem uma classificação corrida por pontos'));
 assert.equal(availability.hidden,false,'Cup format guidance remains visible');
 assert.equal(walk(container).filter(node=>node.tagName==='TABLE').length,0);assert.equal(context.localStorage.getItem('catimba:v2'),localBytes);
 console.log('PASS chips dispatch the actual motor event: clears incompatible filters, real table mode, season preserved; no fabricated cup standings or local writes.');

 const search=walk(container).find(node=>node.className==='competition-navigation__search'),results=walk(container).find(node=>node.className==='competition-navigation__results'),more=walk(container).find(node=>node.className==='competition-navigation__more');
 search.value='Portugal';search.dispatchEvent({type:'input'});assert.equal(results.children.length,1);const result=results.children[0].children[0];assert.equal(result.dataset.competition,'liga-portugal');result.focus();result.click();
 assert.equal(competition.value,'liga-portugal');assert.equal(doc.getElementById('competition-area').value,'Europa');assert.equal(doc.getElementById('season').selectedOptions[0].textContent,'2026/27');assert.equal(result.getAttribute('aria-pressed'),'true');assert.equal(doc.activeElement,result);assert.equal(results.children[0].children[0],result);
 assert.equal(availability.textContent,'');assert.equal(availability.hidden,true,'A loaded league does not keep a stale cup or generic notice');
 assert.equal(navigation.selectCompetition('champions-league'),true);assert.equal(competition.value,'champions-league');assert.equal(container.querySelector('.competition-navigation').getAttribute('aria-busy'),'false');
 assert.equal(availability.hidden,false);assert.ok(availability.textContent.includes('Grupos e fases'));
 const before=events.length;assert.equal(navigation.selectCompetition('not-a-catalog-id'),false);assert.equal(events.length,before);
 const makeBlank=vm.runInNewContext(app.match(/^const blankState[^\n]*$/m)[0]+';blankState;');
 for(const saved of [false,true]){const state=JSON.parse(JSON.stringify(makeBlank()));if(saved){state.predictions['brasileirao:2026:cbf:371']={carlinhos:[0,0],tiba:[2,1]};state.champions.tiba='Palmeiras';state.tournamentChampions['copa-brasil:2026']={carlinhos:'Grêmio'};}const raw=JSON.stringify(state);context.state=state;for(const id of ['brasileirao','copa-brasil','libertadores'])assert.equal(navigation.selectCompetition(id),true);assert.equal(JSON.stringify(context.state),raw,`${saved?'Saved':'Blank'} state stays intact while the actual motor callback changes selection`);assert.equal(context.localStorage.getItem('catimba:v2'),localBytes);}
 search.value='campeonato-inexistente-qa';search.dispatchEvent({type:'input'});assert.ok(results.textContent.includes('Nenhum campeonato encontrado'));
 search.value='';search.dispatchEvent({type:'input'});assert.deepEqual(results.children.map(row=>row.children[0].dataset.competition),['brasileirao-c','brasileirao-d']);assert.equal(more.hidden,true);
 const regional=categories.find(node=>node.dataset.competitionCategory==='regional');regional.focus();regional.click();assert.equal(regional.getAttribute('aria-pressed'),'true');assert.equal(doc.activeElement,regional);assert.equal(results.children.length,8);assert.equal(more.hidden,false);more.click();assert.equal(results.children.length,16);assert.ok(results.children.every(row=>COMPETITION_BY_ID[row.children[0].dataset.competition].scope==='state'));
 const international=categories.find(node=>node.dataset.competitionCategory==='international');international.click();assert.equal(results.children.length,8);more.click();const expectedInternational=COMPETITIONS.filter(item=>item.scope!=='state'&&item.region!=='Brasil'&&!featuredIds.includes(item.id)).map(item=>item.id).sort();assert.deepEqual(results.children.map(row=>row.children[0].dataset.competition).sort(),expectedInternational);assert.equal(more.hidden,true);
 search.value='PE';search.dispatchEvent({type:'input'});assert.ok(categories.every(node=>node.getAttribute('aria-pressed')==='false'),'Text search covers every category instead of pretending a category still limits it');assert.ok(results.children.every(row=>COMPETITION_BY_ID[row.children[0].dataset.competition].uf==='PE'));
 competition.dispatchEvent({type:'change'});assert.deepEqual(nativeChanges,['existing-native-listener','competition']);
 console.log('PASS six original-SVG tiles, named categories and cumulative lists; global search, focus/identity, split-season labels, blank/saved state, real callbacks and existing native listeners remain useful.');
 for(const button of shortcutButtons)button.click();walk(container).find(node=>node.className==='prediction-history-link').click();assert.deepEqual(requests.filter(Array.isArray).map(row=>row[0]),['brasileirao-real','brasileirao-carlinhos','brasileirao-tiba','history']);
 navigation.selectCompetition('brasileirao');assert.equal(availability.hidden,true);assert.equal(availability.textContent,'');
 const dispatch=doc.dispatchEvent;try{doc.dispatchEvent=()=>true;assert.equal(navigation.selectCompetition('copa-brasil'),true);assert.equal(availability.hidden,false);assert.equal(availability.textContent,'Abrindo Copa do Brasil…');assert.equal(container.querySelector('.competition-navigation').getAttribute('aria-busy'),'true');}finally{doc.dispatchEvent=dispatch;}
 navigation.selectCompetition('copa-brasil');assert.equal(availability.hidden,false);assert.ok(availability.textContent.includes('Mata-mata'));assert.equal(container.querySelector('.competition-navigation').getAttribute('aria-busy'),'false');
 const unavailable=doc.createElement('div');mountCentralNavigation({container:unavailable});assert.ok(walk(unavailable).filter(node=>['competition-navigation__chip','competition-navigation__category'].includes(node.className)).every(node=>node.disabled));assert.ok(unavailable.textContent.includes('não está disponível neste painel'));
 assert.equal(unavailable.querySelector('.competition-navigation__availability').hidden,false);
 console.log('PASS legacy prediction/history actions and unavailable filter state are preserved. No network or browser executed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
