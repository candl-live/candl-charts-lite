import { describe, expect, it, vi } from 'vitest'
import { loadingSettings } from './loading'

describe('loading options', () => {
  it('default to a 20 s limit, retrying, with the spinner', () => {
    expect(loadingSettings(undefined)).toEqual({ timeoutMs: 20_000, retry: true, indicator: true })
  })

  it('take a limit, false for none, and switch retry and the spinner off', () => {
    expect(loadingSettings({ timeout: 5_000, retry: false, indicator: false })).toEqual({ timeoutMs: 5_000, retry: false, indicator: false })
    expect(loadingSettings({ timeout: false }).timeoutMs).toBeNull()
  })

  it('keep the default for what cannot be used, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(loadingSettings({ timeout: -1, retry: 'yes' as unknown as boolean })).toEqual({ timeoutMs: 20_000, retry: true, indicator: true })
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})
