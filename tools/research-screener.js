// 01.12.2026: backtest of the screener (src/screener.js). At every sampled M1 close the screener is computed on M1, M5, M15
// exactly as live (higher TFs built from closed M1, the current higher-TF candle partial). Outcome: close after k minutes vs
// the close at the signal. Variants: M1 alone, M5 alone, M15 alone, consensus M1+M5+M15 (all buy-side or all sell-side),
// strong only. First 2/3 of the time = search, last 1/3 = check.
// Usage: node tools/research-screener.js <otc dir> <oanda M1 dir> [step minutes OTC] [step minutes OANDA]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SC = require('../src/screener');
const [, , OTC, OANDA, STO = '1', STR = '7'] = process.argv;
const KS = [1, 2, 3, 5], TFM = [1, 5, 15], WIN = 160;
const R = {};
function add(key, half, win) { const o = (R[key] ??= [{ w: 0, l: 0 }, { w: 0, l: 0 }])[half]; if (win > 0) o.w++; else if (win < 0) o.l++; }
const side = r => !r || !r.rec ? 0 : /BUY/.test(r.rec.code) ? 1 : /SELL/.test(r.rec.code) ? -1 : 0;
const strong = r => r && r.rec && /STRONG/.test(r.rec.code);

function run(market, rows, step, tCut) {
  const byT = new Map(rows.map((r, i) => [r.time, i]));
  const agg = { 5: [], 15: [] }; // completed higher-TF candles
  const cur = { 5: null, 15: null };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    for (const m of [5, 15]) { const b = Math.floor(r.time / (m * 60)) * m * 60, c = cur[m];
      if (!c || c.time !== b) { if (c) { agg[m].push(c); if (agg[m].length > WIN) agg[m].shift(); } cur[m] = { time: b, open: r.open, high: r.high, low: r.low, close: r.close }; }
      else { c.high = Math.max(c.high, r.high); c.low = Math.min(c.low, r.low); c.close = r.close; } }
    if (i < WIN || i % step) continue;
    if (rows[i].time - rows[i - WIN].time !== WIN * 60) continue; // no gap in the window
    const res = {};
    res[1] = SC.evalTf(rows.slice(i - WIN + 1, i + 1));
    for (const m of [5, 15]) res[m] = agg[m].length >= 60 ? SC.evalTf([...agg[m], { ...cur[m] }]) : null;
    const half = r.time < tCut ? 0 : 1, px = r.close;
    const variants = [];
    for (const m of TFM) { const s = side(res[m]); if (s) { variants.push([`M${m}`, s]); if (strong(res[m])) variants.push([`M${m} сильный`, s]); } }
    const s1 = side(res[1]), s5 = side(res[5]), s15 = side(res[15]);
    if (s1 && s1 === s5 && s1 === s15) { variants.push(['M1+M5+M15 согласны', s1]); if (strong(res[1]) && strong(res[5])) variants.push(['M1+M5+M15, M1 и M5 сильные', s1]); }
    if (s1 && s1 === s5) variants.push(['M1+M5 согласны', s1]);
    for (const k of KS) { const j = byT.get(r.time + k * 60); if (j == null) continue; const mv = rows[j].close - px;
      for (const [nm, s] of variants) add(`${market}|${nm}|${k}`, half, mv * s); }
  }
}

// OTC recording
const A = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6) continue; (A[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
let ts = []; for (const m of Object.values(A)) for (const k of m.keys()) ts.push(k); ts.sort((a, b) => a - b); const otcCut = ts[Math.floor(ts.length * 2 / 3)]; ts = null;
let n = 0; for (const [a, m] of Object.entries(A)) { const rows = [...m.values()].sort((x, y) => x.time - y.time); if (rows.length > 1000) { run('OTC', rows, +STO, otcCut); n++; } }
console.error('otc pairs', n);
// OANDA real pairs
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const t = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n'), rows = [];
  for (let j = 1; j < t.length; j++) { const p = t[j].split(','); if (p.length >= 5) rows.push({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }); }
  run('REAL', rows, +STR, rows[0].time + (rows[rows.length - 1].time - rows[0].time) * 2 / 3); console.error('done', f);
}
const pct = o => o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '–';
for (const mk of ['OTC', 'REAL']) {
  console.log(`\n===== ${mk} =====  (поиск % / проверка % / всего сигналов)`);
  const names = [...new Set(Object.keys(R).filter(k => k.startsWith(mk)).map(k => k.split('|')[1]))];
  for (const nm of names) console.log(nm.padEnd(30), KS.map(k => { const x = R[`${mk}|${nm}|${k}`]; if (!x) return ''; const all = { w: x[0].w + x[1].w, l: x[0].l + x[1].l };
    return `${k}м: ${pct(x[0])}/${pct(x[1])} (n${all.w + all.l})`; }).join('   '));
}
