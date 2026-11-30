const assert=require('node:assert/strict'),fs=require('node:fs');
class Element{
 constructor(tag,document){this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.attributes={};this.listeners={};this.dataset={};this.value='';this.ownText='';}
 set textContent(value){this.ownText=String(value);this.children=[];}get textContent(){return this.ownText+this.children.map(child=>child.textContent||'').join('');}
 append(...nodes){this.children.push(...nodes);if(this.tagName==='SELECT'&&this.children.length===1)this.value=nodes[0].value;}
 replaceChildren(...nodes){this.children=[];this.ownText='';if(this.tagName==='SELECT')this.value='';this.append(...nodes);}setAttribute(key,value){this.attributes[key]=value;}addEventListener(name,handler){this.listeners[name]=handler;}
}
const walk=node=>[node,...node.children.flatMap(walk)];
(async()=>{
 const reports=JSON.parse(fs.readFileSync('official-state-documents-data.json','utf8')),cbf=JSON.parse(fs.readFileSync('official-borderos-data.json','utf8')),uefa=JSON.parse(fs.readFileSync('uefa-reports-data.json','utf8'));
 global.fetch=async url=>({ok:true,json:async()=>structuredClone(String(url).includes('uefa-reports-data.json')?uefa:String(url).includes('official-state-documents-data.json')?reports:cbf)});
 const {NEWS_CLUBS,findNewsClub}=await import('./news-clubs.js?v=20261130-todas-series');
 const {mountOfficialBorderos}=await import('./borderos-panel.js'),listeners={},document={createElement(tag){return new Element(tag,this);},addEventListener(name,handler){listeners[name]=handler;}},container=document.createElement('div');
 const mounted=await mountOfficialBorderos(container);
 const all=()=>walk(container),cards=()=>all().filter(node=>node.className==='borderos-panel__card'),field=label=>all().find(node=>node.attributes['aria-label']===label);
 assert.ok(cards().length>0&&cards().length<=40);assert.equal(field('Clube').children.length,NEWS_CLUBS.length+1);assert.ok(container.textContent.includes('21 com renda publicada/transcrita'));
 const region=field('Região do clube');region.value='nordeste';region.listeners.change();
 const uf=field('Estado do clube');uf.value='PE';uf.listeners.change();
 const competition=field('Campeonato');competition.value='pernambucano';competition.listeners.change();assert.equal(cards().length,5);assert.ok(cards().every(card=>card.textContent.includes('Campeonato Pernambucano 2026')));
 const club=field('Clube');club.value=findNewsClub('Náutico',{uf:'PE'}).id;club.listeners.change();assert.equal(cards().length,1);assert.ok(cards()[0].textContent.includes('24.605'));assert.ok(cards()[0].textContent.includes('1.257.260,00'));
 const links=all().filter(node=>node.tagName==='A');assert.ok(links.some(node=>node.href==='https://sportrecife.com.br/wp-content/uploads/2026/03/RELATORIO-DE-JOGO-Sport-x-Nautico-FINAL-PE_V1.pdf'));assert.ok(links.every(node=>node.target==='_blank'&&node.rel==='noopener noreferrer'));
 const maguary=findNewsClub('Maguary',{uf:'PE'});club.value=maguary.id;club.listeners.change();assert.equal(cards().length,0);assert.ok(container.textContent.includes('ausência nesta consulta não significa'));assert.ok(all().some(node=>node.href==='https://www.fpf-pe.com.br/pt/competicoes'));
 listeners['catimba:borderos-club']({detail:{clubId:findNewsClub('Náutico',{uf:'PE'}).id,competition:'pernambucano',season:'2026'}});assert.equal(cards().length,1);assert.equal(field('Clube').value,findNewsClub('Náutico',{uf:'PE'}).id);assert.equal(mounted.selectClub('invalid'),false);
 const scope=field('Escopo dos documentos');scope.value='champions';scope.listeners.change();assert.ok(field('Clube').children.length>36);assert.equal(cards().length,40);assert.ok(region.disabled&&uf.disabled);assert.ok(cards().every(card=>card.textContent.includes('Não publicada pela UEFA')));
 assert.ok(all().filter(node=>node.tagName==='LABEL'&&/^(Região do clube|Estado do clube)/.test(node.textContent)).every(node=>node.hidden===true));
 field('Clube').value='uefa-50051';field('Clube').listeners.change();assert.ok(cards().some(card=>card.textContent.includes('76.176')));assert.ok(cards().every(card=>card.textContent.includes('2026/27')));
 const season=field('Temporada dos documentos');season.value='2025';season.listeners.change();assert.ok(cards().every(card=>card.textContent.includes('2025/26')));
 console.log('OK whole Brazilian catalogue, unknown-report source links, NE→PE→Pernambucano→Náutico, club-navigation event and UEFA exact seasons/IDs/attendance-only values.');
})().catch(error=>{console.error(error);process.exitCode=1;});
