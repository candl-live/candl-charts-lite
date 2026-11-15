# Built-in indicators

[← All docs](README.md)

112 indicators, added by name with `chart.createIndicator(name)` (any case). `getSupportedIndicators()` returns this list as data: each one's name, other names it answers to, full name, pane, category and inputs with their defaults.

### Moving averages (17)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ALMA` | Arnaud Legoux Moving Average | over the price | `length` 9, `offset` 0.85, `sigma` 6 |
| `DEMA` | Double EMA | over the price | `length` 9, `source` 0 |
| `EMA` | Exponential Moving Average | over the price | `period` 9, `source` 0, `offset` 0, `maType` 0, `maLength` 14, `bbMult` 2 |
| `HMA` | Hull Moving Average | over the price | `period` 9, `source` 0 |
| `KAMA` | Kaufman Adaptive Moving Average | over the price | `source` 0, `length` 10, `fast` 2, `slow` 30 |
| `LSMA` | Least Squares Moving Average | over the price | `length` 25, `offset` 0, `source` 0 |
| `MA2LINECROSS` | MovingAvg2Line Cross | over the price | `fastLength` 9, `slowLength` 18 |
| `MACROSS` | MA Cross | over the price | `shortLength` 9, `longLength` 21 |
| `MARIBBON` | Moving Average Ribbon | over the price | `ma1Show` 1, `ma1Type` 0, `ma1Source` 0, `ma1Length` 20, `ma2Show` 1, `ma2Type` 0, `ma2Source` 0, `ma2Length` 50, `ma3Show` 1, `ma3Type` 0, `ma3Source` 0, `ma3Length` 100, `ma4Show` 1, `ma4Type` 0, `ma4Source` 0, `ma4Length` 200 |
| `MAVGCROSS` | MovingAvg Cross | over the price | `length` 9, `confirmBars` 1 |
| `MCGINLEY` | McGinley Dynamic | over the price | `length` 14, `source` 0 |
| `SMA`, `MA` | Simple Moving Average | over the price | `period` 9, `source` 0, `offset` 0, `maType` 0, `maLength` 14, `bbMult` 2 |
| `SMMA` | Smoothed Moving Average | over the price | `length` 7, `source` 0 |
| `TEMA` | Triple EMA | over the price | `length` 9, `source` 0 |
| `TWAP` | Time Weighted Average Price | over the price | `anchor` 0, `source` 6, `offset` 0 |
| `VWMA` | Volume Weighted Moving Average | over the price | `length` 20, `source` 0, `offset` 0 |
| `WMA` | Weighted Moving Average | over the price | `period` 9, `source` 0, `offset` 0 |

### Bands & channels (6)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `BOLL`, `BB`, `BOLLINGER` | Bollinger Bands | over the price | `period` 20, `maType` 0, `source` 0, `stdDev` 2, `offset` 0 |
| `DONCHIAN` | Donchian Channels | over the price | `period` 20, `offset` 0 |
| `ENVELOPE` | Envelope | over the price | `length` 20, `percent` 10, `source` 0, `exponential` 0 |
| `KELTNER` | Keltner Channels | over the price | `period` 20, `mult` 2, `source` 0, `useExp` 1, `bandsStyle` 0, `atrLength` 10 |
| `LINREGCHANNEL` | Linear Regression Channel | over the price | `count` 100, `source` 0, `useUpperDev` 1, `upperDev` 2, `useLowerDev` 1, `lowerDev` 2, `showPearson` 1, `extendLeft` 0, `extendRight` 1 |
| `MEDIAN` | Median | over the price | `source` 4, `length` 3, `atrLength` 14, `mult` 2 |

### Trend (15)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADX` | Average Directional Index | own pane | `adxLength` 14, `period` 14 |
| `ALLIGATOR` | Williams Alligator | over the price | `jawLength` 13, `teethLength` 8, `lipsLength` 5, `jawOffset` 8, `teethOffset` 5, `lipsOffset` 3 |
| `AROON` | Aroon | own pane | `length` 14 |
| `AROONOSC` | Aroon Oscillator | own pane | `length` 14 |
| `BBTREND` | BBTrend | own pane | `short` 20, `long` 50, `mult` 2 |
| `CHANDEKROLL` | Chande Kroll Stop | over the price | `p` 10, `x` 1, `q` 9 |
| `CHANDELIER` | Chandelier Exit | over the price | `length` 22, `atrLength` 22, `mult` 3 |
| `CHOPZONE` | Chop Zone | own pane | — |
| `DMI` | Directional Movement Index | own pane | `adxLength` 14, `diLength` 14 |
| `ICHIMOKU` | Ichimoku Cloud | over the price | `conversion` 9, `base` 26, `spanB` 52, `displacement` 26 |
| `POWERLAW` | Power-Law Model | over the price | `intercept` -17.016, `slope` 5.845, `supportMult` 0.42, `resistanceMult` 4, `projection` 500 |
| `PSAR` | Parabolic SAR | over the price | `start` 0.02, `increment` 0.02, `maximum` 0.2 |
| `SUPERTREND` | Supertrend | over the price | `period` 10, `mult` 3 |
| `TRENDSTRENGTH` | Trend Strength Index | own pane | `length` 14 |
| `VORTEX` | Vortex Indicator | own pane | `length` 14 |

### Oscillators (33)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADRBARS` | Advance/Decline Ratio (Bars) | own pane | `length` 9 |
| `AO` | Awesome Oscillator | own pane | `fast` 5, `slow` 34 |
| `BOP` | Balance of Power | own pane | — |
| `BULLBEAR` | Bull Bear Power | own pane | `length` 13 |
| `CCI` | Commodity Channel Index | own pane | `period` 20, `source` 5, `maType` 1, `maLength` 14, `bbMult` 2 |
| `CMO` | Chande Momentum Oscillator | own pane | `length` 9, `source` 0 |
| `CONNORSRSI` | Connors RSI | own pane | `rsiLength` 3, `streakLength` 2, `rocLength` 100, `source` 0 |
| `COPPOCK` | Coppock Curve | own pane | `wmaLength` 10, `longRoc` 14, `shortRoc` 11, `source` 0 |
| `DPO` | Detrended Price Oscillator | own pane | `period` 21, `centered` 0 |
| `FISHER` | Fisher Transform | own pane | `length` 9 |
| `KST` | Know Sure Thing | own pane | `roc1` 10, `roc2` 15, `roc3` 20, `roc4` 30, `sma1` 10, `sma2` 10, `sma3` 10, `sma4` 15, `signal` 9 |
| `MACD` | MACD | own pane | `source` 0, `fast` 12, `slow` 26, `signal` 9, `oscType` 0, `sigType` 0 |
| `MOMENTUM` | Momentum | own pane | `length` 10, `source` 0 |
| `PMO` | Price Momentum Oscillator | own pane | `source` 0, `first` 35, `second` 20, `signal` 10 |
| `PPO` | Percentage Price Oscillator | own pane | `source` 0, `fast` 12, `slow` 26, `signal` 9, `oscType` 0, `sigType` 0 |
| `PRINGS` | Pring's Special K | own pane | `source` 0, `length1` 100, `length2` 100 |
| `RCI` | Rank Correlation Index | own pane | `source` 0, `length` 10, `maType` 1, `maLength` 14, `bbMult` 2 |
| `RCIRIBBON` | RCI Ribbon | own pane | `source` 0, `short` 10, `middle` 30, `long` 50 |
| `ROC` | Rate of Change | own pane | `period` 9, `source` 0 |
| `RSI` | Relative Strength Index | own pane | `period` 14, `source` 0, `calculateDivergence` 0, `maType` 1, `maLength` 14, `bbMult` 2 |
| `RSIDIVERGENCE` | RSI Divergence Indicator | own pane | `period` 14, `source` 0, `lookbackRight` 5, `lookbackLeft` 5, `rangeUpper` 60, `rangeLower` 5, `plotBull` 1, `plotHiddenBull` 0, `plotBear` 1, `plotHiddenBear` 0 |
| `RVGI` | Relative Vigor Index | own pane | `length` 10, `offset` 0 |
| `SMI` | Stochastic Momentum Index | own pane | `kLength` 10, `dLength` 3, `emaLength` 3 |
| `SMII` | SMI Ergodic Indicator | own pane | `long` 20, `short` 5, `signal` 5 |
| `SMIO` | SMI Ergodic Oscillator | own pane | `long` 20, `short` 5, `signal` 5 |
| `STOCH`, `STOCHASTIC` | Stochastic Oscillator | own pane | `kPeriod` 14, `smooth` 1, `dPeriod` 3 |
| `STOCHRSI` | Stochastic RSI | own pane | `smoothK` 3, `smoothD` 3, `rsiLength` 14, `stochLength` 14, `source` 0 |
| `TECHRATINGS` | Technical Ratings | own pane | `ratingSignal` 2 |
| `TRIX` | TRIX | own pane | `length` 18 |
| `TSI` | True Strength Index | own pane | `long` 25, `short` 13, `signal` 13 |
| `UO` | Ultimate Oscillator | own pane | `fast` 7, `middle` 14, `slow` 28 |
| `WOODIESCCI` | Woodies CCI | own pane | `turbo` 6, `length` 14 |
| `WR`, `WILLIAMSR` | Williams %R | own pane | `period` 14, `source` 0 |

### Volume (19)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADL` | Accumulation/Distribution | own pane | — |
| `CHAIKINOSC` | Chaikin Oscillator | own pane | `fast` 3, `slow` 10 |
| `CMF` | Chaikin Money Flow | own pane | `length` 20 |
| `CVD` | Cumulative Volume Delta | own pane | `anchor` 0, `deltaFrom` 0 |
| `EFI` | Elder Force Index | own pane | `length` 13 |
| `EOM` | Ease of Movement | own pane | `length` 14, `divisor` 10000 |
| `KLINGER` | Klinger Oscillator | own pane | `fast` 34, `slow` 55, `signal` 13 |
| `MFI` | Money Flow Index | own pane | `period` 14 |
| `NETVOLUME` | Net Volume | own pane | `deltaFrom` 0 |
| `NVI` | Negative Volume Index | own pane | `emaLength` 255 |
| `OBV` | On-Balance Volume | own pane | `maType` 0, `maLength` 14, `bbMult` 2 |
| `PVI` | Positive Volume Index | own pane | `emaLength` 255 |
| `PVO` | Percentage Volume Oscillator | own pane | `short` 12, `long` 26, `signal` 9, `oscType` 0, `sigType` 0 |
| `PVT` | Price Volume Trend | own pane | — |
| `UPDOWNVOLUME` | Up/Down Volume | own pane | `deltaFrom` 0 |
| `VOL`, `VOLUME` | Volume | own pane | — |
| `VOL24H` | 24-hour Volume | own pane | `unit` 0, `source` 0 |
| `VOLUMEDELTA` | Volume Delta | own pane | `deltaFrom` 0 |
| `VWAP` | Volume Weighted Average Price | over the price | `hideOnDWM` 0, `anchor` 0, `source` 5, `offset` 0, `calcMode` 0, `showBand1` 1, `bandMult1` 1, `showBand2` 0, `bandMult2` 2, `showBand3` 0, `bandMult3` 3 |

### Volatility (10)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `ADR` | Average Daily Range | own pane | `length` 14 |
| `ATR` | Average True Range | own pane | `period` 14, `smoothing` 0 |
| `BBPERCENTB` | Bollinger Bands %b | own pane | `length` 20, `source` 0, `mult` 2 |
| `BBW` | Bollinger BandWidth | own pane | `length` 20, `source` 0, `mult` 2, `expansion` 125, `contraction` 125 |
| `CHOP` | Choppiness Index | own pane | `length` 14, `offset` 0 |
| `HV` | Historical Volatility | own pane | `length` 10 |
| `MASSINDEX` | Mass Index | own pane | `length` 10 |
| `RVI` | Relative Volatility Index | own pane | `length` 10, `offset` 0, `maType` 1, `maLength` 14, `bbMult` 2 |
| `ULCER` | Ulcer Index | own pane | `source` 0, `length` 14 |
| `VOLSTOP` | Volatility Stop | over the price | `length` 20, `source` 0, `factor` 2 |

### Structure (11)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `AUTOFIB` | Auto Fib Retracement | over the price | `deviation` 3, `depth` 10, `reverse` 0, `extendLeft` 0, `extendRight` 1, `showPrices` 1, `showLevels` 1, `levelsFormat` 0, `labelsPosition` 0, `bgTransparency` 85, `neg0650` 0, `neg0650v` -0.65, `neg0618` 0, `neg0618v` -0.618, `neg0382` 0, `neg0382v` -0.382, `neg0236` 0, `neg0236v` -0.236, `l0` 1, `l0v` 0, `l0236` 1, `l0236v` 0.236, `l0382` 1, `l0382v` 0.382, `l05` 1, `l05v` 0.5, `l0618` 1, `l0618v` 0.618, `l065` 0, `l065v` 0.65, `l0786` 1, `l0786v` 0.786, `l1` 1, `l1v` 1, `l1272` 0, `l1272v` 1.272, `l1414` 0, `l1414v` 1.414, `l1618` 1, `l1618v` 1.618, `l165` 0, `l165v` 1.65, `l2618` 1, `l2618v` 2.618, `l265` 0, `l265v` 2.65, `l3618` 1, `l3618v` 3.618, `l365` 0, `l365v` 3.65, `l4236` 1, `l4236v` 4.236, `l4618` 0, `l4618v` 4.618 |
| `AUTOFIBEXT` | Auto Fib Extension | over the price | `depth` 10, `reverse` 0, `extendLeft` 0, `extendRight` 1, `showPrices` 1, `showLevels` 1, `levelsFormat` 0, `labelsPosition` 0, `bgTransparency` 85, `neg0650` 0, `neg0650v` -0.65, `neg0618` 0, `neg0618v` -0.618, `neg0382` 0, `neg0382v` -0.382, `neg0236` 0, `neg0236v` -0.236, `l0` 1, `l0v` 0, `l0236` 1, `l0236v` 0.236, `l0382` 1, `l0382v` 0.382, `l05` 1, `l05v` 0.5, `l0618` 1, `l0618v` 0.618, `l065` 0, `l065v` 0.65, `l0786` 1, `l0786v` 0.786, `l1` 1, `l1v` 1, `l1272` 0, `l1272v` 1.272, `l1414` 0, `l1414v` 1.414, `l1618` 1, `l1618v` 1.618, `l165` 0, `l165v` 1.65, `l2618` 1, `l2618v` 2.618, `l265` 0, `l265v` 2.65, `l3618` 1, `l3618v` 3.618, `l365` 0, `l365v` 3.65, `l4236` 1, `l4236v` 4.236, `l4618` 0, `l4618v` 4.618 |
| `AUTOPITCHFORK` | Auto Pitchfork | over the price | `depth` 10, `type` 0, `extendLeft` 0, `medianWidth` 1, `medianStyle` 2, `l025` 0, `l025v` 0.25, `l0382` 0, `l0382v` 0.382, `l05` 1, `l05v` 0.5, `l0618` 0, `l0618v` 0.618, `l075` 0, `l075v` 0.75, `l1` 1, `l1v` 1, `l15` 0, `l15v` 1.5, `l175` 0, `l175v` 1.75, `l2` 0, `l2v` 2 |
| `FRACTAL` | Williams Fractal | over the price | `periods` 2 |
| `GAPS` | Gaps | over the price | `closePartially` 0, `maxGaps` 15, `minDeviation` 30, `limitLength` 0, `maxLength` 300 |
| `GHOSTPIVOTS` | Ghost Pivots | over the price | `show4h` 1, `showDay` 1, `showWeek` 1, `showMonth` 1 |
| `MTPC` | Multi-Time Period Charts | over the price | `autoTimeframe` 1, `timeframe` 5, `calculation` 0, `heikinAshi` 0 |
| `PIVOTPOINTS` | Pivot Points Standard | over the price | `type` 0, `timeframe` 0, `pivotsBack` 15, `dailyBased` 1, `showLabels` 1, `showPrices` 1, `labelsPosition` 0, `lineWidth` 1, `showP` 1, `showR1` 1, `showS1` 1, `showR2` 1, `showS2` 1, `showR3` 1, `showS3` 1, `showR4` 1, `showS4` 1, `showR5` 1, `showS5` 1 |
| `PIVOTSHL` | Pivot Points High Low | over the price | `leftHigh` 10, `rightHigh` 10, `leftLow` 10, `rightLow` 10 |
| `TRADINGSESSIONS` | Trading Sessions | over the price | `showNames` 1, `showOC` 1, `showRange` 1, `showAverage` 1, `tokyo` 1, `tokyoStart` 900, `tokyoEnd` 1500, `london` 1, `londonStart` 830, `londonEnd` 1630, `newYork` 1, `newYorkStart` 930, `newYorkEnd` 1600 |
| `ZIGZAG` | Zig Zag | over the price | `deviation` 5, `depth` 10, `extendLast` 1, `showPrice` 1, `showVolume` 1, `showChange` 1, `changeMode` 0 |

### Other (1)

| Name | Indicator | Draws | Inputs (defaults) |
|---|---|---|---|
| `MOONPHASES` | Moon Phases | over the price | `showNew` 1, `showFull` 1 |
