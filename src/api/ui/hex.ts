// Colours as the settings keep them: the swatches' hsl(…), rgb(…) and hex colours, read as #rrggbb.

function parse(value: string): { h: number; s: number; l: number } | null {
  const text = value.trim().toLowerCase()
  const hsl = /^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/.exec(text)
  if (hsl) return { h: ((Number(hsl[1]) % 360) + 360) % 360, s: Number(hsl[2]), l: Number(hsl[3]) }
  let rgb: number[] | null = null
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)
  if (hex && [3, 4, 6, 8].includes(hex[1].length)) {
    const digits = hex[1].length <= 4 ? [...hex[1].slice(0, 3)].map((digit) => digit + digit) : hex[1].slice(0, 6).match(/../g) ?? []
    rgb = digits.map((pair) => parseInt(pair, 16))
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(text)
  if (fn) rgb = [Number(fn[1]), Number(fn[2]), Number(fn[3])]
  if (!rgb || rgb.some((channel) => !Number.isFinite(channel))) return null
  const [r, g, b] = rgb.map((channel) => Math.min(255, channel) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l: l * 100 }
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: ((h * 60) + 360) % 360, s: s * 100, l: l * 100 }
}

/** A colour the swatches carry, as #rrggbb (chart settings keep hex), or null. */
export function toHexColour(value: string): string | null {
  const colour = parse(value)
  if (!colour) return null
  const { h, s, l } = { h: colour.h, s: colour.s / 100, l: colour.l / 100 }
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))))
  return `#${[channel(0), channel(8), channel(4)].map((c) => c.toString(16).padStart(2, '0')).join('')}`
}
