// Borítóképek: node render.js borito allo|fekvo ki.jpg  (YouTube 1280×720, TikTok 1080×1920)
function borito() {
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = 'none'; hatter('#FF4A1C');
  const ox = V(540, 1420), oy = V(1285, 560); c.save(); c.translate(ox, oy); for (let i = 0; i < 14; i++) { c.rotate(Math.PI / 7); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 2600, 0, Math.PI / 14); c.closePath(); tolt('#FF6A2B'); } c.restore();
  fenyfolt(ox, oy, V(800, 860), '#FFD27A', .75);
  // válaszjelek a telefonok körül
  const J = V([[0, 135, 985, 70, -.25], [1, 950, 975, 74, .15], [2, 110, 1610, 60, 0], [3, 975, 1610, 62, .3]], [[0, 1045, 110, 60, -.25], [1, 1815, 130, 74, .15], [2, 930, 940, 62, 0], [3, 1800, 560, 0, .3]]);
  for (const [n, x, y, r, f] of J) { if (!r) continue; alak(n, x + 8, y + 12, r + 12, f); tolt('rgba(22,10,6,.35)'); alak(n, x, y, r + 12, f); tolt('#fff'); alak(n, x, y, r, f); tolt(SZIN[n]); }
  const h = V(960, 900), X = V(540, 1400), Y = V(1385, 560), d = V(270, 285);
  telefon([{ k: 't-kepregeny', x: X - d, y: Y + 50, h: h * .84, ry: .42, rz: .1, z: -160 }, { k: 'kv-vege', x: X + d, y: Y + 50, h: h * .84, ry: -.42, rz: -.1, z: -160 }]);
  telefon([{ k: 't-neon', x: X, y: Y, h, ry: V(-.12, -.16), rx: .06, rz: .02 }]);
  const S = V(['ISMERED', 'EZT A', 'DALT?'], ['ISMERED', 'EZT A', 'DALT?']); let y = V(300, 110); // a TikTok a profilon a 240–1680 közti sávot mutatja
  for (const s of S) { const m = illeszt(s, 'jost', V(235, 300), V(800, 800)); y += m * .71; ir(s, V(540, 90), y, m, { a: V(.5, 0), sz: '#160A06' }); y += V(30, 40); }
  if (!ALLO) { cimke('asthetic.hu', 372, 945, 82, '#160A06', '#fff'); }
  else cimke('asthetic.hu', 540, 1570, 78, '#fff', '#160A06');
}
