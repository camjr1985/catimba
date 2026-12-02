const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root=path.resolve(process.argv[2]||process.env.CATIMBA_SOURCE_DIR||__dirname);if(!fs.existsSync(path.join(root,'match-pitches.js')))throw Error('Explicit runtime root required when this QA file is not beside the renderer');

// Small DOM/event fixture adapted from the shipped live-pitch-drag QA. No browser,
// storage, service, network or page application is involved.
class Element {
  constructor(tag, document) {
    this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.children = []; this.parentElement = null;
    this.attributes = new Map(); this.listeners = new Map(); this.dataset = {}; this.hidden = false; this.disabled = false;
    this._text = ''; this.className = ''; this.styles = new Map(); this.captured = new Set(); this.clientLeft = 0; this.clientTop = 0;
    document.nodes.push(this);
    this.style = { setProperty: (key, value) => this.styles.set(key, String(value)), getPropertyValue: key => this.styles.get(key) || '' };
    this.classList = {
      contains: key => this.className.split(/\s+/).includes(key),
      add: (...keys) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...keys])].join(' '); },
      remove: (...keys) => { this.className = this.className.split(/\s+/).filter(key => !keys.includes(key)).join(' '); }
    };
  }
  get textContent() { return this._text + this.children.map(node => node.textContent).join(''); }
  set textContent(value) { this._text = String(value); this.replaceChildren(); }
  append(...nodes) { for (const node of nodes) { node.remove(); node.parentElement = this; this.children.push(node); } }
  replaceChildren(...nodes) { for (const node of this.children) node.parentElement = null; this.children = []; this.append(...nodes); }
  remove() { if (this.parentElement) { const list = this.parentElement.children; list.splice(list.indexOf(this), 1); this.parentElement = null; } }
  setAttribute(key, value) { this.attributes.set(key, String(value)); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  removeAttribute(key) { this.attributes.delete(key); }
  addEventListener(type, fn, options) { const entries = this.listeners.get(type) || []; entries.push({ fn, capture: options === true || options?.capture === true }); this.listeners.set(type, entries); }
  removeEventListener(type, fn) { this.listeners.set(type, (this.listeners.get(type) || []).filter(entry => entry.fn !== fn)); }
  matches(selector) {
    return selector.split(',').some(part => {
      let candidate = part.trim(); if (!candidate) return false;
      if (candidate.includes(':not(:disabled)') && this.disabled) return false;
      candidate = candidate.replace(':not(:disabled)', '');
      let valid = true;
      candidate = candidate.replace(/\[([\w-]+)(?:="([^"]*)")?\]/g, (_, key, expected) => {
        const actual = key.startsWith('data-') ? this.dataset[key.slice(5).replace(/-([a-z])/g, (_, value) => value.toUpperCase())]
          : key === 'tabindex' ? this.tabIndex === undefined ? null : String(this.tabIndex) : this.getAttribute(key) ?? this[key];
        if (expected === undefined ? actual === null || actual === undefined : String(actual) !== expected) valid = false;
        return '';
      });
      if (!valid) return false;
      const tag = candidate.match(/^[\w-]+/)?.[0];
      if (tag && this.tagName.toLowerCase() !== tag) return false;
      return [...candidate.matchAll(/\.([\w-]+)/g)].every(match => this.classList.contains(match[1]));
    });
  }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  querySelectorAll(selector) { const result = []; const visit = node => { for (const child of node.children) { if (child.matches(selector)) result.push(child); visit(child); } }; visit(this); return result; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  contains(other) { for (let node = other; node; node = node.parentElement) if (node === this) return true; return false; }
  get isConnected() { for (let node = this; node; node = node.parentElement) if (node === this.ownerDocument.root) return true; return false; }
  focus() { this.ownerDocument.activeElement = this; }
  setPointerCapture(id) { this.captured.add(id); }
  hasPointerCapture(id) { return this.captured.has(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
  get clientWidth() { return this.classList.contains('match-pitches__field') ? this.ownerDocument.fieldWidth : this.classList.contains('match-pitches__player') ? 92 : this.parentElement?.clientWidth || 1000; }
  get clientHeight() { return this.classList.contains('match-pitches__field') ? 460 : this.classList.contains('match-pitches__player') ? 76 : this.parentElement?.clientHeight || 460; }
  get offsetHeight() { return this.clientHeight; }
  getBoundingClientRect() {
    if (this.classList.contains('match-pitches__field')) return { left: 100, top: 200, width: this.clientWidth, height: 460, right: 100 + this.clientWidth, bottom: 660 };
    if (this.classList.contains('match-pitches__player')) {
      const bounds = this.closest('.match-pitches__field').getBoundingClientRect();
      const left = bounds.left + parseFloat(this.styles.get('--player-x')) * bounds.width / 100 - 46;
      const top = bounds.top + parseFloat(this.styles.get('--player-y')) * 460 / 100 - 38;
      return { left, top, width: 92, height: 76, right: left + 92, bottom: top + 76 };
    }
    return this.parentElement?.getBoundingClientRect() || { left: 0, top: 0, width: 1000, height: 460 };
  }
  fire(type, properties = {}) {
    const event = { type, target: this, detail: type === 'click' ? 1 : 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0,
      clientX: 0, clientY: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
      stopImmediatePropagation() { this.stopped = true; this.immediate = true; }, ...properties };
    const nodes = []; for (let node = this; node; node = node.parentElement) nodes.push(node);
    for (const [phase, order] of [[true, nodes.slice().reverse()], [false, nodes]]) for (const node of order) {
      event.currentTarget = node;
      for (const entry of node.listeners.get(type) || []) if (entry.capture === phase) { entry.fn(event); if (event.immediate) break; }
      if (event.stopped) return event;
    }
    return event;
  }
}
const copy = value => JSON.parse(JSON.stringify(value));
const settle = () => new Promise(resolve => setImmediate(resolve));
function team(name = 'Time A', status = 'probable') {
  return { name, status, coach: 'Técnico', formation: '4-3-3', asOf: '02/12/2026', sourceUrl: 'https://example.com/preview', sourceLabel: 'Fonte da escalação',
    players: Array.from({ length: 11 }, (_, i) => ({ name: `${name} ${i}`, position: i === 0 ? 'Goleiro' : 'Jogador', row: i === 0 ? 0 : i < 5 ? 1 : i < 8 ? 2 : 3 })), bench: [], notes: [] };
}
function mount(teams = [team(), team('Time B')], options = {}, baseline = false) {
  const document = { nodes: [], activeElement: null, fullscreenElement: null, fieldWidth: 1000, exits: 0,
    createElement(tag) { return new Element(tag, this); }, createTextNode(value) { const node = new Element('#text', this); node.textContent = value; return node; },
    async exitFullscreen() { this.exits++; this.fullscreenElement = null; } };
  document.root = document.createElement('main');
  const frames = new Map(); let nextFrame = 0;
  const context = vm.createContext({ document, Intl, URL, Map, Set, console, performance: { now: () => 1000 },
    requestAnimationFrame(fn) { const id = ++nextFrame; frames.set(id, fn); return id; }, cancelAnimationFrame(id) { frames.delete(id); } });
  const file = path.join(root,'match-pitches.js');
  vm.runInContext(fs.readFileSync(file, 'utf8').replace('export function mountMatchPitches', 'function mountMatchPitches') + '\nglobalThis.mountMatchPitches=mountMatchPitches;', context);
  const view = context.mountMatchPitches(document.root, teams, options);
  const get = selector => document.root.querySelector(selector);
  const item = (index = 1, side = 0) => get(`[data-team-index="${side}"][data-player-index="${index}"]`);
  const button = (index = 1, side = 0) => item(index, side)?.querySelector('button');
  return { document, view, get, item, button, frames };
}
const place = item => ({ x: parseFloat(item.style.getPropertyValue('--player-x')), y: parseFloat(item.style.getPropertyValue('--player-y')) });
const center = node => { const box = node.getBoundingClientRect(); return { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }; };
function drag(button, dx, dy, end = 'pointerup') { const point = center(button); button.fire('pointerdown', point); button.fire('pointermove', { clientX: point.clientX + dx, clientY: point.clientY + dy }); button.fire(end); }
function snapshot(node) { return { tag: node.tagName, class: node.className, text: node._text, hidden: node.hidden, disabled: node.disabled, attributes: [...node.attributes], dataset: node.dataset, value: node.value, styles: [...node.styles], children: node.children.map(snapshot) }; }

let groups=0;async function check(label,run){await run();groups++;console.log('OK '+label);}
const valid='https://a.espncdn.com/i/teamlogos/soccer/500/819.png';
(async()=>{
 await check('valid publisher badge is decorative and occurs only in a club header',()=>{
  const teams=[{...team('Flamengo'),logoUrl:valid,espnId:'819'},team('Time B')],before=JSON.stringify(teams),t=mount(teams,{layoutOnly:true});
  assert.equal(t.view.querySelectorAll('img').length,1);const img=t.get('.match-pitches__club-crest-image'),crest=t.get('.match-pitches__club-crest');
  assert.equal(img.src,valid);assert.equal(img.alt,'');assert.equal(img.draggable,false);assert.equal(crest.getAttribute('aria-hidden'),'true');assert.ok(img.closest('.match-pitches__club-header'));
  assert.equal(t.view.querySelectorAll('.match-pitches__button').flatMap(node=>node.querySelectorAll('img')).length,0);assert.equal(t.view.querySelectorAll('.match-pitches__disk').flatMap(node=>node.querySelectorAll('img')).length,0);
  assert.equal(JSON.stringify(teams),before);img.fire('load');assert.equal(crest.getAttribute('data-logo-state'),'loaded');assert.equal(t.get('.match-pitches__club-crest-fallback').hidden,true);
 });
 await check('500-dark accepted and failed image falls back without a broken badge',()=>{
  const t=mount([{...team('Flamengo'),logoUrl:valid.replace('/500/','/500-dark/'),espnId:819}],{layoutOnly:true}),img=t.get('.match-pitches__club-crest-image'),crest=t.get('.match-pitches__club-crest');
  img.fire('error');assert.equal(crest.getAttribute('data-logo-state'),'fallback');assert.equal(img.hidden,true);assert.equal(t.get('.match-pitches__club-crest-fallback').hidden,false);assert.ok(t.get('.match-pitches__club-crest-fallback').textContent.trim());assert.match(t.get('.match-pitches__club-name').textContent,/Flamengo/);
 });
 await check('missing, malformed, credentialed, foreign and mismatched logos produce no image request',()=>{
  const invalid=[undefined,null,123,'','javascript:alert(1)','data:image/svg+xml,<svg/>','http://a.espncdn.com/i/teamlogos/soccer/500/819.png','https://a.espncdn.com.evil.example/i/teamlogos/soccer/500/819.png','https://user:pass@a.espncdn.com/i/teamlogos/soccer/500/819.png','https://a.espncdn.com:444/i/teamlogos/soccer/500/819.png','https://a.espncdn.com:443/i/teamlogos/soccer/500/819.png',' '+valid,valid+' ',valid+'?tracker=1',valid+'#fragment',valid.replace('.png','.svg'),valid.replace('/819.','/0.'),valid.replace('/819.','/%38%31%39.'),'https://a.espncdn.com/i/teamlogos/soccer/500/2029.png'];
  for(const logoUrl of invalid){const t=mount([{...team('Flamengo'),logoUrl,espnId:'819'}],{layoutOnly:true});assert.equal(t.view.querySelectorAll('img').length,0,String(logoUrl));assert.equal(t.view.querySelectorAll('.match-pitches__club-crest').length,0,String(logoUrl));assert.equal(t.get('.match-pitches__club-name').textContent,'Flamengo');}
 });
 await check('all published twenty clubs resolve distinct explicit classes, unrelated names remain neutral',()=>{
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'club-catalog-data.json'),'utf8')).clubs.filter(row=>(row.memberships||[]).some(m=>m.competition==='brasileirao'&&String(m.season||row.season)==='2026'));assert.equal(catalog.length,20);
  for(const club of catalog){const t=mount([team(club.name)],{layoutOnly:true});assert.ok(t.get('.match-pitches__half').classList.contains('match-pitches__team--'+club.id),club.name);}
  for(const name of ['Santos Laguna','Flamengo de Outro Lugar','Palmeiras Amador','Clube desconhecido']){const t=mount([team(name)],{layoutOnly:true});assert.doesNotMatch(t.get('.match-pitches__half').className,/match-pitches__team--/);}
 });
 await check('visual logo metadata never enters keyboard or drag layout payloads',async()=>{
  const args=[],teams=[{...team('Flamengo'),logoUrl:valid,espnId:'819'},team('Time B')],before=JSON.stringify(teams),t=mount(teams,{layoutOnly:true,onLayoutSave(...row){args.push(copy(row));return true;}});
  t.button().fire('keydown',{key:'ArrowRight'});await settle();drag(t.button(),35,20);await settle();assert.equal(args.length,2);for(const[name,lineup]of args){assert.equal(name,'Flamengo');assert.deepEqual(Object.keys(lineup).sort(),['formation','players']);assert.equal(lineup.players.length,11);for(const player of lineup.players)assert.ok(Object.keys(player).every(key=>['name','position','row','x','y'].includes(key)));}assert.equal(JSON.stringify(teams),before);
 });
 await check('untrusted labels stay text and destroyed views ignore late image callbacks',()=>{
  const named=team('<script>window.pwned=1</script>'),a=mount([{...named,logoUrl:valid}],{layoutOnly:true});assert.equal(a.view.querySelectorAll('script').length,0);assert.equal(a.get('.match-pitches__club-name').textContent,named.name);
  const t=mount([{...team('Flamengo'),logoUrl:valid,espnId:'819'}],{layoutOnly:true}),img=t.get('.match-pitches__club-crest-image'),crest=t.get('.match-pitches__club-crest'),state=crest.getAttribute('data-logo-state');t.view.destroy();img.fire('load');img.fire('error');assert.equal(crest.getAttribute('data-logo-state'),state);assert.equal(t.document.root.children.length,0);
 });
 console.log(groups+'/'+groups+' club identity Node groups passed; no browser, network, storage or real account used.');
})().catch(error=>{console.error(error);process.exitCode=1;});
