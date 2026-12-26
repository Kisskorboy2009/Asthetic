// A Kvízcsata közös játéklogikája
//
// Ez a fájl mindkét helyen fut:
//   • Node-ban  (kahoot-server.js, helyi hálózaton játszva)
//   • böngészőben (a szobavezetőnél, amikor Firestore-on megy a játék)
//
// Csak tiszta függvények vannak benne – se hálózat, se időzítő, se állapot.
// Így a pontozás és a kérdésválasztás garantáltan ugyanaz a két úton.

(function (globalis, keszit) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = keszit(require('../adatbazis/question_engine.js'));
  } else {
    globalis.AstheticMotor = keszit(globalis.AstheticKerdesek);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (kerdesMotor) {
  const { generateQuestion, pickType, makeRng, shuffle, kategoria } = kerdesMotor;

  const JATEKMODOK = ['klasszikus', 'dalszoveg', 'idogep'];
  // A karácsonyi dalok külön csoport: náluk az év nem számít, ezért évszám-
  // kérdés nem jön hozzájuk (a korszak-szűrés viszont rájuk is vonatkozik).
  const KATEGORIAK = ['magyar', 'kulfoldi', 'mulatos', 'karacsonyi'];

  const ALAP_BEALLITAS = {
    jatekmod: 'klasszikus',     // klasszikus | dalszoveg | idogep
    korokSzama: 10,             // hány dal legyen egy játékban
    valaszIdoMp: 30,            // ennyi ideig szól a dal / lehet válaszolni
    kezdesMp: 45,               // a dal hányadik másodperctől induljon
    tipusok: ['year', 'artist', 'title'],
    evMod: 'sav',               // évszám-kérdés: pontos év vagy 5 éves időszak
    kategoriak: KATEGORIAK.slice(),
    dalszovegSorok: 2,          // dalszöveg-mód: hány sor látszik
    publikus: false,
    mindenkiHallja: false,      // szólhat-e a dal a játékosok készülékén is
    mindenkiUtanTovabb: true,   // ha mindenki válaszolt, ugorjunk az eredményre
    csakSzinek: false,          // a kérdés csak a szobavezető képernyőjén látszik
    vezetoJatszik: true,        // a szobavezető játszik-e, vagy csak levezeti
    elobbZeneMp: 0,             // ennyi mp-ig csak szól a dal, aztán jönnek a válaszok
    alappont: 1000,             // helyes válaszért járó maximum
    sorozatBonusz: true,        // egymás utáni találatokért plusz pont jár
    autoTovabb: false,          // a szobavezetőnél magától indul a következő kör
    // Az alapérték szándékosan tágabb a valós adatbázisnál: így az évtartomány
    // nélkül létrehozott szobákban semmi nem szűkül.
    evTol: 1900,
    evIg: 2100,
  };

  const EV_MIN = 1900;
  const EV_MAX = 2100;

  const KOD_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  // 0/O és 1/I kihagyva

  /** Kriptográfiailag erős véletlen egész 0..max-1 között, Node-ban és böngészőben is. */
  function veletlenEgesz(max) {
    const kripto = typeof crypto !== 'undefined' && crypto.getRandomValues
      ? crypto
      : (typeof require === 'function' ? require('crypto').webcrypto : null);

    if (kripto && kripto.getRandomValues) {
      const hatar = Math.floor(0xffffffff / max) * max;
      const tomb = new Uint32Array(1);
      let ertek;
      do {
        kripto.getRandomValues(tomb);
        ertek = tomb[0];
      } while (ertek >= hatar);
      return ertek % max;
    }
    return Math.floor(Math.random() * max);
  }

  function ujKod(foglaltE) {
    let kod;
    do {
      kod = Array.from({ length: 4 }, () => KOD_ABC[veletlenEgesz(KOD_ABC.length)]).join('');
    } while (typeof foglaltE === 'function' && foglaltE(kod));
    return kod;
  }

  function ujAzonosito() {
    const tomb = new Uint8Array(9);
    const kripto = typeof crypto !== 'undefined' && crypto.getRandomValues
      ? crypto
      : (typeof require === 'function' ? require('crypto').webcrypto : null);
    if (kripto && kripto.getRandomValues) kripto.getRandomValues(tomb);
    else for (let i = 0; i < tomb.length; i++) tomb[i] = Math.floor(Math.random() * 256);

    let s = '';
    for (const b of tomb) s += String.fromCharCode(b);
    return btoaBiztos(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function btoaBiztos(s) {
    if (typeof btoa === 'function') return btoa(s);
    return Buffer.from(s, 'binary').toString('base64');
  }

  function tisztitNev(nev) {
    const n = String(nev || '').trim().replace(/\s+/g, ' ').slice(0, 20);
    return n || 'Névtelen';
  }

  /** Csak a Google saját képszerveréről fogadunk el profilképet. */
  function tisztitKep(url) {
    try {
      const u = new URL(String(url || ''));
      return u.protocol === 'https:' && /(^|\.)googleusercontent\.com$/.test(u.hostname) ? u.href.slice(0, 500) : null;
    } catch { return null; }
  }

  function tisztitBeallitas(be) {
    const b = Object.assign({}, ALAP_BEALLITAS, { tipusok: ALAP_BEALLITAS.tipusok.slice(), kategoriak: KATEGORIAK.slice() });
    be = be || {};

    if (JATEKMODOK.includes(be.jatekmod)) b.jatekmod = be.jatekmod;

    const korok = Number(be.korokSzama);
    if (Number.isFinite(korok)) b.korokSzama = Math.min(50, Math.max(1, Math.round(korok)));

    const ido = Number(be.valaszIdoMp);
    if (Number.isFinite(ido)) b.valaszIdoMp = Math.min(120, Math.max(5, Math.round(ido)));

    const kezdes = Number(be.kezdesMp);
    if (Number.isFinite(kezdes)) b.kezdesMp = Math.min(300, Math.max(0, Math.round(kezdes)));

    const alappont = Number(be.alappont);
    if (Number.isFinite(alappont)) b.alappont = Math.min(5000, Math.max(100, Math.round(alappont)));

    if (Array.isArray(be.tipusok)) {
      const engedett = be.tipusok.filter((t) => ['year', 'artist', 'title'].includes(t));
      if (engedett.length) b.tipusok = engedett;
    }
    if (be.evMod === 'pontos' || be.evMod === 'sav') b.evMod = be.evMod;

    if (Array.isArray(be.kategoriak)) {
      const k = KATEGORIAK.filter((x) => be.kategoriak.includes(x));
      if (k.length) b.kategoriak = k;
    }

    const sorok = Number(be.dalszovegSorok);
    if (Number.isFinite(sorok)) b.dalszovegSorok = Math.min(4, Math.max(1, Math.round(sorok)));

    b.publikus = Boolean(be.publikus);
    b.mindenkiHallja = Boolean(be.mindenkiHallja);
    // Ezek alapból BE vannak kapcsolva: csak a kifejezett hamis kapcsolja ki őket.
    b.mindenkiUtanTovabb = be.mindenkiUtanTovabb === undefined ? true : Boolean(be.mindenkiUtanTovabb);
    b.sorozatBonusz = be.sorozatBonusz === undefined ? true : Boolean(be.sorozatBonusz);
    b.autoTovabb = Boolean(be.autoTovabb);
    b.csakSzinek = Boolean(be.csakSzinek);
    b.vezetoJatszik = be.vezetoJatszik === undefined ? true : Boolean(be.vezetoJatszik);

    const elobb = Number(be.elobbZeneMp);
    b.elobbZeneMp = Number.isFinite(elobb) ? Math.min(60, Math.max(0, Math.round(elobb))) : 0;
    // A dalszöveg-módban a kérdés alatt nem szól a zene – nincs mit előbb hallgatni.
    if (b.jatekmod === 'dalszoveg') b.elobbZeneMp = 0;
    // Az Időgépben nincs négy szín, amit a kivetítőn kellene nézni.
    if (b.jatekmod === 'idogep') b.csakSzinek = false;

    // Évtartomány – a felcserélt végeket megfordítjuk.
    const tol = Number(be.evTol);
    const ig = Number(be.evIg);
    if (Number.isFinite(tol)) b.evTol = Math.min(EV_MAX, Math.max(EV_MIN, Math.round(tol)));
    if (Number.isFinite(ig)) b.evIg = Math.min(EV_MAX, Math.max(EV_MIN, Math.round(ig)));
    if (b.evTol > b.evIg) { const csere = b.evTol; b.evTol = b.evIg; b.evIg = csere; }

    return b;
  }

  const karacsonyiE = (dal) => kategoria(dal) === 'karacsonyi';

  function tartomanybanVan(dal, beallitas) {
    const tol = Number.isFinite(beallitas.evTol) ? beallitas.evTol : EV_MIN;
    const ig = Number.isFinite(beallitas.evIg) ? beallitas.evIg : EV_MAX;
    return Number.isFinite(dal.year) && dal.year >= tol && dal.year <= ig;
  }

  function kategoriabanVan(dal, beallitas) {
    const k = beallitas.kategoriak;
    if (!Array.isArray(k) || !k.length || k.length >= KATEGORIAK.length) return true;
    return k.includes(kategoria(dal));
  }

  /** A szoba beállításainak megfelelő dalok (évtartomány + kategória). */
  function szobaDalai(songs, beallitas) {
    return songs.filter((s) => tartomanybanVan(s, beallitas) && kategoriabanVan(s, beallitas));
  }

  /** Azok a dalok, amelyekből a szobában kérdés lehet. */
  function jatszhatoDalok(songs, beallitas) {
    const szurt = szobaDalai(songs, beallitas);
    return beallitas.jatekmod === 'dalszoveg' ? szurt.filter((s) => s.lrclib) : szurt;
  }

  /** Determinisztikus seed: ugyanaz a szoba + kör + dal mindig ugyanazt a kérdést adja. */
  function hashSeed(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  /** Dalszöveg-módban a jelöltek véletlen sorrendben – a hívó tölti le a szöveget. */
  function dalszovegJeloltek(songs, beallitas, kizartIdk) {
    const kizart = kizartIdk instanceof Set ? kizartIdk : new Set(kizartIdk || []);
    const lista = jatszhatoDalok(songs, beallitas).filter((s) => !kizart.has(s.id));
    return shuffle(lista, makeRng(veletlenEgesz(0x7fffffff) + 1));
  }

  /**
   * Kiválaszt egy dalt és kérdést a következő körhöz.
   * @param elore  dalszöveg-módban a már kiválasztott dal és a letöltött szöveg: { dal, szoveg }
   * @returns {{dal, kerdes}|null}  null, ha nincs több játszható dal
   */
  function kovetkezoKerdes(songs, beallitas, kod, korSorszam, kizartIdk, elore) {
    const kizart = kizartIdk instanceof Set ? kizartIdk : new Set(kizartIdk || []);
    const mod = beallitas.jatekmod || 'klasszikus';

    const szobabeli = szobaDalai(songs, beallitas);
    // Az elterelők is a szoba korszakából és kategóriáiból jöjjenek – különben
    // egy "csak a 80-as évek" szobában a kakukktojás elárulná a helyes választ.
    const elteritoKeszlet = szobabeli.length >= 20 ? szobabeli : songs;
    let evAblak = { min: beallitas.evTol, max: beallitas.evIg };
    if (mod === 'idogep' && szobabeli.some((s) => !karacsonyiE(s))) {
      // Az Időgép csúszkája a szoba dalainak tényleges korszakát fogja át
      // (kerek évtizedtől), nem az 1900–2100-as elméleti határt.
      const evek = szobabeli.filter((s) => !karacsonyiE(s)).map((s) => s.year);
      evAblak = {
        min: Math.max(beallitas.evTol, Math.floor(Math.min(...evek) / 10) * 10),
        max: Math.min(beallitas.evIg, Math.max(...evek)),
      };
    }

    let dal;
    if (mod === 'dalszoveg') {
      if (!elore || !elore.dal) return null;
      dal = elore.dal;
    } else {
      // Az Időgépben – és ha csak évszám-kérdés van bekapcsolva – csak olyan
      // dal jöhet, aminek az éve számít (karácsonyinál nem kérdezünk évet).
      const csakEv = mod === 'idogep' || (mod === 'klasszikus' && Array.isArray(beallitas.tipusok)
        && beallitas.tipusok.length > 0 && beallitas.tipusok.every((t) => t === 'year'));
      let jeloltek = szobabeli.filter((s) => !kizart.has(s.id) && !(csakEv && karacsonyiE(s)));
      if (jeloltek.length === 0 && mod !== 'idogep') jeloltek = szobabeli.filter((s) => !kizart.has(s.id));
      if (jeloltek.length === 0) return null;
      dal = jeloltek[veletlenEgesz(jeloltek.length)];
    }

    const seed = hashSeed(kod + ':' + korSorszam + ':' + dal.id);
    const opciok = { evMod: beallitas.evMod, szoveg: elore && elore.szoveg, darab: beallitas.dalszovegSorok };

    if (mod === 'dalszoveg' || mod === 'idogep') {
      let kerdes = generateQuestion(dal, elteritoKeszlet, mod, seed, evAblak, opciok);
      if (!kerdes && elteritoKeszlet !== songs) kerdes = generateQuestion(dal, songs, mod, seed, evAblak, opciok);
      return kerdes ? { dal, kerdes } : null;
    }

    const rng = makeRng(seed);
    // Karácsonyi dalra nem kérdezünk évszámot.
    let tipusok = beallitas.tipusok;
    if (karacsonyiE(dal)) {
      tipusok = tipusok.filter((t) => t !== 'year');
      if (!tipusok.length) tipusok = ['title', 'artist'];
    }
    const tipus = pickType(tipusok, rng);
    let kerdes = generateQuestion(dal, elteritoKeszlet, tipus, seed, evAblak, opciok);
    if (!kerdes) {
      for (const t of tipusok.concat(karacsonyiE(dal) ? ['title', 'artist'] : ['title', 'artist', 'year'])) {
        kerdes = generateQuestion(dal, elteritoKeszlet, t, seed, evAblak, opciok);
        if (kerdes) break;
      }
    }
    // Végső menedék: ha a szűk korszakból nem jött össze kérdés, a teljes
    // adatbázisból próbáljuk – jobb egy vegyes elterelőkkel álló kérdés, mint
    // egy kimaradó kör.
    if (!kerdes && elteritoKeszlet !== songs) {
      for (const t of karacsonyiE(dal) ? [tipus, 'title', 'artist'] : [tipus, 'title', 'artist', 'year']) {
        kerdes = generateQuestion(dal, songs, t, seed, evAblak, opciok);
        if (kerdes) break;
      }
    }
    if (!kerdes) return null;
    return { dal, kerdes };
  }

  /**
   * Pontozás: az azonnali helyes válasz teljes pontot ér, az idő végén a 10%-át.
   * (A régi képlet minden helyes válaszra legalább a felét adta – így a
   * gyorsaság alig számított.)
   */
  function pontSzamit(mikorMs, idoKeretMs, alappont) {
    const arany = Math.min(1, Math.max(0, mikorMs / idoKeretMs));
    return Math.round(alappont * (1 - 0.9 * arany));
  }

  /**
   * Időgép: a pontos év teljes pontot ér, minden év eltérés 10%-ot von le
   * (10 év felett nulla), és a gyorsaság legfeljebb 30%-ot számít.
   */
  function idogepPont(tipp, ev, mikorMs, idoKeretMs, alappont) {
    const elteres = Math.abs(Number(tipp) - Number(ev));
    if (!Number.isFinite(elteres)) return 0;
    const arany = Math.min(1, Math.max(0, mikorMs / idoKeretMs));
    return Math.round(alappont * Math.max(0, 1 - elteres / 10) * (1 - 0.3 * arany));
  }

  /**
   * Sorozat-bónusz: a második egymás utáni találattól 5% jár minden újabb
   * lépésért, legfeljebb 25% – érdemes kitartani, de a gyorsaság marad a fő.
   */
  function sorozatPont(sorozat, alappont) {
    return Math.round(alappont * 0.05 * Math.min(5, Math.max(0, sorozat - 1)));
  }

  /** Új játék kezdete: a pontok és a menet közbeni számlálók nullázva. */
  function nullaz(jatekos) {
    return { ...jatekos, pont: 0, sorozat: 0, legSorozat: 0, joDb: 0, joIdoMs: 0 };
  }

  /** A végeredmény-tábla, a díjakhoz szükséges számokkal együtt. */
  function vegeredmeny(jatekosok) {
    return jatszok(jatekosok)
      .map((j) => ({
        id: j.id, nev: j.nev, kep: j.kep || null, pont: j.pont || 0,
        joDb: j.joDb || 0,
        legSorozat: j.legSorozat || 0,
        atlagMs: j.joDb ? Math.round((j.joIdoMs || 0) / j.joDb) : null,
      }))
      .sort((a, b) => b.pont - a.pont);
  }

  /** A ténylegesen játszók – a csak levezető szobavezető nem számít. */
  function jatszok(jatekosok) {
    return (jatekosok || []).filter((j) => !j.nezo);
  }

  /**
   * Egy kör kiértékelése.
   * @param jatekosok  [{id, nev, pont}] – a pont helyben frissül
   * @param valaszok   { [jatekosId]: {valasz, mikorMs} }
   * @param helyes     a helyes válasz indexe (Időgépben a dal éve)
   * @param mod        a szoba játékmódja
   * @param sorozatBonusz  jár-e plusz pont az egymás utáni találatokért
   * @returns a kör eredménylistája pont, majd gyorsaság szerint rendezve
   */
  function korKiertekel(jatekosok, valaszok, helyes, idoKeretMs, alappont, mod, sorozatBonusz) {
    const korEredmeny = [];
    const idogep = mod === 'idogep';

    // Hányadikként válaszolt – a "3/9" kijelzéshez.
    const sorrend = new Map(
      Object.entries(valaszok || {})
        .sort((a, b) => a[1].mikorMs - b[1].mikorMs)
        .map(([id], i) => [id, i + 1]),
    );

    for (const j of jatszok(jatekosok)) {
      const v = valaszok[j.id];
      let jo = false;
      let szerzett = 0;
      let elteres = null;
      if (v && idogep) {
        elteres = Math.abs(Number(v.valasz) - Number(helyes));
        szerzett = idogepPont(v.valasz, helyes, v.mikorMs, idoKeretMs, alappont);
        jo = elteres <= 2;
      } else if (v) {
        jo = v.valasz === helyes;
        szerzett = jo ? pontSzamit(v.mikorMs, idoKeretMs, alappont) : 0;
      }

      // A sorozat akkor is számolódik, ha bónusz nem jár érte (a kijelzéshez).
      j.sorozat = jo ? (j.sorozat || 0) + 1 : 0;
      j.legSorozat = Math.max(j.legSorozat || 0, j.sorozat);
      if (jo) {
        j.joDb = (j.joDb || 0) + 1;
        j.joIdoMs = (j.joIdoMs || 0) + Math.min(idoKeretMs, Math.max(0, v.mikorMs));
      }
      const bonusz = jo && sorozatBonusz ? sorozatPont(j.sorozat, alappont) : 0;
      szerzett += bonusz;

      j.pont = (j.pont || 0) + szerzett;
      korEredmeny.push({
        id: j.id,
        nev: j.nev,
        valaszolt: Boolean(v),
        valasz: v ? v.valasz : null,
        jo,
        szerzett,
        bonusz,
        sorozat: j.sorozat,
        elteres,
        sorrend: v ? sorrend.get(j.id) || null : null,
        idoMs: v ? v.mikorMs : null,
        osszpont: j.pont,
      });
    }

    korEredmeny.sort((a, b) => b.szerzett - a.szerzett || (a.idoMs === null ? 1e9 : a.idoMs) - (b.idoMs === null ? 1e9 : b.idoMs));
    return korEredmeny;
  }

  /** Érvényes-e a beküldött válasz az adott módban. */
  function valaszErvenyes(valasz, mod) {
    const n = Number(valasz);
    if (!Number.isInteger(n)) return false;
    return mod === 'idogep' ? n >= EV_MIN && n <= EV_MAX : n >= 0 && n <= 3;
  }

  return {
    ALAP_BEALLITAS,
    JATEKMODOK,
    KATEGORIAK,
    EV_MIN,
    EV_MAX,
    tartomanybanVan,
    kategoriabanVan,
    szobaDalai,
    jatszhatoDalok,
    dalszovegJeloltek,
    jatszok,
    ujKod,
    ujAzonosito,
    tisztitNev,
    tisztitKep,
    tisztitBeallitas,
    hashSeed,
    kovetkezoKerdes,
    pontSzamit,
    idogepPont,
    sorozatPont,
    nullaz,
    vegeredmeny,
    korKiertekel,
    valaszErvenyes,
    veletlenEgesz,
    kategoria,
  };
});
