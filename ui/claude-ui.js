// 11.12.2026 (user): button «Отобрать (Claude)» on the main screen. One press = one paid request with the user's own API key.
// Uses the globals of app.js (call, esc, LANG, state, toast).
(function () {
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  let busy = false, res = null, at = 0, keyOpen = false;
  const ERR = e => ({ no_key: T('Сначала введите ключ API', 'Zuerst API-Schlüssel eingeben', 'Enter your API key first'), bad_key: T('Ключ не принят', 'Schlüssel abgelehnt', 'Key rejected'),
    busy: T('Уже идёт отбор', 'Läuft bereits', 'Already running'), net: T('Нет связи с Claude', 'Keine Verbindung', 'Cannot reach Claude'), desktop: T('Только в окне программы', 'Nur im Programmfenster', 'Only in the program window') })[e] || T('Ошибка Claude', 'Fehler', 'Claude error');
  function html() {
    const has = !!(typeof state !== 'undefined' && state && state.claudeKeySet);
    let h = `<div class="clrow"><button type="button" class="clgo" data-cl="go">${busy ? '⏳ ' + T('Claude смотрит…', 'Claude prüft…', 'Claude is looking…') : '🤖 ' + T('Отобрать сигналы (Claude)', 'Signale auswählen (Claude)', 'Pick signals (Claude)')}</button><button type="button" data-cl="key" title="${T('Ключ API', 'API-Schlüssel', 'API key')}">🔑</button></div>`;
    if (keyOpen || !has) h += keyOpen ? `<div class="clrow" style="margin-top:6px"><input id="clKey" type="password" autocomplete="off" placeholder="${has ? T('ключ сохранён – новый сюда', 'gespeichert – neuer hier', 'saved – new one here') : 'sk-ant-…'}"><button type="button" data-cl="save">${T('Сохранить', 'Speichern', 'Save')}</button></div><small>${T('Ключ создаётся на platform.claude.com. Каждое нажатие платное. Пустое поле + «Сохранить» удаляет ключ.', 'Schlüssel: platform.claude.com. Jeder Klick kostet.', 'Get it at platform.claude.com. Every press costs money.')}</small>` : '';
    if (res && !res.ok) h += `<div class="clp">${esc(ERR(res.error))}<small>${esc(res.detail || '')}</small></div>`;
    else if (res) {
      h += res.picks.map(p => `<div class="clp" data-clsym="${esc(p.symbol)}"><b>${esc(p.name)} ${p.dir === 'CALL' ? '▲ CALL' : '▼ PUT'}</b> · ${p.payout}%<small>${esc(p.reason)}</small><small>${esc(p.sources.join(' · '))}</small></div>`).join('')
        || `<div class="clp">${res.checked ? T('Чистых сигналов сейчас нет', 'Gerade keine sauberen Signale', 'No clean signals now') : T('Сейчас нет ни одного сигнала', 'Gerade keine Signale', 'No signals right now')}</div>`;
      const s = res.stats || { w: 0, n: 0 };
      h += `<small>${esc(res.note || '')} · ${new Date(at).toLocaleTimeString().slice(0, 5)}${s.n ? ` · ${T('проверено за 1 мин', 'nach 1 Min geprüft', 'checked after 1 min')}: ${s.w}/${s.n}` : ''} · ${T('не гарантия', 'keine Garantie', 'no guarantee')}</small>`;
    }
    return h;
  }
  function draw() { const el = document.getElementById('claudeBox'); if (!el) return; if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; const h = html(); if (el.dataset.h !== h) { el.innerHTML = h; el.dataset.h = h; } }
  document.addEventListener('click', async e => {
    const row = e.target.closest && e.target.closest('#claudeBox [data-clsym]');
    if (row) { call({ action: 'openPO', symbol: row.dataset.clsym, lang: LANG }).then(x => { if (window.AndroidApp && typeof poOpen === 'function') poOpen((x && x.name) || row.dataset.clsym, row.dataset.clsym); }); return; }
    const b = e.target.closest && e.target.closest('#claudeBox [data-cl]'); if (!b) return;
    if (b.dataset.cl === 'key') { keyOpen = !keyOpen; draw(); return; }
    if (b.dataset.cl === 'save') { const i = document.getElementById('clKey'), key = i ? i.value : ''; if (i) { i.value = ''; i.blur(); } const r = await call({ action: 'claudeKey', key }); if (r.ok) { keyOpen = false; if (state) state.claudeKeySet = !!key.trim(); res = null; } else res = r; draw(); return; }
    if (busy) return;
    if (!(state && state.claudeKeySet)) { keyOpen = true; res = null; draw(); return; }
    busy = true; res = null; draw();
    res = await call({ action: 'claudePick', lang: LANG }, 90000); if (!res.picks && res.ok) res = { ok: false, error: 'net' };
    at = Date.now(); busy = false; draw();
  });
  setInterval(draw, 1000);
})();
