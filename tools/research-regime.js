// 04.12.2026 (user): can the market regime (trend / flat / squeeze / storm) be detected, does it persist, and which
// approach (with the trend, fade the range edge, breakout) wins in which regime? M1 candles, regime from the last candles,
// entry at the next candle's open, exit at the close k minutes later. First 2/3 of each series = search, last 1/3 = check.
// Usage: node tools/research-regime.js <otc dir> <oanda M1 dir> [oanda days, default 365] [step minutes, default 2]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const [, , OTC, OANDA, DAYS = '365', STEP = '2'] = process.argv;
const KS = [1, 3, 5], LB = 30, BBW_WIN = 300, COOL = 5;
const REG = ['TREND', 'FLAT', 'SQUEEZE', 'STORM', 'MID'];
const R = {}, P = {};
const add = (key, win) => { const o = (R[key] ??= [0, 0]); o[1]++; if (win) o[0]++; };

function series(rows) {
  const n = rows.length, c = rows.map(r => r.close), h = rows.map(r => r.high), l = rows.map(r => r.low);
  // ATR14 (Wilder), ADX14
  const tr = new Float64Array(n), atr = new Float64Array(n), adx = new Float64Array(n);
  let pdm = 0, mdm = 0, trs = 0, dxs = 0;
  for (let i = 1; i < n; i++) {
    tr[i] = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
    const up = h[i] - h[i - 1], dn = l[i - 1] - l[i];
    const p = up > dn && up > 0 ? up : 0, m = dn > up && dn > 0 ? dn : 0;
    trs = trs - trs / 14 + tr[i]; pdm = pdm - pdm / 14 + p; mdm = mdm - mdm / 14 + m;
    atr[i] = trs / 14;
    const pdi = trs ? 100 * pdm / trs : 0, mdi = trs ? 100 * mdm / trs : 0, dx = pdi + mdi ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
    dxs = dxs - dxs / 14 + dx; adx[i] = dxs / 14;
  }
  // Bollinger width (20, 2) / close, EMA20
  const bbw = new Float64Array(n), ema = new Float64Array(n); let e = c[0], s = 0, s2 = 0;
  for (let i = 0; i < n; i++) {
    e += (2 / 21) * (c[i] - e); ema[i] = e;
    s += c[i]; s2 += c[i] * c[i]; if (i >= 20) { s -= c[i - 20]; s2 -= c[i - 20] * c[i - 20]; }
    if (i >= 19) { const m = s / 20, v = Math.max(0, s2 / 20 - m * m); bbw[i] = 4 * Math.sqrt(v) / m; }
  }
  return { c, h, l, atr, adx, bbw, ema };
}

function run(mk, rows, step) {
  const S = series(rows), n = rows.length, cut = rows[0].time + (rows[n - 1].time - rows[0].time) * 2 / 3;
  const byT = new Map(rows.map((r, i) => [r.time, i])), cool = {};
  const regAt = i => {
    // efficiency ratio over LB, crossings of EMA20, ATR vs its mean over BBW_WIN, BB width percentile over BBW_WIN
    const path_ = (() => { let p = 0; for (let j = i - LB + 1; j <= i; j++) p += Math.abs(S.c[j] - S.c[j - 1]); return p; })();
    const er = path_ ? Math.abs(S.c[i] - S.c[i - LB]) / path_ : 0;
    let atrM = 0, below = 0; for (let j = i - BBW_WIN + 1; j <= i; j++) { atrM += S.atr[j]; if (S.bbw[j] < S.bbw[i]) below++; }
    atrM /= BBW_WIN; const atrR = atrM ? S.atr[i] / atrM : 1, bbPct = below / BBW_WIN;
    if (atrR >= 2) return 'STORM';
    if (bbPct <= 0.1) return 'SQUEEZE';
    if (S.adx[i] >= 25 && er >= 0.35) return 'TREND';
    if (S.adx[i] < 20 && er < 0.2) return 'FLAT';
    return 'MID';
  };
  const reg = new Array(n).fill(null);
  for (let i = BBW_WIN + LB; i < n; i++) {
    if (rows[i].time - rows[i - BBW_WIN - LB].time !== (BBW_WIN + LB) * 60) continue; // no gap
    if (i % step) continue;
    reg[i] = regAt(i);
  }
  for (let i = 0; i < n; i++) {
    const g = reg[i]; if (!g) continue;
    const half = rows[i].time < cut ? 'A' : 'B';
    // persistence: same regime 15 / 30 minutes later?
    for (const d of [15, 30]) { const j = byT.get(rows[i].time + d * 60); if (j != null && reg[j]) { const o = (P[`${mk}|${g}|${d}`] ??= [0, 0]); o[1]++; if (reg[j] === g) o[0]++; } }
    // strategies
    let hi = -Infinity, lo = Infinity; for (let j = i - LB; j < i; j++) { hi = Math.max(hi, S.h[j]); lo = Math.min(lo, S.l[j]); }
    const px = S.c[i], rng = hi - lo, sig = [];
    const mom = Math.sign(S.c[i] - S.c[i - LB]);
    // with the trend on a pullback: momentum side, price within 0.5 ATR of EMA20 on that side
    if (mom && (px - S.ema[i]) * mom >= 0 && Math.abs(px - S.ema[i]) <= 0.5 * S.atr[i]) sig.push(['ТРЕНД-ОТКАТ', mom]);
    // fade the edge of the last 30 candles' range (inside, top / bottom 10 %)
    if (rng > 0 && px <= hi && px >= lo) { const pos = (px - lo) / rng; if (pos >= 0.9) sig.push(['ОТБОЙ', -1]); else if (pos <= 0.1) sig.push(['ОТБОЙ', 1]); }
    // breakout: close beyond the range
    if (px > hi) sig.push(['ПРОБОЙ', 1]); else if (px < lo) sig.push(['ПРОБОЙ', -1]);
    for (const [nm, d] of sig) {
      const ck = nm; if ((cool[ck] || 0) > i) continue; cool[ck] = i + COOL;
      const j0 = i + 1; if (j0 >= n || rows[j0].time !== rows[i].time + 60) continue;
      const ent = rows[j0].open;
      for (const k of KS) { const j = byT.get(rows[i].time + k * 60); if (j == null) continue; const mv = (S.c[j] - ent) * d; if (!mv) continue;
        add(`${mk}|${half}|${g}|${nm}|${k}`, mv > 0); add(`${mk}|${half}|ВСЕ|${nm}|${k}`, mv > 0); }
    }
  }
}

// OTC: the app's own recording
const by = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6 || !/_otc$/.test(p[0])) continue;
  (by[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] });
}
for (const m of Object.values(by)) { const rows = [...m.values()].sort((a, b) => a.time - b.time); if (rows.length > 600) run('OTC', rows, 1); }
console.error('otc done');
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const L = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n').slice(1).map(l => l.split(',')).filter(p => p.length > 5)
    .map(p => ({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }));
  const st = L[L.length - 1].time - DAYS * 86400; run('REAL', L.filter(x => x.time >= st), +STEP); console.error('done', f);
}
const pc = o => o ? `${(100 * o[0] / o[1]).toFixed(1)}% (n${o[1]})` : '-';
for (const mk of ['OTC', 'REAL']) {
  console.log(`\n===== ${mk} =====\nДержится ли режим (тот же через 15 / 30 мин):`);
  for (const g of REG) console.log(`  ${g.padEnd(8)} 15м ${pc(P[`${mk}|${g}|15`])}   30м ${pc(P[`${mk}|${g}|30`])}`);
  console.log('Стратегия по режиму: поиск % / проверка %');
  for (const nm of ['ТРЕНД-ОТКАТ', 'ОТБОЙ', 'ПРОБОЙ']) { console.log(` ${nm}`);
    for (const g of ['ВСЕ', ...REG]) console.log(`   ${g.padEnd(8)} ` + KS.map(k => `${k}м ${pc(R[`${mk}|A|${g}|${nm}|${k}`])} / ${pc(R[`${mk}|B|${g}|${nm}|${k}`])}`).join('   ')); }
}
