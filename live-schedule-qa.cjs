'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const root = __dirname;
const football = fs.readFileSync(path.join(root, '.github/workflows/football.yml'), 'utf8');
const engine = fs.readFileSync(path.join(root, '.github/workflows/live-highlight.yml'), 'utf8');
const OLD = '41 * * * *';
const NEW = '1,6,11,16,21,26,31,36,46,51,56 * * * *';
const hash = text => crypto.createHash('sha256').update(text).digest('hex');
function job(yaml, id) {
  const jobs = yaml.slice(yaml.indexOf('\njobs:\n') + 7);
  const matches = [...jobs.matchAll(/^  ([a-z][a-z0-9_-]*):\n/gm)];
  const index = matches.findIndex(m => m[1] === id);
  assert.ok(index >= 0, `Real YAML must contain job ${id}`);
  return jobs.slice(matches[index].index, matches[index + 1]?.index ?? jobs.length);
}
const liveJob = job(football, 'live'), businessJob = job(football, 'update'), engineJob = job(engine, 'update');
const guard = value => { const match = /^    if: (.+)$/m.exec(value); assert.ok(match); return match[1]; };
const groupMatch = /^  group: \$\{\{ ([\s\S]+?) \}\}$/m.exec(football);
assert.ok(groupMatch, 'The caller must distinguish new ticks from the original business group');
const group = groupMatch[1];
function context(event, schedule, liveOnly, repository = 'camjr1985/catimba', ref = 'refs/heads/main') {
  return { github: { event_name: event, event: schedule === undefined ? {} : { schedule }, repository, ref }, inputs: liveOnly === undefined ? {} : { live_only: liveOnly }, toJSON: value => JSON.stringify(value) };
}
function evaluate(expression, ctx) { return vm.runInNewContext(expression, ctx, { timeout: 100 }); }
function route(ctx) { return { live: Boolean(evaluate(guard(liveJob), ctx)), business: Boolean(evaluate(guard(businessJob), ctx)), group: evaluate(group, ctx) }; }
function minutes(cron) {
  assert.match(cron, /^\d+(?:,\d+)* \* \* \* \*$/);
  return cron.split(' ')[0].split(',').map(Number);
}
function topPermissions(yaml) { return /^permissions:\n([\s\S]*?)(?=\n\S)/m.exec(yaml)?.[1].trim(); }
test('one unchanged original schedule plus one disjoint explicit new schedule', () => {
  const clocks = [...football.matchAll(/^    - cron: '([^']+)'$/gm)].map(m => m[1]);
  assert.deepEqual(clocks, [OLD, NEW]);
  assert.equal(minutes(NEW).length, 11); assert.ok(!minutes(NEW).includes(41));
  assert.equal(new Set(minutes(NEW)).size, 11);
});
test('the union is exactly 288 slots/day with five-minute circular gaps', () => {
  const union = [...minutes(OLD), ...minutes(NEW)].sort((a, b) => a - b);
  assert.deepEqual(union, [1, 6, 11, 16, 21, 26, 31, 36, 41, 46, 51, 56]);
  const day = Array.from({ length: 24 }, (_, hour) => union.map(minute => hour * 60 + minute)).flat();
  assert.equal(day.length, 288); assert.equal(new Set(day).size, 288);
  for (let i = 0; i < day.length; i++) assert.equal(((day[(i + 1) % day.length] - day[i]) + 1440) % 1440, 5);
});
test('all 264 new slots run live only and cannot run heavy business', () => {
  let live = 0, heavy = 0;
  for (let hour = 0; hour < 24; hour++) for (const minute of minutes(NEW)) {
    assert.ok(minute >= 0 && minute < 60);
    const r = route(context('schedule', NEW)); live += Number(r.live); heavy += Number(r.business);
    assert.equal(r.group, 'catimba-live-caller-football');
  }
  assert.equal(live, 264); assert.equal(heavy, 0);
});
test('24 original hourly slots retain heavy business and also check live', () => {
  let live = 0, heavy = 0;
  for (let hour = 0; hour < 24; hour++) {
    const r = route(context('schedule', OLD)); live += Number(r.live); heavy += Number(r.business);
    assert.equal(r.group, 'catimba-football-feed');
  }
  assert.equal(live, 24); assert.equal(heavy, 24);
});
test('default manual entry preserves business and never creates a second live publisher', () => {
  for (const value of [undefined, false]) assert.deepEqual(route(context('workflow_dispatch', undefined, value)), { live: false, business: true, group: 'catimba-football-feed' });
});
test('only boolean true in a manual event selects live-only mode', () => {
  assert.deepEqual(route(context('workflow_dispatch', undefined, true)), { live: true, business: false, group: 'catimba-live-caller-football' });
  for (const value of ['true', 'false', 1, {}, null]) assert.equal(route(context('workflow_dispatch', undefined, value)).live, false);
  assert.match(guard(liveJob), /toJSON\(inputs\.live_only\) == 'true'/);
});
test('push preserves business even if an irrelevant live_only input is present', () => {
  for (const value of [undefined, true, false]) assert.deepEqual(route(context('push', undefined, value)), { live: false, business: true, group: 'catimba-football-feed' });
});
test('unknown scheduled expressions and unrelated events run neither route', () => {
  for (const ctx of [context('schedule', '2/5 * * * *'), context('schedule'), context('pull_request'), context('repository_dispatch')]) {
    const r = route(ctx); assert.equal(r.live, false); assert.equal(r.business, false);
  }
});
test('forks, branches and tags cannot enter either protected route', () => {
  for (const [repo, ref] of [['other/catimba', 'refs/heads/main'], ['camjr1985/catimba', 'refs/heads/staging'], ['camjr1985/catimba', 'refs/tags/main']]) {
    for (const ctx of [context('schedule', OLD, undefined, repo, ref), context('schedule', NEW, undefined, repo, ref), context('workflow_dispatch', undefined, true, repo, ref), context('push', undefined, undefined, repo, ref)]) {
      const r = route(ctx); assert.equal(r.live, false); assert.equal(r.business, false);
    }
  }
});
test('workflow_dispatch live_only is a boolean false by default', () => {
  assert.match(football, /  workflow_dispatch:\n    inputs:\n      live_only:\n        description: [^\n]+\n        type: boolean\n        required: false\n        default: false\n/);
});
test('local reusable call uses the caller commit without runner steps or secret inheritance', () => {
  assert.match(liveJob, /^    uses: \.\/\.github\/workflows\/live-highlight\.yml$/m);
  assert.ok(!/^    (?:runs-on|steps|secrets):/m.test(liveJob));
  assert.match(liveJob, /^    permissions:\n      contents: write$/m);
});
test('there is one scheduler and the engine retains push and manual entries', () => {
  assert.match(engine, /^  workflow_call:$/m); assert.ok(!/^  schedule:/m.test(engine));
  assert.match(engine, /^  push:$/m); assert.match(engine, /^  workflow_dispatch:$/m);
  const preserved = engine.slice(engine.indexOf('  push:'), engine.indexOf('\npermissions:'));
  assert.equal(hash(preserved), 'a3b3b993fe203c00c45e20f5400730e32f3c09a0a29a121f7eda6881575c41fe');
});
test('publisher group differs from both caller routes and preserves non-canceling behavior', () => {
  assert.match(engine, /^  group: catimba-live-feed$/m);
  for (const yaml of [football, engine]) assert.match(yaml, /^  cancel-in-progress: false$/m);
  assert.notEqual(route(context('schedule', NEW)).group, 'catimba-live-feed');
  assert.notEqual(route(context('schedule', OLD)).group, 'catimba-live-feed');
});
test('permissions stay contents-only, with no PAT, actions writes, dispatch API or job chain', () => {
  assert.equal(topPermissions(football), 'contents: read'); assert.equal(topPermissions(engine), 'contents: read');
  assert.match(businessJob, /^    permissions:\n      contents: write$/m); assert.match(engineJob, /^    permissions:\n      contents: write$/m);
  for (const yaml of [football, engine]) assert.ok(!/actions:\s*write|secrets\.|secrets:\s*inherit|workflow_run|repository_dispatch:|createWorkflowDispatch|while\s*\(|setInterval|\bsleep\b|\bPAT\b/.test(yaml));
});
test('financial document job has reviewed bounded extraction and same-snapshot publication', () => {
  const body = businessJob.slice(businessJob.indexOf('    runs-on:'));
  assert.equal(hash(body), '21b180806b137f03032f8a5e35d20d5ed682c66ea8da8b58011e98ec3ea7ff39');
  assert.match(body, /timeout-minutes: 15/);
  for(const command of ['node scripts/update-football.cjs 2026 2027','node scripts/update-state-football.cjs','node scripts/update-uefa-reports.cjs 2026 2027','node scripts/update-bordero-values.cjs','node scripts/check-match-validation.cjs'])assert.ok(body.includes(command));
  assert.ok(body.includes("path,ref:parent"));assert.ok(body.includes("current.object.sha!==parent"));
  assert.ok(body.includes("force:false"));assert.ok(body.includes("FOOTBALL_FEED_PARENT"));

});
test('live engine runner, guards, provider tests and single CAS publication remain byte identical', () => {
  const body = engineJob.slice(engineJob.indexOf('    runs-on:'));
  assert.equal(hash(body), 'c00a8f4fae042758ee2e7a5b177bc3d81d27d53159fe49fa00a1ed2f7658f01d');
  assert.equal(evaluate(guard(engineJob), context('schedule', NEW)), true);
  assert.equal(evaluate(guard(engineJob), context('schedule', NEW, undefined, 'other/repo')), false);
});
