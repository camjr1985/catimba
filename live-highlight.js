import {createLiveHighlightLoader,selectLiveHighlight} from './live-highlight-data.js?v=20261203-live-automatico-1';

const mounted = new WeakMap();
/** Enhance only the two transient LIVE nodes; the permanent invitation and schedule stay intact. */
export function mountLiveHighlight(section,{loader,now = Date.now,pollMs = 60000} = {}) {
  if(!section?.ownerDocument || typeof section.querySelector !== 'function' || typeof now !== 'function' || !Number.isInteger(pollMs) || pollMs < 1 || pollMs > 60000) throw TypeError('A live highlight section is required.');
  if(mounted.has(section)) return mounted.get(section);
  const doc = section.ownerDocument, view = doc.defaultView;
  const current = section.querySelector('[data-live-highlight-current]'), watch = section.querySelector('[data-live-highlight-watch]');
  if(!current || !watch) throw TypeError('The two live highlight nodes are required.');
  const setTimer = view?.setTimeout?.bind(view) || globalThis.setTimeout, clearTimer = view?.clearTimeout?.bind(view) || globalThis.clearTimeout;
  const source = loader || createLiveHighlightLoader({fetchImpl:view?.fetch?.bind(view) || globalThis.fetch,now,setTimer,clearTimer});
  if(typeof source.load !== 'function' || typeof source.getSnapshot !== 'function' || typeof source.cancel !== 'function') throw TypeError('A live highlight loader is required.');
  let destroyed = false, poll = null, expiry = null, flight = null, controller = null, epoch = 0, observer = null, wasVisible = false;
  const isVisible = () => !destroyed && doc.hidden !== true && section.isConnected !== false && section.hidden !== true && section.getAttribute('hidden') === null && doc.body?.classList?.contains('is-broadcast') !== true;
  function clearPoll() { if(poll !== null) clearTimer(poll); poll = null; }
  function clearExpiry() { if(expiry !== null) clearTimer(expiry); expiry = null; }
  function hide() { current.hidden = true; watch.hidden = true; }
  function render() {
    clearExpiry();
    if(destroyed) return;
    const live = selectLiveHighlight(source.getSnapshot(),{now:Number(now())});
    if(!live || !isVisible()) hide();
    else {
      current.textContent = `Ao vivo agora · ${live.name}: ${live.video.title}`;
      watch.textContent = `Assistir ao vivo · ${live.name}`;
      watch.setAttribute('href',live.video.watchUrl); watch.setAttribute('target','_blank'); watch.setAttribute('rel','noopener noreferrer');
      watch.setAttribute('aria-label',`Assistir à live de ${live.name} no YouTube (nova aba)`);
      current.hidden = false; watch.hidden = false;
    }
    if(live) {
      expiry = setTimer(render,Math.max(1,live.expiresAt - Number(now())));
      expiry?.unref?.();
    }
  }
  function cancelRequest() { epoch++; controller?.abort(); controller = null; flight = null; source.cancel(); }
  function schedule() {
    clearPoll();
    if(isVisible()) { poll = setTimer(() => { poll = null; void refresh(); },pollMs); poll?.unref?.(); }
  }
  function refresh() {
    render();
    if(!isVisible()) { clearPoll(); return Promise.resolve(false); }
    if(flight) return flight;
    clearPoll(); const token = ++epoch, own = new AbortController(); controller = own;
    flight = Promise.resolve().then(() => destroyed || token !== epoch || !isVisible() ? null : source.load({signal:own.signal,onUpdate:() => { if(!destroyed && token === epoch && !own.signal.aborted) render(); }}))
      .then(() => { if(destroyed || token !== epoch || own.signal.aborted) return false; render(); return true; })
      .catch(() => { if(!destroyed && token === epoch) render(); return false; })
      .finally(() => { if(token === epoch) { flight = null; controller = null; schedule(); } });
    return flight;
  }
  function sync(force = false) {
    if(destroyed) return;
    render();
    if(!isVisible()) { if(flight || wasVisible) cancelRequest(); clearPoll(); wasVisible = false; return; }
    const returned = !wasVisible; wasVisible = true;
    if(returned || force) void refresh(); else if(!flight && poll === null) schedule();
  }
  const onReturn = () => sync(true);
  doc.addEventListener?.('visibilitychange',onReturn); view?.addEventListener?.('focus',onReturn); view?.addEventListener?.('pageshow',onReturn);
  if(typeof view?.MutationObserver === 'function') {
    observer = new view.MutationObserver(() => sync());
    observer.observe(section,{attributes:true,attributeFilter:['hidden']});
    if(doc.body) observer.observe(doc.body,{attributes:true,attributeFilter:['class']});
  }
  const result = Object.freeze({refresh,destroy() {
    if(destroyed) return; destroyed = true; cancelRequest(); clearPoll(); clearExpiry(); hide(); observer?.disconnect();
    doc.removeEventListener?.('visibilitychange',onReturn); view?.removeEventListener?.('focus',onReturn); view?.removeEventListener?.('pageshow',onReturn); mounted.delete(section);
  }});
  mounted.set(section,result); hide(); sync(); return result;
}

if(typeof document !== 'undefined') {
  const section = document.querySelector('[data-live-highlight]');
  if(section) try { mountLiveHighlight(section); } catch { /* The permanent channel invitation remains usable. */ }
}
