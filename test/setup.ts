// Tests stub localStorage to see what the engine saves: point the engine's store at it.
// Indicator layers in tests run built-in indicators straight away, as a chart does once it has loaded them.
import { beforeEach } from 'vitest'
import { browserStore, setStorage } from '../src/core/storage'
import * as scriptRuntime from '../src/indicators/script-runtime'
import { presetScriptRuntime } from '../src/indicators/script-runtime-slot'

presetScriptRuntime(scriptRuntime)
beforeEach(() => setStorage(browserStore()))
