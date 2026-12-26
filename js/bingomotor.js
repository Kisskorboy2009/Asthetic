// Rubik-Bingó – a játék szabályai.
//
// Tiszta függvények (se hálózat, se időzítő), böngészőben és Node-ban is
// fut; az adatbazis/test_bingo.js teszteli.
//
// A kártya 5×5 mező, minden szín pontosan ötször. A kerék minden körben
// kidob egy színt, és jön egy feladvány – ugyanúgy, mint a Kvízcsatában:
// előadó vagy cím négy válaszból, évszám csúszkával, vagy dalszöveg. Aki jól
// válaszol, ilyen színű mezőt ikszelhet.

(function (globalis, keszit) {
  if (typeof module !== 'undefined' && module.exports) module.exports = keszit();
  else globalis.AstheticBingo = keszit();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SZINEK = [
    { kulcs: 'piros', nev: 'piros', hex: '#C62828' },
    { kulcs: 'kek', nev: 'kék', hex: '#1565C0' },
    { kulcs: 'zold', nev: 'zöld', hex: '#2E7D32' },
    { kulcs: 'sarga', nev: 'sárga', hex: '#F2C318' },
    { kulcs: 'narancs', nev: 'narancs', hex: '#E8710A' },
  ];
  const JOKER = SZINEK.length; // a kerék fehér mezője
  const MERET = 5;

  /** A feladványok: ugyanazok, mint a Kvízcsatában. */
  const FELADVANYOK = ['artist', 'title', 'year', 'lyrics'];
  const FELADVANY_NEV = { artist: 'előadó', title: 'cím', year: 'évszám', lyrics: 'dalszöveg' };
  const KATEGORIAK = ['magyar', 'kulfoldi', 'mulatos', 'karacsonyi'];
  const KATEGORIA_NEV = { magyar: 'magyar', kulfoldi: 'külföldi', mulatos: 'mulatós', karacsonyi: 'karácsonyi' };
  const NYERES = ['vonal', 'ketVonal', 'sarkok', 'teli'];
  const SARKOK = [0, 4, 20, 24];
  const EV_MIN = 1900;
  const EV_MAX = 2100;

  const ALAP_BEALLITAS = {
    mod: 'online',              // online | helyi (egy telefon körbeadva)
    valaszIdoMp: 30,
    kezdesMp: 45,
    evTol: EV_MIN,
    evIg: EV_MAX,
    feladvanyok: ['artist', 'title', 'year'],
    kategoriak: KATEGORIAK.slice(),
    evTures: 2,                 // ennyi év eltérés még jónak számít
    dalszovegSorok: 2,          // dalszöveg-feladványnál ennyi sor látszik
    nyeres: 'vonal',            // vonal | ketVonal | sarkok | teli
    maxKor: 0,                  // 0 = amíg valaki nem nyer
    joker: false,
    mindenkiUtanTovabb: true,
    vezetoJatszik: true,
  };

  // véletlen

  function kripto() {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) return crypto;
    if (typeof require === 'function') return require('crypto').webcrypto;
    return null;
  }

  function veletlenEgesz(max) {
    const k = kripto();
    if (!k) return Math.floor(Math.random() * max);
    const hatar = Math.floor(0xffffffff / max) * max;
    const tomb = new Uint32Array(1);
    do { k.getRandomValues(tomb); } while (tomb[0] >= hatar);
    return tomb[0] % max;
  }

  function kever(tomb, rnd = veletlenEgesz) {
    for (let i = tomb.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [tomb[i], tomb[j]] = [tomb[j], tomb[i]];
    }
    return tomb;
  }

  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // beállítások

  function szamKorlat(ertek, min, max, alap) {
    const n = Number(ertek);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : alap;
  }

  // A korábbi (gépelős) szobák beállítását is értelmezzük.
  const REGI_MEZO = { eloado: 'artist', cim: 'title', ev: 'year' };
  const REGI_NYELV = { hu: ['magyar', 'mulatos'], kulfoldi: ['kulfoldi'] };

  function tisztitBeallitas(be) {
    be = { ...(be || {}) };
    const a = ALAP_BEALLITAS;
    if (!Array.isArray(be.feladvanyok) && Array.isArray(be.tippelheto)) {
      be.feladvanyok = be.tippelheto.map((m) => REGI_MEZO[m]).filter(Boolean);
    }
    if (!Array.isArray(be.kategoriak) && REGI_NYELV[be.nyelv]) be.kategoriak = REGI_NYELV[be.nyelv];

    let feladvanyok = Array.isArray(be.feladvanyok) ? FELADVANYOK.filter((m) => be.feladvanyok.includes(m)) : a.feladvanyok.slice();
    if (!feladvanyok.length) feladvanyok = a.feladvanyok.slice();
    let kategoriak = Array.isArray(be.kategoriak) ? KATEGORIAK.filter((k) => be.kategoriak.includes(k)) : a.kategoriak.slice();
    if (!kategoriak.length) kategoriak = a.kategoriak.slice();

    const b = {
      mod: be.mod === 'helyi' ? 'helyi' : 'online',
      valaszIdoMp: szamKorlat(be.valaszIdoMp, 10, 120, a.valaszIdoMp),
      kezdesMp: szamKorlat(be.kezdesMp, 0, 300, a.kezdesMp),
      evTol: szamKorlat(be.evTol, EV_MIN, EV_MAX, a.evTol),
      evIg: szamKorlat(be.evIg, EV_MIN, EV_MAX, a.evIg),
      feladvanyok,
      kategoriak,
      evTures: szamKorlat(be.evTures, 0, 10, a.evTures),
      dalszovegSorok: szamKorlat(be.dalszovegSorok, 1, 4, a.dalszovegSorok),
      nyeres: NYERES.includes(be.nyeres) ? be.nyeres : a.nyeres,
      maxKor: szamKorlat(be.maxKor, 0, 100, a.maxKor),
      joker: Boolean(be.joker),
      mindenkiUtanTovabb: be.mindenkiUtanTovabb === undefined ? a.mindenkiUtanTovabb : Boolean(be.mindenkiUtanTovabb),
      vezetoJatszik: be.vezetoJatszik === undefined ? a.vezetoJatszik : Boolean(be.vezetoJatszik),
    };
    if (b.evTol > b.evIg) [b.evTol, b.evIg] = [b.evIg, b.evTol];
    return b;
  }

  // dalok

  /** Ugyanaz a felosztás, mint a Kvízcsatában – a karácsonyi dalok külön. */
  function kategoria(dal) {
    if (dal.mufaj === 'Karácsonyi') return 'karacsonyi';
    if (dal.mufaj === 'Mulatós') return 'mulatos';
    return dal.nyelv === 'hu' ? 'magyar' : 'kulfoldi';
  }

  /** Belefér-e a dal a szoba beállításaiba (dalfajta és korszak). */
  function dalbanVan(dal, b) {
    if (!dal || !dal.videoId) return false;
    if (!b.kategoriak.includes(kategoria(dal))) return false;
    return Number.isFinite(dal.year) && dal.year >= b.evTol && dal.year <= b.evIg;
  }

  function szobaDalai(songs, beallitas) {
    const b = tisztitBeallitas(beallitas);
    return songs.filter((s) => dalbanVan(s, b));
  }

  /** Évszám-feladvány csak olyan dalhoz jöhet, aminek az éve számít. */
  const evesE = (dal) => Number.isFinite(dal.year) && kategoria(dal) !== 'karacsonyi';

  /** A csúszka határai: a szoba dalainak tényleges korszaka, kerek évtizedtől. */
  function evAblak(dalok, b) {
    const evek = dalok.filter(evesE).map((d) => d.year);
    if (!evek.length) return { min: b.evTol, max: Math.min(b.evIg, new Date().getFullYear()) };
    return {
      min: Math.max(b.evTol, Math.floor(Math.min(...evek) / 10) * 10),
      max: Math.min(b.evIg, Math.max(...evek)),
    };
  }

  // válaszok

  function evSzam(ertek) {
    const n = parseInt(String(ertek ?? '').replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n >= 1000 && n <= 2999 ? n : null;
  }

  /** Évszámnál egész év a csúszka tartományában, egyébként a négy válasz egyike. */
  function valaszErvenyes(tipus, valasz) {
    const n = Number(valasz);
    if (!Number.isInteger(n)) return false;
    return tipus === 'year' ? n >= EV_MIN && n <= EV_MAX : n >= 0 && n <= 3;
  }

  /**
   * @param tipus   a feladvány típusa
   * @param valasz  évszám, vagy a választott válasz sorszáma
   * @param helyes  a dal éve, vagy a helyes válasz sorszáma
   */
  function valaszJo(tipus, valasz, helyes, evTures = ALAP_BEALLITAS.evTures) {
    if (!valaszErvenyes(tipus, valasz)) return false;
    if (tipus === 'year') return Math.abs(Number(valasz) - Number(helyes)) <= evTures;
    return Number(valasz) === Number(helyes);
  }

  // kártya

  function kartyaKeszit(rnd) {
    const mezok = [];
    for (let szin = 0; szin < SZINEK.length; szin++) {
      for (let i = 0; i < MERET; i++) mezok.push(szin);
    }
    return kever(mezok, rnd);
  }

  const VONALAK = (() => {
    const v = [];
    for (let s = 0; s < MERET; s++) v.push([0, 1, 2, 3, 4].map((o) => s * MERET + o));
    for (let o = 0; o < MERET; o++) v.push([0, 1, 2, 3, 4].map((s) => s * MERET + o));
    v.push([0, 6, 12, 18, 24]);
    v.push([4, 8, 12, 16, 20]);
    return v;
  })();

  function teljesVonalak(jelolt) {
    return VONALAK.filter((vonal) => vonal.every((i) => jelolt[i]));
  }

  function bingoE(jelolt) {
    return teljesVonalak(jelolt).length > 0;
  }

  /** Kirakta-e a játékos a szobában beállított alakzatot. */
  function nyertE(jelolt, nyeres = 'vonal') {
    if (!jelolt) return false;
    if (nyeres === 'ketVonal') return teljesVonalak(jelolt).length >= 2;
    if (nyeres === 'sarkok') return SARKOK.every((i) => jelolt[i]);
    if (nyeres === 'teli') return jelolt.every(Boolean);
    return bingoE(jelolt);
  }

  /** A kiemelendő mezők a végén (a nyerő vonal, a sarkok vagy az egész kártya). */
  function nyeroMezok(jelolt, nyeres = 'vonal') {
    if (nyeres === 'sarkok') return SARKOK.filter((i) => jelolt[i]);
    if (nyeres === 'teli') return jelolt.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
    return [...new Set(teljesVonalak(jelolt).flat())];
  }

  /**
   * Mennyire járt közel a nyeréshez – ez dönt, ha a körök elfogynak.
   * Egy vonalnál a legjobb vonal X-ei, kettőnél a két legjobbé, sarkoknál a
   * megszerzett sarkok, teli kártyánál az összes X.
   */
  function haladas(jelolt, nyeres = 'vonal') {
    if (!jelolt) return 0;
    const vonalak = VONALAK.map((v) => v.filter((i) => jelolt[i]).length).sort((x, y) => y - x);
    if (nyeres === 'ketVonal') return vonalak[0] + vonalak[1];
    if (nyeres === 'sarkok') return SARKOK.filter((i) => jelolt[i]).length;
    if (nyeres === 'teli') return jelolt.filter(Boolean).length;
    return vonalak[0];
  }

  // Színjognál a kidobott színű mezők jelölhetők; ha abból már mind be van
  // ikszelve, bármelyik üres – a jog nem vész el.
  function jelolhetoMezok(kartya, jelolt, jog, szin) {
    const uresek = kartya.map((_, i) => i).filter((i) => !jelolt[i]);
    if (jog === 'joker' || szin === JOKER) return uresek;
    const szinesek = uresek.filter((i) => kartya[i] === szin);
    return szinesek.length ? szinesek : uresek;
  }

  /** Ha valaki nem választ időben, a gép ikszel helyette: ami a legtöbbet ér. */
  function legjobbMezo(kartya, jelolt, jog, szin, nyeres = 'vonal') {
    const jeloltek = jelolhetoMezok(kartya, jelolt, jog, szin);
    if (nyeres === 'sarkok') {
      const sarok = jeloltek.find((i) => SARKOK.includes(i));
      if (sarok !== undefined) return sarok;
    }
    let legjobb = null;
    let legjobbPont = -1;
    for (const i of jeloltek) {
      let pont = 0;
      for (const vonal of VONALAK) {
        if (!vonal.includes(i)) continue;
        const megvan = vonal.filter((m) => jelolt[m]).length;
        pont += (megvan + 1) * (megvan + 1);
      }
      if (pont > legjobbPont) { legjobbPont = pont; legjobb = i; }
    }
    return legjobb;
  }

  function szinSorsol(beallitas, rnd = veletlenEgesz) {
    return rnd(SZINEK.length + (beallitas && beallitas.joker ? 1 : 0));
  }

  function tisztitNev(nev) {
    return String(nev || '').trim().replace(/\s+/g, ' ').slice(0, 20) || 'Névtelen';
  }

  /** Csak a Google saját képszerveréről fogadunk el profilképet. */
  function tisztitKep(url) {
    try {
      const u = new URL(String(url || ''));
      return u.protocol === 'https:' && /(^|\.)googleusercontent\.com$/.test(u.hostname) ? u.href.slice(0, 500) : null;
    } catch { return null; }
  }

  return {
    SZINEK,
    JOKER,
    MERET,
    FELADVANYOK,
    FELADVANY_NEV,
    KATEGORIAK,
    KATEGORIA_NEV,
    NYERES,
    SARKOK,
    VONALAK,
    EV_MIN,
    EV_MAX,
    ALAP_BEALLITAS,
    veletlenEgesz,
    kever,
    hashSeed,
    tisztitBeallitas,
    kategoria,
    dalbanVan,
    szobaDalai,
    evesE,
    evAblak,
    evSzam,
    valaszErvenyes,
    valaszJo,
    kartyaKeszit,
    teljesVonalak,
    bingoE,
    nyertE,
    nyeroMezok,
    haladas,
    jelolhetoMezok,
    legjobbMezo,
    szinSorsol,
    tisztitNev,
    tisztitKep,
  };
});
