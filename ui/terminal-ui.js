// 27.12.2026 (user): «Терминал» – three panels like the approved mockup: pairs left, the REAL PocketOption chart in the middle
// (the PocketOption window is docked over #tmSlot by main.js), signals and statistics right. Uses globals of app.js (state, LANG, call, esc).
(function () {
  if (!window.desktop || !window.desktop.termMode) return; // only in the PC app
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  let on = false, mode = 'radar', sent = '';
  let tmFilt = 'all';
  try { mode = localStorage.getItem('tmMode') || 'strat'; if (mode === 'sigs') mode = 'strat'; tmFilt = localStorage.getItem('tmFilt') || 'all'; } catch {}
  let root = null;
  // ---- Gemini assistant (27.12.2026): the key is stored by the engine (never in the page); requests go through the engine ----
  let curSym = '', gmAuto = true, gmBusy = false, gmPause = 0, aiOpen = false, aiKeyOpen = false, chat = [], chatBusy = false, report = null, reportBusy = false;
  try { gmAuto = localStorage.getItem('gmAuto') !== '0'; } catch {}
  const hints = {}, ERR = { no_key: 'введите API-ключ', limit: 'лимит запросов Gemini, попробуйте позже', bad_key: 'Gemini отклонил ключ — проверьте его', net: 'нет интернета или Gemini недоступен', nodata: 'нет свежих свечей по паре', few: 'мало закрытых сигналов для разбора (нужно от 3)', api: 'ошибка Gemini', format: 'ответ Gemini в неверном формате', empty: 'пустой ответ Gemini', model: 'модель Gemini недоступна', desktop: 'доступно только в окне программы на ПК' };
  const gmErr = r => (ERR[r && r.error] || 'ошибка') + (r && r.detail ? ' (' + r.detail + ')' : '');
  let gmFind = { busy: false, res: null };
  function gmFindHtml() {
    const gs = state.geminiStats || { n: 0, w: 0, requests: 0 }, st = state.stats || {};
    const pct = (w, n) => n ? Math.round(100 * w / n) + ' %' : '–';
    const hn = state.gmHunt || {}, on = !!hn.on;
    let h = `<button class="gmfind${on ? ' on' : ''}" data-gmfind="1">${on ? '⏹ Остановить поиск' : '✨ Искать сигнал (Gemini)'}</button>`;
    if (on) h += `<div class="gmres">🔎 ${hn.checking ? 'Gemini проверяет пары…' : 'Сигнала пока нет, жду следующую свечу'}<small>Попытка ${hn.tries}${hn.nextAt ? ' · следующая через ' + Math.max(0, Math.round((hn.nextAt - Date.now()) / 1000)) + ' с' : ''}. Поиск идёт, пока не найдётся сигнал.</small>${hn.note ? `<small>${esc(hn.note)}</small>` : ''}${hn.lastErr ? `<small>⚠ ${esc(gmErr(hn.lastErr))}</small>` : ''}</div>`;
    else if (hn.found && hn.found.length) h += `<div class="gmres"><b>Найдено:</b>${hn.found.map(p => `<div><b class="${p.dir === 'CALL' ? 'tu' : 'td'}">${p.dir === 'CALL' ? '▲' : '▼'}</b> ${esc(p.symbol)} · ${esc(p.confidence)}<br><b>${esc(p.pattern || '')}</b><br><small>${esc(p.reason)}</small></div>`).join('')}<small>Попыток: ${hn.tries}. Вход на следующую свечу.</small></div>`;
    else if (hn.err) h += `<div class="gmres">⚠ ${esc(gmErr(hn.err))}</div>`;
    else if (hn.giveUp) h += `<div class="gmres">За ${hn.tries} попыток сигнала не нашлось. Нажмите ещё раз, чтобы искать дальше.</div>`;
    else if (hn.stopped) h += `<div class="gmres">Поиск остановлен (попыток: ${hn.tries || 0}).</div>`;
    h += `<div class="gmst"><small>Gemini: ${gs.n} закрыто, ${gs.w} побед — ${pct(gs.w, gs.n)}${gs.n < 100 ? ' (мало данных, нужно от 100)' : ''}${(gs.patterns || []).length ? '<br>' + gs.patterns.map(x => esc(x.k) + ': ' + x.w + '/' + x.n).join(' · ') : ''}<br>Остальные стратегии: ${pct(st.wins || 0, st.total || 0)} (${st.total || 0})</small></div>`;
    return h;
  }
  const hasKey = () => !!(state && state.geminiKeySet);
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };

  function build() {
    root = document.createElement('div'); root.id = 'term'; root.hidden = true;
    root.innerHTML = '<aside id="tmL"><div id="tmGm"></div><div class="tmseg" id="tmSeg"></div><div id="tmList"></div></aside>' +
      '<section id="tmC"><div id="tmSlot"></div></section>' +
      '<aside id="tmR"><div id="tmStats"></div><div id="tmSigs"></div><div id="tmDone"></div></aside>';
    document.body.appendChild(root);
    root.addEventListener('click', e => {
      const gf = e.target.closest('[data-gmfind]');
      if (gf) { const hn = state.gmHunt || {}; if (!hn.on && !hasKey()) { call({ action: 'geminiHunt', on: true }); aiOpen = true; aiKeyOpen = true; if (!document.getElementById('tmAi')) aiBuild(); aiDraw(true); return; }
        const want = !hn.on; state.gmHunt = { ...hn, on: want, tries: want ? 0 : hn.tries, found: null, err: null, stopped: !want, checking: want }; termRender();
        Promise.resolve(call({ action: 'geminiHunt', on: want }, 15000)).then(r => { if (want && r && !r.ok) { state.gmHunt = { on: false, err: r }; termRender(); } }); return; }
      const fl = e.target.closest('[data-filt]'); if (fl) { tmFilt = fl.dataset.filt; try { localStorage.setItem('tmFilt', tmFilt); } catch {} termRender(); return; }
      const m = e.target.closest('[data-tm]'); if (m) { mode = m.dataset.tm; try { localStorage.setItem('tmMode', mode); } catch {} termRender(); return; }
      const r = e.target.closest('[data-tsym]'); if (r) { curSym = r.dataset.tsym; call({ action: 'openPO', symbol: r.dataset.tsym, lang: LANG, note: r.dataset.tnote || '' }); }
    });
    root.addEventListener('change', e => {
      const sw = e.target.closest('[data-sw]'), ad = e.target.closest('#tmAdd'); if (!sw && !ad) return;
      const S = state.settings, set = new Set(S.strategies || []);
      if (sw) { sw.checked ? set.add(sw.dataset.sw) : set.delete(sw.dataset.sw); } else { if (!ad.value) return; set.add(ad.value); tmFilt = ad.value; }
      const list = [...set]; state.settings = { ...S, strategies: list }; call({ action: 'settings', patch: { strategies: list } }); termRender();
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
    if (on) { termRender(); setTimeout(dock, 300); setTimeout(dock, 1200); } else { window.desktop.termDock(null); aiOpen = false; const d = document.getElementById('tmAi'); if (d) d.hidden = true; }
  }

  const arrow = d => (d === 'up' || d === 'CALL') ? '<span class="tu">▲</span>' : (d === 'down' || d === 'PUT') ? '<span class="td">▼</span>' : '<span class="t0">–</span>';

  const stratName = (key, o) => { const n = o || (state.settings && (state.settings.allStrategies || []).find(x => x.key === key) || {}).names; return (n && (n[LANG] || n.ru)) || (typeof n === 'string' ? n : '') || key; };
  const sigStrat = s => s.strategy || '?';
  function statBy(key) { const d = state.signals.filter(s => (s.result === 'WIN' || s.result === 'LOSS') && (key === 'all' || sigStrat(s) === key)); const w = d.filter(s => s.result === 'WIN').length; return { n: d.length, w, p: d.length ? Math.round(100 * w / d.length) : null }; }
  function leftHtml() {
    const seg = `<button data-tm="strat" class="${mode === 'strat' ? 'on' : ''}">${T('Стратегии', 'Strategien', 'Strategies')}</button><button data-tm="radar" class="${mode === 'radar' ? 'on' : ''}">${T('Радар', 'Radar', 'Radar')}</button>`;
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
      const S = state.settings || {}, on = S.strategies || [], open = state.signals.filter(s => !s.result);
      const row = (key, name, checked, canToggle) => { const st = statBy(key), n = key === 'all' ? open.length : open.filter(s => sigStrat(s) === key).length;
        return `<div class="tmsr ${tmFilt === key ? 'sel' : ''}">${canToggle ? `<input type="checkbox" data-sw="${esc(key)}" ${checked ? 'checked' : ''} title="Включить или выключить стратегию">` : '<span class="tmsp"></span>'}<button data-filt="${esc(key)}"><b>${esc(name)}</b><small>${n} ${T('откр.', 'offen', 'open')} · ${st.n ? st.p + ' % (' + st.n + ')' : T('нет итогов', 'keine Daten', 'no results')}</small></button></div>`; };
      rows = row('all', T('Все стратегии', 'Alle', 'All strategies'), true, false) + on.map(k => row(k, stratName(k), true, true)).join('') + row('n_gemini', '✨ Gemini', true, false);
      const rest = (S.allStrategies || []).filter(x => !on.includes(x.key));
      if (rest.length) rows += `<select id="tmAdd"><option value="">+ ${T('Включить стратегию…', 'Strategie einschalten…', 'Turn on a strategy…')}</option>${rest.map(x => `<option value="${esc(x.key)}">${esc(stratName(x.key, x.names))}</option>`).join('')}</select>`;
    }
    return { seg, rows };
  }

  function hintHtml(id) {
    if (!hasKey() || !gmAuto) return '';
    const h = hints[id]; if (!h) return '';
    if (h.loading) return '<div class="tmgm">✨ Gemini анализирует…</div>';
    if (h.err) return `<div class="tmgm">✨ Gemini: ${esc(h.err)}</div>`;
    return `<div class="tmgm"><i class="gd ${h.v}"></i> ✨ Gemini: ${esc(h.reason)}</div>`;
  }
  function hintTick() {
    if (!on || !hasKey() || !gmAuto || gmBusy || Date.now() < gmPause) return;
    const s = state.signals.find(x => !x.result && !hints[x.id]); if (!s) return;
    gmBusy = true; hints[s.id] = { loading: true }; termRender();
    Promise.resolve(call({ action: 'gemini', mode: 'verdict', id: s.id, symbol: s.symbol, dir: s.dir }, 25000)).then(r => {
      if (r && r.ok) hints[s.id] = { v: r.verdict, reason: r.reason };
      else { hints[s.id] = { err: (ERR[r && r.error] || 'ошибка') + (r && r.error === 'model' ? ' (404)' : '') }; if (r && (r.error === 'limit' || r.error === 'bad_key')) gmPause = Date.now() + 60000; }
    }).catch(() => { hints[s.id] = { err: ERR.net }; }).finally(() => { gmBusy = false; const k = Object.keys(hints); if (k.length > 200) for (const x of k.slice(0, 50)) delete hints[x]; termRender(); });
  }

  function aiHtml() {
    const key = hasKey()
      ? `<div class="aik"><small>✓ Ключ Gemini сохранён на этом ПК.</small> <a href="#" data-ai="keychg">сменить</a></div>`
      : '';
    const keyForm = (!hasKey() || aiKeyOpen)
      ? `<div class="aikf"><input id="aiKey" type="password" autocomplete="off" placeholder="API Key Gemini"><button data-ai="keypaste">Вставить</button><button data-ai="keysave">Сохранить</button><small>Ключ берётся на <a href="#" data-ai="keylink">aistudio.google.com/app/apikey</a>. Он хранится только на этом ПК. Данные пары (свечи, индикаторы) уходят в Google при каждом запросе.</small></div>` : '';
    const bubbles = chat.map(m => `<div class="aib ${m.me ? 'me' : ''}">${esc(m.text)}</div>`).join('') + (chatBusy ? '<div class="aib">✨ печатает…</div>' : '');
    return `<div class="aih"><b>✨ AI-ассистент</b><button data-ai="close">✕</button></div>${key}${keyForm}
      <label class="aiauto"><input type="checkbox" data-ai="auto" ${gmAuto ? 'checked' : ''}> Авто-подсказки на каждом сигнале</label>
      <button class="aiwide" data-ai="report" ${reportBusy || !hasKey() ? 'disabled' : ''}>${reportBusy ? 'Анализирую…' : '📊 Разобрать текущую сессию'}</button>
      ${report ? `<div class="airep">${esc(report)}</div>` : ''}
      <div class="aichat" id="aiChat">${bubbles}</div>
      <div class="aichips">${['Оцени текущий график', 'Почему много шума?', 'Какую стратегию отключить?'].map(c => `<button data-ai="chip" data-q="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="aiin"><input id="aiQ" placeholder="Спросите про текущий график" ${hasKey() ? '' : 'disabled'}><button data-ai="send">➤</button></div>`;
  }
  function aiDraw(force) {
    const el = document.getElementById('tmAi'); if (!el) return;
    el.hidden = !aiOpen; if (!aiOpen) return;
    const a = document.activeElement; if (!force && el.contains(a) && a.tagName === 'INPUT' && a.type !== 'checkbox') return; // do not break typing
    const keep = { q: (document.getElementById('aiQ') || {}).value || '' };
    el.innerHTML = aiHtml(); const q = document.getElementById('aiQ'); if (q && keep.q) q.value = keep.q;
    const c = document.getElementById('aiChat'); if (c) c.scrollTop = c.scrollHeight;
  }
  async function aiAsk(text) {
    text = String(text || '').trim(); if (!text || chatBusy) return;
    const hist = chat.slice(); chat.push({ me: true, text });
    if (!hasKey()) { chat.push({ text: 'Сначала введите API-ключ Gemini выше.' }); aiDraw(true); return; }
    chatBusy = true; aiDraw(true);
    const sym = curSym || ((state.signals.find(s => !s.result) || {}).symbol) || '';
    const r = await Promise.resolve(call({ action: 'gemini', mode: 'chat', question: text, symbol: sym, history: hist }, 25000)).catch(() => null);
    chat.push({ text: r && r.ok ? r.text : '⚠ ' + gmErr(r) }); chatBusy = false; aiDraw(true);
  }
  function aiBuild() {
    const d = document.createElement('div'); d.id = 'tmAi'; d.hidden = true; document.body.appendChild(d);
    d.addEventListener('click', async e => {
      const b = e.target.closest('[data-ai]'); if (!b) return; e.preventDefault();
      const k = b.dataset.ai;
      if (k === 'close') { aiOpen = false; aiDraw(); }
      else if (k === 'keychg') { aiKeyOpen = true; aiDraw(true); }
      else if (k === 'keypaste') { const i = document.getElementById('aiKey'); if (i) { i.focus(); await paste(i); } }
      else if (k === 'keylink') { window.desktop.openExternal('https://aistudio.google.com/app/apikey'); }
      else if (k === 'keysave') { const i = document.getElementById('aiKey'), v = i ? i.value.trim() : ''; if (!v) return; i.value = ''; await call({ action: 'geminiKey', key: v }); aiKeyOpen = false; for (const x of Object.keys(hints)) delete hints[x]; gmPause = 0; aiDraw(true); }
      else if (k === 'report') { reportBusy = true; report = null; aiDraw(true); const r = await Promise.resolve(call({ action: 'gemini', mode: 'session' }, 55000)).catch(() => null); report = r && r.ok ? r.text : '⚠ ' + gmErr(r); reportBusy = false; aiDraw(true); }
      else if (k === 'chip') aiAsk(b.dataset.q);
      else if (k === 'send') { const q = document.getElementById('aiQ'); const t = q ? q.value : ''; if (q) q.value = ''; aiAsk(t); }
    });
    d.addEventListener('change', e => { const b = e.target.closest('[data-ai="auto"]'); if (b) { gmAuto = b.checked; try { localStorage.setItem('gmAuto', gmAuto ? '1' : '0'); } catch {} termRender(); } });
    // paste fallback: the window has no menu, so Ctrl+V may do nothing – read the clipboard through the app and insert it ourselves
    const paste = async inp => { const t = window.desktop.clipRead ? await window.desktop.clipRead() : ''; if (!t) return; const a = inp.selectionStart == null ? inp.value.length : inp.selectionStart, b = inp.selectionEnd == null ? a : inp.selectionEnd; inp.value = inp.value.slice(0, a) + t + inp.value.slice(b); const c = a + t.length; try { inp.setSelectionRange(c, c); } catch {} };
    d.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М') && e.target.tagName === 'INPUT') { e.preventDefault(); paste(e.target); } });
    d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'aiQ') { const t = e.target.value; e.target.value = ''; aiAsk(t); } });
  }

  function termRender() {
    if (!on || !root || !state) return;
    hintTick();
    const L = leftHtml();
    setHtml(root.querySelector('#tmGm'), gmFindHtml()); setHtml(root.querySelector('#tmSeg'), L.seg); setHtml(root.querySelector('#tmList'), L.rows);
    const st = state.stats || {}, losses = (st.total || 0) - (st.wins || 0);
    setHtml(root.querySelector('#tmStats'), `<div class="tmst"><div><small>${T('Плюсы', 'Gewinne', 'Wins')}</small><b class="tu">${st.wins || 0}</b></div><div><small>${T('Минусы', 'Verluste', 'Losses')}</small><b class="td">${losses}</b></div><div><small>${T('Винрейт', 'Quote', 'Win rate')}</small><b>${st.rate == null ? '–' : st.rate + '%'}</b></div></div>`);
    const f = s => tmFilt === 'all' || sigStrat(s) === tmFilt, fname = tmFilt === 'all' ? T('все стратегии', 'alle', 'all strategies') : (tmFilt === 'n_gemini' ? '✨ Gemini' : stratName(tmFilt));
    const open = state.signals.filter(s => !s.result && f(s)).slice(0, 8);
    setHtml(root.querySelector('#tmSigs'), `<div class="tmh">${T('Открытые сигналы', 'Offene Signale', 'Open signals')} · ${esc(fname)}</div>` + (open.map(s => `<button class="tmsig" data-tsym="${esc(s.symbol)}"><b>${esc(s.name || s.symbol)}</b> ${arrow(s.dir)}<small>${esc(s.strategyName && (s.strategyName[LANG] || s.strategyName.ru) || s.strategy || '')} · ${typeof fmtExp === 'function' ? fmtExp(s.expiry) : (s.expiry || '')}</small>${hintHtml(s.id)}</button>`).join('') || `<div class="tmempty">${T('Сигналов нет', 'Keine Signale', 'No signals')}</div>`));
    const done = state.signals.filter(s => (s.result === 'WIN' || s.result === 'LOSS') && f(s)).slice(0, 10);
    const keys = [...new Set(state.signals.filter(s => s.result === 'WIN' || s.result === 'LOSS').map(sigStrat))].map(k => ({ k, ...statBy(k) })).sort((a, b) => b.n - a.n).slice(0, 8);
    setHtml(root.querySelector('#tmDone'), `<div class="tmh">${T('По стратегиям', 'Nach Strategie', 'By strategy')}</div>` + (keys.map(x => `<div class="tmdn"><span>${esc(x.k === 'n_gemini' ? '✨ Gemini' : stratName(x.k))}</span><span>${x.p} % (${x.n})</span></div>`).join('') || `<div class="tmempty">${T('Итогов пока нет', 'Noch keine', 'No results yet')}</div>`) + `<div class="tmh">${T('Последние результаты', 'Letzte Ergebnisse', 'Recent results')} · ${esc(fname)}</div>` + done.map(s => `<div class="tmdn"><span>${esc(s.name || s.symbol)} ${arrow(s.dir)}</span><span>${s.result === 'WIN' ? '✅' : '❌'}</span></div>`).join(''));
  }
  window.termRender = termRender;
  setInterval(() => { if (on && root && state && state.gmHunt && state.gmHunt.on) setHtml(root.querySelector('#tmGm'), gmFindHtml()); }, 1000);

  function addBtn() {
    const w = document.getElementById('winctl'); if (!w || document.getElementById('termBtn')) return;
    const b = document.createElement('button'); b.id = 'termBtn'; b.textContent = '▦'; b.title = T('Терминал: пары слева, график PocketOption в центре, сигналы справа', 'Terminal', 'Terminal: pairs left, PocketOption chart in the middle, signals right');
    b.addEventListener('click', () => toggle());
    w.insertBefore(b, w.firstChild);
  }
  function addAiBtn() {
    const bar = document.getElementById('bar'); if (!bar || document.getElementById('aiBtn')) return;
    const b = document.createElement('button'); b.id = 'aiBtn'; b.textContent = '✨ AI'; b.title = 'AI-ассистент Gemini';
    b.addEventListener('click', () => { if (!document.getElementById('tmAi')) aiBuild(); aiOpen = !aiOpen; const d = document.getElementById('tmAi'); d.style.top = (bar.offsetHeight || 48) + 'px'; aiDraw(true); });
    const g = bar.querySelector('.gearbtn'); bar.insertBefore(b, g || null);
  }
  addBtn(); addAiBtn(); document.addEventListener('DOMContentLoaded', () => { addBtn(); addAiBtn(); });
})();
