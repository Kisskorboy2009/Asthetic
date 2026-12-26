// A Rubik-Bingó játékvezetésének tesztje (js/bingo-asztal.js), gyorsított órával.
//     node adatbazis/test_bingo_asztal.js

const B = require('../js/bingomotor.js');
const { Asztal, PORGETES_MS, JELOLES_MS, MINDENKI_KESZ_MS } = require('../js/bingo-asztal.js');
const songs = require('./songs.json');

let hibak = 0;
function ellenoriz(felt, uzenet) {
  if (felt) console.log('  OK   ' + uzenet);
  else { console.log('  HIBA ' + uzenet); hibak++; }
}

/** Kézzel léptetett óra: az időzítők csak akkor futnak le, amikor előre tekerjük. */
function ujOra() {
  let most = 1_000_000;
  let sorszam = 0;
  const feladatok = new Map();
  return {
    most: () => most,
    utemez: (fn, ms) => { const azon = ++sorszam; feladatok.set(azon, { fn, ido: most + ms }); return azon; },
    torol: (azon) => feladatok.delete(azon),
    teker(ms) {
      const cel = most + ms;
      for (;;) {
        let kov = null;
        for (const [azon, f] of feladatok) if (f.ido <= cel && (!kov || f.ido < kov[1].ido)) kov = [azon, f];
        if (!kov) break;
        feladatok.delete(kov[0]);
        most = kov[1].ido;
        kov[1].fn();
      }
      most = cel;
    },
  };
}

function ujAsztal(beallitas = {}) {
  const ora = ujOra();
  let utolso = null;
  let n = 0;
  const asztal = new Asztal({
    kod: 'TESZT', beallitas, songs, ora,
    azonosito: () => 'j' + (++n),
    valtozas: (a) => { utolso = a; },
  });
  return { asztal, ora, allapot: () => utolso };
}

/** A helyes válasz – ez biztosan jó. */
const joTipp = (asztal) => ({ valasz: asztal.t.helyes });
/** Biztosan rossz: másik gomb, vagy jóval a tűrésen kívüli év. */
const rosszTipp = (asztal) => (asztal.p.feladvany.tipus === 'year'
  ? { valasz: asztal.t.helyes > 1960 ? asztal.t.helyes - 20 : asztal.t.helyes + 20 }
  : { valasz: (asztal.t.helyes + 1) % 4 });

function mezoSzinnel(j, szin, jelolt = j.jelolt) {
  return j.kartya.findIndex((s, i) => s === szin && !jelolt[i]);
}
function mezoMasSzinnel(j, szin) {
  return j.kartya.findIndex((s, i) => s !== szin && !j.jelolt[i]);
}

console.log('Kör: pörgetés, feladvány, válaszok');
{
  const { asztal, ora, allapot } = ujAsztal();
  const a = asztal.jatekosFelvesz({ nev: 'Anna', host: true });
  const b = asztal.jatekosFelvesz({ nev: 'Bence' });
  const c = asztal.jatekosFelvesz({ nev: 'Csilla' });
  asztal.indit();

  let p = allapot().publikus;
  ellenoriz(p.allapot === 'kor' && p.fazis === 'porget' && p.kor === 1, 'indítás után pörög a kerék');
  ellenoriz(p.szin >= 0 && p.szin < 5, 'a kerék egy színt dobott ki (joker nélkül)');
  ellenoriz(p.jatekosok.every((j) => j.kartya.length === 25 && j.jelolt.every((x) => x === 0)), 'mindenki kapott üres kártyát');
  ellenoriz(!asztal.tipp(a, joTipp(asztal)), 'pörgetés közben még nem lehet válaszolni');
  ellenoriz(['artist', 'title', 'year'].includes(p.feladvany.tipus), `alapból előadó / cím / évszám feladvány jön (${p.feladvany.tipus})`);
  ellenoriz(p.feladvany.tipus === 'year' ? p.feladvany.evMin < p.feladvany.evMax : p.feladvany.valaszok.length === 4, 'négy válasz, vagy a csúszka határai');
  ellenoriz(!('helyes' in p.feladvany) && asztal.t.helyes !== undefined, 'a helyes válasz csak a titkos állapotban van');

  const nyilvanos = JSON.stringify(p);
  // A cím lehet a négy válasz egyike (mint a Kvízcsatában), de a videó és a helyes sorszám nem.
  ellenoriz(!nyilvanos.includes(asztal.t.videoId) && !nyilvanos.includes('"helyes"'),
    'a nyilvános állapotban nincs benne a videó és a helyes válasz');

  ora.teker(PORGETES_MS);
  p = allapot().publikus;
  ellenoriz(p.fazis === 'szol' && p.hatralevoMs === 30000, 'a pörgetés után szól a dal, 30 mp van hátra');
  ellenoriz(allapot().titkos.videoId && allapot().titkos.kor === 1, 'a titkos állapotban ott a videó és a kör száma');

  const szin = p.szin;
  asztal.tipp(a, joTipp(asztal));
  asztal.tipp(b, rosszTipp(asztal));
  ellenoriz(!asztal.tipp(b, joTipp(asztal)), 'egy körben csak egyszer lehet válaszolni');
  ellenoriz(!asztal.tipp(c, { valasz: 7 }) || asztal.p.feladvany.tipus === 'year', 'érvénytelen válasz nem megy át');
  ora.teker(5000);
  ellenoriz(allapot().publikus.bekuldtek.length === 2 && allapot().publikus.allapot === 'kor', 'két válasz után még szól a dal');
  asztal.tipp(c, joTipp(asztal));
  ellenoriz(allapot().publikus.hatralevoMs === MINDENKI_KESZ_MS, 'a harmadik válasz után már csak a rövid szünet van hátra');
  ora.teker(MINDENKI_KESZ_MS);
  p = allapot().publikus;
  ellenoriz(p.allapot === 'eredmeny', 'ha mindenki beküldte, rögtön jön az eredmény');
  ellenoriz(p.eredmeny.jogok[a] === 'szin' && p.eredmeny.jogok[c] === 'szin' && !p.eredmeny.jogok[b], 'a jól válaszolók színjogot kapnak, a rossz nem');
  ellenoriz(p.eredmeny.dal.cim === asztal.t.dal.cim && p.eredmeny.feladvany.helyesSzoveg, 'az eredményben már látszik a dal és a megfejtés');
  ellenoriz(p.eredmeny.dal.kategoria && 'mufaj' in p.eredmeny.dal, 'az eredményben a dal csoportja is ott van (a hibajelzéshez)');

  const anna = asztal.jatekos(a);
  ellenoriz(!asztal.jelol(a, mezoMasSzinnel(anna, szin)), 'más színű mezőt nem ikszelhet');
  ellenoriz(!asztal.jelol(b, mezoSzinnel(asztal.jatekos(b), szin)), 'aki nem találta el, nem ikszelhet');
  const annaMezo = mezoSzinnel(anna, szin);
  ellenoriz(asztal.jelol(a, annaMezo) && anna.jelolt[annaMezo] === 1, 'a kidobott színű mezőt beikszelheti');
  ellenoriz(!asztal.jelol(a, mezoSzinnel(anna, szin)), 'egy körben csak egyszer ikszelhet');
  ora.teker(JELOLES_MS);
  p = allapot().publikus;
  const csilla = asztal.jatekos(c);
  ellenoriz(p.eredmeny.jelolesek[c] !== undefined && csilla.kartya[p.eredmeny.jelolesek[c]] === szin, 'aki nem választott időben, annak a gép ikszel a kidobott színből');
  ellenoriz(p.allapot === 'eredmeny', 'bingó nélkül a szobavezetőre vár');

  const elsoDal = allapot().titkos.dal.id;
  asztal.kovetkezo();
  ellenoriz(allapot().publikus.kor === 2 && allapot().publikus.fazis === 'porget', 'következő kör: újra pörög a kerék');
  ellenoriz(allapot().titkos.dal.id !== elsoDal && allapot().titkos.kor === 2, 'új dal jön');
  const hasznalt = allapot().publikus.hasznaltDalok;
  ellenoriz(new Set(hasznalt).size === hasznalt.length, 'egy dal sem jön kétszer');
}

console.log('Feladványtípusok');
{
  const stat = {};
  for (let i = 0; i < 40; i++) {
    const { asztal, allapot } = ujAsztal({ feladvanyok: ['year'] });
    asztal.jatekosFelvesz({ nev: 'Anna' });
    asztal.indit();
    stat[allapot().publikus.feladvany.tipus] = true;
    if (B.kategoria(songs.find((d) => d.id === allapot().titkos.dal.id)) === 'karacsonyi') stat.karacsonyi = true;
  }
  ellenoriz(stat.year && !stat.artist && !stat.title, 'csak évszám bekapcsolva: mindig évszám jön');
  ellenoriz(!stat.karacsonyi, 'évszám-feladványhoz nem jön karácsonyi dal');

  const { asztal, allapot } = ujAsztal({ kategoriak: ['karacsonyi'], feladvanyok: ['year'] });
  asztal.jatekosFelvesz({ nev: 'Anna' });
  asztal.indit();
  const t = allapot().publikus.feladvany.tipus;
  ellenoriz(t === 'title' || t === 'artist', `csak karácsonyi dalokkal évszám helyett cím/előadó jön (${t})`);
}
{
  // Dalszöveg: csak letöltött szövegű dalhoz jöhet, és nélküle sem áll meg a játék.
  const szovegesDal = songs.find((d) => d.lrclib && B.kategoria(d) === 'kulfoldi');
  const szoveg = 'Első sor ami elég hosszú itt\nMásodik sor ami szintén hosszú\nHarmadik sor, ez is jó hosszú\nNegyedik sor és még egy kicsit';
  const ora = ujOra();
  let utolso = null;
  const asztal = new Asztal({
    kod: 'SZOVEG', songs, ora, beallitas: { feladvanyok: ['lyrics'], dalszovegSorok: 2 },
    valtozas: (x) => { utolso = x; }, dalszoveg: (d) => (d.id === szovegesDal.id ? szoveg : null),
  });
  const a = asztal.jatekosFelvesz({ nev: 'Anna' });
  asztal.indit();
  const f = utolso.publikus.feladvany;
  ellenoriz(f.tipus === 'lyrics' && f.dalszoveg.length === 2 && f.valaszok.length === 4, 'dalszöveg-feladvány: két sor és négy dalcím');
  ellenoriz(utolso.titkos.dal.id === szovegesDal.id, 'a letöltött szövegű dal jött');
  ora.teker(PORGETES_MS);
  asztal.tipp(a, joTipp(asztal));
  ora.teker(MINDENKI_KESZ_MS);
  ellenoriz(utolso.publikus.eredmeny.jogok[a] === 'szin', 'a jó dalcím ikszelést ér');
  asztal.kovetkezo();
  ellenoriz(utolso.publikus.allapot === 'kor' && utolso.publikus.feladvany.tipus !== 'lyrics', 'ha nincs több letöltött szöveg, más feladvány jön');
}

console.log('Idő lejárta és felülbírálás');
{
  const { asztal, ora, allapot } = ujAsztal();
  const a = asztal.jatekosFelvesz({ nev: 'Anna' });
  const b = asztal.jatekosFelvesz({ nev: 'Bence' });
  asztal.indit();
  ora.teker(PORGETES_MS);
  asztal.tipp(a, rosszTipp(asztal));
  ora.teker(30000);
  let p = allapot().publikus;
  ellenoriz(p.allapot === 'eredmeny' && !p.eredmeny.jogok[a], 'rossz válasz: lejárt az idő, nincs ikszelés');
  ellenoriz(p.eredmeny.tippek.find((t) => t.jatekosId === b).kuldott === false, 'aki nem válaszolt, annál „nem küldött” szerepel');

  asztal.felulbiral(a, true);
  p = allapot().publikus;
  ellenoriz(p.eredmeny.jogok[a] === 'szin', 'a szobavezető elfogadja: Anna ikszelhet');
  const anna = asztal.jatekos(a);
  const mezo = mezoSzinnel(anna, p.szin);
  asztal.jelol(a, mezo);
  asztal.felulbiral(a, false);
  ellenoriz(anna.jelolt[mezo] === 0 && !allapot().publikus.eredmeny.jogok[a], 'visszavonva: az X is lekerül');
}

console.log('Bingó');
{
  const { asztal, ora, allapot } = ujAsztal();
  const a = asztal.jatekosFelvesz({ nev: 'Anna' });
  const b = asztal.jatekosFelvesz({ nev: 'Bence' });
  asztal.indit();
  const anna = asztal.jatekos(a);
  const bence = asztal.jatekos(b);
  // Anna első sorából négy már ki van ikszelve.
  [0, 1, 2, 3].forEach((i) => { anna.jelolt[i] = 1; });
  [0, 1, 2, 3].forEach((i) => { bence.jelolt[i] = 1; });
  ora.teker(PORGETES_MS);
  asztal.p.szin = B.JOKER;
  asztal.tipp(a, joTipp(asztal));
  asztal.tipp(b, rosszTipp(asztal));
  ora.teker(MINDENKI_KESZ_MS);
  asztal.jelol(a, 4);
  let p = allapot().publikus;
  ellenoriz(p.allapot === 'vege' && p.nyertesek.length === 1 && p.nyertesek[0] === a, 'Anna kirakta a sort: BINGÓ, ő nyert');

  asztal.ujra();
  p = allapot().publikus;
  ellenoriz(p.allapot === 'lobby' && p.jatekosok.every((j) => j.kartya === null), 'új menet: vissza a váróba, a kártyák törölve');
}

console.log('Egyszerre két nyertes');
{
  const { asztal, ora, allapot } = ujAsztal({ joker: true });
  const a = asztal.jatekosFelvesz({ nev: 'Anna' });
  const b = asztal.jatekosFelvesz({ nev: 'Bence' });
  asztal.indit();
  const anna = asztal.jatekos(a);
  const bence = asztal.jatekos(b);
  [0, 1, 2, 3].forEach((i) => { anna.jelolt[i] = 1; bence.jelolt[i] = 1; });
  ora.teker(PORGETES_MS);
  asztal.p.szin = B.JOKER;                // a kerék fehéret dobott
  asztal.tipp(a, joTipp(asztal));
  asztal.tipp(b, joTipp(asztal));
  ora.teker(MINDENKI_KESZ_MS);
  asztal.jelol(a, 4);
  ellenoriz(allapot().publikus.allapot === 'eredmeny', 'az első bingó után még megvárjuk a másik jogosultat');
  asztal.jelol(b, 4);
  const p = allapot().publikus;
  ellenoriz(p.allapot === 'vege' && p.nyertesek.length === 2, 'mindketten kirakták: két nyertes');
}

console.log('Dal kihagyása, szobavezető nézőként');
{
  const { asztal, ora, allapot } = ujAsztal({ vezetoJatszik: false });
  asztal.jatekosFelvesz({ nev: 'Vezető', host: true, nezo: true });
  const a = asztal.jatekosFelvesz({ nev: 'Anna' });
  asztal.indit();
  ora.teker(PORGETES_MS);
  const elotte = allapot();
  asztal.dalKihagy();
  const utana = allapot();
  ellenoriz(utana.publikus.kor === elotte.publikus.kor && utana.publikus.szin === elotte.publikus.szin, 'kihagyás: a kör és a szín marad');
  ellenoriz(utana.titkos.dal.id !== elotte.titkos.dal.id && utana.publikus.fazis === 'szol', 'kihagyás: másik dal, újrapörgetés nélkül');
  ellenoriz(asztal.jatekos(utana.publikus.jatekosok[0].id).kartya === null, 'a csak levezető szobavezetőnek nincs kártyája');
  asztal.tipp(a, joTipp(asztal));
  ora.teker(MINDENKI_KESZ_MS);
  ellenoriz(allapot().publikus.allapot === 'eredmeny', 'a „mindenki beküldte” a nézőt nem várja meg');
}

console.log('Újratöltés után folytatás');
{
  const { asztal, ora, allapot } = ujAsztal();
  asztal.jatekosFelvesz({ nev: 'Anna' });
  asztal.indit();
  ora.teker(PORGETES_MS + 10000);
  const mentett = allapot();
  ora.teker(4000);   // a szobavezető 4 mp alatt töltötte újra az oldalt
  const uj = new Asztal({ kod: 'TESZT', songs, ora, valtozas: () => {} });
  let kiirt = null;
  uj.valtozas = (x) => { kiirt = x; };
  uj.visszaallit(mentett.publikus, mentett.titkos, {});
  ellenoriz(kiirt.publikus.fazis === 'szol' && kiirt.publikus.hatralevoMs === 16000, 'a futó kör a helyes hátralévő idővel folytatódik (16 mp)');
  ora.teker(16000);
  ellenoriz(kiirt.publikus.allapot === 'eredmeny', 'és az idő végén kiértékel');
}

console.log('Körkorlát és más nyerési mód');
{
  const { asztal, ora, allapot } = ujAsztal({ maxKor: 2, nyeres: 'sarkok' });
  const a = asztal.jatekosFelvesz({ nev: 'Anna' });
  const b = asztal.jatekosFelvesz({ nev: 'Bence' });
  asztal.indit();
  const anna = asztal.jatekos(a);
  [0, 1, 2, 3].forEach((i) => { anna.jelolt[i] = 1; });   // majdnem kész sor – sarkok módban nem nyer
  ora.teker(PORGETES_MS);
  asztal.p.szin = B.JOKER;
  asztal.tipp(a, joTipp(asztal));
  asztal.tipp(b, rosszTipp(asztal));
  ora.teker(MINDENKI_KESZ_MS);
  asztal.jelol(a, 4);
  ellenoriz(allapot().publikus.allapot === 'eredmeny', 'sarkok módban a kirakott sor nem nyer');
  asztal.jatekos(b).jelolt[24] = 1;
  asztal.kovetkezo();
  ora.teker(PORGETES_MS + 30000);
  asztal.kovetkezo();
  const p = allapot().publikus;
  ellenoriz(p.allapot === 'vege' && /2 kör/.test(p.uzenet), 'a 2. kör után vége: letelt a körök száma');
  ellenoriz(p.nyertesek.length === 1 && p.nyertesek[0] === a, 'a legtöbb sarokkal rendelkező nyer (Anna: 2, Bence: 1)');
}

console.log(hibak ? `\n${hibak} HIBA` : '\nMinden rendben.');
process.exit(hibak ? 1 : 0);
