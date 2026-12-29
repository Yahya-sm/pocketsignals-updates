// 06.12.2026 (user): new main screen. Compact top (Demo/Real + balance + my trades in one strip), then small module cards:
// Radar, Patterns, Screener, Stairs and one card per switched-on strategy. A tap opens that module over the whole screen;
// the opened module is the ACTIVE one – only it rings, notifies and switches the PocketOption chart (window.psModOn), the
// others keep computing for their cards but stay silent. Back arrow / «Главная» = cards again (the active module stays).
// Bottom bar: Главная · Журнал (with «День») · Лаборатория (Каталог, Бэктест, Риск). Uses the globals of app.js.
(function () {
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  let mod = null, view = 'home';
  try { mod = localStorage.getItem('psMod') || null; } catch {}
  // 07.12.2026 (user): notifications / sounds / chart switching ONLY from the opened strategy. «←» / «Главная» closes it = silence.
  // Leaving the app (screen off, closed) keeps it open: it goes on notifying and the next start opens it again.
  // 13.12.2026 (user): «Избранное» – own mix of radar, single patterns, screener, stairs, trend-pullback and strategies in one
  // block. While it is open, exactly the chosen ones ring and switch the chart.
  let fav = []; try { fav = JSON.parse(localStorage.getItem('psFav') || '[]'); } catch {}
  let favPick = false;
  if (fav.includes('pat:soldiers')) fav = fav.map(x => x === 'pat:soldiers' ? 'sold' : x); // 14.12.2026: now a strategy of its own
  window.psModOn = k => mod === k || (mod === 'gm' && (k === 'strat:n_gemini' || k === 'strat:n_claude')) || (mod === 'fav' && (k === 'pat' ? fav.some(x => x.startsWith('pat:')) : fav.includes(k)));
  // 14.12.2026 (user: no more buttons): in «Избранное» the one general setting «switch PocketOption» covers every chosen source
  window.psFavAuto = () => mod === 'fav' && !!(typeof state !== 'undefined' && state && state.settings && state.settings.auto_po);
  window.psFavPats = () => mod === 'fav' ? fav.filter(x => x.startsWith('pat:')).map(x => x.slice(4)) : null;
  window.psStrat = null;
  // 06.12.2026 (user): live minutes:seconds since the signal (0:07, 2:35 …), over an hour h:mm:ss
  const ago = ms => { if (!ms) return ''; const t = Math.max(0, Math.floor((Date.now() - ms) / 1000)), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = String(t % 60).padStart(2, '0'); return '⏱ ' + (h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`); };
  const tfName = m => m < 1 ? `${m * 60}${LANG === 'ru' ? 'с' : 's'}` : `M${m}`; // 14.12.2026: 15 / 30 s candles
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
  const GROUPS = { history: ['history', 'day'], catalog: ['catalog', 'backtest', 'risk'] };
  const groupOf = tab => Object.keys(GROUPS).find(g => GROUPS[g].includes(tab)) || tab;

  // 10.12.2026 (user): ⏻ on every card. A strategy switched off here keeps its (grey) card, so it can be switched on again.
  let offStr = []; try { offStr = JSON.parse(localStorage.getItem('psOffStrats') || '[]'); } catch {}
  const pwrTip = on => on ? T('Выключить', 'Ausschalten', 'Switch off') : T('Включить', 'Einschalten', 'Switch on');
  function toggle(k) {
    const m = mods().find(x => x.k === k); if (!m) return; const on = !m.on;
    if (k.startsWith('strat:')) {
      const key = k.slice(6), list = new Set(state.settings.strategies || []);
      if (on) list.add(key); else list.delete(key);
      offStr = offStr.filter(x => x !== key); if (!on) offStr.push(key);
      try { localStorage.setItem('psOffStrats', JSON.stringify(offStr)); } catch {}
      state.settings.strategies = [...list]; call({ action: 'settings', patch: { strategies: [...list] } });
    } else {
      const f = { bigc: 'big_on', sold: 'sold_on', radar: 'radar_on', pat: 'pat_on', scr: 'scr_on', stairs: 'stair_on', mtf: 'mtf_on', ext: 'ext_on' }[k]; if (!f) return;
      // screener and stairs: always send both, so switching one never takes the other along
      const S0 = state.screener || {}, both = { scr_on: !!S0.on, stair_on: !!S0.stairsOn };
      if (f === 'scr_on' || f === 'stair_on') both[f] = on;
      call({ action: 'settings', patch: f === 'scr_on' || f === 'stair_on' ? both : { [f]: on } });
      if (f === 'radar_on' && state.radar) state.radar = { ...state.radar, on, list: [] };
      if (f === 'pat_on' && state.patRadar) state.patRadar = { ...state.patRadar, on, list: [] };
      if (f === 'big_on' && state.patRadar) state.patRadar = { ...state.patRadar, bigc: { ...state.patRadar.bigc, on, list: [] } };
      if (f === 'sold_on' && state.patRadar) state.patRadar = { ...state.patRadar, sold: { ...state.patRadar.sold, on, list: [] } };
      if (f === 'mtf_on' && state.mtf) state.mtf = { ...state.mtf, on };
      if (f === 'ext_on' && state.ext) state.ext = { ...state.ext, on };
      if (f === 'scr_on' || f === 'stair_on') state.screener = { ...S0, on: both.scr_on, stairsOn: both.stair_on, rows: S0.rows || [], matrix: S0.matrix || [], list: S0.list || [], tfs: S0.tfs || [], pairs: S0.pairs || [], fresh: S0.fresh || [], stairs: both.stair_on ? S0.stairs : { tf: 'M1', rows: [] } };
    }
    if (on) call({ action: 'scan' });
    renderBar(); renderCards();
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-hpwr]'); if (!b || !state) return; e.preventDefault(); e.stopImmediatePropagation(); toggle(b.dataset.hpwr); }, true);

  // 11.12.2026 (user): one button in every opened module – back to the settings that give many signals.
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-hdef]'); if (!b || !state) return; e.preventDefault(); e.stopImmediatePropagation();
    const k = b.dataset.hdef;
    if (!confirm(T(`«${nameOf(k)}»: вернуть настройки по умолчанию (много сигналов)? Ваши настройки строгости сбросятся.`, `«${nameOf(k)}»: Standard-Einstellungen (viele Signale) wiederherstellen?`, `«${nameOf(k)}»: restore the default settings (many signals)?`))) return;
    call(k.startsWith('strat:') ? { action: 'resetStrategy', name: k.slice(6) } : { action: 'resetModule', name: k });
    try { toast(T('Настройки по умолчанию включены', 'Standard wiederhergestellt', 'Defaults restored')); } catch {}
  }, true);

  // 27.12.2026 (user): every strategy has its own ⇄ – the PocketOption chart switches only on signals of the strategies where it is on
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-hauto]'); if (!b || !state) return; e.preventDefault(); e.stopImmediatePropagation();
    const k = b.dataset.hauto, S0 = state.settings || (state.settings = {}); let patch;
    if (k === 'sold') { S0.sold_auto = !S0.sold_auto; patch = { sold_auto: S0.sold_auto }; }
    else if (k === 'bigc') { S0.big_auto = !S0.big_auto; patch = { big_auto: S0.big_auto }; }
    else { const n = k.slice(6), set = new Set(S0.strat_auto || []); if (set.has(n)) set.delete(n); else set.add(n); S0.strat_auto = [...set]; patch = { strat_auto: S0.strat_auto }; }
    call({ action: 'settings', patch });
    if (typeof toast === 'function') toast(T('Автопереключение графика', 'Auto-Wechsel', 'Auto chart switch') + ': ' + ((k === 'sold' ? S0.sold_auto : k === 'bigc' ? S0.big_auto : (S0.strat_auto || []).includes(k.slice(6))) ? T('вкл', 'an', 'on') : T('выкл', 'aus', 'off')));
    renderBar();
  }, true);
  // 10.12.2026 (user): every strategy can also be removed from the main screen (✕ on a switched-off card) and brought back.
  let gone = []; try { gone = JSON.parse(localStorage.getItem('psGone') || '[]'); } catch {}
  let goneOpen = false; // 17.12.2026 (user): the removed list is folded away
  document.addEventListener('click', e => {
    if (!(e.target.closest && e.target.closest('[data-hgone]'))) return; e.preventDefault(); e.stopImmediatePropagation();
    goneOpen = !goneOpen; renderCards();
  }, true);
  const saveGone = () => { try { localStorage.setItem('psGone', JSON.stringify(gone)); } catch {} };
  document.addEventListener('click', e => {
    const d = e.target.closest && e.target.closest('[data-hdel],[data-hadd]'); if (!d || !state) return; e.preventDefault(); e.stopImmediatePropagation();
    if (d.dataset.hdel) gone = [...gone.filter(x => x !== d.dataset.hdel), d.dataset.hdel];
    else { const k = d.dataset.hadd; gone = gone.filter(x => x !== k); const m = mods().find(x => x.k === k); if (m && !m.on) toggle(k); }
    saveGone(); renderCards();
  }, true);

  function mods() {
    const s = state.settings || {}, R = state.radar || { list: [] }, P = state.patRadar || { list: [] }, S = state.screener || {}, St = S.stairs || { rows: [] };
    const off = T('выключен', 'aus', 'off'), arrow = d => d > 0 || d === 'up' ? '▲' : '▼';
    const out = [
      { k: 'radar', ic: '◎', name: T('Радар', 'Radar', 'Radar'), on: R.on !== false, n: R.on === false ? 0 : R.list.length,
        l1: R.on === false ? off : `${R.list.length} ${T('пар с рывком', 'Paare mit Schub', 'pairs moving')}`, l2: R.list[0] ? `${R.list[0].name} ${R.list[0].dir ? arrow(R.list[0].dir) : ''}` : '' },
      { k: 'pat', ic: '◇', name: T('Паттерны', 'Muster', 'Patterns'), on: P.on !== false, n: P.on === false ? 0 : P.list.length,
        l1: P.on === false ? off : `${P.list.length} ${T('паттернов', 'Muster', 'patterns')}`, l2: P.list[0] ? `${P.list[0].name} ${arrow(P.list[0].dir)} ${LANG === 'ru' ? P.list[0].ru : P.list[0].en}` : '' },
      { k: 'scr', ic: '▦', name: T('Скринер', 'Screener', 'Screener'), on: !!S.on, n: S.on ? (S.fresh || []).length : 0,
        l1: !S.on ? off : `${(S.fresh || []).length} ${T('сигналов перекоса', 'Signale', 'skew signals')}`, l2: (() => { const f = (S.fresh || [])[(S.fresh || []).length - 1]; return f ? `${f.name} ${arrow(f.dir)} ${f.dir > 0 ? f.pct : 100 - f.pct}%` : ''; })() },
      { k: 'stairs', ic: '⟋', name: T('Лесенка', 'Treppe', 'Stairs'), on: !!S.stairsOn, n: S.stairsOn ? St.rows.length : 0,
        l1: !S.stairsOn ? off : `${St.rows.length} ${T('лесенок', 'Treppen', 'stairs')} · ${St.tf || 'M1'}`, l2: S.stairsOn && St.rows[0] ? `${St.rows[0].name} ${arrow(St.rows[0].dir)}` : '' },
    ];
    { const D = P.sold || { list: [] }, f = D.list[0];
      out.splice(2, 0, { k: 'sold', ic: '♜', name: T('Три солдата', 'Drei Soldaten', 'Three soldiers'), on: !!D.on, n: D.on ? D.list.length : 0,
        l1: !D.on ? off : `${D.list.length} ${T('сигналов', 'Signale', 'signals')} · ${tfName(D.tf || 1)}`, l2: f ? `${f.name} ${arrow(f.dir)}` : '' }); }
    { const D = P.bigc || { list: [] }, f = D.list[0];
      out.splice(3, 0, { k: 'bigc', ic: '▮', name: T('Большая свеча', 'Große Kerze', 'Big candle'), on: !!D.on, n: D.on ? D.list.length : 0,
        l1: !D.on ? off : `${D.list.length} ${T('сигналов', 'Signale', 'signals')} · ${tfName(D.tf || 1)}`, l2: f ? `${f.name} ${arrow(f.dir)}` : '' }); }
    { const M = state.mtf || {}, L = (M.log || [])[0], ready = (M.rows || []).filter(r => r.state === 'READY_TO_TRIGGER').length, trend = (M.rows || []).filter(r => r.htfDir).length;
      out.splice(4, 0, { k: 'mtf', ic: '⤴', name: T('Тренд → откат', 'Trend → Rücksetzer', 'Trend → pullback'), on: !!M.on, n: M.on ? ready : 0,
        l1: !M.on ? off : `S${M.strict} · ${trend} ${T('в тренде', 'im Trend', 'trending')} · ${ready} ${T('готовы', 'bereit', 'ready')}`,
        l2: L ? `${L.name} ${L.dir === 'CALL' ? '▲' : '▼'} ${L.score}/10 · ${ago(L.t)}` : '' }); }
    { const X = state.ext || {}, L = (X.log || [])[0], fresh = (X.log || []).filter(e => Date.now() - e.t < (e.tf || 1) * 60000).length;
      out.splice(5, 0, { k: 'ext', ic: '↩', name: T('Разворот от экстремума', 'Umkehr vom Extrem', 'Extreme reversal'), on: !!X.on, n: X.on ? fresh : 0,
        l1: !X.on ? off : `M${X.tf} · ${T('глубина', 'Tiefe', 'depth')} ${(X.P || {}).depth} ATR`, l2: L ? `${L.name} ${L.dir === 'CALL' ? '▲' : '▼'} · ${ago(L.t)}` : '' }); }
    const act = s.strategies || [];
    for (const k of [...act, ...offStr.filter(x => !act.includes(x) && (s.allStrategies || []).some(m => m.key === x))]) {
      const on = act.includes(k);
      const m = (s.allStrategies || []).find(x => x.key === k) || {};
      const nm = (m.names && (m.names[LANG] || m.names.ru)) || m.name || k;
      const sig = (state.signals || []).filter(x => x.strategy === k), open = sig.filter(x => !x.result);
      out.push({ k: 'strat:' + k, ic: '↗', name: nm, on, n: on ? open.length : 0,
        l1: !on ? off : open.length ? `${open.length} ${T('активных сигналов', 'aktive Signale', 'active signals')}` : T('ждёт сигнал', 'wartet', 'waiting'),
        l2: sig[0] ? `${sig[0].name} ${sig[0].dir === 'CALL' ? '▲' : '▼'} · ${ago(sig[0].created)}` : '' });
    }
    return out;
  }
  const nameOf = k => k === 'fav' ? T('Избранное', 'Favoriten', 'Favourites') : k === 'ml' ? T('Поиск сигнала', 'Signalsuche', 'Find signal') : k === 'gm' ? '✨ Gemini' : k === 'obs' ? T('Наблюдение', 'Beobachtung', 'Watch') : (mods().find(m => m.k === k) || { name: '' }).name;

  // Everything that can be a favourite: the modules, every pattern on its own, every strategy.
  function favSources() {
    const P = state.patRadar || {}, pats = (P.all || []).map(p => ({ k: 'pat:' + p.id, name: (LANG === 'ru' ? p.ru : p.en) || p.id, on: P.on !== false && (P.ids || []).includes(p.id) }));
    const other = mods().filter(m => m.k !== 'pat');
    return [{ title: T('Разделы', 'Module', 'Modules'), list: other.filter(m => !m.k.startsWith('strat:')) },
      { title: T('Паттерны', 'Muster', 'Patterns'), list: pats },
      { title: T('Стратегии', 'Strategien', 'Strategies'), list: other.filter(m => m.k.startsWith('strat:')) }];
  }
  function favItems() {
    const out = [], now = Date.now(), has = k => fav.includes(k);
    const add = (src, sym, name, dir, at, extra, end, k, ki) => out.push({ end: end || 0, src, sym, name, dir: dir === 'up' || dir === 'CALL' || dir > 0 ? 'CALL' : 'PUT', at: at || 0, extra: extra || '', k: k || null, ki: ki >= 0 ? ki : -1 });
    const P = state.patRadar || {};
    for (const p of P.on !== false ? P.list || [] : []) if (has('pat:' + p.id)) add(LANG === 'ru' ? p.ru : p.en, p.symbol, p.name, p.dir, p.pre ? now : (p.at || 0) * 1000, p.pre ? '⚡' : '', p.pre ? p.at : p.at + (p.tf || 1) * 60, p.k, p.ki);
    if (has('sold')) for (const p of (P.sold || {}).list || []) add(T('Три солдата', 'Drei Soldaten', 'Three soldiers'), p.symbol, p.name, p.dir, p.pre ? now : (p.at || 0) * 1000, p.pre ? '⚡' : '', p.pre ? p.at : p.at + (p.tf || 1) * 60, p.k, p.ki);
    if (has('bigc')) for (const p of (P.bigc || {}).list || []) add(T('Большая свеча', 'Große Kerze', 'Big candle'), p.symbol, p.name, p.dir, p.pre ? now : (p.at || 0) * 1000, p.pre ? '⚡' : '', p.pre ? p.at : p.at + (p.tf || 1) * 60, p.k, p.ki);
    const R = state.radar || {};
    if (has('radar') && R.on !== false) for (const p of R.list || []) if (p.dir) add(T('Радар', 'Radar', 'Radar'), p.symbol, p.name, p.dir, (p.since || 0) * 1000, p.early ? '⚡' : '', p.early ? p.last + 60 : 0, p.k, p.ki);
    const S = state.screener || {};
    if (has('scr') && S.on) for (const f of S.fresh || []) add(T('Скринер', 'Screener', 'Screener'), f.symbol, f.name, f.dir, f.at || f.t);
    if (has('stairs') && S.stairsOn) for (const r of (S.stairs || {}).rows || []) add(T('Лесенка', 'Treppe', 'Stairs'), r.symbol, r.name, r.dir, 0);
    const M = state.mtf || {};
    if (has('mtf') && M.on) for (const e of M.log || []) if (now - e.t < 180000) add(T('Тренд → откат', 'Trend → Rücksetzer', 'Trend → pullback'), e.symbol, e.name, e.dir, e.t, `${e.score}/10`, e.t / 1000 + 60);
    const X2 = state.ext || {};
    if (has('ext') && X2.on) for (const e of X2.log || []) if (now - e.t < (e.tf || 1) * 60000) add(T('Разворот', 'Umkehr', 'Reversal'), e.symbol, e.name, e.dir, e.t, `M${e.tf}`, e.t / 1000 + (e.tf || 1) * 60);
    for (const g of state.signals || []) if (!g.result && has('strat:' + g.strategy)) { const mk = g.m1 && Array.isArray(g.m1.k) ? g.m1.k.slice(-20).map(q => [q[1], q[2], q[3], q[4]]) : null; add(nameOf('strat:' + g.strategy), g.symbol, g.name, g.dir, g.created, '', (g.created || 0) / 1000 + (g.expiry || 60), mk, mk ? mk.length - 1 : -1); }
    return out.filter(i => !i.end || i.end * 1000 > now).sort((a, b) => b.at - a.at).slice(0, 60);
  }
  // 14.12.2026 (user): the screen of the strategy «Три солдата» – its settings and its signals only
  let soldOpen = false;
  function renderSold() {
    const el = document.getElementById('soldBox'); if (!el || !state || view !== 'mod' || mod !== 'sold') return;
    const D = (state.patRadar || {}).sold; if (!D) return;
    const step = (label, k, v, d, min, max) => `<label class="soldrow"><span>${label}</span><span class="numbox"><button type="button" class="nb" data-soldk="${k}" data-soldv="${Math.max(min, +(v - d).toFixed(1))}">−</button><b class="rv">${v}</b><button type="button" class="nb" data-soldk="${k}" data-soldv="${Math.min(max, +(v + d).toFixed(1))}">+</button></span></label>`;
    const tg = (label, k, on) => `<label class="soldrow"><span>${label}</span><button type="button" class="chip mini${on ? ' active' : ''}" data-soldk="${k}" data-soldb="${on ? 0 : 1}">${on ? T('Вкл', 'An', 'On') : T('Выкл', 'Aus', 'Off')}</button></label>`;
    const set = `<details class="zsmd soldset"${soldOpen ? ' open' : ''} data-soldset="1"><summary>⚙ ${T('Настройки', 'Einstellungen', 'Settings')} · ${tfName(D.tf)}</summary>
      <label class="soldrow"><span>${T('Таймфрейм', 'Zeitrahmen', 'Timeframe')}</span><span>${[0.25, 0.5, 1, 2, 3, 4, 5].map(m => `<button type="button" class="chip mini${D.tf === m ? ' active' : ''}" data-soldk="sold_tf" data-soldv="${m}">${tfName(m)}</button>`).join('')}</span></label>
      ${step(T('Свечей подряд', 'Kerzen in Folge', 'Candles in a row'), 'pat_sold_n', D.n || 3, 1, 1, 8)}
      ${D.tf < 1 ? '' : step(T('Сигнал за … секунд до закрытия последней свечи (0 = после)', 'Signal … Sekunden vor Schluss (0 = danach)', 'Signal … seconds before close (0 = after)'), 'pat_sold_early', D.early, 1, 0, 30)}
      ${step(T('Импульсная свеча: тело от … ATR', 'Impulskerze ab … ATR', 'Impulse candle from … ATR'), 'pat_sold_atr', D.atr, 0.1, 0.1, 5)}
      ${step(T('Из них импульсных, минимум', 'davon Impulskerzen, mind.', 'of them impulse, at least'), 'pat_sold_big', D.big, 1, 0, D.n || 3)}
      ${tg(T('Сигнал на разворот (выкл = по движению)', 'Umkehrsignal', 'Reversal signal'), 'pat_sold_rev', D.rev)}
      ${D.rev ? step(T('Разворот: последняя свеча минимум во столько раз больше средней (0 = выкл)', 'Umkehr: letzte Kerze mindestens … × Durchschnitt (0 = aus)', 'Reversal: last candle at least … × average (0 = off)'), 'pat_sold_third', D.third || 0, 0.5, 0, 4) : ''}
      ${D.rev ? tg(T('Разворот только у уровня (верх / низ за 60 свечей)', 'Umkehr nur an einer Marke (60 Kerzen)', 'Reversal only at a level (60 candles)'), 'pat_sold_chk', D.chk) : ''}
      ${tg(T('Звук и уведомление', 'Ton und Meldung', 'Sound and notification'), 'sold_alert', D.alert)}</details>`;
    const rows = D.list.map(p => `<button type="button" class="favrow" data-favpo="${esc(p.symbol)}" data-favdir="${p.dir === 'up' ? 'CALL' : 'PUT'}"><b class="${p.dir === 'up' ? 'CALL' : 'PUT'}">${p.dir === 'up' ? '▲ CALL' : '▼ PUT'}</b><span>${esc(p.name)}<small>${p.payout ? p.payout + '%' : ''}${p.pre ? ` · ⚡ ${T('до закрытия свечи', 'bis Kerzenschluss', 'until candle close')}` : ''}</small></span><em>${p.pre ? `<b class="rcd favcd" data-cd="${p.at}">${cdText(p.at)}</b>` : ago(p.at * 1000)}</em></button>`).join('')
      || `<p class="empty">${D.on ? T('Сейчас сигналов нет', 'Zurzeit keine Signale', 'No signals right now') : T('Стратегия выключена', 'Ausgeschaltet', 'Switched off')}</p>`;
    setHtml(el, set + `<div class="favlist">${rows}</div>`);
  }
  // 16.12.2026 (user): the screen of the strategy «Большая свеча»
  function renderBig() {
    const el = document.getElementById('bigBox'); if (!el || !state || view !== 'mod' || mod !== 'bigc') return;
    const D = (state.patRadar || {}).bigc; if (!D) return;
    const step = (label, k, v, d, min, max) => `<label class="soldrow"><span>${label}</span><span class="numbox"><button type="button" class="nb" data-soldk="${k}" data-soldv="${Math.max(min, +(v - d).toFixed(1))}">−</button><b class="rv">${v}</b><button type="button" class="nb" data-soldk="${k}" data-soldv="${Math.min(max, +(v + d).toFixed(1))}">+</button></span></label>`;
    const set = `<details class="zsmd soldset"${bigOpen ? ' open' : ''} data-bigset="1"><summary>⚙ ${T('Настройки', 'Einstellungen', 'Settings')} · ${tfName(D.tf)} · ${D.x}×</summary>
      <label class="soldrow"><span>${T('Таймфрейм', 'Zeitrahmen', 'Timeframe')}</span><span>${[0.25, 0.5, 1, 2, 3, 4, 5].map(m => `<button type="button" class="chip mini${D.tf === m ? ' active' : ''}" data-soldk="big_tf" data-soldv="${m}">${tfName(m)}</button>`).join('')}</span></label>
      ${step(T('Размер свечи: во сколько раз больше средней', 'Kerzengröße: … × Durchschnitt', 'Candle size: … × average'), 'big_x', D.x, 0.1, 1, 6)}
      ${D.tf < 1 ? '' : step(T('Сигнал за … секунд до закрытия свечи (0 = после)', 'Signal … Sekunden vor Schluss (0 = danach)', 'Signal … seconds before close (0 = after)'), 'big_early', D.early, 1, 0, 30)}
      <label class="soldrow"><span>${T('Звук и уведомление', 'Ton und Meldung', 'Sound and notification')}</span><button type="button" class="chip mini${D.alert ? ' active' : ''}" data-soldk="big_alert" data-soldb="${D.alert ? 0 : 1}">${D.alert ? T('Вкл', 'An', 'On') : T('Выкл', 'Aus', 'Off')}</button></label></details>`;
    const rows = D.list.map(p => `<button type="button" class="favrow" data-favpo="${esc(p.symbol)}" data-favdir="${p.dir === 'up' ? 'CALL' : 'PUT'}"><b class="${p.dir === 'up' ? 'CALL' : 'PUT'}">${p.dir === 'up' ? '▲ CALL' : '▼ PUT'}</b><span>${esc(p.name)}<small>${p.payout ? p.payout + '%' : ''}${p.pre ? ` · ⚡ ${T('до закрытия свечи', 'bis Kerzenschluss', 'until candle close')}` : ''}</small></span><em>${p.pre ? `<b class="rcd favcd" data-cd="${p.at}">${cdText(p.at)}</b>` : ago(p.at * 1000)}</em></button>`).join('')
      || `<p class="empty">${D.on ? T('Сейчас сигналов нет', 'Zurzeit keine Signale', 'No signals right now') : T('Стратегия выключена', 'Ausgeschaltet', 'Switched off')}</p>`;
    setHtml(el, set + `<div class="favlist">${rows}</div>`);
  }
  let bigOpen = false;
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-soldk]'); if (!b || !state) return; e.preventDefault();
    const k = b.dataset.soldk, v = b.dataset.soldb !== undefined ? b.dataset.soldb === '1' : +b.dataset.soldv;
    if (k.startsWith('vol_')) { if (state.vol) state.vol = { ...state.vol, cfg: { ...(state.vol.cfg || {}), [k.slice(4)]: v } }; call({ action: 'settings', patch: { [k]: v } }); renderVol(); return; } // «Рынок» block (21.12.2026)
    const f = { sold_tf: 'tf', pat_sold_early: 'early', pat_sold_atr: 'atr', pat_sold_big: 'big', pat_sold_rev: 'rev', pat_sold_chk: 'chk', pat_sold_third: 'third', pat_sold_n: 'n', sold_alert: 'alert' }[k];
    if (k.startsWith('big_')) { state.patRadar = { ...state.patRadar, bigc: { ...state.patRadar.bigc, [k.slice(4)]: v } }; call({ action: 'settings', patch: { [k]: v } }); renderBig(); return; }
    state.patRadar = { ...state.patRadar, sold: { ...state.patRadar.sold, [f]: v } }; call({ action: 'settings', patch: { [k]: v } }); renderSold();
  });
  document.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.soldset) soldOpen = e.target.open; if (e.target.dataset && e.target.dataset.bigset) bigOpen = e.target.open; if (e.target.dataset && e.target.dataset.volset) volOpen = e.target.open; }, true);

  const favTf = {}, favM1 = {}; // chart timeframe per row (0 = the signal's own candles) and fetched M1 per pair
  function favAgg(k, tf) { const sec = tf * 60, out = []; for (const [t, o, h, l, c] of k) { const b = Math.floor(t / sec); const q = out[out.length - 1]; if (q && q.b === b) { q.h = Math.max(q.h, h); q.l = Math.min(q.l, l); q.c = c; } else out.push({ b, o, h, l, c }); } return out.slice(-20).map(q => [q.o, q.h, q.l, q.c]); }
  const favOpen = new Set(); // rows whose chart is unfolded (survives redraws)
  function renderFav() {
    const el = document.getElementById('favBox'); if (!el || !state || view !== 'mod' || mod !== 'fav') return;
    const pick = favPick || !fav.length;
    const chips = !pick ? '' : favSources().map(g => `<small>${g.title}</small><div class="favchips">${g.list.map(x => `<button type="button" class="chip mini${fav.includes(x.k) ? ' active' : ''}${x.on ? '' : ' favoff'}" data-favk="${esc(x.k)}">${fav.includes(x.k) ? '★ ' : ''}${esc(x.name)}</button>`).join('')}</div>`).join('')
      + `<p class="favnote">${T('Бледные сейчас выключены – при выборе включатся сами.', 'Blasse sind in ihrem Modul ausgeschaltet.', 'Faded ones are switched off in their own module.')}</p>`;
    const items = favItems();
    const rows = items.map(i => { let fk = i.sym + '|' + i.src, ch = i.k && i.ki >= 0 && typeof patChart === 'function' ? patChart({ k: i.k, ki: i.ki, dir: i.dir === 'CALL' ? 'up' : 'down' }) : '', op = favOpen.has(fk), tf = favTf[fk] || 0, M = tf && favM1[i.sym] ? favAgg(favM1[i.sym].k, tf) : null; if (M) ch = patChart({ k: M, ki: M.length - 1, dir: i.dir === 'CALL' ? 'up' : 'down' }); const tabs = [0, 1, 2, 3, 5, 15].map(x => `<button type="button" data-favtf="${esc(fk)}" data-tfv="${x}" data-fsym="${esc(i.sym)}" class="${x === tf ? 'on' : ''}">${x ? 'M' + x : T('сигнал', 'Signal', 'signal')}</button>`).join(''); return `<div class="favitem"><div class="favln"><button type="button" class="favrow" data-favpo="${esc(i.sym)}" data-favdir="${i.dir}"><b class="${i.dir}">${i.dir === 'CALL' ? '▲' : '▼'} ${i.dir}</b><span>${esc(i.name)}<small>${esc(i.src)}${i.extra ? ' · ' + esc(i.extra) : ''}</small></span><em>${i.extra === '⚡' && i.end ? `<b class="rcd favcd" data-cd="${i.end}">${cdText(i.end)}</b>` : i.at ? ago(i.at) : ''}</em></button>${ch ? `<button type="button" class="favchev${op ? ' on' : ''}" data-favchev="${esc(fk)}" title="${T('График', 'Chart', 'Chart')}">▾</button>` : ''}</div>${ch && op ? `<div class="favchart"><div class="favtfs">${tabs}</div>${ch}</div>` : ''}</div>`; }).join('')
      || `<p class="empty">${fav.length ? T('Сейчас по выбранному сигналов нет', 'Zurzeit keine Signale', 'No signals right now') : T('Отметьте выше, что отслеживать', 'Oben auswählen', 'Choose above what to watch')}</p>`;
    setHtml(el, `<button type="button" class="chip mini" data-favpick="1">⚙ ${pick && fav.length ? T('Готово', 'Fertig', 'Done') : T('Выбрать', 'Auswählen', 'Choose')} (${fav.length})</button>${chips}<div class="favlist">${rows}</div>`);
  }
  document.addEventListener('click', e => {
    const k = e.target.closest && e.target.closest('[data-favk]');
    if (k) { const v = k.dataset.favk; const adding = !fav.includes(v); fav = adding ? [...fav, v] : fav.filter(x => x !== v); favPick = true;
      // 24.12.2026 (user): choosing a switched-off strategy / section in Favourites switches it on everywhere, no trip to its own section
      if (adding) { try { const mm = v.startsWith('pat:') ? mods().find(x => x.k === 'pat') : mods().find(x => x.k === v); if (mm && !mm.on) toggle(mm.k); } catch {} } try { localStorage.setItem('psFav', JSON.stringify(fav)); } catch {} renderFav(); return; }
    if (e.target.closest && e.target.closest('[data-favpick]')) { favPick = !favPick && !!fav.length; renderFav(); return; }
    const ft = e.target.closest && e.target.closest('[data-favtf]'); if (ft) { favTf[ft.dataset.favtf] = +ft.dataset.tfv; const sy = ft.dataset.fsym; if (+ft.dataset.tfv) call({ action: 'favCandles', symbol: sy }).then(r => { if (r && r.ok && r.k && r.k.length) { favM1[sy] = { k: r.k }; renderFav(); } }); renderFav(); return; }
    const cv = e.target.closest && e.target.closest('[data-favchev]'); if (cv) { const k = cv.dataset.favchev; favOpen.has(k) ? favOpen.delete(k) : favOpen.add(k); renderFav(); return; }
    const r = e.target.closest && e.target.closest('[data-favpo]');
    if (r && r.classList.contains('volrow')) { const l = ((state.vol && state.vol.top) || []).map(x => x.symbol), i = l.indexOf(r.dataset.favpo); volNav = i >= 0 ? { list: l, i } : null; }
    if (r && window.scrOpenPair) window.scrOpenPair(r.dataset.favpo, { dir: r.dataset.favdir, note: mod === 'bigc' ? T('большая свеча', 'große Kerze', 'big candle') : mod === 'sold' ? T('три солдата', 'drei Soldaten', 'three soldiers') : T('избранное', 'Favorit', 'favourite'), sec: 60 });
  });

  // 16.12.2026 (user): market state at the bottom of the home screen – how much the watched pairs move (no advice)
  // 20.12.2026 (user, phone): while the «Рынок» block is on the home screen, the volume keys step through its pairs and open
  // each one on the chart: volume down = next pair, volume up = previous, round the list. The list is frozen at the first key
  // press (or tap on a row) and starts again when the signal page comes back to the front (native __psVolReset).
  let volNav = null, volKeysOn = false;
  function setVolKeys(on) { if (on === volKeysOn) return; volKeysOn = on; try { const A = window.AndroidApp; if (A && A.setVolKeys) A.setVolKeys(on); } catch {} }
  window.__psVolReset = () => { volNav = null; };
  // 24.12.2026 (user): the same on the screener tab – «Обзор рынка» / «Пары» (their visible rows, frozen at the first key press)
  let blockKeys = false;
  const scrList = () => (window.psScrPairs ? window.psScrPairs() : []);
  function refreshKeys() { setVolKeys(blockKeys || scrList().length > 0); }
  setInterval(refreshKeys, 700);
  window.__psVol = dir => {
    if (!state || !window.scrOpenPair) return;
    const sl = scrList(), fromScr = sl.length > 0;
    if (!volNav || volNav.scr !== fromScr) { const l = fromScr ? sl : ((state.vol && state.vol.top) || []).map(r => r.symbol); if (!l.length) return; volNav = { list: l, i: dir > 0 ? -1 : 0, scr: fromScr }; }
    const n = volNav.list.length; volNav.i = ((volNav.i + dir) % n + n) % n;
    window.scrOpenPair(volNav.list[volNav.i], { dir: '', note: volNav.scr ? T('обзор рынка', 'Marktüberblick', 'market overview') : T('рынок', 'Markt', 'market') });
  };
  let volOpen = false;
  // 24.12.2026 (user): «Поиск сигнала» – sleeps until the button; then searches every pair until a setup is found (engine.mlStart)
  let mlSeen = 0;
  // 24.12.2026 (user): «Рынок» and «Поиск сигнала» can be folded under a spoiler (the choice is remembered)
  const spoilGet = k => { try { return (JSON.parse(localStorage.getItem('psSpoil') || '{}'))[k] !== false; } catch { return true; } };
  const spoilAttr = k => spoilGet(k) ? ' open' : '';
  document.addEventListener('toggle', e => { const k = e.target && e.target.dataset && e.target.dataset.spoil; if (!k) return; try { const o = JSON.parse(localStorage.getItem('psSpoil') || '{}'); o[k] = e.target.open; localStorage.setItem('psSpoil', JSON.stringify(o)); } catch {} }, true);
  function renderMl() {
    const el = document.getElementById('mlBox'); if (!el) return;
    const onMl = view === 'mod' && mod === 'ml'; el.hidden = !onMl; // 25.12.2026 (user): the search is a screen of its own
    const M = (state && state.ml) || { on: false, found: null }, thr = (M.thr || Math.round((Number(state && state.settings && state.settings.ml_thr) || 0.54) * 1000) / 10);
    const F = M.found, age = F ? Math.round((Date.now() - F.at) / 1000) : 0;
    if (F && F.at !== mlSeen) { mlSeen = F.at; if (Date.now() - F.at < 15000) { try { beep(F.dir === 'CALL' ? 'rise' : 'fall'); toast(`${F.name} ${F.dir === 'CALL' ? '▲' : '▼'} ${F.conf}%`); } catch {} } }
    if (!onMl) return;
    const MLN = { ret1: ['движение за 1 мин', 'Bewegung 1 Min', 'move 1 min', 'a'], ret2: ['движение за 2 мин', 'Bewegung 2 Min', 'move 2 min', 'a'], ret3: ['движение за 3 мин', 'Bewegung 3 Min', 'move 3 min', 'a'], ret5: ['движение за 5 мин', 'Bewegung 5 Min', 'move 5 min', 'a'], ret10: ['движение за 10 мин', 'Bewegung 10 Min', 'move 10 min', 'a'], ret20: ['движение за 20 мин', 'Bewegung 20 Min', 'move 20 min', 'a'], ret40: ['движение за 40 мин', 'Bewegung 40 Min', 'move 40 min', 'a'],
      body0: ['тело последней свечи', 'Körper letzte Kerze', 'last candle body', 'a'], uw0: ['верхняя тень последней', 'Oberschatten letzte', 'last upper wick', 'a'], lw0: ['нижняя тень последней', 'Unterschatten letzte', 'last lower wick', 'a'], body1: ['тело предыдущей', 'Körper vorherige', 'previous body', 'a'], uw1: ['верхняя тень предыдущей', 'Oberschatten vorherige', 'previous upper wick', 'a'], lw1: ['нижняя тень предыдущей', 'Unterschatten vorherige', 'previous lower wick', 'a'], body2: ['тело 3-й свечи', 'Körper 3. Kerze', '3rd candle body', 'a'], uw2: ['верхняя тень 3-й', 'Oberschatten 3.', '3rd upper wick', 'a'], lw2: ['нижняя тень 3-й', 'Unterschatten 3.', '3rd lower wick', 'a'],
      pos20: ['положение в диапазоне 20 свечей', 'Lage in 20-Kerzen-Spanne', 'position in 20-candle range', 'p'], rsi: ['RSI', 'RSI', 'RSI', 'p'], stoch: ['Stochastic', 'Stochastic', 'Stochastic', 'p'], dSMA20: ['цена от MA20', 'Kurs zu MA20', 'price vs MA20', 'a'], dSMA50: ['цена от MA50', 'Kurs zu MA50', 'price vs MA50', 'a'], atrRel: ['волатильность к обычной', 'Volatilität zu üblich', 'volatility vs usual', 'x'] };
    const mlWhy = x => (x.why || []).map(w => { const n = MLN[w.k]; if (!n) return ''; const v = n[3] === 'p' ? Math.round(w.v * 100) + (w.k === 'rsi' || w.k === 'stoch' ? '' : '%') : n[3] === 'x' ? '×' + w.v.toFixed(1) : (w.v > 0 ? '+' : '') + w.v.toFixed(1) + ' ATR'; return `${T(n[0], n[1], n[2])} ${v}`; }).filter(Boolean).join(' · ');
    const mlWhyL = arr => (arr || []).map(w => { const n = MLN[w.k]; if (!n) return ''; const v = n[3] === 'p' ? Math.round(w.v * 100) + (w.k === 'rsi' || w.k === 'stoch' ? '' : '%') : n[3] === 'x' ? '×' + w.v.toFixed(1) : (w.v > 0 ? '+' : '') + w.v.toFixed(1) + ' ATR'; return `${T(n[0], n[1], n[2])} ${v}`; }).filter(Boolean).join(' · ');
    const mlLvl = x => x.lvl ? `<small>${T('от уровня', 'am Level', 'at level')}: ${x.lvl.tf} ${x.lvl.kind === 'sup' ? T('поддержка', 'Unterstützung', 'support') : T('сопротивление', 'Widerstand', 'resistance')} ${x.lvl.v}</small>` : '';
    const mlAg = x => { const t = mlWhyL(x.against); return t ? `<small>${T('против', 'dagegen', 'against')}: ${t}</small>` : ''; };
    const lvOn = M.need !== false;
    const stp = `<span class="zstp"><button data-mlthr="-1">−1</button><button data-mlthr="-0.1">−0.1</button><b>${Number(thr).toFixed(1)}%</b><button data-mlthr="0.1">+0.1</button><button data-mlthr="1">+1</button></span>`;
    let h = '';
    if (M.on) h += `<small>${T('Ищу сетап по всем парам… проверено пар', 'Suche läuft… geprüfte Paare', 'Searching… pairs checked')}: ${M.pairs || 0}${M.best ? ` · ${T('лучшая сейчас', 'aktuell beste', 'best now')}: ${esc(M.best.name)} ${M.best.dir === 'CALL' ? '▲' : '▼'} ${M.best.conf}% · ${M.best.conf >= (M.thr || 54) ? T('уверенность проходит порог', 'Schwelle erreicht', 'passes the threshold') : T('ниже порога', 'unter Schwelle', 'below threshold')} · ${M.best.lv ? T('у уровня', 'am Level', 'at a level') : T('нет уровня', 'kein Level', 'no level')}` : ''}</small>${M.best && mlWhy(M.best) ? `<small>${T('индикаторы', 'Indikatoren', 'indicators')}: ${mlWhy(M.best)}</small>` : ''}<div class="mlrow"><button type="button" class="chip" data-mlstop="1">${T('Стоп', 'Stopp', 'Stop')}</button></div>`;
    else {
      if (F) { const old = age > 90, L = (M.list && M.list.length ? M.list : [F]);
        h += L.map((x, i) => { const up = x.dir === 'CALL'; return `<div class="mlres ${up ? 'up' : 'dn'}" data-mlopen="${i}" ${old ? 'style="opacity:.5"' : ''}><span>${esc(x.name)} ${up ? '▲ CALL' : '▼ PUT'}</span><span>${x.conf}% ›</span></div>${mlLvl(x)}${mlWhy(x) ? `<small>${T('подтвердили', 'bestätigt', 'confirmed')}: ${mlWhy(x)}</small>` : ''}${mlAg(x)}`; }).join('')
          + `<small>${old ? T('устарел, ищите заново', 'veraltet, neu suchen', 'stale, search again') + ' · ' : ''}${T('найдено пар', 'Paare gefunden', 'pairs found')}: ${L.length} · ${age} ${T('с назад', 's her', 's ago')} · ${T('нажмите на пару – откроется график', 'Paar antippen – Chart öffnet', 'tap a pair to open its chart')}</small>`
          + `<div class="mlrow"><button type="button" class="chip" data-mlgo="1">${T('Искать снова', 'Neu suchen', 'Search again')}</button></div>`; }
      else h += `<div class="mlrow"><button type="button" class="chip" data-mlgo="1">${T('Найти сетап', 'Setup suchen', 'Find setup')}</button></div>`;
      h += `<div class="mlrow"><small>${T('Порог уверенности', 'Schwelle', 'Confidence')}</small>${stp}</div>`;
      h += `<div class="mlrow"><small>${T('Только у уровня', 'Nur am Level', 'Only at a level')}</small><button type="button" class="chip mini${lvOn ? ' active' : ''}" data-mllvl="1">${lvOn ? T('Вкл', 'An', 'On') : T('Выкл', 'Aus', 'Off')}</button></div>`; }
    setHtml(el, `<div class="mlb"><details data-spoil="ml"${onMl ? ' open' : spoilAttr('ml')}><summary><b>${T('Поиск сигнала', 'Signalsuche', 'Find signal')}</b>${M.on ? ' …' : F ? ` · ${F.name} ${F.dir === 'CALL' ? '▲' : '▼'} ${F.conf}%` : ''}</summary>${h}</details></div>`);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#mlBox [data-mlgo],#mlBox [data-mlstop],#mlBox [data-mlthr],#mlBox [data-mlopen],#mlBox [data-mllvl]'); if (!b) return;
    if (b.dataset.mlgo) { state.ml = { on: true, pairs: 0, best: null, found: null }; call({ action: 'ml_start' }); }
    else if (b.dataset.mlstop) { state.ml = { ...(state.ml || {}), on: false }; call({ action: 'ml_stop' }); }
    else if (b.dataset.mllvl) { const v = !(state.ml && state.ml.need !== false); state.ml = { ...(state.ml || {}), need: v }; call({ action: 'settings', patch: { ml_level: v } }); }
    else if (b.dataset.mlthr) { const v = Math.round(Math.min(62, Math.max(50.5, Number((state.ml && state.ml.thr) || Number(state.settings.ml_thr) * 100 || 54) + Number(b.dataset.mlthr))) * 10) / 10; state.settings.ml_thr = v / 100; if (state.ml) state.ml = { ...state.ml, thr: v }; call({ action: 'settings', patch: { ml_thr: v / 100 } }); }
    else if (b.dataset.mlopen) { const Ls = state.ml && (state.ml.list || (state.ml.found ? [state.ml.found] : [])), F = Ls && Ls[Number(b.dataset.mlopen) || 0]; if (F && window.scrOpenPair) window.scrOpenPair(F.symbol, { dir: F.dir, note: T('поиск сигнала', 'Signalsuche', 'find signal') + ' ' + F.conf + '%', sec: 300, since: F.at }); }
    renderMl();
  });
  // 28.12.2026 (user: «подключи Gemini к старой программе»): module «✨ Gemini» – same search / code sieve / one-pair rule as the Terminal (engine.geminiHunt),
  // signals go through the normal signal path (sound, notification, chart) while this screen is the active module. Signals only, no trades.
  const gmLvl = () => Math.min(10, Math.max(1, +(localStorage.getItem('tm2Level') || 5) || 5));
  const gmLbl = v => v <= 3 ? 'Агрессив' : v <= 7 ? 'Золотая середина' : 'Снайпер';
  window.gmHold = () => { const n = Date.now() / 1000; return !!(state && (state.signals || []).some(s => (/^n_(gemini|claude|setup)$/.test(s.strategy)) && s.entryTime && n < s.entryTime + (s.expiry || 120))); };
  const labOn = () => { const b = document.querySelector('#tabs button[data-tab=catalog]'); return !!(b && b.classList.contains('active')); };
  const gmOnly = () => { try { return localStorage.getItem('psGmOnly') !== '0'; } catch { return true; } };
  const gmSeen = new Set(); let gmInit = false, gmSetOpen = false;
  // 29.12.2026: the user picks the setups and timeframes Gemini works with (settings gm_setups / gm_tfs; nothing ticked = free analysis)
  function gmSetupsBox() {
    const GS = state.gmSetups || { list: [], on: [], tfs: ['m1', 'm5', 'm15'] }; if (!GS.list.length) return '';
    const on = new Set(GS.on || []), tf = new Set(GS.tfs || []), bs = (state.aiTotals && state.aiTotals.bySetup) || {}, groups = [];
    GS.list.forEach(x => { let g = groups.find(y => y.n === x.g); if (!g) groups.push(g = { n: x.g, a: [] }); g.a.push(x); });
    const row = x => `<label class="gmsrow"><input type="checkbox" data-gmsetup="${x.id}"${on.has(x.id) ? ' checked' : ''}><span><b>${esc(x.name)}</b><small> · ${x.t ? T('тест', 'Test', 'test') + ' OTC ' + x.t[0] + '% / ' + T('реал', 'real', 'real') + ' ' + x.t[1] + '%' : T('не проверялось', 'ungeprüft', 'untested')}${bs[x.id] ? ' · ' + T('у вас', 'bei Ihnen', 'yours') + ' ' + bs[x.id].w + '+/' + bs[x.id].l + '−' : ''}</small></span></label>`;
    return `<details class="gmset" data-gmset="1"${gmSetOpen ? ' open' : ''}><summary>🎯 ${T('Сетапы и таймфреймы', 'Setups und Zeitrahmen', 'Setups and timeframes')} · ${on.size ? on.size + ' ' + T('выбрано', 'gewählt', 'selected') : T('любые', 'beliebig', 'any')}</summary>
      <div class="mlrow">${['m1', 'm5', 'm15', 'm30', 'h1'].map(x => `<button type="button" class="chip mini${tf.has(x) ? ' active' : ''}" data-gmtf="${x}">${x.toUpperCase()}</button>`).join('')}</div>
      <div class="mlrow"><button type="button" class="chip mini" data-gmsall="1">${T('Все', 'Alle', 'All')}</button><button type="button" class="chip mini" data-gmsnone="1">${T('Снять все', 'Keine', 'None')}</button></div>
      ${groups.map(g => `<div class="hint" style="margin:6px 0 2px">${esc(g.n)}</div>${g.a.map(row).join('')}`).join('')}</details>`;
  }
  function gmSetupsSave(setups, tfs) { state.gmSetups = { ...(state.gmSetups || {}), on: setups, tfs }; call({ action: 'settings', patch: { gm_setups: setups, gm_tfs: tfs } }); renderGm(); }
  document.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.gmset) gmSetOpen = e.target.open; }, true);
  document.addEventListener('change', e => { const c = e.target; if (!c.dataset || !c.dataset.gmsetup) return; const GS = state.gmSetups || {}, s = new Set(GS.on || []); c.checked ? s.add(c.dataset.gmsetup) : s.delete(c.dataset.gmsetup); gmSetupsSave([...s], GS.tfs || ['m1', 'm5', 'm15']); });
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#gmBox [data-gmtf],#gmBox [data-gmsall],#gmBox [data-gmsnone]'); if (!b) return; const GS = state.gmSetups || {}, tf = new Set(GS.tfs || ['m1', 'm5', 'm15']);
    if (b.dataset.gmtf) { tf.has(b.dataset.gmtf) ? tf.delete(b.dataset.gmtf) : tf.add(b.dataset.gmtf); if (!tf.size) tf.add('m1'); gmSetupsSave(GS.on || [], [...tf]); }
    else if (b.dataset.gmsall) gmSetupsSave((GS.list || []).map(x => x.id), [...tf]); else gmSetupsSave([], [...tf]); });
  function renderGm() {
    const el = document.getElementById('gmBox'); if (!el) return;
    const on = view === 'mod' && mod === 'gm'; el.hidden = !on; if (!on || !state) return;
    if (el.contains(document.activeElement) && ['range', 'password', 'text'].includes(document.activeElement.type)) return; // do not rebuild while the slider is dragged
    if (state && state.gmAuto && state.gmLevel) { try { localStorage.setItem('tm2Level', String(state.gmLevel)); } catch {} }
    const H = state.gmHunt || {}, tt = state.aiTotals || { gemini: { w: 0, l: 0 }, claude: { w: 0, l: 0 } }, lvl = state.gmAuto && state.gmLevel ? state.gmLevel : gmLvl(), now = Date.now() / 1000;
    // a NEW signal opens its pair on the chart (not while another AI signal is still running – no jumping during a trade)
    { const fresh = (state.signals || []).filter(x => (/^n_(gemini|claude|setup)$/.test(x.strategy)) && x.entryTime && x.entryTime - (x.created || 0) / 1000 >= 8 && !gmSeen.has(x.id) && now < x.entryTime + 5);
      if (!gmInit) { (state.signals || []).forEach(x => gmSeen.add(x.id)); gmInit = true; }
      else if (fresh.length) { const busy = (state.signals || []).some(x => (/^n_(gemini|claude|setup)$/.test(x.strategy)) && x.id !== fresh[0].id && gmSeen.has(x.id) && x.entryTime && now < x.entryTime + (x.expiry || 120)); fresh.forEach(x => gmSeen.add(x.id)); if (!busy && window.scrOpenPair) window.scrOpenPair(fresh[0].symbol, { dir: fresh[0].dir, note: '✨ Gemini', sec: 0 }); } }
    const pc = o => o.w + o.l ? Math.round(100 * o.w / (o.w + o.l)) + '%' : '–';
    const act = (state.signals || []).filter((x, i, arr) => (/^n_(gemini|claude|setup)$/.test(x.strategy)) && x.entryTime && now < x.entryTime + (x.expiry || 120) + 150 && arr.findIndex(y => y.symbol === x.symbol && (/^n_(gemini|claude|setup)$/.test(y.strategy)) && y.entryTime && now < y.entryTime + (y.expiry || 120) + 150) === i).slice(0, 3);
    const rows = act.map(x => { const up = x.dir === 'CALL', a = Math.round(x.entryTime - now), b = Math.round(x.entryTime + (x.expiry || 120) - now), lead = x.created ? x.entryTime - x.created / 1000 : 99;
      const num = x.result ? `<span class="gmrs ${x.result === 'WIN' ? 'w' : 'l'}">${x.result === 'WIN' ? T('ПЛЮС', 'PLUS', 'WIN') : T('МИНУС', 'MINUS', 'LOSS')}</span>` : lead < 8 ? '–' : a > 0 ? a : Math.max(0, b);
      return `<div class="mlres ${up ? 'up' : 'dn'}" data-gmopen="${esc(x.symbol)}" data-gmdir="${x.dir}"><span>${esc(x.name)} ${up ? '▲ CALL' : '▼ PUT'} · ${x.strategy === 'n_claude' ? '🧠' : x.strategy === 'n_setup' ? '🎯' : '✨'} ${x.strategy === 'n_setup' ? T('оценка ', 'Score ', 'score ') + (x.gmConf || x.strength || '') : (x.gmConf || x.strength || '') + '%'} · ${Math.round((x.expiry || 60) / 60)} ${T('мин', 'Min', 'min')}</span><span class="gmnum">${num}</span></div>${x.gmSetup ? (su => su ? `<small class="gmsu"><b>${esc(su.id)}</b> ${esc(su.name)} — ${esc(su.d)}</small>` : '')(((state.gmSetups && state.gmSetups.list) || []).find(z => z.id === x.gmSetup)) : ''}`; }).join('');
    const st = H.on ? `<small>🔎 ${H.checking ? T('Сканирую пары…', 'Scanne…', 'Scanning…') : (H.sieve && !H.sieve.passed) ? T('Рынок в шуме', 'Markt verrauscht', 'Noisy market') : T('Сигнала пока нет', 'Noch kein Signal', 'No signal yet')} · ${T('попытка', 'Versuch', 'try')} ${H.tries || 1}${H.nextAt ? ' · ' + Math.max(0, Math.round((H.nextAt - Date.now()) / 1000)) + ' s' : ''}${H.sieve ? ' · ' + T('сито', 'Sieb', 'sieve') + ' ' + H.sieve.passed + '/' + H.sieve.checked : ''}${H.why ? `<br>${esc(H.why)}` : ''}</small>` : H.err ? `<small>⚠ ${esc((H.err.error === 'no_key' ? T('Нет ключа Gemini: введите его в Терминале (⚙️)', 'Kein Gemini-Key: im Terminal (⚙️) eintragen', 'No Gemini key: enter it in the Terminal (⚙️)') : H.err.error === 'bad_key' ? T('Ключ отклонён', 'Key abgelehnt', 'Key rejected') : H.err.error === 'limit' ? T('Лимит Google', 'Google-Limit', 'Google limit') : (H.err.error || '') + ' ' + (H.err.detail || '')))}</small>` : '';
    setHtml(el, `<div class="mlb"><details data-spoil="gm" open><summary><b>✨ Gemini</b>${H.on ? ' …' : ''}</summary>
      ${true ? '' : `<div class="mlrow"><input type="password" id="gmKeyIn" placeholder="${T('Ключ Gemini (хранится только на этом устройстве)', 'Gemini-Key (bleibt auf diesem Gerät)', 'Gemini key (stays on this device)')}" autocomplete="off" style="flex:1;min-width:0"><button type="button" class="chip mini" data-gmkey="1">${T('Сохранить', 'Speichern', 'Save')}</button></div>`}
      <div class="mlrow"><button type="button" class="chip${H.on ? ' active' : ''}" data-gmgo="1">${H.on ? T('⏹ Остановить сканер', 'Scanner stoppen', 'Stop scanner') : T('🎯 Запустить сканер сетапов', 'Signal suchen', 'Find signal')}</button></div>
      <div class="mlrow"><input type="range" min="1" max="10" value="${lvl}" data-gmlvl="1" style="flex:1"><button type="button" class="chip mini" data-gmreset5="1" title="5">${lvl} • ${gmLbl(lvl)}</button><button type="button" class="chip mini${state.gmAuto ? ' active' : ''}" data-gmauto="1" title="${T('Сам двигает ползунок 2–8; когда сигналов нет, ослабляет', 'Bewegt den Regler 2–8 selbst', 'Moves the slider 2–8 itself; relaxes when nothing is found')}">⚡ ${T('Автобаланс', 'Autobalance', 'Auto balance')}</button></div>
      ${gmSetupsBox()}
      ${st}${rows}
      <div class="mlrow"><small>🎯 ${T('Сканер сетапов', 'Setup-Scanner', 'Setup scanner')}: <b>${(tt.setup || { w: 0, l: 0 }).w}+ / ${(tt.setup || { w: 0, l: 0 }).l}−</b> · ${pc(tt.setup || { w: 0, l: 0 })}</small></div>
      <div class="mlrow"><small>✨ Gemini: <b>${tt.gemini.w}+ / ${tt.gemini.l}−</b> · ${pc(tt.gemini)}</small></div>
      ${tt.claude.w + tt.claude.l ? `<div class="mlrow"><small>🧠 Claude: <b>${tt.claude.w}+ / ${tt.claude.l}−</b> · ${pc(tt.claude)}</small></div>` : ''}
      <div class="mlrow"><button type="button" class="chip mini" data-gmreset="1">↺ ${T('Сбросить статистику', 'Statistik zurücksetzen', 'Reset stats')}</button></div></details></div>`);
  }
  document.addEventListener('input', e => { const r = e.target.closest && e.target.closest('[data-gmlvl]'); if (!r) return; try { localStorage.setItem('tm2Level', r.value); } catch {} call({ action: 'gmLevel', level: +r.value, manual: true }); const b = r.parentNode.querySelector('[data-gmreset5]'); if (b) b.textContent = r.value + ' • ' + gmLbl(+r.value); });
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('#gmBox [data-gmgo],#gmBox [data-gmopen],#gmBox [data-gmreset],#gmBox [data-gmreset5],#gmBox [data-gmauto],#gmBox [data-gmkey]'); if (!b) return;
    if (b.dataset.gmgo) { const want = !(state.gmHunt && state.gmHunt.on); state.gmHunt = { ...(state.gmHunt || {}), on: want, tries: 0, found: null, err: null, checking: want }; call({ action: 'geminiHunt', on: want, opts: { level: gmLvl(), market: 'all' } }); }
    else if (b.dataset.gmopen) { if (window.scrOpenPair) window.scrOpenPair(b.dataset.gmopen, { dir: b.dataset.gmdir, note: '✨ Gemini', sec: 0 }); }
    else if (b.dataset.gmreset5) { try { localStorage.setItem('tm2Level', '5'); } catch {} call({ action: 'gmLevel', level: 5, manual: true }); }
    else if (b.dataset.gmkey) { const i = document.getElementById('gmKeyIn'), v = i && i.value.trim(); if (v) { i.value = ''; call({ action: 'geminiKey', key: v }); } }
    else if (b.dataset.gmauto) { const want = !(state && state.gmAuto); state.gmAuto = want; call({ action: 'gmAuto', on: want }); }
    else if (b.dataset.gmreset) { call({ action: 'aiStatsReset' }); }
    renderGm();
  });
  function renderVol() {
    const el = document.getElementById('volBox'), V = state && state.vol; if (!el) return;
    el.hidden = view !== 'home' || !V || !V.n || gmOnly(); blockKeys = !el.hidden && !!(V.top && V.top.length); refreshKeys(); if (el.hidden) return;
    const word = V.rel < 0.8 ? T('спокойный – цены двигаются меньше обычного', 'ruhig – weniger Bewegung als sonst', 'calm – less movement than usual') : V.rel > 1.25 ? T('активный – цены двигаются сильнее обычного', 'lebhaft – mehr Bewegung als sonst', 'active – more movement than usual') : T('обычный', 'normal', 'normal');
    const C = V.cfg || { n: 5, dir: true, setup: true, x: 1.5 };
    // thin pointed arrows (21.12.2026, user: no triangles)
    const arrow = d => `<svg class="vola ${d > 0 ? 'up' : 'dn'}" viewBox="0 0 12 14" width="12" height="14" aria-hidden="true"><path d="${d > 0 ? 'M6 13V2M1.5 6.5L6 1.5l4.5 5' : 'M6 1v11M1.5 7.5L6 12.5l4.5-5'}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="butt" stroke-linejoin="miter"/></svg>`;
    const kind = t => t === 'up' ? `${T('тренд', 'Trend', 'trend')} ${arrow(1)}` : t === 'down' ? `${T('тренд', 'Trend', 'trend')} ${arrow(-1)}` : T('боковик', 'seitwärts', 'sideways');
    // «setup» = the pair has a trading situation that is still valid (pattern radar, three soldiers, big candle); no names
    const P = state.patRadar || {}, SU = new Map();
    // any live situation on the pair, in a trend or in a sideways market: patterns, soldiers, big candle, radar, screener, trend→pullback, strategy signals (no names)
    if (C.setup) { const nowMs = Date.now(), put = (sym, dir) => { if (!sym || !dir) return; const s = SU.get(sym) || new Set(); s.add(dir === 'up' || dir === 'CALL' || dir > 0 ? 1 : -1); SU.set(sym, s); };
      for (const p of [...(P.on !== false ? P.list || [] : []), ...((P.sold || {}).list || []), ...((P.bigc || {}).list || [])]) put(p.symbol, p.dir);
      const R = state.radar || {}, S = state.screener || {}, M = state.mtf || {};
      if (R.on !== false) for (const p of R.list || []) put(p.symbol, p.dir);
      if (S.on) for (const f of S.fresh || []) put(f.symbol, f.dir);
      if (M.on) for (const e of M.log || []) if (nowMs - e.t < 180000) put(e.symbol, e.dir);
      for (const g of state.signals || []) if (!g.result && ((g.created || 0) / 1000 + (g.expiry || 60)) * 1000 > nowMs) put(g.symbol, g.dir); }
    const setupOf = sym => { const s = SU.get(sym); return s ? `<em class="volsu">${T('есть сетап', 'Setup', 'setup')} ${[...s].sort().reverse().map(arrow).join('')}</em>` : ''; };
    const row = r => `<button type="button" class="volrow" data-favpo="${esc(r.symbol)}" data-favdir=""><span>${esc(r.name)}${setupOf(r.symbol)}</span><b>${r.big} ${T('из 15', 'von 15', 'of 15')}</b><small>${C.dir ? kind(r.trend) : ''}</small></button>`;
    const stp = (label, k, v, d, min, max) => `<label class="soldrow"><span>${label}</span><span class="numbox"><button type="button" class="nb" data-soldk="${k}" data-soldv="${Math.max(min, +(v - d).toFixed(1))}">−</button><b class="rv">${v}</b><button type="button" class="nb" data-soldk="${k}" data-soldv="${Math.min(max, +(v + d).toFixed(1))}">+</button></span></label>`;
    const tgl = (label, k, on) => `<label class="soldrow"><span>${label}</span><button type="button" class="chip mini${on ? ' active' : ''}" data-soldk="${k}" data-soldb="${on ? 0 : 1}">${on ? T('Вкл', 'An', 'On') : T('Выкл', 'Aus', 'Off')}</button></label>`;
    const volSet = `<details class="zsmd soldset"${volOpen ? ' open' : ''} data-volset="1"><summary>⚙ ${T('Настройки', 'Einstellungen', 'Settings')}</summary>
      ${stp(T('Крупная свеча: во столько раз больше обычной', 'Große Kerze: … × normal', 'Big candle: … × the usual'), 'vol_x', C.x, 0.1, 1, 6)}
      ${stp(T('Сколько пар показывать', 'Wie viele Paare', 'How many pairs'), 'vol_n', C.n, 1, 1, 15)}
      ${tgl(T('Фаза рынка: тренд / боковик (стрелка)', 'Marktphase: Trend / seitwärts (Pfeil)', 'Market phase: trend / sideways (arrow)'), 'vol_dir', C.dir)}
      ${tgl(T('Пометка «есть сетап» и его сторона (стрелка)', 'Hinweis „Setup“ und Richtung (Pfeil)', 'Note “setup” and its side (arrow)'), 'vol_setup', C.setup)}</details>`;
    setHtml(el, `<div class="volbox"><details data-spoil="vol"${spoilAttr('vol')}><summary><b>${T('Рынок', 'Markt', 'Market')}: ${word}</b></summary><small>${T(`по ${V.n} вашим парам, последние 15 минут`, `${V.n} Paare, letzte 15 Minuten`, `${V.n} of your pairs, last 15 minutes`)}</small>
      <small class="volh">${T('Где больше всего крупных свечей', 'Die meisten großen Kerzen', 'Most big candles')}</small>${V.top.map(row).join('') || `<small>${T('Сейчас крупных свечей нигде нет', 'Zurzeit nirgends', 'None right now')}</small>`}
      ${volSet}
      ${V.low.length ? `<small class="volh">${T('Мелкие свечи', 'Kleine Kerzen', 'Small candles')}: ${V.low.map(r => esc(r.name)).join(', ')}</small>` : ''}
      <small class="volnote">${T(`Крупная – в ${String(C.x).replace('.', ',')} раза больше обычной для этой пары (свечи M1). Это не прогноз направления.`, `Groß = ${String(C.x).replace('.', ',')}-mal größer als für das Paar üblich (M1). Keine Richtungsprognose.`, `Big = ${C.x}× the pair’s usual M1 candle. No forecast of direction.`)}</small></details></div>`);
  }
  function renderCards() {
    const el = document.getElementById('homeCards'); if (!el || !state || (view !== 'home' && !document.body.classList.contains('wide') && !labOn())) return;
    const items = favItems(), favCard = `<button type="button" class="hcard${items.length ? ' hot' : ' cold'}${mod === 'fav' ? ' act' : ''}" data-hmod="fav"><span class="hh"><i>★</i><b>${esc(nameOf('fav'))}</b>${items.length ? `<span class="hn">${items.length}</span>` : ''}</span><small>${fav.length ? `${fav.length} ${T('выбрано', 'gewählt', 'chosen')}` : T('нажмите и выберите', 'antippen', 'tap to choose')}</small><small class="hl2">${esc(items[0] ? `${items[0].name} ${items[0].dir === 'CALL' ? '▲' : '▼'}` : ' ')}</small></button>`;
    const MLs = state.ml || {}, MF = MLs.found, mlCard = `<button type="button" class="hcard${MF ? ' hot' : MLs.on ? '' : ' cold'}${mod === 'ml' ? ' act' : ''}" data-hmod="ml"><span class="hh"><i>⌖</i><b>${esc(nameOf('ml'))}</b></span><small>${MLs.on ? T('ищу…', 'suche…', 'searching…') : MF ? T('найдено', 'gefunden', 'found') : T('нажмите и ищите', 'antippen', 'tap to search')}</small><small class="hl2">${esc(MF ? `${MF.name} ${MF.dir === 'CALL' ? '▲' : '▼'} ${MF.conf}%` : ' ')}</small></button>`;
    const GH = state.gmHunt || {}, gmAct = (state.signals || []).filter(x => (/^n_(gemini|claude|setup)$/.test(x.strategy)) && x.entryTime && Date.now() / 1000 < x.entryTime + (x.expiry || 120) + 150), gmCard = `<button type="button" class="hcard${gmAct.length ? ' hot' : GH.on ? '' : ' cold'}${mod === 'gm' ? ' act' : ''}" data-hmod="gm"><span class="hh"><i>✨</i><b>Gemini</b>${gmAct.length ? `<span class="hn">${gmAct.length}</span>` : ''}</span><small>${GH.on ? T('ищу…', 'suche…', 'searching…') : gmAct.length ? T('есть сигнал', 'Signal da', 'signal') : T('нажмите и ищите', 'antippen', 'tap to search')}</small><small class="hl2">${(() => { const t = state.aiTotals && state.aiTotals.gemini; return t && t.w + t.l ? `${t.w}+ / ${t.l}− · ${Math.round(100 * t.w / (t.w + t.l))}%` : ' '; })()}</small></button>`;
    const all = mods(), hid = all.filter(m => gone.includes(m.k) && !m.on); // switched on elsewhere (Lab, settings) = shown again
    const tileOf = m => `<button type="button" class="hcard${m.on ? '' : ' off'}${mod === m.k ? ' act' : ''}${m.n != null ? (m.n ? ' hot' : ' cold') : ''}" data-hmod="${esc(m.k)}">
      <span class="hh"><i>${m.ic}</i><b>${esc(m.name)}</b>${m.n ? `<span class="hn">${m.n}</span>` : ''}<em class="hdot" title="${mod === m.k ? T('активный: звук и переключение графика', 'aktiv', 'active') : ''}"></em><span role="button" class="hpwr${m.on ? ' on' : ''}" data-hpwr="${esc(m.k)}" title="${pwrTip(m.on)}">⏻</span>${m.on ? '' : `<span role="button" class="hpwr" data-hdel="${esc(m.k)}" title="${T('Удалить с главного экрана', 'Entfernen', 'Remove')}">✕</span>`}</span>
      <small>${esc(m.l1)}</small><small class="hl2">${esc(m.l2 || ' ')}</small></button>`;
    const restHtml = all.filter(m => !hid.includes(m)).map(tileOf).join('') + (hid.length ? `<div class="hgone"><button type="button" class="hgtog" data-hgone="1" aria-expanded="${goneOpen}">${goneOpen ? '▾' : '▸'} ${T('Удалённые', 'Entfernt', 'Removed')} (${hid.length})</button>${goneOpen ? `<small>${T('Нажмите, чтобы вернуть:', 'Antippen zum Zurückholen:', 'Tap to restore:')}</small>` + hid.map(m => `<button type="button" class="chip mini" data-hadd="${esc(m.k)}">+ ${esc(m.name)}</button>`).join('') : ''}</div>` : '');
    // 28.12.2026 (user): the home shows ONLY «✨ Gemini» (plus the stats above); every other strategy / module tile lives in the Lab tab («Каталог»)
    const keepHome = m => m.k === 'radar' || m.k === 'pat'; // user: Radar and Patterns stay on the home screen next to Gemini
    setHtml(el, gmOnly() ? gmCard + all.filter(keepHome).map(tileOf).join('') : favCard + mlCard + gmCard + restHtml);
    const lb = document.getElementById('modsBox'); if (lb) { const ab = document.querySelector('#tabs button[data-tab=catalog]'); if (!lb.offsetParent && !(ab && ab.classList.contains('active'))) return; setHtml(lb, `<div class="hhead"><b>${T('Стратегии и модули', 'Strategien und Module', 'Strategies and modules')}</b> <button type="button" class="chip mini${gmOnly() ? '' : ' active'}" data-gmonly="1">${gmOnly() ? T('Вернуть на главный экран', 'Auf den Startbildschirm', 'Show on home screen') : T('Оставить на главном только Gemini', 'Nur Gemini auf dem Startbildschirm', 'Only Gemini on home screen')}</button></div><div class="mgrid">${favCard + mlCard + (gmOnly() ? all.filter(m => !hid.includes(m) && !keepHome(m)).map(tileOf).join('') : restHtml)}</div>`); }
  }
  function renderBar() {
    const el = document.getElementById('modBar'); if (!el) return;
    if (view !== 'mod' || !mod) { el.hidden = true; return; }
    el.hidden = false;
    const real = state && state.lab && state.lab.account === 'REAL';
    setHtml(el, `<button type="button" class="mback" data-hhome="1" aria-label="${T('Назад', 'Zurück', 'Back')}">←</button><b>${esc(nameOf(mod))}</b>
      ${mod.startsWith('strat:') || mod === 'stairs' || mod === 'sold' || mod === 'bigc' ? (() => { const on = mod === 'bigc' ? !!(state.patRadar && state.patRadar.bigc && state.patRadar.bigc.on) : mod === 'sold' ? !!(state.patRadar && state.patRadar.sold && state.patRadar.sold.on) : mod === 'stairs' ? !!(state.screener && state.screener.stairsOn) : (state.settings.strategies || []).includes(mod.slice(6)); return `<button type="button" class="hpwr${on ? ' on' : ''}" data-hpwr="${esc(mod)}" title="${pwrTip(on)}">⏻</button>`; })() : ''}
      ${mod.startsWith('strat:') || mod === 'sold' || mod === 'bigc' ? (() => { const S0 = state.settings || {}, on = !!S0.auto_po || (mod === 'sold' ? !!S0.sold_auto : mod === 'bigc' ? !!S0.big_auto : (S0.strat_auto || []).includes(mod.slice(6))); return `<button type="button" class="mauto${on ? ' on' : ''}" data-hauto="${esc(mod)}" title="${T('Переключать график PocketOption на сигнал только этой стратегии', 'PocketOption nur bei Signalen dieser Strategie umschalten', 'Switch the PocketOption chart only on signals of this strategy')}${S0.auto_po ? ' (' + T('сейчас включено для всех в «Общие»', 'gerade für alle an', 'currently on for all in General') + ')' : ''}">⇄</button>`; })() : ''}
      ${mod.startsWith('strat:') ? `<button type="button" class="mgear${window.stratSetIsOpen && window.stratSetIsOpen() ? ' on' : ''}" data-hset="1" title="${T('Настройки стратегии', 'Strategie-Einstellungen', 'Strategy settings')}">⚙</button>` : ''}
      <div class="seg acct mini"><button data-acct="DEMO" class="${!real ? 'on' : ''}">${t('acct_demo')}</button><button data-acct="REAL" class="${real ? 'on real' : ''}">${t('acct_real')}</button></div>
      ${mod === 'fav' || mod === 'ml' || mod === 'gm' || mod === 'obs' ? '' : `<button type="button" class="mdef" data-hdef="${esc(mod)}">↺ ${T('По умолчанию — больше сигналов', 'Standard – mehr Signale', 'Defaults – more signals')}</button>`}`);
  }
  function showSection(id) {
    document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === id));
    const g = groupOf(id === 'screener' ? 'signals' : id);
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === g));
  }
  // 26.12.2026 (user: «ты просто растянул»): on a wide window (>= 1100 px) the home screen is a real desktop workspace:
  // the module list stays on the left as a sidebar, the chosen module (default «Наблюдение») fills the big area on the right.
  const isWide = () => false; // 26.12.2026: desktop workspace layout withdrawn at the user's request (it only stretched the phone screen)
  function apply() {
    if (isWide() && view === 'home') { view = 'mod'; mod = mod || (() => { try { return localStorage.getItem('psMod'); } catch { return null; } })() || 'obs'; }
    const b = document.body, kind = !mod ? '' : mod.startsWith('strat:') ? 'strat' : mod;
    b.classList.toggle('wide', isWide() && !(view === 'mod' && (kind === 'scr' || kind === 'stairs')));
    b.classList.toggle('v-home', view === 'home'); b.classList.toggle('v-mod', view === 'mod');
    ['radar', 'pat', 'scr', 'stairs', 'strat', 'mtf', 'ext', 'fav', 'sold', 'bigc', 'ml', 'obs'].forEach(x => b.classList.toggle('m-' + x, view === 'mod' && kind === x));
    window.psStrat = view === 'mod' && kind === 'strat' ? mod.slice(6) : null;
    if (view === 'mod' && (kind === 'radar' || kind === 'pat')) {
      try { radarTab = kind === 'pat' ? 'pat' : 'pairs'; radarOpen = true; localStorage.setItem('radarTab', radarTab); localStorage.setItem('radarOpen', '1'); } catch {}
    }
    if (view === 'mod' && (kind === 'scr' || kind === 'stairs')) {
      showSection('screener');
      if (window.scrSetSub) window.scrSetSub(kind === 'stairs' ? 'stairs' : null);
    } else if (document.getElementById('screener').classList.contains('active')) showSection('signals');
    renderBar(); renderCards(); renderVol(); renderMl(); renderGm(); renderFav(); renderSold(); renderBig(); if (window.renderStratSet) window.renderStratSet();
    try { renderRadar(true); renderLive(); if (window.mtfRender) window.mtfRender(); if (window.extRender) window.extRender(); } catch {}
    const m = document.querySelector('main'); if (m) m.scrollTop = 0;
  }
  function open(k) { mod = k; view = 'mod'; try { localStorage.setItem('psMod', k); } catch {} apply(); }
  // 24.12.2026 (user): the phone's Back button leaves a strategy / module screen first (native onBackPressed asks this), then another tab → home
  window.__psBack = () => {
    if (window.toggleStratSet) { try { window.toggleStratSet(false); } catch {} }
    if (view === 'mod') { home(); return true; }
    const act = document.querySelector('.tab.active'); if (act && act.id !== 'signals') { const b = document.querySelector('#tabs button[data-tab=signals]'); if (b) { b.click(); return true; } }
    return false;
  };
  function home() { view = 'home'; mod = null; try { localStorage.removeItem('psMod'); } catch {} showSection('signals'); apply(); }

  document.addEventListener('click', e => {
    const go = e.target.closest('[data-gmonly]'); if (go) { try { localStorage.setItem('psGmOnly', gmOnly() ? '0' : '1'); } catch {} renderCards(); return; }
    const c = e.target.closest('[data-hmod]'); if (c) { e.preventDefault(); if (c.closest('#modsBox')) { const sb = document.querySelector('#tabs button[data-tab=signals]'); if (sb) sb.click(); } open(c.dataset.hmod); return; }
    if (e.target.closest('[data-hhome]')) { e.preventDefault(); if (window.toggleStratSet) window.toggleStratSet(false); home(); return; }
    if (e.target.closest('[data-hset]')) { e.preventDefault(); if (window.toggleStratSet) window.toggleStratSet(); renderBar(); return; }
    const sub = e.target.closest('[data-hsub]'); if (sub) { e.preventDefault(); const btn = document.querySelector(`#tabs [data-tab="${sub.dataset.hsub}"]`); if (btn) btn.click(); return; }
  });
  // after app.js switched the section: the bottom bar shows the group, «Главная» = the cards
  // 24.12.2026 (user, phone): tapping «Главная» while the signals tab is already open shows the PocketOption chart (buy / sell);
  // from another tab it first goes to the signals home screen. The state before the tap is read in the capture phase.
  let tabWasActive = false;
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#tabs [data-tab]'); if (b) tabWasActive = b.classList.contains('active'); }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest('#tabs [data-tab]'); if (!b) return;
    if (b.dataset.tab === 'signals' && tabWasActive && window.AndroidApp && window.AndroidApp.showPocketOption) { try { window.AndroidApp.showPocketOption(); } catch {} return; }
    setTimeout(() => {
      if (b.dataset.tab === 'signals') { home(); return; }
      view = 'home'; apply(); showSection(b.dataset.tab); renderSubnav();
    }, 0);
  });
  function renderSubnav() {
    for (const [g, list] of Object.entries(GROUPS)) for (const id of list) {
      const sec = document.getElementById(id); if (!sec) continue;
      let nav = sec.querySelector(':scope > .hsubnav');
      if (!nav) { nav = document.createElement('div'); nav.className = 'chips hsubnav'; sec.insertBefore(nav, sec.firstChild); }
      const L = { history: T('Журнал', 'Journal', 'Journal'), day: T('День', 'Tag', 'Day'), catalog: T('Каталог', 'Katalog', 'Catalog'), backtest: T('Бэктест', 'Backtest', 'Backtest'), risk: T('Риск', 'Risiko', 'Risk') };
      setHtml(nav, list.map(x => `<button type="button" class="chip${x === id ? ' active' : ''}" data-hsub="${x}">${L[x]}</button>`).join(''));
    }
    const lab = document.querySelector('#tabs [data-tab=catalog] b'); if (lab) lab.textContent = T('Лаборатория', 'Labor', 'Lab');
    const hm = document.querySelector('#tabs [data-tab=signals] b'); if (hm) hm.textContent = T('Главная', 'Start', 'Home');
  }

  { let rt = 0; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (typeof state !== 'undefined' && state && state.settings) apply(); }, 200); }); }
  window.homeRender = function () { try { renderSubnav(); renderBar(); renderCards(); renderVol(); renderFav(); renderSold(); renderBig(); if (window.renderStratSet) window.renderStratSet(); } catch (e) { console.error(e); } };
  setInterval(() => { try { if (typeof state !== 'undefined' && state) { renderMl(); renderGm(); if (view === 'home' || document.body.classList.contains('wide') || labOn()) { renderCards(); if (view === 'home') renderVol(); } if (view !== 'home') { renderFav(); renderSold(); renderBig(); } } } catch {} }, 1000); // the timers tick
  const boot = setInterval(() => { if (typeof state !== 'undefined' && state && state.settings) { clearInterval(boot); if (mod && (mod === 'fav' || mods().some(m => m.k === mod))) view = 'mod'; else mod = null; apply(); window.homeRender(); } }, 200);
})();
