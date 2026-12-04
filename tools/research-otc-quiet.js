// 04.12.2026 (user): when is OTC quiet / lively? M1 candle size (high − low) of each pair divided by that pair's median
// candle size over the whole recording (1.00 = usual for the pair), averaged over pairs by weekday × hour in the user's
// time (UTC+1). Also by date, to see single quiet days. Usage: node tools/research-otc-quiet.js <otc dir>
const fs = require('fs'), path = require('path');
const DIR = process.argv[2], TZ = 3600; // user's chart: UTC+1
const by = {};
for (const f of fs.readdirSync(DIR).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(DIR, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6 || !/_otc$/.test(p[0])) continue;
  (by[p[0]] ??= new Map()).set(+p[1], (+p[3] - +p[4]) / +p[5]);
}
const H = {}, D = {}, N = {}; // weekday|hour → [sum, n]; date → [sum, n]; weekday|hour → set of dates
for (const [sym, m] of Object.entries(by)) {
  if (m.size < 1000) continue;
  const v = [...m.values()].filter(x => x > 0).sort((a, b) => a - b), med = v[v.length >> 1]; if (!med) continue;
  for (const [t, r] of m) {
    if (!(r >= 0)) continue; const x = Math.min(r / med, 10), d = new Date((t + TZ) * 1000);
    const k = d.getUTCDay() + '|' + d.getUTCHours(); (H[k] ??= [0, 0]); H[k][0] += x; H[k][1]++;
    const day = d.toISOString().slice(0, 10); (D[day] ??= [0, 0]); D[day][0] += x; D[day][1]++;
    (N[k] ??= new Set()).add(day);
  }
}
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'], ord = [1, 2, 3, 4, 5, 6, 0];
console.log('Размер свечи M1 относительно обычного для пары (1,00 = обычно). Время UTC+1. Пары с ≥1000 свечей: ' + Object.values(by).filter(m => m.size >= 1000).length);
console.log('час  ' + ord.map(w => WD[w].padStart(5)).join(''));
for (let h = 0; h < 24; h++) console.log(String(h).padStart(2, '0') + '   ' + ord.map(w => { const o = H[w + '|' + h]; return (o && o[1] > 300 ? (o[0] / o[1]).toFixed(2) : '  -  ').padStart(5); }).join(''));
console.log('\nпо дням недели: ' + ord.map(w => { let s = 0, n = 0; for (let h = 0; h < 24; h++) { const o = H[w + '|' + h]; if (o) { s += o[0]; n += o[1]; } } return `${WD[w]} ${n ? (s / n).toFixed(2) : '-'}`; }).join('  '));
console.log('\nпо датам:'); for (const d of Object.keys(D).sort()) console.log(`  ${d} ${WD[new Date(d).getUTCDay()]} ${(D[d][0] / D[d][1]).toFixed(2)} (n${D[d][1]})`);

// Quiet stretches: 30-minute blocks per pair whose mean candle size is < 0.7 of the pair's usual – share by weekday × hour,
// and how many pairs are quiet in the same block (all at once = the broker's quiet time; one by one = random).
const Q = {}, SAME = {};
for (const [sym, m] of Object.entries(by)) {
  if (m.size < 1000) continue;
  const v = [...m.values()].filter(x => x > 0).sort((a, b) => a - b), med = v[v.length >> 1]; if (!med) continue;
  const blk = {}; for (const [t, r] of m) { if (!(r >= 0)) continue; const b = Math.floor(t / 1800); (blk[b] ??= [0, 0]); blk[b][0] += Math.min(r / med, 10); blk[b][1]++; }
  for (const [b, [s, n]] of Object.entries(blk)) { if (n < 20) continue; const q = s / n < 0.7, d = new Date((b * 1800 + TZ) * 1000), k = d.getUTCDay() + '|' + d.getUTCHours();
    (Q[k] ??= [0, 0]); Q[k][1]++; if (q) Q[k][0]++; (SAME[b] ??= [0, 0]); SAME[b][1]++; if (q) SAME[b][0]++; }
}
console.log('\nДоля «тихих» 30-минуток (средняя свеча < 0,7 обычной), % – UTC+1');
console.log('час  ' + ord.map(w => WD[w].padStart(5)).join(''));
for (let h = 0; h < 24; h++) console.log(String(h).padStart(2, '0') + '   ' + ord.map(w => { const o = Q[w + '|' + h]; return (o && o[1] > 20 ? (100 * o[0] / o[1]).toFixed(0) + '%' : '-').padStart(5); }).join(''));
const blocks = Object.entries(SAME).filter(([, [, n]]) => n >= 10), all = blocks.map(([, [q, n]]) => q / n).sort((a, b) => a - b);
console.log(`\nОдновременно тихих пар в одной 30-минутке: медиана ${(100 * all[all.length >> 1]).toFixed(0)} %, 90-й перцентиль ${(100 * all[Math.floor(all.length * 0.9)]).toFixed(0)} %, максимум ${(100 * all[all.length - 1]).toFixed(0)} %`);
console.log('Самые «общие» тихие 30-минутки:'); blocks.sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]).slice(0, 8).forEach(([b, [q, n]]) => { const d = new Date((b * 1800 + TZ) * 1000); console.log(`  ${d.toISOString().slice(0, 16).replace('T', ' ')} ${WD[d.getUTCDay()]}: ${q}/${n} пар`); });
