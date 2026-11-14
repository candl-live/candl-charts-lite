//@version   3
//@name      Chandelier Exit
//@short     Chandelier
//@placement overlay
//@category  Trend

// The standard "Chandelier exit", which uses
// chandelier() from the standard ta library:
//   long exit  = highest(high, length) − mult · ATR(atrLength)
//   short exit = lowest(low, length)   + mult · ATR(atrLength)
// Both lines are drawn on every bar; there is no trailing ratchet, trend
// direction or buy/sell label in the original's version.
const length = input.int('length', 'Length', 22, { min: 1, max: 5000 })
const atrLength = input.int('atrLength', 'ATR length', 22, { min: 1, max: 5000 })
const mult = input.float('mult', 'ATR multiplier', 3, { min: 0, max: 100, step: 0.01 })

const atr = ta.atr(high, low, close, atrLength)
const hh = ta.highest(high, length)
const ll = ta.lowest(low, length)

plot(hh.map((h, i) => (h === null || atr[i] === null ? null : h - atr[i] * mult)), { name: 'long stop', color: '#2962FF' })
plot(ll.map((l, i) => (l === null || atr[i] === null ? null : l + atr[i] * mult)), { name: 'short stop', color: '#FF6D00' })
