// Asthetic - az evtartomany-beallitas tesztje
//
// Azt ellenorzi, hogy a szoba "melyik korszakbol jojjenek a dalok" beallitasa
// tenyleg szur - es hogy az evszam-kerdes elteritoi is a tartomanyon belul
// maradnak, ha a tartomany eleg szeles.
//
// Futtatas: node adatbazis/test_evtartomany.js

'use strict';

const motor = require('../js/jatekmotor.js');
const songs = require('./songs.json');

let hiba = 0;
function ok(allitas, szoveg) {
  console.log((allitas ? '  OK   ' : '  HIBA ') + szoveg);
  if (!allitas) hiba++;
}

function fejlec(szoveg) { console.log('\n' + szoveg); }


fejlec('1) A beallitas tisztitasa');
{
  const b = motor.tisztitBeallitas({ evTol: 1980, evIg: 1989 });
  ok(b.evTol === 1980 && b.evIg === 1989, 'a megadott tartomany megmarad');

  const forditva = motor.tisztitBeallitas({ evTol: 2000, evIg: 1970 });
  ok(forditva.evTol === 1970 && forditva.evIg === 2000, 'a felcserelt vegeket megforditja');

  const tulcsordulo = motor.tisztitBeallitas({ evTol: 1200, evIg: 9999 });
  ok(tulcsordulo.evTol === motor.EV_MIN && tulcsordulo.evIg === motor.EV_MAX,
    'az ertelmetlen ertekeket a hatarokra huzza');

  const alap = motor.tisztitBeallitas({});
  ok(alap.evTol === motor.EV_MIN && alap.evIg === motor.EV_MAX,
    'tartomany nelkul a teljes skala marad (a regi szobak valtozatlanok)');
}

fejlec('2) Csak a tartomanyba eso dalok jonnek');
{
  const beallitas = motor.tisztitBeallitas({ evTol: 1980, evIg: 1989, tipusok: ['year', 'artist', 'title'] });
  let kivul = 0;
  let db = 0;

  for (let kor = 1; kor <= 300; kor++) {
    const v = motor.kovetkezoKerdes(songs, beallitas, 'TEST', kor, []);
    if (!v) break;
    db++;
    if (v.dal.year < 1980 || v.dal.year > 1989) kivul++;
  }

  ok(db === 300, `mind a 300 korre jutott dal (${db})`);
  ok(kivul === 0, `egyetlen dal sem esett a tartomanyon kivul (${kivul} kivules)`);
}

fejlec('3) Ellenproba: tartomany nelkul JON tartomanyon kivuli dal is');
{
  // Ha ez a teszt is "0 kivules"-t adna, a 2) pont semmit nem bizonyitana:
  // lehet, hogy az adatbazisban csak 80-as evekbeli dalok vannak.
  const beallitas = motor.tisztitBeallitas({});
  let kivul = 0;
  for (let kor = 1; kor <= 300; kor++) {
    const v = motor.kovetkezoKerdes(songs, beallitas, 'TEST2', kor, []);
    if (!v) break;
    if (v.dal.year < 1980 || v.dal.year > 1989) kivul++;
  }
  ok(kivul > 0, `szuretlenul ${kivul} dal esett a 80-as eveken kivulre`);
}

fejlec('4) Szeles tartomanynal az evszam-valaszok is belul maradnak');
{
  const beallitas = motor.tisztitBeallitas({ evTol: 1970, evIg: 2010, tipusok: ['year'] });
  let kivul = 0;
  let db = 0;

  for (let kor = 1; kor <= 200; kor++) {
    const v = motor.kovetkezoKerdes(songs, beallitas, 'TEST3', kor, []);
    if (!v) break;
    db++;
    for (const ev of v.kerdes.options) {
      // Időszak-módban "1985–1989" alakú a válasz: mindkét végének belül kell lennie.
      const [a, b] = String(ev).split('–').map(Number);
      if (!Number.isFinite(a) || a < 1970 || (b || a) > 2010) kivul++;
    }
  }

  ok(db > 0, `${db} evszam-kerdes keszult`);
  ok(kivul === 0, `egyetlen felkinalt evszam sem esett a tartomanyon kivul (${kivul})`);
}

fejlec('5) Szuk tartomany: nem all le, es tovabbra is 4 ervenyes valasz jon');
{
  // 1985-1990 szukebb, mint negy evszam 5-10 eves lepesekkel - ilyenkor a
  // teljes skalarol jonnek az evszamok, de kerdes attol meg kell hogy legyen.
  const beallitas = motor.tisztitBeallitas({ evTol: 1985, evIg: 1990, tipusok: ['year', 'artist', 'title'] });
  let db = 0;
  let rossz = 0;

  for (let kor = 1; kor <= 50; kor++) {
    const v = motor.kovetkezoKerdes(songs, beallitas, 'TEST4', kor, []);
    if (!v) break;
    db++;
    const o = v.kerdes.options;
    if (o.length !== 4 || new Set(o).size !== 4) rossz++;
    if (o[v.kerdes.correctIndex] !== v.kerdes.correctAnswer) rossz++;
    if (v.dal.year < 1985 || v.dal.year > 1990) rossz++;
  }

  ok(db === 50, `szuk tartomanybol is jutott 50 kor (${db})`);
  ok(rossz === 0, `minden kerdesnek 4 kulonbozo valasza es jo helyes indexe van (${rossz} hiba)`);
}

fejlec('6) Ures tartomany: nincs kerdes, nem omlik ossze');
{
  // 1901-1902 kozott biztosan nincs dal (az adatbazis 1913-tol indul).
  const beallitas = motor.tisztitBeallitas({ evTol: 1901, evIg: 1902 });
  const v = motor.kovetkezoKerdes(songs, beallitas, 'TEST5', 1, []);
  ok(v === null, 'ures tartomanybol null jon (a jatek szepen veget er)');
}

fejlec('6b) Szuk tartomany, pontos ev: a valaszok is a tartomanyon belul');
{
  const beallitas = motor.tisztitBeallitas({ evTol: 2015, evIg: 2026, tipusok: ['year'], evMod: 'pontos' });
  let kivul = 0;
  let db = 0;
  for (let kor = 1; kor <= 100; kor++) {
    const v = motor.kovetkezoKerdes(songs, beallitas, 'TEST7', kor, []);
    if (!v) break;
    if (v.kerdes.type !== 'year') continue;
    db++;
    for (const ev of v.kerdes.options) if (Number(ev) < 2015 || Number(ev) > 2026) kivul++;
  }
  ok(db > 0, `${db} evszam-kerdes keszult`);
  ok(kivul === 0, `2015 elotti vagy 2026 utani evszam nem jott (${kivul})`);
}

fejlec('6c) Kategoriak: csak a kivalasztott fajta dalai jonnek');
{
  const K = require('./question_engine.js');
  for (const kat of ['mulatos', 'magyar', 'kulfoldi']) {
    const beallitas = motor.tisztitBeallitas({ kategoriak: [kat] });
    let mas = 0;
    let db = 0;
    for (let kor = 1; kor <= 80; kor++) {
      const v = motor.kovetkezoKerdes(songs, beallitas, 'KAT' + kat, kor, []);
      if (!v) break;
      db++;
      if (K.kategoria(v.dal) !== kat) mas++;
    }
    ok(db === 80 && mas === 0, `${kat}: ${db} kor, mas fajta dal: ${mas}`);
  }
  const ures = motor.tisztitBeallitas({ kategoriak: [] });
  ok(ures.kategoriak.length === 3, 'ures kategorialista helyett mind a harom marad');
}

fejlec('6d) Idogep: nincs valaszlehetoseg, a helyes valasz az ev');
{
  const beallitas = motor.tisztitBeallitas({ jatekmod: 'idogep', evTol: 1980, evIg: 2000 });
  const v = motor.kovetkezoKerdes(songs, beallitas, 'IDO', 1, []);
  ok(v && v.kerdes.type === 'idogep' && v.kerdes.options === null, 'idogep-kerdes keszult valaszok nelkul');
  ok(v && v.kerdes.evMin === 1980 && v.kerdes.evMax === 2000, 'a csuszka a szoba tartomanyat kapja');
  ok(motor.idogepPont(1990, 1990, 0, 30000, 1000) === 1000, 'pontos ev, azonnal: 1000 pont');
  ok(motor.idogepPont(1993, 1990, 0, 30000, 1000) === 700, '3 ev elteres: 700 pont');
  ok(motor.idogepPont(2001, 1990, 0, 30000, 1000) === 0, '11 ev elteres: 0 pont');
  ok(motor.idogepPont(1990, 1990, 30000, 30000, 1000) === 700, 'pontos ev, az utolso pillanatban: 700 pont');
  ok(motor.valaszErvenyes(1995, 'idogep') && !motor.valaszErvenyes(3, 'idogep'), 'idogepben evszam a valasz');
  ok(motor.valaszErvenyes(3, 'klasszikus') && !motor.valaszErvenyes(1995, 'klasszikus'), 'klasszikusban 0-3 a valasz');
}

fejlec('6e) Dalszoveg: kivalasztott dal nelkul nincs kerdes, szoveggel van');
{
  const beallitas = motor.tisztitBeallitas({ jatekmod: 'dalszoveg', dalszovegSorok: 3 });
  ok(motor.kovetkezoKerdes(songs, beallitas, 'DSZ', 1, []) === null, 'elore letoltott szoveg nelkul null');
  const dal = songs.find((s) => s.nyelv === 'hu');
  const szoveg = Array.from({ length: 12 }, (_, i) => `Ez a ${i + 1}. probasor egy kitalalt dalbol`).join(String.fromCharCode(10));
  const v = motor.kovetkezoKerdes(songs, beallitas, 'DSZ', 1, [], { dal, szoveg });
  ok(v && v.kerdes.type === 'dalszoveg' && v.kerdes.dalszoveg.length === 3, 'harom sor jott');
  ok(v && v.kerdes.options.length === 4 && v.kerdes.options[v.kerdes.correctIndex].startsWith(dal.title), 'a helyes valasz a dal cime');
  ok(beallitas.elobbZeneMp === 0, 'dalszoveg-modban nincs "elobb a zene"');
}

fejlec('7) A kizart dalok a tartomanyon belul is kizartak maradnak');
{
  const beallitas = motor.tisztitBeallitas({ evTol: 1980, evIg: 1989 });
  const kizart = new Set();
  let ismetles = 0;

  for (let kor = 1; kor <= 100; kor++) {
    const v = motor.kovetkezoKerdes(songs, beallitas, 'TEST6', kor, kizart);
    if (!v) break;
    if (kizart.has(v.dal.id)) ismetles++;
    kizart.add(v.dal.id);
  }
  ok(ismetles === 0, `egyetlen dal sem jott vissza masodszor (${ismetles})`);
}


console.log('\n================================');
if (hiba === 0) console.log('MINDEN TESZT ATMENT.');
else { console.log(hiba + ' TESZT ELBUKOTT.'); process.exit(1); }
