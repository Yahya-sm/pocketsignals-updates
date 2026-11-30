// 29.11.2026: research – which fast/slow MA lengths give the strongest cross signal?
// For every pair (fast < slow), MA type (EMA/SMA) and timeframe: signal at the close of the candle where fast crosses slow,
// direction = cross direction. Outcome after k candles: close[i+k] vs close[i] (ties skipped).
// Also: "strength" = mean move in the signal direction in ATR(14) units. Data split by time: first 2/3 = search, last 1/3 = check.
// Usage: node tools/research-ma-cross.js <oanda M1 dir> <otc dir> <out.json>
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const [, , OANDA, OTC, OUT] = process.argv;
const FAST = [2, 3, 5, 8, 9, 10, 13, 20, 21, 27, 50], SLOW = [5, 8, 10, 13, 20, 21, 27, 34, 50, 100, 200];
const TFS = [1, 2, 5, 15], KS = [1, 2, 3, 5], TYPES = ['EMA', 'SMA'];

function ema(v, n) { const o = new Float64Array(v.length), a = 2 / (n + 1); o[0] = v[0]; for (let i = 1; i < v.length; i++) o[i] = v[i] * a + o[i - 1] * (1 - a); return o; }
function sma(v, n) { const o = new Float64Array(v.length); let s = 0; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; o[i] = i >= n - 1 ? s / n : NaN; } return o; }
function atr(h, l, c, n = 14) { const o = new Float64Array(c.length); let a = 0; for (let i = 0; i < c.length; i++) { const tr = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i]; a = i < n ? (a * i + tr) / (i + 1) : (a * (n - 1) + tr) / n; o[i] = a; } return o; }

// candles: array of [t,o,h,l,c] sorted, 1-minute. Resample to tf minutes from the tf boundary; gaps start a new candle.
function resample(rows, tf) {
  if (tf === 1) return rows; const out = []; let cur = null;
  for (const r of rows) { const b = Math.floor(r[0] / (tf * 60)) * tf * 60;
    if (!cur || cur[0] !== b) { if (cur) out.push(cur); cur = [b, r[1], r[2], r[3], r[4]]; } else { cur[2] = Math.max(cur[2], r[2]); cur[3] = Math.min(cur[3], r[3]); cur[4] = r[4]; } }
  if (cur) out.push(cur); return out;
}

// stats[key] = {w,l,str,n} for search/check halves
const stats = {};
function add(key, half, win, mv) { const s = (stats[key] ??= [{ w: 0, l: 0, m: 0, n: 0 }, { w: 0, l: 0, m: 0, n: 0 }])[half]; if (win === 1) s.w++; else if (win === -1) s.l++; s.m += mv; s.n++; }

function run(market, rows, tCut) {
  for (const tf of TFS) {
    const c = resample(rows, tf); if (c.length < 500) continue;
    const t = c.map(z => z[0]), h = c.map(z => z[2]), l = c.map(z => z[3]), cl = c.map(z => z[4]), at = atr(h, l, cl), N = cl.length;
    // a candle counts only if the next k candles are contiguous (no weekend gap)
    for (const ty of TYPES) {
      const ma = {}; for (const n of new Set([...FAST, ...SLOW])) ma[n] = ty === 'EMA' ? ema(cl, n) : sma(cl, n);
      for (const f of FAST) for (const s of SLOW) { if (f >= s) continue; const F = ma[f], S = ma[s];
        for (let i = Math.max(s + 20, 50); i < N - 5; i++) {
          const a = F[i] - S[i], b = F[i - 1] - S[i - 1]; if (!(a * b < 0)) continue; const d = a > 0 ? 1 : -1;
          if (!(at[i] > 0)) continue; const half = t[i] < tCut ? 0 : 1;
          for (const k of KS) { if (t[i + k] - t[i] !== k * tf * 60) continue; const mv = (cl[i + k] - cl[i]) * d;
            add(`${market}|M${tf}|${ty}|${f}/${s}|${k}`, half, mv > 0 ? 1 : mv < 0 ? -1 : 0, mv / at[i]); }
        } }
    }
  }
}

// OANDA: 10 pairs, 1 year
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const txt = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n'); const rows = [];
  for (let j = 1; j < txt.length; j++) { const p = txt[j].split(','); if (p.length < 5) continue; rows.push([+p[0], +p[1], +p[2], +p[3], +p[4]]); }
  const tCut = rows[0][0] + (rows[rows.length - 1][0] - rows[0][0]) * 2 / 3; run('REAL', rows, tCut); console.error('done', f, rows.length);
}
// OTC: recorded days, per asset
const otc = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const line of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = line.split(','); if (p.length < 6) continue; (otc[p[0]] ??= new Map()).set(+p[1], [+p[1], +p[2], +p[3], +p[4], +p[5]]); }
let all = []; for (const m of Object.values(otc)) for (const r of m.values()) all.push(r[0]);
all.sort((a, b) => a - b); const otcCut = all[Math.floor(all.length * 2 / 3)]; all = null;
for (const [a, m] of Object.entries(otc)) { const rows = [...m.values()].sort((x, y) => x[0] - y[0]); if (rows.length > 2000) run('OTC', rows, otcCut); }
console.error('otc assets', Object.keys(otc).length);
fs.writeFileSync(OUT, JSON.stringify(stats));
