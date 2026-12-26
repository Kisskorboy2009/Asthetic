// Celzott teszt a pontozasra: "ha tobben jot mondanak, a gyorsasag szamit".
// Itt kozvetlenul a jatekmotort hasznaljuk (nem HTTP-n at), igy ismerjuk a helyes
// valasz indexet, es szandekosan JO valaszt tudunk adni kulonbozo idozitessel.

const kahoot = require('../kahoot-server.js');

let hibak = [];
function ellenoriz(felt, uzenet) {
  if (felt) console.log('  OK   ' + uzenet);
  else { console.log('  HIBA ' + uzenet); hibak.push(uzenet); }
}

function var_(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function main() {
  console.log('Pontozas-teszt\n');

  const { szoba, jatekosId: host } = kahoot.szobaLetrehoz('Host', {
    korokSzama: 5, valaszIdoMp: 10, tipusok: ['year'], alappont: 1000,
  });
  const gabi = kahoot.szobaCsatlakozas(szoba.kod, 'Gabi').jatekosId;
  const laci = kahoot.szobaCsatlakozas(szoba.kod, 'Laci').jatekosId;
  const zoli = kahoot.szobaCsatlakozas(szoba.kod, 'Zoli').jatekosId;

  kahoot.jatekIndit(szoba);
  const helyes = szoba.aktualisKerdes.correctIndex;
  const rossz = (helyes + 1) % 4;
  console.log('  (helyes valasz indexe: ' + helyes + ')');

  // Gabi azonnal jol valaszol
  kahoot.valaszAd(szoba, gabi, helyes);
  await var_(700);
  // Laci kesobb, de szinten jol
  kahoot.valaszAd(szoba, laci, helyes);
  await var_(200);
  // Zoli rosszul
  kahoot.valaszAd(szoba, zoli, rossz);

  kahoot.korKiertekel(szoba);

  const er = szoba.korEredmeny;
  const g = er.find((r) => r.nev === 'Gabi');
  const l = er.find((r) => r.nev === 'Laci');
  const z = er.find((r) => r.nev === 'Zoli');

  console.log(`  Gabi: ${g.szerzett} pont (${g.idoMs} ms), Laci: ${l.szerzett} pont (${l.idoMs} ms), Zoli: ${z.szerzett} pont`);

  ellenoriz(g.jo && l.jo, 'mindketten jol valaszoltak');
  ellenoriz(!z.jo && z.szerzett === 0, 'a rossz valaszert 0 pont jar');
  ellenoriz(g.szerzett > l.szerzett, `a gyorsabb tobb pontot kapott (${g.szerzett} > ${l.szerzett})`);
  ellenoriz(g.szerzett <= 1000, 'a pont nem lepi tul az alappontot');
  ellenoriz(l.szerzett >= 100, 'meg a lassabb jo valasz is legalabb a tizedet eri');
  ellenoriz(kahoot.korKiertekel && er.every((r) => r.valaszolt ? Number.isInteger(r.sorrend) : r.sorrend === null), 'mindenki megkapta, hanyadikkent valaszolt');
  ellenoriz(g.sorrend === 1 && l.sorrend === 2 && z.sorrend === 3, `a valaszolasi sorrend jo (${g.sorrend}, ${l.sorrend}, ${z.sorrend})`);
  ellenoriz(er[0].nev === 'Gabi', 'a kor eredmenyeben a gyorsabb van elol');

  // Osszpont halmozodik-e?
  const gabiOssz1 = szoba.jatekosok.get(gabi).pont;
  kahoot.kovetkezoKor(szoba);
  const helyes2 = szoba.aktualisKerdes.correctIndex;
  kahoot.valaszAd(szoba, gabi, helyes2);
  kahoot.korKiertekel(szoba);
  ellenoriz(szoba.jatekosok.get(gabi).pont > gabiOssz1, 'a pontok korokon at halmozodnak');

  // Sorozat-bonusz: a masodik egymas utani talalattol jar, rossz valasz nullazza
  {
    const m = require('../js/jatekmotor.js');
    ellenoriz(m.sorozatPont(1, 1000) === 0 && m.sorozatPont(2, 1000) === 50, 'az elso talalatert nincs bonusz, a masodikert 5% jar');
    ellenoriz(m.sorozatPont(6, 1000) === 250 && m.sorozatPont(20, 1000) === 250, 'a sorozat-bonusz legfeljebb 25%');
    let jatekosok = [{ id: 'a', nev: 'A' }, { id: 'b', nev: 'B' }].map(m.nullaz);
    const kor = (va, bonusz) => m.korKiertekel(jatekosok, { a: { valasz: va, mikorMs: 1000 }, b: { valasz: 1, mikorMs: 1000 } }, 1, 10000, 1000, 'klasszikus', bonusz);
    const sorA = (e) => (Array.isArray(e) ? e : e.eredmeny).find((r) => r.id === 'a');
    let e1; let e2; let e3; let e4;
    try {
      e1 = sorA(kor(1, true)); e2 = sorA(kor(1, true)); e3 = sorA(kor(0, true)); e4 = sorA(kor(1, true));
    } catch (e) { ellenoriz(false, 'korKiertekel hivhato: ' + e.message); }
    ellenoriz(e1.bonusz === 0 && e2.bonusz === 50 && e2.szerzett === e1.szerzett + 50, 'a masodik talalat 50 ponttal tobbet er');
    ellenoriz(e3.szerzett === 0 && e3.sorozat === 0 && e4.bonusz === 0, 'a rossz valasz megszakitja a sorozatot');
    const nelkul = sorA(kor(1, false));
    ellenoriz(nelkul.sorozat === 2 && nelkul.bonusz === 0, 'kikapcsolt bonusznal csak szamol, pontot nem ad');
    const vege = m.vegeredmeny(jatekosok);
    ellenoriz(vege[0].id === 'b' && vege[0].legSorozat === 5 && vege[0].joDb === 5 && vege[0].atlagMs === 1000, 'a vegeredmeny a dijak szamait is adja');
    ellenoriz(jatekosok.map(m.nullaz).every((j) => !j.pont && !j.sorozat && !j.legSorozat && !j.joDb), 'uj jateknal minden szamlalo nullazodik');
  }

  // Idotullepes: aki nem valaszol, ne kapjon pontot
  kahoot.kovetkezoKor(szoba);
  kahoot.korKiertekel(szoba);
  const senkiSem = szoba.korEredmeny.every((r) => r.szerzett === 0);
  ellenoriz(senkiSem, 'ha senki nem valaszol, senki nem kap pontot');

  console.log('\n================================');
  if (hibak.length === 0) console.log('MINDEN TESZT ATMENT.');
  else { console.log('HIBAK:'); hibak.forEach((h) => console.log(' - ' + h)); process.exitCode = 1; }

  process.exit(process.exitCode || 0);
}

main();
