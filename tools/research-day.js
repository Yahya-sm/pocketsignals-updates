// 02.12.2026 (user): «daily candle screener» – is trading WITH the current daily candle (direction since the D1 open) better
// on 1–5 min? D1 = 22:00 UTC for OTC (Pocket Option), 17:00 New York for real forex (OANDA). At every M1 close (≥ 30 min into
// the day): dayDir = sign(close − day open); is close[t+k] further in dayDir? Buckets: how much of the usual daily range
// (ADR = mean high−low of the last 10 days) the day already moved; multi-day structure (last 3 full days HH+HL / LH+LL).
// Usage: node tools/research-day.js <otc dir> <oanda M1 dir> [oanda days]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const [, , OTC, OANDA, DAYS = '365'] = process.argv;
const KS = [1, 2, 5], MB = [[0, .25], [.25, .5], [.5, .75], [.75, 1], [1, 99]];
const R = {};
const add = (key, k, w) => { const o = (R[key] ??= {}); const c = (o[k] ??= [0, 0]); c[0] += w; c[1]++; };
const nyOff = new Map(); // day → offset of 17:00 NY in UTC hours (21 in summer, 22 in winter)
function nyBoundary(t) { const d = Math.floor(t / 86400); if (!nyOff.has(d)) { const h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(new Date(d * 86400000 + 12 * 3600000)); nyOff.set(d, 12 - h + 17); } return nyOff.get(d); }
function run(market, rows) {
  const dayOf = r => { const h = market === 'OTC' ? 22 : nyBoundary(r.time); return Math.floor((r.time - h * 3600) / 86400); };
  const days = []; let cur = null;
  for (let i = 0; i < rows.length; i++) { const r = rows[i], d = dayOf(r);
    if (!cur || cur.d !== d) { if (cur) days.push(cur); cur = { d, open: r.open, high: r.high, low: r.low, i0: i }; }
    cur.high = Math.max(cur.high, r.high); cur.low = Math.min(cur.low, r.low); cur.close = r.close; cur.i1 = i; }
  if (cur) days.push(cur);
  const byT = new Map(rows.map((r, i) => [r.time, i]));
  for (let di = 3; di < days.length; di++) {
    const D = days[di]; if (D.i1 - D.i0 < 600) continue; // skip short days (weekend stubs, gaps)
    const bh = market === 'OTC' ? 22 : nyBoundary(rows[D.i0].time); if ((rows[D.i0].time - bh * 3600) - D.d * 86400 > 600) continue; // recording started mid-day: open unknown
    const prev = days.slice(Math.max(0, di - 10), di), adr = prev.reduce((s, x) => s + x.high - x.low, 0) / prev.length; if (!(adr > 0)) continue;
    const p3 = days.slice(di - 3, di), hh = p3[2].high > p3[1].high && p3[1].high > p3[0].high, hl = p3[2].low > p3[1].low && p3[1].low > p3[0].low;
    const lh = p3[2].high < p3[1].high && p3[1].high < p3[0].high, ll = p3[2].low < p3[1].low && p3[1].low < p3[0].low;
    const st = hh && hl ? 1 : lh && ll ? -1 : 0;
    for (let i = D.i0 + 30; i <= D.i1; i++) {
      const r = rows[i], dd = Math.sign(r.close - D.open); if (!dd) continue;
      const mv = Math.abs(r.close - D.open) / adr, mb = MB.find(b => mv >= b[0] && mv < b[1]), mk = mb[1] === 99 ? '≥1.0 ADR' : `${mb[0]}–${mb[1]} ADR`;
      for (const k of KS) { const j = byT.get(r.time + k * 60); if (j == null) continue; const o = Math.sign(rows[j].close - r.close); if (!o) continue; const w = o === dd ? 1 : 0;
        add(`${market} | all`, k, w); add(`${market} | moved ${mk}`, k, w);
        add(`${market} | structure ${st === dd ? 'WITH day' : st === -dd ? 'AGAINST day' : 'flat'}`, k, w);
        if (st === dd) add(`${market} | structure WITH + moved ${mk}`, k, w); }
    }
  }
}
function load(lines, fmt) { const m = new Map(); for (const l of lines) { const p = l.split(','); if (p.length < 6) continue; const t = +p[fmt]; if (!(t > 0)) continue; m.set(t, { time: t, open: +p[fmt + 1], high: +p[fmt + 2], low: +p[fmt + 3], close: +p[fmt + 4] }); } return [...m.values()].sort((a, b) => a.time - b.time); }
// OTC
const A = {}; for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) { const p = l.split(','); if (p.length < 6) continue; (A[p[0]] ??= []).push(l); }
for (const s of Object.keys(A)) { const rows = load(A[s].map(l => l.slice(l.indexOf(',') + 1)), 0); if (rows.length > 8000) run('OTC', rows); }
// OANDA
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const txt = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n'); const h = txt[0].split(',');
  let rows = load(txt.slice(1), 0); if (!(rows.length && rows[0].time > 1e9)) { rows = rows.map(r => r); }
  if (rows.length && rows[0].time > 1e12) rows.forEach(r => (r.time = Math.floor(r.time / 1000)));
  const cut = rows.length ? rows[rows.length - 1].time - Number(DAYS) * 86400 : 0; run('FOREX', rows.filter(r => r.time >= cut));
}
console.log('key'.padEnd(52), KS.map(k => `${k} min`.padStart(16)).join(''));
for (const key of Object.keys(R).sort()) console.log(key.padEnd(52), KS.map(k => { const c = R[key][k]; return c ? `${(100 * c[0] / c[1]).toFixed(1)}% n=${c[1]}`.padStart(16) : ''.padStart(16); }).join(''));
