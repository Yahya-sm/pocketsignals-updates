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
    const head = `<tr><th></th>${m.map(c => `<th>${c.tf}<small>${c.n ? c.n + ' св.' : '–'}</small></th>`).join('')}</tr>`;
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
  function listHtml(S) {
    const rows = (S.list || []).map(r => `<div class="zrow"><b>${esc(r.name)}</b><span class="zbadge ${recCls(r.rec)}">${r.rec ? (r.rec.code === 'BUY' || r.rec.code === 'STRONG_BUY' ? '↗ ' : r.rec.code === 'WAIT' ? '' : '↘ ') + esc(tx(r.rec.txt)) : T('загрузка…', 'lädt…', 'loading…')}</span>
      <button class="zpo" data-zpo="${esc(r.symbol)}">PO ↗</button></div>`).join('');
    return tfSel(S) + (rows || `<p class="hint">${T('Нет пар в сканировании', 'Keine Paare', 'No pairs')}</p>`);
  }
  function overviewHtml(S) {
    const rows = (S.list || []).map(r => { const n = (r.up || 0) + (r.down || 0), u = n ? Math.round(100 * r.up / n) : null;
      return `<div class="zov"><span>${esc(r.name)}</span>${u == null ? `<i class="hint">${T('загрузка…', 'lädt…', 'loading…')}</i>` : `<div class="zovbar"><b style="width:${u}%">${u}%</b><em>${100 - u}%</em></div>`}</div>`; }).join('');
    return tfSel(S) + `<div class="zovh"><span class="zu">${T('Индикаторы вверх', 'Indikatoren hoch', 'Indicators up')}</span><span class="zd">${T('Индикаторы вниз', 'Indikatoren runter', 'Indicators down')}</span></div>${rows}
      <p class="hint">${T('Доля индикаторов (с учётом силы оценки), которые смотрят вверх или вниз. Это не доля трейдеров — таких данных у брокера мы не получаем.', 'Anteil der Indikatoren, nicht der Trader.', 'Share of indicators, not of traders.')}</p>`;
  }
  function settingsHtml(S) {
    const w = S.w || {};
    const inp = (k, v, step, lbl) => `<label class="zset">${lbl}<input type="number" step="${step}" min="0" data-zset="${k}" value="${v}"></label>`;
    return `<details class="zfold"><summary>${T('Как считается и настройки', 'Berechnung und Einstellungen', 'How it is computed and settings')}</summary>
      <p class="hint">${T('Каждый индикатор даёт оценку от −3 до +3. Голосуют группы, чтобы похожие индикаторы не считались несколько раз: тренд = среднее (блок MA10/20/50/100, MACD, Ишимоку), моментум = среднее (стохастик, Williams), волатильность = Bollinger. Итог = вес × группа; ≥ 1,5 активно покупать, ≥ 0,5 покупать, между −0,5 и 0,5 подождать. ZigZag считается только по подтверждённым вершинам (≥ 2 ATR) и не голосует. При ATR выше заданного множителя от своего среднего за 50 свечей — «Подождать (высокая волатильность)». Это обзор, а не доказанное преимущество: перед сигналами — бэктест.',
        'Jeder Indikator −3…+3, Gruppen stimmen ab (Trend, Momentum, Volatilität). ZigZag stimmt nicht ab. Kein bewiesener Vorteil.', 'Each indicator −3…+3, groups vote (trend, momentum, volatility). ZigZag does not vote. Not a proven edge.')}</p>
      ${inp('scr_w_trend', w.w_trend, 0.1, T('Вес тренда', 'Gewicht Trend', 'Trend weight'))}${inp('scr_w_mom', w.w_mom, 0.1, T('Вес моментума', 'Gewicht Momentum', 'Momentum weight'))}${inp('scr_w_vol', w.w_vol, 0.1, T('Вес волатильности', 'Gewicht Volatilität', 'Volatility weight'))}${inp('scr_vol', w.vol, 0.1, T('Блок: ATR выше … × среднего', 'Sperre: ATR über … × Mittel', 'Block: ATR above … × average'))}
      <button class="zoff" data-zon="0">${T('Выключить скринер', 'Screener ausschalten', 'Switch the screener off')}</button></details>`;
  }

  window.scrRender = function () {
    try {
      const el = box(); if (!el || !active() || typeof state === 'undefined' || !state) return;
      if (document.activeElement && el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
      const S = state.screener;
      if (!S || !S.on) { setHtml(el, `<p class="hint">${T('Скринер показывает матрицу индикаторов (MA, MACD, Bollinger, Ишимоку, стохастик, Williams, ZigZag) по таймфреймам M1–D1, рекомендацию по каждому и список пар. Загружает дополнительные свечи, поэтому включается отдельно.', 'Indikator-Matrix M1–D1. Lädt zusätzliche Kerzen, daher separat einschalten.', 'Indicator matrix M1–D1. Loads extra candles, so it is switched on separately.')}</p><button class="zon" data-zon="1">${T('Включить скринер', 'Screener einschalten', 'Switch the screener on')}</button>`); return; }
      const seg = `<div class="seg zseg">${[['matrix', T('Сигналы', 'Signale', 'Signals')], ['list', T('Пары', 'Paare', 'Pairs')], ['overview', T('Обзор рынка', 'Marktüberblick', 'Market overview')]].map(([k, l]) => `<button data-zsub="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      setHtml(el, seg + (sub === 'list' ? listHtml(S) : sub === 'overview' ? overviewHtml(S) : matrixHtml(S)) + settingsHtml(S));
    } catch (e) { console.error(e); }
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('#scrBox [data-zsub],#scrBox [data-zc],#scrBox [data-ztf],#scrBox [data-zon],#scrBox [data-zpo]'); if (!b) { if (e.target.closest('[data-tab=screener]')) setTimeout(window.scrRender, 0); return; }
    if (b.dataset.zsub) { sub = b.dataset.zsub; try { localStorage.setItem('scrSub', sub); } catch {} }
    else if (b.dataset.zc) cell = cell === b.dataset.zc ? null : b.dataset.zc;
    else if (b.dataset.ztf) { state.screener.tf = b.dataset.ztf; call({ action: 'settings', patch: { scr_tf: b.dataset.ztf } }); }
    else if (b.dataset.zon) { const on = b.dataset.zon === '1'; call({ action: 'settings', patch: { scr_on: on } }); if (on) call({ action: 'scan' }); state.screener = on ? { on: true, rows: [], matrix: [], list: [], tfs: [] } : { on: false }; }
    else if (b.dataset.zpo) { call({ action: 'openPO', symbol: b.dataset.zpo, lang: LANG }); return; }
    box().dataset.h = ''; window.scrRender();
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'zPair') { cell = null; call({ action: 'settings', patch: { scr_pair: t.value } }); call({ action: 'scan' }); t.blur(); }
    else if (t.dataset && t.dataset.zset) { const v = Number(t.value); if (v >= 0) call({ action: 'settings', patch: { [t.dataset.zset]: v } }); t.blur(); }
  });
})();
