// 27.12.2026 (user): «Терминал» – three panels like the approved mockup: pairs left, the REAL PocketOption chart in the middle
// (the PocketOption window is docked over #tmSlot by main.js), signals and statistics right. Uses globals of app.js (state, LANG, call, esc).
(function () {
  if (!window.desktop || !window.desktop.termMode) return; // only in the PC app
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  let on = false, mode = 'radar', sent = '';
  try { mode = localStorage.getItem('tmMode') || 'radar'; } catch {}
  let root = null;
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };

  function build() {
    root = document.createElement('div'); root.id = 'term'; root.hidden = true;
    root.innerHTML = '<aside id="tmL"><div class="tmseg" id="tmSeg"></div><div id="tmList"></div></aside>' +
      '<section id="tmC"><div id="tmSlot"></div></section>' +
      '<aside id="tmR"><div id="tmStats"></div><div id="tmSigs"></div><div id="tmDone"></div></aside>';
    document.body.appendChild(root);
    root.addEventListener('click', e => {
      const m = e.target.closest('[data-tm]'); if (m) { mode = m.dataset.tm; try { localStorage.setItem('tmMode', mode); } catch {} termRender(); return; }
      const r = e.target.closest('[data-tsym]'); if (r) call({ action: 'openPO', symbol: r.dataset.tsym, lang: LANG, note: r.dataset.tnote || '' });
    });
    new ResizeObserver(dock).observe(root.querySelector('#tmSlot'));
    window.addEventListener('resize', () => setTimeout(dock, 60));
  }

  function dock() {
    if (!on || !root) return;
    const r = root.querySelector('#tmSlot').getBoundingClientRect();
    const rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    const k = JSON.stringify(rect); if (k === sent || rect.w < 200 || rect.h < 200) return; sent = k;
    window.desktop.termDock(rect);
  }

  function toggle(v) {
    if (!root) build();
    root.style.top = (document.getElementById('bar').offsetHeight || 48) + 'px';
    on = v === undefined ? !on : v; root.hidden = !on; document.body.classList.toggle('termon', on); sent = '';
    window.desktop.termMode(on);
    const b = document.getElementById('termBtn'); if (b) b.classList.toggle('on', on);
    if (on) { termRender(); setTimeout(dock, 300); setTimeout(dock, 1200); } else window.desktop.termDock(null);
  }

  const arrow = d => (d === 'up' || d === 'CALL') ? '<span class="tu">▲</span>' : (d === 'down' || d === 'PUT') ? '<span class="td">▼</span>' : '<span class="t0">–</span>';

  function leftHtml() {
    const seg = `<button data-tm="radar" class="${mode === 'radar' ? 'on' : ''}">${T('Радар', 'Radar', 'Radar')}</button><button data-tm="sigs" class="${mode === 'sigs' ? 'on' : ''}">${T('Сигналы', 'Signale', 'Signals')}</button>`;
    let rows = '';
    if (mode === 'radar') {
      const R = state.radar || {};
      if (R.on === false) rows = `<div class="tmempty">${T('Радар выключен: включите его в настройках главного экрана', 'Radar ist aus', 'Radar is off')}</div>`;
      else {
        rows = (R.list || []).map(p => {
          const sub = p.run ? `${T('серия', 'Serie', 'run')} ${p.run}${p.opp ? ' (+' + p.opp + ')' : ''} · ${T('крупных', 'groß', 'big')} ${p.big}` : `${p.big} ${T('из', 'von', 'of')} ${p.n} ${T('крупных', 'groß', 'big')}${p.adx != null ? ' · ADX ' + p.adx : ''}`;
          return `<button class="tmrow" data-tsym="${esc(p.symbol)}" data-tnote="${esc(p.dir === 'up' ? '▲ CALL' : p.dir === 'down' ? '▼ PUT' : '')}"><span><b>${esc(p.name)}</b><small>${sub}</small></span>${arrow(p.dir)}</button>`;
        }).join('') || `<div class="tmempty">${T('Подходящих пар сейчас нет', 'Keine passenden Paare', 'No matching pairs now')}</div>`;
      }
    } else {
      rows = state.signals.filter(s => !s.result).slice(0, 30).map(s => `<button class="tmrow" data-tsym="${esc(s.symbol)}"><span><b>${esc(s.name || s.symbol)}</b><small>${esc(s.strategyName && (s.strategyName[LANG] || s.strategyName.ru) || s.strategy || '')}</small></span>${arrow(s.dir)}</button>`).join('') || `<div class="tmempty">${T('Открытых сигналов нет', 'Keine offenen Signale', 'No open signals')}</div>`;
    }
    return { seg, rows };
  }

  function termRender() {
    if (!on || !root || !state) return;
    const L = leftHtml();
    setHtml(root.querySelector('#tmSeg'), L.seg); setHtml(root.querySelector('#tmList'), L.rows);
    const st = state.stats || {}, losses = (st.total || 0) - (st.wins || 0);
    setHtml(root.querySelector('#tmStats'), `<div class="tmst"><div><small>${T('Плюсы', 'Gewinne', 'Wins')}</small><b class="tu">${st.wins || 0}</b></div><div><small>${T('Минусы', 'Verluste', 'Losses')}</small><b class="td">${losses}</b></div><div><small>${T('Винрейт', 'Quote', 'Win rate')}</small><b>${st.rate == null ? '–' : st.rate + '%'}</b></div></div>`);
    const open = state.signals.filter(s => !s.result).slice(0, 6);
    setHtml(root.querySelector('#tmSigs'), `<div class="tmh">${T('Открытые сигналы', 'Offene Signale', 'Open signals')}</div>` + (open.map(s => `<button class="tmsig" data-tsym="${esc(s.symbol)}"><b>${esc(s.name || s.symbol)}</b> ${arrow(s.dir)}<small>${esc(s.strategyName && (s.strategyName[LANG] || s.strategyName.ru) || s.strategy || '')} · ${typeof fmtExp === 'function' ? fmtExp(s.expiry) : (s.expiry || '')}</small></button>`).join('') || `<div class="tmempty">${T('Сигналов нет', 'Keine Signale', 'No signals')}</div>`));
    const done = state.signals.filter(s => s.result === 'WIN' || s.result === 'LOSS').slice(0, 10);
    setHtml(root.querySelector('#tmDone'), `<div class="tmh">${T('Последние результаты', 'Letzte Ergebnisse', 'Recent results')}</div>` + done.map(s => `<div class="tmdn"><span>${esc(s.name || s.symbol)} ${arrow(s.dir)}</span><span>${s.result === 'WIN' ? '✅' : '❌'}</span></div>`).join(''));
  }
  window.termRender = termRender;

  function addBtn() {
    const w = document.getElementById('winctl'); if (!w || document.getElementById('termBtn')) return;
    const b = document.createElement('button'); b.id = 'termBtn'; b.textContent = '▦'; b.title = T('Терминал: пары слева, график PocketOption в центре, сигналы справа', 'Terminal', 'Terminal: pairs left, PocketOption chart in the middle, signals right');
    b.addEventListener('click', () => toggle());
    w.insertBefore(b, w.firstChild);
  }
  addBtn(); document.addEventListener('DOMContentLoaded', addBtn);
})();
