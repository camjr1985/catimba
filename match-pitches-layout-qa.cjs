const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
  const file = baseline ? path.join(__dirname, 'qa/fixtures/match-pitches-before-matchday.txt') : path.join(__dirname, 'match-pitches.js');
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
let groups = 0;
async function check(label, run) { await run(); groups++; console.log(`OK ${label}`); }

(async () => {
  await check('legacy DOM, read-only click and participant editor remain compatible', async () => {
    const teams = [team(), team('Time B', 'confirmed')];
    for (const options of [{}, { participants: [{ id: 'a', name: 'Pessoa A' }], onSave() {} }]) {
      const original = mount(teams, options, true), current = mount(teams, options);
      assert.deepEqual(snapshot(current.view), snapshot(original.view));
      original.button().fire('click', { detail: 0 }); current.button().fire('click', { detail: 0 }); await settle();
      assert.deepEqual(snapshot(current.view), snapshot(original.view));
    }
  });
  await check('legacy participant save and drag retain payload and output', async () => {
    const results = [];
    for (const baseline of [true, false]) {
      const saved = [], t = mount(undefined, { participants: [{ id: 'a', name: 'Pessoa A' }], onSave(...args) { saved.push(copy(args)); } }, baseline);
      drag(t.button(), 160, 20); await settle();
      assert.equal(saved[0][0], 'a'); assert.equal(saved[0][1], 'Time A');
      t.button().fire('click', { detail: 0 }); await settle();
      const editor = t.get('.match-pitches__editor'), inputs = editor.querySelectorAll('input');
      inputs[0].value = 'Nome editado'; inputs[1].value = 'Nova posição';
      editor.querySelector('form').fire('submit'); await settle();
      results.push({ saved, dom: snapshot(t.view) });
    }
    assert.deepEqual(results[0], results[1]);
  });
  await check('layout mode creates no identity, editable name or author save', async () => {
    let authorSaves = 0; const t = mount(undefined, { layoutOnly: true, participants: [{ id: 'fake', name: 'Fake' }], onSave() { authorSaves++; } });
    assert.equal(t.view.querySelectorAll('select,input,form').length, 0);
    t.button().fire('click', { detail: 0 }); await settle();
    assert.equal(t.get('.match-pitches__editor').hidden, true);
    drag(t.button(), 120, 25); await settle();
    assert.equal(authorSaves, 0); assert.match(t.view.textContent, /mantido nesta sessão/); assert.doesNotMatch(t.view.textContent, /Fake|Campinhos de quem|Personalizada/);
  });
  await check('drag and keyboard persist only exact source roster and X/Y', async () => {
    const teams = [team(), team('Time B')], initial = copy(teams), saved = [];
    const t = mount(teams, { layoutOnly: true, onLayoutSave(...args) { saved.push(copy(args)); } });
    drag(t.button(), 200, 30); await settle();
    assert.equal(saved.length, 1); assert.equal(saved[0][0], 'Time A'); assert.equal(saved[0][1].formation, '4-3-3');
    assert.deepEqual(saved[0][1].players.map(({ name, position, row }) => ({ name, position, row })), initial[0].players);
    assert.ok(saved[0][1].players[1].x > 15.5); assert.deepEqual(teams, initial);
    const previous = place(t.item()); assert.equal(t.button().fire('keydown', { key: 'ArrowRight' }).defaultPrevented, true); await settle();
    assert.equal(saved.length, 2); assert.equal(place(t.item()).x, previous.x + 2); assert.equal(t.document.activeElement, t.button());
    const restored = mount(teams, { layoutOnly: true, layoutEdits: { 'Time A': saved[1][1] } }); assert.deepEqual(place(restored.item()), place(t.item()));
  });
  await check('forged names, sectors, order, formation and malformed coordinates are rejected', async () => {
    const original = team(), valid = { formation: original.formation, players: copy(original.players) };
    valid.players[1].x = 70; valid.players[1].y = 60;
    const mutations = [value => { value.players[1].name = 'FORGED'; }, value => { value.players[1].position = 'FORGED'; }, value => { value.players[1].row = 3; },
      value => { [value.players[1], value.players[2]] = [value.players[2], value.players[1]]; }, value => { value.formation = 'Personalizada'; },
      value => { value.players[1].x = -1; }, value => { value.players[1].y = 101; }, value => { value.players[1].x = Infinity; }, value => { value.players.pop(); }];
    for (const mutate of mutations) { const bad = copy(valid); mutate(bad); const t = mount([original], { layoutOnly: true, layoutEdits: { [original.name]: bad } }); assert.equal(place(t.item()).x, 15.5); assert.doesNotMatch(t.view.textContent, /FORGED|Personalizada/); }
  });
  await check('source status, alternatives, notes and empty bench remain honest', async () => {
    const a = team(), b = team('Time B', 'confirmed'); b.asOf = null; b.fetchedAt = '2026-12-02T13:15:00Z'; a.players[2].alternatives = ['Outra opção']; a.notes = ['Dúvida da fonte <script>'];
    const t = mount([a, b], { layoutOnly: true });
    assert.equal(t.get('.match-pitches__badge').textContent, 'ESCALAÇÕES · STATUS POR TIME');
    assert.match(t.view.textContent, /Escalação inicial confirmada/); assert.match(t.view.textContent, /Escalação provável/);
    assert.match(t.view.textContent, /Outra opção/); assert.match(t.view.textContent, /Dúvida da fonte <script>/); assert.equal(t.view.querySelectorAll('script').length, 0);
    assert.match(t.view.textContent, /Reservas não informados/); assert.doesNotMatch(t.view.textContent, /Reservas disponíveis \(0\)/);
    assert.equal(t.get('.match-pitches__source-link').href, 'https://example.com/preview');
    assert.match(t.view.textContent, /Apurado em 02\/12\/2026/);
    assert.match(t.view.textContent, /Consultado em 2026-12-02T13:15:00\.000Z \(UTC\)/);
    b.fetchedAt = 'not-a-date'; assert.doesNotMatch(mount([b], { layoutOnly: true }).view.textContent, /Consultado em|Invalid Date/);
    const unavailable = team('Sem XI', 'unavailable'); unavailable.players = [];
    const empty = mount([unavailable], { layoutOnly: true }); assert.match(empty.view.textContent, /ESCALAÇÕES INDISPONÍVEIS/); assert.doesNotMatch(empty.view.textContent, /provável|PROVÁVEIS/); assert.equal(empty.view.querySelectorAll('.match-pitches__button').length, 0);
    const partial = team('Parcial', 'confirmed'); partial.players.pop(); assert.match(mount([partial], { layoutOnly: true }).view.textContent, /ESCALAÇÕES INDISPONÍVEIS/);
  });
  await check('pointer threshold, cancellation, lost capture and bounds', async () => {
    const saved = [], active = [], t = mount(undefined, { layoutOnly: true, onLayoutSave(...args) { saved.push(args); }, onInteractionChange(value) { active.push(value); } });
    const original = place(t.item()); drag(t.button(), 2, 1); assert.deepEqual(place(t.item()), original);
    drag(t.button(), 200, 20, 'pointercancel'); assert.deepEqual(place(t.item()), original);
    drag(t.button(), 200, 20, 'lostpointercapture'); assert.deepEqual(place(t.item()), original); assert.equal(saved.length, 0); assert.equal(t.view.isInteracting(), false);
    drag(t.button(), 10000, -10000); await settle(); const box = t.item().getBoundingClientRect(), field = t.get('.match-pitches__field').getBoundingClientRect();
    assert.ok(box.left >= field.left - .01 && box.right <= field.right + .01 && box.top >= field.top - .01 && box.bottom <= field.bottom + .01);
    assert.deepEqual(active, [true, false, true, false, true, false, true, false]);
  });
  await check('pending save stays interacting, failure keeps session layout without claiming persistence', async () => {
    let reject; const active = [], t = mount(undefined, { layoutOnly: true, onLayoutSave() { return new Promise((resolve, fail) => { reject = fail; }); }, onInteractionChange(value) { active.push(value); } });
    drag(t.button(), 200, 30); assert.equal(t.view.isInteracting(), true); assert.deepEqual(active, [true]);
    reject(Error('quota')); await settle(); assert.equal(t.view.isInteracting(), false); assert.deepEqual(active, [true, false]); assert.ok(place(t.item()).x > 15.5); assert.match(t.view.textContent, /Não foi possível guardar.*apenas nesta sessão/);
  });
  await check('destroy releases capture, events and frames, including idempotence', async () => {
    const active = [], t = mount(undefined, { layoutOnly: true, onInteractionChange(value) { active.push(value); } }), button = t.button();
    button.fire('pointerdown', center(button)); button.fire('pointermove', { clientX: 800, clientY: 400 }); assert.equal(button.captured.size, 1); assert.equal(t.view.isInteracting(), true); assert.equal(t.frames.size, 22);
    t.view.destroy(); t.view.destroy(); assert.equal(button.captured.size, 0); assert.equal(t.view.isConnected, false); assert.equal(t.frames.size, 0); assert.deepEqual(active, [true, false]);
    assert.equal(t.document.nodes.reduce((sum, node) => sum + [...node.listeners.values()].reduce((count, values) => count + values.length, 0), 0), 0);
    button.fire('pointerup'); button.fire('keydown', { key: 'ArrowDown' }); assert.equal(t.view.isInteracting(), false);
  });
  await check('destroy while save pending prevents a later DOM resurrection', async () => {
    let resolve; const t = mount(undefined, { layoutOnly: true, onLayoutSave() { return new Promise(done => { resolve = done; }); } }); drag(t.button(), 200, 20); t.view.destroy(); resolve(true); await settle(); assert.equal(t.document.root.children.length, 0); assert.equal(t.frames.size, 0);
    const legacy = mount(undefined, { participants: [{ id: 'a', name: 'Pessoa A' }], onSave() {} });
    legacy.button().fire('click', { detail: 0 }); legacy.view.destroy(); await settle();
    assert.equal(legacy.document.nodes.reduce((sum, node) => sum + [...node.listeners.values()].reduce((count, values) => count + values.length, 0), 0), 0, 'pending legacy editor must not register listeners after destroy');
  });
  await check('fullscreen and overlay close on destroy without deferred re-entry', async () => {
    const t = mount(undefined, { layoutOnly: true }), graphic = t.get('.match-pitches__graphic');
    t.get('.match-pitches__action').fire('click'); await settle(); assert.equal(t.view.isInteracting(), true); assert.equal(graphic.classList.contains('match-pitches__graphic--expanded'), true);
    t.document.fullscreenElement = graphic; t.view.destroy(); await settle(); assert.equal(t.document.exits, 1); assert.equal(t.document.fullscreenElement, null); assert.equal(graphic.classList.contains('match-pitches__graphic--expanded'), false);
    let finish; const pending = mount(undefined, { layoutOnly: true }), pendingGraphic = pending.get('.match-pitches__graphic');
    pendingGraphic.requestFullscreen = () => new Promise(resolve => { finish = () => { pending.document.fullscreenElement = pendingGraphic; resolve(); }; });
    pending.get('.match-pitches__action').fire('click'); pending.view.destroy(); finish(); await settle(); assert.equal(pending.document.fullscreenElement, null); assert.equal(pending.document.exits, 1);
  });
  console.log(`Match pitches layout QA aprovado: ${groups}/${groups} grupos.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
