// Screener tab (01.12.2026, user): indicator matrix × timeframes for one pair, recommendation per timeframe with the reason,
// pair list for one timeframe, market overview (share of indicators up / down – NOT the share of traders, we do not have that).
// Uses the globals of app.js (state, LANG, call, esc). Data: state.screener from engine.screenerState().
(function () {
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  const tx = o => (o ? (o[LANG] || o.ru || '') : '');
  const box = () => document.getElementById('scrBox');
  const active = () => { const s = document.getElementById('screener'); return s && s.classList.contains('active'); };
  let sub = 'matrix', cell = null; try { sub = localStorage.getItem('scrSub') || 'matrix'; } catch {}
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
  const arrows = s => s == null ? '<span class="z0">·</span>' : s > 0 ? `<span class="zu">${'▲'.repeat(s)}</span>` : s < 0 ? `<span class="zd">${'▼'.repeat(-s)}</span>` : '<span class="z0">–</span>';
  const recCls = r => !r ? '' : /BUY/.test(r.code) ? 'rbuy' : /SELL/.test(r.code) ? 'rsell' : 'rwait';
  const NAMES = { Williams: "William's" };

  function matrixHtml(S) {
    const m = S.matrix || [];
    // 02.12.2026: under each TF the time of its newest candle (like the reference app); red = older than 2 candles + 2 min.
    const hm = t => new Date(t * 1000).toLocaleTimeString(LANG === 'en' ? 'en-GB' : LANG, { hour: '2-digit', minute: '2-digit' });
    const old = c => c.last && Date.now() / 1000 - c.last > 2 * c.sec + 120;
    const head = `<tr><th></th>${m.map(c => `<th>${c.tf}<small class="${old(c) ? 'zold' : ''}" title="${c.n || 0} ${T('свечей', 'Kerzen', 'candles')}">${c.last ? hm(c.last) : '–'}</small></th>`).join('')}</tr>`;
    const body = S.rows.map(r => `<tr class="${r === 'ZigZag' ? 'zz' : ''}"><td>${NAMES[r] || r}${r === 'ZigZag' ? `<small>${T('не голосует', 'stimmt nicht ab', 'no vote')}</small>` : ''}</td>${m.map(c => {
      const v = c.cells && c.cells[r]; const k = r + '|' + c.tf; return `<td data-zc="${k}" class="${cell === k ? 'sel' : ''}">${arrows(v ? v.s : null)}</td>`; }).join('')}</tr>`).join('');
    let det = '';
    if (cell) { const [r, tf] = cell.split('|'), c = m.find(x => x.tf === tf), v = c && c.cells && c.cells[r];
      det = `<div class="zdet"><b>${NAMES[r] || r} · ${tf}:</b> ${v ? `${v.s > 0 ? '+' : ''}${v.s} — ${esc(tx(v.why))}` : T('мало свечей для расчёта', 'zu wenige Kerzen', 'not enough candles')}</div>`; }
    const recs = m.map(c => `<div class="zrec"><span class="ztf">${c.tf}</span><b class="${recCls(c.rec)}">${c.rec ? esc(tx(c.rec.txt)) : T('нет данных', 'keine Daten', 'no data')}</b>${c.total != null ? `<small class="num">${c.total > 0 ? '+' : ''}${c.total.toFixed(2)}</small>` : ''}${c.why ? `<div class="zwhy">${esc(tx(c.why))}</div>` : ''}</div>`).join('');
    const opts = (S.pairs || []).map(p => `<option value="${esc(p.symbol)}" ${p.symbol === S.pair ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    return `<div class="zbar"><select id="zPair">${opts}</select>${S.pair ? `<button class="zpo" data-zpo="${esc(S.pair)}">PocketOption ↗</button>` : ''}</div>
      <div class="zwrap"><table class="zmat">${head}${body}</table></div>${det}
      <p class="hint">${T('Нажмите на клетку — причина оценки. ▲▲▲ сильно вверх … ▼▼▼ сильно вниз, – нейтрально, · мало свечей.', 'Zelle antippen = Begründung.', 'Tap a cell for the reason.')}</p>
      <h4>${T('Рекомендации', 'Empfehlungen', 'Recommendations')}</h4>${recs}`;
  }
  const tfSel = S => `<div class="zbar"><span>${T('Таймфрейм', 'Zeitrahmen', 'Timeframe')}</span>${(S.tfs || []).map(tf => `<button class="ztfb ${tf === S.tf ? 'on' : ''}" data-ztf="${tf}">${tf}</button>`).join('')}</div>`;
  // 01.12.2026 (user): strongest first; a row tap opens the pair in Pocket Option on M1; "skew holds N min".
  const byStrength = (a, k) => [...a].sort((x, y) => (y[k] == null ? -1 : Math.abs(y[k] - (k === 'pct' ? 50 : 0))) - (x[k] == null ? -1 : Math.abs(x[k] - (k === 'pct' ? 50 : 0))));
  const sinceTxt = r => { if (!r.since) return ''; const m = Math.floor((Date.now() - r.since) / 60000);
    return `<small class="zsince ${r.skew > 0 ? 'zu' : 'zd'}">${m < 1 ? T('только что', 'gerade eben', 'just now') : T(`уже ${m} мин`, `seit ${m} min`, `for ${m} min`)}</small>`; };
  function listHtml(S) {
    const rows = byStrength(S.list || [], 'total').map(r => `<div class="zrow" data-zpo="${esc(r.symbol)}"><b>${esc(r.name)}${sinceTxt(r)}</b><span class="zbadge ${recCls(r.rec)}">${r.rec ? (r.rec.code === 'BUY' || r.rec.code === 'STRONG_BUY' ? '↗ ' : r.rec.code === 'WAIT' ? '' : '↘ ') + esc(tx(r.rec.txt)) : T('загрузка…', 'lädt…', 'loading…')}</span>
      <button class="zpo" data-zpo="${esc(r.symbol)}">PO ↗</button>${r.key ? `<button class="zx" data-zoff="${esc(r.key)}" data-zname="${esc(r.name)}" title="${T('Не сканировать эту пару', 'Paar nicht scannen', 'Do not scan this pair')}">✕</button>` : ''}</div>`).join('');
    return tfSel(S) + `<p class="hint">${T('✕ — пара больше не сканируется нигде (сигналы, радар, скринер) и не запрашивает данные. Вернуть: Настройки → Рынки → ▾ → переключатель пары.', '✕ = Paar nirgends mehr scannen. Zurück: Einstellungen → Märkte.', '✕ = stop scanning this pair everywhere. Undo: Settings → Markets.')}</p>` + (rows || `<p class="hint">${T('Нет пар в сканировании', 'Keine Paare', 'No pairs')}</p>`);
  }
  function overviewHtml(S) {
    const rows = byStrength(S.list || [], 'pct').map(r => { const u = r.pct;
      return `<div class="zov" data-zpo="${esc(r.symbol)}"><span>${esc(r.name)}${sinceTxt(r)}</span>${u == null ? `<i class="hint">${T('загрузка…', 'lädt…', 'loading…')}</i>` : `<div class="zovbar"><b style="width:${u}%">${u}%</b><em>${100 - u}%</em></div>`}</div>`; }).join('');
    return tfSel(S) + `<div class="zovh"><span class="zu">${T('Индикаторы вверх', 'Indikatoren hoch', 'Indicators up')}</span><span class="zd">${T('Индикаторы вниз', 'Indikatoren runter', 'Indicators down')}</span></div>${rows}
      <p class="hint">${T(`Доля индикаторов (с учётом силы оценки), которые смотрят вверх или вниз. Это не доля трейдеров — таких данных у брокера мы не получаем. Сверху — самые сильные перекосы; «уже N мин» — сколько держится перекос от ${S.thr || 90} %. Нажмите на пару — откроется в Pocket Option на M1. Бэктест: сильный перекос сам по себе не даёт преимущества (~50 %).`, 'Anteil der Indikatoren, nicht der Trader. Antippen = Pocket Option M1.', 'Share of indicators, not of traders. Tap = Pocket Option M1.')}</p>`;
  }
  function settingsHtml(S) {
    const w = S.w || {};
    const inp = (k, v, step, lbl) => `<label class="zset">${lbl}<input type="number" step="${step}" min="0" data-zset="${k}" value="${v}"></label>`;
    return `<details class="zfold"><summary>${T('Как считается и настройки', 'Berechnung und Einstellungen', 'How it is computed and settings')}</summary>
      <p class="hint">${T('Каждый индикатор даёт оценку от −3 до +3. Голосуют группы, чтобы похожие индикаторы не считались несколько раз: тренд = среднее (блок MA10/20/50/100, MACD, Ишимоку), моментум = среднее (стохастик, Williams), волатильность = Bollinger. Итог = вес × группа; ≥ 1,5 активно покупать, ≥ 0,5 покупать, между −0,5 и 0,5 подождать. ZigZag считается только по подтверждённым вершинам (≥ 2 ATR) и не голосует. При ATR выше заданного множителя от своего среднего за 50 свечей — «Подождать (высокая волатильность)». Это обзор, а не доказанное преимущество: перед сигналами — бэктест.',
        'Jeder Indikator −3…+3, Gruppen stimmen ab (Trend, Momentum, Volatilität). ZigZag stimmt nicht ab. Kein bewiesener Vorteil.', 'Each indicator −3…+3, groups vote (trend, momentum, volatility). ZigZag does not vote. Not a proven edge.')}</p>
      ${inp('scr_w_trend', w.w_trend, 0.1, T('Вес тренда', 'Gewicht Trend', 'Trend weight'))}${inp('scr_w_mom', w.w_mom, 0.1, T('Вес моментума', 'Gewicht Momentum', 'Momentum weight'))}${inp('scr_w_vol', w.w_vol, 0.1, T('Вес волатильности', 'Gewicht Volatilität', 'Volatility weight'))}${inp('scr_vol', w.vol, 0.1, T('Блок: ATR выше … × среднего', 'Sperre: ATR über … × Mittel', 'Block: ATR above … × average'))}
      ${inp('scr_thr', S.thr || 90, 5, T('Перекос: индикаторов в одну сторону от … %', 'Schieflage ab … % in eine Richtung', 'Skew: indicators one way from … %'))}
      <label class="zset">${T('Звук и сообщение, когда пара дошла до перекоса (только пока приложение открыто)', 'Ton bei Schieflage (nur bei offener App)', 'Sound when a pair reaches the skew (app open only)')}<input type="checkbox" data-zalert="1" ${S.alert ? 'checked' : ''}></label>
      <button class="zoff" data-zon="0">${T('Выключить скринер', 'Screener ausschalten', 'Switch the screener off')}</button></details>`;
  }

  // 02.12.2026 (user: on the phone the PO buttons did nothing): the engine only switches the pair; the phone must also show
  // its Pocket Option view (AndroidApp), like the radar rows do. Same pair as last time = just show the PO tab, no reload.
  function openPair(sym) {
    const A = window.AndroidApp;
    if (typeof isAndroid !== 'undefined' && isAndroid && A && A.showPocketOption && typeof radarPoSym !== 'undefined' && radarPoSym === sym) { A.showPocketOption(); return; }
    try { radarPoSym = sym; } catch {}
    call({ action: 'openPO', symbol: sym, tf: 'M1', lang: LANG }).then(x => {
      const nm = (x && x.name) || sym;
      if (typeof isAndroid !== 'undefined' && isAndroid && A) { poOpen(nm, (x && x.symbol) || sym, 'M1'); return; }
      if (typeof toast === 'function') toast(t('toast_po', { name: nm }) + ' · M1');
    });
  }
  // Fresh skew events → sound + toast (any tab). Events already there when the app opened are not replayed.
  let seen = null;
  function alerts(S) {
    const f = (S && S.fresh) || []; if (!seen) { seen = new Set(f.map(x => x.id)); return; }
    for (const x of f) { if (seen.has(x.id)) continue; seen.add(x.id); if (!S.alert) continue;
      try { beep(x.dir > 0 ? 'rise' : 'fall'); } catch {}
      try { toast(`${x.name} · ${x.tf}: ${x.dir > 0 ? x.pct : 100 - x.pct}% ${x.dir > 0 ? T('индикаторов вверх', 'Indikatoren hoch', 'indicators up') : T('индикаторов вниз', 'Indikatoren runter', 'indicators down')}`); } catch {} }
  }
  window.scrRender = function () {
    try {
      if (typeof state !== 'undefined' && state && state.screener && state.screener.on) alerts(state.screener);
      const el = box(); if (!el || !active() || typeof state === 'undefined' || !state) return;
      if (document.activeElement && el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
      const S = state.screener;
      if (!S || !S.on) { setHtml(el, `<p class="hint">${T('Скринер показывает матрицу индикаторов (MA, MACD, Bollinger, Ишимоку, стохастик, Williams, ZigZag) по таймфреймам M1–D1, рекомендацию по каждому и список пар. Загружает дополнительные свечи, поэтому включается отдельно.', 'Indikator-Matrix M1–D1. Lädt zusätzliche Kerzen, daher separat einschalten.', 'Indicator matrix M1–D1. Loads extra candles, so it is switched on separately.')}</p><button class="zon" data-zon="1">${T('Включить скринер', 'Screener einschalten', 'Switch the screener on')}</button>`); return; }
      // 02.12.2026 (user): signals from the screener's MA rows = strategy n_scrma, switched on/off here (or in the strategy list).
      const smOn = ((state.settings && state.settings.strategies) || []).includes('n_scrma');
      // 02.12.2026 (user): the timeframes that must agree – chips right here (strategy params sm_m1 … sm_h1).
      const smX = ((state.settings && state.settings.allStrategies) || []).find(s => s.key === 'n_scrma'), smP = (smX && smX.params) || {};
      // 02.12.2026 (user): «how many timeframes in a row» – a tap on M15 = M1 + M5 + M15 must agree; a tap on D1 = all from M1 to D1.
      const smTf = [['sm_m1', 'M1', smP.sm_m1 !== false], ['sm_m5', 'M5', smP.sm_m5 !== false], ['sm_m15', 'M15', smP.sm_m15 !== false], ['sm_m30', 'M30', !!smP.sm_m30], ['sm_h1', 'H1', !!smP.sm_h1], ['sm_h4', 'H4', !!smP.sm_h4], ['sm_d1', 'D1', !!smP.sm_d1]];
      const smCnt = smTf.filter(z => z[2]).length;
      const smChips = smX ? `<div class="zsmtf"><span>${T('В одну сторону — от M1 до:', 'In eine Richtung – von M1 bis:', 'One way – from M1 to:')}</span>${smTf.map(([k, l, v], i) => `<button class="ztfb ${v ? 'on' : ''}" data-zsmtf="${i}">${l}</button>`).join('')}<small>${T(`${smCnt} таймфр. подряд`, `${smCnt} Zeitrahmen`, `${smCnt} timeframes`)}</small></div>` : '';
      const smBar = `<div class="zsm ${smOn ? 'on' : ''}"><div><b>${T('Сигналы: MA в одну сторону', 'Signale: MAs in eine Richtung', 'Signals: MAs one way')}</b><small>${T('MA10/20/50 на выбранных ниже таймфреймах смотрят в одну сторону → сигнал CALL/PUT в ленту. Какие MA и экспирация — в Настройки → Стратегии → «Скринер: MA в одну сторону». Без бэктеста.', 'MA10/20/50 auf M1+M5+M15 gleich → Signal. Ohne Backtest.', 'MA10/20/50 on M1+M5+M15 agree → signal. Not backtested.')}</small></div><input type="checkbox" class="sw" data-zsm="1" ${smOn ? 'checked' : ''}></div>`;
      const seg = smBar + smChips + `<div class="seg zseg">${[['matrix', T('Сигналы', 'Signale', 'Signals')], ['list', T('Пары', 'Paare', 'Pairs')], ['overview', T('Обзор рынка', 'Marktüberblick', 'Market overview')]].map(([k, l]) => `<button data-zsub="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      setHtml(el, seg + (sub === 'list' ? listHtml(S) : sub === 'overview' ? overviewHtml(S) : matrixHtml(S)) + settingsHtml(S));
    } catch (e) { console.error(e); }
  };

  document.addEventListener('click', e => {
    // 02.12.2026 (user): ✕ = switch the pair off in the general pair selection (same as Settings → Markets), so it is not scanned at all.
    const tb = e.target.closest('#scrBox [data-zsmtf]');
    if (tb) { const n = +tb.dataset.zsmtf, sx = ((state.settings && state.settings.allStrategies) || []).find(s => s.key === 'n_scrma'); if (!sx) return;
      const keys = ['sm_m1', 'sm_m5', 'sm_m15', 'sm_m30', 'sm_h1', 'sm_h4', 'sm_d1'], patch = {}; keys.forEach((k, i) => { patch[k] = i <= n; });
      Object.assign(sx.params, patch); call({ action: 'strategy', name: 'n_scrma', patch }); box().dataset.h = ''; window.scrRender(); return; }
    const x = e.target.closest('#scrBox [data-zoff]');
    if (x) { e.stopPropagation(); if (typeof setPairs === 'function') setPairs([], [x.dataset.zoff]);
      if (state.screener && state.screener.list) state.screener.list = state.screener.list.filter(r => r.key !== x.dataset.zoff);
      try { toast(T(`${x.dataset.zname}: не сканируется. Вернуть — Настройки → Рынки`, `${x.dataset.zname}: wird nicht gescannt`, `${x.dataset.zname}: not scanned`)); } catch {}
      box().dataset.h = ''; window.scrRender(); return; }
    const b = e.target.closest('#scrBox [data-zsub],#scrBox [data-zc],#scrBox [data-ztf],#scrBox [data-zon],#scrBox [data-zpo]'); if (!b) { if (e.target.closest('[data-tab=screener]')) setTimeout(window.scrRender, 0); return; }
    if (b.dataset.zsub) { sub = b.dataset.zsub; try { localStorage.setItem('scrSub', sub); } catch {} }
    else if (b.dataset.zc) cell = cell === b.dataset.zc ? null : b.dataset.zc;
    else if (b.dataset.ztf) { state.screener.tf = b.dataset.ztf; call({ action: 'settings', patch: { scr_tf: b.dataset.ztf } }); }
    else if (b.dataset.zon) { const on = b.dataset.zon === '1'; call({ action: 'settings', patch: { scr_on: on } }); if (on) call({ action: 'scan' }); state.screener = on ? { on: true, rows: [], matrix: [], list: [], tfs: [] } : { on: false }; }
    else if (b.dataset.zpo) { openPair(b.dataset.zpo); return; }
    box().dataset.h = ''; window.scrRender();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'zPair') { cell = null; call({ action: 'settings', patch: { scr_pair: t.value } }); call({ action: 'scan' }); t.blur(); }
    else if (t.dataset && t.dataset.zsm) { const cur = new Set((state.settings && state.settings.strategies) || []); t.checked ? cur.add('n_scrma') : cur.delete('n_scrma');
      if (state.settings) state.settings.strategies = [...cur]; call({ action: 'settings', patch: { strategies: [...cur] } }); t.blur();
      try { toast(t.checked ? T('Сигналы «MA в одну сторону» включены', 'Signale eingeschaltet', 'Signals on') : T('Сигналы «MA в одну сторону» выключены', 'Signale ausgeschaltet', 'Signals off')); } catch {} box().dataset.h = ''; window.scrRender(); }
    else if (t.dataset && t.dataset.zalert) { call({ action: 'settings', patch: { scr_alert: t.checked } }); if (state.screener) state.screener.alert = t.checked; t.blur(); }
    else if (t.dataset && t.dataset.zset) { const v = Number(t.value); if (v >= 0) call({ action: 'settings', patch: { [t.dataset.zset]: v } }); t.blur(); }
  });
})();
