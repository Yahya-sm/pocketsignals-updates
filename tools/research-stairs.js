// 05.12.2026: staircase (src/stairs.js) – how often, and entering with the staircase during the pullback (phase PULL / DEEP /
// IMPULSE / TOP) – win rate after k candles of the TF. M1 from the recordings, M5 built from M1. Search 2/3 / check 1/3.
// Usage: node tools/research-stairs.js <otc dir> <oanda M1 dir> [days] 
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { stairs } = require('../src/stairs'), I = require('../src/indicators');
const [, , OTC, OANDA, DAYS = '120'] = process.argv;
const R = {}, CNT = {}, add = (k, w) => { const o = (R[k] ??= [0, 0]); o[1]++; if (w) o[0]++; };
function run(mk, m1, tf, win) {
  const c = tf === 1 ? m1 : I.resample(m1, tf), n = c.length, cut = c[0].time + (c[n - 1].time - c[0].time) * 2 / 3, cool = {};
  for (let i = win; i < n - 6; i++) {
    if (c[i].time - c[i - win].time !== win * tf * 60) continue;
    const s = stairs(c.slice(i - win + 1, i + 1), { n: 2, k: 2 }); (CNT[`${mk}|M${tf}`] ??= [0, 0])[1]++; if (!s) continue; CNT[`${mk}|M${tf}`][0]++;
    if ((cool[s.phase] || 0) > i) continue; cool[s.phase] = i + 5;
    const h = c[i].time < cut ? 'A' : 'B', ent = c[i + 1].open;
    for (const k of [1, 3, 5]) { const j = i + k; if (c[j].time !== c[i].time + k * tf * 60) continue; const mv = (c[j].close - ent) * s.dir; if (!mv) continue; add(`${mk}|M${tf}|${h}|${s.phase}|${k}`, mv > 0); }
  }
}
const by = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6 || !/_otc$/.test(p[0])) continue; (by[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
for (const m of Object.values(by)) { const rows = [...m.values()].sort((a, b) => a.time - b.time); if (rows.length < 2000) continue; run('OTC', rows, 1, 150); run('OTC', rows, 5, 60); }
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const L = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n').slice(1).map(l => l.split(',')).filter(p => p.length > 5).map(p => ({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }));
  const st = L[L.length - 1].time - DAYS * 86400, rows = L.filter(x => x.time >= st); run('REAL', rows, 1, 150); run('REAL', rows, 5, 60); }
const pc = o => o ? `${(100 * o[0] / o[1]).toFixed(1)}% (n${o[1]})` : '-';
for (const mk of ['OTC', 'REAL']) for (const tf of ['M1', 'M5']) { const q = CNT[`${mk}|${tf}`];
  console.log(`\n${mk} ${tf}: лесенка есть ${q ? (100 * q[0] / q[1]).toFixed(1) : '-'} % времени. Вход по лесенке, свечей TF: поиск / проверка`);
  for (const ph of ['TOP', 'PULL', 'DEEP', 'IMPULSE']) console.log(`  ${ph.padEnd(8)} ` + [1, 3, 5].map(k => `${k}: ${pc(R[`${mk}|${tf}|A|${ph}|${k}`])} / ${pc(R[`${mk}|${tf}|B|${ph}|${k}`])}`).join('   ')); }
