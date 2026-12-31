// Az új módok, a távoli beállítások, a statisztika és a napi rangsor számításai.
//   node adatbazis/test_ujdonsagok.js

const M = require('../js/jatekmotor.js');
const J = require('../js/jatek-beallitas.js');
const songs = require('./songs.json');

let hibak = 0;
const ok = (felt, uzenet) => { console.log((felt ? '  OK   ' : '  HIBA ') + uzenet); if (!felt) hibak++; };
const cim = (s) => console.log('\n' + s);
const ember = (id, tobbi) => ({ id, nev: id, pont: 0, ...tobbi });

cim('Villámkör');
ok(M.villamPont(0, 30000, 1000) === 1000, 'azonnali válasz: teljes pont');
ok(M.villamPont(9000, 30000, 1000) === 700 && M.villamPont(19500, 30000, 1000) === 400, 'a 2. és 3. részletnél 70, illetve 40%');
let elozo = Infinity;
let csokken = true;
for (let t = 0; t <= 30000; t += 100) { const p = M.villamPont(t, 30000, 1000); if (p > elozo) csokken = false; elozo = p; }
ok(csokken && elozo > 0, 'később válaszolni sosem ér többet, és a jó válasz mindig ér valamit');
ok(M.villamTerv(30000, 2).map((x) => x.reszletMs).join() === '2000,4000,8000', 'a részletek hossza duplázódik');
const vb = M.tisztitBeallitas({ jatekmod: 'villam', reszletMp: 1 });
const vk = M.kovetkezoKerdes(songs, vb, 'AAAA', 1, []);
ok(vk && vk.kerdes.options.length === 4, 'villámkörben is négy válasz közül lehet tippelni');

cim('Csapatverseny');
const cb = M.tisztitBeallitas({ forma: 'csapat', csapatDb: 3 });
const ossz = M.csapatPotol(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) => ember(x)), 3);
const letszam = [0, 1, 2].map((i) => ossz.filter((j) => j.csapat === i).length);
ok(Math.max(...letszam) - Math.min(...letszam) <= 1, `egyenletes elosztás (${letszam.join('-')})`);
const kevert = M.csapatKever(ossz, 3);
ok([0, 1, 2].every((i) => { const n = kevert.filter((j) => j.csapat === i).length; return n === 2 || n === 3; }), 'keverés után is egyenletes');
const ketto = [ember('a', { csapat: 0 }), ember('b', { csapat: 1 }), ember('c', { csapat: 1 })];
const ker = M.korKiertekel(ketto, { a: { valasz: 1, mikorMs: 0 }, b: { valasz: 1, mikorMs: 0 } }, 1, 10000, 1000, 'klasszikus', false);
const csp = M.formaKiertekel(M.tisztitBeallitas({ forma: 'csapat', csapatDb: 2 }), ketto, ker, null, 1);
ok(csp[0].pont === 1000 && csp[1].pont === 500, 'a csapat a tagjai átlagát kapja, a nagyobb nincs előnyben');
ok(M.legkisebbCsapat(ketto, 2) === 0, 'az új játékos a kisebb csapatba kerül');
ok(M.vegeredmeny(ossz, cb).every((r) => Number.isInteger(r.csapat)), 'a végeredményben ott a csapat');

cim('Kieséses');
const kb = M.tisztitBeallitas({ forma: 'kieseses', eletek: 2, korokSzama: 30 });
const h = ['a', 'b', 'c'].map((x) => M.nullaz(ember(x), kb));
const kor = (v, n) => { const e = M.korKiertekel(h, v, 1, 10000, 1000, 'klasszikus', false); M.formaKiertekel(kb, h, e, null, n); return e; };
const jo = (t) => ({ valasz: 1, mikorMs: t });
const rossz = { valasz: 0, mikorMs: 10 };
kor({ a: jo(100), b: jo(200), c: rossz }, 1);
ok(h[2].eletek === 1 && h[0].eletek === 2, 'aki téved, életet veszít');
kor({ a: rossz, b: rossz, c: rossz }, 2);
ok(h.map((j) => j.eletek).join() === '2,2,1', 'ha senki sem tudta, senki nem veszít');
kor({ a: jo(100), b: jo(5000), c: jo(300) }, 3);
ok(h[1].eletek === 1, 'ha mindenki tudta, a leglassabb veszít');
kor({ a: jo(100), b: jo(200) }, 4);
ok(h[2].kiesett === 4 && M.valaszolok(h).length === 2 && !M.jatekVegeE(kb, h, 4), 'nulla életnél kiesik, a maradék kettő párbajozik');
const e5 = kor({ a: jo(100), c: jo(10) }, 5);
ok(e5.find((r) => r.id === 'c').szerzett === 0, 'kiesett játékos már nem szerez pontot');
ok(M.jatekVegeE(kb, h, 5) && M.vegeredmeny(h, kb).map((r) => r.id).join('') === 'abc', 'az nyer, aki bent maradt; a sorrend a kiesés szerint');

cim('Beállítások');
ok(JSON.stringify(J.tisztit(null)) === JSON.stringify(J.tisztit(J.ALAP)), 'üres beállításból a gyári értékek jönnek');
const rosszB = J.tisztit({
  modulok: { bingo: 'rejtett', napi: 'valami' }, kviz: { korokSzama: 9999, eletek: 'x' }, uzenet: { link: 'javascript:alert(1)' },
  napi: { hetA: ['hackelt'], kulon: { '2027-02-30x': { tema: 'magyar' }, '2027-02-14': { tema: 'eloado', eloado: 'Republic' } } }, temak: { rejtett: ['neon', 'nincs'] },
});
ok(rosszB.modulok.bingo === 'rejtett' && rosszB.modulok.napi === 'be', 'ismeretlen állapot helyett aktív');
ok(rosszB.kviz.korokSzama === 50 && rosszB.kviz.eletek === J.ALAP.kviz.eletek, 'a számok a határok között maradnak');
ok(rosszB.uzenet.link === '', 'szkriptet futtató link nem megy át');
ok(rosszB.napi.hetA[0] === J.ALAP.napi.hetA[0] && Object.keys(rosszB.napi.kulon).join() === '2027-02-14', 'hibás nap és téma kiszűrve');
ok(rosszB.temak.rejtett.join() === 'neon', 'csak létező téma rejthető el');
ok(JSON.stringify(J.tisztit(rosszB)) === JSON.stringify(rosszB), 'a tisztítás kétszer futtatva is ugyanazt adja');

cim('Napi rend');
ok(J.napiRend('2027-01-06', J.ALAP).tema === 'dalszoveg', 'az első hét a régi rend szerint megy');
ok(J.napiRend('2027-12-24', J.ALAP).tema === 'karacsonyi', 'karácsonykor karácsonyi');
const ket = Array.from({ length: 14 }, (_, i) => J.napiRend(new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10), J.ALAP).tema);
ok(ket.filter((t) => t === 'villam').length === 1 && ket.filter((t) => t === 'eloado').length === 1, 'két hét alatt egy villám- és egy előadó-nap');
ok(J.napiRend('2027-02-14', rosszB).eloado === 'Republic', 'az admin különleges napja felülírja a rendet');
const elo = [...M.eloadok(songs).values()].filter((e) => e.dalok.length >= 10);
ok(elo.length >= 20, `előadó-naphoz ${elo.length} előadótól van legalább tíz dal`);

cim('Statisztika és ranglista');
const tar = new Map();
global.localStorage = { getItem: (k) => (tar.has(k) ? tar.get(k) : null), setItem: (k, v) => tar.set(k, String(v)), removeItem: (k) => tar.delete(k) };
const P = require('../js/profil-adat.js');
const dal = { ev: 1987, mufaj: 'Mulatós', nyelv: 'hu' };
for (let i = 1; i <= 10; i++) P.valasz({ kulcs: 'x|' + i, jo: true, dal, mod: 'klasszikus', sorozat: i });
P.valasz({ kulcs: 'x|1', jo: true, dal, mod: 'klasszikus', sorozat: 1 });
ok(P.stat().jo === 10 && P.stat().kerdes === 10, 'ugyanaz a kör csak egyszer számít');
const uj = P.jatekVege({ kulcs: 'x|vege', mod: 'klasszikus', forma: 'csapat', pont: 5000, jatekosok: 4, nyert: true, hibatlan: true }).map((j) => j.id);
ok(['elso', 'tuzben', 'megallithatatlan'].every((x) => uj.includes(x)), 'jár értük a jelvény: ' + uj.join(', '));
ok(P.jatekVege({ kulcs: 'x|vege', mod: 'klasszikus', forma: 'csapat', pont: 1, jatekosok: 4, nyert: true }).length === 0 && P.stat().jatek === 1, 'újratöltéskor nem számol kétszer');
ok(P.stat().evtized[1980].join() === '10,10' && P.stat().csoport.mulatos.join() === '10,10', 'évtized és dalfajta szerint is');
const a = P.osszead({ jo: 2, legSorozat: 7, jelveny: { elso: '2027-01-05' } }, { jo: 3, legSorozat: 4, jelveny: { elso: '2027-01-02' } });
ok(a.jo === 5 && a.legSorozat === 7 && a.jelveny.elso === '2027-01-02', 'két készülék adatai jól adódnak össze');
ok(new Set(P.JELVENYEK.map((j) => j.id)).size === P.JELVENYEK.length && P.jelvenyek().every((j) => j.ikon.includes('<path') || j.ikon.includes('<circle')), 'minden jelvénynek van ikonja');

const e = (pont, jo_ = 5) => ({ nev: 'Teszt', kep: null, pont, jo: jo_, osszes: 10 });
let o = P.osszesLep(null, '2027-01-30', e(100));
o = P.osszesLep(o, '2027-01-31', e(200, 10));
o = P.osszesLep(o, '2027-02-01', e(50));
ok(o.pont === 350 && o.sorozat === 3 && o.tokeletes === 1, 'örök pontszám, sorozat, hibátlan napok');
ok(o.honap === '2027-02' && o.honapPont === 50 && o.het === '2027-02-01' && o.hetPont === 50, 'új hónapban és héten újraindul a havi és heti pont');
o = P.osszesLep(o, '2027-02-03', e(10));
ok(o.sorozat === 1 && o.legSorozat === 3 && o.hetPont === 60, 'kihagyott nap után újraindul a sorozat, a rekord marad');
ok(P.hetfo('2027-01-03') === '2026-12-28' && P.hetfo('2026-12-28') === '2026-12-28', 'a hét hétfőtől vasárnapig tart, évfordulón is');

console.log(hibak ? `\n${hibak} HIBA` : '\nMINDEN TESZT ATMENT.');
process.exit(hibak ? 1 : 0);
