// Desktop app: a phone-sized, always-on-top window with the signal list,
// plus a PocketOption window that the PO button switches to the signal's asset.
const { app, BrowserWindow, shell, ipcMain, screen, Menu, Tray, nativeImage, dialog, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { applyUpdateFile, checkOnline, installOnline } = require('./src/updater');
const UPDATE_REPO = require('./package.json').updateRepo || '';

// Installed app: keep settings, session and history in the user's profile; seed them once from the bundled defaults.
// The app was called "Signal-App" before; its data folder is taken over on the first start as PocketSignals.
app.setName('PocketSignals');if (app.isPackaged) {
  const data = path.join(app.getPath('userData'), 'data');
  const old = path.join(app.getPath('appData'), 'Signal-App', 'data');
  if (!fs.existsSync(data) && fs.existsSync(old)) fs.cpSync(old, data, { recursive: true });
  fs.mkdirSync(data, { recursive: true });
  for (const f of ['settings.json', 'config.json']) {
    const src = path.join(process.resourcesPath, 'defaults', f), dst = path.join(data, f);
    if (!fs.existsSync(dst) && fs.existsSync(src)) fs.copyFileSync(src, dst);
  }
  process.env.SIGNAL_DATA = data;
}

const Engine = require('./src/engine');
const { startServer } = require('./src/server');

const PORT = Number(process.env.PORT) || 7777;
let win, poWin, tray, poTarget, engine, port = PORT;

const { switchScript, poStartUrl, poModeOf, M1_SCRIPT } = require('./src/po-switch');
let poM1Done = false; // M1 is pressed once per program start, afterwards the user's own timeframe stays

// Remembers whether the user was last on the demo or the real account page.
function rememberPoMode(url) {
  const mode = poModeOf(url);
  if (mode && mode !== engine.settings.po_last_mode) engine.updateSettings({ po_last_mode: mode });
}

// withTimeframe: the chart timeframe was saved into the account too; the page picks it up by reloading.
// exp: expiry in seconds to set in the trading panel after the switch (0 = leave it); used once.
// trade: 'CALL' / 'PUT' from the card button ⚡ – used once, never after a reload (the moment would be gone).
let poExp = 0, poLang = 'ru', poTradeDir = null;
// 08.12.2026 (user): the plaque belongs to its pair – it stays until ✕, is hidden while the chart shows another pair and
// comes back on return. A signal turns grey («был CALL») when its time is over. One plaque element, a map pair → data.
const poMarks = {};
function tfScript(name, tfd) {
  return `(()=>{const d=(window.__psM||{})[${JSON.stringify(name)}];if(d)d.tfd=${JSON.stringify(tfd || [])};})()`;
}
function markScript(m) {
  if (!m) return '';
  const up = m.dir === 'CALL', word = m.dir ? (up ? 'вверх' : 'вниз') : '';
  const d = { id: m.id || 0, wait: !!m.wait, up, text: m.wait ? '⏳ ' + ([m.note, word].filter(Boolean).join(' · ') || 'пара') : up ? '▲ CALL' : '▼ PUT',
    since: m.wait ? 0 : Number(m.since) || 0, liveUntil: Math.round((m.until || 0) * 1000), tfd: m.tfd || [] };
  return `(()=>{const name=${JSON.stringify(m.name || '')},d=${JSON.stringify(d)};
if(localStorage.getItem('__psClosed:'+name)===String(d.id))return;
window.__psM=window.__psM||{};window.__psM[name]=d;window.__psLast=name;
if(!window.__psDraw){window.__psDraw=()=>{
const c=document.querySelector('.current-symbol'),key=c?c.textContent.trim():window.__psLast,d=window.__psM[key];
let h=document.getElementById('__psMark');
if(!d){if(h)h.style.display='none';return;}
if(!h){h=document.createElement('div');h.id='__psMark';h.title='перетащите мышью; ✕ — скрыть';
const t=document.createElement('span'),a=document.createElement('span'),x=document.createElement('b'),row=document.createElement('div');
a.style.cssText='margin-left:6px';x.id='__psX';x.textContent=' ✕';x.style.cssText='cursor:pointer;margin-left:6px;opacity:.8';
row.id='__psTf';row.style.cssText='margin-top:2px;background:#111c;border-radius:5px;padding:0 5px;font-size:11px';h.append(t,a,x,row);document.body.appendChild(h);
x.onclick=()=>{const k=h.dataset.k;localStorage.setItem('__psClosed:'+k,String((window.__psM[k]||{}).id));delete window.__psM[k];h.style.display='none';};
let p=null;try{p=JSON.parse(localStorage.getItem('__psMarkPos')||'null');}catch(e){}
h.style.cssText='position:fixed;'+(p?'left:'+p[0]+';top:'+p[1]+';':'left:50%;top:8px;transform:translateX(-50%);')+'z-index:2147483647;padding:3px 6px 3px 9px;border-radius:8px;font:700 12px sans-serif;text-align:center;line-height:1.35;opacity:.92;color:#fff;cursor:move;user-select:none;box-shadow:0 2px 8px #0006';
let dx=0,dy=0,mv=false;h.addEventListener('mousedown',e=>{if(e.target.id==='__psX')return;mv=true;const r=h.getBoundingClientRect();dx=e.clientX-r.left;dy=e.clientY-r.top;e.preventDefault();});
addEventListener('mousemove',e=>{if(!mv)return;const x=Math.max(0,Math.min(innerWidth-40,e.clientX-dx)),y=Math.max(0,Math.min(innerHeight-20,e.clientY-dy));h.style.left=x+'px';h.style.top=y+'px';h.style.transform='none';});
addEventListener('mouseup',()=>{if(!mv)return;mv=false;try{localStorage.setItem('__psMarkPos',JSON.stringify([h.style.left,h.style.top]));}catch(e){}});}
h.dataset.k=key;h.style.display='';
const old=!d.wait&&Date.now()>d.liveUntil,s=Math.max(0,Math.floor((Date.now()-d.since)/1000));
h.style.background=d.wait||old?'#4b5563':d.up?'#16a34a':'#dc2626';
h.children[0].textContent=(old?'⏳ был ':'')+d.text;
h.children[1].textContent=d.since?'⏱ '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):'';
h.children[3].replaceChildren(...d.tfd.map(x=>{const e=document.createElement('span');e.textContent=x.tf+(x.d>0?'▲':x.d<0?'▼':'–');e.style.cssText='margin:0 3px;color:'+(x.d>0?'#fff':x.d<0?'#ff4d4d':'#999');return e;}));
};setInterval(window.__psDraw,500);}
window.__psDraw();})()`;
}
function showMark() { if (poWin && !poWin.isDestroyed()) for (const m of Object.values(poMarks)) poWin.webContents.executeJavaScript(markScript(m)).catch(() => {}); }
setInterval(() => { // the arrows follow the market
  if (!engine || !poWin || poWin.isDestroyed()) return;
  for (const m of Object.values(poMarks)) if (m.symbol) { m.tfd = engine.tfDirs(m.symbol); poWin.webContents.executeJavaScript(tfScript(m.name, m.tfd)).catch(() => {}); }
}, 3000);
// 04.12.2026 (user: the whole PO chart jumps now and then): an automatic switch (radar / patterns / auto_po) to a pair the
// PO list does not find reloaded the whole page each time (~once a minute with radar ⇄). Automatic = no reload.
function openPocketOption(symbol, name, withTimeframe = false, exp = 0, lang = 'ru', trade = null, mark = null, auto = false) {
  if (auto && autoPaused) return; // 04.12.2026: Ctrl pause
  if (mark && mark.name) { mark.id = Date.now(); delete poMarks[mark.name]; poMarks[mark.name] = mark; for (const k of Object.keys(poMarks).slice(0, -10)) delete poMarks[k]; }
  // If the list has no exact match, reload: the asset was already saved into the account chart.
  // Only a direct switch may reload, so a fresh page load never ends up in a reload loop.
  poTarget = name; // null: just open PocketOption (e.g. to log in)
  if (name) { poExp = exp; poLang = lang; poTradeDir = trade; }
  const run = (allowReload = false) => {
    if (!poTarget) return Promise.resolve();
    const tr = poTradeDir; poTradeDir = null;
    return poWin.webContents.executeJavaScript(switchScript(poTarget, poExp, poLang, tr, engine.settings.quick_real === true))
    .then(r => {
      if (tr) engine.po._log && engine.po._log(`PO ⚡ ${tr}: ${r}`);
      // 11.12.2026 (user): never reload for a pair switch (it reset the chart to S30 and the expiry to 5 min)
      if (poExp) { engine.po._log && engine.po._log(`PO Ablaufzeit ${poExp}s: ${r}`); poExp = 0; }
    }).catch(() => {});
  };
  if (poWin && !poWin.isDestroyed()) {
    poWin.show(); poWin.focus(); if (mark) setTimeout(showMark, 600);
    if (withTimeframe) { setTimeout(() => poWin.webContents.reload(), 700); return; } // give the server time to store it
    if (/pocketoption\.com\/.+\/cabinet/.test(poWin.webContents.getURL()) && !poWin.webContents.isLoading()) run(!auto);
    else poTradeDir = null; // page not ready: no trade seconds later
    return; // otherwise the did-finish-load listener below switches once the page is ready
  }
  poTradeDir = null; // a new window loads for seconds: no trade
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  poWin = new BrowserWindow({
    width: Math.min(1400, width - 420), height: Math.min(900, height), x: 0, y: 0, title: 'PocketOption',
    autoHideMenuBar: true,
    webPreferences: { partition: 'persist:pocketoption', contextIsolation: true },
  });
  watchPoLogin(poWin);
  watchPoClicks(poWin);
  watchCtrl(poWin);
  poWin.loadURL(poStartUrl(engine.settings)); // demo or real, as last time or as set in the settings
  poWin.webContents.on('did-navigate', (_e, url) => rememberPoMode(url));
  poWin.webContents.on('did-navigate-in-page', (_e, url) => rememberPoMode(url));
  // Wait for the trading UI (the user may need to log in once; the session is kept).
  // 21.12.2026 (user): hide the PocketOption toast about the minimum expiration time
const NOTOAST = "(function(){if(window.__psNT)return;window.__psNT=1;var re=/minimum expiration time|Mindestablaufzeit|минимальное время экспирации/i;function deep(n){var c=n.children;for(var i=0;i<c.length;i++){if(re.test(c[i].textContent||''))return deep(c[i]);}return n;}function hit(n){if(!n||n.nodeType!==1||!re.test(n.textContent||''))return;var e=deep(n),L=(e.textContent||'').length,k=0;if(L>200)return;while(k<3&&e.parentElement&&e.parentElement!==document.body&&(e.parentElement.textContent||'').length<=L+4){e=e.parentElement;k++;}e.style.setProperty('display','none','important');}new MutationObserver(function(m){for(var i=0;i<m.length;i++){var a=m[i].addedNodes;for(var j=0;j<a.length;j++)hit(a[j]);if(m[i].type==='characterData')hit(m[i].target.parentElement);}}).observe(document.documentElement,{childList:true,subtree:true,characterData:true});})();";
// ---- 26.12.2026 (user): support / resistance of M1…M15 as dashed lines on the PO chart ----
// PO draws the chart on one canvas (no readable price scale), so the scale is measured from a screenshot of the chart: the box with the
// current price gives its pixel row, the highest and lowest candle pixels give the visible high / low; the engine's own M1 candles say
// which price they are (the window of N candles whose high / low fit those three rows). Not sure → nothing is drawn.
const LV_Q = `(()=>{const c=document.querySelector('canvas.plot'),cur=document.querySelector('.current-symbol'),r=e=>{if(!e)return null;const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height];};
if(!document.getElementById('__psLvB')){const b=document.createElement('div');b.id='__psLvB';b.style.cssText='position:fixed;left:84px;top:14px;z-index:2147483647;display:flex;gap:4px;font:700 12px sans-serif;user-select:none;box-shadow:0 2px 8px #0006;border-radius:8px';
const TFS=['M1','M2','M3','M5','M15'],COL={M1:'#cbd5e1',M2:'#38bdf8',M3:'#a78bfa',M5:'#fbbf24',M15:'#c084fc'};
const getTf=()=>{try{return JSON.parse(localStorage.getItem('__psLvTf')||'["M5","M15"]');}catch(e){return ['M5','M15'];}};
const m=document.createElement('span');m.style.cssText='padding:4px 9px;border-radius:8px;cursor:pointer;color:#fff;opacity:.95';b.appendChild(m);
const chips=TFS.map(t=>{const e=document.createElement('span');e.textContent=t;e.style.cssText='padding:4px 7px;border-radius:8px;cursor:pointer;opacity:.95';e.onclick=()=>{const a=getTf();localStorage.setItem('__psLvTf',JSON.stringify(a.includes(t)?a.filter(x=>x!==t):[...a,t]));sync();};b.appendChild(e);return [t,e];});
const sync=()=>{const on=localStorage.getItem('__psLvOn')==='1',a=getTf();m.textContent='≡ уровни '+(on?'вкл':'выкл');m.style.background=on?'#2563eb':'#2c3646';chips.forEach(([t,e])=>{const x=a.includes(t);e.style.background=x?COL[t]:'#2c3646';e.style.color=x?'#111':'#9aa6b8';e.style.display=on?'':'none';});};
m.onclick=()=>{localStorage.setItem('__psLvOn',localStorage.getItem('__psLvOn')==='1'?'0':'1');sync();if(localStorage.getItem('__psLvOn')!=='1'){const o=document.getElementById('__psLv');if(o)o.remove();}};sync();document.body.appendChild(b);}
const pt=document.querySelector('.remove-chart-settings-container');
let tfs;try{tfs=JSON.parse(localStorage.getItem('__psLvTf')||'["M5","M15"]');}catch(e){tfs=['M5','M15'];}
return {tfs,on:localStorage.getItem('__psLvOn')==='1',sym:cur?cur.textContent.trim():'',cv:r(c),panel:pt?r(pt)[1]:null,mark:r(document.getElementById('__psMark')),btn:r(document.getElementById('__psLvB'))};})()`;
function lvDrawScript(lines, rightX) {
  return `(()=>{let h=document.getElementById('__psLv');const L=${JSON.stringify(lines)};if(!L.length){if(h)h.remove();return;}
if(!h){h=document.createElement('div');h.id='__psLv';h.style.cssText='position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000;pointer-events:none';document.body.appendChild(h);}
h.replaceChildren(...L.map(l=>{const e=document.createElement('div');e.style.cssText='position:fixed;left:0;width:${Math.round(rightX)}px;top:'+Math.round(l.y)+'px;border-top:1px dashed '+l.c+';opacity:.9';
const t=document.createElement('span');t.textContent=l.t;t.style.cssText='position:absolute;right:6px;top:'+(l.y<40?'1px':'-15px')+';font:600 11px sans-serif;color:'+l.c+';background:#0d1320cc;padding:0 4px;border-radius:3px;white-space:nowrap';e.appendChild(t);return e;}));})()`;
}
const LV_COL = { M1: '#cbd5e1', M2: '#38bdf8', M3: '#a78bfa', M5: '#fbbf24', M15: '#c084fc' };
let poCal = null;
function poCalibrate(img, cv, panelTop, masks, data) {
  const { width: W, height: H } = img.getSize(); if (W < 200 || H < 200) return null;
  const bm = img.toBitmap(), k = W / cv[2], px = (x, y) => { const i = (y * W + x) * 4; return [bm[i + 2], bm[i + 1], bm[i]]; };
  // 1) the current-price box in the right axis strip (bluish block, ≥ 55 % of the strip wide)
  const x0 = Math.floor(W - 70 * k), x1 = Math.floor(W - 6 * k), rows = [];
  for (let y = 0; y < H; y++) { let n = 0, t = 0; for (let x = x0; x < x1; x += 2) { t++; const [r, g, b] = px(x, y); if (b > g && g > r && b - r > 45 && b > 120 && b < 210 && r > 40 && r < 120) n++; } if (n > t * 0.55) rows.push(y); }
  const grp = []; for (const y of rows) { const g = grp[grp.length - 1]; if (g && y - g[1] <= Math.round(14 * k)) g[1] = y; else grp.push([y, y]); }
  const boxes = grp.filter(g => g[1] - g[0] + 1 >= 10 * k * 0.7 && g[1] - g[0] + 1 <= 40 * k); if (boxes.length !== 1) return { err: 'box ' + JSON.stringify(grp) };
  const yc = (boxes[0][0] + boxes[0][1]) / 2;
  // 2) highest / lowest candle pixel (green / red) in the plot, without the page's own icons and our plaque / button
  const yLim = Math.min(H - 1, panelTop != null ? Math.floor((panelTop - cv[1]) * k) : Math.floor(H - 30 * k)), xLim = Math.floor(W - 72 * k);
  const mk = (masks || []).filter(Boolean).map(m => [(m[0] - cv[0]) * k - 4, (m[1] - cv[1]) * k - 4, (m[0] - cv[0] + m[2]) * k + 4, (m[1] - cv[1] + m[3]) * k + 4]);
  let yt = 1e9, yb = -1, n = 0; const colN = new Int32Array(W), fl = new Uint8Array(W * H), rowN = new Int32Array(H);
  // the candles of a chart are filled with ONE green and ONE red: find the most frequent colour of each kind, then take only pixels of exactly
  // those colours (indicator lines / fills of another shade, e.g. a green Bollinger band, are no candles)
  const cG = new Map(), cR = new Map(), skip = (x, y) => (x < 345 * k && y < 118 * k) || (mk.length && mk.some(m => x >= m[0] && x <= m[2] && y >= m[1] && y <= m[3]));
  for (let y = 0; y < yLim; y++) for (let x = 0; x < xLim; x++) { if (skip(x, y)) continue; const i = (y * W + x) * 4, b = bm[i], g = bm[i + 1], r = bm[i + 2];
    if (g >= 150 && g > r + 85 && g > b + 85) { const q = (r << 16) | (g << 8) | b; cG.set(q, (cG.get(q) || 0) + 1); } else if (r > g + 70 && r > b + 60 && r > 150) { const q = (r << 16) | (g << 8) | b; cR.set(q, (cR.get(q) || 0) + 1); } }
  const top = m => { let bq = -1, bn = 0; for (const [q, c] of m) if (c > bn) { bn = c; bq = q; } return bq < 0 ? null : [(bq >> 16) & 255, (bq >> 8) & 255, bq & 255]; }, TG = top(cG), TR = top(cR), near = (v, T) => T && Math.abs(v[0] - T[0]) <= 16 && Math.abs(v[1] - T[1]) <= 16 && Math.abs(v[2] - T[2]) <= 16;
  for (let y = 0; y < yLim; y++) for (let x = 0; x < xLim; x++) { if (skip(x, y)) continue; const i = (y * W + x) * 4, v = [bm[i + 2], bm[i + 1], bm[i]];
    if (near(v, TG) || near(v, TR)) { fl[y * W + x] = 1; rowN[y]++; } }
  // a candle never fills a long stretch of one row: those rows are the user's own horizontal lines / levels, not candles
  for (let y = 0; y < yLim; y++) { if (rowN[y] > xLim * 0.3) continue; for (let x = 0; x < xLim; x++) if (fl[y * W + x]) { n++; colN[x]++; if (y < yt) yt = y; if (y > yb) yb = y; } }
  if (n < 30 || yb - yt < 40 * k) return { err: 'candles ' + n };
  // 3) every run of candle columns is one candle: its top / bottom pixel is that candle's high / low
  const runs = []; for (let x = 0; x < xLim; x++) if (colN[x] > 0) { let x2 = x; while (x2 + 1 < xLim && colN[x2 + 1] > 0) x2++; let t = 1e9, bt = -1; for (let xx = x; xx <= x2; xx++) for (let y = 0; y < yLim; y++) if (fl[y * W + xx] && rowN[y] <= xLim * 0.3) { if (y < t) t = y; if (y > bt) bt = y; } runs.push({ x: (x + x2) / 2, t, b: bt }); x = x2; }
  if (runs.length < 8) return { err: 'runs ' + runs.length };
  const dd = []; for (let i2 = 1; i2 < runs.length; i2++) dd.push(runs[i2].x - runs[i2 - 1].x); dd.sort((p, q) => p - q);
  const sp = dd[Math.floor(dd.length / 2)]; if (!(sp >= 3 * k * 0.5)) return { err: 'spacing ' + sp };
  // 4) which timeframe the chart is on: the engine's last candles (the engine may know only the recent history) must lie on one straight
  //    price → pixel line with the runs counted from the right; the timeframe with the smallest scatter wins, a close second = not sure
  const c = data.c, K0 = Math.min(18, runs.length), fits = [];
  for (const m of [1, 2, 3, 5, 10, 15, 30]) { const sec = m * 60, cs = []; for (const k2 of c) { const t = Math.floor(k2[0] / sec), l = cs[cs.length - 1]; if (l && l.t === t) { l.h = Math.max(l.h, k2[1]); l.l = Math.min(l.l, k2[2]); } else cs.push({ t, h: k2[1], l: k2[2] }); }
    const K = Math.min(K0, cs.length - 1); if (K < 6) continue; const P = [], Y = [];
    for (let j2 = 0; j2 < K; j2++) { const cd = cs[cs.length - 1 - j2], rn = runs[runs.length - 1 - j2]; P.push(cd.h, cd.l); Y.push(rn.t, rn.b); }
    // least squares; while it does not fit, drop the worst point (a trade marker / label of the page can touch one candle), up to 30 % of the points
    let pts = P.map((p2, i2) => [p2, Y[i2]]), a = 0, b = 0, rms = 1e9, bad = false;
    for (let it = 0; it < 12; it++) { const n2 = pts.length, mp = pts.reduce((p2, q) => p2 + q[0], 0) / n2, my = pts.reduce((p2, q) => p2 + q[1], 0) / n2; let sxy = 0, sxx = 0; for (const q of pts) { sxy += (q[0] - mp) * (q[1] - my); sxx += (q[0] - mp) ** 2; }
      if (sxx <= 0) { bad = true; break; } b = sxy / sxx; a = my - b * mp; const res = pts.map(q => Math.abs(a + b * q[0] - q[1])); rms = Math.sqrt(res.reduce((p2, q) => p2 + q * q, 0) / n2);
      if (rms <= 2.2 * k || pts.length <= Math.ceil(P.length * 0.7)) break; pts.splice(res.indexOf(Math.max(...res)), 1); }
    if (bad) continue;
    if (b >= 0 || Math.abs(b) * (Math.max(...P) - Math.min(...P)) < 25 * k) continue; fits.push({ m, K, a, b, rms }); }
  if (!fits.length) return { err: 'nofit runs=' + runs.length };
  fits.sort((p, q) => p.rms - q.rms); const best = fits[0];
  if (best.rms > 2.2 * k) return { err: 'scatter', fits: fits.slice(0, 4), runs: runs.length };
  if (fits[1] && fits[1].rms < best.rms * 1.6 + 0.4 * k && Math.abs(fits[1].b / best.b - 1) > 0.03) return { err: 'ambiguous', fits: fits.slice(0, 4), runs: runs.length };
  // 5) check against the price box: the box row must be where the line puts the engine's price (the engine can lag a tick or two)
  const yPred = best.a + best.b * data.px, dy = Math.abs(yPred - yc);
  if (dy > 14 * k) return { err: 'box mismatch ' + dy.toFixed(1), best };
  return { k, a: best.a, b: best.b, tf: best.m, K: best.K, rms: best.rms, dy, yMax: yLim, runs: runs.length };
}
let lvBusy = false, lvShown = false, lvLastOk = 0, lvShotAt = 0; const lvLog = [];
setInterval(async () => {
  if (lvBusy || !poWin || poWin.isDestroyed() || !engine) return; lvBusy = true;
  try {
    const q = await poWin.webContents.executeJavaScript(LV_Q);
    if (!q || !q.cv || !q.on) { if (lvShown) { lvShown = false; poWin.webContents.executeJavaScript(lvDrawScript([], 0)).catch(() => {}); } return; }
    let sym = null; for (const m of Object.values(poMarks)) if (m.name === q.sym && m.symbol) sym = m.symbol;
    if (!sym) { const a = (engine.selectedAssets ? engine.selectedAssets() : []).find(x => x.name === q.sym); sym = a && a.symbol; }
    const data = sym && engine.poLevels(sym); if (!data) return;
    const img = await poWin.webContents.capturePage({ x: Math.round(q.cv[0]), y: Math.round(q.cv[1]), width: Math.round(q.cv[2]), height: Math.round(q.cv[3]) });
    const cal = poCalibrate(img, q.cv, q.panel, [q.mark, q.btn], data);
    try { fs.writeFileSync(path.join(app.getPath('userData'), 'po-cal.json'), JSON.stringify({ t: Date.now(), sym, q: { cv: q.cv, panel: q.panel }, cal, data: { px: data.px, lv: data.lv } })); } catch {}
    lvLog.push([new Date().toISOString().slice(11, 19), sym, cal ? (cal.err || 'ok') : 'null']); if (lvLog.length > 80) lvLog.shift(); try { fs.writeFileSync(path.join(app.getPath('userData'), 'po-cal-log.json'), JSON.stringify(lvLog)); } catch {}
    if (cal && cal.err && Date.now() - lvShotAt > 60000) { lvShotAt = Date.now(); try { fs.writeFileSync(path.join(app.getPath('userData'), 'po-fail.png'), img.toPNG()); } catch {} } // local diagnostics only: the chart picture of the last failed attempt
    if (!cal || cal.err) { if (Date.now() - lvLastOk < 8000) return; if (lvShown) { lvShown = false; poWin.webContents.executeJavaScript(lvDrawScript([], 0)).catch(() => {}); } return; }
    const lines = [];
    for (const l of data.lv) { if (!(q.tfs || []).includes(l.tf)) continue; const y = cal.a + cal.b * l.p; if (y < 0 || y > cal.yMax) continue;
      lines.push({ y: q.cv[1] + y / cal.k, c: LV_COL[l.tf] || '#fff', tf: l.tf, k: l.k, p: l.p }); }
    { const g = []; for (const l of lines) { const m = g.find(z => Math.abs(z.y - l.y) < 4 && z.k === l.k); if (m) { m.tfs.push(l.tf); m.c = l.c; m.p = l.p; } else g.push({ y: l.y, k: l.k, tfs: [l.tf], c: l.c, p: l.p }); }   // the same peak on several timeframes = one line with all their names
      lines.length = 0; for (const z of g) lines.push({ y: z.y, c: z.c, t: `${z.tfs.join('+')} ${z.k === 'R' ? 'сопр.' : 'подд.'} ${z.p.toFixed(z.p > 50 ? 3 : 5)}` }); }
    lvLastOk = Date.now(); lvShown = lines.length > 0; poWin.webContents.executeJavaScript(lvDrawScript(lines, q.cv[2] - 72)).catch(() => {});
  } catch {} finally { lvBusy = false; } }, 1000);
poWin.webContents.on('dom-ready', () => { poWin.webContents.executeJavaScript(NOTOAST).catch(() => {}); });
poWin.webContents.on('did-finish-load', () => { if (/cabinet/.test(poWin.webContents.getURL())) { run(); setTimeout(showMark, 1500); if (!poM1Done && engine.settings.po_start_m1 !== false) { poM1Done = true; poWin.webContents.executeJavaScript(M1_SCRIPT).catch(() => {}); } } if (autoPaused) setTimeout(() => setAutoPaused(true), 1500); });
  poWin.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// po_click_toggle: a double click in the PocketOption window hides PocketSignals, the next double click brings it back.
// The page only reports clicks through the console; the clicks themselves reach PocketOption as usual.
// 04.12.2026 (user): Ctrl alone (pressed and released, no other key) pauses the automatic chart switch (radar ⇄, patterns ⇄,
// auto-open of a new signal) so the user can stay on one chart; Ctrl again resumes. Works while the PocketOption window or
// PocketSignals has focus. A small grey badge in the PO page shows the pause; the app gets a toast.
let autoPaused = false;
const pauseBadge = on => `(()=>{let b=document.getElementById('__psPause');if(!${on}){if(b)b.remove();return;}if(!b){b=document.createElement('div');b.id='__psPause';document.body.appendChild(b);}
b.style.cssText='position:fixed;left:8px;bottom:8px;z-index:2147483647;padding:2px 8px;border-radius:7px;font:700 11px sans-serif;color:#fff;background:#475569;opacity:.9;pointer-events:none';
b.textContent='⏸ автопереключение на паузе · Ctrl';})()`;
function setAutoPaused(v) {
  autoPaused = !!v;
  if (poWin && !poWin.isDestroyed()) poWin.webContents.executeJavaScript(pauseBadge(autoPaused)).catch(() => {});
  if (win && !win.isDestroyed()) win.webContents.executeJavaScript(`window.psAutoPause&&window.psAutoPause(${autoPaused})`).catch(() => {});
}
function watchCtrl(w) {
  let armed = false;
  w.webContents.on('before-input-event', (_e, input) => {
    if (input.type === 'keyDown') { armed = input.key === 'Control' ? (!input.isAutoRepeat ? true : armed) : false; return; }
    if (input.type === 'keyUp' && input.key === 'Control') { if (armed) setAutoPaused(!autoPaused); armed = false; }
  });
}

function watchPoClicks(w) {
  let hiddenAt = 0;
  // Only real mouse clicks (isTrusted): buttons in PocketSignals drive the page with scripted clicks (asset, expiry), which must not hide the app.
  const report = "if(!window.__psClicks){window.__psClicks=1;addEventListener('dblclick',e=>{if(e.isTrusted)console.log('__ps_dbl__')},true);}";
  w.webContents.on('did-finish-load', () => { w.webContents.executeJavaScript(report).catch(() => {}); });
  // 08.11.2026 (user): a single click does nothing; a double click hides PocketSignals, the next double click shows it.
  w.webContents.on('console-message', (e, _level, message) => {
    const m = message ?? e.message;
    if (m !== '__ps_dbl__' || !win || engine.settings.po_click_toggle === false) return;
    if (Date.now() - hiddenAt < 400) return; // one double click = one toggle
    hiddenAt = Date.now();
    if (win.isVisible()) win.hide();
    else { win.showInactive(); w.focus(); }
  });
}

// Reads the PocketOption page's own 42["auth",…] socket message (via the DevTools protocol), so the app
// uses the session of whoever logged in on this PC instead of the one it was built with.
function watchPoLogin(w) {
  const dbg = w.webContents.debugger;
  try { dbg.attach('1.3'); } catch { return; }
  dbg.sendCommand('Network.enable').catch(() => {});
  const urls = {}; // requestId -> socket URL, so the app uses the same server as the page
  const pending = {}; // requestId -> event name of a 451- frame whose JSON follows as a binary frame
  dbg.on('message', (_e, method, params) => {
    if (method === 'Network.webSocketCreated') { urls[params.requestId] = params.url; return; }
    const r = params.response || {}, msg = r.payloadData;
    if (method === 'Network.webSocketFrameSent') {
      if (typeof msg === 'string' && msg.startsWith('42["auth"') && msg.includes('"session"')) engine.setSsid(msg, urls[params.requestId], true);
      // Buy/Sell pressed in the PocketOption window → "My trades" (engine.poTrade).
      if (typeof msg === 'string' && msg.startsWith('42["openOrder"')) { try { engine.poTrade('openOrder', JSON.parse(msg.slice(2))[1]); } catch {} }
      return;
    }
    if (method !== 'Network.webSocketFrameReceived' || typeof msg !== 'string') return;
    const TRADE = /^(successopenOrder|successcloseOrder|updateClosedDeals)$/;
    if (r.opcode === 1) {
      const ev = msg.startsWith('451-') ? (/^451-\["(\w+)"/.exec(msg) || [])[1] : (/^42\["(\w+)"/.exec(msg) || [])[1];
      if (!ev || !TRADE.test(ev)) return;
      if (msg.startsWith('451-')) pending[params.requestId] = ev;
      else { try { engine.poTrade(ev, JSON.parse(msg.slice(2))[1]); } catch {} }
    } else if (pending[params.requestId]) {
      const ev = pending[params.requestId]; delete pending[params.requestId];
      try { engine.poTrade(ev, JSON.parse(Buffer.from(msg, 'base64').toString('utf8'))); } catch {}
    }
  });
}

// Updater: the user picks a .signalupdate file (zip of the app code, built by tools/build-pc.js) or a
// PocketSignals-Setup.exe. Settings, session and history live in the profile and are not touched.
async function installUpdate() {
  if (!app.isPackaged) return { ok: false, error: 'update_dev' };
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'PocketSignals Update', extensions: ['signalupdate', 'exe'] }],
  });
  if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
  const file = r.filePaths[0];

  if (/\.exe$/i.test(file)) {
    // Full setup: runs silently over the existing installation and starts the app again.
    spawn(file, ['/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CLOSEAPPLICATIONS'], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => app.exit(0), 500);
    return { ok: true };
  }

  const res = applyUpdateFile(file, path.join(process.resourcesPath, 'app'));
  if (res.ok) setTimeout(() => { app.relaunch(); app.exit(0); }, 1200);
  return res;
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const w = 400, h = Math.min(820, height - 20);
  win = new BrowserWindow({
    width: w, height: h, x: width - w - 10, y: Math.round((height - h) / 2),
    minWidth: 320, minHeight: 480, frame: false, resizable: true, alwaysOnTop: true,
    // Transparent: the page draws the rounded window itself, and the mini view shows only the signal cards.
    skipTaskbar: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, title: 'PocketSignals',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  win.setAlwaysOnTop(true, 'screen-saver'); // stays above full-screen apps and browser windows too
  win.setVisibleOnAllWorkspaces(true);
  win.loadURL(`http://127.0.0.1:${port}/?desktop=1`);
  watchCtrl(win);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.on('closed', () => { win = null; app.quit(); });
  // Mini view: only the header button shrinks to the current signals. A click on the mini view
  // (not on a star) restores the full window via the 'expand' message; the star pins a signal instead.
  // Focus from outside (taskbar, Alt+Tab, tray) opens the full window. A click inside the mini view also focuses
  // it – the page reports such clicks ('mini-pointer'), and then the mini view stays (star, drag grip).
  // Shrinking itself can make Windows report a focus, so focus right after shrinking is ignored.
  win.on('focus', () => {
    if (!compact || Date.now() - compactAt < 800) return;
    setTimeout(() => {
      if (win && compact && win.isFocused() && Date.now() - lastMiniPointer > 600) setCompact(false);
    }, 250);
  });
  // Dragging the mini view by its grip also focuses the window: that counts like a click inside, it stays small.
  win.on('will-move', () => { if (compact) lastMiniPointer = Date.now(); });
  // Dragging the mini view remembers that spot ("custom" position).
  win.on('moved', () => {
    if (!compact || placing) return;
    const b = win.getBounds();
    engine.updateSettings({ mini_pos: 'custom', mini_custom: { x: b.x, y: b.y } });
  });
}

let fullPrev = null, compact = false, fullBounds = null, miniH = 80, placing = false, lastPos = null, lastMiniPointer = 0, compactAt = 0;
const MINI_W = 300, GAP = 12;

// Puts the mini view at the chosen screen position (settings: mini_pos), keeping bottom positions anchored
// to the bottom when its height changes. 'custom' = where the user last dragged it.
function placeMini() {
  const s = engine.settings, pos = s.mini_pos || 'tr';
  const wa = screen.getDisplayMatching(fullBounds || win.getBounds()).workArea;
  let x, y;
  if (pos === 'custom' && s.mini_custom) {
    x = Math.min(Math.max(s.mini_custom.x, wa.x), wa.x + wa.width - MINI_W);
    y = Math.min(Math.max(s.mini_custom.y, wa.y), wa.y + wa.height - miniH);
  } else {
    x = pos.endsWith('l') ? wa.x + GAP : pos.endsWith('c') ? wa.x + Math.round((wa.width - MINI_W) / 2) : wa.x + wa.width - MINI_W - GAP;
    y = pos.startsWith('b') ? wa.y + wa.height - miniH - GAP : wa.y + GAP;
  }
  placing = true;
  win.setBounds({ x, y, width: MINI_W, height: miniH });
  setTimeout(() => { placing = false; }, 300);
}

// Only the "small" button in the window header shrinks the window (the user wants no automatic shrinking).
function setCompact(on, manual = false) {
  if (!win || on === compact) return;
  if (on && !manual) return;
  compact = on;
  if (on) {
    compactAt = Date.now();
    fullBounds = win.getBounds();
    win.setMinimumSize(200, 40);
    placeMini();
  } else {
    win.setMinimumSize(320, 480);
    if (fullBounds) win.setBounds(fullBounds);
  }
  win.webContents.send('compact', on);
}

// Only one instance: starting the app again (e.g. from the desktop shortcut) brings the open window to the front.
const firstInstance = app.requestSingleInstanceLock();
if (!firstInstance) app.exit(0);
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  setCompact(false); win.show(); win.focus();
});

app.whenReady().then(async () => {
  if (!firstInstance) return;
  Menu.setApplicationMenu(null);
  engine = new Engine();
  engine.start();
  ({ port } = await startServer(engine, { port: PORT, onOpenPO: openPocketOption }));

  // 26.12.2026 (user): whole-screen window (work area) and back; not on top while big, so PocketOption can be reached
  function fullOn() {
    fullPrev = { b: win.getBounds(), top: win.isAlwaysOnTop() }; const wa = screen.getDisplayMatching(fullPrev.b).workArea; win.setAlwaysOnTop(false); win.setResizable(true); win.setMinimumSize(320, 480);
    win.setBounds(wa); setTimeout(() => { if (win && fullPrev) win.setBounds(wa); }, 200); // second call: Windows sometimes ignores the first one on a transparent window
  }
  function fullOff() { if (!fullPrev) return; win.setBounds(fullPrev.b); win.setAlwaysOnTop(fullPrev.top, 'screen-saver'); fullPrev = null; }
  // 27.12.2026 (user): Terminal – the real PocketOption window is docked over the middle slot of the main window.
  let termOn = false, termFullSet = false, termTries = 0;
  // 27.12.2026 (user): in the Terminal the PocketOption trading panel (Time / Amount / BUY / SELL) is made ~1 cm narrower (zoom 0.8 on its own box).
const NARROW = "(function(){if(window.__psN){window.__psN.set(true);return;}var el=null,w0=0,on=true,o=null;" +
  "function find(){var q=document.querySelectorAll('button,a,div,span');for(var i=0;i<q.length;i++){var e=q[i];if(e.children.length<=3&&/^\\s*(BUY|Купить|Kaufen)\\s*$/i.test(e.textContent||''))return e;}return null;}" +
  "function box(){var b=find();if(!b)return null;var p=b,best=null;for(var k=0;k<9&&p.parentElement;k++){p=p.parentElement;var r=p.getBoundingClientRect();if(r.width>330)break;if(r.width>110&&r.height>180)best=p;}return best;}" +
  "function undo(){if(el&&o){el.style.zoom=o.z;el.style.width=o.w;el.style.minWidth=o.n;el.style.maxWidth=o.x;el.style.flex=o.f;}}" +
  "function apply(){if(!on){undo();return;}var b=box();if(!b)return;if(el!==b){undo();el=b;w0=0;o={z:b.style.zoom,w:b.style.width,n:b.style.minWidth,x:b.style.maxWidth,f:b.style.flex};}if(!w0){w0=Math.round(b.getBoundingClientRect().width/(parseFloat(b.style.zoom)||1));}" +
  "if(b.style.zoom!=='0.8'){b.style.zoom='0.8';b.style.width=w0+'px';b.style.minWidth=w0+'px';b.style.maxWidth=w0+'px';b.style.flex='0 0 '+w0+'px';window.dispatchEvent(new Event('resize'));}}" +
  "window.__psN={set:function(v){on=!!v;apply();}};setInterval(apply,1500);apply();})()";
function termUndock() { if (poWin && !poWin.isDestroyed()) { poWin.webContents.executeJavaScript('window.__psN&&window.__psN.set(false)').catch(() => {}); poWin.setParentWindow(null); poWin.setResizable(true); poWin.setMovable(true); } }
  function termDock(rect) {
    if (!win || !termOn) return;
    if (!poWin || poWin.isDestroyed()) { if (termTries++ < 10) { openPocketOption(null, null); setTimeout(() => termDock(rect), 600); } return; }
    termTries = 0;
    if (poWin.isMaximized()) poWin.unmaximize();
    if (poWin.isMinimized()) poWin.restore();
    poWin.setParentWindow(win); poWin.setResizable(true);
    const cb = win.getContentBounds();
    poWin.setBounds({ x: cb.x + rect.x, y: cb.y + rect.y, width: rect.w, height: rect.h });
    poWin.setResizable(false); poWin.setMovable(false); poWin.show();
    poWin.webContents.executeJavaScript(NARROW).catch(() => {});
    if (!poWin.__psNarrowHooked) { poWin.__psNarrowHooked = true; poWin.webContents.on('did-finish-load', () => { if (termOn) poWin.webContents.executeJavaScript(NARROW).catch(() => {}); }); }
  }
  ipcMain.on('term-mode', (_e, on) => {
    if (!win) return;
    if (on) { termOn = true; if (!fullPrev) { fullOn(); termFullSet = true; } if (!poWin || poWin.isDestroyed()) openPocketOption(null, null); }
    else { termOn = false; termUndock(); if (termFullSet && fullPrev) fullOff(); termFullSet = false; }
  });
  ipcMain.on('term-dock', (_e, rect) => { if (!rect) { termUndock(); return; } termDock(rect); });
  ipcMain.on('win', (_e, cmd) => {
    if (!win) return;
    if (cmd === 'min') win.minimize();
    if (cmd === 'mini') setCompact(true, true);
    if (cmd === 'close') win.close();
    if (cmd === 'full') { if (fullPrev) fullOff(); else fullOn(); }
    if (cmd === 'pin') { const on = !win.isAlwaysOnTop(); win.setAlwaysOnTop(on, 'screen-saver'); win.webContents.send('pinned', on); }
    if (cmd === 'opacity') { const o = win.getOpacity(); win.setOpacity(o > 0.9 ? 0.85 : o > 0.7 ? 0.65 : 1); }
  });
  // 27.12.2026 (user: «копируется, но не вставляется»): the app has no menu, so Ctrl+V / right-click paste did not work in the fields.
  ipcMain.handle('clip-read', () => String(clipboard.readText() || '').slice(0, 2000));
  win.webContents.on('context-menu', (_e, p) => { if (p.isEditable || p.selectionText) Menu.buildFromTemplate([{ role: 'cut', label: 'Вырезать', enabled: p.isEditable }, { role: 'copy', label: 'Копировать' }, { role: 'paste', label: 'Вставить', enabled: p.isEditable }, { role: 'selectAll', label: 'Выделить всё' }]).popup(); });
  ipcMain.on('open-external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
  ipcMain.on('version', e => { e.returnValue = app.getVersion(); });
  // The mini view reports the height its content needs.
  ipcMain.on('expand', () => { if (win) { setCompact(false); win.focus(); } });
  ipcMain.on('mini-pointer', () => { lastMiniPointer = Date.now(); });
  ipcMain.on('mini-height', (_e, h) => {
    miniH = Math.max(40, Math.min(520, Math.round(h)));
    if (win && compact) placeMini();
  });
  // Position changed in the settings while the mini view is shown.
  engine.on('state', () => { if (win && compact && engine.settings.mini_pos !== lastPos) { lastPos = engine.settings.mini_pos; if (lastPos !== 'custom') placeMini(); } });
  ipcMain.handle('install-update', () => installUpdate());
  ipcMain.handle('check-online', () => checkOnline(UPDATE_REPO, app.getVersion()));
  ipcMain.handle('install-online', async (_e, url) => {
    if (!app.isPackaged) return { ok: false, error: 'update_dev' };
    if (!/^https:\/\/(github\.com|objects\.githubusercontent\.com)\//.test(url || '')) return { ok: false, error: 'update_invalid' };
    const res = await installOnline(url, path.join(process.resourcesPath, 'app'));
    if (res.ok) setTimeout(() => { app.relaunch(); app.exit(0); }, 1200);
    return res;
  });

  createWindow();
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', 'icon.png')));
  tray.setToolTip('PocketSignals');
  tray.on('click', () => { if (!win) return; if (compact) { setCompact(false); win.focus(); } else if (win.isVisible()) win.hide(); else win.show(); });
});

app.on('window-all-closed', () => app.quit());
