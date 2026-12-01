// 02.12.2026 (user): how far has the current move gone since the reversal, in ATR – and does it keep going?
// Leg on TF m (M5 / M15, built from M1 incl. the current partial candle): a reversal is confirmed when the price moves
// ≥ 1 ATR(14, TF) back from the extreme; the leg starts at that extreme. traveled = |price − leg start| / ATR.
// At every M1 close: bucket of traveled → is the close after k minutes further in the leg direction? (continuation %)
// Signals = first minute the leg enters a bucket. Usage: node tools/research-leg.js <otc dir> <oanda M1 dir> [oanda days]
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const [, , OTC, OANDA, DAYS = '60'] = process.argv;
const KS = [1, 2, 3, 5], TFS = [5, 15], B = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 6], [6, 99]];
const R = {}, HOURS = {};
const bname = b => b[1] === 99 ? `≥ ${b[0]} ATR` : `${b[0]}–${b[1]} ATR`;

function run(market, rows, tCut) {
  const byT = new Map(rows.map((r, i) => [r.time, i]));
  for (const m of TFS) {
    const sec = m * 60; let cur = null, closedC = [], atr = 0, n = 0, prevTr = 0;
    // leg state on closed candles
    let dir = 0, ext = null, start = null; const prevBucket = {};
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], b = Math.floor(r.time / sec) * sec;
      if (!cur || cur.time !== b) {
        if (cur) { // close the candle: ATR(14) Wilder + leg update
          const tr = closedC.length ? Math.max(cur.high - cur.low, Math.abs(cur.high - prevTr), Math.abs(cur.low - prevTr)) : cur.high - cur.low;
          atr = n < 14 ? (atr * n + tr) / (n + 1) : (atr * 13 + tr) / 14; n++; prevTr = cur.close; closedC.push(cur); if (closedC.length > 5) closedC.shift();
          if (atr > 0) {
            if (dir === 0) { ext = ext == null ? cur.close : ext; if (cur.high - ext >= atr) { dir = 1; start = Math.min(ext, cur.low); ext = cur.high; } else if (ext - cur.low >= atr) { dir = -1; start = Math.max(ext, cur.high); ext = cur.low; } }
            else if (dir === 1) { if (cur.high > ext) ext = cur.high; else if (ext - cur.low >= atr) { dir = -1; start = ext; ext = cur.low; } }
            else { if (cur.low < ext) ext = cur.low; else if (cur.high - ext >= atr) { dir = 1; start = ext; ext = cur.high; } }
          }
          if (i && rows[i].time - rows[i - 1].time > 300) { dir = 0; ext = null; } // gap: restart
        }
        cur = { time: b, open: r.open, high: r.high, low: r.low, close: r.close };
      } else { cur.high = Math.max(cur.high, r.high); cur.low = Math.min(cur.low, r.low); cur.close = r.close; }
      if (!dir || !(atr > 0) || n < 30) continue;
      HOURS[market + m] = (HOURS[market + m] || 0) + 1 / 60;
      const tr = (r.close - start) * dir / atr; if (tr < 0) continue;
      const bk = B.find(x => tr >= x[0] && tr < x[1]); if (!bk) continue;
      const key = `M${m} · пройдено ${bname(bk)}`, half = r.time < tCut ? 0 : 1, isNew = prevBucket.k !== key; prevBucket.k = key;
      const o = ((R[market] ??= {})[key] ??= { n: 0, ev: 0 }); o.ev += isNew ? 1 : 0;
      for (const k of KS) { const j = byT.get(r.time + k * 60); if (j == null) continue; const mv = (rows[j].close - r.close) * dir;
        const q = (o[k] ??= [{ w: 0, l: 0 }, { w: 0, l: 0 }])[half]; if (mv > 0) q.w++; else if (mv < 0) q.l++; }
      o.n++;
    }
  }
}

const A = {};
for (const f of fs.readdirSync(OTC).filter(x => /^\d{4}-\d\d-\d\d\.csv$/.test(x))) for (const l of fs.readFileSync(path.join(OTC, f), 'utf8').split('\n')) {
  const p = l.split(','); if (p.length < 6) continue; (A[p[0]] ??= new Map()).set(+p[1], { time: +p[1], open: +p[2], high: +p[3], low: +p[4], close: +p[5] }); }
let ts = []; for (const m of Object.values(A)) for (const k of m.keys()) ts.push(k); ts.sort((a, b) => a - b); const cut = ts[Math.floor(ts.length * 2 / 3)]; ts = null;
for (const m of Object.values(A)) { const rows = [...m.values()].sort((x, y) => x.time - y.time); if (rows.length > 1000) run('OTC', rows, cut); }
for (const f of fs.readdirSync(OANDA).filter(x => x.endsWith('.csv.gz'))) {
  const t = zlib.gunzipSync(fs.readFileSync(path.join(OANDA, f))).toString().split('\n'); let rows = [];
  for (let j = 1; j < t.length; j++) { const p = t[j].split(','); if (p.length >= 5) rows.push({ time: +p[0], open: +p[1], high: +p[2], low: +p[3], close: +p[4] }); }
  const from = rows[rows.length - 1].time - Number(DAYS) * 86400; rows = rows.filter(r => r.time >= from);
  run('REAL', rows, rows[0].time + (rows[rows.length - 1].time - rows[0].time) * 2 / 3);
}
const pct = o => o.w + o.l ? (100 * o.w / (o.w + o.l)).toFixed(1) : '–';
for (const mk of ['OTC', 'REAL']) {
  console.log(`\n===== ${mk} ===== продолжение движения: поиск % / проверка % (минут в зоне, входов в час на пару)`);
  for (const [key, o] of Object.entries(R[mk] || {}).sort()) { const h = HOURS[mk + key.slice(1, key.indexOf(' '))];
    console.log(key.padEnd(26), `${(o.ev / h).toFixed(2)}/ч`.padEnd(8), KS.map(k => o[k] ? `${k}м ${pct(o[k][0])}/${pct(o[k][1])}` : '').join('  '), `(n ${o.n})`); }
}
