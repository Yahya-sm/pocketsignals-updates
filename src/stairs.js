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
  const first = (dir > 0 ? L : H)[(dir > 0 ? L : H).length - 1 - steps];
  return { dir, steps, phase, pct, since: first ? c[first.i].time : null, last: c[last.i].time, lastP: last.p };
}

module.exports = { swings, stairs };
