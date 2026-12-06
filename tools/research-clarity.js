// 06.12.2026 (user): which module finds pairs with a clear move best? For every module's pick, the next 15 minutes:
//   clarity = |close(+15) − close(0)| / sum of |M1 close changes| (1 = straight line, 0 = saw),
//   with  = share of picks where the 15-min move went the module's way (modules without a direction: −),
//   size  = |move over 15 min| / ATR(14) M1.
// Baseline = every sampled moment. Sample every 5 minutes per pair. Usage: node tools/research-clarity.js <otc> <oanda> [days]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SCR = require('../src/screener'), { stairs } = require('../src/stairs'), I = require('../src/indicators');
const [, , OTC, OANDA, DAYS = '60'] = process.argv;
const H = 15, W = 160, R = {};
const add = (k, cl, w, sz) => { const o = (R[k] ??= { n: 0, cl: 0, w: 0, wn: 0, sz: 0 }); o.n++; o.cl += cl; o.sz += sz; if (w != null) { o.wn++; if (w) o.w++; } };
function adxLast(w) { const a = I.adx(w, 14), v = a[a.length - 1]; return v ? v : null; }
function run(mk, c) {
  for (let i = W; i + H < c.length; i += 5) {
    if (c[i + H].time - c[i - W].time !== (W + H) * 60) continue;
    const w = c.slice(i - W + 1, i + 1);
    let path_ = 0; for (let j = i + 1; j <= i + H; j++) path_ += Math.abs(c[j].close - c[j - 1].close); if (!path_) continue;
    const mv = c[i + H].close - c[i].close, cl = Math.abs(mv) / path_;
    let atr = 0; for (let j = i - 13; j <= i; j++) atr += c[j].high - c[j].low; atr /= 14; if (!atr) continue;
    const sz = Math.abs(mv) / atr, put = (name, dir) => add(`${mk}|${name}`, cl, dir ? Math.sign(mv) === dir : null, sz);
    put('База: любая пара, любой момент', 0);
    const ax = adxLast(w);
    if (ax && ax.adx >= 25) put('ADX ≥ 25 (сам по себе)', Math.sign(ax.pdi - ax.mdi));
    // screener skew (all indicators / the new best setting)
    const r = SCR.evalTf(w), n = (r.up || 0) + (r.down || 0);
    if (n) { const p = 100 * r.up / n; if (p >= 85 || p <= 15) put('Скринер: перекос ≥ 85 % (все индикаторы)', p >= 85 ? 1 : -1); }
    const rb = SCR.evalTf(w, { off: ['MA10', 'MACD', 'BBands', 'Stochastic', 'Williams'] }), nb = (rb.up || 0) + (rb.down || 0);
    if (nb && ax && ax.adx >= 20 && ax.adx <= 30) { const p = 100 * rb.up / nb, d = p >= 95 ? 1 : p <= 5 ? -1 : 0; if (d && Math.sign(ax.pdi - ax.mdi) === d) put('Скринер: новая настройка (95 %, ADX 20–30)', d); }
    // staircase
    const s = stairs(w, { n: 2, k: 2 });
    if (s) { put('Лесенка (любая фаза)', s.dir); if (s.phase === 'PULL' || s.phase === 'DEEP') put('Лесенка в откате', s.dir); }
    // radar: ≥ 3 of the last 10 candles big (body ≥ 1.5 × mean body of the last 50)
    let mb = 0; for (let j = i - 59; j <= i - 10; j++) mb += Math.abs(c[j].close - c[j].open); mb /= 50;
    let big = 0; for (let j = i - 9; j <= i; j++) if (Math.abs(c[j].close - c[j].open) >= 1.5 * mb) big++;
    if (mb > 0 && big >= 3) put('Радар: ≥ 3 крупных свечи из 10', Math.sign(c[i].close - c[i - 10].open));
  }
}
const by = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6 || !/_otc$/.test(p[0])) continue; (by[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
for (const m of Object.values(by)) { const c = [...m.values()].sort((a, b) => a.time - b.time); if (c.length > 2000) run('OTC', c); }
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const L = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n').slice(1).map(l => l.split(',')).filter(p => p.length > 5).map(p => ({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }));
  const st = L[L.length - 1].time - DAYS * 86400; run('REAL', L.filter(x => x.time >= st)); }
for (const mk of ['OTC', 'REAL']) {
  console.log(`\n${mk}: следующие 15 минут после выбора модуля`);
  const rows = Object.entries(R).filter(([k]) => k.startsWith(mk + '|')).map(([k, o]) => [k.slice(mk.length + 1), o]).sort((a, b) => b[1].cl / b[1].n - a[1].cl / a[1].n);
  for (const [nm, o] of rows) console.log(`  ${nm.padEnd(46)} понятность ${(100 * o.cl / o.n).toFixed(1)}%  размах ${(o.sz / o.n).toFixed(2)} ATR  по направлению ${o.wn ? (100 * o.w / o.wn).toFixed(1) + '%' : '  –  '}  (n${o.n})`);
}
