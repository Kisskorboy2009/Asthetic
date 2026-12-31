// node render.js proba allo|fekvo ki.png oszlop idő1 idő2 …  |  node render.js film allo|fekvo ki.mp4 [Mbit] [kezdet] [vég]
const { indit } = require('./chrome.js'); const http = require('http'), fs = require('fs'), path = require('path');
const [, , mod, forma, ki, a, ...tobbi] = process.argv; const GY = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.wav': 'audio/wav', '.css': 'text/css' };
(async () => {
  let hova = null; const s = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); if (q.method === 'POST') { const o = Number(u.searchParams.get('o')); const d = []; q.on('data', (x) => d.push(x)).on('end', () => { fs.writeSync(hova, Buffer.concat(d), 0, undefined, o); r.end('ok'); }); return; } let f = path.join(GY, decodeURIComponent(u.pathname)); if (!f.startsWith(GY) || !fs.existsSync(f)) { r.statusCode = 404; r.end(); return; } r.setHeader('content-type', MIME[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
  await new Promise((r) => s.listen(0, r)); const c = await indit(); const allo = forma === 'allo'; const l = await c.lap(null, { w: allo ? 1080 : 1920, h: allo ? 1920 : 1080 });
  const veg = async (k = 0) => { await c.zar(); s.close(); setTimeout(() => process.exit(k), 1200); };
  try {
    await l.nyit(`http://localhost:${s.address().port}/promo/film.html?f=${forma}`); console.log(await l.js('return await keszul()'));
    if (mod === 'proba') {
      const o = Number(a), t = tobbi.map(Number); const r = await l.js(`const o=${o},T=${JSON.stringify(t)},q=${allo ? .3 : .34};const v=document.createElement('canvas');v.width=o*(W*q+6);v.height=Math.ceil(T.length/o)*(H*q+6);const x=v.getContext('2d');x.fillStyle='#777';x.fillRect(0,0,v.width,v.height);x.imageSmoothingQuality='high';const e=performance.now();T.forEach((t,i)=>{rajzol(Math.round(t*FPS),1);const X=i%o*(W*q+6),Y=Math.floor(i/o)*(H*q+6);x.drawImage(gy,X,Y,W*q,H*q);x.fillStyle='#000a';x.fillRect(X,Y,64,20);x.fillStyle='#fff';x.font='14px sans-serif';x.fillText(t.toFixed(2),X+5,Y+15)});window.ME=(performance.now()-e)/T.length;return [ME,v.toDataURL('image/jpeg',.9)]`);
      fs.writeFileSync(ki, Buffer.from(r[1].split(',')[1], 'base64')); console.log(r[0].toFixed(0) + ' ms/kocka');
    } else if (mod === 'borito') { const w = allo ? 1080 : 1280, h = allo ? 1920 : 720;
      const r = await l.js(fs.readFileSync(path.join(__dirname, 'borito.js'), 'utf8') + `;borito();const v=document.createElement('canvas');v.width=${w};v.height=${h};const x=v.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(cv,0,0,${w},${h});return v.toDataURL('image/jpeg',.92)`); fs.writeFileSync(ki, Buffer.from(r.split(',')[1], 'base64'));
    } else if (mod === 'poszter') { // node render.js poszter fekvo ki.jpg időpont
      const r = await l.js(`rajzol(Math.round(${Number(a)}*FPS),1);const v=document.createElement('canvas');v.width=1280;v.height=720;const x=v.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(gy,0,0,1280,720);return v.toDataURL('image/jpeg',.82)`); fs.writeFileSync(ki, Buffer.from(r.split(',')[1], 'base64'));
    } else { hova = fs.openSync(ki, 'w'); await l.js(fs.readFileSync(path.join(__dirname, 'mp4.js'), 'utf8') + `;window.felvesz=felvesz`); const e = Date.now(); console.log(await l.js(`return await felvesz(${Number(a) || 16},${Number(tobbi[0]) || 0},${Number(tobbi[1]) || 0},${tobbi[2] || '{}'})`), ((Date.now() - e) / 1000).toFixed(0) + ' mp'); fs.closeSync(hova); }
    if (l.naplo.length) console.log('NAPLÓ', l.naplo.slice(0, 5)); await veg();
  } catch (e) { console.log('HIBA', String(e.message).slice(0, 900), l.naplo.slice(0, 5)); await veg(1); }
})();
