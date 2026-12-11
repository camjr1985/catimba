const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Element{
 constructor(tag,doc){this.tagName=tag.toUpperCase();this.ownerDocument=doc;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.style={};this.className='';this.hidden=false;this.value='';this.ownText='';}
 set textContent(value){this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(child=>child.textContent||'').join('');}
 append(...children){this.children.push(...children);}replaceChildren(...children){this.ownText='';this.children=[...children];}
 setAttribute(name,value){this.attributes[name]=String(value);}removeAttribute(name){delete this.attributes[name];}addEventListener(name,handler){this.listeners[name]=handler;}
 scrollIntoView(){this.scrolled=true;}get classList(){return {contains:name=>this.className.split(/\s+/).includes(name)};}
}
const walk=node=>[node,...node.children.flatMap(walk)];
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
(async()=>{
 const {mountSiteNavigation}=await import('./site-navigation.js'),{renderPredictionComparison}=await import('./prediction-comparison.js'),{COMPETITION_BY_ID,competitionSeasonLabel}=await import('./competition-config.js'),{navigateArea}=await import('./news-routing.js');
 const doc={createElement(tag){return new Element(tag,this);}},menu=doc.createElement('div'),events=[];
 const nav=mountSiteNavigation(menu,{onSelect:section=>events.push(section)});nav.setActive('news');
 const controls=walk(menu),links=controls.filter(node=>node.tagName==='A');
 assert.deepEqual(links.map(node=>node.href),['?secao=news','./mercado-da-bola.html','?secao=tables','?secao=picks','?secao=tv'],'all navigation destinations remain useful real links');
 assert.equal(links.find(node=>node.href==='./mercado-da-bola.html').listeners.click,undefined,'The separate market page keeps normal browser navigation');
 assert.equal(links.find(node=>node.attributes['aria-current']==='page').attributes['aria-label'],'Notícias');
 assert.equal(links.find(node=>node.dataset.siteArea==='tables').attributes['aria-label'],'Tabelas');
 const event={button:0,preventDefault(){this.prevented=true;}};
 links.find(node=>node.textContent==='Palpites').listeners.click(event);assert.equal(event.prevented,true);
 links.find(node=>node.dataset.siteArea==='tv').listeners.click({button:0,preventDefault(){}});assert.deepEqual(events,['picks','tv']);
 links[0].listeners.click({button:0,ctrlKey:true,preventDefault(){throw Error('modified link must retain browser navigation');}});assert.deepEqual(events,['picks','tv']);
 const entry=(id,name,rank,points)=>({team:{id,displayName:name},stats:Object.entries({rank,points,gamesPlayed:37,wins:rank===1?20:15,ties:rank===1?6:5,losses:rank===1?11:17,pointDifferential:rank===1?20:5,pointsFor:50,pointsAgainst:rank===1?30:45}).map(([name,value])=>({name,value}))});
 const fixture={id:'brasileirao:2026:cbf:371',competition:'brasileirao',season:'2026',round:'38',home:'Flamengo',away:'Palmeiras'};
 const input=freeze({tables:[{entries:[entry('819','Flamengo',1,66),entry('2029','Palmeiras',2,50)]}],fixtures:[fixture],predictions:{[fixture.id]:{carlinhos:[0,0],tiba:[0,2]}},officialResults:{[fixture.id]:{state:'pre',completed:false}},season:'2026'}),before=JSON.stringify(input),view=doc.createElement('div');
 renderPredictionComparison(view,input);const columns=walk(view).filter(node=>node.className.startsWith('prediction-confrontation-card '));assert.equal(columns.length,3);
 const points=card=>walk(card).filter(node=>node.tagName==='TBODY').flatMap(node=>node.children).map(row=>row.children[2].textContent);
 assert.deepEqual(points(columns[0]),['66','50']);assert.deepEqual(points(columns[1]),['67','51']);assert.deepEqual(points(columns[2]),['66','53']);assert.equal(JSON.stringify(input),before);
 for(const card of columns)assert.equal(walk(card).filter(node=>node.dataset.clubNews==='flamengo').length,1,'the ESPN identity preserves Flamengo-RJ links despite its SP namesake');
 renderPredictionComparison(view,{...input,season:'2027'});assert.equal(walk(view).filter(node=>node.className==='prediction-confrontation-empty').length,2);assert.equal(JSON.stringify(input),before);
 const app=fs.readFileSync('app.js','utf8'),activate=/^(?:export )?function activateSiteSection\([^\n]*[\s\S]*?\r?\n\}/m.exec(app)?.[0]?.replace(/^export /,'');assert.ok(activate);
 const nodes=new Map(),field=id=>{if(!nodes.has(id))nodes.set(id,doc.createElement('div'));return nodes.get(id);};
 const areas=[['clubs-section','tables news'],['central-navigation','tables picks'],['standings-board','tables picks'],['predictions-section','picks'],['noticias','news'],['live-tv-section','tv']].map(([id,sections])=>{const node=field(id);node.dataset.siteSections=sections;return node;});
 doc.body=doc.createElement('body');doc.querySelectorAll=()=>areas;let url=new URL('https://camjr1985.github.io/catimba/?transmissao=1&cena=noticias&noticia=published-url'),exits=0,refreshes=0;
 const routingView={location:{get href(){return url.href;}},history:{replaceState(_state,_title,next){url=new URL(next);},pushState(_state,_title,next){url=new URL(next);}},addEventListener(){}};
 const sharedFunction=name=>{const single=app.match(new RegExp('^function '+name+'\\([^\\n]*\\}\\s*$','m'))?.[0],found=single||app.match(new RegExp('^function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'))?.[0];assert.ok(found,'Missing real shared dependency '+name);return found;};
 // Routing assertions remain legacy/local; the actual observer now receives
 // the empty synthetic calendar instead of being omitted from the VM slice.
 const context={publicSharedOnly:false,sharedPolicy:null,fixtures:[],sharedSelectionRevision:0,sharedSelectionFingerprint:'',sharedSelectionListeners:new Set(),document:doc,$:field,siteSection:'tables',siteNavigation:{setActive(){}},tableMatchdayController:null,broadcastController:{exit(){exits++;}},setRecordingMode(){},selectedClubContext:null,COMPETITION_BY_ID,configureCompetitions(){},changeCurrentSelection(){refreshes++;},URL,location:routingView.location,history:routingView.history,navigateArea:section=>navigateArea(section,{view:routingView})};vm.createContext(context);vm.runInContext(['canonicalSharedFixtures','sharedSelection','notifySharedSelection','syncTableMatchdayContext'].map(sharedFunction).join('\n')+'\n'+activate,context);
 vm.runInContext("activateSiteSection('news',{scroll:false,refresh:false,preserveBroadcast:true})",context);assert.equal(exits,0);assert.equal(url.searchParams.get('transmissao'),'1');assert.equal(field('noticias').hidden,false);assert.equal(field('central-navigation').hidden,true);
 vm.runInContext("activateSiteSection('picks',{scroll:false})",context);assert.equal(field('competition').value,'brasileirao');assert.equal(field('season').value,'2026');assert.equal(field('standings-view').value,'confrontation');assert.equal(url.searchParams.get('secao'),'picks');assert.equal(refreshes,1);
 context.selectedClubContext={clubId:'cbf-59116',competition:'pernambucano',season:'2026'};field('competition-region').value='sul';field('competition-state').value='RS';
 vm.runInContext("activateSiteSection('tables',{scroll:false})",context);assert.equal(field('competition').value,'pernambucano');assert.equal(field('competition-region').value,'');assert.equal(field('competition-state').value,'');assert.equal(field('standings-view').value,'real');
 assert.equal(competitionSeasonLabel('champions-league','2026'),'2026/27');assert.equal(competitionSeasonLabel('brasileirao','2026'),'2026');
 console.log('OK actual menu controls, three independent standings, known club-provider links, season isolation, deep-broadcast startup and restored club-table navigation without mutating predictions');
})().catch(error=>{console.error(error);process.exitCode=1;});
