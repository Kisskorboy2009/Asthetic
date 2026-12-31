// A ranglista-, statisztika- és beállítás-szabályok próbája emulátor nélkül.
//   node adatbazis/test_szabalyok.js
//
// A firestore.rules érintett részeit JavaScriptre fordítja (a szabálynyelv
// kifejezései szinte azonosak), és a napi mentés igazi adataival futtatja.
// A nyelvtant a `firebase deploy --only firestore:rules --dry-run` ellenőrzi.

const fs = require('fs');
const path = require('path');
const P = require('../js/profil-adat.js');

const szoveg = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8').replace(/\/\/.*$/gm, '');
const nap = 864e5;

// A szabálynyelv típusainak megfelelői; az időpont és az időtartam ezredmásodperc.
Object.defineProperties(Number.prototype, { dayOfWeek: { value() { return new Date(Number(this)).getUTCDay() || 7; } } });
Object.defineProperties(String.prototype, {
  size: { value() { return this.length; } },
  matches: { value(re) { return new RegExp(`^(?:${re})$`).test(this); } },
});
const lista = (t) => { t.hasOnly = (jo) => t.every((x) => jo.includes(x)); return t; };
const rekord = (o) => Object.defineProperty({ ...o }, 'keys', { value: () => lista(Object.keys(o)), enumerable: false });

function fordit(kif) {
  return kif
    .replace(/\/databases\/\$\(database\)\/documents(?:\/(?:\$\([\w.]+\)|\w+))+/g, (u) => '`' + u.slice('/databases/$(database)/documents/'.length).replace(/\$\(([^)]*)\)/g, '${$1}') + '`')
    .replace(/([\w.]+(?:\([^()]*\))?) is string/g, "(typeof ($1) == 'string')")
    .replace(/([\w.]+) is int/g, 'Number.isInteger($1)')
    .replace(/([\w.()', ]+?) in (\[[^\]]*\])/g, '$2.includes($1)')
    .replace(/==/g, '===');
}

/** A nevesített függvények és egy match-blokk allow-szabályai. */
function fuggvenyek() {
  let js = '';
  const re = /function (\w+)\(([^)]*)\)\s*\{([\s\S]*?)\n\s*\}/g;
  for (let m; (m = re.exec(szoveg));) js += `function ${m[1]}(${m[2]}) {${fordit(m[3])}}\n`;
  return js;
}
function szabaly(ut, muvelet) {
  const i = szoveg.indexOf(`match ${ut} {`);
  if (i < 0) throw new Error('nincs ilyen szabály: ' + ut);
  const blokk = szoveg.slice(i, szoveg.indexOf('\n    }', i));
  const jok = [...blokk.matchAll(/allow ([\w, ]+): if ([\s\S]*?);/g)]
    .filter((m) => m[1].split(',').some((x) => x.trim() === muvelet || (x.trim() === 'write' && muvelet !== 'get') || (x.trim() === 'read' && muvelet === 'get')));
  return jok.map((m) => `(() => { try { return Boolean(${fordit(m[2])}); } catch (e) { return false; } })()`).join(' || ') || 'false';
}

const FUGG = fuggvenyek();
/** @param db a mentés előtti, @param utana a mentés utáni dokumentumok */
function enged(ut, muvelet, valtozok, { auth, most, db = {}, utana = {}, uj }) {
  const cel = Object.entries(valtozok).reduce((s, [k, v]) => s.replace(`{${k}}`, v), ut).slice(1);
  const request = { auth, time: most, resource: uj && { data: rekord(uj) } };
  const resource = db[cel] && { data: rekord(db[cel]) };
  const mindUtana = { ...db, ...utana };
  const f = new Function('request', 'resource', 'exists', 'existsAfter', 'getAfter', 'get', 'timestamp', 'duration', 'int', ...Object.keys(valtozok),
    `${FUGG}\nreturn ${szabaly(ut, muvelet)};`);
  return f(request, resource, (p) => p in db, (p) => p in mindUtana, (p) => ({ data: mindUtana[p] }), (p) => ({ data: db[p] }),
    { date: (e, h, n) => Date.UTC(e, h - 1, n) }, { value: (n, e) => n * { d: nap, h: 36e5, m: 6e4, s: 1e3 }[e] }, Number, ...Object.values(valtozok));
}

let hibak = 0;
const ok = (felt, uzenet) => { console.log((felt ? '  OK   ' : '  HIBA ') + uzenet); if (!felt) hibak++; };
const fiok = (uid, email = 'valaki@example.com') => ({
  uid, token: { email, email_verified: true, firebase: { sign_in_provider: 'google.com' }, get(k, alap) { return this[k] ?? alap; } },
});
const nevtelen = { uid: 'x', token: { firebase: { sign_in_provider: 'anonymous' }, get(k, alap) { return this[k] ?? alap; } } };
const napi = (pont, jo = 6) => ({ nev: 'Anna', kep: null, pont, jo, osszes: 10, idoMs: 5000 });

function mentes(d, { regi, pont = 500, jo = 6, mod = (x) => x, auth = fiok('x'), most = Date.parse(d + 'T12:00:00Z'), napiElobb = false, napiNelkul = false } = {}) {
  const e = { ...napi(pont, jo), mikor: most };
  const uj = mod({ ...P.osszesLep(regi, d, e), mikor: most });
  const db = regi ? { 'napi_osszes/x': regi } : {};
  if (napiElobb) db[`napi/${d}/eredmenyek/x`] = e;
  return enged('/napi_osszes/{uid}', regi ? 'update' : 'create', { uid: 'x' }, { auth, most, db, utana: napiNelkul ? {} : { [`napi/${d}/eredmenyek/x`]: e }, uj });
}

console.log('Örök ranglista');
ok(mentes('2027-01-04'), 'az első napi eredmény felkerül');
let regi = null;
let mind = true;
for (const [d, p, j] of [['2026-12-30', 700, 7], ['2026-12-31', 900, 10], ['2027-01-01', 300, 3], ['2027-01-03', 0, 0], ['2027-01-04', 800, 8], ['2027-02-28', 100, 2], ['2027-03-01', 250, 10]]) {
  if (!mentes(d, { regi, pont: p, jo: j })) { mind = false; console.log('     elutasítva: ' + d); }
  regi = P.osszesLep(regi, d, napi(p, j));
}
ok(mind, 'egy hosszabb sorozat minden napja átmegy (évforduló, kihagyott nap, új hét és hónap)');
const d = '2027-03-02';
ok(mentes(d, { regi }), 'a következő nap is');
ok(!mentes(d, { regi, mod: (x) => ({ ...x, pont: x.pont + 1 }) }), 'egyetlen plusz pont sem csúszik be');
ok(!mentes(d, { regi, mod: (x) => ({ ...x, hetPont: 99999 }) }), 'a heti pont sem írható át');
ok(!mentes(d, { regi, mod: (x) => ({ ...x, honapPont: 99999 }) }), 'a havi sem');
ok(!mentes(d, { regi, mod: (x) => ({ ...x, sorozat: 40, legSorozat: 40 }) }), 'a sorozat sem');
ok(!mentes(d, { regi, mod: (x) => ({ ...x, het: '2027-02-22' }) }), 'rossz hétre nem írható');
ok(!mentes(d, { regi, mod: (x) => ({ ...x, honap: '2027-12' }) }), 'rossz hónapra sem');
ok(!mentes(d, { regi, mod: (x) => ({ ...x, nev: 'Más Valaki' }) }), 'a név a napi eredményével egyezik');
ok(!mentes(d, { regi, napiNelkul: true }), 'napi eredmény nélkül nem nő');
ok(!mentes(d, { regi, napiElobb: true }), 'ugyanaz a nap nem számolható el kétszer');
ok(!mentes('2027-03-01', { regi }), 'már elszámolt nap újra nem');
ok(!mentes('2027-03-20', { regi, most: Date.parse('2027-03-02T12:00:00Z') }), 'jövőbeli nap nem');
ok(!mentes(d, { regi, auth: fiok('masik') }), 'más nevében nem');
ok(!mentes(d, { regi, auth: nevtelen }) && !mentes(d, { regi, auth: null }), 'névtelenül vagy kijelentkezve nem');
ok(mentes(d, { regi, auth: fiok('admin', 'kisskorboy1990@gmail.com'), mod: (x) => ({ ...x, pont: 1 }) }), 'az admin újraszámolhatja');

console.log('Statisztika');
const st = (auth, uj, uid = 'x') => enged('/statok/{uid}', 'create', { uid }, { auth, most: 5, uj });
ok(st(fiok('x'), { json: '{}', mikor: 5 }), 'a sajátját írhatja');
ok(!st(fiok('y'), { json: '{}', mikor: 5 }) && !st(fiok('x'), { json: 'a'.repeat(20001), mikor: 5 }) && !st(fiok('x'), { json: '{}', mikor: 5, admin: 1 }), 'másét, túl nagyot vagy idegen mezőt nem');
const olv = (auth) => enged('/statok/{uid}', 'get', { uid: 'x' }, { auth, most: 5 });
ok(olv(fiok('x')) && !olv(fiok('y')) && !olv(null), 'csak a sajátja látszik');

console.log('Beállítások');
const be = (auth, muv) => enged('/beallitasok/{doc}', muv, { doc: 'jatek' }, { auth, most: 5, uj: { json: '{}' } });
ok(be(null, 'get'), 'mindenki olvashatja');
ok(!be(fiok('x'), 'create') && !be(null, 'update') && be(fiok('a', 'kisskorboy1990@gmail.com'), 'update'), 'csak admin írhatja');

console.log(hibak ? `\n${hibak} HIBA` : '\nMINDEN TESZT ATMENT.');
process.exit(hibak ? 1 : 0);
