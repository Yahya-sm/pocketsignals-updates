// 06.12.2026 (user): screen of the «Тренд → откат» module (data: state.mtf from engine.mtfState(), logic in src/mtf.js).
// Strictness 1–10, higher TF M15 / H1, ⇄ auto switch of the PO chart, 🔔 sound; new signals ring / switch only while this
// module is the active one (window.psModOn('mtf')). Journal with WIN / LOSS after 1, 2, 3 minutes.
(function () {
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  const box = () => document.getElementById('mtfBox');
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
  const ST = { SEARCH_TREND: ['ms0', T('поиск тренда', 'Trendsuche', 'trend search')], WAIT_PULLBACK: ['ms1', T('ждём откат', 'warte Rücksetzer', 'wait pullback')],
    READY_TO_TRIGGER: ['ms2', T('готов к входу', 'bereit', 'ready')], COOLDOWN: ['ms3', T('пауза', 'Pause', 'cooldown')] };
  const LV = s => s <= 2 ? T('мягко', 'locker', 'soft') : s <= 4 ? T('умеренно', 'mäßig', 'moderate') : s <= 6 ? T('баланс', 'Balance', 'balanced') : s <= 8 ? T('строго', 'streng', 'strict') : T('снайпер', 'Sniper', 'sniper');
  const hm = ms => new Date(ms).toLocaleTimeString(LANG === 'en' ? 'en-GB' : LANG, { hour: '2-digit', minute: '2-digit' });
  const pc = x => x.n ? Math.round(100 * x.w / x.n) + '%' : '–';
  const res = r => r === 'WIN' ? '<i class="mw">W</i>' : r === 'LOSS' ? '<i class="ml">L</i>' : r === 'DRAW' ? '<i class="md">=</i>' : r ? '<i class="md">·</i>' : '<i class="mp">…</i>';
  let seen = null, helpOpen = false, histOpen = false, infoOpen = false;

  function alerts(M) {
    const ids = (M.log || []).map(e => e.id); if (!seen) { seen = new Set(ids); return; }
    const nw = (M.log || []).filter(e => !seen.has(e.id)); ids.forEach(i => seen.add(i)); if (!nw.length) return;
    if (window.psModOn && !window.psModOn('mtf')) return;
    const e = nw[0];
    if ((M.auto || (window.psFavAuto && window.psFavAuto())) && typeof autoOpenPair === 'function') autoOpenPair(e.symbol, '', e.dir === 'CALL', { dir: e.dir, note: T('тренд→откат', 'Trend→Rücksetzer', 'trend→pullback') + ` ${e.score}/10`, sec: 60, since: e.t });
    if (M.alert) { try { ringAlert(`${e.name} ${e.dir === 'CALL' ? '▲' : '▼'} ${e.dir}`, T('Тренд → откат', 'Trend → Rücksetzer', 'Trend → pullback') + ` · ${e.score}/10`, e, e.dir === 'CALL' ? 'rise' : 'fall'); } catch {} } // 07.12.2026: phone / PC notification too
    try { toast(`⤴ ${e.name} ${e.dir === 'CALL' ? '▲ CALL' : '▼ PUT'} · ${T('балл', 'Punkte', 'score')} ${e.score}/10 · S${e.strict}`); } catch {}
  }

  window.mtfRender = function () {
    try {
      if (typeof state === 'undefined' || !state) return;
      const M = state.mtf || { on: false }; if (M.on) alerts(M);
      const el = box(); if (!el || !document.body.classList.contains('m-mtf')) return;
      if (document.activeElement && el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
      // 06.12.2026 (user: «всё поменьше, по порядку»): one compact row – ⏻ · S · M5 M15 H1 · ADX (higher TF / M1) · ⇄ 🔔
      const htfN = M.htf || 'M15', adxH = M.adx || (M.P || {}).htfAdx || '';
      const top = `<div class="mtop"><button class="chip mini${M.on ? ' active' : ''}" data-mtf="on" title="${M.on ? T('включён', 'an', 'on') : T('выключен', 'aus', 'off')}">⏻</button>
        <span class="zstp" title="${T('строгость', 'Strenge', 'strictness')}: ${LV(M.strict || 5)}"><button data-mtfs="-1">−</button><b>S${M.strict || 5}</b><button data-mtfs="1">+</button></span>
        <span class="mtfg" title="${T('таймфреймы тренда: любой можно включить или выключить; самый старший задаёт тренд, остальные подтверждают', 'Trend-TFs, einzeln schaltbar', 'trend TFs, each switchable')}">${['M5', 'M15', 'H1'].map(x => `<button class="ztfb${(M.tfs || []).includes(x) ? ' on' : ''}" data-mtft="${x}">${x}</button>`).join('')}</span>
        <button class="chip mini${M.strong ? ' active' : ''}" data-mtf="strong" title="${T('требовать сильный тренд на старшем ТФ (ADX и зазор средних)', 'starken Trend verlangen', 'require a strong trend')}">${T('Сильный тренд', 'Starker Trend', 'Strong trend')}: ${M.strong ? T('вкл', 'an', 'on') : T('выкл', 'aus', 'off')}</button>
        <span class="mtfg madx"><i>ADX</i>${M.strong ? `<span class="zstp" title="${T('мин. ADX старшего ТФ; а = авто по строгости S', 'min. ADX höherer TF; a = auto', 'min ADX higher TF; a = auto')}"><button data-mtfa="-1">−</button><b>${htfN} ${adxH}${M.adx ? '' : T(' авто', ' auto', ' auto')}</b><button data-mtfa="1">+</button></span><span class="zstp" title="${T('зазор между EMA20 и EMA50 в средних свечах; авто = по строгости S; — = выкл', 'EMA-Abstand', 'EMA gap')}"><button data-mtfg="-1">−</button><b>${T('зазор', 'Abstand', 'gap')} ${M.sep === 0 ? '—' : (M.P || {}).htfSep}${M.sep < 0 ? T(' авто', ' auto', ' auto') : ''}</b><button data-mtfg="1">+</button></span>` : ''}<span class="zstp" title="${T('мин. ADX на M1: отсекает пилу на месте; — = выкл', 'min. ADX M1; — = aus', 'min ADX M1; — = off')}"><button data-mtfa1="-1">−</button><b>M1 ${M.adx1 || '—'}</b><button data-mtfa1="1">+</button></span></span>
        <button class="chip mini${M.auto ? ' active' : ''}" data-mtf="auto" title="${T('автопереключение графика PO', 'Auto-Wechsel', 'auto switch')}">⇄</button>
        <button class="chip mini${M.alert ? ' active' : ''}" data-mtf="alert">🔔</button></div>`;
      if (!M.on) { setHtml(el, top + `<p class="hint">${T('Старший таймфрейм задаёт направление (EMA20/50, ADX), на M1 ждём откат и разворот по тренду. Включите кнопкой ⏻.', 'Höherer TF gibt die Richtung, M1 wartet auf Rücksetzer und Wende. Mit ⏻ einschalten.', 'Higher TF gives the direction, M1 waits for a pullback and a turn. Switch on with ⏻.')}</p>`); return; }
      const P = M.P || {}, S = M.stats || { cur: [], all: [] };
      // 07.12.2026 (user: «что такое n3, все уровни?»): one line – win % after 1 / 2 / 3 min and «won of checked» (draws not counted)
      const stats = `<div class="mstat1">${T('Побед', 'Treffer', 'Wins')} S${M.strict}: ${[1, 2, 3].map((n, i) => { const x = S.cur[i] || {}; return `<span>${n}${T('м', 'm', 'm')} <b>${pc(x)}</b>${x.n ? ` <small>${x.w}/${x.n}</small>` : ''}</span>`; }).join('')}</div>`;
      // 06.12.2026 (user: «почему это висит 2 часа?»): («неактуальный удалять»): on screen only a signal still to enter (< 60 s; entry is on that M1 minute), older ones
      // folded into «История».
      const line = e => `<div class="mlog" data-zpo="${esc(e.symbol)}" data-zdir="${e.dir}"><b>${esc(e.name)}</b><span class="${e.dir === 'CALL' ? 'zu' : 'zd'}">${e.dir === 'CALL' ? '▲' : '▼'} ${e.dir}</span><em>${e.score}/10 · S${e.strict}</em><span class="mres">${res(e.r1)}${res(e.r2)}${res(e.r3)}</span><small>${hm(e.t)} ${psAge(e.t)}</small></div>`;
      const fresh = (M.log || []).filter(e => Date.now() - e.t < 60000), old = (M.log || []).filter(e => Date.now() - e.t >= 60000).slice(0, 15);
      const hist = (old.length ? `<details class="zsmd" ${histOpen ? 'open' : ''} data-mhist="1"><summary>${T('История', 'Verlauf', 'History')} (${old.length})</summary>${old.map(line).join('')}</details>` : '');
      const rows = (M.rows || []).filter(r => r.htfDir).map(r => { const [cl, txt] = ST[r.state] || ['ms0', r.state];
        const ar = (d, tf) => `<i class="mtf ${d > 0 ? 'zu' : d < 0 ? 'zd' : 'z0'}">${d > 0 ? '▲' : d < 0 ? '▼' : '–'} ${tf}</i>`;
        const m1 = r.state === 'READY_TO_TRIGGER' ? r.htfDir : 0, put = r.htfDir < 0, td = (r.tfd || []).slice().reverse();
        return `<div class="mrowp" data-zpo="${esc(r.symbol)}" data-zdir="${put ? 'PUT' : 'CALL'}"><b>${esc(r.name)}</b><span class="marr">${td.map(x => ar(x.d === r.htfDir ? x.d : 0, x.tf)).join('')}${ar(m1, 'M1')}</span><span class="mst ${cl}${cl === 'ms2' && put ? ' dn' : ''}">${txt}</span><small>${r.readyAt ? `<b class="mage">${T('готов', 'bereit', 'ready')} ${psAge(r.readyAt)}</b> · ` : r.sigAt ? `<b class="mage">${T('сигнал', 'Signal', 'signal')} ${psAge(r.sigAt)}</b> · ` : ''}${esc(r.note || '')}</small></div>`; }).join('');
      const skip = (M.rows || []).filter(r => !r.htfDir).length;
      const help = `<details class="zsmd mhelp" ${helpOpen ? 'open' : ''} data-mhelp="1"><summary>${T('Что значит строгость S', 'Was bedeutet S', 'What S means')} ${M.strict}</summary><div class="hint">
        ${T('Сейчас', 'Jetzt', 'Now')}: ${T('балл от', 'Punkte ab', 'score from')} <b>${P.minScore}</b>/10 · ADX ${T('старшего ТФ от', 'höherer TF ab', 'higher TF from')} <b>${P.htfAdx || T('выкл', 'aus', 'off')}</b> · ${T('зазор EMA20–50 от', 'EMA-Abstand ab', 'EMA gap from')} <b>${P.htfSep ? P.htfSep + ' ATR' : T('выкл', 'aus', 'off')}</b> · ${T('импульс M1 от', 'Impuls ab', 'impulse from')} <b>${P.impulse}</b> ATR ·
        ${T('откат', 'Rücksetzer', 'pullback')} <b>${Math.round((P.retMin || 0) * 100)}–${Math.round((P.retMax || 0) * 100)}%</b> · ${T('свеча не больше', 'Kerze höchstens', 'candle at most')} <b>${P.spike}×</b> ${T('средней', 'Mittel', 'mean')} · ${T('до уровня не меньше', 'Abstand zum Level', 'room to level')} <b>${P.room}</b> ATR · ${T('пауза', 'Pause', 'cooldown')} <b>${P.cool}</b> ${T('мин', 'min', 'min')}.<br>
        ${T(`Таймфреймы тренда: ${(M.tfs || []).join(', ')}. Самый старший задаёт тренд (EMA, ADX), остальные должны идти туда же, вход ищется на M1. Нет сигнала, если цена упёрлась в уровень этих ТФ по ходу сделки (ближе ${P.roomH} ATR того ТФ): вверх — в сопротивление, вниз — в поддержку. `, `TFs: ${(M.tfs || []).join(', ')}. No signal into a level of these TFs (closer than ${P.roomH} ATR). `, `TFs: ${(M.tfs || []).join(', ')}. No signal into a level of these TFs (closer than ${P.roomH} ATR). `)}${T('S1 — мягко, много сигналов; S5–6 — рабочий баланс; S9–10 — снайпер, бывает 0–1 сигнал в день. Балл: тренд старшего ТФ 2 + откат в норме 2 + разворот и пробой 2 + EMA20 M1 1 + MACD 1 + стохастик 1 + Боллинджер 0,5 + Ишимоку 0,5. Результат W/L — цена через 1, 2, 3 минуты после сигнала против цены сигнала. Это подсказка для глаз, решение о входе — ваше.', 'S1 soft … S10 sniper. Result W/L = price after 1, 2, 3 min vs the signal price. A hint, the decision is yours.', 'S1 soft … S10 sniper. Result W/L = price after 1, 2, 3 min vs the signal price. A hint, the decision is yours.')}</div></details>`;
      // 07.12.2026 (user: «этот блок скрой»): stats, history and help are folded into one line; only a fresh signal stays open
      const info = `<details class="zsmd" ${infoOpen ? 'open' : ''} data-minfo="1"><summary>${T('Статистика и история', 'Statistik und Verlauf', 'Stats and history')}</summary>${stats}${hist}${help}</details>`;
      setHtml(el, top + fresh.map(line).join('') + info
        + `<h4 class="mh">${T('Пары с трендом на', 'Paare mit Trend auf', 'Pairs trending on')} ${M.htf} <small>${skip ? `${skip} ${T('без тренда скрыто', 'ohne Trend ausgeblendet', 'without trend hidden')}` : ''}</small></h4>`
        + (rows || `<p class="hint">${T('Сейчас ни одна пара не в тренде на старшем ТФ по этой строгости', 'Gerade kein Paar im Trend', 'No pair trending right now')}</p>`)
        + (M.err ? `<p class="hint">⚠ ${esc(M.err)}</p>` : ''));
    } catch (e) { console.error(e); }
  };

  document.addEventListener('click', e => {
    const el = box(); if (!el || !el.contains(e.target)) return;
    const M = state && state.mtf || {}, set = patch => { call({ action: 'settings', patch }); el.dataset.h = ''; };
    const b = e.target.closest('[data-mtf]');
    if (b) { const k = b.dataset.mtf; if (k === 'strong') { M.strong = !M.strong; set({ mtf_strong: M.strong }); } else if (k === 'on') { M.on = !M.on; set({ mtf_on: M.on }); } else if (k === 'auto') { M.auto = !M.auto; set({ mtf_auto: M.auto }); } else if (k === 'mid') { M.mid = !M.mid; set({ mtf_mid: M.mid }); } else { M.alert = !M.alert; set({ mtf_alert: M.alert }); } window.mtfRender(); return; }
    const s = e.target.closest('[data-mtfs]'); if (s) { M.strict = Math.min(10, Math.max(1, (M.strict || 5) + +s.dataset.mtfs)); set({ mtf_strict: M.strict }); window.mtfRender(); return; }
    const a = e.target.closest('[data-mtfa]'); if (a) { const cur = M.adx || (M.P || {}).htfAdx || 20, v = cur + 2 * a.dataset.mtfa; M.adx = v < 10 ? 0 : Math.min(50, v); set({ mtf_adx: M.adx }); window.mtfRender(); return; }
    // gap: − / + in 0.1; below 0.1 = off (0), one more − = auto (−1)
    const g = e.target.closest('[data-mtfg]'); if (g) { const step = +g.dataset.mtfg, cur = M.sep < 0 ? (M.P || {}).htfSep || 0 : M.sep; let v = Math.round((cur + 0.1 * step) * 10) / 10;
      if (M.sep === 0 && step < 0) v = -1; else v = Math.min(1.5, Math.max(0, v)); M.sep = v; if (M.P && v >= 0) M.P.htfSep = v; set({ mtf_sep: v < 0 ? null : v }); window.mtfRender(); return; }
    const a1 = e.target.closest('[data-mtfa1]'); if (a1) { const cur = M.adx1 || 0, v = cur ? cur + 2 * a1.dataset.mtfa1 : (+a1.dataset.mtfa1 > 0 ? 15 : 0); M.adx1 = v < 15 ? 0 : Math.min(50, v); set({ mtf_adx1: M.adx1 }); window.mtfRender(); return; }
    const tt = e.target.closest('[data-mtft]'); if (tt) { const all = ['H1', 'M15', 'M5'], cur = new Set(M.tfs || []); if (cur.has(tt.dataset.mtft)) { if (cur.size > 1) cur.delete(tt.dataset.mtft); else { toast(T('Нужен хотя бы один таймфрейм', 'Mindestens ein TF', 'At least one TF')); return; } } else cur.add(tt.dataset.mtft);
      M.tfs = all.filter(x => cur.has(x)); M.htf = M.tfs[0]; set({ mtf_tfs: M.tfs.map(x => x === 'H1' ? 60 : +x.slice(1)) }); window.mtfRender(); return; }
    const h = e.target.closest('[data-mtfh]'); if (h) { M.htf = +h.dataset.mtfh === 60 ? 'H1' : 'M15'; set({ mtf_htf: +h.dataset.mtfh }); window.mtfRender(); return; }
    const r = e.target.closest('[data-zpo]'); if (r && window.scrOpenPair) { // 08.12.2026 (user: a red PUT plaque with no signal): coloured CALL / PUT only for a signal younger than 60 s, else grey «wait»
      const sg = (M.log || []).find(x => x.symbol === r.dataset.zpo && Date.now() - x.t < 60000);
      window.scrOpenPair(r.dataset.zpo, sg ? { dir: sg.dir, note: T('тренд→откат', 'Trend→Rücksetzer', 'trend→pullback'), sec: Math.max(5, Math.round((sg.t + 60000 - Date.now()) / 1000)), since: sg.t }
        : { dir: r.dataset.zdir, note: T('ждём · тренд', 'warten · Trend', 'wait · trend') + ' ' + (M.htf || '') }); }
  });
  document.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.mhelp) helpOpen = e.target.open; if (e.target.dataset && e.target.dataset.mhist) histOpen = e.target.open; if (e.target.dataset && e.target.dataset.minfo) infoOpen = e.target.open; }, true);
})();
