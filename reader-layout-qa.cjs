/* Static CSS cascade checks, not a browser or geometry certification. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=__dirname;

// Reuse the repository's selector/specificity model instead of maintaining a
// second CSS parser. Only helper declarations run; its club tests do not run.
const shared=fs.readFileSync(path.join(ROOT,'club-picker-style-qa.cjs'),'utf8');
const boundary=shared.indexOf("\nconst index=fs.readFileSync(");
assert.ok(boundary>0,'The shared cascade helpers need an explicit declaration boundary');
let declarations=shared.slice(0,boundary);
assert.ok(declarations.includes('active(rule.conditions,width)'),'The shared cascade media hook changed');
declarations=declarations.replace('active(rule.conditions,width)','active(rule.conditions,width,globalThis.supportsDVH)');
const sandbox={require,__dirname:ROOT,console,supportsDVH:false};
vm.runInNewContext(declarations+'\nglobalThis.model={rulesFrom,cascade,element,specificity};',sandbox,{timeout:1000});
const {rulesFrom,cascade,element,specificity}=sandbox.model;
const index=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const files=[...index.matchAll(/<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="([^"]+)")[^>]*>/g)].map(match=>match[1].split('?')[0]);
assert.ok(files.indexOf('portal.css')>files.indexOf('responsive-fixes.css'),'Page mode must come after legacy dialog fixes');
assert.ok(files.indexOf('portal.css')>files.indexOf('news-reader.css'));
const marker='/* A news destination fills the viewport while its text retains a readable measure. */';
const rules=files.flatMap(file=>rulesFrom(fs.readFileSync(path.join(ROOT,file),'utf8')));
const baseline=files.flatMap(file=>{
 let source=fs.readFileSync(path.join(ROOT,file),'utf8');
 if(file==='portal.css'){assert.ok(source.includes(marker),'Missing page-mode stylesheet boundary');source=source.slice(0,source.indexOf(marker));}
 return rulesFrom(source);
});
function fixture({native=true}={}){
 const html=element('html'),body=element('body',html,{attrs:{'data-site-section':'news'}});
 const reader=element(native?'dialog':'section',body,{classes:'news-reader news-reader--page'+(native?'':' news-reader--inline'),attrs:native?{open:''}:{role:'region'}});
 const top=element('div',reader,{classes:'news-reader-top'}),close=element('button',top,{classes:'news-reader-close',states:['focus-visible']}),closeLabel=element('span',close,{classes:'news-reader-close-label'});
 const heading=element('h2',reader),kind=element('p',reader,{classes:'news-reader-content-kind'}),figure=element('figure',reader),image=element('img',figure),content=element('div',reader,{classes:'news-reader-body'}),attribution=element('footer',reader,{classes:'news-reader-attribution'}),source=element('a',attribution,{classes:'news-reader-source',states:['focus-visible']});
 return{reader,top,close,closeLabel,heading,kind,figure,image,content,attribution,source};
}
const native=fixture(),inline=fixture({native:false});
assert.equal(cascade(baseline,native.reader).get('max-width'),'960px','Baseline must reproduce the constrained native dialog');
assert.equal(cascade(baseline,native.image).get('max-height'),'440px','Baseline must reproduce the cropped image constraint');
assert.equal(cascade(baseline,native.image).get('object-fit'),'contain','The fallback reader also preserves the complete source photograph');
assert.equal(cascade(baseline,native.content,390).get('font-size'),'1.0625rem','Baseline mobile copy is 17px at the default base');
assert.ok(specificity('dialog.news-reader.news-reader--page[open]')[1]>specificity('dialog.news-reader')[1]);
console.log('OK model reproduces legacy 960px dialog, 440px cropped photo and 17px mobile copy before page-mode rules.');

for(const width of [240,320,390,600,768,1280,1920])for(const supportsDVH of [false,true]){
 sandbox.supportsDVH=supportsDVH;
 const page=cascade(rules,native.reader,width),photo=cascade(rules,native.image,width),body=cascade(rules,native.content,width),back=cascade(rules,native.close,width),label=cascade(rules,native.closeLabel,width),source=cascade(rules,native.source,width);
 assert.equal(page.get('position'),'fixed');assert.equal(page.get('width'),'100%');assert.equal(page.get('max-width'),'none',`Native reading constrained at ${width}px`);
 assert.equal(page.get('height'),'100%');assert.equal(page.get('max-height'),'100%','The fixed viewport containing block must also constrain CSS zoom; vh/dvh would be magnified twice');
 assert.equal(page.get('margin'),'0');assert.equal(page.get('padding-top'),'0');assert.match(page.get('padding-left'),/clamp\(16px,4vw,48px\)/);assert.match(page.get('padding-bottom'),/^max\(48px,/);assert.equal(page.get('border-radius'),'0');assert.equal(page.get('overflow-y'),'auto');assert.equal(page.get('background-color'),'#fff');assert.equal(page.get('color'),'#111');
 assert.equal(body.get('max-width'),'72ch');assert.equal(body.get('width'),'100%');assert.equal(body.get('font-size'),width<=767?'1.125rem':'1.25rem',`Reading must be 18px mobile/20px desktop at the default 16px base (${width}px)`);assert.equal(body.get('line-height'),'1.8');
 assert.equal(photo.get('width'),'100%');assert.equal(photo.get('height'),'auto');assert.equal(photo.get('max-width'),'100%');assert.equal(photo.get('max-height'),'none');assert.equal(photo.get('object-fit'),'contain','The full news image must remain visible');
 assert.equal(back.get('min-height'),'44px');assert.equal(back.get('width'),'auto');assert.equal(label.get('position'),'static');assert.equal(label.get('clip-path'),'none');assert.equal(label.get('white-space'),'normal');
 assert.equal(source.get('min-height'),'44px');assert.equal(source.get('font-size'),'.875rem');assert.equal(source.get('font-weight'),'400');assert.equal(source.get('background-color'),'transparent');assert.equal(source.get('text-decoration'),'underline');assert.equal(source.get('color'),'#626262');
 assert.match(source.get('outline'),/^3px solid /,'The discrete source still needs visible keyboard focus');
 const fallback=cascade(rules,inline.reader,width);assert.equal(fallback.get('position'),'relative');assert.equal(fallback.get('width'),'100%');assert.equal(fallback.get('max-width'),'none');assert.equal(fallback.get('height'),'auto');assert.equal(fallback.get('max-height'),'none');assert.equal(fallback.get('overflow'),'visible','Non-dialog fallback must remain ordinary document flow');
}
assert.ok(rules.some(rule=>rule.selectors.includes('.news-reader.news-reader--page .news-reader-close::before')&&rule.declarations.some(declaration=>declaration.property==='content'&&declaration.value==='none')),'Back text replaces the tiny close-icon-only action');
console.log('OK page-mode cascade at 240/320/390/600/768/1280/1920px: full viewport native reader, 18–20px copy, full image, visible back label and discrete 44px source link.');
console.log('OK normal-flow fallback and fixed viewport percentage sizing. Actual rendering and device geometry remain separate browser checks.');
