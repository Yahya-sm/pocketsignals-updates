// 06.12.2026: offline run of src/mtf.js on recorded OTC M1 (and OANDA if given): signals per day per strictness and
// WIN % after 1/2/3 min (price at signal = close of the trigger candle; live trigger is simulated on closed candles).
const fs = require('fs'), path = require('path'), zlib = require('zlib'), I = require('../src/indicators'), MTF = require('../src/mtf');
const [, , OTC, OANDA, DAYS = '30'] = process.argv;
function run(series, label) {
  for (const s of [1, 3, 5, 7, 10]) {
    const P = MTF.params(s); let sig = 0, days = 0; const w = [0, 0, 0], n = [0, 0, 0];
    for (const c of series) {
      days += (c[c.length - 1].time - c[0].time) / 86400; let st = null, H = null, hAt = 0;
      for (let i = 1000; i < c.length - 4; i++) {
        const now = c[i].time * 1000 + 59000;
        if (c[i].time - hAt >= 60) { hAt = c[i].time; const h = I.resample(c.slice(i - 999, i + 1), 15, true).filter(k => k.time + 900 <= c[i].time + 60); H = MTF.htf(h, P); }
        st = MTF.step(st, c.slice(i - 199, i + 1), H, P, now);
        if (st.signal) { sig++; const d = st.signal.dir; for (const m of [1, 2, 3]) { const mv = (c[i + m].close - c[i].close) * d; if (mv) { n[m - 1]++; if (mv > 0) w[m - 1]++; } } }
      }
    }
    console.log(`${label} S${s}: ${(sig / days).toFixed(1)} сигн./день (всего ${sig}) · 1м ${(100 * w[0] / n[0] || 0).toFixed(1)}% · 2м ${(100 * w[1] / n[1] || 0).toFixed(1)}% · 3м ${(100 * w[2] / n[2] || 0).toFixed(1)}%`);
  }
}
const by = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x)).slice(-Number(DAYS))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6 || !/_otc$/.test(p[0])) continue; (by[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
const otc = Object.values(by).map(m => [...m.values()].sort((a, b) => a.time - b.time)).filter(c => c.length > 3000).slice(0, 20);
run(otc, 'OTC');
if (OANDA) { const real = fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz')).map(f => { const L = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n').slice(1).map(l => l.split(',')).filter(p => p.length > 5).map(p => ({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] })); return L.slice(-30 * 1440); }); run(real, 'REAL'); }
