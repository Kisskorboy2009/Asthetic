// Hangeffektek, konfetti és számpörgetés a játékokhoz
//
// A hangokat a böngésző állítja elő (Web Audio), nem kell hozzá hangfájl.
// Külön kikapcsolhatók, a dal hangjától függetlenül. A konfetti és a
// számpörgetés nem fut, ha a készüléken a „kevesebb mozgás” be van állítva.

(function () {
  'use strict';

  const KULCS = 'asthetic-effektek';
  let be = (() => { try { return localStorage.getItem(KULCS) !== '0'; } catch { return true; } })();
  const nyugodt = () => Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  let ctx = null;
  // A böngészők csak koppintás után engednek hangot.
  function ebreszt() {
    if (!be) return;
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch { ctx = null; }
  }
  document.addEventListener('pointerdown', ebreszt, { passive: true });
  document.addEventListener('keydown', ebreszt);

  function hangjegy(frekvencia, kezdet, hossz, { fajta = 'triangle', ero = 0.13 } = {}) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const t = ctx.currentTime + kezdet;
    o.type = fajta;
    o.frequency.setValueAtTime(frekvencia, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(ero, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + hossz);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + hossz + 0.03);
  }

  const HANGOK = {
    katt: () => hangjegy(520, 0, 0.07, { ero: 0.09 }),
    belepes: () => { hangjegy(440, 0, 0.1); hangjegy(660, 0.08, 0.14); },
    tik: () => hangjegy(880, 0, 0.05, { fajta: 'square', ero: 0.035 }),
    jo: () => { [523, 659, 784].forEach((f, i) => hangjegy(f, i * 0.08, 0.22)); },
    sorozat: () => { [523, 659, 784, 1047].forEach((f, i) => hangjegy(f, i * 0.07, 0.24)); },
    rossz: () => { hangjegy(233, 0, 0.18, { fajta: 'sawtooth', ero: 0.05 }); hangjegy(185, 0.14, 0.28, { fajta: 'sawtooth', ero: 0.05 }); },
    vege: () => { [523, 523, 523, 698, 880, 1047].forEach((f, i) => hangjegy(f, [0, 0.13, 0.26, 0.4, 0.55, 0.7][i], i === 5 ? 0.7 : 0.2)); },
  };

  function hang(nev) {
    if (!be || !ctx || ctx.state !== 'running' || !HANGOK[nev]) return;
    try { HANGOK[nev](); } catch { /* hang nélkül is megy a játék */ }
  }

  function kapcsol(ertek) {
    be = ertek === undefined ? !be : Boolean(ertek);
    try { localStorage.setItem(KULCS, be ? '1' : '0'); } catch { /* privát mód */ }
    if (be) { ebreszt(); setTimeout(() => hang('katt'), 60); }
    return be;
  }

  /** Néhány másodpercnyi konfetti a teljes képernyőn. */
  function konfetti() {
    if (nyugodt()) return;
    const v = document.createElement('canvas');
    v.setAttribute('aria-hidden', 'true');
    v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:200';
    const w = v.width = window.innerWidth;
    const h = v.height = window.innerHeight;
    document.body.appendChild(v);
    const c = v.getContext('2d');
    const stilus = getComputedStyle(document.documentElement);
    const szinek = ['--q0', '--q1', '--q2', '--q3', '--accent'].map((n) => stilus.getPropertyValue(n).trim() || '#C87A4F');
    const db = w < 600 ? 70 : 130;
    const lapok = Array.from({ length: db }, (_, i) => ({
      x: w * (0.2 + Math.random() * 0.6), y: h * 0.32,
      vx: (Math.random() - 0.5) * w * 0.9, vy: -h * (0.45 + Math.random() * 0.55),
      m: 5 + Math.random() * 7, f: Math.random() * 6, p: (Math.random() - 0.5) * 12, sz: szinek[i % szinek.length],
    }));
    let elozo = performance.now();
    const kezdet = elozo;
    (function lepes(most) {
      const dt = Math.min(0.04, (most - elozo) / 1000);
      elozo = most;
      c.clearRect(0, 0, w, h);
      for (const l of lapok) {
        l.vy += h * 1.15 * dt;
        l.vx *= 0.985;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        l.f += l.p * dt;
        c.save();
        c.translate(l.x, l.y);
        c.rotate(l.f);
        c.fillStyle = l.sz;
        c.fillRect(-l.m / 2, -l.m / 2 * Math.abs(Math.cos(l.f)), l.m, l.m * Math.abs(Math.cos(l.f)));
        c.restore();
      }
      if (most - kezdet < 3600) requestAnimationFrame(lepes); else v.remove();
    })(elozo);
  }

  /** Egy szám felpörgetése a régi értékről az újra. */
  function porget(elem, honnan, hova, ms = 700) {
    if (!elem) return;
    if (nyugodt() || honnan === hova || document.hidden) { elem.textContent = hova; return; }
    const kezdet = performance.now();
    (function lepes(most) {
      const t = Math.min(1, (most - kezdet) / ms);
      elem.textContent = Math.round(honnan + (hova - honnan) * (1 - (1 - t) ** 3));
      if (t < 1 && elem.isConnected) requestAnimationFrame(lepes);
    })(kezdet);
  }

  window.AstheticEffektek = { hang, kapcsol, konfetti, porget, get be() { return be; } };
})();
