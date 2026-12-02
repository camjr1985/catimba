/* Execute the portal's actual migration/navigation functions with a controlled frame queue.
   This is functional integration QA; real rendering/storage stays with the cloud browser suite. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('portal.js','utf8');
function extract(name){const match=source.match(new RegExp('^(?:async )?function '+name+'\\([^\\n]*[\\s\\S]*?\\r?\\n\\}','m'));if(!match)throw Error('Missing portal function '+name);return match[0];}
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const settle=async()=>{for(let turn=0;turn<20;turn++)await Promise.resolve();};
class Element{
  constructor(tag='div',{id='',className='',hidden=false,type='',value=''}={}){this.tagName=tag.toUpperCase();this.id=id;this.className=className;this.hidden=hidden;this.type=type;this.value=value;this.children=[];this.attributes={};this.textContent='';this.dataset={};this.open=false;}
  append(...children){this.children.push(...children);}setAttribute(key,value){this.attributes[key]=String(value);}getAttribute(key){return this.attributes[key]??null;}
  querySelector(selector){if(selector==='button[type="submit"]')return this.children.find(node=>node.tagName==='BUTTON'&&node.type==='submit')||null;if(selector.startsWith('.'))return this.children.find(node=>node.className.split(/\s+/).includes(selector.slice(1)))||null;return null;}
  focus(){this.ownerDocument.activeElement=this;}
  scrollIntoView(options){this.scrollOptions=options;this.ownerDocument.log.push('scroll:'+this.id);this.ownerDocument.viewport=this.id;}
}
(async()=>{
  const routing=await import('./news-routing.js'),{COMPETITION_BY_ID}=await import('./competition-config.js');
  function harness({url='https://camjr1985.github.io/catimba/?secao=news',raf=true}={}){
    let address=new URL(url),motorLoads=0,reloads=0,opens=0;const frames=[],log=[],editors=[],nodes=new Map(),eventListeners=new Map(),load=deferred(),historyWrites=[];
    const doc={log,activeElement:null,viewport:'initial',body:{dataset:{}},createElement(tag){const node=new Element(tag);node.ownerDocument=this;return node;},
      getElementById(id){if(!nodes.has(id)){const node=this.createElement('div');node.id=id;node.hidden=id==='storage-notice';nodes.set(id,node);}return nodes.get(id);},
      querySelector(selector){return selector==='base'?{href:'https://camjr1985.github.io/catimba/'}:null;},
      querySelectorAll(selector){if(selector==='.news-reader-editor')return editors;if(selector==='[data-site-sections]')return areas;return[];},dispatchEvent(){}};
    const areas=[['news-area','news'],['picks-area','picks'],['tv-area','tv']].map(([id,sections])=>{const node=doc.getElementById(id);node.dataset.siteSections=sections;return node;});
    const view={document:doc,location:{get href(){return address.href;},get search(){return address.search;},get hash(){return address.hash;},reload(){reloads++;}},scrollY:0,
      history:{state:null,replaceState(state,_title,next){historyWrites.push({kind:'replace',next});this.state=state;address=new URL(next,address);},pushState(state,_title,next){historyWrites.push({kind:'push',next});this.state=state;address=new URL(next,address);}},
      addEventListener(type,fn){(eventListeners.get(type)||eventListeners.set(type,[]).get(type)).push(fn);}};
    if(raf)view.requestAnimationFrame=callback=>{frames.push(callback);return frames.length;};doc.defaultView=view;
    const navigationCalls=[],motor={setSelectedClubContext(){},activateSiteSection(section){log.push('activate:'+section);}};
    const context={doc,view,URLSearchParams,Set,Array,Promise,allowed:new Set(['news','tables','picks','tv','players','pitches']),generation:0,activeArea:null,activatedArea:null,activatedClubId:'',activatedBroadcast:false,
      pendingClub:null,pendingCompetition:null,pendingBordero:null,sports:null,sportsPromise:null,activatedTableKey:'',COMPETITION_BY_ID,navigateNews:routing.navigateNews,navigation:{setActive(section){log.push('area:'+section);}},
      loadMotor(){motorLoads++;return load.promise;},
      navigateArea(section,options){navigationCalls.push(section);return routing.navigateArea(section,options);},
      migrationPanel:{open(){opens++;const summary=doc.getElementById('migration-summary');summary.focus();summary.scrollIntoView({block:'start'});doc.getElementById('migration-panel').open=true;log.push('migration:open');}},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}}};
    vm.createContext(context);
    const ensure=extract('ensureSports').replace(/import\('\.\/app\.js\?[^']+'\)/,'loadMotor()');
    vm.runInContext([extract('showArea'),ensure,extract('validTableDetail'),extract('tableAlreadySelected'),extract('applyRoute'),extract('openMigration')].join('\n'),context);
    const unsubscribe=routing.subscribeNewsRoute(context.applyRoute,{view});
    function editor({hidden=false,submit=true}={}){const form=doc.createElement('form');form.className='news-reader-editor';form.hidden=hidden;const title=doc.createElement('input'),text=doc.createElement('textarea'),author=doc.createElement('select');title.value='Chamada ainda não salva';text.value='Rascunho com zero 0, acentuação e <texto> privado 🟨';author.value='Tiba';form.append(title,text,author);if(submit){const save=doc.createElement('button');save.type='submit';save.textContent='Salvar rascunho neste navegador';form.append(save);}editors.push(form);return{form,title,text,author,save:form.querySelector('button[type="submit"]')};}
    return{context,doc,view,frames,log,navigationCalls,historyWrites,editors,editor,get opens(){return opens;},get motorLoads(){return motorLoads;},get reloads(){return reloads;},
      open:()=>context.openMigration(),resolveMotor(){load.resolve(motor);},rejectMotor(error){load.reject(error);},
      frame(){const current=frames.splice(0);for(const callback of current)callback(123);return current.length;},
      route(section){return routing.navigateArea(section,{view});},patch(patch){return routing.navigateNews(patch,{view});},destroy:unsubscribe};
  }

  {
    const h=harness();await settle();h.log.length=0;const opening=h.open();await settle();
    assert.equal(h.context.activeArea,'picks');assert.deepEqual(h.navigationCalls,['picks']);assert.equal(h.motorLoads,1);assert.equal(h.opens,0);assert.equal(h.frames.length,0,'No frame/open can run while the motor is pending');
    h.resolveMotor();await settle();assert.equal(h.opens,0,'Resolving the motor alone must not open the panel before the scheduled main scroll');assert.equal(h.frames.length,2,'The real route and migration intents each schedule a frame');
    h.frame();await opening;await settle();assert.equal(h.opens,1);assert.ok(h.log.indexOf('scroll:main-content')<h.log.indexOf('migration:open'),h.log.join(' → '));assert.equal(h.doc.viewport,'migration-summary');assert.equal(h.doc.activeElement.id,'migration-summary');assert.equal(h.doc.getElementById('migration-panel').open,true);assert.equal(h.reloads,0);
    // Reopening while already on picks reuses the loaded motor and only the
    // migration frame; it does not initialize a second sports app or reload.
    const again=h.open();await settle();assert.equal(h.motorLoads,1);assert.equal(h.frames.length,1);h.frame();await again;assert.equal(h.opens,2);h.destroy();
    console.log('OK migration opens after the actual route scroll/frame and pending motor, then reuses the existing motor when reopened.');
  }
  {
    const h=harness();await settle();const opening=h.open();await settle();const error=Error('Motor indisponível');h.rejectMotor(error);await opening;await settle();
    assert.equal(h.opens,0);assert.equal(h.context.sportsPromise,null,'A failed lazy import clears its cached Promise');const notice=h.doc.getElementById('storage-notice');assert.equal(notice.hidden,false);assert.ok(notice.textContent.includes('Não foi possível abrir'));
    h.frame();await settle();assert.equal(h.opens,0);assert.equal(h.reloads,0);assert.notEqual(h.doc.activeElement?.id,'migration-summary');h.destroy();
    console.log('OK motor failure exposes the existing notice and never opens/focuses a misleading migration panel or reloads.');
  }
  {
    const h=harness();await settle();const opening=h.open();await settle();h.route('tv');const chosen=h.doc.getElementById('tv-choice');chosen.focus();h.resolveMotor();await settle();h.frame();await opening;await settle();
    assert.equal(h.context.activeArea,'tv');assert.equal(h.opens,0);assert.equal(h.doc.activeElement,chosen);assert.equal(h.reloads,0);h.destroy();
    console.log('OK navigating elsewhere while the motor is pending cancels the old migration intent and preserves the newer destination focus.');
  }
  {
    const h=harness();await settle();const opening=h.open();h.resolveMotor();await settle();assert.equal(h.frames.length,2);const generation=h.context.generation;
    h.patch({query:'nova intenção na mesma área'});await settle();assert.equal(h.context.activeArea,'picks');assert.ok(h.context.generation>generation);
    const chosen=h.doc.getElementById('new-picks-choice');chosen.focus();h.frame();await opening;await settle();assert.equal(h.opens,0,'A newer generation in the same area also cancels the stale intent');assert.equal(h.doc.activeElement,chosen);h.destroy();
    console.log('OK a newer route generation cancels the stale frame even when its area is still Palpites.');
  }
  {
    const h=harness();await settle();const opening=h.open();h.resolveMotor();await settle();assert.equal(h.frames.length,2);h.route('players');await settle();const chosen=h.doc.getElementById('player-choice');chosen.focus();h.frame();await opening;await settle();assert.equal(h.context.activeArea,'players');assert.equal(h.opens,0);assert.equal(h.doc.activeElement,chosen);h.destroy();
    console.log('OK changing area after motor resolution but before the frame cannot steal focus back to migration.');
  }
  {
    const h=harness({url:'https://camjr1985.github.io/catimba/?secao=news&producao=1&noticia=rascunho'});await settle();h.editor({hidden:true});const active=h.editor(),before={href:h.view.location.href,title:active.title.value,text:active.text.value,author:active.author.value};
    const historyBefore=h.historyWrites.length;await h.open();await settle();assert.equal(h.navigationCalls.length,0);assert.equal(h.motorLoads,0);assert.equal(h.frames.length,0);assert.equal(h.opens,0);assert.equal(h.reloads,0);assert.equal(h.historyWrites.length,historyBefore);assert.equal(h.view.location.href,before.href);
    assert.equal(active.title.value,before.title);assert.equal(active.text.value,before.text);assert.equal(active.author.value,before.author);assert.equal(h.doc.activeElement,active.save);
    const note=active.form.querySelector('.domain-migration-pending-note');assert.ok(note);assert.equal(note.getAttribute('role'),'alert');assert.ok(note.textContent.includes('Salve o rascunho'));assert.ok(note.textContent.includes('texto foi mantido'));assert.equal(note.scrollOptions.block,'nearest');
    await h.open();assert.equal(active.form.children.filter(node=>node.className==='domain-migration-pending-note').length,1,'Repeated attempts reuse the warning instead of replacing or duplicating the editor');
    // The editor is explicitly closed before the regular migration action.
    active.form.hidden=true;const opening=h.open();await settle();assert.equal(h.motorLoads,1);h.resolveMotor();await settle();h.frame();await opening;await settle();assert.equal(h.opens,1);assert.equal(h.context.activeArea,'picks');assert.equal(active.text.value,before.text);assert.equal(h.reloads,0);h.destroy();
    console.log('OK an open news editor blocks navigation/reload, retains every field, focuses save and reuses an alert; normal opening works once it is closed.');
  }
  {
    const h=harness({raf:false});await settle();const opening=h.open();h.resolveMotor();await opening;await settle();assert.equal(h.opens,1);assert.equal(h.doc.viewport,'migration-summary');assert.equal(h.reloads,0);h.destroy();
    console.log('OK a missing requestAnimationFrame still opens after the motor using the explicit fallback.');
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
