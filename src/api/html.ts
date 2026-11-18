/** Text as it can go inside markup or an attribute. */
/** Put a <style> with `id` in the page's head once, however many charts ask for it. */
export function ensureStyleElement(id: string, css: string): void {
  if (typeof document === 'undefined' || document.getElementById(id)) return
  const style = document.createElement('style')
  style.id = id
  style.textContent = css
  document.head.appendChild(style)
}

export function escapeHtml(text: string): string {
  return String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

/** Elements an icon has no use for, and that can run code or load something. */
const DROPPED = 'script, foreignObject, iframe, object, embed, link, meta, base, style, form, input, button, textarea, select, a, image, img, video, audio, animate, set'
const URL_ATTRIBUTES = new Set(['href', 'xlink:href', 'src', 'action', 'formaction', 'data'])

const cleaned = new WeakMap<object, string>()

/**
 * A button's icon as markup that is safe to insert: SVG (or plain markup)
 * given as a string or an element, without scripts, event handlers, links or
 * anything that loads from elsewhere. Where there is no document, the text is
 * escaped instead.
 */
export function iconMarkup(icon: unknown, holder?: object): string {
  if (holder) {
    const known = cleaned.get(holder)
    if (known !== undefined) return known
  }
  const markup = clean(icon)
  if (holder) cleaned.set(holder, markup)
  return markup
}

function isElement(value: unknown): value is Element {
  return typeof value === 'object' && value !== null && (value as Node).nodeType === 1 && typeof (value as Element).outerHTML === 'string'
}

function clean(icon: unknown): string {
  const text = isElement(icon) ? icon.outerHTML : typeof icon === 'string' ? icon : ''
  if (text === '') return ''
  if (typeof document === 'undefined') return escapeHtml(text)
  // A template's content is inert: nothing in it runs or loads while it is looked over.
  const template = document.createElement('template')
  template.innerHTML = text
  for (const element of [...template.content.querySelectorAll(DROPPED)]) element.remove()
  for (const element of template.content.querySelectorAll('*')) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      const value = attribute.value.replace(/[\u0000- ]/g, '').toLowerCase()
      // An address is kept only when it names a part of the same picture (#id).
      if (name.startsWith('on') || (URL_ATTRIBUTES.has(name) && !value.startsWith('#')) || (name === 'style' && /url\(|expression\(|@import/.test(value)) || value.startsWith('javascript:')) {
        element.removeAttribute(attribute.name)
      }
    }
  }
  return template.innerHTML
}

/** Whether a value can be a button's icon: markup, or an element. */
export function isIcon(value: unknown): boolean {
  return typeof value === 'string' || isElement(value)
}
