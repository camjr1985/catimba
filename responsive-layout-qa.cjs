// Static contracts only: no browser, network, user profile or application storage.
const assert=require('node:assert/strict'),fs=require('node:fs');
const css=fs.readFileSync('responsive-fixes.css','utf8'),html=fs.readFileSync('index.html','utf8');
function blocks(source,conditions=[]){
 source=source.replace(/\/\*[\s\S]*?\*\//g,'');const result=[];let start=0,quote='',depth=0,open=-1;
 for(let i=0;i<source.length;i++){
  const c=source[i];if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}if(c==='"'||c==="'"){quote=c;continue;}
  if(c==='{'){if(depth++===0)open=i;}
  else if(c==='}'){
   assert.ok(depth>0,'Unexpected CSS closing brace');if(--depth!==0)continue;
   const selector=source.slice(start,open).trim(),body=source.slice(open+1,i);start=i+1;
   if(selector.startsWith('@media')||selector.startsWith('@supports'))result.push(...blocks(body,[...conditions,selector]));
   else if(!selector.startsWith('@'))result.push({selectors:selector.split(',').map(value=>value.trim()),body,conditions});
  }
 }
 assert.equal(quote,'','Unclosed CSS string');assert.equal(depth,0,'Unclosed CSS block');return result;
}
const rules=blocks(css),prefix='body:not(.is-broadcast) ';
function matches(rule,width,{dvh=false}={}){return rule.conditions.every(condition=>{
 if(condition.startsWith('@supports'))return !condition.includes('100dvh')||dvh;
 for(const match of condition.matchAll(/\((min|max)-width:\s*(\d+)px\)/g))if(match[1]==='max'&&width>Number(match[2])||match[1]==='min'&&width<Number(match[2]))return false;
 return true;
});}
function value(selector,property,width=1280,options={}){
 let found;for(const rule of rules)if(rule.selectors.includes(selector)&&matches(rule,width,options))for(const entry of rule.body.split(';')){const colon=entry.indexOf(':');if(colon>=0&&entry.slice(0,colon).trim()===property)found=entry.slice(colon+1).trim();}return found;
}
const localScroll=['.table-scroll','.saved-history__scroll','.match-explorer__table-scroll','.live-pitch__scroll','.match-pitches__scroll'];
for(const width of [360,768,1280]){
 for(const selector of localScroll){assert.equal(value(prefix+selector,'overflow-x',width),'auto');assert.equal(value(prefix+selector,'max-width',width),'100%');assert.equal(value(prefix+selector,'min-width',width),'0');}
 for(const selector of ['.live-tv-stats','.match-explorer__stats']){assert.equal(value(prefix+selector,'white-space',width),'normal');assert.equal(value(prefix+selector,'table-layout',width),'fixed');}
 for(const selector of ['.news-toolbar > *','.live-tv-controls > *','.news-club-button > span','.live-tv-team'])assert.equal(value(prefix+selector,'min-width',width),'0');
 assert.equal(value(prefix+'.live-tv-team strong','overflow-wrap',width),'anywhere');assert.equal(value(prefix+'.borderos-panel__numbers dd','overflow-wrap',width),'anywhere');
 assert.equal(value('.news-reader-top','flex-wrap',width),'wrap');assert.equal(value('dialog.news-reader','overflow',width),'auto');
 console.log(`OK ${width}px static contracts: local scrolling, shrinkable controls, readable club names/statistics and wrapping modal actions.`);
}
assert.equal(value(prefix+'.news-toolbar','grid-template-columns',360),'minmax(0, 1fr)');
assert.equal(value(prefix+'.news-toolbar','grid-template-columns',768),'repeat(2, minmax(0, 1fr))');
assert.equal(value(prefix+'.news-toolbar','grid-template-columns',1280),'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.4fr)');
assert.equal(value(prefix+'.live-tv-score','grid-column',360),'1 / -1');assert.equal(value(prefix+'.live-tv-score','grid-row',360),'1');
assert.equal(value(prefix+'.live-tv-score','grid-row',768),undefined,'Tablet scoreboard must retain its original layout');
assert.equal(value(prefix+'.score-row','flex-wrap',360),'wrap');assert.equal(value(prefix+'.score-row','flex-wrap',1280),undefined);
assert.equal(value('dialog.news-reader','max-height',360),'calc(100vh - 24px)');assert.equal(value('dialog.news-reader','max-height',360,{dvh:true}),'calc(100dvh - 24px)');
assert.equal(value('.news-reader textarea','font'),'inherit');assert.equal(value('.news-reader textarea','min-height',360),'44px');
assert.equal(value('.news-headline:focus-visible','outline'),'3px solid #ffdf00');
assert.match(value(prefix+'.prediction-confrontation-card','grid-template-rows'),/minmax\(24px, auto\).*minmax\(52px, auto\)/);
// Guard against the shortcuts that hide real overflow or distort the draggable board.
for(const rule of rules){
 assert.ok(!/^\s*(html|body)\s*$/.test(rule.selectors.join(','))||!/overflow(?:-x)?\s*:\s*(?:hidden|clip)/.test(rule.body),'Page-wide clipping conceals layout defects');
 assert.ok(!/display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px)?\b/.test(rule.body),'Responsive fixes must not hide content');
 assert.ok(!rule.selectors.some(selector=>/(?:__canvas|__field|__player--free|__button)(?:\b|:|\s)/.test(selector)),'Do not override pitch dimensions or draggable coordinates');
}
assert.match(fs.readFileSync('live-pitch.css','utf8'),/\.live-pitch__canvas\s*\{[^}]*min-width:\s*920px/);
assert.match(fs.readFileSync('match-pitches.css','utf8'),/\.match-pitches__canvas\s*\{[^}]*min-width:\s*900px/);
assert.match(fs.readFileSync('styles.css','utf8'),/table\s*\{[^}]*white-space:\s*nowrap/,'The inherited nowrap regression must remain explicitly covered');
assert.match(html,/<meta\s+name="viewport"\s+content="width=device-width,initial-scale=1"/);
const catalog=JSON.parse(fs.readFileSync('club-catalog-data.json','utf8'));assert.ok(catalog.clubs.length>400);
assert.ok(catalog.clubs.some(club=>club.name==='Novorizontino'),'A real long club-name case must remain in the catalogue');
console.log('OK mobile/desktop breakpoints, vh fallback, keyboard focus, 44px editor controls, fixed pitch geometry and no hidden-content/page-clipping workaround.');
const styles=[...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"?]+)(?:\?[^"]*)?"/g)].map(match=>match[1]);
const fixesIndex=styles.indexOf('responsive-fixes.css'),following=styles.slice(fixesIndex+1);
const responsiveOrder=fixesIndex>=0&&following.every(file=>file==='portal.css');
if(process.argv.includes('--require-index'))assert.ok(responsiveOrder,'Load responsive-fixes.css after component styles; only the editorial portal stylesheet may follow it.');
else if(!responsiveOrder)console.log('INTEGRATION PENDING: responsive-fixes.css must follow component styles; only portal.css may follow it.');
if(following.includes('portal.css')){
 const portal=fs.readFileSync('portal.css','utf8');
 assert.doesNotMatch(portal,/(?:^|})\s*[^{}]*(?:\.match-pitches__canvas|\.prediction-confrontation-columns|\.pitch\b|\btable\b)[^{}]*\{/m,'The later portal stylesheet must not override pitch/table component geometry.');
}
console.log('Responsive static QA passed. Actual browser layout and keyboard navigation require the separately authorized isolated remote runner.');
