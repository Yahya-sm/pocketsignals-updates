// Screener (01.12.2026, user): a matrix of indicators × timeframes (M1 … D1) like the "Pocket Сигналы" phone app.
// Every cell is a score from −3 (strongly down) to +3 (strongly up) with a short reason in three languages.
// Voting by groups, so that indicators built from the same price do not count several times:
//   trend    = mean(MA block [MA10/20/50/100 averaged], MACD, Ichimoku)
//   momentum = mean(Stochastic, Williams %R)
//   volatility = Bollinger
//   total = w_trend × trend + w_mom × momentum + w_vol × volatility   (weights sum to 1, total −3 … +3)
// ZigZag is shown but never votes (only confirmed swings; its last leg would repaint).
// Risk: ATR(14) above scr_vol × its 50-candle average = "high volatility" → recommendation forced to WAIT.
// This is a screen of the current state, not a proven edge – it has to be backtested before it gives signals.
const I = require('./indicators');

const L = (ru, de, en) => ({ ru, de, en });
const TFS = [['M1', 1], ['M5', 5], ['M15', 15], ['M30', 30], ['H1', 60], ['H4', 240], ['D1', 1440]];
const ROWS = ['MA10', 'MA20', 'MA50', 'MA100', 'MACD', 'BBands', 'Ichimoku', 'Stochastic', 'Williams', 'ZigZag'];
const VOTING = ROWS.filter(r => r !== 'ZigZag');
const DEFAULTS = { w_trend: 0.5, w_mom: 0.3, w_vol: 0.2, vol: 2 };
const clamp3 = v => Math.max(-3, Math.min(3, Math.round(v)));
const up = d => (d > 0 ? L('вверх', 'aufwärts', 'up') : L('вниз', 'abwärts', 'down'));

function atrArr(c) { return I.atr(c, 14); }

function scoreMA(c, n, at) {
  const cl = c.map(z => z.close), m = I.sma(cl, n), i = c.length - 1;
  if (m[i] == null || m[i - 3] == null) return null;
  const side = Math.sign(cl[i] - m[i]), slope = Math.sign(m[i] - m[i - 3]), dist = at > 0 ? Math.abs(cl[i] - m[i]) / at : 0;
  if (!side) return { s: 0, why: L(`цена на MA${n}`, `Kurs an MA${n}`, `price at MA${n}`) };
  if (slope && slope !== side && dist < 0.3) return { s: 0, why: L(`цена у MA${n}, наклон против`, `Kurs an MA${n}, Neigung dagegen`, `price near MA${n}, slope against`) };
  const s = side * (1 + (slope === side ? 1 : 0) + (slope === side && dist >= 1 ? 1 : 0));
  return { s, why: L(`цена ${side > 0 ? 'выше' : 'ниже'} MA${n}${slope === side ? ', MA смотрит ' + up(side).ru : ''}${slope === side && dist >= 1 ? ', далеко (≥1 ATR)' : ''}`,
    `Kurs ${side > 0 ? 'über' : 'unter'} MA${n}${slope === side ? ', MA ' + up(side).de : ''}`, `price ${side > 0 ? 'above' : 'below'} MA${n}${slope === side ? ', MA pointing ' + up(side).en : ''}`) };
}

function scoreMACD(c) {
  const M = I.macd(c.map(z => z.close), 12, 26, 9), i = c.length - 1, l = M.line[i], g = M.signal[i], h = M.hist[i], h0 = M.hist[i - 1];
  if (l == null || g == null || h0 == null) return null;
  const a = Math.sign(h); if (!a) return { s: 0, why: L('MACD на сигнальной', 'MACD an der Signallinie', 'MACD on its signal line') };
  const cross = Math.sign(h0) !== a, zero = Math.sign(l) === a, grow = Math.abs(h) > Math.abs(h0);
  const s = a * (1 + (zero ? 1 : 0) + (grow ? 1 : 0));
  return { s, why: L(`MACD ${a > 0 ? 'выше' : 'ниже'} сигнальной${cross ? ' (только что пересёк)' : ''}${zero ? ', ' + (a > 0 ? 'выше' : 'ниже') + ' нуля' : ''}${grow ? ', гистограмма усиливается' : ''}`,
    `MACD ${a > 0 ? 'über' : 'unter'} Signal${cross ? ' (gerade gekreuzt)' : ''}`, `MACD ${a > 0 ? 'above' : 'below'} signal${cross ? ' (just crossed)' : ''}`) };
}

function scoreBB(c) {
  const cl = c.map(z => z.close), i = c.length - 1, n = 20;
  if (i < n + 5) return null;
  const band = j => { let s = 0, q = 0; for (let k = j - n + 1; k <= j; k++) { s += cl[k]; q += cl[k] * cl[k]; } const m = s / n, sd = Math.sqrt(Math.max(0, q / n - m * m)); return { m, u: m + 2 * sd, l: m - 2 * sd }; };
  const b = band(i), b5 = band(i - 5), w = b.u - b.l, w5 = b5.u - b5.l; if (!(w > 0)) return { s: 0, why: L('полосы сжаты в точку', 'Bänder flach', 'bands flat') };
  const pb = (cl[i] - b.l) / w, exp = w > w5 * 1.1;
  let s = pb > 1 ? 2 : pb > 0.8 ? 1 : pb < 0 ? -2 : pb < 0.2 ? -1 : 0; if (s && exp) s += Math.sign(s);
  const txt = pb > 1 ? L('закрытие выше верхней полосы', 'Schluss über dem oberen Band', 'close above the upper band') : pb < 0 ? L('закрытие ниже нижней полосы', 'Schluss unter dem unteren Band', 'close below the lower band')
    : pb > 0.8 ? L('у верхней полосы', 'am oberen Band', 'near the upper band') : pb < 0.2 ? L('у нижней полосы', 'am unteren Band', 'near the lower band') : L('в середине полос', 'Bandmitte', 'mid-band');
  return { s: clamp3(s), why: L(txt.ru + (s && exp ? ', полосы расширяются' : ''), txt.de + (s && exp ? ', Bänder weiten sich' : ''), txt.en + (s && exp ? ', bands widening' : '')) };
}

function scoreIchimoku(c) {
  const i = c.length - 1; if (i < 52 + 26) return null;
  const mid = (a, b) => { let h = -Infinity, l = Infinity; for (let k = a; k <= b; k++) { h = Math.max(h, c[k].high); l = Math.min(l, c[k].low); } return (h + l) / 2; };
  const tenkan = j => mid(j - 8, j), kijun = j => mid(j - 25, j);
  const j = i - 26, spanA = (tenkan(j) + kijun(j)) / 2, spanB = mid(j - 51, j), top = Math.max(spanA, spanB), bot = Math.min(spanA, spanB), px = c[i].close;
  const cloud = px > top ? 1 : px < bot ? -1 : 0, tk = Math.sign(tenkan(i) - kijun(i)), chikou = Math.sign(px - c[i - 26].close);
  const s = cloud + tk + chikou;
  return { s, why: L(`${cloud > 0 ? 'над облаком' : cloud < 0 ? 'под облаком' : 'в облаке'}, Тенкан ${tk > 0 ? 'выше' : tk < 0 ? 'ниже' : '='} Киджун, Чикоу ${chikou > 0 ? 'выше' : 'ниже'} цены 26 св. назад`,
    `${cloud > 0 ? 'über der Wolke' : cloud < 0 ? 'unter der Wolke' : 'in der Wolke'}, Tenkan ${tk > 0 ? '>' : tk < 0 ? '<' : '='} Kijun`, `${cloud > 0 ? 'above the cloud' : cloud < 0 ? 'below the cloud' : 'in the cloud'}, Tenkan ${tk > 0 ? '>' : tk < 0 ? '<' : '='} Kijun`) };
}

function scoreStoch(c) {
  const st = I.stoch(c, 14, 3, 3), i = c.length - 1, k1 = st.k[i], k0 = st.k[i - 1], d1 = st.d[i];
  if (k1 == null || k0 == null || d1 == null) return null;
  let s = 0, why;
  if (k0 < 20 && k1 >= 20) { s = 3; why = L('стохастик вышел из перепроданности', 'Stochastik verlässt überverkauft', 'stochastic leaves oversold'); }
  else if (k0 > 80 && k1 <= 80) { s = -3; why = L('стохастик вышел из перекупленности', 'Stochastik verlässt überkauft', 'stochastic leaves overbought'); }
  else if (k1 < 20) { s = k1 > d1 ? 2 : -1; why = L(`перепроданность${k1 > d1 ? ', %K повернул вверх' : ', ещё падает'}`, `überverkauft${k1 > d1 ? ', %K dreht hoch' : ''}`, `oversold${k1 > d1 ? ', %K turning up' : ''}`); }
  else if (k1 > 80) { s = k1 < d1 ? -2 : 1; why = L(`перекупленность${k1 < d1 ? ', %K повернул вниз' : ', ещё растёт'}`, `überkauft${k1 < d1 ? ', %K dreht runter' : ''}`, `overbought${k1 < d1 ? ', %K turning down' : ''}`); }
  else { s = k1 > d1 ? 1 : k1 < d1 ? -1 : 0; why = L(`%K ${k1 > d1 ? 'выше' : 'ниже'} %D (${Math.round(k1)})`, `%K ${k1 > d1 ? 'über' : 'unter'} %D`, `%K ${k1 > d1 ? 'above' : 'below'} %D`); }
  return { s, why };
}

function scoreWilliams(c) {
  const i = c.length - 1, n = 14; if (i < n + 1) return null;
  const wr = j => { let h = -Infinity, l = Infinity; for (let k = j - n + 1; k <= j; k++) { h = Math.max(h, c[k].high); l = Math.min(l, c[k].low); } return h > l ? -100 * (h - c[j].close) / (h - l) : -50; };
  const w1 = wr(i), w0 = wr(i - 1); let s, why;
  if (w0 < -80 && w1 >= -80) { s = 3; why = L('Williams вышел из перепроданности', 'Williams verlässt überverkauft', 'Williams leaves oversold'); }
  else if (w0 > -20 && w1 <= -20) { s = -3; why = L('Williams вышел из перекупленности', 'Williams verlässt überkauft', 'Williams leaves overbought'); }
  else if (w1 < -80) { s = w1 > w0 ? 2 : -1; why = L(`перепроданность (${Math.round(w1)})${w1 > w0 ? ', разворот вверх' : ''}`, `überverkauft (${Math.round(w1)})`, `oversold (${Math.round(w1)})`); }
  else if (w1 > -20) { s = w1 < w0 ? -2 : 1; why = L(`перекупленность (${Math.round(w1)})${w1 < w0 ? ', разворот вниз' : ''}`, `überkauft (${Math.round(w1)})`, `overbought (${Math.round(w1)})`); }
  else { const dl = w1 - w0; s = Math.abs(dl) < 5 ? 0 : Math.sign(dl); why = L(`Williams ${Math.round(w1)}${s ? (s > 0 ? ', растёт' : ', падает') : ''}`, `Williams ${Math.round(w1)}`, `Williams ${Math.round(w1)}`); }
  return { s, why };
}

// Confirmed swings only: a pivot is fixed once the price moved ≥ 2 ATR back from it. The running leg is ignored.
function scoreZigZag(c, at) {
  if (!(at > 0) || c.length < 30) return null;
  // dir 1 = looking for a high (tracking the max), −1 = looking for a low. A pivot is confirmed by a 2-ATR move back.
  const th = 2 * at, piv = []; let dir = 0, hi = c[0].high, lo = c[0].low;
  for (let i = 1; i < c.length; i++) {
    const h = c[i].high, l = c[i].low;
    if (dir === 0) { if (h > hi) hi = h; if (l < lo) lo = l; if (hi - l >= th) { piv.push({ t: 'H', p: hi }); dir = -1; lo = l; } else if (h - lo >= th) { piv.push({ t: 'L', p: lo }); dir = 1; hi = h; } }
    else if (dir === 1) { if (h > hi) hi = h; else if (hi - l >= th) { piv.push({ t: 'H', p: hi }); dir = -1; lo = l; } }
    else { if (l < lo) lo = l; else if (h - lo >= th) { piv.push({ t: 'L', p: lo }); dir = 1; hi = h; } }
  }
  const H = piv.filter(p => p.t === 'H').slice(-2), Lw = piv.filter(p => p.t === 'L').slice(-2), px = c[c.length - 1].close;
  if (H.length < 2 || Lw.length < 2) return { s: 0, why: L('мало подтверждённых вершин', 'zu wenige bestätigte Wendepunkte', 'too few confirmed swings') };
  const hh = Math.sign(H[1].p - H[0].p), hl = Math.sign(Lw[1].p - Lw[0].p), s = hh > 0 && hl > 0 ? 2 : hh < 0 && hl < 0 ? -2 : 0;
  const toH = (H[1].p - px) / at, toL = (px - Lw[1].p) / at, f = v => v.toFixed(1);
  return { s, why: L(`${s > 0 ? 'вершины и впадины растут' : s < 0 ? 'вершины и впадины снижаются' : 'структура смешанная'}; до вершины ${f(toH)} ATR, до впадины ${f(toL)} ATR`,
    `${s > 0 ? 'Hochs/Tiefs steigen' : s < 0 ? 'Hochs/Tiefs fallen' : 'gemischt'}`, `${s > 0 ? 'higher highs/lows' : s < 0 ? 'lower highs/lows' : 'mixed structure'}`) };
}

const recFor = v => v >= 1.5 ? { code: 'STRONG_BUY', txt: L('Активно покупать', 'Stark kaufen', 'Strong buy') }
  : v >= 0.5 ? { code: 'BUY', txt: L('Покупать', 'Kaufen', 'Buy') }
  : v > -0.5 ? { code: 'WAIT', txt: L('Подождать', 'Abwarten', 'Wait') }
  : v > -1.5 ? { code: 'SELL', txt: L('Продавать', 'Verkaufen', 'Sell') }
  : { code: 'STRONG_SELL', txt: L('Активно продавать', 'Stark verkaufen', 'Strong sell') };

// One timeframe: candles (oldest first, the newest may still be forming). Returns cells + vote + recommendation + reason.
function evalTf(c, opt = {}) {
  const o = { ...DEFAULTS, ...opt };
  if (!c || c.length < 30) return { cells: {}, total: null, rec: null, n: c ? c.length : 0 };
  const at = atrArr(c), a = at[c.length - 1];
  const cells = {
    MA10: scoreMA(c, 10, a), MA20: scoreMA(c, 20, a), MA50: scoreMA(c, 50, a), MA100: scoreMA(c, 100, a),
    MACD: scoreMACD(c), BBands: scoreBB(c), Ichimoku: scoreIchimoku(c), Stochastic: scoreStoch(c), Williams: scoreWilliams(c), ZigZag: scoreZigZag(c, a),
  };
  // 02.12.2026 (user): indicators can be switched off (opt.off) – still shown, but they do not vote.
  const off = new Set(Array.isArray(o.off) ? o.off : []), V = VOTING.filter(k => !off.has(k));
  const val = k => (cells[k] && !off.has(k) ? cells[k].s : null), mean = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
  const maBlock = mean(['MA10', 'MA20', 'MA50', 'MA100'].map(val));
  const trend = mean([maBlock, val('MACD'), val('Ichimoku')]), mom = mean([val('Stochastic'), val('Williams')]), vol = val('BBands');
  const parts = [[trend, o.w_trend], [mom, o.w_mom], [vol, o.w_vol]].filter(p => p[0] != null), ws = parts.reduce((x, p) => x + p[1], 0);
  const total = ws > 0 ? parts.reduce((x, p) => x + p[0] * p[1], 0) / ws : null;
  // share of indicators up vs down (weighted by score size) – for the market overview bar
  let u = 0, d = 0; for (const k of V) { const v = val(k); if (v > 0) u += v; else if (v < 0) d -= v; }
  // volatility block
  let sm = 0, k = 0; for (let j = Math.max(0, c.length - 51); j < c.length - 1; j++) if (at[j] > 0) { sm += at[j]; k++; }
  const hot = k > 10 && a > (Number(o.vol) || 2) * sm / k;
  let rec = total == null ? null : recFor(total);
  if (rec && hot) rec = { code: 'WAIT', txt: L('Подождать (высокая волатильность)', 'Abwarten (hohe Volatilität)', 'Wait (high volatility)'), hot: true };
  // reason: the strongest voting cells in the direction of the result
  let why = null;
  if (total != null) { const dir = Math.sign(total); const top = V.filter(k => cells[k] && Math.sign(cells[k].s) === dir && dir).sort((x, y) => Math.abs(cells[y].s) - Math.abs(cells[x].s)).slice(0, 3);
    why = top.length ? L(top.map(k => k + ': ' + cells[k].why.ru).join(' + '), top.map(k => k + ': ' + cells[k].why.de).join(' + '), top.map(k => k + ': ' + cells[k].why.en).join(' + '))
      : L('сигналы индикаторов расходятся', 'Indikatoren uneinig', 'indicators disagree'); }
  return { cells, total: total == null ? null : Math.round(total * 100) / 100, trend, mom, vol, rec, why, up: u, down: d, hot, n: c.length };
}

// MA score only (for the n_scrma strategy): -3 ... +3 or null when there are too few candles.
function maScore(c, n) { if (!c || c.length < n + 5) return null; const a = atrArr(c); const r = scoreMA(c, n, a[c.length - 1]); return r ? r.s : null; }

module.exports = { TFS, ROWS, VOTING, DEFAULTS, evalTf, maScore };
