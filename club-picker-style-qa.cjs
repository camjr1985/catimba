/* Static cascade regression for the repeated-select-chevron defect.
   This models the local selectors and background declarations used by these
   fixtures; it does not claim to render layout or replace browser QA. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ROOT=__dirname;

function splitTop(source,delimiter){
 const result=[];let start=0,quote='',depth=0,brackets=0;
 for(let i=0;i<source.length;i++){
  const c=source[i];if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}
  if(c==='"'||c==="'"){quote=c;continue;}if(c==='(')depth++;else if(c===')')depth--;else if(c==='[')brackets++;else if(c===']')brackets--;
  else if(c===delimiter&&!depth&&!brackets){result.push(source.slice(start,i).trim());start=i+1;}
 }
 result.push(source.slice(start).trim());return result.filter(Boolean);
}
function rulesFrom(source,conditions=[]){
 source=source.replace(/\/\*[\s\S]*?\*\//g,'');const result=[];let start=0,quote='',depth=0,open=-1;
 assert.doesNotMatch(source,/@import\s/,'CSS imports must be included explicitly in this cascade model');
 for(let i=0;i<source.length;i++){
  const c=source[i];if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}if(c==='"'||c==="'"){quote=c;continue;}
  if(c==='{'){if(depth++===0)open=i;}
  else if(c==='}'){
   assert.ok(depth>0,'Unexpected CSS closing brace');if(--depth)continue;
   const selector=source.slice(start,open).trim(),body=source.slice(open+1,i);start=i+1;
   if(/^@(media|supports)\b/.test(selector))result.push(...rulesFrom(body,[...conditions,selector]));
   else if(!selector.startsWith('@'))result.push({selectors:splitTop(selector,','),conditions,declarations:splitTop(body,';').map(entry=>{
    const colon=entry.indexOf(':');if(colon<0)return null;let value=entry.slice(colon+1).trim();const important=/!important\s*$/i.test(value);value=value.replace(/!important\s*$/i,'').trim();return {property:entry.slice(0,colon).trim(),value,important};
   }).filter(Boolean)});
  }
 }
 assert.equal(depth,0,'Unclosed CSS block');assert.equal(quote,'','Unclosed CSS quote');return result;
}
function selectorsParts(selector){
 const parts=[];let buffer='',quote='',depth=0,brackets=0,pending=' ';
 const flush=()=>{if(buffer.trim()){parts.push({compound:buffer.trim(),before:parts.length?pending:null});buffer='';pending=' ';}};
 for(let i=0;i<selector.length;i++){
  const c=selector[i];if(quote){buffer+=c;if(c==='\\')buffer+=selector[++i]||'';else if(c===quote)quote='';continue;}
  if(c==='"'||c==="'"){quote=c;buffer+=c;continue;}if(c==='(')depth++;else if(c===')')depth--;else if(c==='[')brackets++;else if(c===']')brackets--;
  if(!depth&&!brackets&&c==='>'){flush();pending='>';}
  else if(!depth&&!brackets&&/\s/.test(c)){flush();}
  else buffer+=c;
 }
 flush();return parts;
}
function tokens(compound){
 const list=[];let i=0;
 while(i<compound.length){
  const rest=compound.slice(i);let m;
  if((m=/^(\*|[a-z][\w-]*)/i.exec(rest))){list.push({kind:'tag',value:m[0]});i+=m[0].length;}
  else if((m=/^([.#])([\w-]+)/.exec(rest))){list.push({kind:m[1]==='#'?'id':'class',value:m[2]});i+=m[0].length;}
  else if(rest[0]==='['){let j=i+1,quote='';for(;j<compound.length;j++){const c=compound[j];if(quote){if(c==='\\')j++;else if(c===quote)quote='';}else if(c==='"'||c==="'")quote=c;else if(c===']')break;}list.push({kind:'attr',value:compound.slice(i+1,j)});i=j+1;}
  else if((m=/^(:{1,2})([\w-]+)/.exec(rest))){i+=m[0].length;let args=null;if(compound[i]==='('){let level=1,start=++i,quote='';for(;i<compound.length&&level;i++){const c=compound[i];if(quote){if(c==='\\')i++;else if(c===quote)quote='';}else if(c==='"'||c==="'")quote=c;else if(c==='(')level++;else if(c===')')level--;}args=compound.slice(start,i-1);}list.push({kind:m[1]==='::'?'pseudo-element':'pseudo',value:m[2],args});}
  else return null; // No sibling combinators or CSS nesting occur on these fixtures.
 }
 return list;
}
function specificity(selector){
 const score=[0,0,0];for(const part of selectorsParts(selector))for(const token of tokens(part.compound)||[]){
  if(token.kind==='id')score[0]++;else if(token.kind==='class'||token.kind==='attr')score[1]++;
  else if(token.kind==='tag'&&token.value!=='*'||token.kind==='pseudo-element')score[2]++;
  else if(token.kind==='pseudo'){
   if(token.value==='where')continue;
   if(['not','is','has'].includes(token.value)){const best=splitTop(token.args||'',',').map(specificity).sort(compare).at(-1)||[0,0,0];for(let j=0;j<3;j++)score[j]+=best[j];}
   else score[1]++;
  }
 }return score;
}
function compare(a,b){for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0;}
function matchesCompound(compound,node){
 const parsed=tokens(compound);if(!parsed)return false;
 return parsed.every(t=>{
  if(t.kind==='tag')return t.value==='*'||t.value.toLowerCase()===node.tag;
  if(t.kind==='id')return node.attrs.id===t.value;
  if(t.kind==='class')return node.classes.has(t.value);
  if(t.kind==='attr'){const m=/^([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?\s*$/.exec(t.value);return !!m&&Object.hasOwn(node.attrs,m[1])&&(m[2]===undefined&&m[3]===undefined&&m[4]===undefined||node.attrs[m[1]]===(m[2]??m[3]??m[4]));}
  if(t.kind==='pseudo-element')return false;
  if(t.value==='not')return !splitTop(t.args,',').some(s=>matchesSelector(s,node));
  if(t.value==='is'||t.value==='where')return splitTop(t.args,',').some(s=>matchesSelector(s,node));
  if(t.value==='root')return !node.parent;
  if(t.value==='disabled')return Object.hasOwn(node.attrs,'disabled');
  return node.states.has(t.value); // Hover/focus are absent unless a fixture enables them.
 });
}
function matchesSelector(selector,node){
 const parts=selectorsParts(selector);function matchAt(index,current){
  if(!current||!matchesCompound(parts[index].compound,current))return false;if(index===0)return true;
  if(parts[index].before==='>')return matchAt(index-1,current.parent);
  for(let parent=current.parent;parent;parent=parent.parent)if(matchAt(index-1,parent))return true;return false;
 }return !!parts.length&&matchAt(parts.length-1,node);
}
function active(conditions,width,dvh=false){return conditions.every(condition=>{
 if(condition.startsWith('@supports'))return condition.includes('100dvh')?dvh:true;
 if(/prefers-reduced-motion/.test(condition))return false;
 for(const m of condition.matchAll(/\((min|max)-width:\s*(\d+)px\)/g))if(m[1]==='max'&&width>+m[2]||m[1]==='min'&&width<+m[2])return false;
 return true;
});}
function background(value){
 // A background shorthand resets omitted longhands to their INITIAL values.
 const result={'background-color':'transparent','background-image':'none','background-repeat':'repeat','background-position':'0% 0%','background-size':'auto auto'};
 const words=[];let token='',depth=0,quote='';for(let i=0;i<value.length;i++){const c=value[i];if(quote){token+=c;if(c==='\\')token+=value[++i]||'';else if(c===quote)quote='';continue;}if(c==='"'||c==="'"){quote=c;token+=c;continue;}if(c==='(')depth++;else if(c===')')depth--;if(!depth&&(/\s/.test(c)||c==='/')){if(token){words.push(token);token='';}if(c==='/')words.push('/');}else token+=c;}if(token)words.push(token);
 const position=[],size=[];let afterSlash=false;for(const word of words){
  if(word==='/'){afterSlash=true;continue;}
  if(/^(?:url|(?:repeating-)?(?:linear|radial|conic)-gradient)\(/i.test(word)||word==='none')result['background-image']=word;
  else if(/^(?:no-repeat|repeat|repeat-x|repeat-y|space|round)$/.test(word))result['background-repeat']=word;
  else if(/^(?:#[\da-f]{3,8}|transparent|(?:rgba?|hsla?)\(.+\)|var\(.+\))$/i.test(word))result['background-color']=word;
  else if(!/^(?:fixed|local|scroll|border-box|padding-box|content-box)$/.test(word))(afterSlash?size:position).push(word);
 }if(position.length)result['background-position']=position.join(' ');if(size.length)result['background-size']=size.join(' ');return result;
}
function cascade(rules,node,width=390,cache=new Map()){
 if(cache.has(node))return cache.get(node);
 const winners=new Map();let order=0;
 for(const rule of rules){if(!active(rule.conditions,width))continue;const matching=rule.selectors.filter(s=>matchesSelector(s,node));if(!matching.length)continue;
  const spec=matching.map(specificity).sort(compare).at(-1);
  for(const declaration of rule.declarations){order++;const values=declaration.property==='background'?background(declaration.value):{[declaration.property]:declaration.value};
   for(const [property,value]of Object.entries(values)){const rank=[+declaration.important,...spec,order],old=winners.get(property);if(!old||compare(rank,old.rank)>=0)winners.set(property,{value,rank});}
  }
 }
 // Custom properties inherit their computed value. Resolve at the element that
 // declares the variable, not by replacing strings with a global root palette.
 const parent=()=>node.parent?cascade(rules,node.parent,width,cache):null;
 function resolve(value,stack=[]){
  if(value===undefined)return undefined;
  let start=value.indexOf('var(');
  while(start>=0){
   let depth=1,end=start+4;for(;end<value.length&&depth;end++){if(value[end]==='(')depth++;else if(value[end]===')')depth--;}
   assert.equal(depth,0,`Unclosed CSS variable in ${value}`);
   const [key,...fallback]=splitTop(value.slice(start+4,end-1),',');assert.match(key,/^--[\w-]+$/,'Invalid custom property name');
   let replacement=custom(key,stack);if(replacement===undefined&&fallback.length)replacement=resolve(fallback.join(','),stack);
   if(replacement===undefined)return undefined;
   value=value.slice(0,start)+replacement+value.slice(end);start=value.indexOf('var(');
  }return value;
 }
 function custom(property,stack=[]){
  if(stack.some(entry=>entry.node===node&&entry.property===property))return undefined;
  const raw=winners.get(property)?.value;
  if(raw===undefined||raw==='inherit'||raw==='unset')return parent()?.custom(property,stack);
  if(raw==='initial')return undefined;
  return resolve(raw,[...stack,{node,property}]);
 }
 const result={custom,get(property){
  if(property.startsWith('--'))return custom(property);
  const raw=winners.get(property)?.value;
  if(raw==='inherit'||raw===undefined&&property==='color')return parent()?.get(property)??'#000';
  const value=resolve(raw);if(value==='currentColor'&&property!=='color')return result.get('color');return value;
 }};
 cache.set(node,result);return result;
}
function element(tag,parent=null,{classes='',attrs={},states=[]}={}){return {tag,parent,classes:new Set(classes.split(/\s+/).filter(Boolean)),attrs,states:new Set(states)};}
function clubFixture(section){
 const html=element('html'),body=element('body',html,{attrs:{'data-site-section':section}}),main=element('main',body,{attrs:{id:'main-content'}}),heading=element('div',main,{classes:'editorial-heading'}),picker=element('details',heading,{classes:'club-selection',attrs:{id:'club-selection',open:''}}),area=element('section',picker,{attrs:{id:'clubs-section'}}),clubs=element('div',area,{classes:'news-clubs'}),advanced=element('details',clubs,{classes:'news-club-filter-details',attrs:{open:''}}),fields=element('div',advanced,{classes:'news-club-filters'}),label=element('label',fields),select=element('select',label),grid=element('div',clubs,{classes:'news-club-grid'}),button=element('button',grid,{classes:'news-club-button',attrs:{'aria-pressed':'true'}}),span=element('span',button),small=element('small',span);return {select,grid,button,small};
}
function editorialFixture(){const html=element('html'),body=element('body',html,{attrs:{'data-site-section':'news'}}),main=element('main',body,{attrs:{id:'main-content'}}),area=element('section',main,{classes:'news-section',attrs:{id:'noticias'}}),root=element('div',area,{classes:'news-room'}),toolbar=element('div',root,{classes:'news-toolbar'}),details=element('details',toolbar,{classes:'news-filter-details',attrs:{open:''}}),fields=element('div',details,{classes:'news-filter-fields'}),label=element('label',fields);return element('select',label);}
function shortcutFixture(){
 const html=element('html'),body=element('body',html,{attrs:{'data-site-section':'news'}}),main=element('main',body,{attrs:{id:'main-content'}}),root=element('div',main,{classes:'news-room'}),coverage=element('nav',root,{classes:'news-coverage'}),coverageLink=element('a',coverage,{attrs:{'aria-current':'page'},states:['focus-visible']}),shortcuts=element('nav',root,{classes:'news-club-shortcuts'}),rail=element('div',shortcuts,{classes:'news-club-shortcuts-links'}),clubLink=element('a',rail,{attrs:{'aria-current':'page'},states:['focus-visible']}),name=element('span',clubLink),all=element('button',shortcuts,{classes:'news-club-shortcuts-all',states:['focus-visible']});return {coverage,coverageLink,shortcuts,rail,clubLink,name,all};
}

const index=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const files=[...index.matchAll(/<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="([^"]+)")[^>]*>/g)].map(m=>m[1].split('?')[0]);
assert.ok(files.length>0,'No stylesheets found in index');
const rules=files.flatMap(file=>{assert.ok(!/^(?:https?:|\/\/)/.test(file),'External stylesheet missing from static cascade');return rulesFrom(fs.readFileSync(path.resolve(ROOT,file),'utf8'));});

// Test the model against the actual failure mechanism, not a property-presence regex.
const newsSelect=clubFixture('news').select;
const broken=rulesFrom('select{background:#151515 url("chevron.svg") no-repeat right 12px center}body[data-site-section="news"] input,body[data-site-section="news"] select{background:#fff}body[data-site-section="news"] select{background-image:url("black-chevron.svg")}');
const before=cascade(broken,newsSelect);
assert.equal(before.get('background-repeat'),'repeat');assert.equal(before.get('background-position'),'0% 0%');assert.equal(before.get('background-size'),'auto auto');assert.match(before.get('background-image'),/black-chevron/);
assert.deepEqual(specificity('body[data-site-section="news"] select'),[0,1,2]);
assert.deepEqual(specificity('body .club-selection select'),[0,1,2]);
assert.equal(cascade(rulesFrom('select{background-repeat:no-repeat!important}body select{background-repeat:repeat}'),newsSelect).get('background-repeat'),'no-repeat');
assert.equal(cascade(rulesFrom('body select{background-repeat:repeat}body select{background-repeat:no-repeat}'),newsSelect).get('background-repeat'),'no-repeat');
assert.equal(cascade(rulesFrom(':root{--surface:#fff;--ink:#111;--label:var(--ink)}body{--ink:#222}select{color:var(--label);background-color:var(--missing,var(--surface))}'),newsSelect).get('color'),'#111','Inherited aliases keep their value computed on the declaring root');
assert.equal(cascade(rulesFrom(':root{--loop:var(--loop)}select{color:var(--loop,#111)}'),newsSelect).get('color'),'#111','Invalid custom properties use the declared fallback');
console.log('OK model reproduces color-shorthand reset plus image-only override, importance, specificity and source order.');

for(const [name,target]of [['News club picker',newsSelect],['News editorial filters',editorialFixture()],['Tables club picker',clubFixture('tables').select]])for(const width of [240,390,768,1280]){
 const style=cascade(rules,target,width);assert.match(style.get('background-image'),/^url\(/,`${name} has no chevron image`);assert.equal(style.get('background-repeat'),'no-repeat',`${name} repeats its chevron at ${width}px`);assert.equal(style.get('background-position'),'right 12px center',`${name} chevron position`);assert.equal(style.get('background-size'),'12px 8px',`${name} chevron size`);
}
console.log('OK effective select cascade in News club picker, News filters and Tables club picker at 240/390/768/1280px.');

function rgb(value){const hex=value.replace(/^#/,'');assert.match(hex,/^(?:[\da-f]{3}|[\da-f]{6})$/i,`Unsupported contrast color ${value}`);const expanded=hex.length===3?[...hex].map(c=>c+c).join(''):hex;return expanded.match(/../g).map(pair=>parseInt(pair,16)/255);}
function luminance(color){return color.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);}
for(const section of ['news','tables']){
 const fixture=clubFixture(section),backgroundColor=cascade(rules,fixture.button).get('background-color'),meta=cascade(rules,fixture.small),textColor=meta.get('color');let opacity=1;
 for(let node=fixture.small;node;node=node.parent)opacity*=Number(cascade(rules,node).get('opacity')??1);
 const bg=rgb(backgroundColor),fg=rgb(textColor).map((v,i)=>v*opacity+bg[i]*(1-opacity)),a=luminance(bg),b=luminance(fg),contrast=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 assert.ok(contrast>=4.5,`${section} selected club metadata contrast ${contrast.toFixed(2)}:1 is below 4.5:1`);
 for(const width of [240,320,390,600])assert.equal(cascade(rules,fixture.grid,width).get('grid-template-columns'),'minmax(0,1fr)',`${section} club results need one readable column at ${width}px`);
 console.log(`OK ${section} selected metadata contrast ${contrast.toFixed(2)}:1 and single-column mobile club results.`);
}
const shortcuts=shortcutFixture();
const defaultPixels=value=>{assert.match(value||'',/^\d*\.?\d+(?:px|rem)$/,'Expected a px/rem length in the navigation contract');return parseFloat(value)*(value.endsWith('rem')?16:1);};
for(const width of [240,320,390,768,1280]){
 const style=node=>cascade(rules,node,width),coverage=style(shortcuts.coverage),rail=style(shortcuts.rail);
 assert.equal(coverage.get('flex-wrap'),'wrap',`Coverage links must wrap at ${width}px`);
 assert.match(style(shortcuts.shortcuts).get('grid-template-columns'),/^minmax\(0,1fr\)(?: auto)*$/,'The shortcut header needs a shrinkable title track');
 assert.equal(rail.get('display'),'grid',`Club shortcuts use a wrapping crest grid at ${width}px`);
 assert.equal(rail.get('grid-template-columns'),'repeat(auto-fit,minmax(44px,1fr))','Every crest keeps a reachable 44px track');
 assert.equal(rail.get('overflow-x'),'visible',`No horizontal club rail at ${width}px`);
 assert.equal(rail.get('min-width'),'0');assert.equal(rail.get('max-width'),'100%');
 assert.equal(style(shortcuts.name).get('position'),'absolute');assert.equal(style(shortcuts.name).get('width'),'1px');assert.equal(style(shortcuts.name).get('white-space'),'nowrap','The full name stays in the accessible link while the grid displays its crest');
 for(const control of [shortcuts.coverageLink,shortcuts.clubLink,shortcuts.all]){
  const controlStyle=style(control);assert.ok(defaultPixels(controlStyle.get('min-height'))>=44,'Navigation targets need at least 44px height');
  assert.ok(defaultPixels(controlStyle.get('font-size'))>=14,'Navigation names need at least 14px at the default root size');
  const outline=controlStyle.get('outline');assert.match(outline,/^3px solid #[\da-f]{3,6}$/i,'Keyboard focus needs a visible 3px ring');
  const ring=luminance(rgb(outline.split(' ').at(-1))),surface=luminance(rgb(controlStyle.get('--catimba-surface')||'#fff'));
  assert.ok((Math.max(ring,surface)+.05)/(Math.min(ring,surface)+.05)>=3,'Focus ring needs at least 3:1 contrast against the surrounding surface');
 }
 for(const selected of [shortcuts.coverageLink,shortcuts.clubLink]){
  const selectedStyle=style(selected),background=selectedStyle.get('background-color'),bg=luminance(rgb(background==='transparent'?selectedStyle.get('--catimba-background'):background)),fg=luminance(rgb(selectedStyle.get('color')));
  assert.ok((Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)>=4.5,'Active navigation needs readable foreground/background contrast');
 }
}
console.log('OK coverage wraps, club crests form a non-scrolling grid, names remain accessible, targets are 44px or larger, and active/focus states are readable at 240–1280px.');
console.log('Club-picker CSS regression passed. Actual geometry remains a separate browser check.');
