/* Standings CSS contracts. No browser, viewport layout or device is executed. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=__dirname,shared=fs.readFileSync(path.join(ROOT,'club-picker-style-qa.cjs'),'utf8');
const boundary=shared.indexOf('\nconst index=fs.readFileSync(');assert.ok(boundary>0,'Missing shared CSS model boundary');
const sandbox={require,__dirname:ROOT,console};
vm.runInNewContext(shared.slice(0,boundary)+'\nglobalThis.model={rulesFrom,cascade,element,specificity};',sandbox,{timeout:1000});
const {rulesFrom,cascade,element,specificity}=sandbox.model;
const index=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const files=[...index.matchAll(/<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="([^"]+)")[^>]*>/g)].map(match=>match[1].split('?')[0]);
const linked=files.includes('standings-ui.css');
if(!linked&&!process.argv.includes('--allow-unlinked'))throw Error('The compact table stylesheet must be linked after site-theme.css');
if(linked)assert.ok(files.indexOf('standings-ui.css')>files.indexOf('site-theme.css'),'Table presentation must load after the generic theme');
const before=files.filter(file=>file!=='standings-ui.css').flatMap(file=>rulesFrom(fs.readFileSync(path.join(ROOT,file),'utf8')));
const skin=rulesFrom(fs.readFileSync(path.join(ROOT,'standings-ui.css'),'utf8')),rules=[...before,...skin];
assert.ok(specificity('body #main-content #standings .standings-table .team-news-link')[0]>specificity('body #main-content :is(button,.file-label)')[0]);
function fixture(classes=''){
 const html=element('html'),body=element('body',html,{attrs:{'data-site-section':'tables'}}),main=element('main',body,{attrs:{id:'main-content'}}),board=element('section',main,{attrs:{id:'standings-board'}}),region=element('div',board,{attrs:{id:'standings'},classes:'standings-region'}),scroll=element('div',region,{classes:'table-scroll standings-scroll',attrs:{tabindex:'0'},states:['focus-visible']}),table=element('table',scroll,{classes:`standings-table ${classes}`}),thead=element('thead',table),headrow=element('tr',thead),head=element('th',headrow,{classes:'standings-stat'}),tbody=element('tbody',table),row=element('tr',tbody,{classes:'zone-libertadores'}),rank=element('td',row,{classes:'standings-rank',states:['first-child']}),team=element('th',row,{classes:'standings-team',attrs:{scope:'row'}}),club=element('button',team,{classes:'team-news-link',states:['focus-visible']}),logo=element('span',club,{classes:'club-logo'}),name=element('span',club),hint=element('small',club),points=element('td',row,{classes:'standings-stat standings-points'}),stat=element('td',row,{classes:'standings-stat'}),status=element('td',row,{classes:'standings-status'}),details=element('button',status,{classes:'standing-details-button',states:['focus-visible']}),panel=element('section',region,{classes:'standing-details-panel'}),hidden=element('section',region,{classes:'standing-details-panel',attrs:{hidden:''}});
 return{html,body,region,scroll,table,head,row,rank,team,club,logo,name,hint,points,stat,status,details,panel,hidden};
}
const old=fixture();
assert.equal(cascade(before,old.club).get('background-color'),'#111','Baseline must reproduce the global action color on club names');
assert.equal(cascade(before,old.row).get('background-color'),'#e7f4ec','Baseline must reproduce the full green qualification row');
console.log('OK model reproduces filled black club actions and full-row qualification tint before the table presentation layer.');
for(const width of [240,320,390,700,844,1280,1920])for(const classes of ['', 'championship-table','comparison-table','championship-table championship-table--final']){
 const f=fixture(classes),cache=new Map(),style=node=>cascade(rules,node,width,cache);
 assert.equal(style(f.scroll).get('min-width'),'0');assert.equal(style(f.scroll).get('max-width'),'100%');assert.equal(style(f.scroll).get('overflow-x'),'auto');assert.equal(style(f.scroll).get('overflow-y'),'visible');assert.match(style(f.scroll).get('outline'),/^3px solid /);
 const min=classes.includes('--final')?'520px':classes==='comparison-table'?'970px':classes==='championship-table'?width<=700?'768px':'840px':width<=700?'680px':'760px';
 assert.equal(style(f.table).get('min-width'),min,`${classes||'league'} minimum width at ${width}px`);assert.equal(style(f.table).get('width'),'100%');assert.equal(style(f.table).get('table-layout'),'fixed');assert.equal(style(f.table).get('border-collapse'),'collapse');assert.equal(style(f.table).get('font-variant-numeric'),'tabular-nums');
 assert.equal(style(f.row).get('height'),'56px');assert.equal(style(f.row).get('background-color'),'#fff');assert.equal(style(f.club).get('background-color'),'transparent');assert.equal(style(f.club).get('color'),'#111');assert.equal(style(f.club).get('display'),'inline-flex');assert.equal(style(f.club).get('min-height'),'44px');assert.equal(style(f.club).get('font-size'),'.875rem');assert.equal(style(f.club).get('border'),'0');assert.match(style(f.club).get('outline'),/^3px solid /);
 assert.equal(style(f.hint).get('display'),'none');assert.equal(style(f.logo).get('width'),'24px');assert.equal(style(f.logo).get('height'),'24px');assert.equal(style(f.points).get('font-weight'),'700');assert.equal(style(f.stat).get('text-align'),'center');assert.equal(style(f.rank).get('border-left-color'),'#23804d');
 assert.equal(style(f.team).get('width'),width<=700?'180px':'248px');assert.equal(style(f.status).get('width'),width<=700?'82px':'94px');assert.equal(style(f.details).get('background-color'),'transparent');assert.equal(style(f.details).get('min-height'),'44px');assert.equal(style(f.details).get('text-decoration'),'underline');assert.equal(style(f.panel).get('max-width'),'100%');assert.equal(style(f.hidden).get('display'),'none');
 assert.notEqual(style(f.rank).get('position'),'sticky');assert.notEqual(style(f.team).get('position'),'sticky');
}
const hover=fixture();hover.club.states.add('hover');hover.row.states.add('hover');assert.equal(cascade(rules,hover.club).get('background-color'),'transparent');assert.equal(cascade(rules,hover.name).get('text-decoration'),'underline');assert.equal(cascade(rules,hover.row).get('background-color'),'#f0f0f0');
const buttonSelected=fixture();buttonSelected.details.attrs['aria-expanded']='true';assert.equal(cascade(rules,buttonSelected.details).get('background-color'),'#f0f0f0');
console.log('OK compact table cascade at 240–1920px: 56px row target, clear club links, readable points, narrow zone markers, 44px disclosures, local scroll and preserved wide comparison/final variants.');
console.log(linked?'OK the real entry loads standings-ui.css after site-theme.css.':'PENDING: explicit --allow-unlinked review only; parent must integrate the stylesheet.');
console.log('This verifies CSS/DOM contracts only; it does not certify rendered row height, text wrapping or browser geometry.');
