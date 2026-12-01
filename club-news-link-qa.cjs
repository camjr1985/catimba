const assert=require('node:assert/strict');
class Element{
 constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.attributes={};this.dataset={};this.listeners={};this.style={};this.className='';this.ownText='';this.hidden=false;}
 set textContent(value){this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(node=>node.textContent??String(node)).join('');}
 append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.ownText='';this.children=[...nodes];}
 setAttribute(name,value){this.attributes[name]=String(value);}addEventListener(name,listener){this.listeners[name]=listener;}
}
const descendants=node=>[node,...node.children.filter(child=>child instanceof Element).flatMap(descendants)];
const deepFreeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.freeze(value);Object.values(value).forEach(deepFreeze);}return value;};
(async()=>{
 const {createClubNewsButton}=await import('./club-news-link.js');
 const {renderChampionshipStandings}=await import('./championship-standings.js');
 const {NEWS_CLUBS}=await import('./news-clubs.js');
 const {getClubLogoSources}=await import('./club-logos.js');
 const events=[],document={createElement(tag){return new Element(tag,this);},dispatchEvent(event){events.push(event);}};
 for(const club of NEWS_CLUBS){const identity=club.cbfId?{provider:'cbf',teamId:club.cbfId,uf:club.uf}:club.geId?{provider:'ge',teamId:club.geId,uf:club.uf}:club.fpfId?{provider:'fpf',teamId:club.fpfId,uf:club.uf}:{uf:club.uf};const button=createClubNewsButton(document,club.name,identity);assert.ok(button,`${club.id} resolves its provider identity`);assert.equal(button.type,'button');assert.equal(button.dataset.clubNews,club.id);const logo=button.children[0],image=descendants(logo).find(node=>node.tagName==='IMG'),sources=getClubLogoSources(club);assert.equal(logo.attributes['data-club-logo'],club.id);assert.equal(logo.children[0].hidden,false);if(sources.length){assert.equal(image.src,sources[0]);assert.equal(logo.attributes['data-logo-state'],'loading');}else{assert.equal(image,undefined);assert.equal(logo.attributes['data-logo-state'],'fallback');}assert.ok(button.textContent.includes(club.name));button.listeners.click();assert.equal(events.at(-1).type,'catimba:club-news');assert.equal(events.at(-1).detail.clubId,club.id);}
 for(const name of ['Flamengo','Santos','Botafogo','Fluminense','América','Operário'])assert.equal(createClubNewsButton(document,name),null,`${name} requires a state or provider identity`);
 assert.equal(createClubNewsButton(document,'Flamengo',{provider:'espn',teamId:'819',uf:'RJ'}).dataset.clubNews,'flamengo');
 assert.equal(createClubNewsButton(document,'Botafogo',{provider:'cbf',teamId:'56654',uf:'SP'}).dataset.clubNews,'cbf-56654');
 assert.equal(createClubNewsButton(document,'Botafogo',{provider:'cbf',teamId:'63524',uf:'PB'}).dataset.clubNews,'cbf-63524');
 assert.equal(createClubNewsButton(document,'Botafogo',{provider:'cbf',teamId:'63524',uf:'RJ'}),null);
 assert.equal(createClubNewsButton(document,'Clube desconhecido da fixture'),null);assert.equal(createClubNewsButton(document,'Manchester United').dataset.clubNews,'world-espn-360');
 assert.equal(createClubNewsButton(document,'Juventus',{provider:'espn',teamId:'111'}).dataset.clubNews,'world-espn-111');
 const alias=createClubNewsButton(document,'Athletico Paranaense');assert.equal(alias.dataset.clubNews,'athletico-pr');const aliasLogo=alias.children[0],aliasImage=descendants(aliasLogo).find(node=>node.tagName==='IMG'),aliasSources=getClubLogoSources('athletico-pr');aliasImage.listeners.load();assert.equal(aliasLogo.attributes['data-logo-state'],'loaded');assert.equal(aliasLogo.children[0].hidden,true);for(let index=0;index<aliasSources.length;index++)aliasImage.listeners.error();assert.equal(aliasLogo.attributes['data-logo-state'],'fallback');assert.equal(aliasImage.hidden,true);assert.equal(aliasLogo.children[0].hidden,false);assert.ok(aliasLogo.title.includes('PR'));assert.ok(alias.textContent.includes('Athletico Paranaense'));
 console.log('OK the actual table helper exposes each known club crest/name and dispatches a validated club ID without interpreting unknown clubs');
 const data=deepFreeze({kind:'tables',label:'Brasileirão',season:'2025',completed:true,champion:{teamName:'Flamengo',teamId:'819',sourceUrl:'https://www.espn.com.br/'},tables:[{name:'Tabela',rows:[{teamName:'Flamengo',teamId:'819',rank:1,points:80,qualification:'Libertadores',qualified:true},{teamName:'Estudiantes',teamId:'8',rank:2,points:70}]}]});
 const before=JSON.stringify(data),container=document.createElement('div');renderChampionshipStandings(container,data);
 const links=descendants(container).filter(node=>node.className==='team-news-link');assert.equal(links.length,2);assert.equal(links[0].dataset.clubNews,'flamengo');assert.ok(container.textContent.includes('🏆'));assert.ok(container.textContent.includes('Estudiantes'));assert.equal(JSON.stringify(data),before);links[0].listeners.click();assert.equal(events.at(-1).detail.clubId,'flamengo');
 console.log('OK generic standings render the club shortcut, preserve the championship trophy and foreign club text, and never mutate source rows');
 const final=deepFreeze({kind:'knockout',label:'Copa do Brasil',season:'2026',finalClassification:[{rank:1,teamName:'Palmeiras',stage:'Final',qualification:'Campeão'},{rank:2,teamName:'Grêmio',stage:'Final',qualification:'Vice'}]});renderChampionshipStandings(container,final);
 const finalists=descendants(container).filter(node=>node.className==='team-news-link');assert.deepEqual(finalists.map(node=>node.dataset.clubNews),['palmeiras','gremio']);assert.ok(container.textContent.includes('🏆'));
 console.log('OK the final classification offers both clubs and keeps the champion trophy');
})().catch(error=>{console.error(error);process.exitCode=1;});
