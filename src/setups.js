'use strict';
// 29.12.2026: code scanner for the 30 setups (user: «пусть код выбирает сетапы и выдает сигнал, а не Gemini»).
// detect(c) takes CLOSED M1 candles (ascending, at least 100) and returns the setups that fire on the LAST candle:
// [{ id: 'S08', dir: 1 | -1 }]  (1 = CALL, -1 = PUT). Rules mirror the backtest script (OTC 48 days / OANDA 1 year).
// Not coded (need price levels / structure): S02, S25, S27, S28, S30.

const sum = (a, f, t) => { let s = 0; for (let i = f; i <= t; i++) s += a[i]; return s; };
const mean = (a, f, t) => sum(a, f, t) / (t - f + 1);
const sma = (a, n, i) => mean(a, i - n + 1, i);
const sdv = (a, n, i) => { const m = sma(a, n, i); let s = 0; for (let k = i - n + 1; k <= i; k++) s += (a[k] - m) * (a[k] - m); return Math.sqrt(s / n); };
function emaArr(a, n) { const k = 2 / (n + 1), o = new Array(a.length); o[0] = a[0]; for (let i = 1; i < a.length; i++) o[i] = o[i - 1] + k * (a[i] - o[i - 1]); return o; }
function rsiAt(c, w, i) { let g = 0, l = 0; for (let k = i - w + 1; k <= i; k++) { const d = c[k] - c[k - 1]; if (d > 0) g += d; else l -= d; } g /= w; l /= w; return 100 - 100 / (1 + g / Math.max(l, 1e-12)); }
const mx = (a, f, t) => { let m = -Infinity; for (let i = f; i <= t; i++) if (a[i] > m) m = a[i]; return m; };
const mn = (a, f, t) => { let m = Infinity; for (let i = f; i <= t; i++) if (a[i] < m) m = a[i]; return m; };
// bars ago of the first max / min inside the window [i-w+1 .. i]
const argmaxAgo = (a, w, i) => { let b = -Infinity, bi = i; for (let k = i - w + 1; k <= i; k++) if (a[k] > b) { b = a[k]; bi = k; } return i - bi; };
const argminAgo = (a, w, i) => { let b = Infinity, bi = i; for (let k = i - w + 1; k <= i; k++) if (a[k] < b) { b = a[k]; bi = k; } return i - bi; };

// higher-timeframe bars built from complete groups of M1 candles
function agg(c, sec) {
  const out = []; let cur = null;
  for (const k of c) { const g = Math.floor(k.time / sec); if (!cur || cur.g !== g) { if (cur && cur.n === sec / 60) out.push(cur); cur = { g, n: 0, time: g * sec, open: k.open, high: -Infinity, low: Infinity, close: k.close }; } cur.n++; cur.high = Math.max(cur.high, k.high); cur.low = Math.min(cur.low, k.low); cur.close = k.close; }
  if (cur && cur.n === sec / 60) out.push(cur);
  return out;
}
// trend of the last complete bar: close vs SMA20 and its 3-bar slope; 1 up, -1 down, 0 flat
function htfTrend(c, sec) {
  const b = agg(c, sec); if (b.length < 24) return 0; const cl = b.map(x => x.close), i = cl.length - 1, s = sma(cl, 20, i), s3 = sma(cl, 20, i - 3);
  return cl[i] > s && s - s3 > 0 ? 1 : cl[i] < s && s - s3 < 0 ? -1 : 0;
}

function detect(c) {
  const n = c.length; if (n < 100) return [];
  const i = n - 1, o = c.map(k => k.open), h = c.map(k => k.high), l = c.map(k => k.low), cl = c.map(k => k.close);
  const col = c.map(k => Math.sign(k.close - k.open)), body = c.map(k => Math.abs(k.close - k.open)), rg = c.map(k => Math.max(k.high - k.low, 1e-12)), tr = c.map(k => k.high - k.low);
  const A = Math.max(mean(tr, i - 13, i), 1e-12), Ap = j => Math.max(mean(tr, j - 13, j), 1e-12);
  const e21 = emaArr(cl, 21), e50 = emaArr(cl, 50), s20 = sma(cl, 20, i), sd20 = sdv(cl, 20, i), bbu = s20 + 2 * sd20, bbl = s20 - 2 * sd20;
  const s20p = sma(cl, 20, i - 1), sd20p = sdv(cl, 20, i - 1), bbup = s20p + 2 * sd20p, bblp = s20p - 2 * sd20p;
  const r7p = rsiAt(cl, 7, i - 1), r14 = j => rsiAt(cl, 14, j);
  const t5 = htfTrend(c, 300), t15 = htfTrend(c, 900), out = [], add = (id, d) => { if (d) out.push({ id, dir: d }); };
  const up = e21[i] > e50[i] && cl[i] > e50[i], dn = e21[i] < e50[i] && cl[i] < e50[i], near = Math.abs(cl[i] - e21[i]) < 0.5 * A;
  let ext = -Infinity, extd = Infinity; for (let k = i - 6; k <= i - 1; k++) { const v = (cl[k] - e21[k]) / Ap(k); if (v > ext) ext = v; if (v < extd) extd = v; }
  // S01 pullback to EMA21 in a trend
  add('S01', up && near && ext > 1 && col[i] > 0 ? 1 : dn && near && extd < -1 && col[i] < 0 ? -1 : 0);
  // S03 three candles one way, tiny pullback, continuation
  const small = body[i] < 0.4 * mean(body, i - 9, i);
  add('S03', col[i - 2] > 0 && col[i - 3] > 0 && col[i - 4] > 0 && col[i] < 0 && small ? 1 : col[i - 2] < 0 && col[i - 3] < 0 && col[i - 4] < 0 && col[i] > 0 && small ? -1 : 0);
  // S04 close beyond the 20-candle range
  const hi20 = mx(h, i - 20, i - 1), lo20 = mn(l, i - 20, i - 1);
  add('S04', cl[i] > hi20 ? 1 : cl[i] < lo20 ? -1 : 0);
  // S05 M1 + M5 + M15 one way, M1 pullback
  add('S05', t5 !== 0 && t5 === t15 ? (t5 > 0 && col[i] < 0 && col[i - 1] < 0 ? 1 : t5 < 0 && col[i] > 0 && col[i - 1] > 0 ? -1 : 0) : 0);
  // S06 flag: impulse, narrow pause, break of the pause
  { const imp = mx(tr, i - 6, i - 1) > 2 * A, pause = mx(h, i - 4, i - 1) - mn(l, i - 4, i - 1) < 1.2 * A; let bx = -Infinity, bn = Infinity; for (let k = i - 6; k <= i - 1; k++) { const d = cl[k] - o[k]; if (d > bx) bx = d; if (d < bn) bn = d; } const si = Math.sign(bx + bn);
    add('S06', imp && pause && si > 0 && cl[i] > mx(h, i - 4, i - 1) ? 1 : imp && pause && si < 0 && cl[i] < mn(l, i - 4, i - 1) ? -1 : 0); }
  // S07 big candle, then a small one: reversal
  add('S07', tr[i - 1] > 2 * A && tr[i] < 0.7 * A ? (col[i - 1] > 0 ? -1 : col[i - 1] < 0 ? 1 : 0) : 0);
  // S08 left the Bollinger band and closed back inside
  add('S08', cl[i - 1] > bbup && cl[i] < bbu ? -1 : cl[i - 1] < bblp && cl[i] > bbl ? 1 : 0);
  // S09 RSI7 extreme + reversal candle
  add('S09', r7p > 80 && col[i] < 0 ? -1 : r7p < 20 && col[i] > 0 ? 1 : 0);
  // streak
  const stk = new Array(n).fill(0); for (let k = 1; k < n; k++) stk[k] = col[k] === Math.sign(stk[k - 1]) && col[k] !== 0 ? stk[k - 1] + col[k] : col[k];
  // S10 4-6 candles one colour, then shrinking: reversal
  { const s = stk[i - 1], a = Math.abs(s); add('S10', a >= 4 && a <= 6 && body[i] < body[i - 1] && col[i] === Math.sign(s) ? -Math.sign(s) : 0); }
  const uw = (h[i] - Math.max(o[i], cl[i])) / rg[i], lw = (Math.min(o[i], cl[i]) - l[i]) / rg[i];
  // S11 touch of the 60-candle high/low with a long wick: reversal
  add('S11', h[i] >= mx(h, i - 60, i - 1) && uw > 0.5 ? -1 : l[i] <= mn(l, i - 60, i - 1) && lw > 0.5 ? 1 : 0);
  // S12 double top / bottom
  add('S12', Math.abs(h[i] - mx(h, i - 29, i)) < 0.15 * A && argmaxAgo(h, 30, i) >= 5 && col[i] < 0 ? -1 : Math.abs(l[i] - mn(l, i - 29, i)) < 0.15 * A && argminAgo(l, 30, i) >= 5 && col[i] > 0 ? 1 : 0);
  // S13 false break of the 20-candle range
  add('S13', h[i] > hi20 && cl[i] < hi20 && col[i] < 0 ? -1 : l[i] < lo20 && cl[i] > lo20 && col[i] > 0 ? 1 : 0);
  // S14 RSI14 divergence
  { const ah = argmaxAgo(cl, 20, i), al = argminAgo(cl, 20, i), r = r14(i);
    add('S14', ah >= 3 && r < r14(i - ah) - 3 && cl[i] >= mx(cl, i - 20, i - 1) - 0.2 * A && col[i] < 0 ? -1 : al >= 3 && r > r14(i - al) + 3 && cl[i] <= mn(cl, i - 20, i - 1) + 0.2 * A && col[i] > 0 ? 1 : 0); }
  // S15 tweezer
  add('S15', col[i - 1] > 0 && col[i] < 0 && Math.abs(h[i] - h[i - 1]) < 0.1 * A && body[i] > 0.3 * (h[i] - l[i]) ? -1 : col[i - 1] < 0 && col[i] > 0 && Math.abs(l[i] - l[i - 1]) < 0.1 * A && body[i] > 0.3 * (h[i] - l[i]) ? 1 : 0);
  // S16 engulfing: in the direction of the engulfing candle
  add('S16', col[i - 1] < 0 && col[i] > 0 && cl[i] >= o[i - 1] && o[i] <= cl[i - 1] ? 1 : col[i - 1] > 0 && col[i] < 0 && cl[i] <= o[i - 1] && o[i] >= cl[i - 1] ? -1 : 0);
  // S17 pin bar: against the wick
  add('S17', uw >= 0.6 && body[i] < 0.25 * rg[i] ? -1 : lw >= 0.6 && body[i] < 0.25 * rg[i] ? 1 : 0);
  // S18 doji after 3+ candles of one colour: reversal
  add('S18', body[i] < 0.1 * rg[i] && Math.abs(stk[i - 1]) >= 3 ? -Math.sign(stk[i - 1]) : 0);
  // S19 morning / evening star
  { const b2 = Math.abs(cl[i - 2] - o[i - 2]), star = Math.abs(cl[i - 1] - o[i - 1]) < 0.3 * b2 && b2 > 0.8 * A, mid = (o[i - 2] + cl[i - 2]) / 2;
    add('S19', star && col[i - 2] < 0 && col[i] > 0 && cl[i] > mid ? 1 : star && col[i - 2] > 0 && col[i] < 0 && cl[i] < mid ? -1 : 0); }
  // S20 inside bar: colour of the previous candle
  add('S20', h[i] < h[i - 1] && l[i] > l[i - 1] ? col[i - 1] : 0);
  // S21 three soldiers / crows: reversal (tested better than continuation)
  { const sold = col[i] > 0 && col[i - 1] > 0 && col[i - 2] > 0 && cl[i] > cl[i - 1] && cl[i - 1] > cl[i - 2] && body[i] > 0.5 * rg[i], crow = col[i] < 0 && col[i - 1] < 0 && col[i - 2] < 0 && cl[i] < cl[i - 1] && cl[i - 1] < cl[i - 2] && body[i] > 0.5 * rg[i];
    add('S21', sold ? -1 : crow ? 1 : 0); }
  // S22 bounce from the edge of a narrow range
  { let mv = 0; for (let k = i - 13; k <= i; k++) mv += Math.abs(cl[k] - cl[k - 1]); mv /= 14; const lowAdx = mv < 0.35 * A || sd20 / A < 0.9, H = mx(h, i - 19, i), L = mn(l, i - 19, i);
    add('S22', lowAdx && cl[i] >= H - 0.1 * (H - L) && col[i] < 0 ? -1 : lowAdx && cl[i] <= L + 0.1 * (H - L) && col[i] > 0 ? 1 : 0); }
  // S23 volatility squeeze, then a breaking candle
  { const w = j => sdv(cl, 20, j) / Math.max(sma(cl, 20, j), 1e-12); let wm = Infinity; for (let k = i - 60; k <= i - 1; k++) { const v = w(k); if (v < wm) wm = v; }
    add('S23', w(i - 1) <= wm * 1.15 && cl[i] > h[i - 1] && col[i] > 0 ? 1 : w(i - 1) <= wm * 1.15 && cl[i] < l[i - 1] && col[i] < 0 ? -1 : 0); }
  // S24 return to SMA20 after a stretch (>2.5 ATR)
  add('S24', (cl[i] - s20) / A > 2.5 ? -1 : (cl[i] - s20) / A < -2.5 ? 1 : 0);
  // S29 M1 pullback against the M5 trend: back with the M5 trend
  add('S29', t5 > 0 && col[i] < 0 && col[i - 1] < 0 && cl[i] < s20 ? 1 : t5 < 0 && col[i] > 0 && col[i - 1] > 0 && cl[i] > s20 ? -1 : 0);
  return out;
}

module.exports = { detect, htfTrend, CODED: ['S01', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09', 'S10', 'S11', 'S12', 'S13', 'S14', 'S15', 'S16', 'S17', 'S18', 'S19', 'S20', 'S21', 'S22', 'S23', 'S24', 'S29'] };
