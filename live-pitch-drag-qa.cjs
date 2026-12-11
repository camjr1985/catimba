const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// Exercise the component's public UI events without a browser or a second automation runtime.
class Element {
  constructor(tag,document){
    this.tagName=tag.toUpperCase();this.ownerDocument=document;this.children=[];this.parentElement=null;
    this.attributes=new Map();this.listeners=new Map();this.dataset={};this.hidden=false;this._text='';this.className='';
    this.styles=new Map();this.style={setProperty:(name,value)=>this.styles.set(name,String(value)),getPropertyValue:name=>this.styles.get(name)||'',removeProperty:name=>this.styles.delete(name)};
    this.classList={contains:name=>this.className.split(/\s+/).includes(name),add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},toggle:(name,force)=>{const wanted=force??!this.classList.contains(name);wanted?this.classList.add(name):this.classList.remove(name);return wanted;}};
    this.captured=new Set();this.clientLeft=0;this.clientTop=0;
  }
  get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
  set textContent(value){this._text=String(value);for(const child of this.children)child.parentElement=null;this.children=[];}
  append(...children){for(const child of children){child.remove();child.parentElement=this;this.children.push(child);}}
  appendChild(child){this.append(child);return child;}
  replaceChildren(...children){for(const child of this.children)child.parentElement=null;this.children=[];this._text='';this.append(...children);}
  remove(){if(this.parentElement){const siblings=this.parentElement.children;const index=siblings.indexOf(this);if(index>=0)siblings.splice(index,1);this.parentElement=null;}}
  setAttribute(name,value){this.attributes.set(name,String(value));}
  getAttribute(name){return this.attributes.get(name)??null;}
  addEventListener(type,listener,options){const list=this.listeners.get(type)||[];list.push({listener,capture:options===true||options?.capture===true});this.listeners.set(type,list);}
  removeEventListener(type,listener){this.listeners.set(type,(this.listeners.get(type)||[]).filter(entry=>entry.listener!==listener));}
  matches(selector){return selector.split('.').filter(Boolean).every((part,index)=>selector.startsWith('.')?this.classList.contains(part):index===0?this.tagName.toLowerCase()===part:this.classList.contains(part));}
  closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null;}
  querySelectorAll(selector){const result=[];const visit=node=>{for(const child of node.children){if(child.matches(selector))result.push(child);visit(child);}};visit(this);return result;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  contains(other){for(let node=other;node;node=node.parentElement)if(node===this)return true;return false;}
  focus(){this.ownerDocument.activeElement=this;}
  setPointerCapture(id){this.captured.add(id);}
  hasPointerCapture(id){return this.captured.has(id);}
  releasePointerCapture(id){this.captured.delete(id);}
  get clientWidth(){return this.classList.contains('live-pitch__field')?this.ownerDocument.fieldWidth:this.classList.contains('live-pitch__button')?102:this.parentElement?.clientWidth||1000;}
  get clientHeight(){return this.classList.contains('live-pitch__field')?440:this.classList.contains('live-pitch__button')?76:this.parentElement?.clientHeight||440;}
  get offsetWidth(){return this.clientWidth;}
  get offsetHeight(){return this.clientHeight;}
  getBoundingClientRect(){
    if(this.classList.contains('live-pitch__field'))return {left:100,top:200,width:this.clientWidth,height:440,right:100+this.clientWidth,bottom:640,x:100,y:200};
    if(this.classList.contains('live-pitch__button')){
      const field=this.closest('.live-pitch__field'),bounds=field.getBoundingClientRect();
      const x=parseFloat(this.styles.get('--player-x')||'50'),y=parseFloat(this.styles.get('--player-y')||'50');
      const left=bounds.left+bounds.width*x/100-51,top=bounds.top+bounds.height*y/100-38;
      return {left,top,width:102,height:76,right:left+102,bottom:top+76,x:left,y:top};
    }
    return this.parentElement?.getBoundingClientRect()||{left:0,top:0,width:1000,height:440,right:1000,bottom:440};
  }
  fire(type,properties={}){
    const event={type,target:this,currentTarget:this,detail:type==='click'?1:0,isPrimary:true,pointerId:1,pointerType:'mouse',button:0,clientX:0,clientY:0,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.stopped=true;this.immediate=true;},...properties};
    const path=[];for(let node=this;node;node=node.parentElement)path.push(node);
    for(const node of path.slice().reverse()){event.currentTarget=node;for(const entry of node.listeners.get(type)||[])if(entry.capture){entry.listener(event);if(event.immediate)break;}if(event.stopped)return event;}
    for(const node of path){event.currentTarget=node;for(const entry of node.listeners.get(type)||[])if(!entry.capture){entry.listener(event);if(event.immediate)break;}if(event.stopped)break;}
    return event;
  }
}

const fixture={id:'libertadores:2026:final:palmeiras-estudiantes',home:'Palmeiras',away:'Estudiantes'};
const storageKey=`catimba:live-pitch-positions:v1:${fixture.id}`;
const copy=value=>JSON.parse(JSON.stringify(value));
function payload(){const players=()=>Array.from({length:12},(_,index)=>({id:String(index+1),name:`Jogador ${index+1}`,number:String(index+1),position:index===0?'Goleiro':index<4?'Defensor':index<8?'Meio-campista':'Atacante',starter:index<11,onField:index<11,stats:[{key:'goals',label:'Gols',value:index===1?1:0}]}));return {fixtureId:fixture.id,state:'in',stats:[{key:'totalShots',home:9,away:4}],lineups:{home:{name:fixture.home,formation:'3-4-3',players:players()},away:{name:fixture.away,formation:'3-4-3',players:players()}}};}
function mount(store=new Map(),override={}){
  const document={activeElement:null,fieldWidth:1000,createElement(tag){return new Element(tag,this);}};
  const writes=[];
  const localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>{writes.push([key,value]);store.set(key,String(value));},removeItem:key=>{writes.push([key,null]);store.delete(key);},...override};
  const context=vm.createContext({Intl,URL,Map,Set,console,localStorage,performance:{now:()=>1000},setTimeout,clearTimeout});
  vm.runInContext(fs.readFileSync('live-pitch.js','utf8').replace('export function mountLivePitch','function mountLivePitch')+'\nglobalThis.mountLivePitch=mountLivePitch;',context);
  const container=document.createElement('div'),view=context.mountLivePitch(container,{fixture});
  const get=selector=>container.querySelector(selector);
  const button=(side,id)=>get(`.live-pitch__half--${side}`).querySelectorAll('.live-pitch__button').find(node=>node.dataset.player===`${side}:${id}`);
  return {view,container,document,store,writes,get,button};
}
const position=button=>({x:parseFloat(button.style.getPropertyValue('--player-x')),y:parseFloat(button.style.getPropertyValue('--player-y'))});
const samePosition=(actual,expected)=>{assert.ok(Math.abs(actual.x-expected.x)<0.001&&Math.abs(actual.y-expected.y)<0.001,`${JSON.stringify(actual)} should match ${JSON.stringify(expected)}`);};
const center=button=>{const rect=button.getBoundingClientRect();return {clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2};};
function drag(button,dx,dy,end='pointerup'){const start=center(button);button.fire('pointerdown',start);button.fire('pointermove',{clientX:start.clientX+dx,clientY:start.clientY+dy});button.fire(end,{clientX:start.clientX+dx,clientY:start.clientY+dy});}

(()=>{
  let t=mount(),data=payload();t.view.update(data);
  assert.equal(t.container.querySelectorAll('.live-pitch__button').length,22);
  const home=t.button('home','2'),initial=position(home);
  home.fire('click');assert.match(t.get('.live-pitch__detail-title').textContent,/Jogador 2/);
  drag(home,3,2);assert.deepEqual(position(home),initial);assert.equal(t.store.has(storageKey),false);
  const start=center(home);home.fire('pointerdown',{...start,button:2});home.fire('pointermove',{clientX:start.clientX+500,clientY:start.clientY});home.fire('pointerup');assert.deepEqual(position(home),initial);
  drag(home,600,-30);const moved=position(home);assert.ok(moved.x>50,'home can cross halfway');assert.ok(moved.y<initial.y);
  home.fire('click');assert.match(t.get('.live-pitch__detail-title').textContent,/Jogador 2/);
  assert.ok(t.store.has(storageKey));assert.ok(t.writes.every(([key])=>key===storageKey));
  const away=t.button('away','2');drag(away,-700,20);assert.ok(position(away).x<50,'away uses the same whole-field coordinates');
  away.fire('click');assert.equal(away.getAttribute('aria-pressed'),'false','synthetic mouse click after drag does not select');
  away.fire('click',{detail:0});assert.equal(away.getAttribute('aria-pressed'),'true','keyboard activation still selects immediately');
  home.fire('click',{detail:0});
  drag(home,5000,-5000);const edge=home.getBoundingClientRect(),field=t.get('.live-pitch__field').getBoundingClientRect();assert.ok(edge.left>=field.left-.01&&edge.right<=field.right+.01&&edge.top>=field.top-.01&&edge.bottom<=field.bottom+.01,'whole player stays within field');
  console.log('OK click, movement threshold, primary mouse, both directions and field limits');

  const saved=position(home);const changed=copy(data);changed.stats[0].home=10;changed.lineups.home.players[1].stats[0].value=2;t.view.update(changed);assert.strictEqual(t.button('home','2'),home);samePosition(position(home),saved);assert.match(t.get('.live-pitch__player-stats').textContent,/2/);
  const reloaded=mount(t.store);reloaded.view.update(data);samePosition(position(reloaded.button('home','2')),saved);reloaded.document.fieldWidth=1300;reloaded.view.update(data);samePosition(position(reloaded.button('home','2')),saved);
  console.log('OK source refresh, node identity, reload and proportional resizing preserve positions');

  t=mount();t.view.update(data);const player=t.button('home','3'),base=position(player);drag(player,100,80,'pointercancel');assert.deepEqual(position(player),base);assert.equal(t.store.has(storageKey),false);drag(player,100,80,'lostpointercapture');assert.deepEqual(position(player),base);assert.equal(t.store.has(storageKey),false);
  const point=center(player);player.fire('pointerdown',point);player.fire('pointermove',{clientX:point.clientX+200,clientY:point.clientY+30});
  const substitution=copy(data);substitution.lineups.home.players[2].onField=false;substitution.lineups.home.players[11].onField=true;substitution.stats[0].home=12;
  t.view.update(substitution);assert.strictEqual(t.button('home','3'),player,'substitution waits while dragging');assert.equal(t.button('home','12'),undefined);
  player.fire('pointerup',{clientX:point.clientX+200,clientY:point.clientY+30});assert.equal(t.button('home','3'),undefined);assert.ok(t.button('home','12'));
  assert.equal(t.get('.live-pitch__metric-value').textContent,'—'); // possession is missing, never a fake zero
  console.log('OK cancel/lost capture and substitution arriving during a drag');

  t.store.set('catimba:v2','private-picks-sentinel');const otherKey=storageKey.replace('2026','2027');t.store.set(otherKey,'another-fixture');const survivor=t.button('away','2');drag(survivor,-200,20);t.get('.live-pitch__reset').fire('click');assert.equal(t.store.get('catimba:v2'),'private-picks-sentinel');assert.equal(t.store.get(otherKey),'another-fixture');assert.deepEqual(position(survivor),{x:82,y:25});assert.ok(!t.store.has(storageKey)||Object.keys(JSON.parse(t.store.get(storageKey)).positions).length===0);
  console.log('OK reset restores default positions and preserves picks and other fixtures');

  for(const invalid of ['{broken',JSON.stringify({version:1,positions:{'home:2':{x:Infinity,y:50}}}),JSON.stringify({version:1,positions:{'home:2':{x:-5,y:50}}}),JSON.stringify({version:2,positions:{'home:2':{x:60,y:50}}})]){
    const bad=mount(new Map([[storageKey,invalid],['catimba:v2','sentinel']]));bad.view.update(data);assert.deepEqual(position(bad.button('home','2')),{x:18,y:25});assert.equal(bad.store.get('catimba:v2'),'sentinel');
  }
  const blocked=mount(new Map(),{setItem(){throw Error('quota');}});blocked.view.update(data);drag(blocked.button('home','2'),100,20);assert.match(blocked.get('.live-pitch__position-status').textContent,/não|somente|sessão|salvar/i);
  console.log('OK malformed cache and unavailable storage keep the component usable');
  t=mount();data=payload();t.view.update(data);const leaving=t.button('home','3');drag(leaving,130,45);const replacementPosition=position(leaving);const replaced=copy(data);replaced.lineups.home.players[2].onField=false;replaced.lineups.home.players[11].onField=true;replaced.lineups.home.players[11].replacesId='3';t.view.update(replaced);assert.equal(t.button('home','3'),undefined);const incoming=t.button('home','12');assert.ok(incoming);samePosition(position(incoming),replacementPosition);assert.match(incoming.textContent,/12Jogador 12/);t.view.update(replaced);assert.strictEqual(t.button('home','12'),incoming);samePosition(position(incoming),replacementPosition);
  console.log('OK confirmed substitute inherits the adjusted slot, name and jersey without remounting unchanged players');
  console.log('Live pitch drag QA aprovado: 6 grupos.');
})();
