const assert = require('node:assert/strict');

class FakeNode {
  constructor(document) {
    this.ownerDocument = document;
    this.attributes = new Map();
    this.listeners = new Map();
    this.classList = { add: value => this.classes.add(value) };
    this.classes = new Set();
    this.value = '';
    this.selectionStart = this.selectionEnd = 0;
    this.selectionDirection = 'none';
    this.hidden = false;
    this.textContent = '';
    this.parentNode = null;
    this.isConnected = true;
    this.valueWrites = 0;
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  removeAttribute(name) { this.attributes.delete(name); }
  setCustomValidity(value) { assert.equal(value, '', 'Never use blocking native validity for typing'); }
  reportValidity() { throw Error('Native validation popup must never run'); }
  select() { this.setSelectionRange(0, this.value.length); }
  setSelectionRange(start, end, direction = 'none') {
    this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction;
  }
  insertAdjacentElement(where, node) {
    assert.equal(where, 'afterend');
    node.parentNode = this.parentNode;
    this.parentNode.children.splice(this.parentNode.children.indexOf(this) + 1, 0, node);
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }
  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }
  removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
  emit(type, properties = {}) {
    const event = { type, target: this, cancelable: true, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, ...properties };
    for (const listener of this.listeners.get(type) || []) listener(event);
    return event;
  }
  focus() { this.ownerDocument.activeElement = this; this.emit('focus'); }
  blur() { this.ownerDocument.activeElement = null; this.emit('blur'); }
}

function field(value = '') {
  const document = { activeElement: null, createElement() { return new FakeNode(this); } };
  const input = new FakeNode(document);
  input.value = value;
  input.parentNode = { children: [input] };
  return input;
}

function insert(input, text) {
  const before = input.emit('beforeinput', { inputType: 'insertText', data: text });
  if (before.defaultPrevented) return false;
  const start = input.selectionStart, end = input.selectionEnd;
  input.value = input.value.slice(0, start) + text + input.value.slice(end);
  input.setSelectionRange(start + text.length, start + text.length);
  input.emit('input');
  return true;
}

(async () => {
  const { enhanceScoreInput } = await import('./score-input.js');
  let passed = 0;
  function test(name, run) { run(); passed++; console.log(`OK ${name}`); }

  test('blank and zero are distinct, and valid typing saves immediately', () => {
    const input = field(), values = [], commits = [], next = [];
    enhanceScoreInput(input, { onValue: value => values.push(value),
      onCommit: value => commits.push(value), onNext: value => next.push(value) });
    assert.equal(input.type, 'text'); assert.equal(input.inputMode, 'numeric');
    assert.equal(input.maxLength, 2); assert.equal(input.pattern, '[0-9]{1,2}');
    assert.equal(input.autocomplete, 'off'); assert.equal(input.enterKeyHint, 'next');
    input.focus(); insert(input, '0');
    assert.deepEqual(values, [0]); assert.equal(next.length, 0); assert.equal(commits.length, 0);
    input.emit('beforeinput', { inputType: 'deleteContentBackward', data: null });
    input.value = ''; input.setSelectionRange(0, 0); input.emit('input');
    assert.deepEqual(values, [0, null]);
  });

  test('first mouse focus replaces existing score rather than appending', () => {
    const input = field('21'), values = [];
    enhanceScoreInput(input, { onValue: value => values.push(value) });
    input.emit('pointerdown'); input.focus();
    // A browser can otherwise put the caret after the default focus action.
    input.setSelectionRange(2, 2);
    input.emit('pointerup');
    const mouseup = input.emit('mouseup');
    assert.equal(mouseup.defaultPrevented, true);
    assert.deepEqual([input.selectionStart, input.selectionEnd], [0, 2]);
    insert(input, '2');
    assert.equal(input.value, '2'); assert.deepEqual(values, [2]);
  });

  test('subsequent click and arrows can position the caret normally', () => {
    const input = field('21'); enhanceScoreInput(input); input.focus();
    input.emit('pointerdown'); input.setSelectionRange(1, 1); input.emit('pointerup');
    const mouseup = input.emit('mouseup');
    assert.equal(mouseup.defaultPrevented, false);
    assert.deepEqual([input.selectionStart, input.selectionEnd], [1, 1]);
    const arrow = input.emit('keydown', { key: 'ArrowLeft' });
    assert.equal(arrow.defaultPrevented, false);
  });

  test('invalid pasted expressions and long scores never turn into another number', () => {
    const input = field('2'), values = [];
    enhanceScoreInput(input, { onValue: value => values.push(value) }); input.focus();
    for (const text of ['1.5', '1e2', '100', '-1', 'a', '2 1']) {
      const paste = input.emit('paste', { clipboardData: { getData: () => text } });
      assert.equal(paste.defaultPrevented, true, text); assert.equal(input.value, '2');
    }
    assert.deepEqual(values, []);
    const error = input.parentNode.children[1];
    assert.equal(error.hidden, false); assert.match(error.textContent, /0 a 99/);
    assert.equal(input.getAttribute('aria-invalid'), 'false');
  });

  test('invalid typing and unsupported input fallback preserve last value and selection', () => {
    const input = field('12'), values = [];
    enhanceScoreInput(input, { onValue: value => values.push(value) }); input.focus();
    assert.equal(insert(input, 'e'), false); assert.equal(input.value, '12');
    input.setSelectionRange(0, 2);
    input.emit('beforeinput', { inputType: 'insertFromUnknown', data: null });
    input.value = '1.5'; input.setSelectionRange(3, 3); input.emit('input');
    assert.equal(input.value, '12');
    assert.deepEqual([input.selectionStart, input.selectionEnd], [0, 2]);
    assert.deepEqual(values, []);
    insert(input, '3'); assert.deepEqual(values, [3]);
    assert.equal(input.parentNode.children[1].hidden, true);
  });

  test('Enter commits once, suppresses form submission and advances only explicitly', () => {
    const input = field(), commits = [], next = [];
    enhanceScoreInput(input, { onCommit: (value, detail) => commits.push([value, detail.reason]),
      onNext: current => { next.push(current); current.blur(); } });
    input.focus(); insert(input, '1'); insert(input, '2');
    assert.equal(next.length, 0);
    const enter = input.emit('keydown', { key: 'Enter' });
    assert.equal(enter.defaultPrevented, true);
    assert.deepEqual(commits, [[12, 'enter']]); assert.deepEqual(next, [input]);
  });

  test('blur commits the latest edit without moving focus', () => {
    const input = field(), commits = [], next = [];
    enhanceScoreInput(input, { onCommit: (value, detail) => commits.push([value, detail.reason]),
      onNext: value => next.push(value) });
    input.focus(); insert(input, '9'); input.blur();
    assert.deepEqual(commits, [[9, 'blur']]); assert.deepEqual(next, []);
    input.focus(); insert(input, '8'); input.blur();
    assert.deepEqual(commits, [[9, 'blur'], [8, 'blur']]);
  });

  test('revisiting an unchanged score still commits when leaving that focus visit', () => {
    const input = field('2'), commits = [];
    enhanceScoreInput(input, { onCommit: value => commits.push(value) });
    input.focus(); input.blur();
    input.focus(); input.blur();
    assert.deepEqual(commits, [2, 2], 'Leaving an unchanged revisited field must flush deferred previews');
  });

  test('controller sync never invokes callbacks or rewrites the active same value', () => {
    const input = field('01'), values = [], commits = [];
    const controller = enhanceScoreInput(input, { onValue: value => values.push(value), onCommit: value => commits.push(value) });
    input.focus(); input.setSelectionRange(1, 1);
    assert.equal(controller.setValue(1), true); assert.equal(input.value, '01');
    assert.deepEqual([input.selectionStart, input.selectionEnd], [1, 1]);
    assert.equal(controller.setValue(3), true); assert.equal(input.value, '3');
    assert.equal(controller.setValue(100), false); assert.equal(input.value, '3');
    assert.equal(controller.setValue(null), true); assert.equal(input.value, '');
    assert.deepEqual(values, []); assert.deepEqual(commits, []);
  });

  test('IME composition stays editable and only saves its valid completed text', () => {
    const input = field('1'), values = [], commits = [], next = [];
    const controller = enhanceScoreInput(input, { onValue: value => values.push(value),
      onCommit: value => commits.push(value), onNext: value => next.push(value) });
    input.focus(); input.emit('compositionstart');
    input.value = 'あ'; input.emit('input', { isComposing: true });
    assert.equal(input.value, 'あ'); assert.deepEqual(values, []);
    assert.equal(controller.setValue(1), false, 'Do not replace ongoing composition');
    const enter = input.emit('keydown', { key: 'Enter', isComposing: true });
    assert.equal(enter.defaultPrevented, false); assert.deepEqual(next, []);
    input.value = '42'; input.emit('compositionend'); input.emit('input');
    assert.deepEqual(values, [42]); assert.deepEqual(commits, []);
  });

  test('blur during IME waits, then rejects invalid final text and commits retained value', () => {
    const input = field('7'), values = [], commits = [];
    enhanceScoreInput(input, { onValue: value => values.push(value), onCommit: value => commits.push(value) });
    input.focus(); input.emit('compositionstart'); input.value = '文';
    input.blur(); assert.deepEqual(commits, []);
    input.emit('compositionend');
    assert.equal(input.value, '7'); assert.deepEqual(values, []); assert.deepEqual(commits, [7]);
  });

  test('descriptions survive cleanup and cancelled controls have no event effects', () => {
    const input = field('2'), values = [];
    input.setAttribute('aria-describedby', 'existing-help');
    const controller = enhanceScoreInput(input, { onValue: value => values.push(value) });
    assert.match(input.getAttribute('aria-describedby'), /^existing-help catimba-score-error-/);
    assert.equal(input.parentNode.children.length, 2);
    controller.cancel(); controller.cancel();
    assert.equal(input.getAttribute('aria-describedby'), 'existing-help');
    assert.equal(input.parentNode.children.length, 1);
    input.value = '3'; input.emit('input'); assert.deepEqual(values, []);
    assert.equal(controller.setValue(4), false);
  });

  test('enhancement before mounting still attaches feedback on first focus', () => {
    const input = field(); input.parentNode = null;
    enhanceScoreInput(input);
    input.parentNode = { children: [input] }; input.focus();
    assert.equal(input.parentNode.children.length, 2);
    assert.equal(input.parentNode.children[1].hidden, true);
  });

  console.log(`Score input QA aprovado: ${passed} cenários.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
