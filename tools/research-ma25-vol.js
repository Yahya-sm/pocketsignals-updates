// 06.12.2026 (user): «Скользящие 2/5» – are signals on tiny candles (sleepy flat) worse? For every signal of n_macross with the
// user's settings: ATR(14) M1 in % of price, mean body of the last 10 M1 in % of price, ADX(14) on the trigger TF;
// result at the strategy expiry (entry = close of the cross candle). Win % by quintiles. Usage: node tools/research-ma25-vol.js <otc> <settings.json> [days]
const fs = require('fs'), path = require('path'), I = require('../src/indicators'), ST = require('../src/strategies');
const [, , OTC, SET, DAYS = '7'] = process.argv;
const settings = JSON.parse(fs.readFileSync(SET, 'utf8')); settings.strategies = ['n_macross'];
const by = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x)).sort().slice(-Number(DAYS))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6 || !/_otc$/.test(p[0])) continue; (by[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
const rows = [];
for (const [sym, m] of Object.entries(by)) {
  const c = [...m.values()].sort((a, b) => a.time - b.time); if (c.length < 2000) continue;
  const idx = new Map(c.map((k, i) => [k.time, i])); let next = 0;
  for (let i = 300; i < c.length - 6; i++) {
    if (c[i].time < next) continue;
    const w = c.slice(i - 299, i + 1); if (w[w.length - 1].time - w[0].time !== 299 * 60) continue;
    ST.setClockOffset((c[i].time + 61) * 1000 - Date.now());
    let r; try { r = ST.evaluate({ M1: w, ctx: { M1: w, M5: I.resample(w, 5), M15: I.resample(w, 15) }, otc: true, asset: sym }, ['n_macross'], settings)[0]; } catch (e) { r = null; }
    if (!r || !r.entry) continue;
    const j0 = idx.get(r.entry), exp = Math.round((r.expiry || 120) / 60); if (j0 == null) continue; const j1 = j0 + exp - 1; if (!c[j1] || c[j1].time !== r.entry + (exp - 1) * 60) continue;
    const mv = (c[j1].close - c[j0].open) * (r.dir === 'CALL' ? 1 : -1); if (!mv) continue;
    const px = c[i].close, atr = I.atr(w, 14)[w.length - 1], body = w.slice(-10).reduce((s, k) => s + Math.abs(k.close - k.open), 0) / 10;
    const tf = parseInt(String(r.tfLabel || 'M2').slice(1)) || 2, c2 = I.resample(w, tf), ax = I.adx(c2, 14)[c2.length - 1];
    let a50 = 0, n50 = 0; const at = I.atr(w, 14); for (let k = w.length - 200; k < w.length; k++) if (at[k] > 0) { a50 += at[k]; n50++; }
    rows.push({ win: mv > 0, atrp: 100 * atr / px, bodyp: 100 * body / px, adx: ax ? ax.adx : null, rel: atr / (a50 / n50) });
    next = c[i].time + 120;
  }
}
const all = rows.filter(r => r.atrp > 0), pc = a => a.length ? (100 * a.filter(r => r.win).length / a.length).toFixed(1) + '% (n' + a.length + ')' : '-';
console.log('всего сигналов', all.length, 'побед', pc(all), '· дней', DAYS);
for (const [k, lab] of [['atrp', 'ATR M1, % цены'], ['bodyp', 'среднее тело 10 свечей, % цены'], ['rel', 'ATR сейчас / средний ATR за 200 свечей'], ['adx', 'ADX на ТФ входа']]) {
  const v = all.filter(r => r[k] != null).sort((a, b) => a[k] - b[k]), q = 5; console.log('\n' + lab + ' (по пятым частям, от мелких к крупным):');
  for (let i = 0; i < q; i++) { const s = v.slice(Math.floor(i * v.length / q), Math.floor((i + 1) * v.length / q)); console.log(`  ${s[0][k].toFixed(4)} – ${s[s.length - 1][k].toFixed(4)}: ${pc(s)}`); }
}
