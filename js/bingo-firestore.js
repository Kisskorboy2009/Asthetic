// Rubik-Bingó online (Firestore)
//
// A játékot a szobavezető készüléke vezeti (js/bingo-asztal.js), ez a fájl
// csak összeköti a többiekkel:
//
//   bingo/{kod}                   nyilvános állapot – csak a szobavezető írja
//   bingo/{kod}/titkos/host       a dal adatai – csak a szobavezető olvassa
//   bingo/{kod}/jelentkezok/{uid} belépési kérés / kilépés
//   bingo/{kod}/lepesek/{uid}     egy játékos lépései: válasz, ikszelés
//
// A lépéseket a játékos a saját dokumentumába írja, mindegyiket egyedi
// azonosítóval. A szobavezető mindet egyszer dolgozza fel, és a játékost a
// dokumentum azonosítójából (a bejelentkezett felhasználóból) ismeri fel –
// más nevében tehát nem lehet lépni.
//
// A jogosultsági szabályok a firestore.rules-ban vannak.

(function () {
  'use strict';

  const B = () => window.AstheticBingo;
  const GYUJTEMENY = 'bingo';
  const KOD_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  let db = null;
  let uid = null;
  let songs = null;

  async function init() {
    if (db) return;
    await window.AstheticFiok.kesz();
    const fb = window.ASTHETIC.firebaseIndit();
    // Google-fiók nélkül névtelenül lépünk be, ahogy a Kvízcsatában.
    const u = fb.auth().currentUser || (await fb.auth().signInAnonymously()).user;
    db = fb.firestore();
    try {
      db.settings({ experimentalAutoDetectLongPolling: true, merge: true });
    } catch { /* ha már el is indult a kapcsolat, marad az alapértelmezés */ }
    uid = u.uid;
  }

  async function dalokBetolt() {
    if (songs) return songs;
    if (window.AstheticDalok) { songs = await window.AstheticDalok.betolt(); return songs; }
    const valasz = await fetch('adatbazis/songs.json');
    if (!valasz.ok) throw new Error('A dalok adatbázisa nem érhető el.');
    songs = await valasz.json();
    return songs;
  }

  // Dalszöveg-feladványhoz a szövegeket előre letöltjük, mert a játékvezetés
  // (js/bingo-asztal.js) szinkron: kör elején már készen kell lenniük.
  const szovegTar = new Map();   // dal id → szöveg (vagy null, ha nincs)
  let szovegFut = false;
  const dalszoveg = (dal) => szovegTar.get(dal.id) || null;

  async function szovegElotolt(beallitas, hasznalt = [], tartalek = 4) {
    const b = B().tisztitBeallitas(beallitas);
    if (!b.feladvanyok.includes('lyrics') || szovegFut || !window.AstheticDalszoveg) return;
    szovegFut = true;
    try {
      const dalok = await dalokBetolt();
      const kizart = new Set(hasznalt);
      const jeloltek = B().szobaDalai(dalok, b).filter((d) => d.lrclib && !kizart.has(d.id));
      const kesz = () => jeloltek.filter((d) => szovegTar.get(d.id)).length;
      const varo = B().kever(jeloltek.filter((d) => !szovegTar.has(d.id)));
      for (const dal of varo) {
        if (kesz() >= tartalek) break;
        szovegTar.set(dal.id, await window.AstheticDalszoveg.letolt(dal.lrclib));
      }
    } catch { /* a dalszöveg nélkül is megy a játék, csak más feladvány jön */ } finally { szovegFut = false; }
  }

  const most = () => window.firebase.firestore.FieldValue.serverTimestamp();
  const szobaHiv = (kod) => db.collection(GYUJTEMENY).doc(kod);
  const ujKod = () => Array.from({ length: 4 }, () => KOD_ABC[B().veletlenEgesz(KOD_ABC.length)]).join('');
  const ujAzon = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

  // a szobavezető oldala

  let vezetes = null;

  /**
   * Az asztal állapotát írja ki. Egyszerre mindig csak egy írás fut; ha közben
   * újabb állapot jön, az előzőt kihagyjuk – mindig a legfrissebb kerül ki.
   */
  function iro(kod) {
    let varakozo = null;
    let fut = false;
    let utolsoTitkos = null;

    async function kiir() {
      if (fut) return;
      fut = true;
      try {
        while (varakozo) {
          const { publikus, titkos } = varakozo;
          varakozo = null;
          const koteg = db.batch();
          koteg.set(szobaHiv(kod), { ...publikus, frissitve: most() });
          const titkosSzoveg = JSON.stringify(titkos);
          if (titkosSzoveg !== utolsoTitkos) {
            koteg.set(szobaHiv(kod).collection('titkos').doc('host'), titkos);
            utolsoTitkos = titkosSzoveg;
          }
          try { await koteg.commit(); } catch (e) {
            // Hálózati hiba: a következő változás úgyis újra kiírja az egészet.
            utolsoTitkos = null;
            console.warn('Bingó: nem sikerült kiírni az állapotot', e);
          }
        }
      } finally { fut = false; }
    }

    return (allapot) => { varakozo = allapot; kiir(); };
  }

  function vezetesIndit(kod, asztal) {
    vezetesLeallit();
    const sajat = { kod, asztal, leiratkozok: [], feldolgozott: new Set() };
    vezetes = sajat;

    sajat.leiratkozok.push(szobaHiv(kod).collection('jelentkezok').onSnapshot((pillanat) => {
      if (vezetes !== sajat) return;
      pillanat.docChanges().forEach((v) => {
        if (v.type === 'removed') return;
        const adat = v.doc.data() || {};
        const jelentkezo = v.doc.id;
        try {
          if (adat.kilep) asztal.jatekosTorol(jelentkezo);
          else asztal.jatekosFelvesz({ uid: jelentkezo, nev: adat.nev, kep: adat.kep });
        } catch (e) {
          console.warn('Bingó: jelentkezés elutasítva', e.message);
        }
        v.doc.ref.delete().catch(() => {});
      });
    }, () => {}));

    sajat.leiratkozok.push(szobaHiv(kod).collection('lepesek').onSnapshot((pillanat) => {
      if (vezetes !== sajat) return;
      pillanat.docChanges().forEach((v) => {
        if (v.type === 'removed') return;
        lepesFeldolgoz(sajat, v.doc.id, v.doc.data() || {});
      });
    }, () => {}));
  }

  function lepesFeldolgoz(sajat, jatekosUid, adat) {
    const { asztal, feldolgozott } = sajat;
    const j = asztal.p.jatekosok.find((x) => x.uid === jatekosUid);
    if (!j) return;
    const kor = asztal.p.kor;
    const uj = (lepes) => lepes && lepes.kor === kor && lepes.azon && !feldolgozott.has(lepes.azon);

    if (uj(adat.tipp)) {
      feldolgozott.add(adat.tipp.azon);
      asztal.tipp(j.id, adat.tipp);
    }
    if (uj(adat.jeloles)) {
      feldolgozott.add(adat.jeloles.azon);
      asztal.jelol(j.id, adat.jeloles.mezo);
    }
  }

  function vezetesLeallit() {
    if (!vezetes) return;
    vezetes.leiratkozok.forEach((f) => { try { f(); } catch { /* mindegy */ } });
    vezetes.asztal.leallit();
    vezetes = null;
  }

  async function szobaLetrehoz(nev, beallitasNyers, kep = null) {
    await init();
    const dalok = await dalokBetolt();
    const beallitas = B().tisztitBeallitas({ ...beallitasNyers, mod: 'online' });

    for (let probalkozas = 0; probalkozas < 8; probalkozas++) {
      const kod = ujKod();
      const foglalt = await szobaHiv(kod).get().then((d) => d.exists, () => false);
      if (foglalt) continue;

      const asztal = new window.AstheticBingoAsztal.Asztal({
        kod, hostUid: uid, beallitas, songs: dalok, valtozas: () => {}, dalszoveg,
      });
      const jatekosId = asztal.jatekosFelvesz({ uid, nev, kep, host: true, nezo: !beallitas.vezetoJatszik });
      // Az első kiírás létrehozza a szobát – utána kapcsoljuk be a folyamatos írást.
      const kezdo = { publikus: JSON.parse(JSON.stringify({ ...asztal.p, iroMs: Date.now() })) };
      await szobaHiv(kod).set({ ...kezdo.publikus, letrejott: most(), frissitve: most() });
      asztal.valtozas = iro(kod);
      vezetesIndit(kod, asztal);
      return { kod, jatekosId, asztal };
    }
    throw new Error('Nem sikerült szabad szobakódot találni, próbáld újra.');
  }

  /** Újratöltés után a szobavezető innen folytatja a vezetést. */
  async function vezetesFolytat(kod) {
    await init();
    if (vezetes && vezetes.kod === kod) return vezetes.asztal;
    const [szoba, titkos, lepesek, dalok] = await Promise.all([
      szobaHiv(kod).get(),
      szobaHiv(kod).collection('titkos').doc('host').get(),
      szobaHiv(kod).collection('lepesek').get(),
      dalokBetolt(),
    ]);
    if (!szoba.exists) throw new Error('A szoba megszűnt.');
    const publikus = szoba.data();
    if (publikus.hostUid !== uid) throw new Error('Ezt a szobát nem te vezeted.');
    delete publikus.frissitve;
    delete publikus.letrejott;

    const asztal = new window.AstheticBingoAsztal.Asztal({ kod, hostUid: uid, songs: dalok, valtozas: iro(kod), dalszoveg });
    const tippek = {};
    const feldolgozott = new Set();
    lepesek.forEach((d) => {
      const adat = d.data() || {};
      const j = (publikus.jatekosok || []).find((x) => x.uid === d.id);
      for (const lepes of [adat.tipp, adat.jeloles]) if (lepes && lepes.azon) feldolgozott.add(lepes.azon);
      if (j && adat.tipp && adat.tipp.kor === publikus.kor && Number.isInteger(adat.tipp.valasz)) {
        tippek[j.id] = { valasz: adat.tipp.valasz, mikorMs: adat.tipp.mikorMs || 0 };
      }
    });
    asztal.visszaallit(publikus, titkos.exists ? titkos.data() : null, tippek);
    vezetesIndit(kod, asztal);
    vezetes.feldolgozott = feldolgozott;
    return asztal;
  }

  // a játékosok oldala

  async function csatlakozas(kodNyers, nev, kep = null) {
    await init();
    const kod = String(kodNyers || '').trim().toUpperCase();
    const pillanat = await szobaHiv(kod).get();
    if (!pillanat.exists) throw new Error('Nincs ilyen szoba.');
    const szoba = pillanat.data();
    if (szoba.allapot === 'vege') throw new Error('Ez a játék már véget ért.');

    const meglevo = (szoba.jatekosok || []).find((j) => j.uid === uid);
    if (meglevo) return { kod, jatekosId: meglevo.id };

    const hiv = szobaHiv(kod).collection('jelentkezok').doc(uid);
    await hiv.delete().catch(() => {});
    await hiv.set({ nev: B().tisztitNev(nev), kep: B().tisztitKep(kep), mikor: most() });

    const jatekosId = await new Promise((kesz, hiba) => {
      let vege = false;
      const idozito = setTimeout(() => {
        if (vege) return;
        vege = true;
        leiratkoz();
        hiba(new Error('A szobavezető nem válaszol. Nyitva van nála az alkalmazás?'));
      }, 15000);
      const leiratkoz = szobaHiv(kod).onSnapshot((d) => {
        const en = d.exists && (d.data().jatekosok || []).find((j) => j.uid === uid);
        if (vege || !en) return;
        vege = true;
        clearTimeout(idozito);
        leiratkoz();
        kesz(en.id);
      }, () => {});
    });
    return { kod, jatekosId };
  }

  /**
   * A szoba állapotát figyeli. A szobavezető a titkos adatot is megkapja; ez
   * külön figyelőn jön, ezért csak akkor érvényes, ha ugyanahhoz a körhöz tartozik.
   */
  function figyel(kod, jatekosId, visszahivas, hibaVisszahivas) {
    let szoba = null;
    let titkos = null;
    let sajatLepes = null;
    let bentVoltam = false;
    const leiratkozok = [];

    const frissit = () => {
      if (!szoba) return;
      const t = titkos && titkos.kor === szoba.kor ? titkos : null;
      visszahivas({ p: szoba, titkos: t, sajatLepes, jatekosId });
    };

    leiratkozok.push(szobaHiv(kod).onSnapshot((d) => {
      if (!d.exists) {
        if (d.metadata && d.metadata.fromCache) return;
        hibaVisszahivas(new Error('A szoba megszűnt.'));
        return;
      }
      szoba = d.data();
      const bent = (szoba.jatekosok || []).some((j) => j.id === jatekosId);
      if (bent) bentVoltam = true;
      else if (bentVoltam) { hibaVisszahivas(new Error('Kikerültél a szobából.')); return; }
      frissit();
    }, hibaVisszahivas));

    leiratkozok.push(szobaHiv(kod).collection('lepesek').doc(uid).onSnapshot((d) => {
      sajatLepes = d.exists ? d.data() : null;
      frissit();
    }, () => {}));

    leiratkozok.push(szobaHiv(kod).collection('titkos').doc('host').onSnapshot((d) => {
      titkos = d.exists ? d.data() : null;
      frissit();
    }, () => { /* játékosként ez tiltott – így is kell lennie */ }));

    return () => leiratkozok.forEach((f) => { try { f(); } catch { /* mindegy */ } });
  }

  async function lep(kod, jatekosId, mezo, adat) {
    await szobaHiv(kod).collection('lepesek').doc(uid).set({
      jatekosId,
      [mezo]: { ...adat, azon: ujAzon(), mikor: most() },
    }, { merge: true });
  }

  const tipp = (kod, jatekosId, kor, { valasz }) => lep(kod, jatekosId, 'tipp', { kor, valasz: Math.round(Number(valasz)) });
  const jelol = (kod, jatekosId, kor, mezo) => lep(kod, jatekosId, 'jeloles', { kor, mezo: Number(mezo) });

  async function kilep(kod) {
    try {
      const hiv = szobaHiv(kod);
      const d = await hiv.get();
      if (!d.exists) return;
      if (d.data().hostUid === uid) {
        vezetesLeallit();
        for (const gyujtemeny of ['lepesek', 'jelentkezok', 'titkos']) {
          const docs = await hiv.collection(gyujtemeny).get().catch(() => null);
          if (!docs || docs.empty) continue;
          const koteg = db.batch();
          docs.forEach((x) => koteg.delete(x.ref));
          await koteg.commit().catch(() => {});
        }
        await hiv.delete();
        return;
      }
      await hiv.collection('lepesek').doc(uid).delete().catch(() => {});
      await hiv.collection('jelentkezok').doc(uid).delete().catch(() => {});
      await hiv.collection('jelentkezok').doc(uid).set({ kilep: true, mikor: most() });
    } catch { /* kilépéskor már mindegy */ }
  }

  window.AstheticBingoOnline = {
    init,
    dalokBetolt,
    szobaLetrehoz,
    vezetesFolytat,
    vezetesLeallit,
    csatlakozas,
    figyel,
    tipp,
    jelol,
    dalszoveg,
    szovegElotolt,
    kilep,
    get vezetettAsztal() { return vezetes ? vezetes.asztal : null; },
    get uid() { return uid; },
  };
})();
