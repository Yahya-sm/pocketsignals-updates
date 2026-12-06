// 05.12.2026 (user): find markets that go up (or down) like a staircase – higher highs and higher lows one after another –
// to wait for a pullback and enter with the trend. This only describes the structure; it is not a signal.
// Swings: ZigZag on high/low with a reversal of at least k × the mean candle range of the last 50 candles.
// Staircase up: the last n+1 swing highs rise one after another AND the last n+1 swing lows rise (mirror for down).
// Where the price is now:
//   last swing = high (up) → pulling back: retrace = (high − price) / (high − the low before it);
//     < 25 % "у вершины", 25–62 % "откат", 62–100 % "глубокий откат"; below the last low = staircase broken (not listed).
//   last swing = low (up) → a new step is rising: "импульс", progress against the previous step.
function swings(c, k) {
  const n = c.length; if (n < 30) return [];
  const w = c.slice(-50), avg = w.reduce((s, x) => s + x.high - x.low, 0) / w.length, th = k * avg; if (!(th > 0)) return [];
  const out = []; let dir = 0, ext = c[0].high, exi = 0, ext2 = c[0].low, exi2 = 0;
  for (let i = 1; i < n; i++) {
    const x = c[i];
    if (dir >= 0) { if (x.high > ext) { ext = x.high; exi = i; } }
    if (dir <= 0) { if (x.low < ext2) { ext2 = x.low; exi2 = i; } }
    if (dir === 0) {
      if (ext - x.low >= th && exi < i) { out.push({ t: 'H', p: ext, i: exi }); dir = -1; ext2 = x.low; exi2 = i; }
      else if (x.high - ext2 >= th && exi2 < i) { out.push({ t: 'L', p: ext2, i: exi2 }); dir = 1; ext = x.high; exi = i; }
    } else if (dir > 0 && ext - x.low >= th) { out.push({ t: 'H', p: ext, i: exi }); dir = -1; ext2 = x.low; exi2 = i; }
    else if (dir < 0 && x.high - ext2 >= th) { out.push({ t: 'L', p: ext2, i: exi2 }); dir = 1; ext = x.high; exi = i; }
  }
  return out;
}

// 06.12.2026 (user: «иногда выдаёт лесенки, которые на лесенки не похожи») – shape checks on top of the rising swings:
//   ret   – no pullback inside the staircase deeper than ret % of the step before it (default 80; 100 = off),
//   even  – the smallest step is at least even % of the average step (no single spike + tiny steps; default 30; 0 = off),
//   r2    – straightness: R² of the closes from the first step to now against a straight line, in % (default 50; 0 = off),
//   fresh – the newest swing is not older than 2 × the average distance between swings (an old, finished staircase is dropped).
// q = straightness in % for the list.
function shapeOk(c, sw, dir, steps, o) {
  const ret = o.ret == null ? 80 : +o.ret, even = o.even == null ? 30 : +o.even, r2min = o.r2 == null ? 50 : +o.r2;
  const tops = sw.filter(s => s.t === (dir > 0 ? 'H' : 'L')).slice(-(steps + 1));
  const adv = []; for (let j = 1; j < tops.length; j++) adv.push(Math.abs(tops[j].p - tops[j - 1].p));
  const mean = adv.reduce((a, b) => a + b, 0) / (adv.length || 1);
  if (even > 0 && mean > 0 && Math.min(...adv) < mean * even / 100) return null;
  const startI = sw.indexOf(tops[0]) - 1, seg = sw.slice(Math.max(0, startI));
  if (ret < 100) for (let j = 2; j < seg.length; j++) { // leg j-1 = move with the trend, leg j = the pullback after it
    const a = seg[j - 2], b = seg[j - 1], x = seg[j]; if ((dir > 0 && b.t !== 'H') || (dir < 0 && b.t !== 'L')) continue;
    const up = Math.abs(b.p - a.p), back = Math.abs(b.p - x.p); if (up > 0 && back > up * ret / 100) return null;
  }
  const i0 = seg[0].i, n = c.length - i0; if (n < 5) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
  for (let j = 0; j < n; j++) { const y = c[i0 + j].close; sx += j; sy += y; sxx += j * j; sxy += j * y; syy += y * y; }
  const cov = sxy - sx * sy / n, vx = sxx - sx * sx / n, vy = syy - sy * sy / n;
  const r2 = vx > 0 && vy > 0 ? cov * cov / (vx * vy) : 0;
  if (Math.sign(cov) !== dir || 100 * r2 < r2min) return null;
  const gap = (sw[sw.length - 1].i - seg[0].i) / Math.max(1, seg.length - 1);
  if (c.length - 1 - sw[sw.length - 1].i > 2 * gap + 3) return null;
  return { q: Math.round(100 * r2) };
}

function stairs(c, o = {}) {
  const need = Math.max(1, o.n || 2), k = o.k || 2;
  const sw = swings(c, k); if (sw.length < 2 * need + 2) return null;
  const H = sw.filter(s => s.t === 'H'), L = sw.filter(s => s.t === 'L');
  const run = (a, up) => { let r = 0; for (let j = a.length - 1; j > 0; j--) { if (up ? a[j].p > a[j - 1].p : a[j].p < a[j - 1].p) r++; else break; } return r; };
  const upN = Math.min(run(H, true), run(L, true)), dnN = Math.min(run(H, false), run(L, false));
  const dir = upN >= need ? 1 : dnN >= need ? -1 : 0; if (!dir) return null;
  const steps = dir > 0 ? upN : dnN, px = c[c.length - 1].close, last = sw[sw.length - 1], prev = sw[sw.length - 2];
  const leg = Math.abs(last.p - prev.p); if (!(leg > 0)) return null;
  let phase, pct;
  if ((dir > 0 && last.t === 'H') || (dir < 0 && last.t === 'L')) { // pulling back from the newest extreme
    pct = Math.round(100 * (dir > 0 ? last.p - px : px - last.p) / leg);
    if (pct > 100) return null; // went past the step before: staircase broken
    phase = pct < 25 ? 'TOP' : pct <= 62 ? 'PULL' : 'DEEP';
  } else { // a new step under way from the newest swing low (up) / high (down)
    pct = Math.round(100 * (dir > 0 ? px - last.p : last.p - px) / leg);
    if (pct < 0) return null; // already below the last low (up) – broken
    phase = 'IMPULSE';
  }
  const shp = shapeOk(c, sw, dir, steps, o); if (!shp) return null;
  const first = (dir > 0 ? L : H)[(dir > 0 ? L : H).length - 1 - steps];
  return { dir, steps, phase, pct, q: shp.q, since: first ? c[first.i].time : null, last: c[last.i].time, lastP: last.p };
}

module.exports = { swings, stairs };
