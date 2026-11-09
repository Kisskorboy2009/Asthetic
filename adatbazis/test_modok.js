// Az új játékmódok a helyi kiszolgálós úton (kahoot-server.js).
// A dalszöveg-módhoz internet kell: a szöveget az LRCLIB-ről tölti le.
// A szöveget nem írjuk ki, csak a szerkezetet ellenőrizzük.

const kahoot = require('../kahoot-server.js');

let hibak = 0;
function ok(felt, szoveg) {
  console.log((felt ? '  OK   ' : '  HIBA ') + szoveg);
  if (!felt) hibak++;
}

async function main() {
  console.log('\n1) Dalszöveg-mód');
  {
    const { szoba, jatekosId: host } = kahoot.szobaLetrehoz('Host', { jatekmod: 'dalszoveg', korokSzama: 3, dalszovegSorok: 2, mindenkiHallja: true });
    const anna = kahoot.szobaCsatlakozas(szoba.kod, 'Anna').jatekosId;
    kahoot.jatekIndit(szoba);
    for (let i = 0; i < 100 && szoba.allapot !== 'kerdes'; i++) await new Promise((k) => setTimeout(k, 100));
    ok(szoba.allapot === 'kerdes', 'a szöveg letöltése után elindult a kör');
    const k = szoba.aktualisKerdes;
    ok(k && Array.isArray(k.dalszoveg) && k.dalszoveg.length === 2, 'két sor látszik a szövegből');
    ok(k && k.options.length === 4 && k.dal.lrclib, 'négy válasz, a dalhoz van dalszöveg-azonosító');
    const nezet = kahoot.allapotNezet(szoba, anna);
    ok(nezet.kerdes.videoId === null, 'a kérdés alatt senkinél nem szól a dal (mindenkiHallja ellenére sem)');
    ok(kahoot.allapotNezet(szoba, host).kerdes.videoId === null, 'a szobavezetőnél sem');
    ok(nezet.kerdes.dalszoveg.length === 2 && nezet.kerdes.mod === 'dalszoveg', 'a játékos megkapja a sorokat');
    kahoot.valaszAd(szoba, anna, k.correctIndex);
    kahoot.korKiertekel(szoba);
    const e = kahoot.allapotNezet(szoba, anna).eredmeny;
    ok(e.dal.videoId && e.mod === 'dalszoveg', 'a megfejtésnél ott a dal (megszólalhat)');
    ok(e.korEredmeny.find((r) => r.nev === 'Anna').jo, 'a helyes válasz pontot ért');
    const h = kahoot.valaszAd(szoba, anna, 1);
    ok(h.hiba, 'kiértékelés után nem lehet válaszolni');
  }

  console.log('\n2) Időgép');
  {
    const { szoba } = kahoot.szobaLetrehoz('Host', { jatekmod: 'idogep', korokSzama: 2, evTol: 1980, evIg: 2010 });
    const bela = kahoot.szobaCsatlakozas(szoba.kod, 'Béla').jatekosId;
    const cili = kahoot.szobaCsatlakozas(szoba.kod, 'Cili').jatekosId;
    kahoot.jatekIndit(szoba);
    const k = szoba.aktualisKerdes;
    ok(k.type === 'idogep' && k.evMin === 1980 && k.evMax === 2010, 'időgép-kérdés a szoba tartományával');
    ok(kahoot.valaszAd(szoba, bela, 2).hiba, 'indexet nem fogad el évszám helyett');
    ok(!kahoot.valaszAd(szoba, bela, k.dal.year).hiba, 'évszámot elfogad');
    kahoot.valaszAd(szoba, cili, k.dal.year + 4);
    kahoot.korKiertekel(szoba);
    const er = szoba.korEredmeny;
    const b = er.find((r) => r.nev === 'Béla');
    const c = er.find((r) => r.nev === 'Cili');
    ok(b.elteres === 0 && b.jo && b.szerzett > 0, `a pontos év a legtöbbet éri (${b.szerzett})`);
    ok(c.elteres === 4 && !c.jo && c.szerzett > 0 && c.szerzett < b.szerzett, `4 év eltérés kevesebbet ér (${c.szerzett})`);
    ok(b.sorrend === 1 && c.sorrend === 2, 'a válaszolási sorrend megvan');
  }

  console.log('\n3) Kategória: csak mulatós');
  {
    const K = require('./question_engine.js');
    const { szoba } = kahoot.szobaLetrehoz('Host', { kategoriak: ['mulatos'], korokSzama: 15 });
    kahoot.jatekIndit(szoba);
    let mas = 0;
    for (let i = 0; i < 15 && szoba.allapot === 'kerdes'; i++) {
      if (K.kategoria(szoba.aktualisKerdes.dal) !== 'mulatos') mas++;
      kahoot.korKiertekel(szoba);
      kahoot.kovetkezoKor(szoba);
    }
    ok(mas === 0, `15 körből egyik sem volt más fajta (${mas})`);
  }

  console.log('\n================================');
  console.log(hibak ? hibak + ' HIBA' : 'MINDEN TESZT ATMENT.');
  process.exitCode = hibak ? 1 : 0;
}

main();
