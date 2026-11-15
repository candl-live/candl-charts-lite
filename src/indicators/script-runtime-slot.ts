// The script runtime, as a type only (importing this loads nothing), and the
// one new indicator layers start with: none in the library, where a chart
// loads it when it needs it; the real one in tests.

export type ScriptRuntime = typeof import('./script-runtime')

let preset: ScriptRuntime | null = null

/** Every indicator layer made from now on starts with `runtime` (tests). */
export function presetScriptRuntime(runtime: ScriptRuntime | null): void {
  preset = runtime
}

export function presetRuntime(): ScriptRuntime | null {
  return preset
}
