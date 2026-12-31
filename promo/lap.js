// Kontaktlap képekből: node lap.js ki.png oszlop szelesseg kep1 kep2 …
const { indit } = require('./chrome.js'); const fs = require('fs'); const path = require('path');
const [, , ki, o, sz, ...k] = process.argv;
(async () => { const c = await indit(); const f = ki + '.html';
  fs.writeFileSync(f, `<body style="margin:0;background:#444;display:grid;grid-template-columns:repeat(${o},${sz}px);gap:6px;font:11px sans-serif;color:#fff">` + k.map((x) => `<div><img src="file:///${path.resolve(x).replace(/\\/g, '/')}" style="width:100%;display:block">${path.basename(x)}</div>`).join(''));
  const l = await c.lap('file:///' + path.resolve(f).replace(/\\/g, '/'), { w: o * (+sz + 6), h: 600 }); const h = await l.js('return document.documentElement.scrollHeight');
  await l.k('Emulation.setDeviceMetricsOverride', { width: o * (+sz + 6), height: h, deviceScaleFactor: 1, mobile: false }); await l.kep(ki); await c.zar(); fs.unlinkSync(f); setTimeout(() => process.exit(), 1000); })();
