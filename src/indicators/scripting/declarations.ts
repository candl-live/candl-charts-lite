/**
 * Declare-pass results for scripts that aren't trusted on the main thread:
 * user custom scripts and user edits of built-ins. Their declare pass runs in
 * the worker pool, so it's asynchronous; this cache turns that into something
 * the synchronous callers (getIndicator(), storage, the topbar) can read.
 *
 * `declaredFor(source)` returns the cached result, or null after starting the
 * declare pass. Listeners hear about every result, batched per microtask, and
 * re-read what they need.
 */
import { declareScript, hashSource, type ScriptDeclaration } from './engine'
import { CancelledError, getScriptPool } from './pool'

export type DeclarationResult = { ok: true; declaration: ScriptDeclaration } | { ok: false; error: string }
type Declarer = (source: string, hash: string) => Promise<ScriptDeclaration>

const cache = new Map<string, DeclarationResult>()
const pending = new Set<string>()
const listeners = new Set<() => void>()
let notifyQueued = false
let generation = 0
const CACHE_LIMIT = 512

const poolDeclarer: Declarer = (source, hash) => {
  const pool = getScriptPool()
  if (!pool) return Promise.reject(new Error('Script indicators need Web Workers, which this browser does not provide.'))
  return pool.declare(source, hash)
}
let declarer: Declarer = poolDeclarer

/** Tests swap in an in-process declarer (there are no workers under vitest). Resets the cache. */
export function setDeclarer(next: Declarer | null): void {
  declarer = next ?? poolDeclarer
  cache.clear()
  pending.clear()
  generation += 1
}

/** In-process declarer, for tests and trusted code. */
export const inProcessDeclarer: Declarer = (source) => Promise.resolve().then(() => declareScript(source))

export function onDeclarationsChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function notify(): void {
  if (notifyQueued) return
  notifyQueued = true
  queueMicrotask(() => {
    notifyQueued = false
    for (const listener of [...listeners]) listener()
  })
}

/** The cached result for `source`, starting its declare pass if there's none yet. */
export function declarationFor(source: string, hash = hashSource(source)): DeclarationResult | null {
  const cached = cache.get(hash)
  if (cached) return cached
  if (!pending.has(hash)) {
    pending.add(hash)
    const started = generation
    declarer(source, hash).then(
      (declaration) => settle(hash, { ok: true, declaration }, started),
      (error: unknown) => {
        // The pool stopped (its last chart went): not an answer about the script; ask again next time.
        if (error instanceof CancelledError) {
          pending.delete(hash)
          return
        }
        settle(hash, { ok: false, error: error instanceof Error ? error.message : String(error) }, started)
      },
    )
  }
  return null
}

/** Just the declaration, when it succeeded. */
export function declaredFor(source: string, hash = hashSource(source)): ScriptDeclaration | null {
  const result = declarationFor(source, hash)
  return result?.ok ? result.declaration : null
}

/** Resolves once `source` has a result (cached or fresh). */
export function whenDeclared(source: string, hash = hashSource(source)): Promise<DeclarationResult> {
  const now = declarationFor(source, hash)
  if (now) return Promise.resolve(now)
  return new Promise((resolve) => {
    const off = onDeclarationsChange(() => {
      const result = cache.get(hash)
      if (!result) return
      off()
      resolve(result)
    })
  })
}

function settle(hash: string, result: DeclarationResult, started: number): void {
  if (started !== generation) return
  pending.delete(hash)
  if (cache.size >= CACHE_LIMIT) cache.clear()
  cache.set(hash, result)
  notify()
}
