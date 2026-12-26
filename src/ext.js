// 27.12.2026 (user): module «Разворот от экстремума» – price went deep down / far up and turned.
// detect(c, P): c = closed candles of one timeframe (last = newest closed one). Returns null or { dir: 1 (CALL) | -1 (PUT), ... }.
// Rules (all on closed candles of the chosen timeframe):
//  1. the extreme (lowest low for CALL, highest high for PUT) of the last P.n candles lies in the last P.fresh candles;
//  2. the move into it was deep: |opposite end of the window before the extreme - extreme| >= P.depth x ATR(14);
//  3. the last closed candle turns: closes in the reversal direction; P.confirm 'strong' also needs a close beyond the middle of
//     the previous candle or a long wick (pin bar) on the side of the extreme;
//  4. optional RSI(14) at the extreme: <= P.rsi (CALL) / >= 100 - P.rsi (PUT), 0 = off.
const I = require('./indicators');

const DEF = { n: 30, depth: 3, fresh: 2, confirm: 'strong', rsi: 0 };

function params(o) {
  const p = { ...DEF, ...(o || {}) };
  p.n = Math.max(10, Math.min(120, +p.n || DEF.n)); p.depth = Math.max(1, Math.min(12, +p.depth || DEF.depth));
  p.fresh = Math.max(1, Math.min(5, Math.round(+p.fresh || DEF.fresh))); p.confirm = p.confirm === 'close' ? 'close' : 'strong'; p.rsi = Math.max(0, Math.min(45, +p.rsi || 0));
  return p;
}

function detect(c, P, pre, end) { // end = index of the newest closed candle (default: the last one)
  P = P || params();
  const i = end == null ? c.length - 1 : end, n = i + 1; if (n < Math.max(P.n, 20) + 2) return null;
  const at = pre && pre.atr ? pre.atr : I.atr(c, 14), a = at[i - 1] || at[i]; if (!(a > 0)) return null; // ATR before the last candle
  const k = c[i], p1 = c[i - 1], s = Math.max(0, i - P.n + 1);
  for (const dir of [1, -1]) {
    // extreme index inside the window
    let j = s; for (let q = s; q <= i; q++) if (dir > 0 ? c[q].low < c[j].low : c[q].high > c[j].high) j = q;
    if (i - j >= P.fresh) continue;
    // the far end of the move before the extreme
    let far = dir > 0 ? -Infinity : Infinity, fi = -1; for (let q = s; q < j; q++) { const v = dir > 0 ? c[q].high : c[q].low; if (dir > 0 ? v > far : v < far) { far = v; fi = q; } }
    if (fi < 0) continue;
    const ext = dir > 0 ? c[j].low : c[j].high, depth = Math.abs(far - ext) / a; if (depth < P.depth) continue;
    // the last candle turns
    if ((k.close - k.open) * dir <= 0) continue;
    const rng = k.high - k.low; if (!(rng > 0)) continue;
    if (P.confirm === 'strong') {
      const mid = (p1.open + p1.close) / 2, wick = dir > 0 ? Math.min(k.open, k.close) - k.low : k.high - Math.max(k.open, k.close);
      const beyond = dir > 0 ? k.close > mid : k.close < mid;
      if (!(beyond || wick >= 0.5 * rng)) continue;
    }
    if (P.rsi) { const r = (pre && pre.rsi ? pre.rsi : I.rsi(c.map(x => x.close), 14)), v = r[j]; if (v != null && !(dir > 0 ? v <= P.rsi : v >= 100 - P.rsi)) continue; }
    return { dir, price: k.close, depth: +depth.toFixed(1), extreme: ext, bars: i - fi, time: k.time };
  }
  return null;
}

module.exports = { detect, params, DEF };
