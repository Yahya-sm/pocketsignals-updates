// 02.12.2026 (user idea): screener consensus M1 + M5 + M15 in one direction AND on M15 the price is NOT at a resistance zone
// (for CALL) / support zone (for PUT) – free room ahead. No pullbacks.
// Zones on M15: confirmed ZigZag swings (reversal ≥ 2 ATR(M15)) of the last ~40 h + today's high / low, band ±0.3 ATR(M15).
// Room = distance from the price to the nearest zone against the signal, in ATR(M15) (0 = inside a zone).
// A signal = the first minute the condition becomes true (an event, not every minute it holds). Outcome after k minutes.
// Also: signals per hour per pair. Usage: node tools/research-room.js <otc dir> <oanda M1 dir> [oanda days, default 120]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SC = require('../src/screener'), I = require('../src/indicators');
const [, , OTC, OANDA, DAYS = '120'] = process.argv;
const KS = [1, 2, 3, 5], ROOMS = [null, 0.5, 1, 1.5, 2, 3], WIN = 160;
const R = {}, HOURS = {};
const side = r => !r || !r.rec ? 0 : /BUY/.test(r.rec.code) ? 1 : /SELL/.test(r.rec.code) ? -1 : 0;

function zones(c15, at) { // levels from confirmed swings + today's high/low
  const lv = [], th = 2 * at; let dir = 0, hi = c15[0].high, lo = c15[0].low;
  for (let i = 1; i < c15.length - 1; i++) { const h = c15[i].high, l = c15[i].low;
    if (dir === 0) { if (h > hi) hi = h; if (l < lo) lo = l; if (hi - l >= th) { lv.push(hi); dir = -1; lo = l; } else if (h - lo >= th) { lv.push(lo); dir = 1; hi = h; } }
    else if (dir === 1) { if (h > hi) hi = h; else if (hi - l >= th) { lv.push(hi); dir = -1; lo = l; } }
    else { if (l < lo) lo = l; else if (h - lo >= th) { lv.push(lo); dir = 1; hi = h; } } }
  const day = Math.floor(c15[c15.length - 1].time / 86400) * 86400, today = c15.filter(k => k.time >= day);
  if (today.length > 1) { lv.push(Math.max(...today.slice(0, -1).map(k => k.high))); lv.push(Math.min(...today.slice(0, -1).map(k => k.low))); }
  return lv;
}
function room(lv, px, d, at) { // distance to the nearest zone against the signal, in ATR (zone = level ± 0.3 ATR)
  let best = Infinity;
  for (const L of lv) { const near = d > 0 ? L + 0.3 * at : L - 0.3 * at; // the far edge of the band
    if (d > 0 && near < px) continue; if (d < 0 && near > px) continue; // zone behind the price
    const edge = d > 0 ? L - 0.3 * at : L + 0.3 * at, dist = d > 0 ? edge - px : px - edge; best = Math.min(best, Math.max(0, dist / at)); }
  return best;
}

function run(market, rows, tCut) {
  const byT = new Map(rows.map((r, i) => [r.time, i]));
  const agg = { 5: [], 15: [] }, cur = { 5: null, 15: null }, prev = {};
  let hours = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    for (const m of [5, 15]) { const b = Math.floor(r.time / (m * 60)) * m * 60, c = cur[m];
      if (!c || c.time !== b) { if (c) { agg[m].push(c); if (agg[m].length > WIN) agg[m].shift(); } cur[m] = { time: b, open: r.open, high: r.high, low: r.low, close: r.close }; }
      else { c.high = Math.max(c.high, r.high); c.low = Math.min(c.low, r.low); c.close = r.close; } }
    if (i < WIN || rows[i].time - rows[i - WIN].time !== WIN * 60 || agg[15].length < 60) { for (const k in prev) prev[k] = 0; continue; }
    hours += 1 / 60;
    const r1 = SC.evalTf(rows.slice(i - WIN + 1, i + 1)), r5 = SC.evalTf([...agg[5], { ...cur[5] }]), c15 = [...agg[15], { ...cur[15] }], r15 = SC.evalTf(c15);
    const d = side(r1); const ok = d && d === side(r5) && d === side(r15);
    let rm = 0; if (ok) { const at = I.atr(c15, 14)[c15.length - 1]; rm = at > 0 ? room(zones(c15, at), r.close, d, at) : 0; }
    const half = r.time < tCut ? 0 : 1;
    for (const th of ROOMS) {
      const key = th == null ? 'согласны (без фильтра)' : `согласны + запас ≥ ${th} ATR M15`, on = ok && (th == null || rm >= th) ? d : 0;
      if (on && prev[key] !== on) { // new event
        for (const k of KS) { const j = byT.get(r.time + k * 60); if (j == null) continue; const mv = (rows[j].close - r.close) * on;
          const o = ((R[market] ??= {})[key] ??= {})[k] ??= [{ w: 0, l: 0 }, { w: 0, l: 0 }]; if (mv > 0) o[half].w++; else if (mv < 0) o[half].l++; }
        ((R[market] ??= {})[key] ??= {}).n = (R[market][key].n || 0) + 1;
      }
      prev[key] = on;
    }
  }
  HOURS[market] = (HOURS[market] || 0) + hours;
}

const A = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6) continue; (A[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
let ts = []; for (const m of Object.values(A)) for (const k of m.keys()) ts.push(k); ts.sort((a, b) => a - b); const cut = ts[Math.floor(ts.length * 2 / 3)]; ts = null;
let np = 0; for (const m of Object.values(A)) { const rows = [...m.values()].sort((x, y) => x.time - y.time); if (rows.length > 1000) { run('OTC', rows, cut); np++; } }
console.error('otc pairs', np);
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const t = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n'); let rows = [];
  for (let j = 1; j < t.length; j++) { const p = t[j].split(','); if (p.length >= 5) rows.push({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }); }
  const from = rows[rows.length - 1].time - Number(DAYS) * 86400; rows = rows.filter(r => r.time >= from);
  run('REAL', rows, rows[0].time + (rows[rows.length - 1].time - rows[0].time) * 2 / 3); console.error('done', f);
}
const pct = o => o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '–';
for (const mk of ['OTC', 'REAL']) {
  console.log(`\n===== ${mk} ===== (${Math.round(HOURS[mk])} пар-часов) поиск % / проверка %`);
  for (const [key, v] of Object.entries(R[mk] || {})) console.log(key.padEnd(34), `${(v.n / HOURS[mk]).toFixed(2)}/ч на пару`.padEnd(18), KS.map(k => v[k] ? `${k}м ${pct(v[k][0])}/${pct(v[k][1])} (n${v[k][0].w + v[k][0].l + v[k][1].w + v[k][1].l})` : '').join('  '));
}
