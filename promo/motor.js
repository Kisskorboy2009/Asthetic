// Rajzmotor a promóhoz: idő, mozgásgörbék, szöveg, 3D telefonok, átmenetek
const ALLO = new URLSearchParams(location.search).get('f') === 'allo';
const W = ALLO ? 1080 : 1920, H = ALLO ? 1920 : 1080, FPS = 60, UT = 60 / 128, UTEM = 4 * UT, HOSSZ = 59.3;
const cv = document.getElementById('c'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { alpha: false });
const V = (allo, fekvo) => (ALLO ? allo : fekvo);
// ── görbék
const sz = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, k) => a + (b - a) * k, sima = (k) => k * k * (3 - 2 * k);
const ki = (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * sz(k))), bek = (k) => (k <= 0 ? 0 : 2 ** (10 * (sz(k) - 1))), kic = (k) => 1 - (1 - sz(k)) ** 3, bec = (k) => sz(k) ** 3;
const rug = (k, s = 1.9) => { k = sz(k); return 1 + (s + 1) * (k - 1) ** 3 + s * (k - 1) ** 2; };
const rugo = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : 1 + 2 ** (-9 * k) * Math.sin((k * 9 - .75) * 2.094));
const pr = (t, a, h) => sz((t - a) / h); // haladás a-tól h mp alatt
const veletlen = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const utes = (t) => { const b = ((t % UT) + UT) % UT; return Math.exp(-b * 9); }; // lüktetés az ütésre
// ── szöveg
const F = { jost: '900 $px Jost', jostk: '700 $px Jost', inter: '700 $px Inter', neon: '400 $px Audiowide', bakelit: '400 $px "DM Serif Display"', lagzi: '400 $px "Yeseva One"', kazetta: '400 $px Bungee', pixel: '400 $px "Press Start 2P"', fagyi: '700 $px Fredoka', diszko: '400 $px Righteous', tenger: '800 $px "Baloo 2"', urhajo: '700 $px "Chakra Petch"', ujsag: '900 $px "Playfair Display"', ujsagd: 'italic 600 $px "Playfair Display"', kepregeny: '400 $px Bangers', karacsony: '400 $px Lobster' };
const betu = (f, s, ls = 0) => { c.font = F[f].replace('$', Math.max(1, s).toFixed(2)); c.letterSpacing = (ls * s).toFixed(2) + 'px'; };
const szel = (s, f, m, ls = 0) => { betu(f, m, ls); return c.measureText(s).width; };
const illeszt = (s, f, m, max, ls = 0) => { const w = szel(s, f, 100, ls); return Math.min(m, max / w * 100); };
/** Szöveg; k: megjelenés 0..1 (alulról, takarásból), igazítás a: 0 bal, .5 közép, 1 jobb */
function ir(s, x, y, m, { f = 'jost', sz: szin = '#fff', a = .5, ls = 0, max = 0, k = 1, mod = 'emel', kor = null, korv = 0, arny = null, forg = 0, ki: kif = 0 } = {}) {
  if (k <= 0 || kif >= 1) return m; if (max) m = illeszt(s, f, m, max, ls); betu(f, m, ls); const w = c.measureText(s).width - ls * m;
  c.save(); c.translate(x, y); if (forg) c.rotate(forg); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; const x0 = -w * a;
  const rajz = (ch, cx, cy) => { if (arny) { c.fillStyle = arny[0]; c.fillText(ch, cx + arny[1], cy + arny[2]); } if (kor) { c.strokeStyle = kor; c.lineWidth = korv; c.lineJoin = 'round'; c.strokeText(ch, cx, cy); } c.fillStyle = szin; c.fillText(ch, cx, cy); };
  if (k >= 1 && !kif) rajz(s, x0, 0);
  else if (mod === 'emel') { c.beginPath(); c.rect(x0 - m, -m * 1.02, w + 2 * m, m * 1.34); c.clip(); const n = s.length; for (let i = 0; i < n; i++) { const kk = ki(sz(k * (1 + n * .045) - i * .045)); const e = kif ? bec(sz(kif * 1.3 - i / n * .3)) : 0; if (kk <= 0) continue; rajz(s[i], x0 + (i ? c.measureText(s.slice(0, i)).width : 0), (1 - kk) * m * 1.3 - e * m * 1.4); } }
  else if (mod === 'csapodik') { const q = lerp(2.6, 1, ki(k)); c.scale(q, q); c.globalAlpha *= sz(k * 5) * (1 - kif); rajz(s, x0, 0); }
  else if (mod === 'pattan') { const n = s.length; for (let i = 0; i < n; i++) { const kk = sz(k * (1 + n * .06) - i * .06); if (kk <= 0) continue; const q = rugo(kk), cx = x0 + (i ? c.measureText(s.slice(0, i)).width : 0), cw = c.measureText(s[i]).width; c.save(); c.translate(cx + cw / 2, -m * .35); c.scale(q, q); c.rotate((1 - q) * .5 * (i % 2 ? 1 : -1)); rajz(s[i], -cw / 2, m * .35); c.restore(); } }
  c.restore(); return m;
}
// ── alakzatok (a négy válaszjel)
const SZIN = ['#F0353B', '#1F6BFF', '#FFB000', '#10B460'];
function alak(n, x, y, r, forg = 0) { c.beginPath(); const p = (a, q = r) => [x + Math.cos(a + forg) * q, y + Math.sin(a + forg) * q]; if (n === 2) { c.arc(x, y, r * .92, 0, 7); return; } const pts = n === 0 ? [-Math.PI / 2, Math.PI / 6, Math.PI * 5 / 6].map((a) => p(a, r * 1.08)) : n === 1 ? [0, 1, 2, 3].map((i) => p(i * Math.PI / 2, r * 1.08)) : [0, 1, 2, 3].map((i) => p(Math.PI / 4 + i * Math.PI / 2, r * 1.18)); pts.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b))); c.closePath(); }
const tolt = (s) => { c.fillStyle = s; c.fill(); };
const hatter = (s) => { c.fillStyle = s; c.fillRect(0, 0, W, H); };
function fenyfolt(x, y, r, s, a = 1) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, s); g.addColorStop(1, s.length === 7 ? s + '00' : 'transparent'); c.save(); c.globalAlpha *= a; c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); c.restore(); }
function kerek(x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function cimke(s, x, y, m, hs, szs, k = 1, f = 'inter') { if (k <= 0) return; betu(f, m); const w = c.measureText(s).width + m * 1.5, h = m * 1.9, q = rug(k); c.save(); c.translate(x, y); c.scale(q, q); kerek(-w / 2, -h / 2, w, h, h / 2); tolt(hs); c.fillStyle = szs; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, m * .05); c.restore(); }
function konfetti(t, n, x, y, ero, szinek) { if (t < 0 || t > 2.6) return; for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (veletlen(i) - .5) * 3.6, v = ero * (.35 + veletlen(i + 99)), fek = (1 - Math.exp(-t * 2.4)) / 2.4; const px = x + Math.cos(a) * v * fek + Math.sin(t * 4 + i) * 14, py = y + Math.sin(a) * v * fek + 420 * t * t * (.5 + veletlen(i + 5) * .6); c.save(); c.translate(px, py); c.rotate(t * 7 * (veletlen(i + 7) - .5) + i); c.scale(1, Math.cos(t * 9 + i)); c.globalAlpha = sz((2.6 - t) * 2); const s = W * .0062 + veletlen(i + 3) * 10; if (i % 3) { c.fillStyle = szinek[i % szinek.length]; c.fillRect(-s, -s * .55, 2 * s, s * 1.1); } else { alak(i % 4, 0, 0, s); tolt(szinek[i % szinek.length]); } c.restore(); } }
// ── 3D telefonok (WebGL)
const gc = document.createElement('canvas'); gc.width = W; gc.height = H; const g = gc.getContext('webgl2', { antialias: true, premultipliedAlpha: true, alpha: true });
const TW = 780, TH = 1688, PX = 411.500 / 2, PY = 866 / 2, VAST = 20, D = 2300;
const prog = (() => { const p = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, `#version 300 es
in vec3 p;in vec3 n;in float r;uniform mat3 R;uniform vec3 T;uniform float S;uniform vec3 C;out vec2 v;out vec3 m;flat out float q;
void main(){vec3 k=R*(p*S)+T;v=p.xy;m=R*n;q=r;float w=C.z-k.z;gl_Position=vec4(k.x*2./C.x*C.z,k.y*2./C.y*C.z,-k.z/(2.*C.z)*w,w);}`], [g.FRAGMENT_SHADER, `#version 300 es
precision highp float;in vec2 v;in vec3 m;flat in float q;uniform sampler2D A,B;uniform float K,F,O;uniform vec3 Z;out vec4 o;
float sd(vec2 a,vec2 b,float r){vec2 d=abs(a)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
void main(){vec3 n=normalize(m);if(q<.5){float l=.18+.5*pow(max(0.,dot(n,normalize(vec3(-.5,.75,.45)))),2.)+.35*pow(max(0.,dot(n,normalize(vec3(.8,.1,.3)))),6.);o=vec4(mix(vec3(l),Z*l*1.6,.25)*F,1.)*O;return;}
float d=sd(v,vec2(${PX},${PY}.),57.),a=1.-smoothstep(-.7,.7,d/max(fwidth(d),.001)*.7);if(a<=0.)discard;if(q>1.5){float l=.1+.25*max(0.,dot(n,normalize(vec3(-.3,.8,.5))));o=vec4(vec3(l),1.)*a*O;return;}
float e=sd(v,vec2(195.,422.),47.);vec3 x=vec3(.018);x+=vec3(.34)*smoothstep(-3.2,-1.,d);
vec2 u=vec2(v.x/390.+.5,.5-v.y/844.);vec3 s=mix(texture(A,u).rgb,texture(B,u).rgb,K);float h=length(v-vec2(0.,406.));s=mix(vec3(.01),s,smoothstep(6.2,7.4,h));
x=mix(x,s,1.-smoothstep(-.8,.8,e/max(fwidth(e),.001)*.7));
float b=v.x*.8+v.y*.45+n.x*900.;x+=.075*smoothstep(-150.,-60.,b)*(1.-smoothstep(60.,64.,b));x+=.05*smoothstep(90.,94.,b)*(1.-smoothstep(150.,154.,b));x*=F*(.82+.18*max(0.,n.z));o=vec4(x,1.)*a*O;}`]]) { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); g.attachShader(p, x); } g.linkProgram(p); g.useProgram(p); return p; })();
const uni = (n) => g.getUniformLocation(prog, n), U = Object.fromEntries('RTSCABKFOZ'.split('').map((n) => [n, uni(n)]));
const racs = (() => { const a = [], tag = (x, y, z, nx, ny, nz, r) => a.push(x, y, z, nx, ny, nz, r); const o = [], r = 57; for (let q = 0; q < 4; q++) for (let i = 0; i <= 10; i++) { const w = q * Math.PI / 2 + i / 10 * Math.PI / 2; o.push([(q === 0 || q === 3 ? 1 : -1) * (PX - r) + Math.cos(w) * r, (q < 2 ? 1 : -1) * (PY - r) + Math.sin(w) * r, Math.cos(w), Math.sin(w)]); } o.forEach((e, i) => { const f = o[(i + 1) % o.length]; for (const [p, z] of [[e, 1], [e, -1], [f, 1], [f, 1], [e, -1], [f, -1]]) tag(p[0], p[1], z * VAST, p[2], p[3], z * .3, 0); }); const old = a.length / 7; for (const [z, rr] of [[-VAST, 2], [VAST, 1]]) for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) tag(x * (PX + 1), y * (PY + 1), z, 0, 0, Math.sign(z), rr); const b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, new Float32Array(a), g.STATIC_DRAW); [['p', 3, 0], ['n', 3, 12], ['r', 1, 24]].forEach(([n, d, e]) => { const l = g.getAttribLocation(prog, n); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, d, g.FLOAT, false, 28, e); }); return { old, ossz: a.length / 7 }; })();
const forgat = (rx, ry, rz) => { const [a, b, d, e, f, h] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)]; return [d * f + e * b * h, a * h, -e * f + d * b * h, -d * h + e * b * f, a * f, e * h + d * b * f, e * a, -b, d * a]; }; // oszlopfolytonos
const tex = {}, kepek = {};
async function betolt(nevek) { await Promise.all(nevek.map(async (n) => { const i = new Image(); i.src = 'kepek/' + n + '.png'; await i.decode(); kepek[n] = i; const o = new OffscreenCanvas(TW, TH), x = o.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 64, TW, TH - 64); const q = x.getImageData(6, 70, 1, 1).data; x.fillStyle = `rgb(${q[0]},${q[1]},${q[2]})`; x.fillRect(0, 0, TW, 65); const vil = q[0] * .3 + q[1] * .6 + q[2] * .1 > 128; x.fillStyle = vil ? '#222' : '#eee'; x.font = '600 25px Inter'; x.fillText('20:00', 62, 44); kerekO(x, 672, 25, 40, 19, 6); x.fill(); x.fillRect(714, 31, 4, 8); for (let j = 0; j < 4; j++) x.fillRect(626 + j * 9, 40 - j * 5, 6, 5 + j * 5);
  const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, o); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); const e = g.getExtension('EXT_texture_filter_anisotropic'); if (e) g.texParameterf(g.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8); tex[n] = t; })); }
const kerekO = (x, a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
/** Egy telefon-pont képernyőhelye (u,v: 0..1 a kijelzőn) */
function pont(f, u, v, z = VAST) { const R = forgat(f.rx || 0, f.ry || 0, f.rz || 0), s = f.h / 866, p = [(u - .5) * 390 * s, (.5 - v) * 844 * s, z * s]; const q = [0, 1, 2].map((i) => R[i] * p[0] + R[i + 3] * p[1] + R[i + 6] * p[2]); const X = q[0] + f.x - W / 2, Y = q[1] + H / 2 - f.y, Z = q[2] + (f.z || 0), k = D / (D - Z); return [W / 2 + X * k, H / 2 - Y * k, k * s]; }
/** Telefonok: {k: kép, k2, mix, x, y, h: magasság px, rx, ry, rz, z, f: fény, o: átlátszóság, arny} */
function telefon(...lista) {
  lista = lista.flat().filter((f) => f && (f.o ?? 1) > 0); if (!lista.length) return;
  for (const f of lista) if (f.arny !== 0) { const s = [[-.03, -.01], [1.03, -.01], [1.03, 1.01], [-.03, 1.01]].map(([u, v]) => pont(f, u, v, -VAST)); c.save(); c.globalAlpha *= (f.o ?? 1) * (f.arny ?? .5); c.shadowColor = f.arnysz || '#000'; c.shadowBlur = f.h * .09; c.shadowOffsetX = 9999 + f.h * .03; c.shadowOffsetY = f.h * .05; c.beginPath(); s.forEach(([x, y], i) => (i ? c.lineTo(x - 9999, y) : c.moveTo(x - 9999, y))); c.closePath(); c.fillStyle = '#000'; c.fill(); c.restore(); }
  g.viewport(0, 0, W, H); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.enable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.uniform3f(U.C, W, H, D); g.uniform1i(U.A, 0); g.uniform1i(U.B, 1);
  for (const f of lista.slice().sort((a, b) => (a.z || 0) - (b.z || 0))) { if (!tex[f.k]) throw new Error('nincs kép: ' + f.k); const R = forgat(f.rx || 0, f.ry || 0, f.rz || 0); g.uniformMatrix3fv(U.R, false, R); g.uniform3f(U.T, f.x - W / 2, H / 2 - f.y, f.z || 0); g.uniform1f(U.S, f.h / 866); g.uniform1f(U.K, f.mix || 0); g.uniform1f(U.F, f.f ?? 1); g.uniform1f(U.O, f.o ?? 1); g.uniform3fv(U.Z, f.keret || [1, 1, 1]); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex[f.k]); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, tex[f.k2 || f.k]); const elol = R[8] > -.2; g.drawArrays(g.TRIANGLES, 0, racs.old); g.drawArrays(g.TRIANGLES, racs.old + (elol ? 0 : 6), 6); g.drawArrays(g.TRIANGLES, racs.old + (elol ? 6 : 0), 6); }
  c.drawImage(gc, 0, 0);
}
/** Koppintás-gyűrű a telefon egy pontján */
function koppint(f, u, v, t) { if (t < -.25 || t > .6) return; const [x, y, s] = pont(f, u, v, VAST + 2); c.save(); if (t < .08) { c.globalAlpha = sz((t + .25) * 8); c.beginPath(); c.arc(x, y, lerp(46, 24, sz((t + .25) / .25)) * s, 0, 7); tolt('rgba(255,255,255,.55)'); } if (t > 0) { c.globalAlpha = 1 - t / .6; c.lineWidth = 7 * s; c.strokeStyle = '#fff'; c.beginPath(); c.arc(x, y, (24 + 130 * ki(t / .6)) * s, 0, 7); c.stroke(); } c.restore(); }
// ── film: jelenetek, átmenetek, utómunka
const JEL = []; /** jelenet(kezdő ütem, rajz(t)) – t: mp a jelenet kezdetétől; valt: átmenet alakzata */
const jelenet = (u, rajz, valt = {}) => JEL.push({ t0: u * UTEM, rajz, ...valt });
const zaj = (() => { const o = new OffscreenCanvas(256, 256), x = o.getContext('2d'), d = x.createImageData(256, 256); for (let i = 0; i < 65536; i++) { const v = 128 + (veletlen(i) - .5) * 120; d.data.set([v, v, v, 255], i * 4); } x.putImageData(d, 0, 0); return o; })();
function kocka(t) {
  let i = JEL.length - 1; while (i > 0 && JEL[i].t0 > t) i--; const e = (j) => { c.save(); c.globalAlpha = 1; c.filter = 'none'; JEL[j].rajz(t - JEL[j].t0, t); c.restore(); }; e(i);
  const k = JEL[i + 1]; if (k && k.alak !== undefined && t > k.t0 - (k.h || .26)) { const p = (t - k.t0 + (k.h || .26)) / (k.h || .26), r = Math.hypot(W, H) * 1.05 * bec(p) + 2, x = W * (k.x ?? .5), y = H * (k.y ?? .5), fo = (1 - p) * (k.fo ?? 1.2); alak(k.alak, x, y, r * 1.22 + 50 * p, fo); tolt(k.szin || '#fff'); c.save(); alak(k.alak, x, y, r, fo); c.clip(); e(i + 1); c.restore(); }
}
const gy = document.createElement('canvas'); gy.width = W; gy.height = H; const gx = gy.getContext('2d', { alpha: false });
/** Kész képkocka mozgáselmosással (n részkocka) → gy vászon */
function rajzol(n, resz = 4) { for (let s = 0; s < resz; s++) { kocka(Math.max(0, (n + (s / resz) * .55) / FPS)); gx.globalAlpha = 1 / (s + 1); gx.drawImage(cv, 0, 0); } gx.globalAlpha = .055; gx.globalCompositeOperation = 'overlay'; const ox = Math.floor(veletlen(n) * 256), oy = Math.floor(veletlen(n + .5) * 256); for (let y = -oy; y < H; y += 256) for (let x = -ox; x < W; x += 256) gx.drawImage(zaj, x, y); gx.globalCompositeOperation = 'source-over'; gx.globalAlpha = 1; }
