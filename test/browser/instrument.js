// Loaded before the page: counts what is running (listeners, intervals, timeouts, animation frames, workers, observers) so the tests can check a destroyed chart leaves nothing behind, and times each animation frame's work when asked. window.__probe.snapshot() reads it.
(() => {
  const keyOf = (t, type) => `${t === window ? 'window' : t === document ? 'document' : t?.nodeName ?? t?.constructor?.name}:${type}`
  const listeners = new Set()
  const add = EventTarget.prototype.addEventListener
  const rem = EventTarget.prototype.removeEventListener
  const reg = new WeakMap()
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    const capture = typeof opts === 'boolean' ? opts : !!opts?.capture
    let m = reg.get(this); if (!m) reg.set(this, (m = new Map()))
    const k = `${type}|${capture}`; let set = m.get(k); if (!set) m.set(k, (set = new Set()))
    if (fn && !set.has(fn)) { set.add(fn); listeners.add({ target: new WeakRef(this), type, fn, capture, label: keyOf(this, type) }) }
    const signal = opts && typeof opts === 'object' ? opts.signal : null
    if (signal) signal.addEventListener('abort', () => this.removeEventListener(type, fn, capture))
    return add.call(this, type, fn, opts)
  }
  EventTarget.prototype.removeEventListener = function (type, fn, opts) {
    const capture = typeof opts === 'boolean' ? opts : !!opts?.capture
    reg.get(this)?.get(`${type}|${capture}`)?.delete(fn)
    for (const l of listeners) if (l.fn === fn && l.type === type && l.capture === capture && l.target.deref() === this) listeners.delete(l)
    return rem.call(this, type, fn, opts)
  }
  const intervals = new Set(); const si = window.setInterval; const ci = window.clearInterval
  window.setInterval = function (...a) { const id = si.apply(this, a); intervals.add(id); return id }
  window.clearInterval = function (id) { intervals.delete(id); return ci.call(this, id) }
  const timeouts = new Set(); const st = window.setTimeout; const ct = window.clearTimeout
  window.setTimeout = function (fn, ms, ...rest) { const id = st.call(this, (...x) => { timeouts.delete(id); typeof fn === 'function' && fn(...x) }, ms, ...rest); timeouts.add(id); return id }
  window.clearTimeout = function (id) { timeouts.delete(id); return ct.call(this, id) }
  let rafRequested = 0, rafRan = 0; const raf = window.requestAnimationFrame; const caf = window.cancelAnimationFrame
  const pendingRaf = new Set()
  // While frame timing is on, each animation-frame callback's own time is kept: [when it began, how long it ran, its frame's time stamp].
  let frameTimes = null
  window.requestAnimationFrame = function (fn) {
    rafRequested++
    const id = raf.call(this, (t) => {
      pendingRaf.delete(id); rafRan++
      if (!frameTimes) return fn(t)
      const began = performance.now()
      fn(t)
      frameTimes.push([began, performance.now() - began, t])
    })
    pendingRaf.add(id)
    return id
  }
  window.cancelAnimationFrame = function (id) { pendingRaf.delete(id); return caf.call(this, id) }
  const workers = new Set(); const W = window.Worker
  window.Worker = class extends W { constructor(...a) { super(...a); workers.add(this) } terminate() { workers.delete(this); return super.terminate() } }
  const observers = new Set()
  for (const name of ['ResizeObserver', 'MutationObserver', 'IntersectionObserver']) {
    const O = window[name]; if (!O) continue
    window[name] = class extends O { observe(...a) { observers.add(this); return super.observe(...a) } disconnect() { observers.delete(this); return super.disconnect() } }
  }
  window.__probe = {
    startFrames() { frameTimes = [] },
    stopFrames() { const taken = frameTimes ?? []; frameTimes = null; return taken },
    snapshot() {
      const byLabel = {}
      for (const l of listeners) { const t = l.target.deref(); if (!t) continue; if (t instanceof Node && !t.isConnected && t !== document) continue; byLabel[l.label] = (byLabel[l.label] ?? 0) + 1 }
      return { listeners: byLabel, intervals: intervals.size, timeouts: timeouts.size, rafPending: pendingRaf.size, workers: workers.size, observers: observers.size, rafRequested, rafRan }
    },
  }
})()
