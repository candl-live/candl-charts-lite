// CPU profiling for the browser tests and the soak run: samples the page's main thread through
// the browser's own profiler, writes a .cpuprofile (open it in Chrome DevTools: Performance →
// Load profile) and returns where the time went. The indicator workers are not sampled.
import fs from 'node:fs'
import path from 'node:path'

const QUIET = new Set(['(idle)', '(program)', '(root)'])

/** Start sampling on a CDP session of the page; `everyMicros` is the gap between samples. */
export async function startCpuProfile(session, everyMicros = 1000) {
  await session.send('Profiler.enable')
  await session.send('Profiler.setSamplingInterval', { interval: everyMicros })
  await session.send('Profiler.start')
}

/**
 * Stop sampling, write `<dir>/<name>.cpuprofile` and return a summary: how long was sampled, the
 * share of it the thread was busy, the time in garbage collection, and the `top` functions by
 * their own time.
 */
export async function stopCpuProfile(session, name, { dir = 'profiles', top = 15 } = {}) {
  const { profile } = await session.send('Profiler.stop')
  await session.send('Profiler.disable')
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${name.replace(/[^\w.-]+/g, '-')}.cpuprofile`)
  fs.writeFileSync(file, JSON.stringify(profile))
  return { file, ...summarize(profile, top) }
}

/** Where a profile's time went, by each function's own time. */
export function summarize(profile, top = 15) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]))
  const own = new Map()
  let total = 0
  let idle = 0
  let collecting = 0
  const samples = profile.samples ?? []
  const deltas = profile.timeDeltas ?? []
  for (let i = 0; i < samples.length; i += 1) {
    // A sample's time runs to the next one.
    const micros = deltas[i + 1] ?? 0
    const frame = nodes.get(samples[i])?.callFrame
    if (!frame) continue
    total += micros
    if (frame.functionName === '(idle)') idle += micros
    if (frame.functionName === '(garbage collector)') collecting += micros
    if (QUIET.has(frame.functionName)) continue
    const where = frame.url ? `${frame.url.split('/').pop()}:${frame.lineNumber + 1}` : 'browser'
    const key = `${frame.functionName || '(anonymous)'} (${where})`
    own.set(key, (own.get(key) ?? 0) + micros)
  }
  const ms = (micros) => Math.round(micros / 10) / 100
  const functions = [...own.entries()].sort((a, b) => b[1] - a[1]).slice(0, top)
    .map(([name, micros]) => ({ name, ms: ms(micros), share: total ? Math.round((micros / total) * 10000) / 100 : 0 }))
  return { sampledMs: ms(total), busyShare: total ? Math.round(((total - idle) / total) * 10000) / 100 : 0, garbageMs: ms(collecting), functions }
}

/** A summary as lines of text. */
export function describeCpu(summary) {
  const lines = [`CPU, main thread: busy ${summary.busyShare}% of ${(summary.sampledMs / 1000).toFixed(1)} s sampled; garbage collection ${summary.garbageMs} ms; profile at ${summary.file}`]
  for (const row of summary.functions) lines.push(`  ${String(row.share).padStart(6)}%  ${String(row.ms).padStart(10)} ms  ${row.name}`)
  return lines.join('\n')
}
