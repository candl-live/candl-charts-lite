//@version   3
//@name      Volume Weighted Moving Average
//@short     VWMA
//@placement overlay
//@category  Moving averages
//@needs     volume

// The standard "Volume-weighted moving average".
// SMA(src·volume, n) / SMA(volume, n).
const length = input.int('length', 'Length', 20, { min: 1, max: 500 })
const src = input.source('source', 'Source', 'close')
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500 })

plot(ta.vwma(src, volume, length), { name: 'vwma', color: '#2962FF', offset })
