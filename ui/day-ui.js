// «День» screen (02.12.2026, user): the current daily candle of every pair – since when (D1 open, Pocket Option 23:00 UTC+1),
// green / red since the open, how much of the usual daily range is done, how the first hour went, structure of the last days.
// Data: state.day from engine.dayState(). A guide only – the backtest found no edge in the day direction (research/daily-candle.md).
(function () {
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  const box = () => document.getElementById('dayBox');
  const active = () => { const s = document.getElementById('day'); return s && s.classList.contains('active'); };
  let sort = 'move', openInfo = false; try { sort = localStorage.getItem('daySort') || 'move'; } catch {}
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
  const hm = t => new Date(t * 1000).toLocaleString(LANG === 'en' ? 'en-GB' : LANG, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const arrow = d => d > 0 ? '<span class="zu">▲</span>' : d < 0 ? '<span class="zd">▼</span>' : '<span class="z0">–</span>';
  const stTxt = s => s > 0 ? `<span class="zu">${T('рост', 'steigend', 'rising')}</span>` : s < 0 ? `<span class="zd">${T('падение', 'fallend', 'falling')}</span>` : `<span class="z0">${T('флэт', 'seitwärts', 'flat')}</span>`;
  // 02.12.2026 (user: «флэт» looked like it belonged to the hour): one column per item, the word under its label.
  const col = (lbl, v, st) => `<span class="dcol"><small>${lbl}</small>${v == null ? '<span class="z0">·</span>' : st ? stTxt(v)
    : v > 0 ? `<span class="zu">▲ ${T('рост', 'steigt', 'up')}</span>` : v < 0 ? `<span class="zd">▼ ${T('падение', 'fällt', 'down')}</span>` : `<span class="z0">– ${T('на месте', 'gleich', 'flat')}</span>`}</span>`;
  function row(r) {
    if (r.dir == null) return `<div class="drow"><b>${esc(r.name)}</b><i class="hint">${T('загрузка…', 'lädt…', 'loading…')}</i></div>`;
    const late = r.adr != null && r.adr >= 100, withSt = r.st && r.st === r.dir, against = r.st && r.st === -r.dir;
    const tag = late ? `<em class="dtag dlate">${T('день уже прошёл свой обычный ход', 'Tagesspanne erreicht', 'daily range done')}</em>`
      : withSt ? `<em class="dtag dwith">${T('по структуре дней', 'mit Struktur', 'with structure')}</em>` : against ? `<em class="dtag dag">${T('против структуры дней', 'gegen Struktur', 'against structure')}</em>` : '';
    return `<div class="drow ${r.dir > 0 ? 'dup' : r.dir < 0 ? 'ddn' : ''}" data-dpo="${esc(r.symbol)}">
      <div class="dl"><b>${esc(r.name)}</b><small>${T('с', 'seit', 'since')} ${hm(r.openAt)}</small></div>
      <div class="dm"><span class="dbig">${arrow(r.dir)} ${r.pct > 0 ? '+' : ''}${r.pct}%</span>
        <small>${r.adr != null ? T(`пройдено ${r.adr}% дневного хода`, `${r.adr}% der Tagesspanne`, `${r.adr}% of daily range`) : ''}</small>
        ${tag}</div>
      <button class="zpo" data-dpo="${esc(r.symbol)}">PO ↗</button>
      <div class="dcols">${col(T('Час сейчас', 'Stunde jetzt', 'Hour now'), r.hour)}${col(T('1-й час дня', '1. Stunde', '1st hour'), r.first)}${col(T('Вчера', 'Gestern', 'Yesterday'), r.prev)}${col(T('3 дня', '3 Tage', '3 days'), r.st, true)}</div></div>`;
  }
  window.dayRender = function () {
    try {
      const el = box(); if (!el || !active() || typeof state === 'undefined' || !state) return;
      const D = state.day;
      if (!D || !D.on) { setHtml(el, `<p class="hint">${T('Дневная свеча каждой пары: с какого времени идёт (Pocket Option: 23:00 по UTC+1), растёт или падает с открытия, сколько уже прошла от обычного дневного хода, как начался день и куда шли последние дни. Загружает дневные и часовые свечи, поэтому включается отдельно.', 'Tageskerze jedes Paares. Lädt D1/H1-Kerzen, daher separat einschalten.', 'Daily candle of every pair. Loads D1/H1 candles, so it is switched on separately.')}</p><button class="zon" data-don="1">${T('Включить', 'Einschalten', 'Switch on')}</button>`); return; }
      const rs = [...(D.rows || [])];
      const k = r => r.dir == null ? -1 : sort === 'adr' ? (r.adr || 0) : Math.abs(r.pct || 0);
      if (sort === 'name') rs.sort((a, b) => a.name.localeCompare(b.name)); else rs.sort((a, b) => k(b) - k(a));
      const tot = D.up + D.down, pu = tot ? Math.round(100 * D.up / tot) : 50;
      const head = `<div class="zovbar dsum"><b style="width:${pu}%">▲ ${D.up}</b><em>▼ ${D.down}</em></div>
        <div class="seg zseg">${[['move', T('Сильнее', 'Stärkste', 'Strongest')], ['adr', T('% хода', '% Spanne', '% range')], ['name', T('А–Я', 'A–Z', 'A–Z')]].map(([x, l]) => `<button data-dsort="${x}" class="${sort === x ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      const info = `<details class="zsmd dinfo" ${openInfo ? 'open' : ''}><summary>ⓘ ${T('Как читать', 'Lesehilfe', 'How to read')}</summary><p class="hint">${T('▲/▼ и % — куда ушла цена с открытия дневной свечи. «Пройдено N% дневного хода» — сколько от среднего размаха за 10 дней. «1-й час» — цвет первой часовой свечи дня. «3 дня» — максимумы и минимумы трёх прошлых дней растут (рост), падают (падение) или нет (флэт). Проверка на истории (Forex 1 год, OTC ~11 дней): торговля по ходу дня на 1–5 мин ≈ 50 %, без преимущества; после 100 % дневного хода по ходу дня на OTC даже 47–48 %. Это ориентир, не сигнал.', 'Richtung seit Tagesbeginn, % der üblichen Spanne. Backtest: kein Vorteil (≈ 50 %). Orientierung, kein Signal.', 'Direction since the day open, % of usual range. Backtest: no edge (≈ 50 %). A guide, not a signal.')}</p>
        <button class="zoff" data-don="0">${T('Выключить «День»', '«Tag» ausschalten', 'Switch «Day» off')}</button></details>`;
      setHtml(el, head + info + (rs.map(row).join('') || `<p class="hint">${T('Нет пар в сканировании', 'Keine Paare', 'No pairs')}</p>`));
    } catch (e) { console.error(e); }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('#dayBox [data-don],#dayBox [data-dsort],#dayBox [data-dpo]');
    if (!b) { if (e.target.closest('[data-tab=day]')) setTimeout(window.dayRender, 0); return; }
    if (b.dataset.don) { const on = b.dataset.don === '1'; call({ action: 'settings', patch: { day_on: on } }); if (on) call({ action: 'scan' }); state.day = on ? { on: true, rows: [], up: 0, down: 0 } : { on: false }; }
    else if (b.dataset.dsort) { sort = b.dataset.dsort; try { localStorage.setItem('daySort', sort); } catch {} }
    else if (b.dataset.dpo) { e.stopPropagation(); const r = ((state.day && state.day.rows) || []).find(x => x.symbol === b.dataset.dpo);
      if (window.scrOpenPair) window.scrOpenPair(b.dataset.dpo, r && r.dir ? { dir: r.dir > 0 ? 'CALL' : 'PUT', note: T('день', 'Tag', 'day') + ' ' + (r.pct > 0 ? '+' : '') + r.pct + '%' } : null); return; }
    box().dataset.h = ''; window.dayRender();
  });
  document.addEventListener('toggle', e => { if (e.target && e.target.classList && e.target.classList.contains('dinfo')) openInfo = e.target.open; }, true);
})();
