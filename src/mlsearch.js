// «Поиск сигнала» (24.12.2026, user): machine-learning model (gradient boosting, 150 small trees) trained on 10 real forex pairs,
// M1 candles, target = price 5 minutes later. Honest test (trained until 21.07.2026, tested 21.07–09.11.2026 on data it never saw):
// confidence >= 54 % -> 53.8 % wins (n 30k, ~270 signals/day on 10 pairs), halves 54.6 / 53.0 %. Break-even at 90 % payout = 52.6 %.
// NOT proven on PocketOption OTC prices. Features must stay identical to the training script (22 features, no time of day).
const M = require('./mlmodel');
const NF = 22;

// c = closed M1 candles, oldest first, {time, open, high, low, close}; the last one is the candle the signal is made on.
function features(c) {
  const n = c.length; if (n < 120) return null;
  const at = new Float64Array(n), rsi = new Float64Array(n);
  let ga = 0, gl = 0;
  for (let i = 1; i < n; i++) {
    const tr = Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close));
    at[i] = i < 15 ? tr : at[i - 1] * 13 / 14 + tr / 14;
    const d = c[i].close - c[i - 1].close; ga = ga * 13 / 14 + Math.max(d, 0) / 14; gl = gl * 13 / 14 + Math.max(-d, 0) / 14;
    rsi[i] = gl === 0 ? 100 : 100 - 100 / (1 + ga / gl);
  }
  const i = n - 1, a = at[i]; if (!(a > 0)) return null;
  if (c[i].time - c[i - 60].time !== 3600) return null; // gap in the last hour: the model never saw such data
  const cl = c[i].close, f = [];
  for (const k of [1, 2, 3, 5, 10, 20, 40]) f.push((cl - c[i - k].close) / a);
  for (let j = 0; j < 3; j++) { const q = c[i - j]; f.push((q.close - q.open) / a, (q.high - Math.max(q.open, q.close)) / a, (Math.min(q.open, q.close) - q.low) / a); }
  let hi = -1e9, lo = 1e9; for (let j = i - 19; j <= i; j++) { hi = Math.max(hi, c[j].high); lo = Math.min(lo, c[j].low); }
  f.push(hi > lo ? (cl - lo) / (hi - lo) : 0.5);
  f.push(rsi[i] / 100);
  let h14 = -1e9, l14 = 1e9; for (let j = i - 13; j <= i; j++) { h14 = Math.max(h14, c[j].high); l14 = Math.min(l14, c[j].low); }
  f.push(h14 > l14 ? (cl - l14) / (h14 - l14) : 0.5);
  let s20 = 0, s50 = 0; for (let j = i - 19; j <= i; j++) s20 += c[j].close; for (let j = i - 49; j <= i; j++) s50 += c[j].close;
  f.push((cl - s20 / 20) / a, (cl - s50 / 50) / a);
  let sa = 0; for (let j = i - 49; j <= i; j++) sa += at[j]; f.push(a / (sa / 50));
  return f.slice(0, NF);
}

const sig = z => 1 / (1 + Math.exp(-z));
function bin(k, v) { const e = M.edges[k]; let lo = 0, hi = e.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v <= e[m]) hi = m; else lo = m + 1; } return lo; }
// → probability that the price is higher M.H minutes later (null when the data does not fit)
// names of the 22 features (same order as features()); the UI shows them as «which indicators took part»
const KEYS = ['ret1', 'ret2', 'ret3', 'ret5', 'ret10', 'ret20', 'ret40', 'body0', 'uw0', 'lw0', 'body1', 'uw1', 'lw1', 'body2', 'uw2', 'lw2', 'pos20', 'rsi', 'stoch', 'dSMA20', 'dSMA50', 'atrRel'];
// 24.12.2026 (user): one model per expiry (M.H = 1 and 5 min); the expiry with the higher confidence is the signal's expiry.
// Also returns the features that pushed the chosen model (each tree leaf value is shared between its two split features).
function predictEx(c) {
  const f = features(c); if (!f) return null;
  const b = f.map((v, k) => bin(k, Math.max(-5, Math.min(5, (v - M.mu[k]) / M.sd[k]))));
  let best = null;
  for (const h of M.H) {
    let F = 0; for (const t of M.models[h]) { const x = b[t.k] <= t.b ? t.l : t.r; F += M.lr * (b[x.k] <= x.b ? x.a : x.c); }
    const p = sig(F), conf = Math.max(p, 1 - p); if (!best || conf > best.conf) best = { h, p, conf };
  }
  const contrib = new Array(NF).fill(0), dir = best.p >= 0.5 ? 1 : -1;
  for (const t of M.models[best.h]) { const x = b[t.k] <= t.b ? t.l : t.r, v = M.lr * (b[x.k] <= x.b ? x.a : x.c); if (x.b < 99) { contrib[t.k] += v / 2; contrib[x.k] += v / 2; } else contrib[t.k] += v; }
  const all = contrib.map((v, k) => ({ k: KEYS[k], v: Math.round(f[k] * 100) / 100, w: v * dir }));
  const why = all.filter(x => x.w > 0.01).sort((x, y) => y.w - x.w).slice(0, 6).map(x => ({ k: x.k, v: x.v }));
  const against = all.filter(x => x.w < -0.01).sort((x, y) => x.w - y.w).slice(0, 5).map(x => ({ k: x.k, v: x.v }));
  return { p: best.p, h: best.h, why, against };
}
function predict(c) { const r = predictEx(c); return r ? r.p : null; }
// 24.12.2026 (user): a signal is only valid AT a level. Levels = pivots (3 candles each side, last 60 bars) of M5 and M15 built
// from the M1 candles, not yet broken. CALL needs a support within 0.5 ATR(M1) and no resistance closer than 1.5 ATR; PUT mirrored.
function levelCheck(c, dir) {
  const n = c.length; if (n < 200) return null;
  const a = []; for (let i = n - 15; i < n; i++) a.push(Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)));
  const atr = a.reduce((x, y) => x + y, 0) / a.length; if (!(atr > 0)) return null;
  const price = c[n - 1].close, sup = [], res = [];
  for (const sec of [60, 300, 900]) {
    const g = []; for (const k of c.slice(0, -1)) { const t = k.time - (k.time % sec), b = g[g.length - 1]; if (b && b.time === t) { b.high = Math.max(b.high, k.high); b.low = Math.min(b.low, k.low); b.close = k.close; b.n++; } else g.push({ time: t, high: k.high, low: k.low, close: k.close, n: 1 }); }
    const f = g.filter(b => b.n >= sec / 60 * 0.8), m = f.length;
    for (let j = Math.max(3, m - 60); j < m - 3; j++) for (const isSup of [true, false]) {
      const v = isSup ? f[j].low : f[j].high; let piv = true;
      for (let k = j - 3; k <= j + 3; k++) if (k !== j && (isSup ? f[k].low <= v : f[k].high >= v)) { piv = false; break; }
      if (!piv) continue; let broken = false;
      for (let k = j + 1; k < m; k++) if (isSup ? f[k].close < v - 0.5 * atr : f[k].close > v + 0.5 * atr) { broken = true; break; }
      if (!broken) (isSup ? sup : res).push({ v, tf: sec === 60 ? 'M1' : sec === 300 ? 'M5' : 'M15' });
    }
  }
  const call = dir === 'CALL', own = call ? sup : res, other = call ? res : sup;
  const near = (arr) => arr.reduce((b, l) => Math.abs(price - l.v) < Math.abs(price - b.v) ? l : b, { v: Infinity, tf: '' });
  const o = near(own), x = near(other), dOwn = Math.abs(price - o.v), dOther = Math.abs(price - x.v);
  const ok = dOwn <= 0.5 * atr && dOther >= 1.5 * atr;
  return { ok, lvl: ok ? { tf: o.tf, kind: call ? 'sup' : 'res', v: o.v } : null };
}
module.exports = { predict, predictEx, features, levelCheck };
