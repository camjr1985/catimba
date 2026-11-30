const assert = require('node:assert/strict');

class Target {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, callback) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(callback);
  }
  removeEventListener(type, callback) { this.listeners.get(type)?.delete(callback); }
  emit(type) { for (const callback of this.listeners.get(type) || []) callback(); }
  listenerCount() { return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0); }
}

const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};

function environment() {
  const document = new Target(); document.hidden = false;
  const window = new Target(); window.navigator = { onLine: true };
  let now = 0, sequence = 0;
  const timers = new Map();
  window.setTimeout = (callback, delay) => {
    const id = ++sequence;
    timers.set(id, { at: now + delay, callback });
    return id;
  };
  window.clearTimeout = id => timers.delete(id);
  return {
    document, window, timers,
    now: () => now,
    async advance(milliseconds) {
      const target = now + milliseconds;
      for (;;) {
        const next = [...timers.entries()].filter(([, timer]) => timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        const [id, timer] = next;
        now = timer.at; timers.delete(id); timer.callback();
        await flush();
      }
      now = target;
      await flush();
    }
  };
}

(async () => {
  const { startAutoRefresh } = await import('./auto-refresh.js');
  const originalNow = Date.now;
  const cases = [];
  async function test(name, work) {
    const env = environment();
    Date.now = env.now;
    try { await work(env); cases.push(name); console.log('OK ' + name); }
    finally { Date.now = originalNow; }
  }
  const options = (env, extra) => ({ ...env, resultInterval: 1000, standingsInterval: 3000, ...extra });

  await test('initial refresh and results cadence bypass the scoreboard cache', async env => {
    const calls = [];
    const controller = startAutoRefresh(options(env, {
      refreshResults: value => calls.push(['results', value, Date.now()]),
      refreshStandings: () => calls.push(['table', Date.now()])
    }));
    await flush();
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], ['results', { force: true }, 0]);
    await env.advance(999); assert.equal(calls.length, 2);
    await env.advance(1); assert.equal(calls.length, 3);
    await env.advance(2000);
    assert.equal(calls.filter(call => call[0] === 'results').length, 4);
    assert.equal(calls.filter(call => call[0] === 'table').length, 2);
    assert.equal(env.timers.size, 1);
    controller.stop(); assert.equal(env.timers.size, 0);
  });

  await test('a hidden page pauses and returns immediately without a stale table fetch', async env => {
    let results = 0, table = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => results++, refreshStandings: () => table++
    }));
    await flush();
    env.document.hidden = true; env.document.emit('visibilitychange');
    assert.equal(env.timers.size, 0);
    await env.advance(1500); assert.equal(results, 1);
    env.document.hidden = false; env.document.emit('visibilitychange'); await flush();
    assert.equal(results, 2); assert.equal(table, 1);
    controller.stop();
  });

  await test('network duration does not drift the requested results cadence', async env => {
    const wait = deferred(); let calls = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => { calls++; if (calls === 1) return wait.promise; },
      refreshStandings: () => {}
    }));
    await flush(); await env.advance(400);
    wait.resolve(); await flush();
    await env.advance(599); assert.equal(calls, 1);
    await env.advance(1); assert.equal(calls, 2);
    controller.stop();
  });

  await test('a page initially hidden waits, and long-hidden standings catch up', async env => {
    env.document.hidden = true;
    let results = 0, table = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => results++, refreshStandings: () => table++
    }));
    await env.advance(4000); assert.equal(results, 0); assert.equal(env.timers.size, 0);
    env.document.hidden = false; env.document.emit('visibilitychange'); await flush();
    assert.equal(results, 1); assert.equal(table, 1);
    env.document.hidden = true; env.document.emit('visibilitychange'); await env.advance(4000);
    env.document.hidden = false; env.document.emit('visibilitychange'); await flush();
    assert.equal(results, 2); assert.equal(table, 2);
    controller.stop();
  });

  await test('online resumes immediately and offline pauses timers', async env => {
    let results = 0, table = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => results++, refreshStandings: () => table++
    }));
    await flush();
    env.window.navigator.onLine = false; env.window.emit('offline');
    await env.advance(3500); assert.equal(results, 1); assert.equal(env.timers.size, 0);
    env.window.navigator.onLine = true; env.window.emit('online'); await flush();
    assert.equal(results, 2); assert.equal(table, 2);
    controller.stop();
  });

  await test('in-flight cycles never overlap and refresh events collapse into one queue', async env => {
    const first = deferred(); let results = 0, table = 0, active = 0, maxActive = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: async () => {
        results++; active++; maxActive = Math.max(maxActive, active);
        if (results === 1) await first.promise;
        active--;
      },
      refreshStandings: () => table++
    }));
    await flush();
    void controller.refresh(); void controller.refresh(); env.window.emit('online');
    await env.advance(5000);
    assert.equal(results, 1); assert.equal(env.timers.size, 0);
    first.resolve(); await flush();
    assert.equal(results, 2); assert.equal(table, 2); assert.equal(maxActive, 1);
    assert.equal(env.timers.size, 1);
    controller.stop();
  });

  await test('one failed source never prevents the other source or the next cycle', async env => {
    let results = 0, table = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => { if (++results === 1) throw Error('network'); },
      refreshStandings: () => { if (++table === 1) return Promise.reject(Error('table')); }
    }));
    await flush(); assert.equal(results, 1); assert.equal(table, 1);
    await env.advance(1000); assert.equal(results, 2); assert.equal(table, 2);
    controller.stop();
  });

  await test('stop removes every listener and never reschedules an in-flight cycle', async env => {
    const wait = deferred(); let calls = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => { calls++; return wait.promise; }, refreshStandings: () => {}
    }));
    await flush(); controller.stop(); controller.stop();
    assert.equal(env.document.listenerCount() + env.window.listenerCount(), 0);
    wait.resolve(); await flush(); assert.equal(env.timers.size, 0);
    env.document.emit('visibilitychange'); env.window.emit('online');
    await controller.refresh(); await env.advance(10000); assert.equal(calls, 1);
  });

  await test('hidden while in flight keeps a manual refresh for the next visible visit', async env => {
    const wait = deferred(); let calls = 0, table = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => { calls++; if (calls === 1) return wait.promise; },
      refreshStandings: () => table++
    }));
    await flush();
    env.document.hidden = true; env.document.emit('visibilitychange'); void controller.refresh();
    wait.resolve(); await flush(); assert.equal(calls, 1); assert.equal(env.timers.size, 0);
    env.document.hidden = false; env.document.emit('visibilitychange'); await flush();
    assert.equal(calls, 2); assert.equal(table, 2);
    controller.stop();
  });

  await test('a transmission may start hidden and continues at its results cadence', async env => {
    env.document.hidden = true;
    let calls = 0;
    const controller = startAutoRefresh(options(env, {
      backgroundUpdates: true,
      refreshResults: () => calls++, refreshStandings: () => {}
    }));
    await flush(); assert.equal(calls, 1); assert.equal(env.timers.size, 1);
    await env.advance(2000); assert.equal(calls, 3);
    controller.stop();
  });

  await test('enabling a hidden transmission resumes; disabling preserves its manual queue', async env => {
    env.document.hidden = true;
    let calls = 0, tables = 0;
    const controller = startAutoRefresh(options(env, {
      refreshResults: () => calls++, refreshStandings: () => tables++
    }));
    await flush(); assert.equal(calls, 0);
    await controller.setBackgroundUpdates(true); assert.equal(calls, 1);
    await controller.setBackgroundUpdates(true); assert.equal(calls, 1);
    await env.advance(1000); assert.equal(calls, 2);
    await controller.setBackgroundUpdates(false); assert.equal(env.timers.size, 0);
    void controller.refresh(); await env.advance(2000); assert.equal(calls, 2);
    await controller.setBackgroundUpdates(true); assert.equal(calls, 3); assert.equal(tables, 2);
    controller.stop();
  });

  await test('hidden transmission remains offline-aware and cannot restart after stop', async env => {
    env.document.hidden = true; env.window.navigator.onLine = false;
    let calls = 0;
    const controller = startAutoRefresh(options(env, {
      backgroundUpdates: true, refreshResults: () => calls++, refreshStandings: () => {}
    }));
    await env.advance(3000); assert.equal(calls, 0); assert.equal(env.timers.size, 0);
    env.window.navigator.onLine = true; env.window.emit('online'); await flush();
    assert.equal(calls, 1); assert.equal(env.timers.size, 1);
    env.window.navigator.onLine = false; env.window.emit('offline');
    await env.advance(2000); assert.equal(calls, 1); assert.equal(env.timers.size, 0);
    controller.stop(); controller.stop();
    await controller.setBackgroundUpdates(false); await controller.setBackgroundUpdates(true);
    env.window.navigator.onLine = true; env.window.emit('online');
    await env.advance(10000); assert.equal(calls, 1); assert.equal(env.timers.size, 0);
    assert.equal(env.document.listenerCount() + env.window.listenerCount(), 0);
  });

  await test('transmission toggles during a request do not overlap or discard a queued refresh', async env => {
    env.document.hidden = true;
    const wait = deferred(); let calls = 0, active = 0, maxActive = 0;
    const controller = startAutoRefresh(options(env, {
      backgroundUpdates: true,
      refreshResults: async () => {
        calls++; active++; maxActive = Math.max(maxActive, active);
        if (calls === 1) await wait.promise;
        active--;
      }, refreshStandings: () => {}
    }));
    await flush(); assert.equal(calls, 1);
    void controller.setBackgroundUpdates(false); void controller.refresh();
    wait.resolve(); await flush(); assert.equal(calls, 1); assert.equal(env.timers.size, 0);
    await controller.setBackgroundUpdates(true); assert.equal(calls, 2); assert.equal(maxActive, 1);
    assert.equal(env.timers.size, 1); controller.stop();
  });

  assert.throws(() => startAutoRefresh({}), /callbacks/);
  console.log(`Automatic refresh QA aprovado: ${cases.length} cenários.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
