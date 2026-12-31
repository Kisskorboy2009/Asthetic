// Kvízcsata Firestore-on, kiszolgáló nélkül
//
// A Firebase ingyenes csomagján nem futtatható saját kiszolgáló, ezért a
// játékvezetés a SZOBAVEZETŐ böngészőjében fut: ő választja a dalt, generálja a
// kérdést, méri a kört és értékel. A többiek csak olvassák a szoba állapotát, és
// beírják a saját válaszukat. (A szobavezetőnél amúgy is nála szól a zene, tehát
// neki eddig is nyitva kellett tartania az oldalt.)
//
// Adatszerkezet – a jogosultsági szabályok erre épülnek (firestore.rules):
//
//   szobak/{kod}                     nyilvános állapot; ÍRNI csak a szobavezető tud
//   szobak/{kod}/titkos/host         videoId + helyes válasz – CSAK a szobavezető olvashatja
//   szobak/{kod}/jelentkezok/{uid}   "be szeretnék lépni, a nevem X"
//   szobak/{kod}/valaszok/{uid}      egy játékos válasza – csak ő és a szobavezető
//
// Így a helyes válasz a kérdés alatt sehogy sem szedhető ki a böngészőből,
// ugyanúgy, ahogy a szerveres változatban.

(function () {
  'use strict';

  const BEALLITAS = {
    apiKey: 'AIzaSyBiBhnlOmE8Fyw5s_PxGVzTesqITWfZkSg',
    authDomain: 'asthetic-798d1.firebaseapp.com',
    projectId: 'asthetic-798d1',
    storageBucket: 'asthetic-798d1.firebasestorage.app',
    messagingSenderId: '494747985041',
    appId: '1:494747985041:web:b011d8790b5cd2511acb30',
  };

  const SZOBA_ELAVUL_PERC = 90;   // ennél régebben frissült szoba nem kerül a listába

  let db = null;
  let uid = null;
  let songs = null;
  let motor = null;

  // indulás

  async function init() {
    if (db) return;
    if (typeof firebase === 'undefined') throw new Error('A Firebase nem töltődött be.');

    if (window.ASTHETIC && window.ASTHETIC.firebaseIndit) window.ASTHETIC.firebaseIndit();
    else if (!firebase.apps.length) firebase.initializeApp(BEALLITAS);
    db = firebase.firestore();

    // A Firestore alapesetben streamelő kapcsolatot nyit. Az Android WebView-ban
    // ez gyakran nem jön létre, és a játék némán "offline" marad. Az automatikus
    // felismerés ilyenkor hosszú lekérdezésre vált. Böngészőben nincs hatása.
    try {
      db.settings({ experimentalAutoDetectLongPolling: true, merge: true });
    } catch { /* ha már el is indult a kapcsolat, marad az alapértelmezés */ }

    // Aki Google-fiókkal be van jelentkezve, azzal játszik; a névtelen belépés
    // kijelentkeztetné. Az első állapotjelzés a mentett bejelentkezést adja vissza.
    const meglevo = await new Promise((kesz) => {
      const leiratkoz = firebase.auth().onAuthStateChanged((felhasznalo) => { leiratkoz(); kesz(felhasznalo); });
    });
    uid = meglevo ? meglevo.uid : (await firebase.auth().signInAnonymously()).user.uid;

    motor = window.AstheticMotor;
    if (!motor) throw new Error('A játékmotor nem töltődött be.');
  }

  /** A daladatbázis csak a szobavezetőnek kell – ne töltsük le feleslegesen. */
  async function dalokBetolt() {
    if (songs) return songs;
    // Az admin oldalon szerkesztett lista (Firestore), tartaléknak a beépített.
    if (window.AstheticDalok) { songs = await window.AstheticDalok.betolt(); return songs; }
    const valasz = await fetch('adatbazis/songs.json');
    if (!valasz.ok) throw new Error('A dalok adatbázisa nem érhető el.');
    songs = await valasz.json();
    return songs;
  }

  const most = () => firebase.firestore.FieldValue.serverTimestamp();
  const szobaHiv = (kod) => db.collection('szobak').doc(kod);

  // szoba létrehozás / csatlakozás

  async function szobaLetrehoz(nev, beallitasNyers, kep = null) {
    await dalokBetolt();

    const beallitas = motor.tisztitBeallitas(beallitasNyers);
    const hostId = motor.ujAzonosito();

    // Ütközésre újrapróbálunk: a kód négy karakter, ritkán, de egyezhet.
    for (let probalkozas = 0; probalkozas < 8; probalkozas++) {
      const kod = motor.ujKod();
      const hiv = szobaHiv(kod);

      try {
        await db.runTransaction(async (tr) => {
          const meglevo = await tr.get(hiv);
          if (meglevo.exists) throw new Error('foglalt');

          tr.set(hiv, {
            kod,
            hostUid: uid,
            hostJatekosId: hostId,
            letrejott: most(),
            frissitve: most(),
            publikus: beallitas.publikus,
            beallitas,
            allapot: 'lobby',
            kor: 0,
            // Ha a szobavezeto csak levezeti a jatekot (pl. kivetiti), nezokent
            // kerul be: nem szamit a letszamba, nem kap pontot, nem valaszolhat.
            jatekosok: [{
              id: hostId, uid, nev: motor.tisztitNev(nev), kep: motor.tisztitKep(kep), pont: 0,
              host: true, nezo: !beallitas.vezetoJatszik,
              ...(beallitas.vezetoJatszik ? motor.ujJatekosAdat([], beallitas, false) : {}),
            }],
            kerdes: null,
            eredmeny: null,
            vegeredmeny: null,
            valaszoltakSzama: 0,
            hasznaltDalok: [],
            kizartDalok: [],
          });
        });

        return { kod, jatekosId: hostId };
      } catch (err) {
        if (String(err.message) !== 'foglalt') throw err;
      }
    }
    throw new Error('Nem sikerült szabad szobakódot találni, próbáld újra.');
  }

  async function csatlakozas(kodNyers, nev, kep = null) {
    const kod = String(kodNyers || '').trim().toUpperCase();
    const pillanat = await szobaHiv(kod).get();
    if (!pillanat.exists) throw new Error('Nincs ilyen szoba.');

    const szoba = pillanat.data();
    if (szoba.allapot === 'vege') throw new Error('Ez a játék már véget ért.');
    if ((szoba.jatekosok || []).length >= (szoba.beallitas.maxJatekos || 40)) throw new Error('A szoba megtelt.');

    // Ha ugyanezzel az eszközzel már bent vagyunk, ne lépjünk be kétszer.
    const meglevo = (szoba.jatekosok || []).find((j) => j.uid === uid);
    if (meglevo) return { kod, jatekosId: meglevo.id };

    // A szobavezető veszi fel a játékosokat – mi csak jelentkezünk. Ha egy
    // korábbi kilépésünk jelzése még ott van, előbb eltüntetjük: a meglévő
    // dokumentumot a szabályok szerint csak létrehozni lehet, felülírni nem.
    await szobaHiv(kod).collection('jelentkezok').doc(uid).delete().catch(() => {});
    await szobaHiv(kod).collection('jelentkezok').doc(uid).set({
      nev: motor.tisztitNev(nev),
      kep: motor.tisztitKep(kep),
      mikor: most(),
    });

    // Megvárjuk, amíg a szobavezető felvesz a listába.
    const jatekosId = await varakozasFelvetelre(kod);
    return { kod, jatekosId };
  }

  function varakozasFelvetelre(kod) {
    return new Promise((teljesit, elutasit) => {
      let kesz = false;
      const idozito = setTimeout(() => {
        if (kesz) return;
        kesz = true;
        leiratkoz();
        elutasit(new Error('A szobavezető nem válaszol. Nyitva van nála az oldal?'));
      }, 15000);

      const leiratkoz = szobaHiv(kod).onSnapshot((pillanat) => {
        if (kesz || !pillanat.exists) return;
        const en = (pillanat.data().jatekosok || []).find((j) => j.uid === uid);
        if (!en) return;
        kesz = true;
        clearTimeout(idozito);
        leiratkoz();
        teljesit(en.id);
      }, () => { /* a hibát az időzítő kezeli */ });
    });
  }

  // állapot figyelése

  /**
   * Ugyanolyan alakú állapotot ad vissza, mint a szerveres SSE – így a
   * megjelenítő kód (js/kahoot.js) változtatás nélkül működik mindkét úton.
   */
  function nezetKeszit(szoba, jatekosId, titkos, sajatValaszAdat) {
    // A saját válasz csak akkor számít, ha az aktuális körhöz tartozik: a
    // körváltáskor törölt régi válasz törlése később is megérkezhet, mint az
    // új kérdés – addig ne látszódjon kiválasztottnak a régi gomb.
    const sajatValasz = sajatValaszAdat
      && (sajatValaszAdat.kor === undefined || sajatValaszAdat.kor === szoba.kor)
      && szoba.allapot === 'kerdes'
      ? sajatValaszAdat.valasz
      : null;

    const jatekosok = motor.rangsorol(szoba.jatekosok || [], szoba.beallitas);
    const en = jatekosok.find((j) => j.id === jatekosId);
    const hostE = Boolean(en && en.host);

    const nezet = {
      kod: szoba.kod,
      allapot: szoba.allapot,
      kor: szoba.kor,
      korokSzama: szoba.beallitas.korokSzama,
      beallitas: szoba.beallitas,
      host: hostE,
      nezo: Boolean(en && en.nezo),
      jatekosId,
      jatekosok: jatekosok.map((j) => ({
        id: j.id, nev: j.nev, kep: j.kep || null, pont: j.pont, host: j.host, nezo: Boolean(j.nezo),
        csapat: j.csapat ?? null, eletek: j.eletek ?? null, kiesett: j.kiesett || null,
      })),
      csapatok: szoba.csapatok || motor.ujCsapatok(szoba.beallitas),
      valaszoltakSzama: szoba.valaszoltakSzama || 0,
      sajatValasz: sajatValasz === undefined ? null : sajatValasz,
    };

    // A titkos dokumentum (dal, helyes válasz) külön figyelőn érkezik, és a
    // körváltáskor a szoba frissítése gyakran előbb ér ide. Addig a titkos
    // adat még az előző köré – azt nem szabad használni, különben az előző
    // kör dala szólna. A kör nélküli (régi) titkos adatot elfogadjuk.
    if (titkos && titkos.kor !== undefined && titkos.kor !== szoba.kor) titkos = null;

    if (szoba.allapot === 'kerdes' && szoba.kerdes) {
      const k = szoba.kerdes;
      // A hátralévő időt nem a szobavezető órájából számoljuk (a készülékek
      // órája eltérhet): a teljes időt küldjük, és mindenki a kérdés
      // megérkezésétől számol. „Csak színek” módban a szöveg és a válaszok a
      // titkos dokumentumban vannak, azt csak a szobavezető olvassa.
      const csakSzinek = Boolean(k.csakSzinek) && !hostE;
      const mod = k.mod || szoba.beallitas.jatekmod || 'klasszikus';
      nezet.kerdes = {
        tipus: k.tipus,
        mod,
        csakSzinek,
        szoveg: csakSzinek ? null : (k.szoveg || (titkos && titkos.szoveg) || null),
        valaszok: csakSzinek ? null : (k.valaszok || (titkos && titkos.valaszok) || null),
        dalszoveg: csakSzinek ? null : (k.dalszoveg || (titkos && titkos.dalszoveg) || null),
        evMin: k.evMin || null,
        evMax: k.evMax || null,
        valaszNyitva: k.valaszNyitva !== false,
        hallgatasHatraMs: k.valaszNyitva === false ? (szoba.beallitas.elobbZeneMp || 0) * 1000 : 0,
        hatralevoMs: szoba.beallitas.valaszIdoMp * 1000,
        // A szobavezető a titkos dokumentumból kapja meg; a többiek csak akkor,
        // ha a szobában a játékosok készülékén is szólhat a dal. Dalszöveg-
        // módban a kérdés alatt senkinél nem szól – az elárulná a dalt.
        videoId: mod === 'dalszoveg' ? null : ((hostE && titkos ? titkos.videoId : null) || k.videoId || null),
        kezdesMp: szoba.beallitas.kezdesMp,
      };
    }

    if (szoba.allapot === 'eredmeny' && szoba.eredmeny) nezet.eredmeny = szoba.eredmeny;
    if (szoba.allapot === 'vege') nezet.vegeredmeny = szoba.vegeredmeny || [];

    return nezet;
  }

  function figyel(kod, jatekosId, visszahivas, hibaVisszahivas) {
    let titkos = null;
    let sajatValasz = null;
    let utolsoSzoba = null;
    let bentVoltam = false;
    let lezarva = false;

    const frissit = () => {
      if (utolsoSzoba) visszahivas(nezetKeszit(utolsoSzoba, jatekosId, titkos, sajatValasz));
    };

    const leiratkozok = [];

    leiratkozok.push(szobaHiv(kod).onSnapshot((pillanat) => {
      if (!pillanat.exists) {
        // A Firestore először a helyi gyorsítótárból válaszol, és az még
        // "nincs ilyen dokumentum"-ot mondhat, mielőtt a kiszolgáló felelne.
        // Csak a kiszolgálótól jövő hiányt hisszük el – különben a frissen
        // létrehozott szoba azonnal "megszűntnek" látszana.
        if (pillanat.metadata && pillanat.metadata.fromCache) return;
        hibaVisszahivas(new Error('A szoba megszűnt.'));
        return;
      }
      utolsoSzoba = pillanat.data();

      // Ha a listáról lekerültünk (kiléptünk egy másik ablakban, vagy a
      // szobavezető kivett), ne nézzük tovább egy idegen szoba állapotát.
      const bent = (utolsoSzoba.jatekosok || []).some((j) => j.id === jatekosId);
      if (bent) bentVoltam = true;
      else if (bentVoltam && !lezarva) {
        lezarva = true;
        hibaVisszahivas(new Error('Kikerültél a szobából.'));
        return;
      }
      frissit();
    }, hibaVisszahivas));

    // A saját válaszunkat magunk is olvashatjuk, hogy azonnal látszódjon a választás.
    leiratkozok.push(
      szobaHiv(kod).collection('valaszok').doc(uid).onSnapshot((pillanat) => {
        sajatValasz = pillanat.exists ? pillanat.data() : null;
        frissit();
      }, () => { /* nem baj, ha nem tudjuk olvasni */ }),
    );

    // A szobavezetőnek szüksége van a titkos adatokra (videoId, helyes válasz).
    leiratkozok.push(
      szobaHiv(kod).collection('titkos').doc('host').onSnapshot((pillanat) => {
        titkos = pillanat.exists ? pillanat.data() : null;
        frissit();
      }, () => { /* játékosként ez tiltott – így is kell lennie */ }),
    );

    return () => leiratkozok.forEach((f) => { try { f(); } catch { /* mindegy */ } });
  }

  // válaszadás

  async function valaszAd(kod, jatekosId, valaszIndex, kor, mod) {
    const idx = Number(valaszIndex);
    if (!motor.valaszErvenyes(idx, mod)) throw new Error('Érvénytelen válasz.');

    // A dokumentum a saját azonosítónk alatt van: így a szabály egyetlen
    // összehasonlítással eldöntheti, hogy a sajátunkat írjuk-e.
    await szobaHiv(kod).collection('valaszok').doc(uid).set({
      uid,
      jatekosId,
      valasz: idx,
      // Melyik körre szól – a szobavezető a más körhöz tartozó (késve
      // beérkezett) válaszokat nem veszi figyelembe.
      ...(Number.isInteger(kor) ? { kor } : {}),
      mikor: most(),
    });
  }

  /** Átülés egy másik csapatba: a szobavezető böngészője vezeti át a listán. */
  async function csapatValaszt(kod, csapat) {
    const doc = szobaHiv(kod).collection('jelentkezok').doc(uid);
    await doc.delete().catch(() => {});
    await doc.set({ csapat, mikor: most() });
  }

  async function kilep(kod) {
    try {
      const hiv = szobaHiv(kod);
      const pillanat = await hiv.get();
      if (!pillanat.exists) return;

      if (pillanat.data().hostUid === uid) {
        // A szobavezető kilépésével a játék véget ér – nincs, aki vezesse.
        // Az aldokumentumokat is töröljük, különben árván maradnának.
        for (const gyujtemeny of ['valaszok', 'jelentkezok', 'titkos']) {
          const docs = await hiv.collection(gyujtemeny).get().catch(() => null);
          if (!docs || docs.empty) continue;
          const koteg = db.batch();
          docs.forEach((d) => koteg.delete(d.ref));
          await koteg.commit().catch(() => {});
        }
        await hiv.delete();
        return;
      }

      await hiv.collection('valaszok').doc(uid).delete().catch(() => {});
      // Jelezzük a szobavezetőnek, hogy kiléptünk: ő vesz le a listáról (a
      // szobát csak ő írhatja). Ettől a "mindenki válaszolt" is helyesen számol.
      await hiv.collection('jelentkezok').doc(uid).delete().catch(() => {});
      await hiv.collection('jelentkezok').doc(uid).set({ kilep: true, mikor: most() });
    } catch { /* kilépéskor már mindegy */ }
  }

  // nyilvános szobák

  async function publikusSzobak() {
    const hatar = new Date(Date.now() - SZOBA_ELAVUL_PERC * 60 * 1000);
    const eredmeny = await db.collection('szobak')
      .where('publikus', '==', true)
      .where('allapot', '==', 'lobby')
      .limit(30)
      .get();

    const szobak = [];
    eredmeny.forEach((doc) => {
      const sz = doc.data();
      const frissitve = sz.frissitve && sz.frissitve.toDate ? sz.frissitve.toDate() : null;
      if (frissitve && frissitve < hatar) return;   // elhagyott szoba

      const host = (sz.jatekosok || []).find((j) => j.host);
      szobak.push({
        kod: sz.kod,
        jatekosok: (sz.jatekosok || []).length,
        korok: sz.beallitas.korokSzama,
        tipusok: sz.beallitas.tipusok,
        jatekmod: sz.beallitas.jatekmod || 'klasszikus',
        forma: sz.beallitas.forma || 'egyeni',
        hostNev: host ? host.nev : '',
      });
    });
    return { szobak };
  }

  window.AstheticFirestore = {
    init,
    dalokBetolt,
    szobaLetrehoz,
    csatlakozas,
    figyel,
    valaszAd,
    csapatValaszt,
    kilep,
    publikusSzobak,
    szobaHiv: (kod) => szobaHiv(kod),
    most,
    get uid() { return uid; },
    get db() { return db; },
    get songs() { return songs; },
  };
})();
