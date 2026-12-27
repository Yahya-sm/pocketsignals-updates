// Local web server: serves the phone-format UI and pushes live state over WebSocket.
// Reachable from the phone in the same Wi-Fi via http://<PC-IP>:<port>.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');

const UI = path.join(__dirname, '..', 'ui');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };

function lanAddresses(port) {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => `http://${i.address}:${port}`);
}

function startServer(engine, { port = 7777, onOpenPO } = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/api') return handleApi(req, res);
    const file = path.join(UI, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[\\/])+/, ''));
    if (!file.startsWith(UI)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  });

  function handleApi(req, res) {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let msg = {}; try { msg = JSON.parse(body); } catch {}
      const out = act(msg, false);
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out));
    });
  }

  function act(msg, fromDesktop) {
    switch (msg.action) {
      case 'openPO': {
        const sig = engine.signals.find(s => s.id === msg.id);
        const symbol = sig ? sig.symbol : msg.symbol;
        if (!symbol) return { ok: false };
        const saved = engine.openOnPocketOption(symbol, msg.tf);        const asset = engine.assets.get(symbol);
        if (onOpenPO && fromDesktop) onOpenPO(symbol, asset ? asset.name : symbol, !!msg.tf, +msg.exp || 0, String(msg.lang || 'ru'), msg.trade === 'CALL' || msg.trade === 'PUT' ? msg.trade : null,
          // 27.11.2026 (user): direction plaque over the PC PocketOption chart – direction, pair, price at the click, until expiry.
          sig ? (() => { const tk = engine.ticks && engine.ticks.get(symbol), px = sig.entryPrice || (tk && tk.length ? +tk[tk.length - 1][1] : null), ex = +msg.exp || sig.expiry || 120;
            return { dir: sig.dir, name: asset ? asset.name : symbol, price: px, exp: ex, symbol, tfd: engine.tfDirs(symbol), since: sig.created, until: Math.max(Date.now() / 1000, sig.entryTime || 0) + ex + 60 }; })()
          // 03.12.2026 (user): from the screener / overview / «День» too – their direction, no expiry, shown for 3 minutes.
          : { dir: msg.dir === 'CALL' || msg.dir === 'PUT' ? msg.dir : null, name: asset ? asset.name : symbol, price: null, exp: 0, symbol, tfd: engine.tfDirs(symbol), since: +msg.since || 0, note: String(msg.note || '').slice(0, 40), wait: !(+msg.sec > 0), until: Date.now() / 1000 + (+msg.sec || 180) },
          !!msg.auto); // 04.12.2026: automatic switch – never reload the PO page
        return { ok: saved, symbol, name: asset ? asset.name : symbol };
      }
      // The PC's session (the plain 42["auth",…] message) to paste on the phone. Only for the local desktop window.
      case 'exportSession':
        if (!fromDesktop || !engine.po.ssid) return { ok: false };
        return { ok: true, code: engine.po.ssid };
      case 'login': if (onOpenPO && fromDesktop) onOpenPO(null, null); return { ok: true }; // open the PocketOption window to log in
      case 'watch': { const w = engine.watchRows(), series = {}; for (const sy of (msg.syms || []).slice(0, 12)) series[sy] = engine.watchSeries(sy, msg.tf, 200); return { ok: true, rows: w.rows, series }; }
      case 'terminalFeed': return { ok: true, ...engine.terminalFeed() };
      case 'favCandles': return { ok: true, k: engine.favCandles(msg.symbol) };
      case 'settings': engine.updateSettings(msg.patch || {}); return { ok: true };
      case 'strategy': engine.updateStrategy(msg.name, msg.patch, msg.tfs, msg.presets); return { ok: true };
      case 'resetStrategy': engine.resetStrategy(msg.name); return { ok: true };
      case 'gmLevel': return fromDesktop ? engine.setGmLevel(msg.level, !!msg.manual) : { ok: false, error: 'desktop' };
      case 'gmAuto': return fromDesktop ? engine.setGmAuto(!!msg.on) : { ok: false, error: 'desktop' };
      case 'aiStatsReset': return fromDesktop ? engine.aiStatsReset() : { ok: false, error: 'desktop' };
      case 'geminiKey': return fromDesktop ? engine.setGeminiKey(msg.key) : { ok: false, error: 'desktop' };
      case 'geminiHunt': return fromDesktop ? engine.geminiHunt(!!msg.on, msg.opts) : { ok: false, error: 'desktop' };
      case 'geminiFind': return fromDesktop ? engine.geminiFind() : { ok: false, error: 'desktop' };
      case 'gemini': return fromDesktop ? engine.geminiAsk(msg) : { ok: false, error: 'desktop' };
      case 'claudeKey': return fromDesktop ? engine.setClaudeKey(msg.key) : { ok: false, error: 'desktop' };
      case 'claudePick': return fromDesktop ? engine.claudePick(String(msg.lang || 'ru')) : { ok: false, error: 'desktop' };
      case 'resetModule': engine.resetModule(String(msg.name || '')); return { ok: true };
      case 'import': return engine.importSettings(msg.data);
      case 'export': return { ok: true, data: engine.exportSettings() };
      case 'ssid': engine.setSsid(String(msg.ssid || '').trim(), msg.url); return { ok: true };
      case 'clear': engine.clearSignals(); return { ok: true };
      case 'mine': engine.markMine(msg.id, msg.on); return { ok: true };
      case 'paper': engine.paperTrade(msg.id); return { ok: true };
      case 'import_history': return engine.importHistory(msg.rows, msg.account);
      case 'lab_backtest': return engine.labBacktest(msg.id, msg.opt || {});
      case 'clear_mine': engine.clearMine(); return { ok: true };
      case 'scan': engine.scan(); return { ok: true };
      case 'ml_start': engine.mlStart(); return { ok: true };
      case 'ml_stop': engine.mlStop(); return { ok: true };
      case 'scrpeek': return { ok: true, peek: engine.scrPeek(String(msg.symbol || '')) };
      default: return { ok: false };
    }
  }

  const wss = new WebSocketServer({ server, path: '/ws' });
  // 22.11.2026: an update identical to the last one is not sent again (the engine asks every 5 s); at least every 15 s anyway.
  let lastPush = '', lastAt = 0;
  const push = () => { const s = JSON.stringify({ type: 'state', state: { ...engine.state(), lan: lanAddresses(port) } });
    if (s === lastPush && Date.now() - lastAt < 15000) return; lastPush = s; lastAt = Date.now();
    wss.clients.forEach(c => c.readyState === 1 && c.send(slim(s))); };
  // The strategy catalogue (settings.allStrategies, ~0.5 MB) rarely changes: sent in full on connect and when it changed,
  // otherwise left out – the page keeps the one it has (app.js).
  let lastCat = '';
  const slim = s => { const m = JSON.parse(s), cat = JSON.stringify(m.state.settings && m.state.settings.allStrategies || null);
    if (cat === lastCat) { delete m.state.settings.allStrategies; m.state.catSame = true; return JSON.stringify(m); } lastCat = cat; return s; };
  engine.on('state', push);
  engine.on('signal', sig => { const s = JSON.stringify({ type: 'signal', signal: sig }); wss.clients.forEach(c => c.readyState === 1 && c.send(s)); push(); });
  wss.on('connection', ws => {
    ws.send(JSON.stringify({ type: 'state', state: { ...engine.state(), lan: lanAddresses(port) } }));
    ws.on('message', d => { let m; try { m = JSON.parse(d); } catch { return; } Promise.resolve(act(m, !!m.desktop)).then(out => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'reply', reqId: m.reqId, ...out })); }, () => {}); }); // 05.12.2026: async replies (backtest in a worker)
  });
  setInterval(push, 15000);

  // Resolves once listening; if the port is taken (e.g. by another program), the next free one is used.
  return new Promise((resolve, reject) => {
    const tryPort = (p, left) => {
      server.once('error', e => (e.code === 'EADDRINUSE' && left > 0 ? tryPort(p + 1, left - 1) : reject(e)));
      server.listen(p, '0.0.0.0', () => { port = p; resolve({ server, port: p, urls: lanAddresses(p), act }); });
    };
    tryPort(port, 20);
  });
}

module.exports = { startServer, lanAddresses };

// Headless mode: `node src/server.js` runs engine + server without the desktop window.
if (require.main === module) {
  const Engine = require('./engine');
  const engine = new Engine(); engine.start();
  startServer(engine, { port: Number(process.env.PORT) || 7777 })
    .then(({ urls }) => console.log('PocketSignals läuft. Am Handy öffnen:', urls.join('  ')));
}
