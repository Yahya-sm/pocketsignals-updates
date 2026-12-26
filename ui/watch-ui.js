// 26.12.2026 (user): «Наблюдение» – a sonar list of all pairs (growth / fall, state of the move) and a grid of 2 / 4 / 6 live charts.
// A tap on a chart enlarges it, the others shrink into a side column (no reload); a tap on a small one swaps them.
// Data: engine action «watch» (rows of the sonar + candles of the shown pairs at the chosen timeframe).
(function () {
  'use strict';
  const L = () => (typeof LANG !== 'undefined' ? LANG : 'ru');
  const T = (r, d, e) => L() === 'de' ? d : L() === 'en' ? e : r;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cfg = { n: window.innerWidth < 700 ? 2 : 4, tf: 1, pin: [], ind: ['ema'], sonar: true, snd: false, lv: true, hx: 0, zm: 1 }; // narrow window: 2 big charts by default
  try { Object.assign(cfg, JSON.parse(localStorage.getItem('psObs') || '{}')); } catch {}
  const save = () => { try { localStorage.setItem('psObs', JSON.stringify(cfg)); } catch {} };
  let rows = [], series = {}, shown = [], big = null, picked = [], menuOpen = false, busy = false, lastHtml = '', popSym = null, restAll = false, miniOpen = [];
  const TFS = [1, 3, 5, 15];
  const INDS = [['ema', 'EMA 20', 'ov'], ['sma', 'SMA 50', 'ov'], ['bb', 'Bollinger 20', 'ov'], ['st', 'Supertrend', 'ov'], ['rsi', 'RSI 14', 'pn'], ['macd', 'MACD', 'pn'], ['stoch', 'Stochastic', 'pn'], ['cci', 'CCI 20', 'pn'], ['atr', 'ATR 14', 'pn']];
  const STATE = { confirmed: ['Подтверждено', 'Bestätigt', 'Confirmed', 4], running: ['Идёт', 'Läuft', 'Running', 5], pullback: ['Откат', 'Rücksetzer', 'Pullback', 3], heating: ['Разгон', 'Anlauf', 'Heating', 2.5], fading: ['Затухает', 'Lässt nach', 'Fading', 2], broken: ['Сломано', 'Gebrochen', 'Broken', 1], idle: ['—', '—', '—', 0] };
  const stLabel = s => { const x = STATE[s] || STATE.idle; return T(x[0], x[1], x[2]); };
  const stW = s => (STATE[s] || STATE.idle)[3];
  const fmt = p => p >= 100 ? p.toFixed(3) : p >= 10 ? p.toFixed(4) : p.toFixed(5);
  const sgn = v => (v > 0 ? '+' : '') + v.toFixed(2) + '%';

  // ---------- indicators (plain candle maths, no volume) ----------
  const sma = (a, n) => a.map((_, i) => i < n - 1 ? null : a.slice(i - n + 1, i + 1).reduce((x, y) => x + y, 0) / n);
  function ema(a, n) { const k = 2 / (n + 1); let e = null; return a.map((v, i) => { if (i < n - 1) return null; e = e === null ? a.slice(0, n).reduce((x, y) => x + y, 0) / n : v * k + e * (1 - k); return e; }); }
  function rsi(c, n) { const o = c.map(() => null); if (c.length <= n) return o; let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; } g /= n; l /= n; o[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
    for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
  function macd(c) { const a = ema(c, 12), b = ema(c, 26), m = c.map((_, i) => a[i] != null && b[i] != null ? a[i] - b[i] : null), f = m.findIndex(x => x != null), sg = c.map(() => null);
    if (f >= 0) ema(m.slice(f), 9).forEach((v, i) => { sg[f + i] = v; }); return { m, s: sg, h: m.map((v, i) => v != null && sg[i] != null ? v - sg[i] : null) }; }
  function bb(c, n) { const m = sma(c, n); return { m, u: m.map((v, i) => v == null ? null : v + 2 * Math.sqrt(c.slice(i - n + 1, i + 1).reduce((x, y) => x + (y - v) * (y - v), 0) / n)), l: m.map((v, i) => v == null ? null : v - 2 * Math.sqrt(c.slice(i - n + 1, i + 1).reduce((x, y) => x + (y - v) * (y - v), 0) / n)) }; }
  function stoch(q, n) { const k = q.map((_, i) => { if (i < n - 1) return null; const w = q.slice(i - n + 1, i + 1), hh = Math.max(...w.map(x => x[2])), ll = Math.min(...w.map(x => x[3])); return hh === ll ? 50 : 100 * (q[i][4] - ll) / (hh - ll); });
    return { k, d: k.map((_, i) => i < n + 1 || k.slice(i - 2, i + 1).some(x => x == null) ? null : (k[i] + k[i - 1] + k[i - 2]) / 3) }; }
  function cci(q, n) { const tp = q.map(x => (x[2] + x[3] + x[4]) / 3), m = sma(tp, n); return tp.map((v, i) => { if (m[i] == null) return null; const md = tp.slice(i - n + 1, i + 1).reduce((x, y) => x + Math.abs(y - m[i]), 0) / n; return md ? (v - m[i]) / (0.015 * md) : 0; }); }
  function atrArr(q, n) { const tr = q.map((x, i) => i ? Math.max(x[2] - x[3], Math.abs(x[2] - q[i - 1][4]), Math.abs(x[3] - q[i - 1][4])) : x[2] - x[3]), o = q.map(() => null); if (q.length <= n) return o; let a = tr.slice(1, n + 1).reduce((x, y) => x + y, 0) / n; o[n] = a; for (let i = n + 1; i < q.length; i++) { a = (a * (n - 1) + tr[i]) / n; o[i] = a; } return o; }
  function supertrend(q, n, mult) { const a = atrArr(q, n), line = q.map(() => null), dir = q.map(() => 0); let fu = 0, fl = 0, d = 1;
    for (let i = 0; i < q.length; i++) { if (a[i] == null) continue; const hl = (q[i][2] + q[i][3]) / 2, bu = hl + mult * a[i], bl = hl - mult * a[i];
      if (!fu) { fu = bu; fl = bl; } else { fu = (bu < fu || q[i - 1][4] > fu) ? bu : fu; fl = (bl > fl || q[i - 1][4] < fl) ? bl : fl; }
      if (d === 1 && q[i][4] < fl) d = -1; else if (d === -1 && q[i][4] > fu) d = 1; line[i] = d === 1 ? fl : fu; dir[i] = d; } return { line, dir }; }

  // ---------- chart ----------
  const polyline = (v, x, y, col, dash) => { let s = '', p = []; v.forEach((a, i) => { if (a == null) { if (p.length > 1) s += `<polyline points="${p.join(' ')}" fill="none" stroke="${col}" stroke-width="1.2"${dash ? ' stroke-dasharray="3 2"' : ''}/>`; p = []; } else p.push(`${x(i).toFixed(1)},${y(a).toFixed(1)}`); }); if (p.length > 1) s += `<polyline points="${p.join(' ')}" fill="none" stroke="${col}" stroke-width="1.2"${dash ? ' stroke-dasharray="3 2"' : ''}/>`; return s; };
  function chart(q, o) {
    const W = Math.round(o.W || 300), N = o.cnt, HX = o.hx || 0, all = q, vis = q.slice(-N), n = vis.length, off = all.length - n; if (n < 3) return { svg: '', scale: [] };
    const panels = o.ind.filter(k => INDS.find(x => x[0] === k && x[2] === 'pn')).slice(0, o.maxPn), ov = o.ind.filter(k => INDS.find(x => x[0] === k && x[2] === 'ov'));
    const HP = 34, Hm = Math.max(90, Math.min(1000, Math.round(o.h) + HX)), H = Hm + panels.length * (HP + 4), P = 6, SL = Math.max(n, N), cw = (W - 4) / SL; // fixed slot width: few candles are NOT stretched, they sit at the right edge
    let lo = Infinity, hi = -Infinity; for (const x of vis) { lo = Math.min(lo, x[3]); hi = Math.max(hi, x[2]); } let sp = hi - lo || hi * 1e-4 || 1; const LV = []; // leg levels (start / extreme / break) from the sonar row – only when they are close to the visible range
    if (o.lv) for (const [v, k] of [[o.lv.start, 'st'], [o.lv.ext, 'ex'], [o.lv.brk, 'br']]) if (v > 0 && v > lo - sp * 0.6 && v < hi + sp * 0.6) LV.push([v, k]);
    for (const [v] of LV) { lo = Math.min(lo, v); hi = Math.max(hi, v); } sp = hi - lo || sp; lo -= sp * 0.05; hi += sp * 0.05;
    const y = v => P + (hi - v) / (hi - lo) * (Hm - 2 * P), X = i => 2 + (SL - n + i) * cw + cw / 2, cl = all.map(x => x[4]);
    let s = ''; for (let g = 1; g < 5; g++) s += `<line x1="0" x2="${W}" y1="${(Hm / 5 * g).toFixed(1)}" y2="${(Hm / 5 * g).toFixed(1)}" stroke="rgba(127,127,127,.14)"/>`;
    vis.forEach((x, i) => { const up = x[4] >= x[1], col = up ? '#26c281' : '#ef5361', t = y(Math.max(x[1], x[4])), bh = Math.max(1, y(Math.min(x[1], x[4])) - t);
      const bw = Math.max(1, Math.round(cw * 0.7)), bx = Math.round(X(i) - bw / 2), wx = bx + bw / 2; // whole pixels: sharp candles at any size
      s += `<g shape-rendering="crispEdges"><line x1="${wx}" x2="${wx}" y1="${Math.round(y(x[2]))}" y2="${Math.round(y(x[3]))}" stroke="${col}"/><rect x="${bx}" y="${Math.round(t)}" width="${bw}" height="${Math.max(1, Math.round(bh))}" fill="${col}"/></g>`; });
    const sl = a => a.slice(off), xi = i => X(i);
    if (ov.includes('ema')) s += polyline(sl(ema(cl, 20)), xi, y, '#4f9bff');
    if (ov.includes('sma')) s += polyline(sl(sma(cl, 50)), xi, y, '#f0b429');
    if (ov.includes('bb')) { const B = bb(cl, 20); s += polyline(sl(B.u), xi, y, '#9aa6b8', 1) + polyline(sl(B.l), xi, y, '#9aa6b8', 1) + polyline(sl(B.m), xi, y, '#6b7685'); }
    if (ov.includes('st')) { const S = supertrend(all, 10, 3), ln = sl(S.line), dr = sl(S.dir); s += polyline(ln.map((v, i) => dr[i] === 1 ? v : null), xi, y, '#26c281') + polyline(ln.map((v, i) => dr[i] === -1 ? v : null), xi, y, '#ef5361'); }
    for (const [v, k] of LV) { const yy = y(v).toFixed(1), col = k === 'br' ? '#f0b429' : k === 'ex' ? (o.lv.dir === 'up' ? '#3ddc97' : '#ff6b7a') : '#8a94a6', lab = k === 'br' ? 'слом' : k === 'ex' ? (o.lv.dir === 'up' ? 'макс' : 'мин') : 'старт';
      s += `<line x1="0" x2="${W}" y1="${yy}" y2="${yy}" stroke="${col}" stroke-width="1" stroke-dasharray="${k === 'st' ? '1 4' : '5 3'}" opacity=".85"/><text x="3" y="${(+yy - 2).toFixed(1)}" font-size="10" font-weight="600" fill="${col}">${lab}</text>`; }
    const lc = vis[n - 1][4], lcol = lc >= vis[n - 1][1] ? '#26c281' : '#ef5361';
    s += `<line x1="0" x2="${W}" y1="${y(lc).toFixed(1)}" y2="${y(lc).toFixed(1)}" stroke="${lcol}" stroke-dasharray="2 3"/>`;
    if (o.sig) { const up = o.sig === 'up', ay = up ? y(vis[n - 1][3]) + 4 : y(vis[n - 1][2]) - 4, ac = up ? '#3ddc97' : '#ff6b7a', lx = X(n - 1); s += `<path d="M${lx.toFixed(1)} ${ay.toFixed(1)} l-6 ${up ? 9 : -9} h12 z" fill="${ac}"/>`; }
    panels.forEach((k, pi) => { const y0 = Hm + 4 + pi * (HP + 4); const pr = (a, mn, mx, col, ln) => polyline(sl(a), xi, v => y0 + 3 + (mx - Math.max(mn, Math.min(mx, v))) / (mx - mn) * (HP - 6), col, ln);
      s += `<rect x="0" y="${y0}" width="${W}" height="${HP}" fill="rgba(127,127,127,.07)"/>`;
      if (k === 'rsi') s += `<line x1="0" x2="${W}" y1="${y0 + 3 + 0.3 * (HP - 6)}" y2="${y0 + 3 + 0.3 * (HP - 6)}" stroke="rgba(127,127,127,.3)" stroke-dasharray="2 3"/><line x1="0" x2="${W}" y1="${y0 + 3 + 0.7 * (HP - 6)}" y2="${y0 + 3 + 0.7 * (HP - 6)}" stroke="rgba(127,127,127,.3)" stroke-dasharray="2 3"/>` + pr(rsi(cl, 14), 0, 100, '#b388ff');
      else if (k === 'macd') { const M = macd(cl), hv = sl(M.h).filter(v => v != null), mx = Math.max(1e-12, ...sl(M.m).filter(v => v != null).map(Math.abs), ...hv.map(Math.abs)); const yy = v => y0 + HP / 2 - v / mx * (HP / 2 - 3);
        sl(M.h).forEach((v, i) => { if (v != null) s += `<rect x="${(X(i) - cw * 0.3).toFixed(1)}" y="${Math.min(yy(v), y0 + HP / 2).toFixed(1)}" width="${(cw * 0.6).toFixed(1)}" height="${Math.max(0.6, Math.abs(yy(v) - (y0 + HP / 2))).toFixed(1)}" fill="${v >= 0 ? '#26c281' : '#ef5361'}" opacity=".7"/>`; });
        s += polyline(sl(M.m), xi, yy, '#4f9bff') + polyline(sl(M.s), xi, yy, '#f0b429'); }
      else if (k === 'stoch') { const S = stoch(all, 14); s += pr(S.k, 0, 100, '#4f9bff') + pr(S.d, 0, 100, '#f0b429'); }
      else if (k === 'cci') s += pr(cci(all, 20), -200, 200, '#b388ff');
      else if (k === 'atr') { const A = sl(atrArr(all, 14)), v = A.filter(z => z != null), mn = Math.min(...v), mx = Math.max(...v); s += v.length ? pr(A, mn, mx === mn ? mn + 1e-9 : mx, '#f0b429') : ''; } });
    const meta = { hi, lo, Hm, P }; const scale = []; for (let g = 0; g <= 4; g++) scale.push(fmt(hi - (hi - lo) * g / 4));
    const pLab = panels.map(k => (INDS.find(x => x[0] === k) || [])[1]).join(' · ');
    return { svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">${s}</svg>`, scale, last: lc, pLab, meta };
  }

  // ---------- state of the grid ----------
  function sigOf(r) { return r && r.dir && ['confirmed', 'running', 'pullback'].includes(r.state) ? r.dir : ''; }
  function pickShown() {
    const n = cfg.n, by = {}; rows.forEach(r => { by[r.symbol] = r; });
    const want = [...picked, ...cfg.pin].filter((s, i, a) => by[s] && a.indexOf(s) === i).slice(0, n);
    const cand = rows.filter(r => !want.includes(r.symbol)).sort((a, b) => stW(b.state) - stW(a.state) || b.pings - a.pings || b.size - a.size || b.atr - a.atr);
    let out = want.slice(); // the pairs the user picked / pinned come first, so a full grid can no longer cut a tapped pair off
    for (const s of shown) if (!out.includes(s) && by[s] && stW(by[s].state) >= 2 && out.length < n) out.push(s);
    out = out.slice(0, n);
    for (const r of cand) { if (out.includes(r.symbol)) continue; if (out.length >= n) { // replace the weakest unpinned chart when a clearly stronger pair appears
        let wi = -1, ww = 99; out.forEach((s, i) => { if (want.includes(s)) return; const w = stW(by[s].state); if (w < ww) { ww = w; wi = i; } });
        if (wi >= 0 && stW(r.state) >= 4 && ww <= 1) out[wi] = r.symbol; continue; }
      out.push(r.symbol); }
    return out.slice(0, n);
  }
  // sound for a NEW leg (confirmed / running) on any pair; first poll only remembers, nothing sounds
  let seen = null, aCtx = null;
  function beep(up) { try { aCtx = aCtx || new (window.AudioContext || window.webkitAudioContext)(); const t = aCtx.currentTime;
    [up ? [660, 880] : [660, 440]].forEach(fr => fr.forEach((f, i) => { const o = aCtx.createOscillator(), g = aCtx.createGain(); o.frequency.value = f; o.connect(g); g.connect(aCtx.destination); g.gain.setValueAtTime(0.0001, t + i * 0.16); g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.16 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.15); o.start(t + i * 0.16); o.stop(t + i * 0.16 + 0.16); })); } catch {} }
  function ping() { const now = {}; let hit = null; for (const r of rows) { if (!r.pings || !['confirmed', 'running'].includes(r.state)) continue; const k = r.dir + ':' + r.start; now[r.symbol] = k; if (seen && seen[r.symbol] !== k) hit = hit || r; }
    seen = now; if (hit && cfg.snd) beep(hit.dir === 'up'); }
  async function poll() {
    if (busy || !document.body.classList.contains('m-obs') || typeof call !== 'function') return; busy = true;
    try {
      const feed = window.__obsFeed; let r = feed ? feed() : await call({ action: 'watch', syms: [...new Set(shown.concat(big ? [big] : [], miniOpen))].slice(0, 12), tf: cfg.tf });
      if (!r || !r.ok) { busy = false; return; } rows = r.rows || []; series = r.series || {}; ping();
      const ns = pickShown(); const need = ns.some(s => !series[s]); shown = ns;
      if (need && !feed) { const r2 = await call({ action: 'watch', syms: shown, tf: cfg.tf }); if (r2 && r2.ok) series = r2.series || {}; }
      if (miniOpen.some(s => !series[s]) && !feed) { const r3 = await call({ action: 'watch', syms: [...new Set(shown.concat(miniOpen))].slice(0, 12), tf: cfg.tf }); if (r3 && r3.ok) series = r3.series || {}; }
      if (big && !shown.includes(big)) big = null;
    } catch (e) { console.error(e); }
    busy = false; render();
  }

  // ---------- html ----------
  function cdTxt() { const s = 60 - Math.floor((Date.now() / 1000 + ((typeof state !== 'undefined' && state && state.skew) || 0)) % 60); return `0:${String(s).padStart(2, '0')}`; }
  // Wide window (PC, maximised): the charts fill the free height instead of leaving an empty strip below.
  // Chart height in viewBox units (viewBox is 300 wide): free height of a cell * 300 / chart width, minus the indicator panels.
  function fitH(mode, panels) {
    const W = window.innerWidth, Hh = window.innerHeight; if (W < 860 || Hh < 560) return 0;
    const sonarW = W >= 1400 ? 400 : 330, availH = Hh - 300, gw = W - 24 - sonarW - 10 - (document.body.classList.contains('wide') ? 334 : 0);
    let cols, rows, cw, ch;
    if (mode === 'b') { cols = 1; rows = 1; cw = gw - 190 - 10; ch = availH - 12; }
    else if (mode === 's') return 0;
    else { cols = cfg.n === 6 ? 3 : 2; rows = cfg.n === 2 ? 1 : 2; cw = (gw - (cols - 1) * 6) / cols; ch = (availH - (rows - 1) * 6) / rows; }
    const px = ch - 40 - panels * 40; if (px < 90) return 0;
    return Math.max(110, Math.min(900, Math.round(px)));
  }
  function cell(sym, mode) { // mode: 'g' grid, 'b' big, 's' side
    const r = rows.find(x => x.symbol === sym), q = series[sym]; if (!r) return '';
    const sig = sigOf(r), isBig = mode === 'b', cw0 = szW[mode] || (mode === 'b' ? 420 : mode === 's' ? 130 : 260), cnt = Math.max(12, Math.min(260, Math.round(cw0 / (isBig ? 7 : mode === 's' ? 6 : 6.5) / (mode === 's' ? 1 : (cfg.zm || 1)))));
    const ch = q && q.length > 3 ? chart(q, { cnt, h: fitH(mode, isBig ? Math.min(3, cfg.ind.filter(k => INDS.find(x => x[0] === k && x[2] === 'pn')).length) : mode === 's' ? 0 : Math.min(cfg.n <= 4 ? 2 : 1, cfg.ind.filter(k => INDS.find(x => x[0] === k && x[2] === 'pn')).length)) || (isBig ? 250 : mode === 's' ? 90 : cfg.n <= 4 ? 200 : 150), ind: cfg.ind, hx: mode === 's' ? 0 : (cfg.hx || 0), W: cw0, maxPn: isBig ? 3 : mode === 's' ? 0 : cfg.n <= 4 ? 2 : 1, sig, lv: cfg.lv && mode !== 's' && r.pings && r.start ? { start: r.start, ext: r.ext, brk: r.brk, dir: r.dir } : null }) : { svg: '', scale: [] };
    const up = r.ch5 >= 0, pn = cfg.pin.includes(sym);
    return `<div class="oc ${mode}${sig ? ' sig' + (sig === 'up' ? 'u' : 'd') : ''}${popSym === sym ? ' pop' : ''}" data-osym="${esc(sym)}">
      <div class="och"><b>${esc(r.name)}${r.otc ? '<i class="otc">OTC</i>' : ''}</b><span class="opx ${up ? 'u' : 'd'}">${isBig ? ((q && q.length ? q[q.length - 1][4] : r.price) ? fmt(q && q.length ? q[q.length - 1][4] : r.price) + ' ' : '') : ''}${sgn(r.ch5)}</span>
        <button type="button" class="obtn${pn ? ' on' : ''}" data-opin="${esc(sym)}" title="${T('Закрепить', 'Anheften', 'Pin')}">${pn ? '★' : '☆'}</button><button type="button" class="obtn" data-opo="${esc(sym)}" data-odir="${sig === 'down' ? 'PUT' : 'CALL'}" title="${T('Открыть график PocketOption', 'PocketOption öffnen', 'Open PocketOption')}">↗</button>${isBig ? `<button type="button" class="obtn" data-oclose="1" title="${T('Свернуть', 'Zuklappen', 'Collapse')}">×</button>` : ''}</div>
      ${sig && mode !== 's' ? `<button type="button" class="obadge ${sig === 'up' ? 'u' : 'd'}" data-opo="${esc(sym)}" data-odir="${sig === 'up' ? 'CALL' : 'PUT'}">${sig === 'up' ? 'CALL' : 'PUT'}${isBig ? ' · ' + stLabel(r.state) + (r.pings > 1 ? ' #' + r.pings : '') : ''} · <span class="ocd">${cdTxt()}</span> ›</button>` : ''}
      ${sig && isBig ? `<button type="button" class="otrade ${sig === 'up' ? 'u' : 'd'}" data-opo="${esc(sym)}" data-odir="${sig === 'up' ? 'CALL' : 'PUT'}">${T('Открыть PocketOption', 'PocketOption öffnen', 'Open PocketOption')} · ${sig === 'up' ? 'CALL' : 'PUT'}</button>` : ''}
      <div class="ocb"><div class="ocv"${ch.meta ? ` data-hi="${ch.meta.hi}" data-lo="${ch.meta.lo}" data-hm="${ch.meta.Hm}" data-p="${ch.meta.P}"` : ''}>${ch.svg || `<p class="empty">${T('нет свечей', 'keine Kerzen', 'no candles')}</p>`}</div>${mode === 's' ? '' : `<div class="osc">${(ch.scale || []).map(v => `<span>${v}</span>`).join('')}</div>`}</div>
      ${ch.pLab && mode !== 's' ? `<div class="opl">${esc(ch.pLab)}</div>` : ''}${mode !== 's' ? '<div class="orsz" data-orsz="1" title="' + T('Потяните: высота графика', 'Ziehen: Höhe', 'Drag: chart height') + '"><i></i></div>' : ''}</div>`;
  }
  function spark(v, up) { if (!v || v.length < 3) return ''; const mn = Math.min(...v), mx = Math.max(...v), sp = mx - mn || 1; return `<svg viewBox="0 0 60 18" preserveAspectRatio="none"><polyline points="${v.map((a, i) => (i / (v.length - 1) * 60).toFixed(1) + ',' + (16 - (a - mn) / sp * 14).toFixed(1)).join(' ')}" fill="none" stroke="${up ? '#26c281' : '#ef5361'}" stroke-width="1.4"/></svg>`; }
  function srow(r) { return `<div class="osr${shown.includes(r.symbol) ? ' on' : ''}" data-osrow="${esc(r.symbol)}"><span class="osn">${esc(r.name)}${r.otc ? '<i class="otc">OTC</i>' : ''}</span><span class="osa ${r.dir === 'up' ? 'u' : r.dir === 'down' ? 'd' : ''}">${r.dir === 'up' ? '▲' : r.dir === 'down' ? '▼' : '•'}</span><span class="osv ${r.ch5 >= 0 ? 'u' : 'd'}">${sgn(r.ch5)}</span><span class="ost s-${r.state}" data-ostate="${esc(r.symbol)}">${stLabel(r.state)}${r.pings > 1 ? ' #' + r.pings : ''}</span><span class="osp">${spark(r.spark, r.ch15 >= 0)}</span></div>${miniOpen.includes(r.symbol) ? `<div class="osm">${miniChart(r)}</div>` : ''}`; }
  function miniChart(r) { const q = series[r.symbol]; if (!q || q.length < 4) return `<p class="empty">${T('загрузка…', 'lädt…', 'loading…')}</p>`; const mw = Math.max(200, (document.querySelector('.obs-sonar') ? document.querySelector('.obs-sonar').clientWidth : 330) - 66), c = chart(q, { cnt: Math.round(mw / 6.5), W: mw, h: 120, ind: cfg.ind, maxPn: 0, sig: sigOf(r) }); return `<div class="ocb"><div class="ocv">${c.svg}</div><div class="osc">${(c.scale || []).map(v => `<span>${v}</span>`).join('')}</div></div>`; }
  function sonar() {
    const act = rows.filter(r => r.state !== 'idle'), ups = act.filter(r => r.dir === 'up').sort((a, b) => stW(b.state) - stW(a.state) || b.size - a.size), dns = act.filter(r => r.dir === 'down').sort((a, b) => stW(b.state) - stW(a.state) || b.size - a.size);
    const rest = rows.filter(r => r.state === 'idle').sort((a, b) => b.atr - a.atr), tot = ups.length + dns.length, pu = tot ? Math.round(100 * ups.length / tot) : 50;
    return `<div class="obs-sonar"><div class="osh"><b>${T('Сонар', 'Sonar', 'Sonar')}</b><span class="u">▲ ${ups.length}</span><i class="osbar"><s style="width:${pu}%"></s></i><span class="d">${dns.length} ▼</span></div><small class="onote">${T('Состояние – мини-график, пара – большой график', 'Status = Mini-Chart, Paar = großer Chart', 'Status = mini chart, pair = big chart')}</small>
      <div class="osg up"><span>${T('Рост', 'Anstieg', 'Rising')}</span><span>${ups.length}</span></div>${ups.map(srow).join('') || `<p class="empty">${T('пока нет', 'noch keine', 'none yet')}</p>`}
      <div class="osg dn"><span>${T('Падение', 'Fall', 'Falling')}</span><span>${dns.length}</span></div>${dns.map(srow).join('') || `<p class="empty">${T('пока нет', 'noch keine', 'none yet')}</p>`}
      <div class="osg"><button type="button" class="orest" data-orest="1">${restAll ? '▾' : '▸'} ${T('Спокойные', 'Ruhig', 'Quiet')} ${rest.length}</button></div>${restAll ? rest.slice(0, 40).map(srow).join('') : ''}</div>`;
  }
  let touchUntil = 0; // a redraw between finger-down and finger-up would swallow the tap
  document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('#obsBox')) touchUntil = Date.now() + 5000; }, true);
  document.addEventListener('pointerup', () => { touchUntil = Date.now() + 400; }, true);
  document.addEventListener('pointercancel', () => { touchUntil = 0; }, true);
  function render() {
    const el = document.getElementById('obsBox'); if (!el || !document.body.classList.contains('m-obs')) return;
    if (Date.now() < touchUntil) { lastHtml = ''; return; }
    const bar = `<div class="obs-top"><div class="oseg">${[2, 4, 6].map(n => `<button type="button" class="${cfg.n === n ? 'on' : ''}" data-on="${n}">${n}</button>`).join('')}</div><div class="oseg">${TFS.map(t => `<button type="button" class="${cfg.tf === t ? 'on' : ''}" data-otf="${t}">M${t}</button>`).join('')}</div>
      <button type="button" class="obtn${cfg.snd ? ' on' : ''}" data-osnd="1" title="${T('Звук при новом сигнале', 'Ton bei neuem Signal', 'Sound on new signal')}">${cfg.snd ? '🔔' : '🔕'}</button><button type="button" class="obtn" data-ozm="-1" title="${T('Больше свечей', 'Mehr Kerzen', 'More candles')}">−</button><button type="button" class="obtn" data-ozm="1" title="${T('Крупнее', 'Größer', 'Zoom in')}">+</button><button type="button" class="obtn" data-ohx="1" title="${T('Выше', 'Höher', 'Taller')}">⇕+</button><button type="button" class="obtn" data-ohx="-1" title="${T('Ниже', 'Niedriger', 'Shorter')}">⇕−</button><button type="button" class="obtn${cfg.lv ? ' on' : ''}" data-olv="1" title="${T('Уровни: старт, максимум, слом', 'Level: Start, Extrem, Bruch', 'Levels: start, extreme, break')}">≡</button>
      <button type="button" class="obtn wide${menuOpen ? ' on' : ''}" data-omenu="1">${T('Индикаторы', 'Indikatoren', 'Indicators')} ${cfg.ind.length ? cfg.ind.length : ''} ▾</button></div>
      ${menuOpen ? `<div class="omenu">${INDS.map(([k, nm, ty]) => `<label><input type="checkbox" data-oind="${k}"${cfg.ind.includes(k) ? ' checked' : ''}> ${nm}<small>${ty === 'ov' ? T('на графике', 'im Chart', 'on chart') : T('под графиком', 'unter dem Chart', 'below')}</small></label>`).join('')}<small class="onote">${T('Объёма у PocketOption нет – индикаторов по объёму (MFI, Volume Profile) нет.', 'PocketOption hat kein Volumen.', 'PocketOption has no volume.')}</small></div>` : ''}`;
    let g;
    if (big && shown.includes(big)) g = `<div class="obs-exp"><div class="obs-big">${cell(big, 'b')}</div><div class="obs-side">${shown.filter(s => s !== big).map(s => cell(s, 's')).join('')}</div></div>`;
    else g = `<div class="obs-grid n${cfg.n}">${shown.map(s => cell(s, 'g')).join('') || `<p class="empty">${T('Жду данные по парам…', 'Warte auf Daten…', 'Waiting for pair data…')}</p>`}</div>`;
    const html = `${bar}<div class="obs-main">${g}${sonar()}</div>`; popSym = null;
    if (html === lastHtml) return; lastHtml = html;
    const keep = [...el.querySelectorAll('.obs-sonar')].map(x => x.scrollTop); el.innerHTML = html; el.querySelectorAll('.obs-sonar').forEach((x, i) => { if (keep[i] != null) x.scrollTop = keep[i]; }); fitSizes();
  }

  // ---------- events ----------
  function useSym(sym) { if (!shown.includes(sym)) { picked = [sym, ...picked.filter(s => s !== sym)].slice(0, cfg.n); shown = pickShown(); } }
  document.addEventListener('click', e => {
    const box = e.target.closest && e.target.closest('#obsBox'); if (!box) return;
    touchUntil = 0;
    const q = s => e.target.closest(s);
    let b;
    if ((b = q('[data-on]'))) { cfg.n = +b.dataset.on; save(); picked = picked.slice(0, cfg.n); shown = pickShown(); lastHtml = ''; return render(); }
    if ((b = q('[data-otf]'))) { cfg.tf = +b.dataset.otf; save(); series = {}; lastHtml = ''; render(); return poll(); }
    if (q('[data-osnd]')) { cfg.snd = !cfg.snd; save(); if (cfg.snd) beep(true); lastHtml = ''; return render(); }
    if ((b = q('[data-ozm]'))) { zoom(+b.dataset.ozm); return; }
    if ((b = q('[data-ohx]'))) { cfg.hx = Math.max(-80, Math.min(700, (cfg.hx || 0) + 50 * +b.dataset.ohx)); save(); lastHtml = ''; return render(); }
    if (q('[data-orsz]')) return;
    if (Date.now() < noClickUntil) return;
    if (q('[data-olv]')) { cfg.lv = !cfg.lv; save(); lastHtml = ''; return render(); }
    if (q('[data-omenu]')) { menuOpen = !menuOpen; lastHtml = ''; return render(); }
    if ((b = q('[data-oind]'))) { const k = b.dataset.oind; cfg.ind = cfg.ind.includes(k) ? cfg.ind.filter(x => x !== k) : [...cfg.ind, k]; save(); lastHtml = ''; return render(); }
    if ((b = q('[data-opin]'))) { const s = b.dataset.opin; cfg.pin = cfg.pin.includes(s) ? cfg.pin.filter(x => x !== s) : [...cfg.pin, s]; save(); lastHtml = ''; return render(); }
    if ((b = q('[data-opo]'))) { const s = b.dataset.opo, r = rows.find(x => x.symbol === s); if (window.scrOpenPair) window.scrOpenPair(s, { dir: b.dataset.odir, note: r ? stLabel(r.state) : T('наблюдение', 'Beobachtung', 'watch'), sec: 60 }); return; }
    if (q('[data-oclose]')) { big = null; lastHtml = ''; return render(); }
    if (q('[data-orest]')) { restAll = !restAll; lastHtml = ''; return render(); }
    if ((b = q('[data-ostate]'))) { const s = b.dataset.ostate; miniOpen = miniOpen.includes(s) ? miniOpen.filter(x => x !== s) : [...miniOpen, s].slice(-3); lastHtml = ''; render(); return poll(); }
    if ((b = q('[data-osrow]'))) { const s = b.dataset.osrow; useSym(s); big = s; popSym = s; lastHtml = ''; render(); poll(); const bg = document.querySelector('#obsBox .obs-big, #obsBox .obs-grid'); if (bg && bg.scrollIntoView) bg.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if ((b = q('.oc[data-osym]'))) { const s = b.dataset.osym; big = big === s ? null : s; popSym = big; lastHtml = ''; if (big && !series[s]) poll(); return render(); }
  });
  setInterval(() => document.querySelectorAll('#obsBox .ocd').forEach(x => { x.textContent = cdTxt(); }), 1000);
  setInterval(poll, 1000);
  new MutationObserver(() => { if (document.body.classList.contains('m-obs')) { lastHtml = ''; render(); poll(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // measured width of every chart (px): the SVG is drawn at exactly that size, so lines and candles stay sharp
  const szW = {}; let fitTry = 0;
  function fitSizes() { let ch = false; document.querySelectorAll('#obsBox .oc').forEach(c => { const m = c.classList.contains('b') ? 'b' : c.classList.contains('s') ? 's' : 'g', v = c.querySelector('.ocv'); if (!v) return; const w = Math.floor(v.clientWidth); if (w > 60 && Math.abs((szW[m] || 0) - w) > 3) { szW[m] = w; ch = true; } });
    if (ch && fitTry < 3) { fitTry++; lastHtml = ''; render(); } else if (!ch) fitTry = 0; }
  let rzT = 0; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { fitTry = 0; if (document.body.classList.contains('m-obs')) { lastHtml = ''; render(); } }, 150); });
  // ---------- interaction: zoom (wheel / pinch / buttons), height drag, crosshair ----------
  let noClickUntil = 0;
  function zoom(d) { cfg.zm = Math.max(0.35, Math.min(4, +((cfg.zm || 1) * (d > 0 ? 1.25 : 0.8)).toFixed(3))); save(); lastHtml = ''; render(); }
  const obx = document.getElementById('obsBox') || document.body;
  document.addEventListener('wheel', e => { const v = e.target.closest && e.target.closest('#obsBox .ocv'); if (!v) return; e.preventDefault(); zoom(e.deltaY < 0 ? 1 : -1); }, { passive: false });
  let drag = null; const pts = new Map(); let pinch0 = 0;
  document.addEventListener('pointerdown', e => {
    const h = e.target.closest && e.target.closest('[data-orsz]');
    if (h) { drag = { y: e.clientY, hx: cfg.hx || 0 }; e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch {} return; }
    const v = e.target.closest && e.target.closest('#obsBox .ocv'); if (v) { pts.set(e.pointerId, e); if (pts.size === 2) { const a = [...pts.values()]; pinch0 = Math.hypot(a[0].clientX - a[1].clientX, a[0].clientY - a[1].clientY); } }
  }, true);
  document.addEventListener('pointermove', e => {
    if (drag) { cfg.hx = Math.max(-80, Math.min(700, Math.round(drag.hx + e.clientY - drag.y))); touchUntil = 0; lastHtml = ''; render(); touchUntil = Date.now() + 5000; noClickUntil = Date.now() + 500; return; }
    if (pts.has(e.pointerId)) { pts.set(e.pointerId, e); if (pts.size === 2 && pinch0) { const a = [...pts.values()], d = Math.hypot(a[0].clientX - a[1].clientX, a[0].clientY - a[1].clientY); if (d > pinch0 * 1.25) { zoom(1); pinch0 = d; noClickUntil = Date.now() + 600; } else if (d < pinch0 * 0.8) { zoom(-1); pinch0 = d; noClickUntil = Date.now() + 600; } return; } }
    const v = e.target.closest && e.target.closest('#obsBox .ocv'); let x = document.getElementById('obsCross');
    if (!v || !v.dataset.hi || pts.size > 1) { if (x) x.remove(); return; }
    touchUntil = Date.now() + 1500; // keep the redraw away while the crosshair is shown
    const r = v.getBoundingClientRect(), hi = +v.dataset.hi, lo = +v.dataset.lo, hm = +v.dataset.hm, P = +v.dataset.p, py = e.clientY - r.top, price = hi - (py - P) / (hm - 2 * P) * (hi - lo);
    if (!x) { x = document.createElement('div'); x.id = 'obsCross'; x.innerHTML = '<i class="h"></i><i class="v"></i><b></b>'; }
    if (x.parentNode !== v) v.appendChild(x);
    x.querySelector('.h').style.top = py + 'px'; x.querySelector('.v').style.left = (e.clientX - r.left) + 'px'; const lb = x.querySelector('b'); lb.style.top = Math.max(0, py - 9) + 'px'; lb.textContent = py <= hm ? fmt(price) : '';
  }, true);
  const endPt = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; if (drag) { drag = null; save(); noClickUntil = Date.now() + 400; } };
  document.addEventListener('pointerup', endPt, true); document.addEventListener('pointercancel', endPt, true);
  document.addEventListener('pointerleave', () => { const x = document.getElementById('obsCross'); if (x) x.remove(); }, true);
  window.obsRender = render;
})();
