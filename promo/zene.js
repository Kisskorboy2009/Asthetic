// A promó saját zenéje: a „Boci, boci tarka” (népdal) klubos feldolgozása, teljes egészében kódból.
const fs = require('fs'); const path = require('path');
const SR = 48000, BPM = 128, B = 60 / BPM, U = 4 * B, UTEM = 31, HOSSZ = UTEM * U + 1.2, N = Math.ceil(HOSSZ * SR);
const buf = () => [new Float32Array(N), new Float32Array(N)];
const dob = buf(), basszus = buf(), synth = buf(), lead = buf(), fx = buf(), kuld = buf(), kesl = buf();
let mag = 12345; const rnd = () => { mag = (mag * 16807) % 2147483647; return mag / 1073741823.5 - 1; };
const hz = (m) => 440 * 2 ** ((m - 69) / 12); const T = (utem, utes = 0) => utem * U + utes * B;
const be = (b, i, l, r) => { if (i >= 0 && i < N) { b[0][i] += l; b[1][i] += r; } };
function ir(cel, t, hossz, f, { g = 1, pan = 0, rev = 0, del = 0 } = {}) {
  const s = Math.round(t * SR), n = Math.round(hossz * SR), gl = g * Math.cos((pan + 1) * Math.PI / 4) * 1.414, gr = g * Math.sin((pan + 1) * Math.PI / 4) * 1.414;
  for (let i = 0; i < n; i++) { let l = f(i / SR, i), r = l; if (typeof l !== 'number') { r = l[1]; l = l[0]; } const ki = Math.min(1, (n - i) / 200); l *= ki; r *= ki; be(cel, s + i, l * gl, r * gr); if (rev) be(kuld, s + i, l * gl * rev, r * gr * rev); if (del) be(kesl, s + i, l * gl * del, r * gr * del); }
}
const svf = () => { let lo = 0, ba = 0; return (x, fc, q = .7) => { const f = 2 * Math.sin(Math.PI * Math.min(fc, 11000) / SR / 2); let h = 0; for (let k = 0; k < 2; k++) { lo += f * ba; h = x - lo - q * ba; ba += f * h; } return { lo, hi: h, ba }; }; };
const fuv = (fr) => { let p = Math.abs(rnd()); return (sz = 1) => { p += fr * sz / SR; p -= Math.floor(p); const dt = fr * sz / SR; let v = 2 * p - 1; if (p < dt) { const x = p / dt; v -= x + x - x * x - 1; } else if (p > 1 - dt) { const x = (p - 1) / dt; v -= x * x + x + x + 1; } return v; }; };
// ── dobok
const rugasok = [];
function rug(t, g = 1) { rugasok.push(t); let f = 0; ir(dob, t, .34, (x) => { f += (46 + 170 * Math.exp(-x * 42) + 900 * Math.exp(-x * 400)) / SR; return Math.tanh(Math.sin(2 * Math.PI * f) * 2.2 * Math.exp(-x * 9)) * .92; }, { g }); }
function taps(t, g = .5) { const a = svf(); ir(dob, t, .28, (x) => { const e = (x < .03 ? Math.exp(-((x % .011)) * 260) : Math.exp(-(x - .03) * 24)); return a(rnd() * e, 1700, .55).ba * 1.5 + rnd() * e * .12; }, { g, rev: .25 }); }
function cin(t, g = .2, h = .05, pan = 0) { const a = svf(); ir(dob, t, h * 4, (x) => a(rnd() * Math.exp(-x / h * 1.6), 8500, .8).hi, { g, pan }); }
function pergo(t, g = .4, m = 1) { const a = svf(); let f = 0; ir(dob, t, .2, (x) => { f += (190 * m + 90 * Math.exp(-x * 60)) / SR; return Math.sin(2 * Math.PI * f) * .6 * Math.exp(-x * 26) + a(rnd(), 2600, .9).hi * .55 * Math.exp(-x * 20); }, { g, rev: .12 }); }
function tam(t, m, g = .7, pan = 0) { let f = 0; ir(dob, t, .42, (x) => { f += hz(m) * (1 + .9 * Math.exp(-x * 26)) / SR; return Math.tanh(1.7 * Math.sin(2 * Math.PI * f) * Math.exp(-x * 8)) + rnd() * .16 * Math.exp(-x * 70); }, { g, pan, rev: .15 }); }
// ── dallamhangszerek
function basz(t, h, m, g = .5, nyit = 900) { const a = fuv(hz(m)), b = fuv(hz(m) * 1.006), c = svf(); let p = 0; ir(basszus, t, h, (x) => { p += hz(m) / SR; const e = Math.min(1, x * 300) * Math.min(1, (h - x) * 60); return Math.tanh((c((a() + b()) * .5, 160 + nyit * Math.exp(-x * 9), .55).lo * .9 + Math.sin(2 * Math.PI * p) * .75) * 1.5) * e; }, { g }); }
function szupi(t, h, hangok, g = .16, f0 = 1500, f1 = 5000, vag = 0) {
  const o = hangok.flatMap((m) => [-.14, -.09, -.04, 0, .05, .1, .15].map((d, i) => ({ s: fuv(hz(m + d)), p: (i % 2 ? 1 : -1) * (.25 + i * .1) }))); const L = svf(), R = svf();
  ir(synth, t, h, (x) => { let l = 0, r = 0; for (const q of o) { const v = q.s(); l += v * (1 - q.p) * .5; r += v * (1 + q.p) * .5; } const fc = f0 + (f1 - f0) * Math.min(1, x / h); const e = Math.min(1, x * 200) * Math.min(1, (h - x) * 40) * (vag ? Math.exp(-x * vag) : 1); return [L(l, fc, .75).lo * e, R(r, fc, .75).lo * e]; }, { g: g / Math.sqrt(hangok.length), rev: .22 });
}
function penget(t, h, m, g = .3, { nyit = 5200, rev = .22, del = .28, pan = 0, le = 7 } = {}) { const a = fuv(hz(m) * 1.004), b = fuv(hz(m) * .996), c = fuv(hz(m + 12)), q = svf(); ir(lead, t, h + .12, (x) => { const e = Math.min(1, x * 400) * Math.exp(-x * 2.2) * Math.min(1, Math.max(0, (h + .1 - x) * 22)); return Math.tanh(q((a() + b()) * .5 + c() * .28, 500 + nyit * Math.exp(-x * le), .42).lo * 1.7) * e; }, { g, rev, del, pan }); }
function doboz(t, m, g = .4, h = 1.6) { ir(lead, t, h, (x) => { const w = 2 * Math.PI * hz(m) * x; return (Math.sin(w + 1.1 * Math.sin(w * 3.98) * Math.exp(-x * 14)) * Math.exp(-x * 6) + .35 * Math.sin(w * 3.01) * Math.exp(-x * 9) + rnd() * .1 * Math.exp(-x * 180)); }, { g, rev: .4, del: .12 }); }
function csip(t, h, m, g = .16, d = .25, cs = 0) { let p = 0; ir(lead, t, h, (x) => { p += hz(m + cs * x) / SR; p -= Math.floor(p); const v = p < d ? 1 : -1; return Math.round(v * Math.exp(-x * 3) * 7) / 7 * Math.min(1, (h - x) * 90); }, { g }); }
// ── effektek
function robaj(t, g = .9) { let f = 0; const a = svf(); ir(fx, t, 2.2, (x) => { f += (34 + 70 * Math.exp(-x * 9)) / SR; return Math.tanh(Math.sin(2 * Math.PI * f) * 1.8) * Math.exp(-x * 2.6) + a(rnd(), 300 + 6500 * Math.exp(-x * 7), .8).lo * .7 * Math.exp(-x * 4.5); }, { g, rev: .35 }); }
function emel(t, h, g = .3) { const L = svf(), R = svf(); const a = fuv(1), b = fuv(1); ir(fx, t, h, (x) => { const k = x / h; const f = 300 * 2 ** (k * 4.6); const e = k * k; const s = (a(110 * 2 ** (k * 2)) + b(111.500 * 2 ** (k * 2))) * .22; return [(L(rnd(), f, .5).ba * 1.5 + s) * e, (R(rnd(), f * 1.06, .5).ba * 1.5 + s) * e]; }, { g, rev: .2 }); }
function suhan(t, h = .4, g = .3) { const L = svf(), R = svf(); ir(fx, t - h * .6, h, (x) => { const k = x / h, e = Math.sin(Math.PI * k) ** 2, f = 500 + 5200 * Math.sin(Math.PI * k * .8); return [L(rnd(), f, .7).ba * e * (1 - k * .7), R(rnd(), f * 1.1, .7).ba * e * (.3 + k * .7)]; }, { g }); }
function tik(t, g = .3, m = 96) { ir(fx, t, .05, (x) => (Math.sin(2 * Math.PI * hz(m) * x) * .7 + rnd() * .5) * Math.exp(-x * 120), { g, rev: .15 }); }
function csen(t, g = .3, m = 84) { [0, 4, 7, 12].forEach((d, i) => ir(fx, t + i * .045, 1, (x) => Math.sin(2 * Math.PI * hz(m + d) * x + .5 * Math.sin(4 * Math.PI * hz(m + d) * x)) * Math.exp(-x * 5), { g: g * .5, rev: .4, pan: i * .3 - .45 })); }
function zapp(t, g = .3) { const a = fuv(1); ir(fx, t, .42, (x) => (a(4200 * Math.exp(-x * 11) + 70) * .6 + rnd() * .5 * (rnd() > .2 ? 1 : 0)) * Math.exp(-x * 9), { g, rev: .35 }); }
function pukk(t, m = 72, g = .25) { let f = 0; ir(fx, t, .11, (x) => { f += hz(m) * (1 + .8 * Math.min(1, x * 16)) / SR; return Math.sin(2 * Math.PI * f) * Math.exp(-x * 34); }, { g, rev: .1 }); }
function csett(t, g = .3) { const a = svf(); ir(fx, t, .12, (x) => a(rnd(), 2300, .22).ba * Math.exp(-x * 55) * 1.6, { g, rev: .4 }); }

// ── a dallam: [ütem, ütés, hossz, MIDI]
const DAL = [[0, 0, .5, 72], [0, .5, .5, 76], [0, 1, .5, 72], [0, 1.5, .5, 76], [0, 2, 1, 79], [0, 3, 1, 79], [1, 0, .5, 72], [1, .5, .5, 76], [1, 1, .5, 72], [1, 1.5, .5, 76], [1, 2, 1, 79], [1, 3, 1, 79],
  [2, 0, .5, 84], [2, .5, .5, 83], [2, 1, .5, 81], [2, 1.5, .5, 79], [2, 2, 1, 77], [2, 3, 1, 81], [3, 0, .5, 79], [3, .5, .5, 77], [3, 1, .5, 76], [3, 1.5, .5, 74], [3, 2, 1, 72], [3, 3, 1, 72]];
const AKK = [[57, 60, 64, 67], [53, 57, 60, 64], [50, 57, 60, 65], [55, 59, 62, 67], [48, 55, 60, 64]];
const ALAP = [33, 29, 26, 31, 36];
const dal = (honnan, f, tol = 0, ig = 4) => DAL.filter((d) => d[0] >= tol && d[0] < ig).forEach(([u, b, h, m]) => f(T(honnan + u - tol, b), h * B, m, u, b));
const akk = (k, b) => (k === 3 && b >= 2 ? 4 : k);
function alap(u, k, { rugo = true, tapsol = true, hat = true, bas = true, sz = 1, gb = .5 } = {}) {
  for (let b = 0; b < 4; b++) {
    const a = akk(k, b);
    if (rugo) rug(T(u, b)); if (tapsol && b % 2) taps(T(u, b));
    if (hat) { cin(T(u, b + .5), .2, .07); cin(T(u, b + .25), .07, .02, .4); cin(T(u, b + .75), .09, .02, -.4); }
    if (bas) { basz(T(u, b + .25), B * .22, ALAP[a] + 12, gb * .7); basz(T(u, b + .5), B * .24, ALAP[a], gb); basz(T(u, b + .75), B * .22, ALAP[a] + (b === 3 ? 7 : 12), gb * .8); }
    if (sz) { szupi(T(u, b), B * .46, AKK[a], .15 * sz, 2600, 5200); szupi(T(u, b + .5), B * .46, AKK[a].map((x) => x + (b % 2 ? 12 : 0)), .19 * sz, 3200, 7000); }
  }
}
const porg = (u, b0, b1, l = .25, g = .3) => { for (let b = b0, i = 0; b < b1 - .001; b += l, i++) pergo(T(u, b), g * (.45 + .55 * (b - b0) / (b1 - b0)), 1 + .5 * (b - b0) / (b1 - b0)); };

// 0–2: a kérdés
robaj(0, .35); dal(0, (t, h, m) => doboz(t, m, .5), 0, 1);
for (let b = 0; b < 4; b++) { pukk(T(1, b * .5), [72, 76, 79, 84][b], .4); }
for (let b = 0; b < 8; b++) tik(T(1, b * .5), .26 + b * .02, b % 2 ? 91 : 96); for (let b = 2; b < 4; b++) rug(T(1, b), .5);
emel(T(1, 0), U + 2.5 * B, .3); csett(T(2, 0), .6); csen(T(2, 1), .55); robaj(T(2, 1), .4); [[2, 1, 84], [2, 1.5, 83], [2, 2, 81], [2, 2.5, 79]].forEach(([u, b, m]) => penget(T(u, b), B * .4, m, .22)); porg(2, 1.5, 3.25, .25, .42);
// 3–6: első csúcspont
robaj(T(3), 1); for (let i = 0; i < 4; i++) alap(3 + i, i); dal(3, (t, h, m) => { penget(t, h * .85, m, .34); penget(t, h * .85, m + 12, .12, { pan: .3 }); }); porg(6, 3, 4, .25, .4); suhan(T(5), .5, .35);
// 7–10: szoba
suhan(T(7), .5, .4); for (let i = 0; i < 4; i++) alap(7 + i, i, { sz: i < 2 ? 0 : .7 });
for (const [i, b] of [[0, 0], [0, .75], [0, 1.5], [0, 2.5], [0, 3.25], [1, 0], [1, .75], [1, 1.5], [1, 2.5], [1, 3]]) { const a = AKK[i]; penget(T(7 + i, b), B * .3, a[(b * 4) % 4] + 12, .2, { nyit: 3000 }); }
for (let i = 0; i < 9; i++) pukk(T(7, 1.5 + i * .25), 67 + [0, 2, 4, 7, 9, 12, 14, 16, 19][i], .26);
pukk(T(8, 2), 84, .3); csen(T(9, 0), .4, 79); dal(9, (t, h, m) => penget(t, h * .8, m, .28), 2, 4); robaj(T(10, 0), .35); suhan(T(11), .7, .5); porg(10, 3, 3.75, .125, .3);
// 11–12: Dalszöveg – elnémul a zene
for (let u = 11; u < 13; u++) for (let b = 0; b < 4; b++) { if (b % 2) csett(T(u, b), .5); if (u === 12) basz(T(u, b), B * .5, [29, 29, 31, 31][b], .3, 200); }
for (let i = 0; i < 10; i++) tik(T(11, 1 + i * .25), .2, 80 + (i * 5) % 9); pukk(T(11, 0), 60, .4); pukk(T(12, 0), 64, .35); csen(T(12, 2), .45, 81); [0, 2, 4, 5].forEach((d, i) => pukk(T(12, i * .25), 67 + d, .25)); emel(T(12, 1), 3 * B, .32);
// 13–14: Időgép – szintis arpeggio
for (let u = 13; u < 15; u++) { const a = AKK[u - 13]; for (let i = 0; i < 16; i++) if (u < 14 || i < 8) penget(T(u, i * .25), B * .2, a[i % 4] + 12 + (i % 8 > 3 ? 12 : 0) + (u - 13) * 0, .17 + i * .003, { nyit: 1500 + ((u - 13) * 16 + i) * 260, pan: i % 2 ? .5 : -.5 }); for (let b = 0; b < 4; b++) { if (u < 14 || b < 2) { rug(T(u, b)); if (b % 2) { pergo(T(u, b), .5); } } } basz(T(u), U * (u < 14 ? .98 : .48), ALAP[u - 13], .4, 500); }
emel(T(13), 6 * B, .34); robaj(T(14, 2), .9); szupi(T(14, 2), 1.9 * B, AKK[4].map((x) => x + 12), .3, 7000, 900); csen(T(14, 2), .5); suhan(T(15), .4, .4);
// 15–16: Villámkör – két másodperc, aztán csend
zapp(T(15), .5); robaj(T(15), .5); alap(15, 0, { sz: 1.1 }); dal(15, (t, h, m) => penget(t, h * .85, m, .36), 0, 1);
for (let i = 0; i < 4; i++) tik(T(16, i * .5), .34, i % 2 ? 91 : 96); zapp(T(16, 2), .45); csen(T(16, 2), .4); robaj(T(16, 2), .4); porg(16, 3, 4, .25, .4);
// 17–18: Csapat – dobosok, aztán basszerek
[[0, 45], [.5, 45], [.75, 50], [1, 41], [1.5, 48], [1.75, 48], [2, 45], [2.25, 50], [2.5, 41], [2.75, 45], [3, 53], [3.25, 50], [3.5, 45], [3.75, 41]].forEach(([b, m], i) => { tam(T(17, b), m, .75, (i % 3 - 1) * .5); if (!(b % 1)) rug(T(17, b), .9); }); taps(T(17, 1), .6); taps(T(17, 3), .6);
[[0, 33], [.5, 33], [.75, 45], [1.25, 40], [1.5, 43], [2, 29], [2.5, 29], [2.75, 41], [3, 31], [3.25, 43], [3.5, 47], [3.75, 48]].forEach(([b, m]) => basz(T(18, b), B * .3, m, .85, 2600)); for (let b = 0; b < 4; b++) { rug(T(18, b), .8); cin(T(18, b + .5), .2, .07); }
// 19–20: Kieséses – nyolcbites
dal(19, (t, h, m) => { csip(t, h * .8, m, .15, .25); csip(t, h * .8, m - 12, .08, .5); }, 0, 2);
for (let i = 0; i < 32; i++) { csip(T(19, i * .25), B * .2, [45, 57, 45, 57, 41, 53, 41, 53][Math.floor(i / 4) % 2 * 4 + i % 4] - (i % 4 ? 0 : 0), .11, .5); if (i % 4 === 2) cin(T(19, i * .25), .2, .04); } for (let b = 0; b < 8; b++) rug(T(19, b), .75);
for (const b of [2, 4]) { csip(T(19, b), .3, 74, .22, .5, -90); } csip(T(20, 2), .5, 60, .2, .5, 60); robaj(T(20, 2), .35);
// 21–22: Bingó – pörög a kerék
{ let t = 0, d = .055; while (t < 5.7 * B) { tik(T(21) + t, .34, 88); d *= 1.066; t += d; } } for (let b = 0; b < 6; b++) rug(T(21, b), .8); for (let b = 1; b < 6; b += 2) taps(T(21, b), .4); for (let i = 0; i < 6; i++) basz(T(21, i + .5), B * .3, ALAP[2] + (i > 3 ? 5 : 0), .45);
emel(T(21), 6 * B, .36); porg(22, 0, 2, .125, .3); robaj(T(22, 2), .9); csen(T(22, 2), .6, 79); szupi(T(22, 2), 1.8 * B, [60, 64, 67, 72], .32, 7000, 1500); [0, .5, 1, 1.5].forEach((b, i) => penget(T(22, 2 + b * .75), B * .3, [72, 76, 79, 84][i], .3));
// 23–24: Napi kihívás
for (let i = 0; i < 2; i++) alap(23 + i, i, { sz: .75 }); robaj(T(23), .45); dal(23, (t, h, m) => penget(t, h * .85, m, .3), 0, 2); for (let i = 0; i < 6; i++) pukk(T(24, i * .5), 72 + [0, 4, 7, 12, 16, 19][i], .3);
// 25–26: Témák – minden ütésre másik hangszín
for (let i = 0; i < 2; i++) alap(25 + i, 2 + i, { sz: .35 }); dal(25, (t, h, m, u, b) => { const k = Math.round(((u - 2) * 4 + b) * 2); [() => penget(t, h * .7, m, .34), () => csip(t, h * .7, m, .2, .125), () => doboz(t, m, .55), () => szupi(t, h * .6, [m, m - 12], .26, 6000, 2000), () => csip(t, h * .6, m, .2, .5)][k % 5](); }, 2, 4); for (let i = 0; i < 16; i++) suhan(T(25, i * .5), .16, .16); emel(T(26), U, .34); porg(26, 2, 3.75, .25, .42);
// 27–30: finálé
robaj(T(27), 1.05); for (let i = 0; i < 3; i++) alap(27 + i, i); dal(27, (t, h, m) => { penget(t, h * .9, m, .34); penget(t, h * .9, m + 12, .15, { pan: -.3 }); penget(t, h * .9, m - 12, .12, { pan: .3 }); }, 0, 3);
[[0, 79], [.5, 77], [1, 76], [1.5, 74]].forEach(([b, m]) => { penget(T(30, b), B * .42, m, .34); penget(T(30, b), B * .42, m + 12, .14); }); for (let b = 0; b < 2; b++) { rug(T(30, b)); basz(T(30, b + .5), B * .4, 31, .5); szupi(T(30, b), B * .9, AKK[3], .2, 3000, 6000); }
robaj(T(30, 2), .9); rug(T(30, 2)); szupi(T(30, 2), 2.2 * B, [48, 60, 64, 67, 72], .3, 8000, 700); csen(T(30, 2), .4); doboz(T(30, 2), 84, .4);

// ── keverés
const pump = new Float32Array(N).fill(1); for (const t of rugasok) { const s = Math.round(t * SR); for (let i = 0; i < .3 * SR && s + i < N; i++) { const x = i / SR; pump[s + i] = Math.min(pump[s + i], .18 + .82 * Math.min(1, (x / .26)) ** 1.4); } }
{ const d = Math.round(.75 * B * SR); for (let i = d; i < N; i++) { kesl[0][i] += kesl[1][i - d] * .42; kesl[1][i] += kesl[0][i - d] * .42; } for (let i = N - 1; i >= 0; i--) for (const c of [0, 1]) kesl[c][i] = i >= d ? kesl[c][i - d] : 0; }
const zengo = buf(); [0, 1].forEach((c) => { const fes = [1557, 1617, 1491, 1422, 1277, 1356].map((x) => Math.round(x * 1.35) + c * 37); for (const h of fes) { const v = new Float32Array(h); let j = 0, l = 0; for (let i = 0; i < N; i++) { const y = v[j]; l = y * .72 + l * .28; v[j] = kuld[c][i] + l * .84; j = (j + 1) % h; zengo[c][i] += y / 6; } } for (const h of [556, 441, 341]) { const v = new Float32Array(h); let j = 0; for (let i = 0; i < N; i++) { const x = zengo[c][i], y = v[j]; v[j] = x + y * .5; j = (j + 1) % h; zengo[c][i] = y - x * .5; } } });
const ki = buf(); for (let i = 0; i < N; i++) for (const c of [0, 1]) { const p = pump[i]; ki[c][i] = dob[c][i] * .82 + basszus[c][i] * .72 * p + (synth[c][i] * .95) * p + lead[c][i] * .78 * (.45 + .55 * p) + fx[c][i] * .6 + zengo[c][i] * .5 * (.5 + .5 * p) + kesl[c][i] * .32 * (.5 + .5 * p); }
for (const c of [0, 1]) { let x1 = 0, y1 = 0; for (let i = 0; i < N; i++) { const x = ki[c][i]; y1 = x - x1 + .9972 * y1; x1 = x; ki[c][i] = y1; } }
{ let g = 1; const elo = 240, ny = 1.3; let cs = 0; const szint = new Float32Array(N); for (let i = 0; i < N; i++) szint[i] = Math.max(Math.abs(ki[0][i]), Math.abs(ki[1][i])) * ny; const q = []; for (let i = 0; i < N; i++) { const j = i + elo; if (j < N) { while (q.length && szint[q[q.length - 1]] <= szint[j]) q.pop(); q.push(j); } while (q.length && q[0] < i) q.shift(); cs = q.length ? szint[q[0]] : 0; const cel = cs > .95 ? .95 / cs : 1; g += (cel - g) * (cel < g ? .03 : .00018); for (const c of [0, 1]) ki[c][i] = Math.max(-.97, Math.min(.97, Math.tanh(ki[c][i] * ny * g * 1.05) * .97)); } }
const veg = Math.round(.35 * SR); for (let i = 0; i < veg; i++) for (const c of [0, 1]) ki[c][N - 1 - i] *= i / veg;
const w = Buffer.alloc(44 + N * 4); w.write('RIFF', 0); w.writeUInt32LE(36 + N * 4, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(2, 22); w.writeUInt32LE(SR, 24); w.writeUInt32LE(SR * 4, 28); w.writeUInt16LE(4, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) { w.writeInt16LE(Math.round(ki[0][i] * 32000), 44 + i * 4); w.writeInt16LE(Math.round(ki[1][i] * 32000), 46 + i * 4); }
fs.writeFileSync(path.join(__dirname, 'zene.wav'), w);
let nan = 0; const sor = []; for (let u = 0; u < UTEM; u++) { let e = 0, m = 0; const a = Math.round(u * U * SR), b = Math.round((u + 1) * U * SR); for (let i = a; i < b; i++) { const v = ki[0][i]; if (!(Math.abs(v) <= 1)) nan++; e += v * v; m = Math.max(m, Math.abs(v)); } sor.push(`${u}: ${(10 * Math.log10(e / (b - a) + 1e-9)).toFixed(1)} dB cs ${m.toFixed(2)}`); }
console.log(HOSSZ.toFixed(2) + ' mp, hibás minta: ' + nan + '\n' + sor.join(' | '));
