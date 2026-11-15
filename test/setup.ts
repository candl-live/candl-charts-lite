// Tests stub localStorage to see what the engine saves: point the engine's store at it.
import { beforeEach } from 'vitest'
import { browserStore, setStorage } from '../src/core/storage'

beforeEach(() => setStorage(browserStore()))
