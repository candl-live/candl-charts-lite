import { describe, expect, it, vi } from 'vitest'
import { MAIN_BUTTONS, PANE_BUTTONS, resolveGroup } from './controls'

describe('the hover buttons, as configured', () => {
  it('default: every built-in button, shown on hover', () => {
    expect(resolveGroup(undefined, MAIN_BUTTONS, 'main')).toEqual({ show: 'hover', buttons: [...MAIN_BUTTONS] })
    expect(resolveGroup({}, PANE_BUTTONS, 'pane')).toEqual({ show: 'hover', buttons: [...PANE_BUTTONS] })
  })

  it('false: none', () => {
    expect(resolveGroup(false, MAIN_BUTTONS, 'main')).toEqual({ show: 'never', buttons: [] })
  })

  it('keeps the order given, with buttons of your own among the built-in ones', () => {
    const own = { icon: '<svg></svg>', title: 'Mine', onClick: () => undefined }
    const group = resolveGroup({ show: 'always', buttons: ['reset', own, 'zoomIn'] }, MAIN_BUTTONS, 'main')
    expect(group.show).toBe('always')
    expect(group.buttons).toEqual(['reset', own, 'zoomIn'])
  })

  it('leaves out, with a warning, a name it does not know or a button of your own without onClick', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const group = resolveGroup({ buttons: ['zoomIn', 'bogus' as never, { icon: '', title: 'x' } as never] }, MAIN_BUTTONS, 'main')
    expect(group.buttons).toEqual(['zoomIn'])
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })

  it('an unknown show is hover', () => {
    expect(resolveGroup({ show: 'sometimes' as never }, PANE_BUTTONS, 'pane').show).toBe('hover')
  })
})
