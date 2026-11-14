//@version   3
//@name      Least Squares Moving Average
//@short     LSMA
//@placement overlay
//@category  Moving averages

// The standard "Least squares moving average".
// The least-squares line through the last n values, evaluated `offset` bars
// before the newest (ta.linreg); a negative offset projects it ahead.
const length = input.int('length', 'Length', 25, { min: 1, max: 500 })
const offset = input.int('offset', 'Offset', 0, { min: -500, max: 500 })
const src = input.source('source', 'Source', 'close')

plot(ta.linreg(src, length, offset), { name: 'lsma', color: '#2962FF' })
