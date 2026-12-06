// Desktop app: a phone-sized, always-on-top window with the signal list,
// plus a PocketOption window that the PO button switches to the signal's asset.
const { app, BrowserWindow, shell, ipcMain, screen, Menu, Tray, nativeImage, dialog } = require('electron');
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

const { switchScript, poStartUrl, poModeOf } = require('./src/po-switch');

// Remembers whether the user was last on the demo or the real account page.
function rememberPoMode(url) {
  const mode = poModeOf(url);
  if (mode && mode !== engine.settings.po_last_mode) engine.updateSettings({ po_last_mode: mode });
}

// withTimeframe: the chart timeframe was saved into the account too; the page picks it up by reloading.
// exp: expiry in seconds to set in the trading panel after the switch (0 = leave it); used once.
// trade: 'CALL' / 'PUT' from the card button ⚡ – used once, never after a reload (the moment would be gone).
let poExp = 0, poLang = 'ru', poTradeDir = null, poMark = null;
// 27.11.2026 (user): plaque over the PocketOption chart (like on the phone) – ▲ CALL / ▼ PUT, pair, price, expiry; stays until
// the expiry + 1 min, also after a page reload; a click on it hides it.
function markScript(m) {
  if (!m || Date.now() / 1000 > m.until) return "(()=>{const h=document.getElementById('__psMark');if(h)h.remove();})()";
  const up = m.dir === 'CALL', fmt = s => s >= 60 ? (s % 60 ? (s / 60).toFixed(1) : s / 60) + 'м' : s + 'с';
  const txt = `${up ? '▲ CALL' : '▼ PUT'}${m.price ? ' ' + m.price : ''}${m.exp ? ' · ' + fmt(m.exp) : ''}${m.note ? ' · ' + m.note : ''}`; // 27.11.2026 (user): short and small
  const ms = Math.max(1000, Math.round((m.until - Date.now() / 1000) * 1000));
  // 03.12.2026 (user): small, can be dragged anywhere (position remembered in this window), ✕ hides it.
  return `(()=>{let h=document.getElementById('__psMark');if(!h){h=document.createElement('div');h.id='__psMark';h.title='перетащите мышью; ✕ — скрыть';document.body.appendChild(h);
let dx=0,dy=0,mv=false;h.addEventListener('mousedown',e=>{if(e.target.id==='__psX')return;mv=true;const r=h.getBoundingClientRect();dx=e.clientX-r.left;dy=e.clientY-r.top;e.preventDefault();});
addEventListener('mousemove',e=>{if(!mv)return;const x=Math.max(0,Math.min(innerWidth-40,e.clientX-dx)),y=Math.max(0,Math.min(innerHeight-20,e.clientY-dy));h.style.left=x+'px';h.style.top=y+'px';h.style.transform='none';});
addEventListener('mouseup',()=>{if(!mv)return;mv=false;try{localStorage.setItem('__psMarkPos',JSON.stringify([h.style.left,h.style.top]));}catch(e){}});}
let p=null;try{p=JSON.parse(localStorage.getItem('__psMarkPos')||'null');}catch(e){}
h.style.cssText='position:fixed;'+(p?'left:'+p[0]+';top:'+p[1]+';':'left:50%;top:8px;transform:translateX(-50%);')+'z-index:2147483647;padding:3px 6px 3px 9px;border-radius:8px;font:700 12px sans-serif;opacity:.92;color:#fff;cursor:move;user-select:none;box-shadow:0 2px 8px #0006;background:${up ? '#16a34a' : '#dc2626'}';
h.replaceChildren();const t=document.createElement('span');t.textContent=${JSON.stringify(txt)};const x=document.createElement('b');x.id='__psX';x.textContent=' ✕';x.style.cssText='cursor:pointer;margin-left:6px;opacity:.8';x.onclick=()=>h.remove();h.append(t,x);
clearTimeout(window.__psMarkT);window.__psMarkT=setTimeout(()=>h.remove(),${ms});})()`;
}
// 06.12.2026 (user: support / resistance lines on the PO chart for «Тренд → откат»): PROBE, temporary. Before drawing a line at a
// price we must know where the PO chart puts a price on the screen. After the chart has loaded / switched, up to 6 times per run,
// it records the chart's structure: canvases (size, place), elements whose text is a price (≥ 3 decimals: the price scale,
// the current price label) with their place and classes, twice 3 s apart, plus the engine's last price of the pair. Nothing
// is clicked; no balances / names (2-decimal amounts do not match). File: <userData>/data/po-probe.json.
let probeN = 0;
const PROBE_JS = `(()=>{const R=e=>{const r=e.getBoundingClientRect();return[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)];};
const cls=e=>{const a=[];for(let i=0;i<3&&e&&e!==document.body;i++,e=e.parentElement)a.push(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(typeof e.className==='string'&&e.className?'.'+e.className.trim().split(/\s+/).slice(0,3).join('.'):''));return a.join(' < ');};
const cv=[...document.querySelectorAll('canvas')].map(c=>({r:R(c),w:c.width,h:c.height,c:cls(c)})).filter(x=>x.r[2]>50&&x.r[3]>50);
const px=[];for(const e of document.querySelectorAll('body *')){if(e.children.length)continue;const t=(e.textContent||'').trim();if(/^\d{1,6}[.,]\d{3,6}$/.test(t)){const r=R(e);if(r[2]&&r[3])px.push({t,r,c:cls(e)});}if(px.length>=120)break;}
const svg=[...document.querySelectorAll('svg')].map(e=>({r:R(e),c:cls(e)})).filter(x=>x.r[2]>200&&x.r[3]>150).slice(0,5);
return{vw:innerWidth,vh:innerHeight,dpr:devicePixelRatio,path:location.pathname,sym:(document.querySelector('.current-symbol')||{}).textContent||'',cv,svg,px};})()`;
function probePo(symbol) {
  if (probeN >= 6 || !poWin || poWin.isDestroyed()) return; probeN++;
  const tk = engine.ticks && engine.ticks.get(symbol), last = tk && tk.length ? +tk[tk.length - 1][1] : null;
  const take = () => poWin.webContents.executeJavaScript(PROBE_JS).catch(e => ({ err: String(e) }));
  take().then(a => new Promise(r => setTimeout(r, 3000)).then(take).then(b => {
    const f = path.join(app.getPath('userData'), 'data', 'po-probe.json');
    let all = []; try { all = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
    all.push({ at: new Date().toISOString(), symbol, enginePrice: last, a, b }); fs.writeFileSync(f, JSON.stringify(all.slice(-10), null, 1));
    engine.po._log && engine.po._log(`PO-Probe ${probeN}: ${(a && a.cv || []).length} canvas, ${(a && a.px || []).length} Preis-Labels → po-probe.json`);
  })).catch(() => {});
}
function showMark() { if (poWin && !poWin.isDestroyed()) poWin.webContents.executeJavaScript(markScript(poMark)).catch(() => {}); }
// 04.12.2026 (user: the whole PO chart jumps now and then): an automatic switch (radar / patterns / auto_po) to a pair the
// PO list does not find reloaded the whole page each time (~once a minute with radar ⇄). Automatic = no reload.
function openPocketOption(symbol, name, withTimeframe = false, exp = 0, lang = 'ru', trade = null, mark = null, auto = false) {
  if (auto && autoPaused) return; // 04.12.2026: Ctrl pause
  if (mark) poMark = mark;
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
      if (String(r).startsWith('not-found') && allowReload && !tr) { poWin.webContents.reload(); return; }
      if (poExp) { engine.po._log && engine.po._log(`PO Ablaufzeit ${poExp}s: ${r}`); poExp = 0; }
    }).catch(() => {});
  };
  if (poWin && !poWin.isDestroyed()) {
    poWin.show(); poWin.focus(); if (mark) setTimeout(showMark, 600); if (symbol) setTimeout(() => probePo(symbol), 5000);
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
  poWin.webContents.on('did-finish-load', () => { if (/cabinet/.test(poWin.webContents.getURL())) { run(); setTimeout(showMark, 1500); if (symbol) setTimeout(() => probePo(symbol), 6000); } if (autoPaused) setTimeout(() => setAutoPaused(true), 1500); });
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

let compact = false, fullBounds = null, miniH = 80, placing = false, lastPos = null, lastMiniPointer = 0, compactAt = 0;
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

  ipcMain.on('win', (_e, cmd) => {
    if (!win) return;
    if (cmd === 'min') win.minimize();
    if (cmd === 'mini') setCompact(true, true);
    if (cmd === 'close') win.close();
    if (cmd === 'pin') { const on = !win.isAlwaysOnTop(); win.setAlwaysOnTop(on, 'screen-saver'); win.webContents.send('pinned', on); }
    if (cmd === 'opacity') { const o = win.getOpacity(); win.setOpacity(o > 0.9 ? 0.85 : o > 0.7 ? 0.65 : 1); }
  });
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
