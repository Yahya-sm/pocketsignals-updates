// 28.12.2026 (user: «Утверждаю макет», mockup v2): «Терминал» – one monolithic window in 4 zones:
//   TopBar 56 px | left «Радар активов» 280 px | centre = the REAL PocketOption window (docked by main.js over #tmSlot) + telemetry strip 56 px | right 320 px «Сигнал Gemini и статистика».
// Uses globals of app.js (state, call, esc, setHtml). Signals are virtual – no automatic trades. The Gemini key stays in the engine (config.json), never in the page.
(function () {
  if (!window.desktop || !window.desktop.termMode) return; // only in the PC app
  const CSS = `
#tm2{--bg:#0E1117;--panel:#161B22;--chip:#1F242D;--line:#2D333B;--tx:#F0F6FC;--tx2:#8B949E;--up:#00E676;--dn:#FF5252;--warn:#FFB300;position:fixed;inset:0;z-index:50;background:var(--bg);color:var(--tx);font:14px/1.4 "Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:12px}
#tm2[hidden]{display:none}
#tm2 *{box-sizing:border-box}
#tm2 .num{font-variant-numeric:tabular-nums;font-family:"Cascadia Mono",Consolas,monospace}
#tm2 .panel{background:var(--panel);border:1px solid var(--line);border-radius:12px}
#tm2 button{font:inherit;color:inherit;cursor:pointer;border:1px solid var(--line);background:var(--chip);border-radius:8px;padding:6px 12px;-webkit-app-region:no-drag}
#tm2 button:hover{border-color:#3d4550}
#tm2 input{-webkit-app-region:no-drag}
#tmTop{height:56px;flex:none;display:flex;align-items:center;gap:10px;padding:0 12px;-webkit-app-region:drag}
#tmTop .brand{display:flex;align-items:center;gap:10px}
#tmTop .dep{display:flex;flex-direction:column;line-height:1.15;padding-left:10px;border-left:1px solid var(--line);font-variant-numeric:tabular-nums}
#tmTop .dep b{font-size:15px;font-family:"Cascadia Mono",Consolas,monospace}#tmTop .dep small{font-size:11px;color:var(--tx2)}
#tmTop .tick{font-weight:700}
#tmTop .pay{background:rgba(0,230,118,.15);color:var(--up);border-radius:6px;padding:2px 8px;font-size:12px}
#tmBal{flex:1;display:flex;align-items:center;gap:8px;justify-content:center;white-space:nowrap}
#tmBal input{width:150px;accent-color:var(--up)}
#tmBalLbl,#tmAutoBal{padding:6px 12px;border-radius:8px;border:1px solid var(--line);background:var(--chip);color:inherit;font:inherit;font-weight:400;cursor:pointer;white-space:nowrap}#tmAutoBal{color:var(--tx2)}#tmAutoBal.on{background:rgba(255,179,0,.18);border-color:#FFB300;color:#FFB300}
#tm2 .hint{color:var(--tx2);font-size:11px}
#tm2 .seg{display:flex;gap:4px}#tm2 .seg button.on{background:#1b8f7a;border-color:#1b8f7a;color:#fff}
#tm2 .ai{background:#1d2a55;border-color:#3b5bdb}
#tm2 .win{padding:6px 9px}
#tmMain{flex:1;min-height:0;display:flex;gap:8px}
#tmL{width:280px;flex:none;display:flex;flex-direction:column;padding:12px;gap:8px}
#tm2 .find{width:100%;padding:12px;background:#1d2a55;border:1px solid #3b5bdb;font-weight:700;border-radius:10px}
#tm2 .find.on{background:#3b2a2a;border-color:var(--dn)}
#tmList{flex:1;overflow:auto;display:flex;flex-direction:column;gap:6px}
#tm2 .pair{height:64px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 12px;border-radius:10px;text-align:left;width:100%}
#tm2 .pair.sel{border-color:var(--up);background:#1b2a25}
#tm2 .pair.stale{opacity:.5}
#tm2 .pair b{display:block;font-size:14px}#tm2 .pair small{color:var(--tx2);font-size:12px}
#tm2 .pair .pc{font-size:18px;font-weight:700}
#tmC{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
#tmChart{flex:1;min-height:0;position:relative;overflow:hidden}
#tmSlot{position:absolute;inset:0}
#tmTele{height:56px;flex:none;display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
#tm2 .cell{display:flex;flex-direction:column;justify-content:center;padding:0 14px;border-radius:12px;background:var(--panel);border:1px solid var(--line)}
#tm2 .cell small{color:var(--tx2);font-size:11px}#tm2 .cell b{font-size:18px}
#tmR{width:320px;flex:none;display:flex;flex-direction:column;gap:8px}
#tmSig{flex:1;padding:12px;display:flex;flex-direction:column;gap:10px;overflow:auto}
#tmSt{padding:8px 12px;display:flex;flex-direction:column;gap:10px;flex:none;max-height:45%;overflow:auto}#tmStD>summary::-webkit-details-marker{display:none}#tmStD[open]>summary{margin-bottom:8px}
#tm2 .h{font-size:12px;color:var(--tx2);text-transform:uppercase;letter-spacing:.04em}
#tm2 .big{background:var(--chip);border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px}
#tm2 .sgs{font-size:11px;color:var(--tx2);line-height:1.25;margin-top:1px}#tm2 .sgs b{color:var(--tx)}#tm2 .big{gap:2px;padding:6px 10px}#tm2 .sgh{display:flex;justify-content:space-between;align-items:baseline;gap:8px}#tm2 .sgm{display:flex;justify-content:space-between;align-items:center;font-size:12px}#tm2 .cd{font-size:34px;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;font-family:"Cascadia Mono",Consolas,monospace}#tm2 .cnt{font-size:14px;font-weight:800;font-variant-numeric:tabular-nums}#tm2 .sgr{font-size:11px;line-height:1.3;max-height:2.6em;overflow:hidden}#tm2 .gobtn{margin-left:auto;padding:2px 12px;border-radius:8px;border:1px solid var(--line);background:#10151d;color:var(--tx);font-weight:600;cursor:pointer}#tm2 .gobtn:hover{border-color:var(--up)}
#tm2 .big.sgc{background:linear-gradient(135deg,#1c2331 0%,#151a24 100%);border:1px solid #262d3a;border-radius:12px;padding:8px 12px;gap:4px;box-shadow:0 2px 10px rgba(0,0,0,.35);transition:border-color .2s,box-shadow .2s}
#tm2 .big.sgc:hover{border-color:#3a4558}
#tm2 .sgh b{font-size:14px;font-weight:600;letter-spacing:.01em}
#tm2 .sgc .dir{font-size:11px;font-weight:700;letter-spacing:.06em;padding:2px 9px;border-radius:999px}
#tm2 .sgc .dir.up{background:rgba(0,230,118,.12);color:var(--up)}#tm2 .sgc .dir.dn{background:rgba(255,82,82,.12);color:var(--dn)}
#tm2 .sgc .gobtn{width:26px;height:26px;padding:0;border-radius:50%;font-size:16px;line-height:1;display:flex;align-items:center;justify-content:center;background:#10151d;margin-left:auto}
#tm2 .sgc .sgm{color:var(--tx2);font-size:12px}
#tm2 .sgc .cd{font-size:30px;font-weight:700;letter-spacing:-.02em}
#tm2 .rs{font-size:11px;font-weight:700;letter-spacing:.08em;padding:3px 10px;border-radius:999px;border:1px solid}
#tm2 .rs.w{color:var(--up);background:rgba(0,230,118,.10);border-color:rgba(0,230,118,.35)}#tm2 .rs.l{color:var(--dn);background:rgba(255,82,82,.10);border-color:rgba(255,82,82,.35)}
#tm2 .dir{font-size:16px;font-weight:800}#tm2 .up{color:var(--up)}#tm2 .dn{color:var(--dn)}
#tm2 .tags{display:flex;flex-wrap:wrap;gap:6px}#tm2 .tag2{background:#10151d;border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:12px;color:var(--tx2)}
#tm2 .bar{height:6px;border-radius:3px;background:#10151d;overflow:hidden}#tm2 .bar i{display:block;height:100%;background:var(--up)}
#tm2 .row3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#tm2 .row3 div{background:var(--chip);border-radius:10px;padding:8px 10px;border:1px solid var(--line)}
#tm2 .row3 small{display:block;color:var(--tx2);font-size:11px}#tm2 .row3 b{font-size:20px}
#tm2 .empty{color:var(--tx2);text-align:center;padding:30px 10px}
#tm2 .drawer{position:absolute;top:72px;right:8px;bottom:8px;width:316px;background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:12px;display:none;flex-direction:column;gap:8px;z-index:20;box-shadow:0 10px 40px rgba(0,0,0,.6)}
#tm2 .drawer.on{display:flex}
#tm2 .drawer .hd{display:flex;justify-content:space-between;align-items:center}
#tm2 .chat{flex:1;overflow:auto;display:flex;flex-direction:column;gap:6px}
#tm2 .bub{background:var(--chip);border-radius:10px;padding:8px 10px;max-width:92%;white-space:pre-wrap}#tm2 .bub.me{align-self:flex-end;background:#17463d}
#tm2 .inrow{display:flex;gap:6px}
#tm2 .inrow input,#tm2 .set input[type=password],#tm2 .set input[type=number]{flex:1;min-width:0;background:#0b0f18;border:1px solid var(--line);border-radius:8px;color:var(--tx);padding:8px;font:inherit}
#tm2 .set{display:flex;flex-direction:column;gap:12px}
#tm2 .set label{display:flex;flex-direction:column;gap:6px;color:var(--tx2);font-size:12px}
`;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  const setHtml = (el, h) => { if (el && el.innerHTML !== h) el.innerHTML = h; };
  const LS = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
  const ERR = { no_key: 'введите API-ключ Gemini в ⚙️', limit: 'лимит запросов Gemini, попробуйте позже', bad_key: 'Gemini отклонил ключ — проверьте его', net: 'нет интернета или Gemini недоступен', nodata: 'нет свежих свечей ни по одной паре', few: 'мало закрытых виртуальных сделок (нужно от 3)', api: 'ошибка Gemini', format: 'ответ Gemini в неверном формате', empty: 'пустой ответ Gemini', model: 'модель Gemini недоступна', desktop: 'доступно только в окне программы на ПК', busy: 'идёт предыдущий запрос' };
  const gmErr = r => (ERR[r && r.error] || 'ошибка') + (r && r.detail ? ' (' + r.detail + ')' : '');
  let on = false, root = null, sent = '', sel = LS('tm2Sel', ''), mk = LS('tm2Mk', 'all'), level = Math.min(10, Math.max(1, +LS('tm2Level', 5) || 5));
  let sessStart = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return Math.max(d.getTime(), Number(LS('tm2ResetAt', 0)) || 0); })(); // 28.12.2026: stats count TODAY (from local midnight); they no longer drop to 0 at every window restart
  let lockUntil = 0; // auto switch is blocked while a signal we switched to is still running (user: do not jump to another pair during a trade)
  let chat = [], chatBusy = false, review = null, reviewBusy = false, lastFoundKey = '';
  const hasKey = () => !!(state && state.geminiKeySet);
  const hasAny = () => !!(state && (state.geminiKeySet || state.claudeKeySet));
  const badge = m => m === 'claude' ? '🧠 Claude' : m === 'code' ? '🎯 Сканер' : '✨ Gemini';
  const lblOf = v => v <= 3 ? 'Агрессив' : v <= 7 ? 'Золотая середина' : 'Снайпер';
  const thr = v => (55 + v * 3) + ' %';
  const light = p => p.chop != null && p.chop > 61.8 ? ['🔴', 'Шум / Флэт', 'var(--dn)'] : p.otc ? ['🟡', 'OTC Канал', 'var(--warn)'] : ['🟢', 'Чистый тренд', 'var(--up)'];
  const pairs = () => (state && state.tmPairs) || [];
  const cur = () => pairs().find(p => p.symbol === sel) || pairs()[0] || null;

  function build() {
    root = document.createElement('div'); root.id = 'tm2'; root.hidden = true;
    root.innerHTML = `
<div id="tmTop" class="panel">
  <div class="brand"><b>PocketSignals</b><span class="tick" id="tmTk">–</span><span class="pay num" id="tmPy">–</span><span class="dep" id="tmDep"></span></div>
  <div id="tmBal"><input id="tmSlider" type="range" min="1" max="10" value="${level}"><span id="tmBalLbl" class="num" title="Нажмите — вернуть 5 (золотая середина)" style="cursor:pointer"></span><button id="tmAutoBal" title="Сама двигает ползунок 2–8 по состоянию рынка"></button></div>
  <div class="seg" id="tmMk"><button data-m="all">Все</button><button data-m="real">Реал</button><button data-m="otc">OTC</button></div>
  <button class="ai" id="tmAiBtn">✨ AI Чат</button><button id="tmGear" title="Настройки">⚙️</button>
  <span style="display:flex;gap:4px"><button class="win" data-w="exit" title="Выйти из Терминала">▦</button><button class="win" data-w="min" title="Свернуть">–</button><button class="win" data-w="close" title="Закрыть">✕</button></span>
</div>
<div id="tmMain">
  <aside id="tmL" class="panel"><button class="find" id="tmFind">✨ Найти сигнал (Gemini)</button><button class="find" id="tmAuto" style="margin-top:6px;background:#1F242D;color:var(--tx);font-size:13px"></button><div class="hint">Пары по чистоте графика (100 − CHOP). Нажмите на пару — график переключится.</div><div id="tmList"></div></aside>
  <section id="tmC"><div id="tmChart" class="panel"><div id="tmSlot"></div></div>
    <div id="tmTele"><div class="cell"><small>CHOP (флэт)</small><b class="num" id="vChop">–</b></div><div class="cell"><small>ADX (сила тренда)</small><b class="num" id="vAdx">–</b></div><div class="cell"><small>RSI (7)</small><b class="num" id="vRsi">–</b></div><div class="cell"><small>Порог входа</small><b class="num" id="vThr">–</b></div></div></section>
  <aside id="tmR"><div id="tmSig" class="panel"><div class="h">Сигнал Gemini</div><div id="tmSigBody"></div></div>
    <div id="tmSt" class="panel"><details id="tmStD"><summary class="h" style="cursor:pointer;list-style:none">▸ Статистика сессии</summary><div id="tmStats"></div><button id="tmReset" title="Счётчик начнётся с нуля. Сами сделки не удаляются.">↺ Сбросить статистику</button><button id="tmRep">📊 Анализ сессии</button><div id="tmRepBox" class="hint" style="white-space:pre-wrap"></div></details></div></aside>
</div>
<div class="drawer" id="tmChat"><div class="hd"><b>✨ AI Чат</b><button data-x="chat">✕</button></div><div class="hint" id="tmChatCtx"></div><div class="chat" id="tmChatLog"></div><div class="inrow"><input id="tmQ" placeholder="Спросите про текущий график"><button id="tmGo">➤</button></div></div>
<div class="drawer" id="tmSet"><div class="hd"><b>⚙️ Настройки</b><button data-x="set">✕</button></div><div class="set" id="tmSetBody"></div></div>`;
    document.body.appendChild(root);
    const $ = id => root.querySelector('#' + id);
    $('tmSlider').oninput = e => setLevel(e.target.value);
    $('tmBalLbl').onclick = () => setLevel(5);
    $('tmAutoBal').onclick = () => { const want = !(state && state.gmAuto); state.gmAuto = want; call({ action: 'gmAuto', on: want }); termRender(); };
    $('tmMk').onclick = e => { const b = e.target.closest('button'); if (!b) return; mk = b.dataset.m; try { localStorage.setItem('tm2Mk', mk); } catch {} termRender(); };
    $('tmList').onclick = e => { const b = e.target.closest('.pair'); if (b) pick(b.dataset.sym); };
    $('tmReset').onclick = () => { const d = new Date(); d.setHours(0, 0, 0, 0); sessStart = Date.now(); try { localStorage.setItem('tm2ResetAt', String(sessStart)); } catch {} call({ action: 'aiStatsReset' }); termRender(); };
  $('tmAuto').onclick = () => { try { localStorage.setItem('tm2Auto', LS('tm2Auto', '1') === '1' ? '0' : '1'); } catch {} termRender(); };
  $('tmSigBody').onclick = e => { const g = e.target.closest('[data-go]'); if (g) pick(g.dataset.go); };
  $('tmFind').onclick = () => { const hn = state.gmHunt || {}, want = !hn.on;
      state.gmHunt = { ...hn, on: want, tries: want ? 0 : hn.tries, found: null, err: null, stopped: !want, checking: want }; termRender();
      Promise.resolve(call({ action: 'geminiHunt', on: want, opts: { level, market: mk } }, 15000)).then(r => { if (want && r && !r.ok) { state.gmHunt = { on: false, err: r }; termRender(); } }); };
    $('tmAiBtn').onclick = () => openDrawer('chat');
    $('tmGear').onclick = () => openDrawer('set');
    root.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (x) closeDrawer(x.dataset.x); const w = e.target.closest('[data-w]'); if (w) { if (w.dataset.w === 'exit') toggle(false); else window.desktop.win(w.dataset.w); } });
    $('tmRep').onclick = async () => { if (reviewBusy) return; if (!hasKey()) { openDrawer('set'); return; } reviewBusy = true; setHtml($('tmRepBox'), 'Анализирую…'); $('tmRep').disabled = true;
      const r = await Promise.resolve(call({ action: 'gemini', mode: 'review', since: sessStart, level }, 40000)).catch(() => null); reviewBusy = false; $('tmRep').disabled = false;
      review = r && r.ok ? r.text : '⚠ ' + gmErr(r); setHtml($('tmRepBox'), esc(review)); };
    $('tmGo').onclick = () => { const q = $('tmQ'); const t = q.value; q.value = ''; aiAsk(t); };
    $('tmQ').onkeydown = e => { if (e.key === 'Enter') $('tmGo').click(); if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М')) { e.preventDefault(); paste(e.target); } };
    new ResizeObserver(dock).observe($('tmSlot'));
    window.addEventListener('resize', () => setTimeout(dock, 60));
    drawChat(); drawSettings();
  }
  const paste = async inp => { const t = window.desktop.clipRead ? await window.desktop.clipRead() : ''; if (!t) return; const a = inp.selectionStart == null ? inp.value.length : inp.selectionStart, b = inp.selectionEnd == null ? a : inp.selectionEnd; inp.value = inp.value.slice(0, a) + t + inp.value.slice(b); const c = a + t.length; try { inp.setSelectionRange(c, c); } catch {} };

  function setLevel(v, fromAuto) { level = Math.min(10, Math.max(1, +v || 5)); try { if (!fromAuto) call({ action: 'gmLevel', level, manual: true }); } catch {} try { localStorage.setItem('tm2Level', level); } catch {} const s1 = root.querySelector('#tmSlider'); if (s1) s1.value = level; const s2 = root.querySelector('#tmSlider2'); if (s2) s2.value = level; termRender(); }
  function openDrawer(k) { if (!root) return; const c = root.querySelector('#tmChat'), s = root.querySelector('#tmSet'); const want = k === 'chat' ? c : s, other = k === 'chat' ? s : c; other.classList.remove('on'); want.classList.toggle('on'); if (k === 'set' && want.classList.contains('on')) drawSettings(); if (k === 'chat') drawChat(); }
  function closeDrawer(k) { root.querySelector(k === 'chat' ? '#tmChat' : '#tmSet').classList.remove('on'); }
  function pick(sym) { if (!sym) return; sel = sym; try { localStorage.setItem('tm2Sel', sel); } catch {} const p = pairs().find(x => x.symbol === sym); call({ action: 'openPO', symbol: sym, lang: typeof LANG === 'string' ? LANG : 'ru', note: p ? p.name : '' }); termRender(); }

  function drawSettings() {
    const b = root.querySelector('#tmSetBody'); if (!b) return;
    const S = (state && state.settings) || {}, key = hasKey();
    b.innerHTML = `<label>Баланс «Частота ↔ Точность» (дубль ползунка)<input id="tmSlider2" type="range" min="1" max="10" value="${level}" style="accent-color:var(--up)"></label>
<label>Минимальная выплата брокера, %<input type="number" id="tmMinPay" value="${esc(String(S.min_payout ?? 80))}" min="50" max="95"></label>
<label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" id="tmSnd" ${LS('tm2Sound', '1') === '1' ? 'checked' : ''}> Звук и уведомление, когда найден сигнал</label>
<label>Gemini API Key ${key ? '(сохранён на этом ПК)' : ''}<span class="inrow"><input type="password" id="tmKey" placeholder="${key ? 'введите новый, чтобы заменить' : 'вставьте ключ'}" autocomplete="off"><button id="tmKeyPaste">Вставить</button><button id="tmKeySave">Сохранить</button></span></label>
<label>Claude API Key ${state && state.claudeKeySet ? '(сохранён на этом ПК)' : '(необязательно, для сравнения Gemini и Claude)'}<span class="inrow"><input type="password" id="tmCKey" placeholder="${state && state.claudeKeySet ? 'введите новый, чтобы заменить' : 'вставьте ключ'}" autocomplete="off"><button id="tmCKeyPaste">Вставить</button><button id="tmCKeySave">Сохранить</button></span></label>
<div class="hint">Ключи хранятся только на этом ПК. Данные пары (свечи, индикаторы) уходят в Google (Gemini) и, если задан ключ Claude, в Anthropic, но только когда сито кода пропустило пары. Ключ берётся на aistudio.google.com/app/apikey</div>`;
    b.querySelector('#tmSnd').onchange = e => { try { localStorage.setItem('tm2Sound', e.target.checked ? '1' : '0'); } catch {} };
    b.querySelector('#tmSlider2').oninput = e => setLevel(e.target.value);
    b.querySelector('#tmMinPay').onchange = e => { const v = Math.min(95, Math.max(50, +e.target.value || 80)); e.target.value = v; call({ action: 'settings', patch: { min_payout: v } }); };
    b.querySelector('#tmKeyPaste').onclick = async () => { const i = b.querySelector('#tmKey'); i.focus(); await paste(i); };
    b.querySelector('#tmKeySave').onclick = async () => { const i = b.querySelector('#tmKey'), v = i.value.trim(); if (!v) return; i.value = ''; await call({ action: 'geminiKey', key: v }); setTimeout(drawSettings, 400); };
    b.querySelector('#tmCKeyPaste').onclick = async () => { const i = b.querySelector('#tmCKey'); i.focus(); await paste(i); };
    b.querySelector('#tmCKeySave').onclick = async () => { const i = b.querySelector('#tmCKey'), v = i.value.trim(); if (!v) return; i.value = ''; await call({ action: 'claudeKey', key: v }); setTimeout(drawSettings, 400); };
    b.querySelector('#tmCKey').onkeydown = e => { if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М')) { e.preventDefault(); paste(e.target); } };
    b.querySelector('#tmKey').onkeydown = e => { if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М')) { e.preventDefault(); paste(e.target); } };
  }
  function drawChat() {
    const log = root.querySelector('#tmChatLog'); if (!log) return;
    const c = cur(); root.querySelector('#tmChatCtx').textContent = c ? `Контекст: ${c.name} · CHOP ${c.chop ?? '–'} · ADX ${c.adx ?? '–'} · RSI ${c.rsi ?? '–'}` : '';
    log.innerHTML = '<div class="bub">Спросите про текущий график. Программа сама подставит его цифры (CHOP, ADX, RSI, цена и статистика).</div>' + chat.map(m => `<div class="bub ${m.me ? 'me' : ''}">${esc(m.text)}</div>`).join('') + (chatBusy ? '<div class="bub">✨ печатает…</div>' : '');
    log.scrollTop = log.scrollHeight;
  }
  async function aiAsk(text) {
    text = String(text || '').trim(); if (!text || chatBusy) return;
    const hist = chat.slice(); chat.push({ me: true, text });
    if (!hasKey()) { chat.push({ text: 'Сначала введите API-ключ Gemini в ⚙️.' }); drawChat(); return; }
    chatBusy = true; drawChat();
    const r = await Promise.resolve(call({ action: 'gemini', mode: 'chat', question: text, symbol: sel || (cur() || {}).symbol || '', history: hist }, 30000)).catch(() => null);
    chat.push({ text: r && r.ok ? r.text : '⚠ ' + gmErr(r) }); chatBusy = false; drawChat();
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
    on = v === undefined ? !on : v; root.hidden = !on; document.body.classList.toggle('termon', on); sent = '';
    window.desktop.termMode(on);
    const b = document.getElementById('termBtn'); if (b) b.classList.toggle('on', on);
    if (on) { termRender(); setTimeout(dock, 300); setTimeout(dock, 1200); } else window.desktop.termDock(null);
  }

  const hhmmss = t => { const d = new Date(t * 1000), z = n => String(n).padStart(2, '0'); return `${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };
  function sigCard(p) {
    const sg = state.signals.find(s => s.id === p.id) || {}, up = p.dir === 'CALL', now = Date.now() / 1000, col = up ? 'var(--up)' : 'var(--dn)';
    const lead = sg.entryTime && sg.created ? sg.entryTime - sg.created / 1000 : 99, missed = lead < 8; // found less than 8 s before the entry candle: cannot be taken in time
    let line = '', frame = '';
    if (sg.result === 'WIN' || sg.result === 'LOSS') line = `<span class="rs ${sg.result === 'WIN' ? 'w' : 'l'}">${sg.result === 'WIN' ? 'ПЛЮС' : 'МИНУС'}</span>`;
    else if (sg.entryTime) {
      const a = Math.round(sg.entryTime - now), b = Math.round(sg.entryTime + sg.expiry - now), glow = up ? 'rgba(0,230,118,' : 'rgba(255,82,82,';
      if (missed) line = `<span class="cd" style="color:var(--tx2)">–</span>`;
      else if (a > 0) { line = `<span class="cd" style="color:${col}">${a}</span>`; frame = `border-color:${col};box-shadow:0 0 14px ${glow}.35)`; }
      else { line = `<span class="cd" style="color:${a > -12 ? col : 'var(--tx2)'}">${Math.max(0, b)}</span>`; if (a > -12) frame = `border-color:${col};box-shadow:0 0 18px ${glow}.5)`; }
    }
    const su = ((state.gmSetups && state.gmSetups.list) || []).find(x => x.id === sg.gmSetup), setupLine = su ? `<div class="sgs" title="${esc(su.d)}">${((sg.setups && sg.setups.length > 1) ? sg.setups.map(id => { const z = ((state.gmSetups && state.gmSetups.list) || []).find(q => q.id === id); return `<b>${esc(id)}</b> ${esc(z ? z.name : '')}`; }).join(' + ') : `<b>${esc(su.id)}</b> ${esc(su.name)}`)}</div>` : '';
    return `<div class="big sgc" data-go="${esc(p.symbol)}" title="${esc((su ? su.name + ' — ' + su.d + '. ' : '') + (p.reason || ''))} (нажмите, чтобы открыть пару)" style="cursor:pointer;border-left:3px solid ${col};${missed ? 'opacity:.6;' : ''}${frame}">
<div class="sgh"><b>${esc(p.name || p.symbol)}</b><span class="dir ${up ? 'up' : 'dn'}">${up ? '▲ ВВЕРХ' : '▼ ВНИЗ'}</span><button class="gobtn" data-go="${esc(p.symbol)}" title="Открыть пару">›</button></div>
<div class="sgm"><span>${badge(p.model)} · ${p.model === 'code' ? 'оценка ' + p.confidence : p.confidence + '%'} · ${p.expiry_min} мин</span>${line}</div>${setupLine}</div>`;
  }

  function termRender() {
    if (!on || !root || !state) return;
    const $ = id => root.querySelector('#' + id), c = cur();
    if (!sel && c) sel = c.symbol;
    $('tmTk').textContent = c ? c.name : '–'; $('tmPy').textContent = c ? c.payout + '%' : '–';
    // deposit tile as in the old program: deposit (settings.deposit, default 1000) + net of the user's own trades; today / total
    try { const dep = Number(state.settings && state.settings.deposit) || 1000, tr = (state.signals || []).filter(s => s.mine && s.trade && typeof tradeNet === 'function' && tradeNet(s) != null);
      const d0 = new Date(); d0.setHours(0, 0, 0, 0); const all = tr.reduce((a, s) => a + tradeNet(s), 0), td = tr.filter(s => (s.trade.at || s.entryTime) * 1000 >= d0.getTime()).reduce((a, s) => a + tradeNet(s), 0);
      const col = v => v > 0 ? 'var(--up)' : v < 0 ? 'var(--dn)' : 'inherit', sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
      setHtml($('tmDep'), `<b style="color:${col(all)}">${(dep + all).toFixed(2)} Fr.</b><small>сегодня <span style="color:${col(td)}">${sg(td)}</span> · всего <span style="color:${col(all)}">${sg(all)}</span></small>`); } catch {}
    if (state.gmAuto && state.gmLevel && state.gmLevel !== level) { level = state.gmLevel; try { localStorage.setItem('tm2Level', level); } catch {} const s1 = root.querySelector('#tmSlider'); if (s1) s1.value = level; const s2 = root.querySelector('#tmSlider2'); if (s2) s2.value = level; }
    $('tmBalLbl').textContent = `${level} • ${lblOf(level)}`; $('tmAutoBal').textContent = '⚡ Автобаланс'; $('tmAutoBal').classList.toggle('on', !!(state && state.gmAuto));
    [...$('tmMk').children].forEach(b => b.classList.toggle('on', b.dataset.m === mk));
    const list = pairs().filter(p => mk === 'all' || (mk === 'otc') === p.otc);
    setHtml($('tmList'), list.map(p => { const l = light(p); return `<button class="pair ${p.symbol === sel ? 'sel' : ''} ${p.fresh ? '' : 'stale'}" data-sym="${esc(p.symbol)}"><span><b>${esc(p.name)}</b><small>${l[0]} ${l[1]}${p.fresh ? '' : ' · нет свежих данных'}</small></span><span class="pc num" style="color:${l[2]}">${p.purity ?? '–'}%</span></button>`; }).join('') || '<div class="empty">Нет данных по парам. Выберите пары в обычном режиме программы.</div>');
    $('vChop').textContent = c && c.chop != null ? c.chop : '–'; $('vAdx').textContent = c && c.adx != null ? c.adx : '–'; $('vRsi').textContent = c && c.rsi != null ? c.rsi : '–'; $('vThr').textContent = thr(level);
    { const lk = Date.now() / 1000 < lockUntil, on = LS('tm2Auto', '1') === '1'; $('tmAuto').textContent = on ? (lk ? '🔒 Авто-переход: вкл (пока идёт сделка — не прыгает)' : '🔀 Авто-переход на сигнал: вкл') : '⛔ Авто-переход: выкл (только кнопкой)'; }
    const hn = state.gmHunt || {}, fb = $('tmFind'); fb.textContent = hn.on ? '⏹ Остановить сканер' : '🎯 Запустить сканер сетапов'; fb.classList.toggle('on', !!hn.on);
    // active AI signals come from the signal list itself (not from the hunt state): they survive a restart / a hunt reset and never vanish
    const nowS = Date.now() / 1000, act = (state.signals || []).filter((s, i, arr) => (/^n_(gemini|claude|setup)$/.test(s.strategy)) && s.entryTime && nowS < s.entryTime + (s.expiry || 120) + 150 && arr.findIndex(x => x.symbol === s.symbol && (/^n_(gemini|claude|setup)$/.test(x.strategy)) && x.entryTime && nowS < x.entryTime + (x.expiry || 120) + 150) === i).slice(0, 3)
      .map(s => ({ id: s.id, name: s.name, symbol: s.symbol, dir: s.dir, confidence: s.gmConf || s.strength || 0, expiry_min: Math.max(1, Math.round((s.expiry || 60) / 60)), market_type: s.pattern || '', reason: String(s.reason || '').replace(/^[^:]*:\s*/, ''), model: s.aiModel || (s.strategy === 'n_claude' ? 'claude' : 'gemini') }));
    let body = '';
    if (hn.on) body = `<div class="hint" style="text-align:center;padding:4px 0">🔎 ${hn.checking ? 'Сканирую пары…' : (hn.sieve && !hn.sieve.passed) ? 'Рынок в шуме' : 'Сигнала пока нет'} · попытка ${hn.tries || 1}${hn.nextAt ? ' · ещё ' + Math.max(0, Math.round((hn.nextAt - Date.now()) / 1000)) + ' с' : ''}${hn.sieve ? ' · сито ' + hn.sieve.passed + '/' + hn.sieve.checked : ''}${hn.why ? '<br>' + esc(hn.why) : ''}</div>`;
    if (act.length) body = (hn.on ? body : '') + act.map(sigCard).join('');
    else if (hn.on) {}
    else if (false) body = (hn.note ? `<div class="hint">Сводка рынка: ${esc(hn.note)}</div>` : '') + `<div class="hint">Попыток: ${hn.tries}. Вход на следующую свечу.</div>`;
    else if (hn.err) body = `<div class="empty">⚠ ${esc(gmErr(hn.err))}</div>`;
    else if (hn.giveUp) body = `<div class="empty">За ${hn.tries} попыток сигнала не нашлось. Нажмите «Найти сигнал» ещё раз.</div>`;
    else if (hn.stopped) body = `<div class="empty">Поиск остановлен (попыток: ${hn.tries || 0}).</div>`;
    else body = `<div class="empty">Нажмите «Найти сигнал», чтобы просканировать ${list.filter(p => p.fresh).length || pairs().filter(p => p.fresh).length} пар</div>`;
    setHtml($('tmSigBody'), body);
    // BIG numbers = the user's OWN trades (seen in PocketOption); below = automatic virtual trades of the program per AI model
    const mineT = state.signals.filter(s => s.mine && s.trade && (s.trade.result === 'WIN' || s.trade.result === 'LOSS') && (s.trade.at || s.entryTime) * 1000 >= sessStart), mw = mineT.filter(s => s.trade.result === 'WIN').length, ml = mineT.length - mw;
    const fin = st => state.signals.filter(s => s.strategy === st && (s.created || 0) >= sessStart && (s.result === 'WIN' || s.result === 'LOSS')), sm = a => { const w = a.filter(s => s.result === 'WIN').length; return { w, l: a.length - w, p: a.length ? Math.round(100 * w / a.length) + '%' : '–' }; };
    const tt = state.aiTotals || { gemini: { w: 0, l: 0 }, claude: { w: 0, l: 0 } }, sx = o => ({ w: o.w, l: o.l, p: o.w + o.l ? Math.round(100 * o.w / (o.w + o.l)) + '%' : '–' });
    const gm = sx(tt.gemini), cl = sx(tt.claude), sc = sx(tt.setup || { w: 0, l: 0 }), bq = tt.byScore || {}, bsx = tt.bySetup || {}; // lifetime, saved on disk, resets only by the manual button
    const rowA = (n, x) => `<div style="display:flex;justify-content:space-between"><span>${n}</span><span><b class="up">${x.w}+</b> / <b class="dn">${x.l}−</b> · ${x.p}</span></div>`;
    setHtml($('tmStats'), `<div class="hint" style="margin-bottom:4px">Мои сделки</div><div class="row3"><div><small>Плюсы</small><b class="num up">${mw}</b></div><div><small>Минусы</small><b class="num dn">${ml}</b></div><div><small>Винрейт</small><b class="num">${mineT.length ? Math.round(100 * mw / mineT.length) + '%' : '–'}</b></div></div><div class="hint" style="margin:10px 0 4px">Автоматические сделки программы (виртуальные, всего с последнего ручного сброса)</div><div class="num" style="line-height:1.7;font-size:13px">${rowA('🎯 Сканер сетапов', sc)}${rowA('✨ Gemini', gm)}${rowA('🧠 Claude', cl)}</div><div class="hint" style="margin:8px 0 2px">Сканер по оценке сигнала</div><div class="num" style="line-height:1.6;font-size:13px">${['30–49', '50–59', '60–69', '70+'].map(k => rowA('оценка ' + k, sx(bq[k] || { w: 0, l: 0 }))).join('')}</div><div class="hint" style="margin:8px 0 2px">Сканер по сетапам</div><div class="num" style="line-height:1.6;font-size:13px">${Object.keys(bsx).sort().map(k => rowA(k + ' ' + (((state.gmSetups && state.gmSetups.list) || []).find(z => z.id === k) || {}).name, sx(bsx[k]))).join('') || '<span class="hint">пока нет закрытых сигналов</span>'}</div><div class="hint" style="margin:8px 0 2px">Вход по оценке тренда (5 мин)</div><div class="num" style="line-height:1.6;font-size:13px">${rowA('по тренду', sx(tt.trend ? tt.trend.with : { w: 0, l: 0 }))}${rowA('против тренда', sx(tt.trend ? tt.trend.against : { w: 0, l: 0 }))}${rowA('боковик', sx(tt.trend ? tt.trend.flat : { w: 0, l: 0 }))}</div>`);
    { const ids = act.filter(a => { const sg = state.signals.find(s => s.id === a.id); return sg && sg.entryTime > nowS - 20; }).map(a => a.id); if (lastFoundKey === '') lastFoundKey = '|' + ids.join(','); const fresh = ids.filter(i => !lastFoundKey.split('|')[1].split(',').includes(i)); if (fresh.length) { lastFoundKey = '|' + ids.concat(lastFoundKey.split('|')[1].split(',')).join(','); const f = act.find(a => a.id === fresh[0]); if (LS('tm2Auto', '1') === '1' && Date.now() / 1000 > lockUntil && (state.signals.find(s => s.id === f.id) || {}).strategy !== 'n_setup') { pick(f.symbol); const sg = state.signals.find(s => s.id === f.id); lockUntil = sg ? sg.entryTime + (sg.expiry || 120) : 0; } alertFound([f]); } } // the chart follows the found signal
  }
  // sound + Windows notification the moment a signal is found (can be switched off in ⚙️); the window may be behind PocketOption, so it never depends on focus
  function alertFound(list) {
    if (LS('tm2Sound', '1') !== '1') return;
    try { if (typeof beep === 'function') beep(typeof soundOf === 'function' ? soundOf('n_gemini') : 'default'); } catch {}
    try { if (navigator.vibrate) navigator.vibrate([150, 80, 150]); } catch {}
    try { const f = list[0], sg = state.signals.find(s => s.id === f.id) || {}; if (window.Notification && Notification.permission === 'granted') new Notification(`${f.dir === 'CALL' ? '🟢⬆️' : '🔴⬇️'} ${f.dir} · ${f.name || f.symbol}`, { body: `${badge(f.model)} · ${f.confidence}% · ${f.expiry_min} мин${sg.entryTime ? ' · вход в ' + hhmmss(sg.entryTime) : ''}`, icon: 'icon.png' }); } catch {}
  }
  // the old auto switch of the chart (app.js: signal / radar auto-open) must not jump away while a trade is running (user 28.12.2026)
  window.termHold = () => { if (!on) return false; const n = Date.now() / 1000; return n < lockUntil || (state.signals || []).some(s => ((/^n_(gemini|claude|setup)$/.test(s.strategy)) && s.entryTime && n < s.entryTime + (s.expiry || 120)) || (s.mine && s.trade && !s.trade.result)); };
  // ⚡ Автобаланс now runs in the engine (engine._gmAutoTick, state.gmAuto / state.gmLevel): the same for the Terminal and the home «✨ Gemini»
  window.termRender = termRender;
  setInterval(() => { if (on && state && state.gmHunt && (state.gmHunt.on || (state.gmHunt.found || []).length || (state.signals || []).some(s => (/^n_(gemini|claude|setup)$/.test(s.strategy)) && !s.result))) termRender(); }, 1000);

  function addBtn() {
    const w = document.getElementById('winctl'); if (!w || document.getElementById('termBtn')) return;
    const b = document.createElement('button'); b.id = 'termBtn'; b.textContent = '▦'; b.title = 'Терминал: пары · график PocketOption · сигналы';
    b.addEventListener('click', () => toggle());
    w.insertBefore(b, w.firstChild);
  }
  addBtn(); document.addEventListener('DOMContentLoaded', addBtn);
})();
