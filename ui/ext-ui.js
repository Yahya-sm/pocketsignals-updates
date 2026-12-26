// 27.12.2026 (user): screen of the «Разворот от экстремума» module (data: state.ext from engine.extState(), logic in src/ext.js).
// Price went deep down / far up to the extreme of the last n candles of the chosen timeframe and turned: CALL after a fall, PUT after a rise.
// Settings: timeframe, window n, depth (ATR), confirmation, RSI, min. payout, ⇄ auto switch of the PO chart, 🔔. Journal with WIN / LOSS after 1 / 2 / 3 candles.
(function () {
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  const box = () => document.getElementById('extBox');
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
  const hm = ms => new Date(ms).toLocaleTimeString(LANG === 'en' ? 'en-GB' : LANG, { hour: '2-digit', minute: '2-digit' });
  const pc = x => x && x.n ? Math.round(100 * x.w / x.n) + '%' : '–';
  const res = r => r === 'WIN' ? '<i class="mw">W</i>' : r === 'LOSS' ? '<i class="ml">L</i>' : r === 'DRAW' ? '<i class="md">=</i>' : r ? '<i class="md">·</i>' : '<i class="mp">…</i>';
  const TFS = [1, 2, 3, 5, 15], NS = [20, 30, 40, 60], DEPTHS = [2, 3, 4, 5, 6, 8], RSIS = [0, 25, 30, 35, 40], PAYS = [0, 80, 85, 90];
  let seen = null, infoOpen = false;
  const cyc = (arr, v, d) => { let i = arr.indexOf(v); if (i < 0) i = 0; return arr[(i + d + arr.length) % arr.length]; };

  function alerts(E) {
    const ids = (E.log || []).map(e => e.id); if (!seen) { seen = new Set(ids); return; }
    const nw = (E.log || []).filter(e => !seen.has(e.id)); ids.forEach(i => seen.add(i)); if (!nw.length) return;
    if (window.psModOn && !window.psModOn('ext')) return;
    const e = nw[0];
    if ((E.auto || (window.psFavAuto && window.psFavAuto())) && typeof autoOpenPair === 'function') autoOpenPair(e.symbol, '', e.dir === 'CALL', { dir: e.dir, note: T('разворот', 'Umkehr', 'reversal') + ` M${e.tf}`, sec: Math.max(30, e.tf * 60), since: e.t });
    if (E.alert) { try { ringAlert(`${e.name} ${e.dir === 'CALL' ? '▲' : '▼'} ${e.dir}`, T('Разворот от экстремума', 'Umkehr vom Extrem', 'Extreme reversal') + ` · M${e.tf}`, e, e.dir === 'CALL' ? 'rise' : 'fall'); } catch {} }
    try { toast(`↩ ${e.name} ${e.dir === 'CALL' ? '▲ CALL' : '▼ PUT'} · M${e.tf} · ${e.depth} ATR`); } catch {}
  }

  window.extRender = function () {
    try {
      if (typeof state === 'undefined' || !state) return;
      const E = state.ext || { on: false }; if (E.on) alerts(E);
      const el = box(); if (!el || !document.body.classList.contains('m-ext')) return;
      if (document.activeElement && el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
      const P = E.P || {}, st = (n, v, ttl, lab) => `<span class="zstp" title="${ttl}"><button data-ext="${n}" data-d="-1">−</button><b>${lab}</b><button data-ext="${n}" data-d="1">+</button></span>`;
      const top = `<div class="mtop"><button class="chip mini${E.on ? ' active' : ''}" data-extb="on" title="${E.on ? T('включён', 'an', 'on') : T('выключен', 'aus', 'off')}">⏻</button>
        <span class="mtfg" title="${T('таймфрейм свечей, на которых ищется разворот', 'Kerzen-Zeitrahmen', 'candle timeframe')}">${TFS.map(m => `<button class="ztfb${E.tf === m ? ' on' : ''}" data-exttf="${m}">M${m}</button>`).join('')}</span>
        <button class="chip mini${E.alert ? ' active' : ''}" data-extb="alert">🔔</button><button class="chip mini${E.auto ? ' active' : ''}" data-extb="auto" title="${T('автопереключение графика PO', 'Auto-Wechsel', 'auto switch')}">⇄</button></div>
        <div class="mtop">${st('n', 0, T('сколько последних свечей смотрим, чтобы найти максимум / минимум', 'Fenster in Kerzen', 'window of candles for the high / low'), `${T('окно', 'Fenster', 'window')} ${P.n}`)}
        ${st('depth', 0, T('насколько глубоко должна уйти цена к экстремуму, в ATR (средних размахах свечи). Больше = реже и сильнее', 'Tiefe in ATR', 'how deep the move must be, in ATR'), `${T('глубина', 'Tiefe', 'depth')} ${P.depth} ATR`)}
        <button class="chip mini${P.confirm === 'strong' ? ' active' : ''}" data-extb="confirm" title="${T('Строго: разворотная свеча закрылась выше середины предыдущей или с длинным хвостом. Выкл: достаточно любой свечи в обратную сторону', 'Bestätigung', 'confirmation')}">${T('Строго', 'Streng', 'Strict')}</button>
        ${st('rsi', 0, T('RSI на экстремуме: до этого значения для CALL (и зеркально для PUT). 0 = не проверять', 'RSI-Filter', 'RSI filter, 0 = off'), `RSI ${P.rsi ? '≤' + P.rsi : T('выкл', 'aus', 'off')}`)}
        ${st('pay', 0, T('минимальная выплата пары', 'Mindestauszahlung', 'minimum payout'), `${T('выплата', 'Auszahlung', 'payout')} ${E.pay ? '≥' + E.pay + '%' : T('любая', 'jede', 'any')}`)}</div>`;
      if (!E.on) { setHtml(el, top + `<p class="hint">${T('Ищет момент, когда цена ушла глубоко вниз или высоко вверх до минимума / максимума за последние свечи выбранного таймфрейма и свеча развернулась: после падения CALL, после роста PUT. Включите кнопкой ⏻.', 'Sucht Umkehr nach tiefem Fall oder hohem Anstieg. Mit ⏻ einschalten.', 'Finds a turn after a deep fall or a high rise on the chosen timeframe. Switch on with ⏻.')}</p>`); return; }
      const S = E.stats || [];
      const stats = `<div class="mstat1">${T('Побед', 'Treffer', 'Wins')}: ${[1, 2, 3].map((n, i) => { const x = S[i] || {}; return `<span>${n} ${T('св', 'Ker', 'c')} <b>${pc(x)}</b>${x.n ? ` <small>${x.w}/${x.n}</small>` : ''}</span>`; }).join('')}</div>`;
      const line = e => `<div class="mlog" data-zpo="${esc(e.symbol)}" data-zdir="${e.dir}"><b>${esc(e.name)}</b><span class="${e.dir === 'CALL' ? 'zu' : 'zd'}">${e.dir === 'CALL' ? '▲' : '▼'} ${e.dir}</span><em>M${e.tf} · ${e.depth} ATR</em><span class="mres">${res(e.r1)}${res(e.r2)}${res(e.r3)}</span><small>${hm(e.t)} ${psAge(e.t)}</small></div>`;
      const fresh = (E.log || []).filter(e => Date.now() - e.t < (e.tf || 1) * 60000), old = (E.log || []).filter(e => Date.now() - e.t >= (e.tf || 1) * 60000).slice(0, 25);
      const hist = old.length ? `<details class="zsmd" ${infoOpen ? 'open' : ''} data-extinfo="1"><summary>${T('История', 'Verlauf', 'History')} (${old.length})</summary>${stats}${old.map(line).join('')}</details>` : stats;
      setHtml(el, top + (fresh.length ? fresh.map(line).join('') : `<p class="hint">${T(`Сейчас нет свежего разворота на M${E.tf}. Сигнал появится, когда свеча закроется разворотом после глубокого хода.`, 'Gerade keine frische Umkehr.', 'No fresh reversal now.')}</p>`) + hist + (E.err ? `<p class="hint">⚠ ${esc(E.err)}</p>` : ''));
    } catch (e) { console.error(e); }
  };

  document.addEventListener('click', e => {
    const el = box(); if (!el || !el.contains(e.target)) return;
    const X = state && state.ext || {}, P = X.P || (X.P = {}), set = patch => { call({ action: 'settings', patch }); el.dataset.h = ''; };
    const b = e.target.closest('[data-extb]');
    if (b) { const k = b.dataset.extb;
      if (k === 'on') { X.on = !X.on; set({ ext_on: X.on }); } else if (k === 'alert') { X.alert = !X.alert; set({ ext_alert: X.alert }); } else if (k === 'auto') { X.auto = !X.auto; set({ ext_auto: X.auto }); }
      else if (k === 'confirm') { P.confirm = P.confirm === 'strong' ? 'close' : 'strong'; set({ ext_confirm: P.confirm }); }
      window.extRender(); return; }
    const t = e.target.closest('[data-exttf]'); if (t) { X.tf = +t.dataset.exttf; set({ ext_tf: X.tf }); window.extRender(); return; }
    const s = e.target.closest('[data-ext]'); if (s) { const d = +s.dataset.d;
      if (s.dataset.ext === 'n') { P.n = cyc(NS, P.n, d); set({ ext_n: P.n }); } else if (s.dataset.ext === 'depth') { P.depth = cyc(DEPTHS, P.depth, d); set({ ext_depth: P.depth }); }
      else if (s.dataset.ext === 'rsi') { P.rsi = cyc(RSIS, P.rsi, d); set({ ext_rsi: P.rsi }); } else if (s.dataset.ext === 'pay') { X.pay = cyc(PAYS, X.pay || 0, d); set({ ext_pay: X.pay }); }
      window.extRender(); return; }
    const r = e.target.closest('[data-zpo]'); if (r && window.scrOpenPair) {
      const sg = (X.log || []).find(x => x.symbol === r.dataset.zpo && Date.now() - x.t < (x.tf || 1) * 60000);
      window.scrOpenPair(r.dataset.zpo, sg ? { dir: sg.dir, note: T('разворот', 'Umkehr', 'reversal') + ` M${sg.tf}`, sec: Math.max(5, Math.round((sg.t + sg.tf * 60000 - Date.now()) / 1000)), since: sg.t } : { dir: r.dataset.zdir, note: T('разворот', 'Umkehr', 'reversal') }); }
  });
  document.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.extinfo) infoOpen = e.target.open; }, true);
})();
