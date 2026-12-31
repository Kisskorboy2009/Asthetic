// node ellenoriz.js video.mp4 lap.jpg – lejátsza a kész fájlt: kockák, hang-elcsúszás, hangerő, színek
const { indit } = require('./chrome.js'); const http = require('http'), fs = require('fs'), path = require('path');
const [, , be, ki] = process.argv;
(async () => {
  const s = http.createServer((q, r) => {
    if (q.url === '/') { r.setHeader('content-type', 'text/html'); r.end('<video id=v muted preload=auto src=/v></video>'); return; }
    const f = q.url === '/v' ? be : path.join(__dirname, 'zene.wav'), n = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    r.setHeader('content-type', q.url === '/v' ? 'video/mp4' : 'audio/wav'); r.setHeader('accept-ranges', 'bytes');
    if (!m) { r.setHeader('content-length', n); fs.createReadStream(f).pipe(r); return; }
    const a = +m[1], b = m[2] ? +m[2] : n - 1; r.writeHead(206, { 'content-range': `bytes ${a}-${b}/${n}`, 'content-length': b - a + 1 }); fs.createReadStream(f, { start: a, end: b }).pipe(r);
  });
  await new Promise((r) => s.listen(0, r)); const c = await indit(); let kod = 0;
  try {
    const l = await c.lap(`http://localhost:${s.address().port}/`, { w: 1280, h: 720 });
    const r = await l.js(`
      const v=document.getElementById('v');if(v.readyState<2)await new Promise((r,x)=>{v.onloadeddata=r;v.onerror=()=>x(new Error('nem játszható: '+v.error?.message))});
      const allo=v.videoHeight>v.videoWidth,o=allo?9:5,n=allo?27:25,sz=allo?240:420,ma=Math.round(sz*v.videoHeight/v.videoWidth);
      const k=document.createElement('canvas');k.width=o*sz;k.height=Math.ceil(n/o)*ma;const x=k.getContext('2d');
      for(let i=0;i<n;i++){v.currentTime=(i+.62)*v.duration/n;await new Promise(r=>v.onseeked=r);x.drawImage(v,i%o*sz,Math.floor(i/o)*ma,sz,ma);x.fillStyle='#000a';x.fillRect(i%o*sz,Math.floor(i/o)*ma,44,16);x.fillStyle='#fff';x.font='12px sans-serif';x.fillText(v.currentTime.toFixed(1),i%o*sz+4,Math.floor(i/o)*ma+12);}
      v.currentTime=4.7;await new Promise(r=>v.onseeked=r);const p=document.createElement('canvas');p.width=v.videoWidth;p.height=v.videoHeight;const px=p.getContext('2d');px.drawImage(v,0,0);const q=[...px.getImageData(Math.round(v.videoWidth*.5),Math.round(v.videoHeight*.93),1,1).data].slice(0,3);
      const ac=new OfflineAudioContext(2,48000,48000),A=(await ac.decodeAudioData(await(await fetch('/v')).arrayBuffer())),Z=(await ac.decodeAudioData(await(await fetch('/z')).arrayBuffer()));
      const a=A.getChannelData(0),z=Z.getChannelData(0);let leg=-1,hol=0;for(let d=-3000;d<=3000;d+=8){let m=0;for(let i=300000;i<330000;i+=3)m+=a[i+d]*z[i];if(m>leg){leg=m;hol=d}}
      let e=0,cs=0;for(const y of a){e+=y*y;cs=Math.max(cs,Math.abs(y))}
      const st=performance.now();v.currentTime=20;await new Promise(r=>v.onseeked=r);v.playbackRate=1;await v.play();await new Promise(r=>setTimeout(r,4000));v.pause();const qv=v.getVideoPlaybackQuality();
      return {lap:k.toDataURL('image/jpeg',.88),info:{meret:v.videoWidth+'x'+v.videoHeight,hossz:v.duration,hangHossz:A.duration,elcsuszasMs:hol/48,rmsDb:10*Math.log10(e/a.length),csucs:cs,kekMinta:q,eldobott:qv.droppedVideoFrames+'/'+qv.totalVideoFrames}}`);
    fs.writeFileSync(ki, Buffer.from(r.lap.split(',')[1], 'base64')); console.log(path.basename(be), (fs.statSync(be).size / 1e6).toFixed(1) + ' MB', JSON.stringify(r.info));
  } catch (e) { console.log('HIBA', be, e.message); kod = 1; }
  await c.zar(); s.close(); setTimeout(() => process.exit(kod), 1500);
})();
