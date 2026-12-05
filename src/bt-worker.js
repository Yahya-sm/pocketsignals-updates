// 05.12.2026: backtest in a worker thread on the PC, so the scan, ticks and the window stay responsive (~25 s of work).
const { parentPort, workerData } = require('worker_threads');
try { parentPort.postMessage(require('./backtest').run(workerData)); }
catch (e) { parentPort.postMessage({ ok: false, error: String(e && e.message || e) }); }
