/* Read-only checks for the browser entry point and its local dependencies. */
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const problems=[],modules=new Set(),styles=new Set(),assets=new Set(),pending=[];
const relative=file=>path.relative(root,file).split(path.sep).join('/');
const read=file=>fs.readFileSync(file,'utf8');
const assert=(condition,message)=>{if(!condition)problems.push(message);};
function exactFile(file){
 const suffix=path.relative(root,file);
 if(suffix==='..'||suffix.startsWith('..'+path.sep)||path.isAbsolute(suffix))return false;
 let directory=root;
 for(const part of suffix.split(path.sep)){
  if(!fs.existsSync(directory)||!fs.statSync(directory).isDirectory()||!fs.readdirSync(directory).includes(part))return false;
  directory=path.join(directory,part);
 }
 return fs.existsSync(directory)&&fs.statSync(directory).isFile();
}
function dependency(owner,reference,kind='asset'){
 if(!reference||/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(reference)||reference.includes('${'))return null;
 let name;try{name=decodeURIComponent(reference.split(/[?#]/,1)[0]);}catch{problems.push(`${relative(owner)}: caminho local inválido.`);return null;}
 if(!name)return null;
 const file=path.resolve(name.startsWith('/')?root:path.dirname(owner),name.replace(/^\//,''));
 if(!exactFile(file)){problems.push(`${relative(owner)}: dependência local ausente ou com maiúsculas diferentes: ${reference}`);return null;}
 assets.add(file);
 if(kind==='module'&&!modules.has(file))pending.push(file);
 if(kind==='style'&&!styles.has(file)){styles.add(file);checkCSS(file);}
 return file;
}
function attributes(source){
 return Object.fromEntries([...source.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)].map(match=>[match[1].toLowerCase(),match[2]??match[3]??match[4]]));
}
function checkCSS(file){
 const source=read(file).replace(/\/\*[\s\S]*?\*\//g,'');
 for(const match of source.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)/g))dependency(file,match[1]??match[2]??match[3]);
 for(const match of source.matchAll(/@import\s+["']([^"']+)["']/g))dependency(file,match[1],'style');
}
const index=path.join(root,'index.html');
if(!exactFile(index)){console.error('FAIL index.html ausente.');process.exit(1);}
const html=read(index).replace(/<!--[\s\S]*?-->/g,''),tags=[...html.matchAll(/<([a-z][\w:-]*)\b([^>]*)>/gi)].map(match=>({tag:match[1].toLowerCase(),attrs:attributes(match[2])}));
const ids=new Set();
for(const {tag,attrs} of tags){
 if(attrs.id!==undefined){assert(Boolean(attrs.id.trim()),'index.html: ID vazio.');assert(!ids.has(attrs.id),`index.html: ID repetido: ${attrs.id}`);ids.add(attrs.id);}
 if(tag==='script'&&attrs.src)dependency(index,attrs.src,attrs.type==='module'?'module':'asset');
 if(tag==='link'&&attrs.href)dependency(index,attrs.href,attrs.rel==='stylesheet'?'style':'asset');
 if(['img','source','video','audio'].includes(tag)&&attrs.src)dependency(index,attrs.src);
 if(tag==='video'&&attrs.poster)dependency(index,attrs.poster);
 if(tag==='img')assert(attrs.alt!==undefined,'index.html: imagem sem atributo alt.');
 if(tag==='a'&&attrs.href?.startsWith('#'))assert(tags.some(node=>node.attrs.id===attrs.href.slice(1)),`index.html: âncora sem destino: ${attrs.href}`);
}
const page=tags.find(node=>node.tag==='html'),viewport=tags.find(node=>node.tag==='meta'&&node.attrs.name?.toLowerCase()==='viewport');
assert(/^pt(?:-[a-z]{2})?$/i.test(page?.attrs.lang||''),'index.html: idioma português não declarado em html[lang].');
assert(/width\s*=\s*device-width/i.test(viewport?.attrs.content||'')&&/initial-scale\s*=\s*1(?:\D|$)/i.test(viewport?.attrs.content||''),'index.html: viewport responsivo ausente ou incompleto.');
assert(!/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\D|$)/i.test(viewport?.attrs.content||''),'index.html: viewport impede ampliação pelo leitor.');
for(const id of ['site-sections-menu','club-directory-container','standings-board','standings','standings-view','standings-season','predictions-section','games','save','status','competition','season','prediction-history-details','saved-history'])assert(ids.has(id),`index.html: ponto de integração dos palpites removido: #${id}`);
assert(tags.some(node=>node.tag==='option'&&node.attrs.value==='confrontation'),'index.html: opção Real × Carlinhos × Tiba ausente.');
assert(styles.has(path.join(root,'site-layout.css')),'index.html: site-layout.css não está conectado.');
while(pending.length){
 const file=pending.shift();if(modules.has(file))continue;modules.add(file);
 const source=read(file),code=source.replace(/\/\*[\s\S]*?\*\//g,'');
 const syntax=spawnSync(process.execPath,['--check',file],{cwd:root,encoding:'utf8'});
 if(syntax.status!==0)problems.push(`${relative(file)}: JavaScript inválido.\n${(syntax.stderr||syntax.error?.message||'').trim()}`);
 const imports=[...code.matchAll(/^\s*(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/gm),...code.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)];
 for(const match of imports)dependency(file,match[1],'module');
 for(const match of code.matchAll(/['"]((?:\.\.?\/|assets\/)[^'"\r\n${}]*?\.(?:json|png|jpe?g|svg|webp|gif|avif|mp3|mp4|css|woff2?)(?:\?[^'"\r\n${}]*)?)['"]/gi))dependency(file,match[1]);
}
const template=path.join(root,'prediction-comparison.js'),siteCSS=path.join(root,'site-layout.css'),logos=path.join(root,'club-logos.js');
assert(modules.has(template),'prediction-comparison.js não está ligado ao aplicativo.');
if(exactFile(template)){
 const source=read(template);
 assert(source.includes('prediction-confrontation-columns')&&source.includes('prediction-confrontation-card'),'prediction-comparison.js: estrutura das três tabelas ausente.');
 assert(source.includes('carlinhos')&&source.includes('tiba')&&source.includes('projectStandings'),'prediction-comparison.js: cenários independentes dos participantes ausentes.');
}
if(exactFile(siteCSS)){
 const source=read(siteCSS);
 assert(source.includes('prediction-confrontation-columns')&&source.includes('prediction-confrontation-card'),'site-layout.css: estilos das tabelas dos palpites ausentes.');
 assert(/@media\s*\([^)]*(?:max-width|width\s*<=)/i.test(source),'site-layout.css: tratamento de telas estreitas ausente.');
 assert(/\[data-site-sections\]\[hidden\]/.test(source),'site-layout.css: proteção de seções ocultas removida.');
}
assert(exactFile(logos),'club-logos.js: módulo de escudos compartilhado ausente.');
if(exactFile(logos))assert(modules.has(logos),'club-logos.js existe, mas não é utilizado pelo aplicativo.');
if(problems.length){for(const problem of problems)console.error(`FAIL ${problem}`);process.exitCode=1;}
else console.log(`OK qualidade estática: ${modules.size} módulos, ${styles.size} estilos, ${assets.size} dependências locais, ${ids.size} IDs únicos, viewport/idioma e integração de palpites/escudos.`);
