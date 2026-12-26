// A Rubik-Bingó szabályainak tesztje (js/bingomotor.js).
//     node adatbazis/test_bingo.js

const B = require('../js/bingomotor.js');
const songs = require('./songs.json');

let hibak = 0;
function ellenoriz(felt, uzenet) {
  if (felt) console.log('  OK   ' + uzenet);
  else { console.log('  HIBA ' + uzenet); hibak++; }
}

console.log('Kártya');
for (let n = 0; n < 200; n++) {
  const k = B.kartyaKeszit();
  const db = [0, 0, 0, 0, 0];
  k.forEach((s) => db[s]++);
  if (k.length !== 25 || db.some((d) => d !== 5)) { ellenoriz(false, 'minden szín pontosan ötször: ' + k.join('')); break; }
  if (n === 199) ellenoriz(true, '200 kártyából mindegyiken minden szín pontosan ötször');
}
const kulonbozo = new Set(Array.from({ length: 50 }, () => B.kartyaKeszit().join(''))).size;
ellenoriz(kulonbozo === 50, `50 kártya mind különböző (${kulonbozo})`);

console.log('Bingó-vonalak');
const ures = Array(25).fill(false);
ellenoriz(!B.bingoE(ures), 'üres kártyán nincs bingó');
ellenoriz(B.VONALAK.length === 12, '12 nyerő vonal (5 sor, 5 oszlop, 2 átló)');
for (const [nev, mezok] of [['sor', [10, 11, 12, 13, 14]], ['oszlop', [2, 7, 12, 17, 22]], ['átló', [0, 6, 12, 18, 24]], ['mellékátló', [4, 8, 12, 16, 20]]]) {
  const j = ures.slice();
  mezok.forEach((i) => { j[i] = true; });
  ellenoriz(B.bingoE(j), `${nev} kiadja a bingót`);
  j[mezok[2]] = false;
  ellenoriz(!B.bingoE(j), `${nev} egy lyukkal nem bingó`);
}
const szetszort = ures.slice();
[0, 1, 2, 3, 5, 6, 7, 8, 10, 11, 15, 22, 23].forEach((i) => { szetszort[i] = true; });
ellenoriz(!B.bingoE(szetszort), '13 X, de egyik vonal sem teljes → nincs bingó');

console.log('Jelölhető mezők');
const kartya = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 0, 1, 2, 3, 4];
let j = ures.slice();
ellenoriz(JSON.stringify(B.jelolhetoMezok(kartya, j, 'szin', 2)) === '[2,7,12,17,22]', 'színjog: csak a kidobott színű mezők');
j[7] = true;
ellenoriz(!B.jelolhetoMezok(kartya, j, 'szin', 2).includes(7), 'a már bejelölt mező nem jelölhető újra');
ellenoriz(B.jelolhetoMezok(kartya, j, 'joker', 2).length === 24, 'jokerjog: bármelyik üres mező');
ellenoriz(B.jelolhetoMezok(kartya, j, 'szin', B.JOKER).length === 24, 'a kerék fehér mezője is jokerjog');
[2, 12, 17, 22].forEach((i) => { j[i] = true; });
ellenoriz(B.jelolhetoMezok(kartya, j, 'szin', 2).length === 20, 'ha a színből nincs több üres, bármelyik üres jelölhető');

j = ures.slice();
[10, 11, 13].forEach((i) => { j[i] = true; });
ellenoriz(B.legjobbMezo(kartya, j, 'szin', 2) === 12, 'automatikus választás: a majdnem kész sort egészíti ki');
j = ures.slice();
ellenoriz(kartya[B.legjobbMezo(kartya, j, 'szin', 4)] === 4, 'automatikus választás a kidobott színből dönt');

console.log('Kerék');
const talalt = new Set();
for (let i = 0; i < 400; i++) talalt.add(B.szinSorsol({ joker: false }));
ellenoriz(talalt.size === 5 && !talalt.has(B.JOKER), 'joker nélkül mind az 5 szín kijön, a fehér soha');
for (let i = 0; i < 400; i++) talalt.add(B.szinSorsol({ joker: true }));
ellenoriz(talalt.has(B.JOKER), 'jokerrel a fehér is kijöhet');

console.log('Válaszok');
ellenoriz(B.valaszJo('artist', 2, 2) && !B.valaszJo('artist', 1, 2), 'négy válasznál csak a helyes sorszám jó');
ellenoriz(!B.valaszJo('title', 4, 4) && !B.valaszJo('title', -1, -1) && !B.valaszJo('title', 1.5, 1.5), 'érvénytelen sorszám sosem jó');
ellenoriz(B.valaszJo('year', 1977, 1975, 2) && !B.valaszJo('year', 1978, 1975, 2), 'évszám: a tűrésen belül jó, kívül nem');
ellenoriz(B.valaszJo('year', 1975, 1975, 0) && !B.valaszJo('year', 1976, 1975, 0), '0 tűrésnél csak a pontos év jó');
ellenoriz(!B.valaszJo('year', 1850, 1850, 2), 'a csúszka tartományán kívüli év érvénytelen');
ellenoriz(B.valaszJo('lyrics', 0, 0), 'a dalszöveg is négy válaszból megy');

console.log('Dalok és kategóriák');
const kat = (d) => B.kategoria(d);
ellenoriz(kat({ mufaj: 'Mulatós', nyelv: 'hu' }) === 'mulatos' && kat({ mufaj: 'Karácsonyi', nyelv: 'egyeb' }) === 'karacsonyi'
  && kat({ mufaj: 'Pop', nyelv: 'hu' }) === 'magyar' && kat({ mufaj: 'Rock', nyelv: 'egyeb' }) === 'kulfoldi', 'négy dalfajta: magyar, külföldi, mulatós, karácsonyi');
const csakMulatos = B.szobaDalai(songs, { kategoriak: ['mulatos'] });
ellenoriz(csakMulatos.length > 0 && csakMulatos.every((d) => d.mufaj === 'Mulatós'), `csak mulatós: ${csakMulatos.length} dal, mind mulatós`);
const b80 = B.szobaDalai(songs, { evTol: 1980, evIg: 1989 });
ellenoriz(b80.every((d) => d.year >= 1980 && d.year <= 1989), 'az évtartomány szűr');
const kar = songs.filter((d) => kat(d) === 'karacsonyi');
ellenoriz(kar.every((d) => !B.evesE(d)), 'karácsonyi dalra nem jön évszám-feladvány');
const ab = B.evAblak(b80, B.tisztitBeallitas({ evTol: 1980, evIg: 1989 }));
ellenoriz(ab.min === 1980 && ab.max <= 1989, `a csúszka a szoba korszakát fogja át (${ab.min}–${ab.max})`);

console.log('Beállítások');
const t = B.tisztitBeallitas({ mod: 'semmi', valaszIdoMp: 999, evTol: 2000, evIg: 1990, feladvanyok: ['x', 'lyrics'] });
ellenoriz(t.mod === 'online' && t.valaszIdoMp === 120 && t.evTol === 1990 && t.evIg === 2000, 'hibás értékek kijavítva');
ellenoriz(JSON.stringify(t.feladvanyok) === '["lyrics"]', 'ismeretlen feladványtípus kiesik');
ellenoriz(JSON.stringify(B.tisztitBeallitas({}).feladvanyok) === '["artist","title","year"]', 'alapból előadó, cím és évszám');
ellenoriz(JSON.stringify(B.tisztitBeallitas({ feladvanyok: [] }).feladvanyok) === '["artist","title","year"]', 'üres választásnál az alap marad');
ellenoriz(B.tisztitBeallitas({}).kategoriak.length === 4, 'alapból mind a négy dalfajta');
const regi = B.tisztitBeallitas({ tippelheto: ['eloado', 'ev'], nyelv: 'hu' });
ellenoriz(JSON.stringify(regi.feladvanyok) === '["artist","year"]' && JSON.stringify(regi.kategoriak) === '["magyar","mulatos"]', 'a régi (gépelős) szobák beállítása is értelmezhető');
ellenoriz(!('lecsapas' in B.tisztitBeallitas({ lecsapas: true })), 'nincs többé lecsapás');

console.log('Nyerési módok');
const j0 = Array(25).fill(0);
const kitolt = (mezok) => { const j = j0.slice(); mezok.forEach((i) => { j[i] = 1; }); return j; };
ellenoriz(B.nyertE(kitolt([0, 1, 2, 3, 4]), 'vonal') && !B.nyertE(kitolt([0, 1, 2, 3, 4]), 'ketVonal'), 'egy sor: egy vonalnál nyer, kettőnél még nem');
ellenoriz(B.nyertE(kitolt([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), 'ketVonal'), 'két sor: két vonalnál nyer');
ellenoriz(B.nyertE(kitolt([0, 4, 20, 24]), 'sarkok') && !B.nyertE(kitolt([0, 4, 20]), 'sarkok'), 'négy sarok: mind a négy kell');
ellenoriz(B.nyertE(Array(25).fill(1), 'teli') && !B.nyertE(kitolt([...Array(24).keys()]), 'teli'), 'teli kártya: mind a 25 kell');
ellenoriz(B.haladas(kitolt([0, 1, 2, 6]), 'vonal') === 3 && B.haladas(kitolt([0, 4]), 'sarkok') === 2, 'haladás: a legjobb vonal / a sarkok száma');
ellenoriz(B.legjobbMezo(kartya, j0, 'joker', 0, 'sarkok') === 0, 'sarkok módban a gép sarkot ikszel, ha lehet');

console.log(hibak ? `\n${hibak} HIBA` : '\nMinden rendben.');
process.exit(hibak ? 1 : 0);
