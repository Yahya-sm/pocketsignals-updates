// 13.12.2026 (user): «Разворот от зоны». Closed candles only, no orders.
// CALL: M5/M15 support within 0.5×ATR(14) M1; RSI(14) M1 was below 30 in the 5 candles before and is back above it,
// M1 candle closed up; no three big red candles in a row on M5 or M15 (body > ATR of that TF); at least 2×ATR M1 to the
// resistance on M1/M5/M15; not a «staircase» of small candles. PUT is the mirror. (Payout ≥ 70 % is checked by the engine.)
// Zones = pivots with 3 candles left and right among the last 60 candles of their TF; a broken zone no longer counts.
const NEAR = 0.5, ROOM = 2, PIVOT = 3, BARS = 60;

function wilder(x, n = 14) {
  const out = new Array(x.length).fill(NaN);
  if (x.length <= n) return out;
  let a = 0; for (let i = 1; i <= n; i++) a += x[i]; a /= n; out[n] = a;
  for (let i = n + 1; i < x.length; i++) { a = (a * (n - 1) + x[i]) / n; out[i] = a; }
  return out;
}
const atrOf = c => wilder(c.map((k, i) => i ? Math.max(k.high - k.low, Math.abs(k.high - c[i - 1].close), Math.abs(k.low - c[i - 1].close)) : k.high - k.low));
function rsiOf(c) {
  const up = wilder(c.map((k, i) => i ? Math.max(k.close - c[i - 1].close, 0) : 0));
  const dn = wilder(c.map((k, i) => i ? Math.max(c[i - 1].close - k.close, 0) : 0));
  return up.map((u, i) => Number.isNaN(u) ? NaN : dn[i] === 0 ? 100 : 100 - 100 / (1 + u / dn[i]));
}

// Higher-TF candles: own history (ctx) plus the buckets after it built from M1.
function higher(m1, own, sec, base = 60) {
  const now = m1[m1.length - 1].time + base;
  const bars = (own || []).filter(k => k.time + sec <= now).slice();
  const after = bars.length ? bars[bars.length - 1].time + sec : 0;
  const g = [];
  for (const k of m1) {
    const t = k.time - (k.time % sec);
    if (t < after || t + sec > now) continue;
    const b = g[g.length - 1];
    if (b && b.time === t) { b.high = Math.max(b.high, k.high); b.low = Math.min(b.low, k.low); b.close = k.close; b.n++; }
    else g.push({ time: t, open: k.open, high: k.high, low: k.low, close: k.close, n: 1 });
  }
  return bars.concat(g.filter(b => b.n >= sec / base * 0.8));
}

function levels(c, m, support, tol) {
  const out = [];
  for (let j = Math.max(PIVOT, m - BARS); j < m - PIVOT; j++) {
    const v = support ? c[j].low : c[j].high;
    let pivot = true;
    for (let k = j - PIVOT; k <= j + PIVOT; k++) if (k !== j && (support ? c[k].low <= v : c[k].high >= v)) { pivot = false; break; }
    if (!pivot) continue;
    let broken = false;
    for (let k = j + 1; k < m; k++) if (support ? c[k].close < v - tol : c[k].close > v + tol) { broken = true; break; }
    if (!broken) out.push(v);
  }
  return out;
}

const closedCount = (c, sec, now) => { let m = c.length; while (m && c[m - 1].time + sec > now) m--; return m; };

// c: closed candles of the working timeframe (M1…M5, `sec` seconds), oldest first; base: closed M1 candles (for the M5/M15
// zones). Returns a signal on the newest candle of c or null. «M1» in the rule = the working timeframe.
function zoneSignal(c, base, m5own, m15own, sec = 60) {
  const m1 = c, n = m1 && m1.length;
  if (!n || n < 45 || !base || !base.length) return null;
  const end = m1[n - 1].time + sec, fine = base.filter(k => k.time + 60 <= end);
  const rsi = rsiOf(m1), atr = atrOf(m1);
  const hi = [[higher(fine, m5own, 300), 300, 'M5'], [higher(fine, m15own, 900), 900, 'M15']].map(([c, sec, name]) => ({ c, sec, name, atr: atrOf(c) }));

  const check = (i, d) => {
    const a = atr[i], k = m1[i];
    if (!(a > 0) || i < 6 || k.time - m1[i - 5].time !== 5 * sec) return null;
    const now = k.time + sec, price = k.close, tol = NEAR * a, at = [];
    for (const f of hi) {
      const m = closedCount(f.c, f.sec, now);
      if (m < 3 || Number.isNaN(f.atr[m - 3])) return null; // not enough history
      let big = 0; for (let j = m - 3; j < m; j++) if ((f.c[j].open - f.c[j].close) * d > f.atr[j]) big++;
      if (big === 3) return null;
      at.push([f, m]);
    }
    let near = null;
    for (const [f, m] of at) for (const x of levels(f.c, m, d > 0, tol)) {
      const dist = Math.abs(price - x);
      if (dist <= tol && (!near || dist < near.dist)) near = { dist, level: x, tf: f.name };
    }
    if (!near) return null;
    for (const [c, m] of [[m1, i + 1], ...at.map(([f, m]) => [f.c, m])])
      for (const x of levels(c, m, d < 0, tol)) { const room = (x - price) * d; if (room >= 0 && room < ROOM * a) return null; }
    let run = 0;
    for (let j = i - 6; j < i; j++) {
      const body = m1[j].close - m1[j].open;
      run = body * d < 0 && Math.abs(body) < 0.6 * a ? run + 1 : 0;
      if (run >= 4) return null; // staircase of small candles
    }
    return { level: near.level, levelTf: near.tf, rsi: rsi[i] };
  };

  // Cheap test: RSI back from the extreme and the candle in the trade direction.
  const turn = (i, d) => {
    if (i < 30 || Number.isNaN(rsi[i]) || (m1[i].close - m1[i].open) * d <= 0) return -1;
    if (d > 0 ? !(rsi[i] > 30) : !(rsi[i] < 70)) return -1;
    for (let j = i - 1; j >= i - 5; j--) if (d > 0 ? rsi[j] < 30 : rsi[j] > 70) return j; // newest candle of the dip
    return -1;
  };

  const i = n - 1;
  for (const d of [1, -1]) {
    const dip = turn(i, d);
    if (dip < 0) continue;
    const s = check(i, d);
    if (!s) continue;
    let used = false; // one signal per visit of the extreme zone
    for (let j = dip + 1; j < i; j++) if (turn(j, d) >= 0 && check(j, d)) { used = true; break; }
    if (!used) return { dir: d, ...s };
  }
  return null;
}

module.exports = { zoneSignal };
