// Chrome vezérlése külön, üres profillal (a saját böngésződhöz nem nyúl).
const { spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
async function indit({ w = 1280, h = 720, gpu = true } = {}) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'asth-promo-'));
  const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(fs.existsSync);
  const p = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, `--window-size=${w},${h}`, '--hide-scrollbars', '--no-first-run',
    '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    ...(gpu ? ['--enable-gpu', '--use-angle=d3d11'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((r, x) => { let s = ''; p.stderr.on('data', (d) => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) r(m[0]); }); setTimeout(() => x(new Error('Chrome nem indult: ' + s)), 20000); });
  const ws = new WebSocket(url); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const var_ = new Map(), fig = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const v = var_.get(m.id); var_.delete(m.id); if (m.error) v[1](new Error(JSON.stringify(m.error))); else v[0](m.result); } else fig.forEach((f) => f(m)); };
  const kuld = (method, params = {}, sessionId) => new Promise((r, x) => { var_.set(++id, [r, x]); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  async function lap(cim, { w: lw = w, h: lh = h, dpr = 1, mobil = false } = {}) {
    const { browserContextId } = await kuld('Target.createBrowserContext');
    const { targetId } = await kuld('Target.createTarget', { url: 'about:blank', browserContextId, width: lw, height: lh });
    const { sessionId } = await kuld('Target.attachToTarget', { targetId, flatten: true });
    const k = (m, a) => kuld(m, a, sessionId); const naplo = [];
    fig.push((m) => { if (m.sessionId !== sessionId) return; if (m.method === 'Runtime.exceptionThrown') naplo.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.method === 'Runtime.consoleAPICalled') naplo.push(m.params.args.map((a) => a.value ?? a.description).join(' ')); });
    await k('Page.enable'); await k('Runtime.enable');
    await k('Emulation.setDeviceMetricsOverride', { width: lw, height: lh, deviceScaleFactor: dpr, mobile: mobil });
    const o = {
      k, naplo,
      nyit: async (u) => { const be = new Promise((r) => { const f = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { fig.splice(fig.indexOf(f), 1); r(); } }; fig.push(f); }); await k('Page.navigate', { url: u }); await be; },
      js: async (s) => { const r = await k('Runtime.evaluate', { expression: `(async()=>{${s}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
      kep: async (hova, opt = {}) => { const r = await k('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...opt }); const b = Buffer.from(r.data, 'base64'); if (hova) fs.writeFileSync(hova, b); return b; },
    };
    if (cim) await o.nyit(cim); return o;
  }
  return { lap, zar: async () => { try { await kuld('Browser.close'); } catch { /* már zárva */ } p.kill(); setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* az ideiglenes mappát a rendszer is takarítja */ } }, 900); } };
}
module.exports = { indit };
