import { describe, expect, it } from 'vitest'
import { escapeHtml, iconMarkup, isIcon } from './html'

describe('markup the chart inserts', () => {
  it('escapes text', () => {
    expect(escapeHtml(`<b a="1" b='2'>&`)).toBe('&#60;b a=&#34;1&#34; b=&#39;2&#39;&#62;&#38;')
  })

  it('an icon is markup or an element, nothing else', () => {
    expect(isIcon('<svg></svg>')).toBe(true)
    expect(isIcon({ nodeType: 1, outerHTML: '<svg></svg>' })).toBe(true)
    expect(isIcon(undefined)).toBe(false)
    expect(isIcon(7)).toBe(false)
  })

  it('where there is no document, an icon is escaped rather than inserted', () => {
    expect(iconMarkup('<img src=x onerror=alert(1)>')).not.toContain('<')
    expect(iconMarkup(undefined)).toBe('')
  })
})
