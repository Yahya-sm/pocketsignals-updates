// Screener tab (01.12.2026, user): indicator matrix × timeframes for one pair, recommendation per timeframe with the reason,
// pair list for one timeframe, market overview (share of indicators up / down – NOT the share of traders, we do not have that).
// Uses the globals of app.js (state, LANG, call, esc). Data: state.screener from engine.screenerState().
(function () {
  const T = (ru, de, en) => (LANG === 'de' ? de : LANG === 'en' ? en : ru);
  const tx = o => (o ? (o[LANG] || o.ru || '') : '');
  const box = () => document.getElementById('scrBox');
  const active = () => { const s = document.getElementById('screener'); return s && s.classList.contains('active'); };
  let sub = 'matrix', cell = null, alOpen = false, foldOpen = false, pOpen = false; try { sub = localStorage.getItem('scrSub') || 'table'; } catch {} if (sub === 'list' || sub === 'overview') sub = 'table';
  const setHtml = (el, html) => { if (el && el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; } };
  const arrows = s => s == null ? '<span class="z0">·</span>' : s > 0 ? `<span class="zu">${'▲'.repeat(s)}</span>` : s < 0 ? `<span class="zd">${'▼'.repeat(-s)}</span>` : '<span class="z0">–</span>';
  const recCls = r => !r ? '' : /BUY/.test(r.code) ? 'rbuy' : /SELL/.test(r.code) ? 'rsell' : 'rwait';
  const NAMES = { Williams: "William's" };

  // 09.12.2026 (user): hold ▤ on a pair → a panel with the indicator votes (M1…D1) of exactly that pair; release → gone.
  let peekTok = 0, peekHeld = false;
  function peekHtml(p) {
    const S = state.screener || {}, m = p.matrix || [], offS = new Set((S.w && S.w.off) || []);
    const hm = t => new Date(t * 1000).toLocaleTimeString(LANG === 'en' ? 'en-GB' : LANG, { hour: '2-digit', minute: '2-digit' });
    const head = `<tr><th></th>${m.map(c => `<th>${c.tf}<small>${c.last ? hm(c.last) : '–'}</small></th>`).join('')}</tr>`;
    const body = (S.rows || []).filter(r => r !== 'ZigZag').map(r => `<tr class="${offS.has(r) ? 'zz' : ''}"><td>${NAMES[r] || r}</td>${m.map(c => { const v = c.cells && c.cells[r]; return `<td>${arrows(v ? v.s : null)}</td>`; }).join('')}</tr>`).join('');
    const votes = `<tr class="zvt"><td>${T('Голосов', 'Stimmen', 'Votes')}</td>${m.map(c => `<td><span class="zu">${c.up || 0}▲</span> <span class="zd">${c.down || 0}▼</span></td>`).join('')}</tr>`;
    const rec = `<tr class="zvt"><td>${T('Итог', 'Ergebnis', 'Result')}</td>${m.map(c => `<td><b class="${recCls(c.rec)}">${c.rec ? (/BUY/.test(c.rec.code) ? '↗' : /SELL/.test(c.rec.code) ? '↘' : '–') : '·'}</b></td>`).join('')}</tr>`;
    return `<div class="zpkh"><b>${esc(p.name)}</b><small>${T('отпустите — скроется', 'loslassen = zu', 'release to close')}</small></div><table class="zmat">${head}${body}${votes}${rec}</table>`;
  }
  function peekShow(html) {
    let el = document.getElementById('zpeek'); if (!el) { el = document.createElement('div'); el.id = 'zpeek'; document.body.appendChild(el); }
    el.innerHTML = html; el.hidden = !html;
  }
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('[data-zpk]'); if (!b) return;
    e.preventDefault(); peekHeld = true; const tok = ++peekTok;
    Promise.resolve(call({ action: 'scrpeek', symbol: b.dataset.zpk })).then(x => { if (peekHeld && tok === peekTok && x && x.peek) peekShow(peekHtml(x.peek)); });
  });
  const peekEnd = () => { if (!peekHeld) return; peekHeld = false; peekTok++; peekShow(''); };
  ['pointerup', 'pointercancel', 'blur'].forEach(ev => (ev === 'blur' ? window : document).addEventListener(ev, peekEnd));
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('[data-zpk]')) e.preventDefault(); });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-zpk]')) { e.stopImmediatePropagation(); e.preventDefault(); } }, true); // not "open the pair"

  function matrixHtml(S) {
    const m = S.matrix || [];
    // 02.12.2026: under each TF the time of its newest candle (like the reference app); red = older than 2 candles + 2 min.
    const hm = t => new Date(t * 1000).toLocaleTimeString(LANG === 'en' ? 'en-GB' : LANG, { hour: '2-digit', minute: '2-digit' });
    const old = c => c.last && Date.now() / 1000 - c.last > 2 * c.sec + 120;
    const head = `<tr><th></th>${m.map(c => `<th>${c.tf}<small class="${old(c) ? 'zold' : ''}" title="${c.n || 0} ${T('свечей', 'Kerzen', 'candles')}">${c.last ? hm(c.last) : '–'}</small></th>`).join('')}</tr>`;
    const offS = new Set((S.w && S.w.off) || []);
    const body = S.rows.map(r => `<tr class="${r === 'ZigZag' || offS.has(r) ? 'zz' : ''}"><td>${NAMES[r] || r}${r === 'ZigZag' ? `<small>${T('не голосует', 'stimmt nicht ab', 'no vote')}</small>` : offS.has(r) ? `<small>${T('выкл', 'aus', 'off')}</small>` : ''}</td>${m.map(c => {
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
  const sinceTxt = r => r.since ? `<small class="zsince ${r.skew > 0 ? 'zu' : 'zd'}">${psAge(r.since)}</small>` : ''; // 07.12.2026: running m:ss
  // 02.12.2026 (user): «in one direction» in the pair list – under the badge a small line: how many of the chosen timeframes
  // (from M1 on) have MA10/20/50 pointing the same way; pairs where all of them agree come first. Settings in a thin spoiler.
  const alLine = r => { const a = r.al; if (!a || !a.n) return '';
    const full = a.k >= a.n, m = full && a.since ? Math.floor((Date.now() - a.since) / 60000) : null;
    return `<small class="zal ${full ? (a.dir > 0 ? 'zu full' : 'zd full') : ''}">${a.k ? (a.dir > 0 ? '▲ ' : '▼ ') + a.tfs.join('·') : '–'} ${a.k}/${a.n}${full ? ' · ' + (m < 1 ? T('только что', 'gerade eben', 'just now') : T(`${m} мин`, `${m} min`, `${m} min`)) : ''}</small>`; };
  function alSpoiler(S) {
    const smX = ((state.settings && state.settings.allStrategies) || []).find(s => s.key === 'n_scrma'); if (!smX) return '';
    const smP = smX.params || {}, smOn = ((state.settings && state.settings.strategies) || []).includes('n_scrma');
    const tfs = [['M1', smP.sm_m1 !== false], ['M5', smP.sm_m5 !== false], ['M15', smP.sm_m15 !== false], ['M30', !!smP.sm_m30], ['H1', !!smP.sm_h1], ['H4', !!smP.sm_h4], ['D1', !!smP.sm_d1]];
    const on = tfs.filter(z => z[1]).map(z => z[0]), lbl = on.length ? on.join('+') : '–';
    return `<details class="zsmd" ${alOpen ? 'open' : ''}><summary>${T('В одну сторону', 'In eine Richtung', 'One way')}: ${lbl} (${on.length})${S.alOn === false ? ' · ' + T('выкл', 'aus', 'off') : ''}${smOn ? ' · ' + T('в ленту', 'im Feed', 'to feed') : ''}</summary>
      <label class="zsmrow"><input type="checkbox" data-zal="1" ${S.alOn !== false ? 'checked' : ''}> ${T('Показывать в парах', 'In der Paarliste zeigen', 'Show in the pair list')}</label>
      <label class="zsmrow"><input type="checkbox" data-zsm="1" ${smOn ? 'checked' : ''}> ${T('Сигналы в ленту (стратегия «Скринер: MA в одну сторону»)', 'Signale in den Feed', 'Signals to the feed')}</label>
      <div class="zsmtf">${T('таймфреймы (любые):', 'Zeitrahmen (beliebig):', 'timeframes (any):')} ${tfs.map(([l, v], i) => `<button class="zmini ${v ? 'on' : ''}" data-zsmtf="${i}">${l}</button>`).join('')}</div>
      <small class="hint">${T('MA10/20/50 на всех выбранных таймфреймах смотрят в одну сторону. Без бэктеста.', 'MA10/20/50 auf allen gewählten Zeitrahmen gleich. Ohne Backtest.', 'MA10/20/50 agree on all chosen timeframes. Not backtested.')}</small></details>`;
  }
  function listHtml(S) {
    const full = r => r.al && r.al.n && r.al.k >= r.al.n ? 1 : 0;
    const sorted = byStrength(S.list || [], 'total').sort((x, y) => full(y) - full(x));
    const rows = sorted.map(r => `<div class="zrow ${full(r) ? 'zfull' : ''}" data-zpo="${esc(r.symbol)}"><b>${esc(r.name)}${sinceTxt(r)}</b><span class="zbcol"><span class="zbadge ${recCls(r.rec)}">${r.rec ? (r.rec.code === 'BUY' || r.rec.code === 'STRONG_BUY' ? '↗ ' : r.rec.code === 'WAIT' ? '' : '↘ ') + esc(tx(r.rec.txt)) : T('загрузка…', 'lädt…', 'loading…')}</span>${S.alOn !== false ? alLine(r) : ''}</span>
      <button type="button" class="zpk" data-zpk="${esc(r.symbol)}" title="${T('Держите — покажет индикаторы этой пары, отпустите — скроется', 'Halten = Indikatoren dieses Paars', 'Hold to peek at the indicators of this pair')}">▤</button><button class="zpo" data-zpo="${esc(r.symbol)}">PO ↗</button>${r.key ? `<button class="zx" data-zoff="${esc(r.key)}" data-zname="${esc(r.name)}" title="${T('Не сканировать эту пару', 'Paar nicht scannen', 'Do not scan this pair')}">✕</button>` : ''}</div>`).join('');
    // 02.12.2026 (user): only the tab bar stays visible; timeframe, «in one direction» and the hint sit in one thin spoiler.
    return `<details class="zsmd zpset" ${pOpen ? 'open' : ''}><summary>⚙ ${T('Таймфрейм', 'Zeitrahmen', 'Timeframe')} ${esc(S.tf || 'M1')}</summary>` + alSpoiler(S) + tfSel(S) + `<p class="hint">${T('✕ — пара больше не сканируется нигде (сигналы, радар, скринер) и не запрашивает данные. Вернуть: Настройки → Рынки → ▾ → переключатель пары.', '✕ = Paar nirgends mehr scannen. Zurück: Einstellungen → Märkte.', '✕ = stop scanning this pair everywhere. Undo: Settings → Markets.')}</p></details>` + (rows || `<p class="hint">${T('Нет пар в сканировании', 'Keine Paare', 'No pairs')}</p>`);
  }
  // 02.12.2026 (user: colours flipping made 100 % down hard to read): one bar per pair in the direction that dominates –
  // «▲ 95 % вверх» green or «▼ 100 % вниз» red; skews that pass the ADX filter first, then by share. ADX chips: step by step stricter.
  // 05.12.2026 (user): «Лесенка» – pairs moving like a staircase right now (higher highs + higher lows, or the mirror) and
  // where they are: pullback (zone to wait for an entry with the trend), deep pullback, at the top, new step rising.
  let stOpen = false;
  function stairsHtml(S) {
    const St = S.stairs || { rows: [], tf: 'M1', n: 2, k: 2 };
    const PH = { PULL: ['zsp', T('откат', 'Rücksetzer', 'pullback')], DEEP: ['zsd', T('глубокий откат', 'tiefer Rücksetzer', 'deep pullback')], TOP: ['zst', T('у вершины', 'am Hoch', 'at the top')], IMPULSE: ['zsi', T('новая ступень', 'neue Stufe', 'new step')] };
    const rows = St.rows.map(r => { const [cl, txt] = PH[r.phase] || ['', r.phase], up = r.dir > 0;
      return `<div class="zstr" data-zpo="${esc(r.symbol)}" data-zdir="${up ? 'CALL' : 'PUT'}"><b>${esc(r.name)}</b><span class="zsdir ${up ? 'up' : 'dn'}">${up ? '↗' : '↘'} ${r.steps + 1} ${T('ступ.', 'Stufen', 'steps')}</span><span class="zsph ${cl}">${txt}${r.phase === 'IMPULSE' ? '' : ' ' + r.pct + '%'}</span>${r.q != null ? `<em class="zsq" title="${T('прямота лесенки', 'Geradheit', 'straightness')}">${r.q}%</em>` : ''}<small title="${T('лесенка замечена', 'Treppe erkannt', 'staircase found')}">${r.seen ? psAge(r.seen) : ''}</small><button type="button" class="zpk" data-zpk="${esc(r.symbol)}">▤</button></div>`; }).join('');
    const tfs = ['M1', 'M2', 'M3', 'M5', 'M15'].map(x => `<button class="ztfb ${St.tf === x ? 'on' : ''}" data-zstf="${x.slice(1)}">${x}</button>`).join('');
    const st = (k, txt) => `<span class="zstp"><button data-zstep="${k}|-1">−</button><b>${txt}</b><button data-zstep="${k}|1">+</button></span>`;
    return `<details class="zsmd zpset" ${stOpen ? 'open' : ''} data-zstopen="1"><summary>⚙ ${T('Настройки', 'Einstellungen', 'Settings')}: ${St.tf} · ${T('от', 'ab', 'from')} ${St.n + 1} ${T('ступеней', 'Stufen', 'steps')}</summary>`
      + `<div class="zbar">${tfs}</div>`
      + `<div class="zbar">${T('Ступеней от', 'Stufen ab', 'Steps from')} ${st('stair_n', St.n + 1)}</div>`
      + `<div class="zbar">${T('Размер ступени ×', 'Stufengröße ×', 'Step size ×')} ${st('stair_k', St.k)} <small>${T('средней свечи', 'mittlere Kerze', 'mean candle')}</small></div>`
      + `<div class="zbar">${T('Свечи не меньше', 'Kerzen mindestens', 'Candles at least')} ${st('stair_cmin', St.cmin ? '×' + St.cmin : T('выкл', 'aus', 'off'))} <small>${T('обычных для пары', 'des Üblichen', 'of usual')}</small></div>`
      + `<div class="zbar">${T('Свечи не больше', 'Kerzen höchstens', 'Candles at most')} ${st('stair_cmax', St.cmax ? '×' + St.cmax : T('выкл', 'aus', 'off'))} <small>${T('обычных для пары', 'des Üblichen', 'of usual')}</small></div>`
      + `<div class="zbar">${T('Откат внутри лесенки не глубже', 'Rücksetzer höchstens', 'Pullback inside at most')} ${st('stair_ret', (St.ret ?? 80) >= 100 ? T('выкл', 'aus', 'off') : (St.ret ?? 80) + '%')} <small>${T('прошлой ступени', 'der Stufe davor', 'of the step before')}</small></div>`
      + `<div class="zbar">${T('Ровность: меньшая ступень от средней', 'Gleichmäßigkeit', 'Evenness: smallest step of average')} ${st('stair_even', (St.even ?? 30) ? (St.even ?? 30) + '%' : T('выкл', 'aus', 'off'))}</div>`
      + `<div class="zbar">${T('Прямота (насколько цена идёт по линии)', 'Geradheit', 'Straightness')} ${st('stair_r2', (St.r2 ?? 50) ? (St.r2 ?? 50) + '%' : T('выкл', 'aus', 'off'))}</div>`
      + `<p class="hint">${T('Чем выше ровность и прямота и чем меньше допустимый откат, тем меньше пар, но тем больше они похожи на настоящую лесенку. Старая, уже закончившаяся лесенка не показывается.', 'Strenger = weniger, aber sauberere Treppen.', 'Stricter = fewer but cleaner staircases.')}</p>`
      + `<p class="hint">${T('Лесенка = подряд растущие вершины и растущие впадины (или падающие). «Откат» = цена вернулась на 25–62 % последней ступени и ещё не пробила предыдущую впадину — здесь ждут вход по тренду. Это структура рынка, не сигнал: в истории вход по лесенке на откате давал около 50 %, на глубоком откате M5 — 51–53 %.', 'Treppe = steigende Hochs und Tiefs nacheinander. Struktur, kein Signal.', 'Staircase = rising highs and lows one after another. Structure, not a signal.')}</p></details>`
      + (rows || `<p class="hint">${T('Сейчас нет пар с лесенкой по этим настройкам', 'Gerade keine Treppe', 'No staircase right now')}</p>`);
  }
  function overviewHtml(S) {
    const dom = r => r.pct == null ? -1 : Math.max(r.pct, 100 - r.pct);
    // 02.12.2026 (user): only the best – pairs below the reliability (share ≥ thr), below the payout or outside the ADX range are hidden.
    const thr = S.thr || 90, pass = r => r.pct != null && dom(r) >= thr && r.payOk !== false && ((!S.adxMin && !S.adxMax) || r.adxIn);
    const all = S.list || [], list = all.filter(pass).sort((x, y) => (y.skew ? 1 : 0) - (x.skew ? 1 : 0) || dom(y) - dom(x)), hidden = all.length - list.length;
    const rows = list.map(r => { if (r.pct == null) return `<div class="zov"><span>${esc(r.name)}</span><i class="hint">${T('загрузка…', 'lädt…', 'loading…')}</i></div>`;
      const up = r.pct >= 50, d = dom(r), cls = up ? 'zu' : 'zd';
      const ax = r.adx == null ? '' : `<small class="zadx ${S.adxMin ? (r.adx >= S.adxMin ? 'ok' : 'low') : ''}">ADX ${r.adx}</small>`;
      return `<div class="zov ${r.skew ? 'zsk' : ''}" data-zpo="${esc(r.symbol)}"><span>${esc(r.name)}${sinceTxt(r)}</span><div class="zdom ${up ? 'up' : 'dn'}"><b style="width:${d}%"></b><i class="${cls}">${up ? '▲' : '▼'} ${d}% ${up ? T('вверх', 'hoch', 'up') : T('вниз', 'runter', 'down')}</i></div>${ax}<button type="button" class="zpk" data-zpk="${esc(r.symbol)}" title="${T('Держите — покажет индикаторы этой пары, отпустите — скроется', 'Halten = Indikatoren dieses Paars', 'Hold to peek at the indicators of this pair')}">▤</button></div>`; }).join('');
    const st = (k, v, txt) => `<span class="zstp"><button data-zstep="${k}|-1">−</button><b>${txt}</b><button data-zstep="${k}|1">+</button></span>`;
    const adxF = S.adxMin ? S.adxMin : T('выкл', 'aus', 'off'), adxT = S.adxMax ? S.adxMax : '∞', payT = S.payMin ? S.payMin + '%' : T('все', 'alle', 'all');
    const flt = `<div class="zflt"><div><span>ADX ${T('от', 'von', 'from')}</span>${st('scr_adx', S.adxMin, adxF)}<span>${T('до', 'bis', 'to')}</span>${st('scr_adx_max', S.adxMax, adxT)}</div>
      <div><span>${T('Индикаторов в одну сторону от', 'Indikatoren eine Richtung ab', 'Indicators one way from')}</span>${st('scr_thr', thr, thr + '%')}</div></div>`; // 02.12.2026: payout row removed (user meant the share of indicators = «Надёжность»)
    const none = `<p class="hint">${T(`Сейчас нет пар, прошедших фильтры (скрыто ${hidden}). Понизьте порог индикаторов или расширьте ADX.`, `Keine Paare (${hidden} ausgeblendet).`, `No pairs pass (${hidden} hidden).`)}</p>`;
    return tfSel(S) + flt + `${rows || none}${rows && hidden ? `<p class="hint">${T(`скрыто ${hidden} пар ниже фильтров`, `${hidden} ausgeblendet`, `${hidden} hidden`)}</p>` : ''}
      <details class="zsmd"><summary>ⓘ ${T('Как читать', 'Lesehilfe', 'How to read')}</summary><p class="hint">${T(`Доля индикаторов (с учётом силы оценки), которые смотрят вверх или вниз. Это не доля трейдеров — таких данных у брокера мы не получаем. Сверху — самые сильные перекосы (в обе стороны: ▲ вверх зелёным, ▼ вниз красным); «уже N мин» — сколько держится перекос от ${S.thr || 90} %. ADX ≥ … — перекос считается (и звучит), только если ADX(14) на этом таймфрейме не ниже порога и +DI/−DI в ту же сторону: чем выше порог, тем меньше и сильнее перекосы. ADX серым — ниже порога. Нажмите на пару — откроется в Pocket Option на M1. Бэктест: сильный перекос сам по себе не даёт преимущества (~50 %).`, 'Anteil der Indikatoren, nicht der Trader. Antippen = Pocket Option M1.', 'Share of indicators, not of traders. Tap = Pocket Option M1.')}</p></details>`;
  }

  // 27.12.2026 (user: make the screener look like a professional one): ONE table instead of «Пары» + «Обзор рынка».
  // Top bar = view filters (client side, not engine settings); columns M1/M5/M15/H1 = the verdict of each timeframe; click a header = sort.
  let flt = { dir: 0, str: 50, adx: 0, sort: 'str', asc: false }; try { Object.assign(flt, JSON.parse(localStorage.getItem('scrFlt') || '{}')); } catch {}
  const saveF = () => { try { localStorage.setItem('scrFlt', JSON.stringify(flt)); } catch {} };
  function tableHtml(S) {
    const dom = r => r.pct == null ? -1 : Math.max(r.pct, 100 - r.pct), sgn = r => r.pct == null ? 0 : r.pct > 50 ? 1 : r.pct < 50 ? -1 : 0;
    const all = S.list || [];
    const rows = all.filter(r => r.pct != null && dom(r) >= flt.str && (!flt.adx || (r.adx != null && r.adx >= flt.adx)) && (!flt.dir || sgn(r) === flt.dir));
    const K = { pair: r => r.name, rec: r => r.total == null ? -9 : Math.abs(r.total), str: dom, adx: r => r.adx == null ? -1 : r.adx, hold: r => r.since ? Date.now() - r.since : -1 };
    const kf = K[flt.sort] || K.str, mul = flt.asc ? 1 : -1;
    rows.sort((x, y) => { const a = kf(x), b = kf(y); return (typeof a === 'string' ? a.localeCompare(b) : a - b) * mul; });
    const th = (k, l) => `<th data-zsort="${k}" class="${flt.sort === k ? 'on' : ''}">${l}${flt.sort === k ? (flt.asc ? ' ▴' : ' ▾') : ''}</th>`;
    const cellTf = (r, tf) => { const v = r.mt && r.mt[tf]; return `<td>${arrows(v ? v.s : null)}</td>`; };
    const body = rows.map(r => { const up = sgn(r) > 0, d = dom(r);
      return `<tr class="${r.al && r.al.n && r.al.k >= r.al.n ? 'zfull' : ''}" data-zpo="${esc(r.symbol)}"><td class="zpn"><b>${esc(r.name)}</b>${S.alOn !== false ? alLine(r) : ''}</td>`
        + `<td><span class="zbadge ${recCls(r.rec)}">${r.rec ? (/BUY/.test(r.rec.code) ? '↗' : /SELL/.test(r.rec.code) ? '↘' : '–') : '·'}</span></td>`
        + ['M1', 'M5', 'M15', 'H1'].map(tf => cellTf(r, tf)).join('')
        + `<td class="${up ? 'zu' : 'zd'}">${up ? '▲' : '▼'} ${d}%</td><td class="${S.adxMin && r.adx != null && r.adx < S.adxMin ? 'zold' : ''}">${r.adx == null ? '·' : r.adx}</td><td>${r.since ? psAge(r.since) : ''}</td>`
        + `<td><button type="button" class="zpk" data-zpk="${esc(r.symbol)}">▤</button></td></tr>`; }).join('');
    const stp = (k, txt) => `<span class="zstp"><button data-zfs="${k}|-1">−</button><b>${txt}</b><button data-zfs="${k}|1">+</button></span>`;
    const dirB = [[0, T('Все', 'Alle', 'All')], [1, '▲'], [-1, '▼']].map(([v, l]) => `<button class="ztfb ${flt.dir === v ? 'on' : ''}" data-zdir="${v}">${l}</button>`).join('');
    const bar = `<div class="ztb">${tfSel(S)}<div class="zbar"><span>${T('Направление', 'Richtung', 'Direction')}</span>${dirB}<span>${T('Сила от', 'Stärke ab', 'Strength from')}</span>${stp('str', flt.str <= 50 ? T('все', 'alle', 'all') : flt.str + '%')}<span>ADX ${T('от', 'ab', 'from')}</span>${stp('adx', flt.adx ? flt.adx : T('выкл', 'aus', 'off'))}<button class="ztfb" data-zreset="1">${T('Сбросить', 'Zurücksetzen', 'Reset')}</button></div><div class="zcnt hint">${T('Найдено', 'Gefunden', 'Found')} ${rows.length} ${T('из', 'von', 'of')} ${all.length}</div></div>`;
    const tbl = rows.length ? `<div class="zwrap"><table class="zmat ztbl"><tr>${th('pair', T('Пара', 'Paar', 'Pair'))}${th('rec', T('Итог', 'Ergebnis', 'Result'))}<th>M1</th><th>M5</th><th>M15</th><th>H1</th>${th('str', T('Сила', 'Stärke', 'Strength'))}${th('adx', 'ADX')}${th('hold', T('Держится', 'Hält', 'Held'))}<th></th></tr>${body}</table></div>`
      : `<p class="hint">${T('Нет пар по этим фильтрам. Нажмите «Сбросить».', 'Keine Paare. «Zurücksetzen» drücken.', 'No pairs. Press Reset.')}</p>`;
    return bar + tbl + `<p class="hint">${T('Колонка «Сила» — доля индикаторов выбранного таймфрейма в одну сторону (не доля трейдеров). Нажмите на пару — откроется в Pocket Option. ▤ (держать) — индикаторы пары. Бэктест: сильный перекос сам по себе даёт ~50 %.', 'Stärke = Anteil der Indikatoren. Antippen = Pocket Option.', 'Strength = share of indicators one way (not traders). Tap = open in Pocket Option.')}</p>` + alSpoiler(S);
  }
  function settingsHtml(S) {
    const w = S.w || {};
    const inp = (k, v, step, lbl) => `<label class="zset">${lbl}<input type="number" step="${step}" min="0" data-zset="${k}" value="${v}"></label>`;
    // 02.12.2026 (user): every voting indicator can be switched off; early / late marked (late = confirms after the move started).
    const offS = new Set(w.off || []), SPEED = { MA10: 'mid', MA20: 'late', MA50: 'late', MA100: 'late', MACD: 'late', BBands: 'early', Ichimoku: 'late', Stochastic: 'early', Williams: 'early' };
    const spL = { early: T('ранний', 'früh', 'early'), mid: T('средний', 'mittel', 'medium'), late: T('поздний', 'spät', 'late') };
    const ind = `<div class="zinds"><b>${T('Индикаторы в голосовании:', 'Abstimmende Indikatoren:', 'Voting indicators:')}</b>${Object.keys(SPEED).map(k => `<label class="zsmrow"><input type="checkbox" data-zind="${k}" ${offS.has(k) ? '' : 'checked'}> ${k} <small class="zsp ${SPEED[k]}">${spL[SPEED[k]]}</small></label>`).join('')}
      <small class="hint">${T('Поздние подтверждают движение, когда оно уже прошло часть пути: MA20/50/100 (средние за 20–100 свечей), MACD (EMA 12/26 + сигнальная 9), Ишимоку (облако за 26–52 свечи). Ранние: стохастик и Williams (реагируют на последние 14 свечей, первыми видят разворот), Bollinger (выход за полосу). MA10 — между ними. Выключенный индикатор остаётся в таблице серым, но не голосует. Если выключить все трендовые, решают ранние — сигналов будет больше и раньше, но и ложных больше.', 'Spät: MA20/50/100, MACD, Ichimoku. Früh: Stochastik, Williams, Bollinger.', 'Late: MA20/50/100, MACD, Ichimoku. Early: Stochastic, Williams, Bollinger.')}</small></div>`;
    return `<details class="zfold" ${foldOpen ? 'open' : ''}><summary>${T('Ещё: настройки и как считается', 'Mehr: Einstellungen', 'More: settings')}</summary>
      <p class="hint">${T('Каждый индикатор даёт оценку от −3 до +3. Голосуют группы, чтобы похожие индикаторы не считались несколько раз: тренд = среднее (блок MA10/20/50/100, MACD, Ишимоку), моментум = среднее (стохастик, Williams), волатильность = Bollinger. Итог = вес × группа; ≥ 1,5 активно покупать, ≥ 0,5 покупать, между −0,5 и 0,5 подождать. ZigZag считается только по подтверждённым вершинам (≥ 2 ATR) и не голосует. При ATR выше заданного множителя от своего среднего за 50 свечей — «Подождать (высокая волатильность)». Это обзор, а не доказанное преимущество: перед сигналами — бэктест.',
        'Jeder Indikator −3…+3, Gruppen stimmen ab (Trend, Momentum, Volatilität). ZigZag stimmt nicht ab. Kein bewiesener Vorteil.', 'Each indicator −3…+3, groups vote (trend, momentum, volatility). ZigZag does not vote. Not a proven edge.')}</p>
      ${ind}${inp('scr_w_trend', w.w_trend, 0.1, T('Вес тренда', 'Gewicht Trend', 'Trend weight'))}${inp('scr_w_mom', w.w_mom, 0.1, T('Вес моментума', 'Gewicht Momentum', 'Momentum weight'))}${inp('scr_w_vol', w.w_vol, 0.1, T('Вес волатильности', 'Gewicht Volatilität', 'Volatility weight'))}${inp('scr_vol', w.vol, 0.1, T('Блок: ATR выше … × среднего', 'Sperre: ATR über … × Mittel', 'Block: ATR above … × average'))}
      ${inp('scr_thr', S.thr || 90, 5, T('Перекос: индикаторов в одну сторону от … %', 'Schieflage ab … % in eine Richtung', 'Skew: indicators one way from … %'))}
      <label class="zset">${T('Звук и сообщение, когда пара дошла до перекоса (только пока приложение открыто)', 'Ton bei Schieflage (nur bei offener App)', 'Sound when a pair reaches the skew (app open only)')}<input type="checkbox" data-zalert="1" ${S.alert ? 'checked' : ''}></label>
      <button class="zoff" data-zon="0">${T('Выключить скринер', 'Screener ausschalten', 'Switch the screener off')}</button></details>`;
  }

  // 02.12.2026 (user: on the phone the PO buttons did nothing): the engine only switches the pair; the phone must also show
  // its Pocket Option view (AndroidApp), like the radar rows do. Same pair as last time = just show the PO tab, no reload.
  // 03.12.2026 (user): plaque with the direction over the PocketOption chart also from here: skew → its side, else the
  // recommendation, else the side most indicators point to; «День» passes the day's direction.
  function dirOf(sym) { const r = ((state.screener && state.screener.list) || []).find(x => x.symbol === sym); if (!r) return null;
    const d = r.skew || (r.rec && /BUY/.test(r.rec.code) ? 1 : r.rec && /SELL/.test(r.rec.code) ? -1 : 0) || (r.pct != null && r.pct !== 50 ? (r.pct > 50 ? 1 : -1) : 0);
    if (!d) return null; const p = r.pct == null ? '' : `${d > 0 ? r.pct : 100 - r.pct}%`; return { dir: d > 0 ? 'CALL' : 'PUT', note: T('скринер', 'Screener', 'screener') + (p ? ' ' + p : '') }; }
  function openPair(sym, mk) {
    mk = mk || dirOf(sym);
    if (window.AndroidApp && window.AndroidApp.setDirBadge) try { if (mk && mk.sec) psBadge(sym, mk.dir === 'CALL' ? '▲ CALL' : '▼ PUT', mk.dir === 'CALL', mk.sec, mk.since); else psBadge(sym, psWait(mk && mk.note, mk && mk.dir), false, 180); } catch {}
    const A = window.AndroidApp;
    if (typeof isAndroid !== 'undefined' && isAndroid && A && A.showPocketOption && typeof radarPoSym !== 'undefined' && radarPoSym === sym) { A.showPocketOption(); return; }
    try { radarPoSym = sym; } catch {}
    call({ action: 'openPO', symbol: sym, lang: LANG, ...(mk ? { dir: mk.dir, note: mk.note, sec: mk.sec || 0, since: mk.since || 0 } : {}) }).then(x => {
      const nm = (x && x.name) || sym;
      if (typeof isAndroid !== 'undefined' && isAndroid && A) { poOpen(nm, (x && x.symbol) || sym); return; }
      if (typeof toast === 'function') toast(t('toast_po', { name: nm }));
    });
  }
  // Fresh skew events → sound + toast (any tab). Events already there when the app opened are not replayed.
  let seen = null;
  function alerts(S) {
    const f = (S && S.fresh) || []; if (!seen) { seen = new Set(f.map(x => x.id)); return; }
    // 04.12.2026 (user): the screener switches the PO chart too – to the newest pair that just reached the skew (⇄ in the
    // tab row; Ctrl pauses it like the radar). Same 10 s guard as the radar (autoOpenPair).
    const nw = f.filter(x => !seen.has(x.id)), on = !window.psModOn || window.psModOn('scr'); // 06.12.2026: only when the screener is the active module
    if (on && (S.auto || (window.psFavAuto && window.psFavAuto())) && nw.length && typeof autoOpenPair === 'function') { const x = nw[nw.length - 1], p = x.dir > 0 ? x.pct : 100 - x.pct;
      autoOpenPair(x.symbol, '', x.dir > 0, { dir: x.dir > 0 ? 'CALL' : 'PUT', note: T('скринер', 'Screener', 'screener') + ' ' + x.tf + ' ' + p + '%' }); }
    for (const x of f) { if (seen.has(x.id)) continue; seen.add(x.id); if (!S.alert || !on) continue;
      try { ringAlert(`${x.name} ${x.dir > 0 ? '▲' : '▼'}`, T('Скринер', 'Screener', 'Screener') + ` ${x.tf} ${x.dir > 0 ? x.pct : 100 - x.pct}%`, x, x.dir > 0 ? 'rise' : 'fall'); } catch {}
      try { toast(`${x.name} · ${x.tf}: ${x.dir > 0 ? x.pct : 100 - x.pct}% ${x.dir > 0 ? T('индикаторов вверх', 'Indikatoren hoch', 'indicators up') : T('индикаторов вниз', 'Indikatoren runter', 'indicators down')}`); } catch {} }
  }
  // 06.12.2026: the home cards open «Скринер» (any sub-tab but the stairs) or «Лесенка» (stairs only)
  window.scrSetSub = v => { const n = v || (sub === 'stairs' ? 'table' : sub); if (n !== sub) { sub = n; try { localStorage.setItem('scrSub', sub); } catch {} } const el = box(); if (el) el.dataset.h = ''; window.scrRender(); };
  window.scrOpenPair = openPair; // 02.12.2026: also used by the «День» screen
  // 24.12.2026 (user, phone): the volume keys also step through the pairs of «Обзор рынка» and «Пары» (same as the «Рынок» block)
  window.psScrPairs = () => { if (!active() || sub !== 'table') return []; const b = box(); return b ? [...new Set([...b.querySelectorAll('[data-zpo]')].map(x => x.dataset.zpo))] : []; };
  window.scrRender = function () {
    try {
      if (typeof state !== 'undefined' && state && state.screener && state.screener.on) alerts(state.screener);
      const el = box(); if (!el || !active() || typeof state === 'undefined' || !state) return;
      if (document.activeElement && el.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
      const S = state.screener;
      if (sub === 'stairs' && S && !S.stairsOn) { setHtml(el, `<p class="hint">${T('Лесенка выключена.', 'Treppe ist aus.', 'Stairs are off.')}</p><button class="zpo" data-hpwr="stairs">${T('Включить лесенку', 'Treppe einschalten', 'Switch stairs on')}</button>`); return; }
      if (!S || (!S.on && sub !== 'stairs')) { setHtml(el, `<p class="hint">${T('Скринер показывает матрицу индикаторов (MA, MACD, Bollinger, Ишимоку, стохастик, Williams, ZigZag) по таймфреймам M1–D1, рекомендацию по каждому и список пар. Загружает дополнительные свечи, поэтому включается отдельно.', 'Indikator-Matrix M1–D1. Lädt zusätzliche Kerzen, daher separat einschalten.', 'Indicator matrix M1–D1. Loads extra candles, so it is switched on separately.')}</p><button class="zon" data-zon="1">${T('Включить скринер', 'Screener einschalten', 'Switch the screener on')}</button>`); return; }
      const seg = `<div class="seg zseg">${[['table', T('Таблица', 'Tabelle', 'Table')], ['matrix', T('Матрица пары', 'Paar-Matrix', 'Pair matrix')]].map(([k, l]) => `<button data-zsub="${k}" class="${sub === k ? 'on' : ''}">${l}</button>`).join('')}<button class="zauto ${S.auto ? 'on' : ''}" data-zauto="1" title="${T('Автопереключение графика PO на новую пару с перекосом (Ctrl — пауза)', 'Auto-Umschalten des PO-Charts (Strg = Pause)', 'Auto-switch the PO chart (Ctrl = pause)')}">⇄</button><button class="zpow" data-zon="0" title="${T('Выключить скринер', 'Screener aus', 'Screener off')}">⏻</button></div>`; // 03.12.2026 (user): switch off right here
      if (sub === 'stairs') { setHtml(el, stairsHtml(S)); return; }
      setHtml(el, seg + (sub === 'table' ? tableHtml(S) : sub === 'stairs' ? stairsHtml(S) : matrixHtml(S)) + (sub === 'stairs' ? '' : settingsHtml(S))); // 06.12.2026: the stairs have only their own settings
    } catch (e) { console.error(e); }
  };

  document.addEventListener('click', e => {
    const zs = e.target.closest && e.target.closest('#scrBox [data-zsort]');
    if (zs) { const k = zs.dataset.zsort; if (flt.sort === k) flt.asc = !flt.asc; else { flt.sort = k; flt.asc = k === 'pair'; } saveF(); box().dataset.h = ''; window.scrRender(); return; }
    const zd = e.target.closest && e.target.closest('#scrBox [data-zdir]');
    if (zd) { flt.dir = +zd.dataset.zdir; saveF(); box().dataset.h = ''; window.scrRender(); return; }
    const zf = e.target.closest && e.target.closest('#scrBox [data-zfs]');
    if (zf) { const [k, d0] = zf.dataset.zfs.split('|'), d = +d0; if (k === 'str') flt.str = Math.min(100, Math.max(50, flt.str + d * 5)); else flt.adx = Math.min(60, Math.max(0, flt.adx ? flt.adx + d * 5 : (d > 0 ? 15 : 0))); if (flt.adx && flt.adx < 15) flt.adx = 0; saveF(); box().dataset.h = ''; window.scrRender(); return; }
    if (e.target.closest && e.target.closest('#scrBox [data-zreset]')) { flt.dir = 0; flt.str = 50; flt.adx = 0; saveF(); box().dataset.h = ''; window.scrRender(); return; }
    const sf = e.target.closest && e.target.closest('#scrBox [data-zstf]');
    if (sf) { const v = +sf.dataset.zstf; call({ action: 'settings', patch: { stair_tf: v } }); if (state.screener && state.screener.stairs) state.screener.stairs.tf = 'M' + v; box().dataset.h = ''; window.scrRender(); return; }
    const so = e.target.closest && e.target.closest('#scrBox [data-zstopen] > summary'); if (so) setTimeout(() => { const d = so.parentElement; stOpen = !!(d && d.open); }, 0);
    const sr = e.target.closest && e.target.closest('#scrBox .zstr[data-zpo]');
    if (sr) { openPair(sr.dataset.zpo, { dir: sr.dataset.zdir, note: T('лесенка', 'Treppe', 'stairs') }); return; }
    if (e.target.closest && e.target.closest('#scrBox [data-zauto]')) { const v = !(state.screener && state.screener.auto); call({ action: 'settings', patch: { scr_auto: v } }); if (state.screener) state.screener.auto = v;
      if (typeof toast === 'function') toast(v ? T('⇄ Скринер: автопереключение графика включено', '⇄ Screener: Auto-Umschalten an', '⇄ Screener: auto-switch on') : T('Скринер: автопереключение выключено', 'Screener: Auto-Umschalten aus', 'Screener: auto-switch off')); window.scrRender(); return; }
    // 02.12.2026 (user): ✕ = switch the pair off in the general pair selection (same as Settings → Markets), so it is not scanned at all.
    const tb = e.target.closest('#scrBox [data-zsmtf]');
    if (tb) { const n = +tb.dataset.zsmtf, sx = ((state.settings && state.settings.allStrategies) || []).find(s => s.key === 'n_scrma'); if (!sx) return;
      // 01.12.2026 (user): any combination, e.g. M5 + D1 – each chip toggles on its own, at least one stays on.
      const keys = ['sm_m1', 'sm_m5', 'sm_m15', 'sm_m30', 'sm_h1', 'sm_h4', 'sm_d1'], isOn = (k, i) => (i < 3 ? sx.params[k] !== false : !!sx.params[k]);
      const k = keys[n], cur = isOn(k, n); if (cur && keys.filter((q, i) => isOn(q, i)).length <= 1) return; const patch = { [k]: !cur };
      Object.assign(sx.params, patch); call({ action: 'strategy', name: 'n_scrma', patch }); box().dataset.h = ''; window.scrRender(); return; }
    const x = e.target.closest('#scrBox [data-zoff]');
    if (x) { e.stopPropagation(); if (typeof setPairs === 'function') setPairs([], [x.dataset.zoff]);
      if (state.screener && state.screener.list) state.screener.list = state.screener.list.filter(r => r.key !== x.dataset.zoff);
      try { toast(T(`${x.dataset.zname}: не сканируется. Вернуть — Настройки → Рынки`, `${x.dataset.zname}: wird nicht gescannt`, `${x.dataset.zname}: not scanned`)); } catch {}
      box().dataset.h = ''; window.scrRender(); return; }
    // 02.12.2026 (user): − / + steppers. ADX from: 0 = off, + jumps to 15; ADX to: 0 = ∞, − jumps to 50; payout: 0 = all, + jumps to 70.
    const sb = e.target.closest('#scrBox [data-zstep]');
    if (sb) { const [k, d0] = sb.dataset.zstep.split('|'), d = +d0, S = state.screener || {}; let v;
      if (k === 'scr_adx') { v = S.adxMin || 0; v = !v ? (d > 0 ? 15 : 0) : v + d; if (v < 15) v = 0; if (v > 60) v = 60; if (S.adxMax && v > S.adxMax) v = S.adxMax; S.adxMin = v; }
      else if (k === 'scr_adx_max') { v = S.adxMax || 0; v = !v ? (d < 0 ? 50 : 0) : v + d; if (v > 60) v = 0; if (v && v < Math.max(10, S.adxMin || 0)) v = Math.max(10, S.adxMin || 0); S.adxMax = v; }
      else if (k === 'stair_n') { const St = S.stairs || {}; v = Math.min(5, Math.max(1, (St.n || 2) + d)); St.n = v; }
      else if (k === 'stair_cmin') { const St = S.stairs || {}; v = St.cmin ? +(St.cmin + d * 0.1).toFixed(1) : (d > 0 ? 0.8 : 0); v = v < 0.5 ? 0 : Math.min(2, v); St.cmin = v; }
      else if (k === 'stair_cmax') { const St = S.stairs || {}; v = St.cmax ? +(St.cmax + d * 0.25).toFixed(2) : (d > 0 ? 1.5 : 0); v = v < 1 ? 0 : Math.min(4, v); St.cmax = v; }
      else if (k === 'stair_ret') { const St = S.stairs || {}; v = Math.min(100, Math.max(30, (St.ret ?? 80) + d * 10)); St.ret = v; }
      else if (k === 'stair_even') { const St = S.stairs || {}; v = Math.min(90, Math.max(0, (St.even ?? 30) + d * 10)); St.even = v; }
      else if (k === 'stair_r2') { const St = S.stairs || {}; v = Math.min(95, Math.max(0, (St.r2 ?? 50) + d * 10)); St.r2 = v; }
      else if (k === 'stair_k') { const St = S.stairs || {}; v = Math.min(4, Math.max(1, (St.k || 2) + d * 0.5)); St.k = v; }
      else if (k === 'scr_pay') { v = S.payMin || 0; v = !v ? (d > 0 ? 70 : 0) : v + d; if (v < 50) v = 0; if (v > 95) v = 95; S.payMin = v; }
      else { v = (S.thr || 90) + d * 5; v = Math.min(100, Math.max(50, v)); S.thr = v; }
      call({ action: 'settings', patch: { [k]: v } }); box().dataset.h = ''; window.scrRender(); return; }
    const b = e.target.closest('#scrBox [data-zsub],#scrBox [data-zc],#scrBox [data-ztf],#scrBox [data-zon],#scrBox [data-zpo]'); if (!b) { if (e.target.closest('[data-tab=screener]')) setTimeout(window.scrRender, 0); return; }
    if (b.dataset.zsub) { sub = b.dataset.zsub; try { localStorage.setItem('scrSub', sub); } catch {} }
    else if (b.dataset.zc) cell = cell === b.dataset.zc ? null : b.dataset.zc;
    else if (b.dataset.ztf) { state.screener.tf = b.dataset.ztf; call({ action: 'settings', patch: { scr_tf: b.dataset.ztf } }); }
    else if (b.dataset.zon) { const on = b.dataset.zon === '1'; call({ action: 'settings', patch: { scr_on: on, stair_on: !!(state.screener && state.screener.stairsOn) } }); if (on) call({ action: 'scan' }); state.screener = on ? { stairsOn: !!(state.screener && state.screener.stairsOn), on: true, rows: [], matrix: [], list: [], tfs: [] } : { on: false }; }
    else if (b.dataset.zpo) { openPair(b.dataset.zpo); return; }
    box().dataset.h = ''; window.scrRender();
  });
  document.addEventListener('toggle', e => { if (e.target && e.target.classList && e.target.classList.contains('zsmd') && !e.target.classList.contains('zpset')) alOpen = e.target.open; if (e.target && e.target.classList && e.target.classList.contains('zpset')) pOpen = e.target.open; if (e.target && e.target.classList && e.target.classList.contains('zfold')) foldOpen = e.target.open; }, true);
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'zPair') { cell = null; call({ action: 'settings', patch: { scr_pair: t.value } }); call({ action: 'scan' }); t.blur(); }
    else if (t.dataset && t.dataset.zsm) { const cur = new Set((state.settings && state.settings.strategies) || []); t.checked ? cur.add('n_scrma') : cur.delete('n_scrma');
      if (state.settings) state.settings.strategies = [...cur]; call({ action: 'settings', patch: { strategies: [...cur] } }); t.blur();
      try { toast(t.checked ? T('Сигналы «MA в одну сторону» включены', 'Signale eingeschaltet', 'Signals on') : T('Сигналы «MA в одну сторону» выключены', 'Signale ausgeschaltet', 'Signals off')); } catch {} box().dataset.h = ''; window.scrRender(); }
    else if (t.dataset && t.dataset.zal) { call({ action: 'settings', patch: { scr_al: t.checked } }); if (state.screener) state.screener.alOn = t.checked; t.blur(); box().dataset.h = ''; window.scrRender(); }
    else if (t.dataset && t.dataset.zind) { const off = new Set((state.screener && state.screener.w && state.screener.w.off) || []); t.checked ? off.delete(t.dataset.zind) : off.add(t.dataset.zind);
      call({ action: 'settings', patch: { scr_off: [...off] } }); if (state.screener && state.screener.w) state.screener.w.off = [...off]; t.blur(); box().dataset.h = ''; window.scrRender(); }
    else if (t.dataset && t.dataset.zalert) { call({ action: 'settings', patch: { scr_alert: t.checked } }); if (state.screener) state.screener.alert = t.checked; t.blur(); }
    else if (t.dataset && t.dataset.zset) { const v = Number(t.value); if (v >= 0) call({ action: 'settings', patch: { [t.dataset.zset]: v } }); t.blur(); }
  });
})();
