/* Color cascade/contrast contracts. This does not start a browser or certify layout. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = __dirname;
const allowUnlinked = process.argv.includes('--allow-unlinked');
const themePath = path.join(ROOT, 'site-theme.css');
const theme = fs.readFileSync(themePath, 'utf8');

// Reuse the repository model of selectors, specificity, source order, background
// shorthand and computed/inherited custom properties. Club tests themselves do not run.
const shared = fs.readFileSync(path.join(ROOT, 'club-picker-style-qa.cjs'), 'utf8');
const boundary = shared.indexOf('\nconst index=fs.readFileSync(');
assert.ok(boundary > 0, 'Shared cascade helper boundary changed');
const sandbox = { require, __dirname: ROOT, console };
vm.runInNewContext(shared.slice(0, boundary) + '\nglobalThis.model={rulesFrom,cascade,element,specificity};', sandbox, { timeout: 1000 });
const { rulesFrom, cascade, element } = sandbox.model;
const themeRules = rulesFrom(theme);
assert.ok(shared.includes('function custom(property'), 'Custom properties must be computed with inheritance');

const allowedProperties = /^(?:--[\w-]+|color-scheme|color|background-(?:color|image|repeat|position|size)|border-(?:color|left-color|right-color|top-color|bottom-color)|outline(?:-color|-offset)?|opacity|caret-color|accent-color|scrollbar-color|text-shadow)$/;
for (const rule of themeRules) for (const declaration of rule.declarations) {
  assert.match(declaration.property, allowedProperties, `Theme must not own layout/drag behavior: ${declaration.property}`);
  assert.equal(declaration.important, false, 'Theme cannot depend on important overrides');
  if (!declaration.property.startsWith('--')) {
    assert.doesNotMatch(declaration.value, /#[\da-f]{3,8}\b/i, `Color literal outside canonical tokens: ${declaration.property}`);
  }
}
assert.doesNotMatch(theme, /(?:^|[;{\s])(?:filter|overflow(?:-x)?|position|width|height|transform|touch-action)\s*:/, 'Theme cannot recolor media or modify geometry');

const integrationProblems = [];
function stylesForEntry(filename) {
  const html = fs.readFileSync(path.join(ROOT, filename), 'utf8');
  const parts = [];
  const styleTags = /<style\b[^>]*>([\s\S]*?)<\/style>|<link\b(?=[^>]*\brel="stylesheet")(?=[^>]*\bhref="([^"]+)")[^>]*>/g;
  let match;
  while ((match = styleTags.exec(html))) {
    if (match[1] !== undefined) parts.push({ name: '<inline>', css: match[1] });
    else {
      const source = match[2].split(/[?#]/, 1)[0];
      assert.doesNotMatch(source, /^(?:https?:|\/\/)/, 'External stylesheet is absent from the model');
      const absolute = path.resolve(ROOT, path.dirname(filename), source);
      assert.ok(fs.existsSync(absolute), `${filename} missing CSS ${source}`);
      parts.push({ name: path.basename(absolute), css: fs.readFileSync(absolute, 'utf8') });
    }
  }
  // A noscript-only geometry fallback can appear later. It cannot change any
  // paint/custom property, otherwise it becomes another competing color source.
  const colorProperty = /^(?:--|color(?:-scheme)?$|background(?:-|$)|border(?:-|$)|outline(?:-|$)|(?:box|text)-shadow$|opacity$|filter$|fill$|stroke$|accent-color$|caret-color$|scrollbar-color$)/;
  const colorParts = parts.filter(part => part.name !== '<inline>' || rulesFrom(part.css).some(rule => rule.declarations.some(declaration => colorProperty.test(declaration.property))));
  const links = parts.filter(part => part.name === 'site-theme.css');
  const themeIndex=colorParts.findIndex(part=>part.name==='site-theme.css'),tail=colorParts.slice(themeIndex+1);
  const skinScopes={
    'standings-ui.css':/^body #main-content (?:#standings(?:\s|$)|\.prediction-confrontation(?:[-\s.]|$)|#comparison-status(?:\s|$))/,
    'club-finder.css':/^(?:\.club-finder(?:\s|\[|:|\.|$)|body #main-content \.club-finder(?:\s|\[|:|\.|$))/,
    'competition-navigation.css':/^(?:\.competition-navigation(?:\s|,|$)|\.central-navigation-disclosure__table-action$|body\[data-site-section="tables"\] #main-content )/,
    'audience-visible.css':/^body(?:\.is-broadcast|\.is-recording-mode)? #main-content \.portal-audience(?:\s|$)/,
    'news-editorial.css':/^body\[data-site-section="news"\] #main-content (?:\.news-|:is\(\.news-club-shortcuts-all,\.news-interior-link\))/,
    'shared-picks-ui.css':/^\.shared-picks(?:\b|__)/,
    'shared-picks-entry.css':/^(?:\.catimba-shared-(?:account|editor)(?:[-_ .:#\[]|$)|\.portal-header \.portal-brand-row>\.catimba-shared-account-slot$)/,
    'table-matchday.css':/^\.table-matchday(?:\b|__|[- .:#\[])/,
    'jornal-expresso.css':/^body(?:\.is-broadcast)? #main-content #jornal-expresso(?:\b|[ .:#\[])/,
    'portal-branding.css':/^(?:\.portal-header(?:\s|$)|body(?:\.is-broadcast|\.is-recording-mode)? #main-content (?:\.portal-live-|#brand-hub\b|\.brand-))/
  };
  const tableSkin=filename==='index.html'&&tail.length>0&&tail.every(part=>Object.hasOwn(skinScopes,part.name));
  if(tableSkin)for(const part of tail)for(const rule of rulesFrom(part.css))for(const selector of rule.selectors)assert.match(selector,skinScopes[part.name],`The presentation exception must stay scoped in ${part.name}: ${selector}`);
  if (links.length !== 1 || colorParts.at(-1)?.name !== 'site-theme.css'&&!tableSkin) {
    integrationProblems.push(`${filename}: site-theme.css must be the final color stylesheet/style block, exactly once`);
  }
  // --allow-unlinked is explicit pre-integration QA, never an integration approval.
  return links.length?parts.flatMap(part=>part.name==='site-theme.css'?themeRules:rulesFrom(part.css)):[...parts.flatMap(part=>rulesFrom(part.css)),...themeRules];
}
const rules = stylesForEntry('index.html');
const chronicleRules = stylesForEntry('cronica-carlinhos.html');
stylesForEntry('cronica-tiba.html');
const articleFiles = fs.readdirSync(path.join(ROOT, 'noticias'), { withFileTypes: true })
  .filter(entry => entry.isDirectory() && fs.existsSync(path.join(ROOT, 'noticias', entry.name, 'index.html')))
  .map(entry => path.join('noticias', entry.name, 'index.html'));
assert.ok(articleFiles.length > 0, 'Static article entries must be included');
const articleRules = stylesForEntry(articleFiles[0]);
for (const filename of articleFiles.slice(1)) stylesForEntry(filename);
const builder = fs.readFileSync(path.join(ROOT, 'scripts', 'build-news-pages.cjs'), 'utf8');
if (!/site-theme\.css/.test(builder)) integrationProblems.push('scripts/build-news-pages.cjs: generated articles need the shared theme');

function root(section = 'news', classes = '', mainId = 'main-content') {
  const html = element('html');
  const body = element('body', html, { classes, attrs: { 'data-site-section': section } });
  const main = element('main', body, { attrs: { id: mainId } });
  return { html, body, main };
}
const child = (parent, tag, classes = '', attrs = {}, states = []) => element(tag, parent, { classes, attrs, states });
const groups = Object.fromEntries(['news', 'tables', 'picks', 'tv'].map(section => [section, root(section)]));
const broadcast = root('tables', 'is-broadcast broadcast-scene-news');
const regularCases = [];
function add(label, node, background = '--catimba-surface', color = '--catimba-text') {
  regularCases.push({ label, node, background, color });
  return node;
}
for (const [section, fixture] of Object.entries(groups)) {
  const panel = add(`${section}: section`, child(fixture.main, 'section', section === 'news' ? 'news-section' : '', section === 'tables' ? { id: 'standings-board' } : {}));
  add(`${section}: field`, child(panel, 'input'));
  add(`${section}: select`, child(panel, 'select'));
  add(`${section}: action`, child(panel, 'button'), '--catimba-action', '--catimba-action-text');
  add(`${section}: action hover`, child(panel, 'button', '', {}, ['hover']), '--catimba-action-hover', '--catimba-action-text');
  add(`${section}: disabled action`, child(panel, 'button', '', { disabled: '' }, ['hover']), '--catimba-disabled', '--catimba-disabled-text');
  add(`${section}: selected action`, child(panel, 'button', '', { 'aria-pressed': 'true' }), '--catimba-selected', '--catimba-selected-text');
}
// Tags match the public modules (not synthetic section wrappers that can mask a missing rule).
for (const [section, components] of Object.entries({
  news: [['article', 'news-card'], ['p', 'news-club-availability'], ['div', 'news-filter-fields'], ['details', 'news-filter-details']],
  tables: [['section', 'central-navigation'], ['div', 'standings-switcher'], ['section', 'prediction-confrontation-card'], ['article', 'board-result'], ['div', 'match-explorer__summary'], ['section', 'borderos-panel'], ['article', 'borderos-panel__card'], ['div', 'live-match'], ['section', 'live-pitch'], ['div', 'live-pitch__detail'], ['details', 'catimba-pitch'], ['div', 'match-pitches__graphic'], ['section', 'match-pitches__team'], ['div', 'match-pitches__editor'], ['div', 'x-gallery'], ['figure', 'x-gallery__card'], ['figcaption', 'x-gallery__caption']],
  picks: [['article', 'title-picks__card'], ['fieldset', 'title-picks__final-pick'], ['div', 'ranking-item']],
  tv: [['section', 'live-tv-screen'], ['div', 'live-tv-empty-guide']]
})) for (const [tag, name] of components) {
  add(`${section}: ${name}`, child(groups[section].main, tag, name, name === 'news-filter-details' ? { open: '' } : {}), '--catimba-surface', name === 'x-gallery__caption' ? '--catimba-muted' : '--catimba-text');
}
const picker = child(groups.news.main, 'details', 'club-selection', { open: '' });
const club = child(picker, 'div', 'news-clubs');
for (const state of ['default', 'hover', 'selected', 'selected-hover', 'disabled', 'selected-disabled', 'selected-disabled-hover']) {
  const selected = state.startsWith('selected');
  const disabled = state.includes('disabled');
  const button = add(`club tile ${state}`, child(club, 'button', 'news-club-button', { ...(selected ? { 'aria-pressed': 'true' } : {}), ...(disabled ? { disabled: '' } : {}) }, state.includes('hover') ? ['hover'] : []),
    disabled ? '--catimba-disabled' : selected ? state.includes('hover') ? '--catimba-action-hover' : '--catimba-selected' : state === 'hover' ? '--catimba-surface-alt' : '--catimba-surface',
    disabled ? '--catimba-disabled-text' : selected ? '--catimba-selected-text' : '--catimba-text');
  const small = child(child(button, 'span'), 'small');
  regularCases.push({ label: `club metadata ${state}`, node: small, parentSurface: button, color: disabled ? '--catimba-disabled-text' : selected ? '--catimba-selected-muted' : '--catimba-text' });
}
const chosen = add('selected club banner', child(club, 'div', 'news-selected-club'), '--catimba-selected', '--catimba-selected-text');
add('selected club clear action', child(chosen, 'button'), '--catimba-surface', '--catimba-text');
regularCases.push({ label: 'selected club title', node: child(chosen, 'strong'), parentSurface: chosen, color: '--catimba-selected-text' });
regularCases.push({ label: 'selected club metadata', node: child(chosen, 'span'), parentSurface: chosen, color: '--catimba-selected-muted' });
for (const selected of [false, true]) {
  const game = add(`TV game ${selected ? 'selected' : 'default'}`, child(groups.tv.main, 'button', 'live-tv-game', selected ? { 'aria-pressed': 'true' } : {}), selected ? '--catimba-selected' : '--catimba-surface', selected ? '--catimba-selected-text' : '--catimba-text');
  regularCases.push({ label: `TV metadata ${selected}`, node: child(game, 'small'), parentSurface: game, color: selected ? '--catimba-selected-muted' : '--catimba-muted' });
  const reserve = add(`reserve ${selected ? 'selected' : 'default'}`, child(groups.tables.main, 'button', 'live-pitch__reserve', selected ? { 'aria-pressed': 'true' } : {}), selected ? '--catimba-selected' : '--catimba-surface', selected ? '--catimba-selected-text' : '--catimba-text');
  regularCases.push({ label: `reserve number ${selected}`, node: child(reserve, 'span', 'live-pitch__reserve-number'), parentSurface: reserve, color: selected ? '--catimba-selected-text' : '--catimba-text' });
}
const newsActions = child(groups.news.main, 'div', 'news-actions');
const editorialCard=child(groups.news.main,'article','news-card'),editorialActions=child(editorialCard,'div','news-actions');
regularCases.push({label:'editorial read link',node:child(editorialActions,'a','news-read'),parentSurface:groups.news.body,color:'--catimba-text',transparent:true});
regularCases.push({label:'editorial share action',node:child(editorialActions,'button'),parentSurface:groups.news.body,color:'--catimba-muted',transparent:true});
const visibleAudience=child(child(groups.news.main,'aside','portal-audience'),'div','audience-strip');
const visibleAudienceCard=child(visibleAudience,'a','audience-card audience-card--youtube');
for(const[name,color]of[['audience-label','--catimba-muted'],['audience-value','--catimba-text'],['audience-note','--catimba-muted']])regularCases.push({label:'visible '+name,node:child(visibleAudienceCard,'span',name),parentSurface:groups.news.body,color});
add('news read primary link', child(newsActions, 'a', 'news-read'), '--catimba-action', '--catimba-action-text');
add('news read primary hover', child(newsActions, 'a', 'news-read', {}, ['hover']), '--catimba-action-hover', '--catimba-action-text');
add('TV status', child(groups.tv.main, 'p', 'live-tv-status'), '--catimba-surface', '--catimba-muted');
add('comparison status', child(groups.tables.main, 'p', '', { id: 'comparison-status' }), '--catimba-surface-alt', '--catimba-muted');
add('classification details', child(groups.tables.main, 'details', 'qualified-list'));
add('storage audit', child(groups.tables.main, 'details', '', { id: 'storage-audit' }));
add('prediction update actions', child(groups.tables.main, 'div', 'prediction-update-links'));
const history = child(groups.tables.main, 'table', 'saved-history__table');
add('history caption', child(history, 'caption'));
add('history header', child(child(history, 'tr'), 'th'));
add('history pick', child(child(history, 'tr'), 'td', 'saved-history__pick'), '--catimba-surface-alt');
for (const zone of ['libertadores', 'sulamericana', 'relegation']) {
  const row = add(`zone ${zone}`, child(history, 'tr', `zone-${zone}`), `--catimba-zone-${zone}-surface`);
  regularCases.push({ label: `zone ${zone} text`, node: child(row, 'td', '', {}, ['first-child']), parentSurface: row, color: '--catimba-text' });
  regularCases.push({ label: `zone ${zone} note`, node: child(child(row, 'td', 'standing-zone'), 'small'), parentSurface: row, color: '--catimba-muted' });
}
for (const [name, bg, fg] of [
  ['notice', '--catimba-warning-surface', '--catimba-warning'],
  ['saved-history__empty', '--catimba-warning-surface', '--catimba-warning'],
  ['live-match__badge--live', '--catimba-error-surface', '--catimba-error'],
  ['live-match__badge--ended', '--catimba-success-surface', '--catimba-success'],
  ['official-result', '--catimba-success-surface', '--catimba-success']
]) add(name, child(groups.tables.main, 'p', name.includes('badge') ? `live-match__badge ${name}` : name), bg, fg);
regularCases.push({ label: 'score error', node: child(groups.picks.main, 'span', 'score-input-error'), parentSurface: groups.picks.body, color: '--catimba-error' });
regularCases.push({ label: 'title pick error overrides success', node: child(groups.picks.main, 'p', 'title-picks__status title-picks__status--error'), parentSurface: groups.picks.body, color: '--catimba-error' });
for (const [tag, name] of [['div', 'live-match'], ['section', 'live-pitch'], ['div', 'live-pitch__detail'], ['div', 'x-gallery'], ['figcaption', 'x-gallery__caption']]) add(`broadcast ${name}`, child(broadcast.main, tag, name), '--catimba-surface', name === 'x-gallery__caption' ? '--catimba-muted' : '--catimba-text');
const stage = add('broadcast news canvas', child(broadcast.body, 'div', 'broadcast-news'));
add('broadcast news image fallback', child(stage, 'div', 'broadcast-news__image-fallback'));
const reader = child(groups.news.body, 'dialog', 'news-reader news-reader--page', { open: '' });
add('page reader', reader);
add('page reader top', child(reader, 'div', 'news-reader-top'));
const readBody = child(reader, 'div', 'news-reader-body');
regularCases.push({ label: 'page reader content', node: readBody, parentSurface: reader, color: '--catimba-text' });
regularCases.push({ label: 'page reader subtitle', node: child(reader, 'p', 'news-reader-meta'), parentSurface: reader, color: '--catimba-muted' });
const attribution = child(reader, 'footer', 'news-reader-attribution');
const attributionLink = child(attribution, 'a', 'news-reader-source');
regularCases.push({ label: 'page reader quiet source', node: attributionLink, parentSurface: reader, color: '--catimba-muted', transparent: true });
const updateNotice = add('update notice', child(groups.news.body, 'aside', 'site-update-notice'));
add('update notice primary action', child(updateNotice, 'button'), '--catimba-action', '--catimba-action-text');
add('update notice dismiss', child(updateNotice, 'button', '', {}, ['last-child']), '--catimba-surface', '--catimba-text');
// Published Central uses a BUTTON with this link-like class; index also has an anchor.
const historyNavigation=child(groups.picks.main,'section','central-navigation');
const historyShortcuts=child(child(historyNavigation,'div','central-predictions'),'div','prediction-shortcuts');
child(historyShortcuts,'button');
const historyButton=add('published history button',child(historyNavigation,'button','prediction-history-link'),'--catimba-action','--catimba-action-text');
add('published history button hover',child(historyNavigation,'button','prediction-history-link',{},['hover']),'--catimba-action-hover','--catimba-action-text');
const historyFocus=add('published history button focus',child(historyNavigation,'button','prediction-history-link',{},['focus-visible']),'--catimba-action','--catimba-action-text');
regularCases.push({label:'history anchor stays a text link',node:child(historyNavigation,'a','prediction-history-link'),parentSurface:historyNavigation,color:'--catimba-text',transparent:true});
const historyFilters=child(child(historyNavigation,'div','central-navigation__filters'),'div','filters');
const historySelect=child(child(historyFilters,'label'),'select','',{id:'competition-area'});
const games=child(groups.picks.main,'section','',{id:'games'}),game=child(games,'article');
const gameTitle=child(game,'h3');
const guestForm=child(child(groups.picks.main,'section','',{id:'ranking-section'}),'form','inline-form',{id:'guest-form'}),guestInput=child(guestForm,'input','',{id:'guest-name'}),guestButton=child(guestForm,'button','',{type:'submit'});
const scoreRow=child(game,'div','score-row');
child(scoreRow,'span');const scoreInputs=child(scoreRow,'span','score-inputs'),scoreTeam=child(scoreInputs,'label','score-team'),scoreField=child(scoreTeam,'input','catimba-score-input'),scoreVersus=child(scoreInputs,'span');
const officialSource=child(child(game,'p','official-result',{'data-official-match':'brasileirao:2026:cbf:371'}),'a');
const brand = add('channel inverse', child(groups.news.main, 'a', 'brand-channel'), '--catimba-inverse', '--catimba-inverse-text');
regularCases.push({ label: 'channel title', node: child(brand, 'strong'), parentSurface: brand, color: '--catimba-inverse-text' });
const focus = child(groups.tv.main, 'button', '', {}, ['focus-visible']);
const pitch = child(groups.tables.main, 'section', 'live-pitch');
const field = child(pitch, 'div', 'live-pitch__field');
const half = child(field, 'div', 'live-pitch__half live-pitch__half--away');
const player = child(half, 'button', 'live-pitch__button live-pitch__button--keeper');
const disk = child(player, 'span', 'live-pitch__disk');
const matchGraphic = child(groups.tables.main, 'section', 'match-pitches__graphic');
const matchField = child(matchGraphic, 'div', 'match-pitches__field');
const matchTeam = child(matchField, 'div', 'match-pitches__team--estudiantes');
const matchPlayer = child(matchTeam, 'button', 'match-pitches__button');
const matchDisk = child(matchPlayer, 'span', 'match-pitches__disk match-pitches__disk--goalkeeper');

function hex(value) {
  assert.match(value || '', /^#[\da-f]{3}(?:[\da-f]{3})?$/i, `Unsupported opaque contrast color ${value}`);
  const digits = value.slice(1); return (digits.length === 3 ? [...digits].map(v => v + v).join('') : digits).match(/../g).map(v => parseInt(v, 16) / 255);
}
function luminance(value) { return hex(value).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0); }
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }
const alternate = `:root{--catimba-background:#edf0f3;--catimba-surface:#fbfdff;--catimba-surface-alt:#e8edf2;--catimba-text:#18202a;--catimba-muted:#485664;--catimba-border:#7b8795;--catimba-action:#203044;--catimba-action-text:#fff;--catimba-action-hover:#34455d;--catimba-selected:#2c3d53;--catimba-selected-text:#fff;--catimba-selected-muted:#e4edf7;--catimba-disabled:#dde4eb;--catimba-disabled-text:#485664;--catimba-inverse:#1a293b;--catimba-inverse-text:#fff;--catimba-inverse-muted:#e0e7ef;--catimba-focus:#624d00;--catimba-accent:#f7cf35;--catimba-accent-text:#18202a;--catimba-success:#174c30;--catimba-success-surface:#edf7ef;--catimba-warning:#584100;--catimba-warning-surface:#fff2bf;--catimba-error:#862133;--catimba-error-surface:#ffedf1;--catimba-zone-libertadores:#216343;--catimba-zone-libertadores-surface:#e6f4eb;--catimba-zone-sulamericana:#24568e;--catimba-zone-sulamericana-surface:#e8f1fb;--catimba-zone-pending:#67438e;--catimba-zone-pending-surface:#f4eef9;--catimba-zone-relegation:#a32b45;--catimba-zone-relegation-surface:#fdebf0;--catimba-select-indicator:url("fixture-chevron.svg")}`;
let checks = 0;
for (const [palette, tail] of [['default', []], ['alternate', rulesFrom(alternate)]]) for (const width of [180, 240, 260, 390, 1280, 3840]) {
  const active = [...rules, ...tail]; const cache = new Map();
  const style = node => cascade(active, node, width, cache);
  for (const test of regularCases) {
    const s = style(test.node), token = name => style(test.node).get(name);
    const expectedColor = token(test.color);
    assert.equal(s.get('color'), expectedColor, `${palette}/${width}: ${test.label} text did not follow its token`);
    let bg;
    if (test.parentSurface) bg = style(test.parentSurface).get('background-color');
    else { bg = token(test.background); assert.equal(s.get('background-color'), bg, `${palette}/${width}: ${test.label} surface did not follow its token`); }
    if (test.transparent) assert.equal(s.get('background-color'), 'transparent', `${test.label} must remain a quiet link`);
    assert.ok(contrast(expectedColor, bg) >= 4.5, `${palette}/${width}: ${test.label} contrast ${contrast(expectedColor, bg).toFixed(2)}:1`);
    checks++;
  }
  for (const fixture of Object.values(groups)) {
    const select = child(fixture.main, 'select'); const s = style(select);
    assert.equal(s.get('background-repeat'), 'no-repeat');
    assert.equal(s.get('background-position'), 'right 12px center');
    assert.equal(s.get('background-size'), '12px 8px');
    assert.equal(s.get('background-image'), s.get('--catimba-select-indicator'));
  }
  assert.equal(style(focus).get('outline'), `3px solid ${style(focus).get('--catimba-focus')}`);
  assert.ok(contrast(style(focus).get('--catimba-focus'), style(focus).get('--catimba-surface')) >= 3, 'Focus needs visible contrast on its surrounding surface');
  assert.equal(style(historyFocus).get('outline'),`3px solid ${style(historyFocus).get('--catimba-focus')}`);
  assert.ok(contrast(style(historyFocus).get('--catimba-focus'),style(historyNavigation).get('background-color'))>=3,'History focus needs contrast against the surrounding panel');
  assert.equal(style(historyButton).get('min-height'),'44px','History action keeps a touch target independent of its text height');
  assert.equal(style(historySelect).get('font-size'),'1rem','Central selects retain readable text independently of their 14px labels');
  if(width<=260){assert.equal(style(historyShortcuts).get('grid-template-columns'),'minmax(0,1fr)','Narrow shortcuts use one readable column');assert.equal(style(historyFilters).get('display'),'grid','Narrow filters override the legacy flex layout');assert.equal(style(historyFilters).get('grid-template-columns'),'minmax(0,1fr)','Narrow filters use one full-width column');
   assert.equal(style(guestForm).get('display'),'flex','The local guest form remains displayed');assert.equal(style(guestForm).get('flex-wrap'),'wrap');
   for(const node of [guestInput,guestButton]){assert.equal(style(node).get('min-width'),'0','Local guest controls must not retain the 170px floor');assert.equal(style(node).get('max-width'),'100%');assert.equal(style(node).get('width'),'100%');assert.equal(style(node).get('box-sizing'),'border-box');assert.equal(style(node).get('font-size'),'1rem');assert.equal(style(node).get('min-height'),'44px');assert.notEqual(style(node).get('display'),'none');}
   assert.equal(style(guestForm).get('min-width'),'0');assert.equal(style(guestInput).get('flex'),'1 1 100%');assert.equal(style(guestButton).get('flex'),'0 1 100%');assert.equal(style(guestButton).get('white-space'),'normal');
   assert.equal(style(gameTitle).get('font-size'),'clamp(1rem,6vw,1.1875rem)');assert.equal(style(gameTitle).get('overflow-wrap'),'anywhere');assert.equal(style(gameTitle).get('word-break'),'normal');assert.equal(style(gameTitle).get('max-width'),'100%');
   assert.equal(style(game).get('padding'),'8px');assert.equal(style(scoreInputs).get('display'),'grid','Two scores and the separator need independent narrow tracks');assert.equal(style(scoreInputs).get('grid-template-columns'),'minmax(0,1fr) auto minmax(0,1fr)');assert.equal(style(scoreInputs).get('column-gap'),'6px');assert.equal(style(scoreTeam).get('width'),'100%');
   assert.equal(style(scoreField).get('box-sizing'),'border-box');assert.equal(style(scoreField).get('width'),'100%');assert.equal(style(scoreField).get('min-width'),'0');assert.equal(style(scoreField).get('max-width'),'100%');assert.equal(style(scoreField).get('min-height'),'44px');assert.equal(style(scoreField).get('font-size'),'1.25rem');assert.equal(style(scoreField).get('padding'),'6px 4px');assert.equal(style(scoreVersus).get('margin'),'0');assert.equal(style(scoreVersus).get('min-height'),'44px');
  }else{assert.equal(style(guestInput).get('min-width'),'170px','The fix stays below the extreme narrow breakpoint');assert.equal(style(gameTitle).get('font-size'),'19px','Desktop/mobile game headings outside the narrow fix are unchanged');}
  if(width>=601){assert.equal(style(scoreRow).get('display'),'grid','Desktop participant and score controls share adjacent tracks');assert.equal(style(scoreRow).get('grid-template-columns'),'minmax(8rem,10rem) max-content');assert.equal(style(scoreRow).get('column-gap'),'24px');}
  else{assert.equal(style(scoreRow).get('display'),'flex','Mobile score rows retain their existing flex stack');assert.equal(style(scoreRow).get('flex-wrap'),'wrap');}
  assert.equal(style(officialSource).get('display'),'inline-block');assert.equal(style(officialSource).get('margin-inline-start'),'.5em','Official source has a visible word gap independent of markup whitespace');assert.equal(style(officialSource).get('max-width'),'calc(100% - .5em)');
  for (const node of [player, matchPlayer]) assert.equal(style(node).get('background-color'), 'transparent', 'Player buttons must not become filled action rectangles');
  const baseline = rules.filter(rule => !themeRules.includes(rule));
  for (const node of [field, disk, matchField, matchDisk]) {
    for (const property of ['background-color', 'background-image']) assert.equal(style(node).get(property), cascade(baseline, node, width).get(property), `${palette}: field/team disk ${property} changed`);
  }
}

// Separate entry styles are modeled separately; portal CSS must not hide a missing migration.
for (const [label, entryRules, fixture] of [
  ['chronicle', chronicleRules, root('news', '', 'conteudo')],
  ['static article', articleRules, root('news', '', 'conteudo')]
]) for (const tail of [[], rulesFrom(alternate)]) {
  const active = [...entryRules, ...tail], cache = new Map();
  const style = node => cascade(active, node, 390, cache);
  const main = child(fixture.body, 'main', label === 'chronicle' ? 'chronicle-main' : 'shell');
  const title = child(main, 'h1', label === 'chronicle' ? 'chronicle-title' : '');
  assert.equal(style(title).get('color'), style(title).get('--catimba-text'), `${label} text must follow shared tokens`);
  const article = label === 'static article' ? child(main, 'article', 'article') : null;
  const action = child(article ? child(article, 'footer', 'article-source') : main, 'a', label === 'chronicle' ? 'chronicle-button' : 'source-link');
  assert.equal(style(action).get('background-color'), article ? 'transparent' : style(action).get('--catimba-action'));
  assert.equal(style(action).get('color'), style(action).get(article ? '--catimba-muted' : '--catimba-action-text'));
  if (!article) {
    const hover = child(main, 'a', 'chronicle-button', {}, ['hover']);
    assert.equal(style(hover).get('background-color'), style(hover).get('--catimba-action-hover'));
    assert.equal(style(hover).get('color'), style(hover).get('--catimba-action-text'));
  }
  checks += 3;
}
console.log(`PASS ${checks} color/contrast fixture assertions across 6 widths and 2 palettes; history button/anchor, narrow control declarations, selects, focus and sports artwork preserved.`);
console.log('Limits: model of the repository selectors/custom properties, not browser rendering, media contrast, geometry or device certification.');
if (integrationProblems.length) {
  console.log(`PENDING integration: ${integrationProblems.length} entry/template links.\n${integrationProblems.join('\n')}`);
  if (!allowUnlinked) throw new Error('Theme integration is incomplete; --allow-unlinked is only for explicit pre-integration review.');
} else console.log(`PASS final stylesheet integration: portal, 2 crônicas, ${articleFiles.length} static articles and generator.`);
