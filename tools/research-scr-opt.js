// 05.12.2026 (user): try every screener setting – all 511 combinations of the 9 voting indicators, skew threshold, ADX
// range (+DI/−DI on the same side, as live), expiry – on M1 and M5, and find the best win rate.
// Signal = the first candle of the TF where the pair reaches the skew (as the live «fresh» event); entry at the next M1
// open, exit at the M1 close when the expiry ends. Selection on the first 70 % of the time (search), the reported figure
// is the last 30 % (check), which the selection never saw. Ranking by the lower Wilson bound (95 %) with n ≥ MIN_N.
// Usage: node tools/research-scr-opt.js <otc dir> <oanda M1 dir> [real days, default 60]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SCR = require('../src/screener');
const [, , OTC, OANDA, DAYS = '60'] = process.argv;
const IND = SCR.VOTING; // 9
const W = 160, EXPS = [1, 2, 3, 5], THRS = [55, 60, 65, 70, 75, 80, 85, 90, 95, 100];
const ADXS = [[0, 0], [15, 0], [20, 0], [25, 0], [30, 0], [15, 25], [18, 30], [20, 30], [20, 40], [25, 50]];
const MIN_N = 300;

function adxSeries(c) { // Wilder ADX(14) and sign(+DI − −DI), streaming
  const n = c.length, adx = new Float32Array(n), di = new Int8Array(n); let tr = 0, p = 0, m = 0, dx = 0;
  for (let i = 1; i < n; i++) {
    const t = Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close));
    const up = c[i].high - c[i - 1].high, dn = c[i - 1].low - c[i].low, pp = up > dn && up > 0 ? up : 0, mm = dn > up && dn > 0 ? dn : 0;
    tr += t - tr / 14; p += pp - p / 14; m += mm - m / 14;
    const pdi = tr ? p / tr : 0, mdi = tr ? m / tr : 0, x = pdi + mdi ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
    dx += x - dx / 14; adx[i] = dx / 14; di[i] = Math.sign(pdi - mdi);
  }
  return { adx, di };
}
function resample(m1, tf) { if (tf === 1) return m1; const out = [], sec = tf * 60;
  for (const k of m1) { const t = Math.floor(k.time / sec) * sec, l = out[out.length - 1];
    if (l && l.time === t) { l.high = Math.max(l.high, k.high); l.low = Math.min(l.low, k.low); l.close = k.close; l.n++; } else out.push({ time: t, open: k.open, high: k.high, low: k.low, close: k.close, n: 1 }); }
  if (out.length && out[out.length - 1].n < tf) out.pop(); return out.filter(k => k.n === tf); }

// one dataset (market × TF) = flat arrays over all pairs
function build(seriesList, tf) {
  const S = IND.map(() => []), ADX = [], DI = [], OK = [], HALF = [], MV = EXPS.map(() => []);
  for (const m1 of seriesList) {
    const c = resample(m1, tf); if (c.length < W + 10) continue;
    const byT = new Map(m1.map((k, i) => [k.time, i])), ax = adxSeries(c), cut = c[0].time + (c[c.length - 1].time - c[0].time) * 0.7;
    for (let i = 0; i < c.length; i++) {
      const ok = i >= W && c[i].time - c[i - W].time === W * tf * 60;
      let cells = null; if (ok) cells = SCR.evalTf(c.slice(i - W + 1, i + 1)).cells;
      IND.forEach((k, j) => S[j].push(cells && cells[k] ? cells[k].s : 0));
      ADX.push(ax.adx[i]); DI.push(ax.di[i]); OK.push(ok ? 1 : 0); HALF.push(c[i].time < cut ? 0 : 1);
      const tEnd = c[i].time + tf * 60, j0 = byT.get(tEnd);
      EXPS.forEach((e, q) => { let v = 0; if (j0 != null) { const j1 = j0 + e - 1; if (j1 < m1.length && m1[j1].time === tEnd + (e - 1) * 60) v = Math.sign(m1[j1].close - m1[j0].open) || 0; else v = 9; } else v = 9; MV[q].push(v); });
    }
  }
  const N = OK.length;
  return { N, S: S.map(a => Int8Array.from(a)), ADX: Float32Array.from(ADX), DI: Int8Array.from(DI), OK: Uint8Array.from(OK), HALF: Uint8Array.from(HALF), MV: MV.map(a => Int8Array.from(a)) };
}

const wil = (w, n) => { if (!n) return 0; const z = 1.96, p = w / n; return (p + z * z / (2 * n) - z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / (1 + z * z / n); };
function search(D, label) {
  const res = []; const u = new Float32Array(D.N), d = new Float32Array(D.N);
  for (let mask = 1; mask < 1 << IND.length; mask++) {
    u.fill(0); d.fill(0);
    for (let j = 0; j < IND.length; j++) if (mask & (1 << j)) { const s = D.S[j]; for (let i = 0; i < D.N; i++) { const v = s[i]; if (v > 0) u[i] += v; else if (v < 0) d[i] -= v; } }
    for (const thr of THRS) {
      // raw fresh events per ADX option (the filter is part of «dir», as live)
      for (let a = 0; a < ADXS.length; a++) {
        const [mn, mx] = ADXS[a], cnt = new Int32Array(EXPS.length * 4); let prev = 0;
        for (let i = 0; i < D.N; i++) {
          if (!D.OK[i]) { prev = 0; continue; }
          const t = u[i] + d[i]; let dir = 0;
          if (t > 0) { const pct = 100 * u[i] / t; dir = pct >= thr ? 1 : pct <= 100 - thr ? -1 : 0; }
          if (dir && (mn || mx) && (D.ADX[i] < mn || (mx && D.ADX[i] > mx) || D.DI[i] !== dir)) dir = 0;
          if (dir && dir !== prev) for (let q = 0; q < EXPS.length; q++) { const mv = D.MV[q][i]; if (mv === 9 || mv === 0) continue; const o = q * 4 + D.HALF[i] * 2; cnt[o + 1]++; if (mv === dir) cnt[o]++; }
          prev = dir;
        }
        for (let q = 0; q < EXPS.length; q++) { const o = q * 4; res.push({ mask, thr, a, e: EXPS[q], iw: cnt[o], in: cnt[o + 1], ow: cnt[o + 2], on: cnt[o + 3] }); }
      }
    }
  }
  return res;
}
const names = mask => IND.filter((_, j) => mask & (1 << j)).join('+');
const pc = (w, n) => n ? (100 * w / n).toFixed(1) + '%' : '-';
function report(label, res, cur) {
  const ok = res.filter(r => r.in >= MIN_N && r.on >= 100).map(r => ({ ...r, lb: wil(r.iw, r.in) })).sort((x, y) => y.lb - x.lb);
  console.log(`\n===== ${label}: ${res.length} вариантов, с n ≥ ${MIN_N}: ${ok.length}`);
  console.log('ТОП-15 по поиску (первые 70 %) → проверка (последние 30 %)');
  for (const r of ok.slice(0, 15)) console.log(`  поиск ${pc(r.iw, r.in)} (n${r.in}) → ПРОВЕРКА ${pc(r.ow, r.on)} (n${r.on}) | порог ${r.thr} %, ADX ${ADXS[r.a][0] || 0}–${ADXS[r.a][1] || '∞'}, ${r.e} мин | ${names(r.mask)}`);
  const allOos = ok.reduce((s, r) => s + r.ow / r.on, 0) / (ok.length || 1);
  const top100 = ok.slice(0, 100), t100 = top100.reduce((s, r) => s + r.ow / r.on, 0) / (top100.length || 1);
  console.log(`  средняя проверка: топ-100 по поиску ${(100 * t100).toFixed(1)}%, все варианты ${(100 * allOos).toFixed(1)}%`);
  if (cur) console.log(`  ваши настройки (все индикаторы, ${cur.thr} %, ADX ${cur.adx}–${cur.adxMax || '∞'}, 1 мин): ` + (() => { const r = res.find(x => x.mask === (1 << IND.length) - 1 && x.thr === cur.thr && ADXS[x.a][0] === cur.adx && ADXS[x.a][1] === cur.adxMax && x.e === 1); return r ? `поиск ${pc(r.iw, r.in)} (n${r.in}) / проверка ${pc(r.ow, r.on)} (n${r.on})` : 'нет такого варианта в сетке'; })());
}

// data
const by = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6 || !/_otc$/.test(p[0])) continue; (by[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
const otc = Object.values(by).map(m => [...m.values()].sort((a, b) => a.time - b.time)).filter(c => c.length > 2000);
const real = [];
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const L = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n').slice(1).map(l => l.split(',')).filter(p => p.length > 5).map(p => ({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }));
  const st = L[L.length - 1].time - DAYS * 86400; real.push(L.filter(x => x.time >= st)); }
const cur = { thr: 85, adx: 18, adxMax: 30 };
for (const [label, list, tf] of [['OTC M1', otc, 1], ['OTC M5', otc, 5], ['REAL M1', real, 1], ['REAL M5', real, 5]]) {
  const t0 = Date.now(), D = build(list, tf); console.error(label, 'built', D.N, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  const res = search(D, label); console.error(label, 'searched', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  report(label, res, cur);
}
