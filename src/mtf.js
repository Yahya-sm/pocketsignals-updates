// 06.12.2026 (user prompt): «старший ТФ задаёт направление → младший ловит откат и разворот». A viewing tool, not an
// automatic trade: it shows pairs where the higher timeframe trends and M1 pulls back and turns with that trend.
// Higher TF (M15 / H1, closed candles only, every 60 s): EMA20 vs EMA50 + slope, gap between them in ATR, ADX and
// +DI/−DI → CALL / PUT / SKIP (flat or contradicting). M1 (every ~5 s, pairs with CALL/PUT only), per pair:
//   SEARCH_TREND     – waiting for an impulse on M1 in the higher TF's direction (ZigZag leg ≥ impulse × ATR M1)
//   WAIT_PULLBACK    – the pullback against the impulse has started; too deep (> retMax of the leg or past its start) or
//                      the price crossed the higher TF's EMA50 = scenario broken → back to SEARCH_TREND
//   READY_TO_TRIGGER – the pullback reached retMin; trigger = the live M1 candle turned with the trend AND broke the high
//                      (low) of the last two closed candles. Blocked: candle body > spike × mean body (anti-shot), the
//                      impulse extreme / nearest swing level closer than room × ATR (no room).
//   COOLDOWN         – after a signal the pair waits cool minutes.
// Score 0–10: trend on the higher TF 2, pullback in range 2, trigger 2 (= 6 base) + M1 EMA20 side 1 + MACD histogram
// turning 1 + Stochastic %K over %D from below 50 (above 50 for PUT) 1 + pullback touched the Bollinger middle 0.5 +
// Ichimoku (Tenkan/Kijun) on the higher TF 0.5. A signal needs score ≥ minScore.
// STRICTNESS 1–10 moves every threshold smoothly (params()).
const I = require('./indicators');
const { swings } = require('./stairs');

function params(strict) {
  const s = Math.min(10, Math.max(1, Math.round(Number(strict) || 5))), f = (a, b) => a + (b - a) * (s - 1) / 9;
  return { s, minScore: +f(5.5, 9).toFixed(1), htfAdx: Math.round(f(14, 30)), htfSep: +f(0, 0.6).toFixed(2), impulse: +f(1.2, 3).toFixed(1),
    retMin: +f(0.2, 0.38).toFixed(2), retMax: +f(0.85, 0.55).toFixed(2), spike: +f(3, 1.5).toFixed(1), room: +f(0.3, 1.5).toFixed(1), cool: Math.round(f(2, 15)), roomH: +f(0.25, 0.8).toFixed(2) };
}

const last = a => a[a.length - 1];
function htf(c, P) {
  if (!c || c.length < 60) return { dir: 0, why: 'мало свечей старшего ТФ' };
  const cl = c.map(x => x.close), e20 = I.ema(cl, 20), e50 = I.ema(cl, 50), ax = last(I.adx(c, 14)), atr = last(I.atr(c, 14)), L = c.length - 1;
  if (!ax || !atr || e50[L] == null) return { dir: 0, why: 'мало свечей старшего ТФ' };
  const dir = e20[L] > e50[L] && cl[L] > e50[L] ? 1 : e20[L] < e50[L] && cl[L] < e50[L] ? -1 : 0, adx = Math.round(ax.adx);
  if (!dir) return { dir: 0, adx, why: 'EMA20/EMA50 и цена не согласны — флет' };
  if ((e20[L] - e20[L - 3]) * dir <= 0) return { dir: 0, adx, why: 'EMA20 не наклонена по тренду' };
  const sep = Math.abs(e20[L] - e50[L]) / atr;
  if (sep < P.htfSep) return { dir: 0, adx, why: `EMA близко (${sep.toFixed(2)} ATR < ${P.htfSep}) — боковик` };
  if (ax.adx < P.htfAdx) return { dir: 0, adx, why: `ADX ${ax.adx.toFixed(1)} < ${P.htfAdx} — тренд слабый` };
  if (Math.sign(ax.pdi - ax.mdi) !== dir) return { dir: 0, adx, why: '+DI/−DI против EMA' };
  const w = n => c.slice(-n), hh = n => Math.max(...w(n).map(x => x.high)), ll = n => Math.min(...w(n).map(x => x.low));
  const tk = (hh(9) + ll(9)) / 2, kj = (hh(26) + ll(26)) / 2, ichi = dir > 0 ? cl[L] > kj && tk > kj : cl[L] < kj && tk < kj;
  return { dir, adx, ichi, ema50: e50[L], why: `${dir > 0 ? 'рост' : 'падение'}: EMA20 ${dir > 0 ? '>' : '<'} EMA50, ADX ${adx}` };
}

// 06.12.2026 (user: «при тренде на 15 минутах на 5 минутах нужен тренд, на 1 минуте вход»): middle TF M5 as a confirmation –
// on closed M5 candles EMA20 vs EMA50, the price on the same side of EMA20 and EMA20 sloping that way. Only the direction, no
// ADX / gap thresholds (those are the higher TF's job), so it does not filter twice.
function mid(c) {
  if (!c || c.length < 55) return { dir: 0, why: 'мало свечей M5' };
  const cl = c.map(x => x.close), e20 = I.ema(cl, 20), e50 = I.ema(cl, 50), L = c.length - 1;
  if (e50[L] == null) return { dir: 0, why: 'мало свечей M5' };
  const dir = e20[L] > e50[L] && cl[L] > e20[L] && e20[L] > e20[L - 2] ? 1 : e20[L] < e50[L] && cl[L] < e20[L] && e20[L] < e20[L - 2] ? -1 : 0;
  return { dir, why: dir ? (dir > 0 ? 'M5 вверх' : 'M5 вниз') : 'M5 без направления' };
}

// 07.12.2026 (user: «сигнал вниз, а он уже упёрся в поддержку – хода нет»): levels of a higher TF – swing highs / lows (k = 1)
// of the last 80 closed candles and the highest high / lowest low of the last 30, each with that TF's ATR(14).
function levels(c, tf) {
  if (!c || c.length < 20) return [];
  const atr = last(I.atr(c, 14)); if (!atr) return [];
  const from = c.length - 80, sw = swings(c, 1).filter(s => s.i >= from), w = c.slice(-30);
  return sw.map(s => ({ t: s.t, p: s.p, atr, tf })).concat([{ t: 'H', p: Math.max(...w.map(k => k.high)), atr, tf }, { t: 'L', p: Math.min(...w.map(k => k.low)), atr, tf }]);
}

// st = previous state of the pair; m1 = M1 candles with the live candle last; H = htf(); now = ms
function step(st, m1, H, P, now) {
  st = st || { state: 'SEARCH_TREND' };
  const reset = note => ({ state: 'SEARCH_TREND', dir: H.dir, note, coolUntil: st.coolUntil });
  if (!H.dir) return { state: 'SEARCH_TREND', dir: 0, note: 'старший ТФ: ' + H.why, coolUntil: st.coolUntil };
  if (st.coolUntil && now < st.coolUntil) return { ...st, state: 'COOLDOWN', note: `пауза после сигнала ещё ${Math.ceil((st.coolUntil - now) / 60000)} мин` };
  if (st.state === 'COOLDOWN') st = { state: 'SEARCH_TREND', coolUntil: st.coolUntil };
  if (!m1 || m1.length < 60) return reset('мало свечей M1');
  const d = H.dir, closed = m1.slice(0, -1), live = last(m1), atr = last(I.atr(closed, 14)); if (!atr) return reset('мало свечей M1');
  if (st.dir && st.dir !== d) st = { state: 'SEARCH_TREND' };
  // the higher TF's key level: the price must stay on the trend side of its EMA50
  if (H.ema50 != null && (live.close - H.ema50) * d < 0) return reset('цена за EMA50 старшего ТФ — сценарий сломан');
  // 06.12.2026 (user: «без ADX вертится на одном месте»): M1 must move too – ADX(14) of the closed M1 ≥ m1Adx (0 = off)
  if (P.m1Adx) { const ax = last(I.adx(closed, 14)); if (ax && ax.adx < P.m1Adx) return reset(`M1 ADX ${ax.adx.toFixed(1)} < ${P.m1Adx} — флет на M1`); }
  if (st.state === 'SEARCH_TREND') {
    const sw = swings(closed, 1.5), b = last(sw), a = sw[sw.length - 2];
    if (!a || !b || b.t !== (d > 0 ? 'H' : 'L') || closed.length - 1 - b.i > 30) return reset('ждём импульс M1 по тренду');
    const leg = Math.abs(b.p - a.p); if (leg < P.impulse * atr) return reset(`импульс ${(leg / atr).toFixed(1)} ATR < ${P.impulse}`);
    st = { state: 'WAIT_PULLBACK', dir: d, imp: { from: a.p, ext: b.p, t: closed[b.i].time } };
  }
  const imp = { ...st.imp }, after = m1.filter(k => k.time > imp.t);
  // the impulse went on (new extreme): it is longer, the pullback starts again from there
  const nx = d > 0 ? Math.max(imp.ext, ...after.map(k => k.high)) : Math.min(imp.ext, ...after.map(k => k.low));
  if (nx !== imp.ext) { const k = after.find(x => (d > 0 ? x.high : x.low) === nx); imp.ext = nx; imp.t = k ? k.time : imp.t; return { state: 'WAIT_PULLBACK', dir: d, imp, note: 'импульс продолжается' }; }
  const pb = after.length ? (d > 0 ? Math.min(...after.map(k => k.low)) : Math.max(...after.map(k => k.high))) : imp.ext;
  const leg = Math.abs(imp.ext - imp.from), ret = leg ? Math.abs(imp.ext - pb) / leg : 0;
  if (ret > P.retMax || (pb - imp.from) * d < 0) return reset(`откат ${Math.round(ret * 100)}% > ${Math.round(P.retMax * 100)}% — слишком глубокий`);
  if (ret < P.retMin) return { state: 'WAIT_PULLBACK', dir: d, imp, ret, note: `откат ${Math.round(ret * 100)}%, ждём ${Math.round(P.retMin * 100)}–${Math.round(P.retMax * 100)}%` };
  const base = { state: 'READY_TO_TRIGGER', dir: d, imp, ret, coolUntil: st.coolUntil };
  // trigger in real time: the live candle turned with the trend and broke the last two closed candles' extreme
  const prev2 = closed.slice(-2), brk = d > 0 ? Math.max(...prev2.map(k => k.high)) : Math.min(...prev2.map(k => k.low));
  const turned = (live.close - live.open) * d > 0, broke = (live.close - brk) * d > 0;
  if (!turned || !broke) return { ...base, note: `откат ${Math.round(ret * 100)}% — ждём разворот свечи и пробой ${d > 0 ? 'максимума' : 'минимума'} двух свечей` };
  const bodies = closed.slice(-30).map(k => Math.abs(k.close - k.open)), mb = bodies.reduce((s, x) => s + x, 0) / bodies.length || atr / 2;
  const body = Math.abs(live.close - live.open);
  if (body > P.spike * mb) return { ...base, note: `анти-выстрел: свеча ${(body / mb).toFixed(1)}× средней > ${P.spike}` };
  // room: the impulse extreme and swing levels in the trade's direction
  const lv = swings(closed, 1).filter(s => s.t === (d > 0 ? 'H' : 'L')).map(s => s.p).concat([imp.ext]).filter(p => (p - live.close) * d > 0);
  const near = lv.length ? Math.min(...lv.map(p => Math.abs(p - live.close))) / atr : 99;
  if (near < P.room) return { ...base, note: `нет запаса хода: уровень в ${near.toFixed(1)} ATR < ${P.room}` };
  // 07.12.2026: the higher TFs' levels in the trade's direction (resistance for CALL, support for PUT) – too close = no room
  for (const L of H.levels || []) { if (L.t !== (d > 0 ? 'H' : 'L')) continue; const dist = (L.p - live.close) * d;
    if (dist > -0.1 * L.atr && dist < P.roomH * L.atr) return { ...base, note: `упор в ${d > 0 ? 'сопротивление' : 'поддержку'} ${L.tf}: ${(dist / L.atr).toFixed(2)} ATR ${L.tf} < ${P.roomH}` }; }
  // score
  const cl = m1.map(k => k.close), L = m1.length - 1, e20 = I.ema(cl, 20), mh = I.macd(cl).hist, so = I.stoch(m1), bb = I.bollinger(cl);
  const parts = [['тренд старшего ТФ', 2], ['откат в норме', 2], ['разворот и пробой', 2]];
  if (e20[L] != null && (live.close - e20[L]) * d > 0) parts.push(['M1 за EMA20', 1]);
  if (mh[L] != null && mh[L - 1] != null && (mh[L] - mh[L - 1]) * d > 0) parts.push(['MACD поворачивает', 1]);
  if (so.k[L] != null && so.d[L] != null && (so.k[L] - so.d[L]) * d > 0 && (d > 0 ? so.k[L - 1] < 50 : so.k[L - 1] > 50)) parts.push(['стохастик', 1]);
  const mids = bb.slice(-12).filter(Boolean); if (mids.some(b => (d > 0 ? b.mid >= pb : b.mid <= pb))) parts.push(['откат до середины Боллинджера', 0.5]);
  if (H.ichi) parts.push(['Ишимоку старшего ТФ', 0.5]);
  const score = parts.reduce((s, p) => s + p[1], 0);
  if (score < P.minScore) return { ...base, score, note: `балл ${score} < ${P.minScore}` };
  return { state: 'COOLDOWN', dir: d, coolUntil: now + P.cool * 60000, note: 'сигнал', signal: { dir: d, price: live.close, score, parts: parts.map(p => p[0]) } };
}

module.exports = { params, htf, mid, levels, step };
