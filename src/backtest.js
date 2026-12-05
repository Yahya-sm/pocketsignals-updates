// Backtest core (05.12.2026: moved out of engine.js so the PC can run it in a worker thread – the scan keeps going).
// Input: job = { mode: 'lab' | 'generic' | 'screener', id, opt: { days, payout, expiry }, settings, mem: [[symbol, candles]],
// dataDir: recorded quotes (data/otc/*.csv) or null }. Output: the same report as before
// { ok, id, pairs, candles, payout, is: {w, n, ci}, oos: {w, n, ci}, at }.
const fs = require('fs');
const path = require('path');
const strategies = require('./strategies');
const I = require('./indicators');
const LAB = require('./lab');
const SCR = require('./screener');

// Recorded quotes (PC) merged with the loaded candles; newest opt.days days.
function loadSeries(job) {
  const series = new Map();
  for (const [sym, c] of job.mem || []) series.set(sym, c.slice());
  if (!job.dataDir) return series;
  try {
    const files = fs.readdirSync(job.dataDir).filter(f => /^\d{4}-\d\d-\d\d\.csv$/.test(f)).sort().slice(-Number(job.opt.days || 14));
    const rec = new Map();
    for (const f of files) for (const line of fs.readFileSync(path.join(job.dataDir, f), 'utf8').split('\n')) {
      const [sym, time, o, h, l, c] = line.split(','); if (!sym || !c) continue;
      (rec.get(sym) || rec.set(sym, new Map()).get(sym)).set(Number(time), { time: Number(time), open: +o, high: +h, low: +l, close: +c });
    }
    for (const [sym, m] of rec) { const old = series.get(sym) || []; for (const k of old) m.set(k.time, k); series.set(sym, [...m.values()].sort((a, b) => a.time - b.time)); }
  } catch {}
  return series;
}

// Old strategies (pin bar + Stochastic …) through strategies.evaluate with the user's settings: decision on the last 300
// closed M1 candles (+ M15/M5 built from them), entry at the next open, exit at the close of the candle where the expiry
// ends; first 70 % in-sample, rest out-of-sample.
function genericTrades(c, id, sym, opt, settings) {
  const st = { ...settings, strat_tfs: { ...settings.strat_tfs, [id]: ['M1'] }, chaos_skip: settings.chaos_skip };
  const cut = Math.floor(c.length * 0.7), out = [], otc = /_otc$/i.test(sym);
  let next = 0;
  for (let i = 300; i < c.length - 16; i++) {
    if (i < next) continue;
    const w = c.slice(i - 299, i + 1);
    let r; try { r = strategies.evaluate({ M1: w, ctx: { M15: I.resample(w, 15), M5: I.resample(w, 5), M1: w }, otc, asset: sym }, [id], st)[0]; } catch { r = null; }
    if (!r) continue;
    const expC = Math.max(1, Math.round((Number(opt.expiry) || r.expiry || 60) / 60)); if (i + expC >= c.length) break;
    const m = (c[i + expC].close - c[i + 1].open) * (r.dir > 0 ? 1 : -1);
    out.push({ res: m > 0 ? 'WIN' : m < 0 ? 'LOSS' : 'DRAW', oos: i >= cut });
    next = i + 1 + 2;
  }
  return out;
}

// 05.12.2026 (user): backtest of the screener's signals with the user's screener settings – timeframe (scr_tf), skew
// threshold (scr_thr), ADX from–to with +DI/−DI on the same side (scr_adx / scr_adx_max), switched-off indicators
// (scr_off), weights. Signal = the first candle of that timeframe on which the pair reaches the skew (as the live «fresh»
// event and the auto-switch). Entry at the open of the next M1 candle, exit at the M1 close when the expiry (default 60 s)
// ends. Windows of 160 candles as live (the screener uses ≤ 220).
function screenerTrades(m1, sym, opt, settings) {
  const s = settings || {}, tf = s.scr_tf || 'M1', tfm = (SCR.TFS.find(t => t[0] === tf) || SCR.TFS[0])[1];
  if (tfm > 60) return []; // H4/D1: too few candles in the recording
  const o = { w_trend: s.scr_w_trend, w_mom: s.scr_w_mom, w_vol: s.scr_w_vol, vol: s.scr_vol };
  Object.keys(o).forEach(k => { if (o[k] == null || o[k] === '') delete o[k]; else o[k] = Number(o[k]); });
  o.off = Array.isArray(s.scr_off) ? s.scr_off : [];
  const thr = Math.min(100, Math.max(50, Number(s.scr_thr) || 90)), adxMin = Number(s.scr_adx) || 0, adxMax = Number(s.scr_adx_max) || 0;
  const c = tfm === 1 ? m1 : I.resample(m1, tfm), W = 160, cut = c.length ? c[0].time + (c[c.length - 1].time - c[0].time) * 0.7 : 0;
  const byT = new Map(m1.map((k, i) => [k.time, i])), expC = Math.max(1, Math.round((Number(opt.expiry) || 60) / 60));
  const out = []; let prev = 0;
  for (let i = W; i < c.length; i++) {
    if (c[i].time - c[i - W].time !== W * tfm * 60) { prev = 0; continue; } // gap in the window
    const w = c.slice(i - W + 1, i + 1), r = SCR.evalTf(w, o), n = (r.up || 0) + (r.down || 0);
    let dir = 0;
    if (n) { const pct = 100 * r.up / n; dir = pct >= thr ? 1 : pct <= 100 - thr ? -1 : 0; }
    if (dir && (adxMin || adxMax)) { const ax = I.adx(w, 14), av = ax[ax.length - 1];
      if (!av || av.adx < adxMin || (adxMax && av.adx > adxMax) || Math.sign(av.pdi - av.mdi) !== dir) dir = 0; }
    const fresh = dir && dir !== prev; prev = dir; if (!fresh) continue;
    const tEnd = c[i].time + tfm * 60, j0 = byT.get(tEnd); if (j0 == null) continue; // entry = first M1 after the TF candle closed
    const j1 = j0 + expC - 1; if (j1 >= m1.length || m1[j1].time !== tEnd + (expC - 1) * 60) continue;
    const mv = (m1[j1].close - m1[j0].open) * dir;
    out.push({ res: mv > 0 ? 'WIN' : mv < 0 ? 'LOSS' : 'DRAW', oos: c[i].time >= cut });
  }
  return out;
}

function run(job) {
  const { mode, id, opt = {}, settings = {} } = job;
  const series = loadSeries(job);
  const want = mode === 'lab' ? LAB.BY_ID[id].asset_type === 'OTC' : null;
  const agg = { is: [], oos: [] }; let pairs = 0, candles = 0;
  for (const [sym, c] of series) {
    if ((want !== null && /_otc$/i.test(sym) !== want) || c.length < 260) continue;
    pairs++; candles += c.length;
    let trades;
    if (mode === 'screener') trades = screenerTrades(c.slice(-20000), sym, opt, settings);
    else if (mode === 'generic') trades = genericTrades(c.slice(-20000), id, sym, opt, settings);
    else trades = LAB.backtest(c.slice(-20000), id, { payout: (Number(opt.payout) || 80) / 100, expirySec: Number(opt.expiry) || undefined }).trades;
    for (const t of trades) (t.oos ? agg.oos : agg.is).push(t);
  }
  const sum = list => { const w = list.filter(x => x.res === 'WIN').length, n = list.filter(x => x.res !== 'DRAW').length; return { w, n, ci: LAB.wilson(w, n) }; };
  const extra = mode === 'screener' ? { scr: { tf: settings.scr_tf || 'M1', thr: Number(settings.scr_thr) || 90, adx: Number(settings.scr_adx) || 0, adxMax: Number(settings.scr_adx_max) || 0, exp: Number(opt.expiry) || 60 } } : {};
  return { ok: true, id, pairs, candles, payout: Number(opt.payout) || 80, is: sum(agg.is), oos: sum(agg.oos), at: Date.now(), ...extra };
}

module.exports = { run, loadSeries, screenerTrades };
