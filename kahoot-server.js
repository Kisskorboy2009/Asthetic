// Asthetic - Kahoot-mod szerveroldali jatekmotor
//
// Szobakezeles, korok, pontozas. Kulso csomag nelkul: a valos ideju frissiteseket
// SSE-vel (Server-Sent Events) toljuk ki a jatekosoknak, a muveleteket sima POST-tal.
//
// A helyes válasz indexe a kérdés alatt nem kerül ki a kliensekhez, csak a
// kiértékeléskor, különben a böngésző konzoljából kiolvasható lenne.

const fs = require('fs');
const path = require('path');
const motor = require('./js/jatekmotor.js');
const kerdesMotor = require('./adatbazis/question_engine.js');
const dalszoveg = require('./js/dalszoveg.js');

const songs = JSON.parse(fs.readFileSync(path.join(__dirname, 'adatbazis', 'songs.json'), 'utf8'));

// alapertelmezett szobabeallitasok

const ALAP_BEALLITAS = motor.ALAP_BEALLITAS;

const SZOBA_ELAVUL_MS = 4 * 60 * 60 * 1000; // 4 ora utan takaritunk

// segedfuggvenyek

const szobak = new Map();

function ujKod() {
  return motor.ujKod((kod) => szobak.has(kod));
}

function ujAzonosito() {
  return motor.ujAzonosito();
}

function tisztitBeallitas(be) {
  return motor.tisztitBeallitas(be);
}

// szoba letrehozas / csatlakozas

function szobaLetrehoz(hostNev, beallitas) {
  const kod = ujKod();
  const hostId = ujAzonosito();

  const szoba = {
    kod,
    hostId,
    letrejott: Date.now(),
    beallitas: tisztitBeallitas(beallitas),
    jatekosok: new Map(),
    allapot: 'lobby',        // lobby | kerdes | eredmeny | vege
    kor: 0,
    aktualisKerdes: null,
    kerdesIndult: 0,
    valaszok: new Map(),     // playerId -> { valasz, mikorMs }
    hasznaltDalok: new Set(),
    kizartDalok: new Set(),  // a szobavezeto altal kidobott dalok
    figyelok: new Set(),     // SSE kapcsolatok
    idozito: null,
  };

  // Ha a szobavezeto csak levezeti a jatekot (pl. kivetiti), nezokent kerul be:
  // nem szamit a letszamba, nem kap pontot, es nem is valaszolhat.
  szoba.jatekosok.set(hostId, {
    id: hostId,
    nev: tisztitNev(hostNev),
    pont: 0,
    host: true,
    nezo: !szoba.beallitas.vezetoJatszik,
    csatlakozott: Date.now(),
    ...(szoba.beallitas.vezetoJatszik ? motor.ujJatekosAdat([], szoba.beallitas, false) : {}),
  });
  szobak.set(kod, szoba);
  return { szoba, jatekosId: hostId };
}

function tisztitNev(nev) {
  return motor.tisztitNev(nev);
}

function szobaCsatlakozas(kod, nev) {
  const szoba = szobak.get(String(kod || '').toUpperCase());
  if (!szoba) return { hiba: 'Nincs ilyen szoba.' };
  if (szoba.allapot === 'vege') return { hiba: 'Ez a játék már véget ért.' };
  if (szoba.jatekosok.size >= szoba.beallitas.maxJatekos) return { hiba: 'A szoba megtelt.' };

  const id = ujAzonosito();
  szoba.jatekosok.set(id, { id, nev: tisztitNev(nev), pont: 0, host: false, csatlakozott: Date.now(),
    ...motor.ujJatekosAdat([...szoba.jatekosok.values()], szoba.beallitas, szoba.allapot !== 'lobby') });
  kikuld(szoba);
  return { szoba, jatekosId: id };
}

// jatekmenet

function jatekIndit(szoba) {
  if (szoba.allapot !== 'lobby') return { hiba: 'A játék már elindult.' };
  szoba.kor = 0;
  jatekosokBeallit(szoba, [...szoba.jatekosok.values()].map((j) => motor.nullaz(j, szoba.beallitas)));
  if (motor.csapatosE(szoba.beallitas)) {
    jatekosokBeallit(szoba, motor.csapatPotol([...szoba.jatekosok.values()], szoba.beallitas.csapatDb));
  }
  szoba.csapatok = motor.ujCsapatok(szoba.beallitas);
  kovetkezoKor(szoba);
  return {};
}

function jatekosokBeallit(szoba, lista) {
  for (const j of lista) szoba.jatekosok.set(j.id, j);
}

/** Átülés másik csapatba a váróban. */
function csapatValaszt(szoba, jatekosId, csapat) {
  const j = szoba.jatekosok.get(jatekosId);
  const cs = Number(csapat);
  if (szoba.allapot !== 'lobby' || !motor.csapatosE(szoba.beallitas)) return { hiba: 'Most nem lehet csapatot váltani.' };
  if (!j || j.nezo || !Number.isInteger(cs) || cs < 0 || cs >= szoba.beallitas.csapatDb) return { hiba: 'Nincs ilyen csapat.' };
  j.csapat = cs;
  kikuld(szoba);
  return {};
}

function csapatKever(szoba) {
  if (szoba.allapot !== 'lobby' || !motor.csapatosE(szoba.beallitas)) return { hiba: 'Most nem lehet csapatot váltani.' };
  jatekosokBeallit(szoba, motor.csapatKever([...szoba.jatekosok.values()], szoba.beallitas.csapatDb));
  kikuld(szoba);
  return {};
}

function valaszthatoDalok(szoba) {
  return motor.jatszhatoDalok(songs, szoba.beallitas)
    .filter((s) => !szoba.hasznaltDalok.has(s.id) && !szoba.kizartDalok.has(s.id));
}

/**
 * Új kör. Dalszöveg-módban előbb le kell tölteni a szöveget, ezért ott
 * ígéretet ad vissza; a többi módban szinkron fut.
 */
function kovetkezoKor(szoba) {
  // Csak a varobol (jatekIndit), a kor eredmenyebol vagy dalkidobasbol lehet
  // uj kort inditani - egy dupla kattintas ne ugorjon at egy futo kort.
  if (szoba.allapot === 'vege' || szoba.betolt) return;
  clearTimeout(szoba.idozito);
  szoba.valaszok.clear();

  if (motor.jatekVegeE(szoba.beallitas, [...szoba.jatekosok.values()], szoba.kor)) return jatekVege(szoba);
  if (valaszthatoDalok(szoba).length === 0) return jatekVege(szoba);

  if (szoba.beallitas.jatekmod === 'dalszoveg') {
    const kizart = new Set([...szoba.hasznaltDalok, ...szoba.kizartDalok]);
    szoba.betolt = true;
    return dalszoveg.elokeszit(motor, kerdesMotor, songs, szoba.beallitas, kizart)
      .catch(() => null)
      .then((elore) => {
        szoba.betolt = false;
        if (!szobak.has(szoba.kod) || szoba.allapot === 'vege') return;
        if (!elore) return jatekVege(szoba);
        korIndul(szoba, elore);
      });
  }
  return korIndul(szoba, null);
}

function korIndul(szoba, elore) {
  szoba.kor++;

  const kizart = new Set([...szoba.hasznaltDalok, ...szoba.kizartDalok]);
  const valasztas = motor.kovetkezoKerdes(songs, szoba.beallitas, szoba.kod, szoba.kor, kizart, elore);
  if (!valasztas) return jatekVege(szoba);

  szoba.hasznaltDalok.add(valasztas.dal.id);
  szoba.aktualisKerdes = { ...valasztas.kerdes, dal: valasztas.dal };
  szoba.allapot = 'kerdes';
  szoba.kerdesIndult = Date.now();

  // "Elobb a zene" mod: a megadott ideig csak szol a dal, a valaszok meg nem
  // lathatok. A valaszido CSAK ezutan indul, tehat a hallgatas nem eszi el.
  const hallgatasMs = (szoba.beallitas.elobbZeneMp || 0) * 1000;
  szoba.valaszNyitva = hallgatasMs === 0;
  szoba.valaszIndult = szoba.kerdesIndult + hallgatasMs;

  if (hallgatasMs > 0) {
    szoba.idozito = setTimeout(() => valaszokatNyit(szoba), hallgatasMs);
  } else {
    szoba.idozito = setTimeout(() => korKiertekel(szoba), szoba.beallitas.valaszIdoMp * 1000);
  }
  kikuld(szoba);
}

/** A hallgatasi szakasz vege: innentol lehet valaszolni, es indul a valaszido. */
function valaszokatNyit(szoba) {
  if (szoba.allapot !== 'kerdes') return;
  szoba.valaszNyitva = true;
  szoba.valaszIndult = Date.now();
  szoba.idozito = setTimeout(() => korKiertekel(szoba), szoba.beallitas.valaszIdoMp * 1000);
  kikuld(szoba);
}


function valaszAd(szoba, jatekosId, valaszIndex) {
  if (szoba.allapot !== 'kerdes') return { hiba: 'Most nem lehet válaszolni.' };
  if (!szoba.valaszNyitva) return { hiba: 'Előbb hallgasd meg a dalt!' };
  if (!szoba.jatekosok.has(jatekosId)) return { hiba: 'Nem vagy a szobában.' };
  if (szoba.jatekosok.get(jatekosId).nezo) return { hiba: 'Te vezeted a játékot, nem játszol.' };
  if (szoba.jatekosok.get(jatekosId).kiesett) return { hiba: 'Kiestél, most már csak nézed a végét.' };
  if (szoba.valaszok.has(jatekosId)) return { hiba: 'Már válaszoltál.' };

  const idx = Number(valaszIndex);
  if (!motor.valaszErvenyes(idx, szoba.beallitas.jatekmod)) return { hiba: 'Érvénytelen válasz.' };

  szoba.valaszok.set(jatekosId, { valasz: idx, mikorMs: Date.now() - szoba.valaszIndult });

  if (!mindenkiValaszoltE(szoba)) kikuld(szoba);
  return {};
}

/**
 * Ha mindenki valaszolt, ne varjunk feleslegesen az idozitore. A szoba
 * beallitasa szerint ez ki is kapcsolhato: olyankor mindig kitelik a teljes
 * valaszido, akkor is, ha mar mindenki dontott.
 * @returns igaz, ha elindult a gyors kiertekeles
 */
function mindenkiValaszoltE(szoba) {
  if (szoba.allapot !== 'kerdes' || !szoba.valaszNyitva) return false;
  const jatszokSzama = motor.valaszolok([...szoba.jatekosok.values()]).length;
  if (!szoba.beallitas.mindenkiUtanTovabb || jatszokSzama === 0 || szoba.valaszok.size < jatszokSzama) return false;
  clearTimeout(szoba.idozito);
  // rovid szunet, hogy latszodjon a "megvan" - az idozitot is eltaroljuk,
  // hogy egy kozben erkezo kilepes vagy kidobas le tudja allitani
  szoba.idozito = setTimeout(() => korKiertekel(szoba), 600);
  kikuld(szoba);
  return true;
}

function korKiertekel(szoba) {
  if (szoba.allapot !== 'kerdes') return;
  clearTimeout(szoba.idozito);

  // A pontozás a közös motorban van, hogy a Firestore-os játékban is
  // pontosan ugyanígy számoljunk.
  const valaszok = Object.fromEntries(szoba.valaszok);
  const k = szoba.aktualisKerdes;
  szoba.korEredmeny = motor.korKiertekel(
    [...szoba.jatekosok.values()],
    valaszok,
    szoba.beallitas.jatekmod === 'idogep' ? k.dal.year : k.correctIndex,
    szoba.beallitas.valaszIdoMp * 1000,
    szoba.beallitas.alappont,
    szoba.beallitas.jatekmod,
    szoba.beallitas.sorozatBonusz,
    szoba.beallitas.pontozas,
  );
  szoba.csapatok = motor.formaKiertekel(
    szoba.beallitas, [...szoba.jatekosok.values()], szoba.korEredmeny, szoba.csapatok, szoba.kor,
  );
  szoba.allapot = 'eredmeny';
  kikuld(szoba);
}

function jatekVege(szoba) {
  clearTimeout(szoba.idozito);
  szoba.allapot = 'vege';
  szoba.aktualisKerdes = null;
  kikuld(szoba);
}

/** A szobavezeto kidobja az aktualis dalt (pl. 45 mp utan sincs ertekelheto hang). */
function dalKidob(szoba) {
  if (!szoba.aktualisKerdes) return { hiba: 'Most nincs futó dal.' };
  szoba.kizartDalok.add(szoba.aktualisKerdes.dal.id);
  szoba.hasznaltDalok.add(szoba.aktualisKerdes.dal.id);
  szoba.kor--; // ez a kor nem szamit bele
  kovetkezoKor(szoba);
  return {};
}

function jatekosKilep(szoba, jatekosId) {
  const jatekos = szoba.jatekosok.get(jatekosId);
  szoba.jatekosok.delete(jatekosId);
  szoba.valaszok.delete(jatekosId);

  // A szobavezeto nelkul nincs, aki vezesse a jatekot: a szoba megszunik,
  // es minden nyitott kapcsolatot lezarunk (a kliensek ebbol tudjak meg).
  if (szoba.jatekosok.size === 0 || (jatekos && jatekos.host)) {
    szobaBezar(szoba);
    return;
  }
  // Ha o volt az utolso, akire vartunk, most mar mindenki valaszolt.
  if (!mindenkiValaszoltE(szoba)) kikuld(szoba);
}

function szobaBezar(szoba) {
  clearTimeout(szoba.idozito);
  szobak.delete(szoba.kod);
  for (const figyelo of szoba.figyelok) {
    try { figyelo.res.end(); } catch { /* mar zarva */ }
  }
  szoba.figyelok.clear();
}

/** Uj menet ugyanazzal a tarsasaggal: vissza a varoba, a pontok nullazva. */
function ujraJatszas(szoba) {
  if (szoba.allapot !== 'vege') return { hiba: 'A játék még nem ért véget.' };
  clearTimeout(szoba.idozito);
  szoba.allapot = 'lobby';
  szoba.kor = 0;
  szoba.aktualisKerdes = null;
  szoba.korEredmeny = null;
  szoba.valaszok.clear();
  szoba.csapatok = null;
  jatekosokBeallit(szoba, [...szoba.jatekosok.values()].map((j) => motor.nullaz(j)));
  // A hasznaltDalok megmarad: az uj menetben friss dalok jonnek.
  kikuld(szoba);
  return {};
}

// allapot kikuldese (SSE)

/**
 * A kliensnek kuldott allapot. A `jatekosId` alapjan szemelyre szabjuk:
 * a helyes valaszt csak az eredmeny-fazisban tesszuk bele.
 */
function allapotNezet(szoba, jatekosId) {
  const jatekos = szoba.jatekosok.get(jatekosId);
  const nezet = {
    kod: szoba.kod,
    allapot: szoba.allapot,
    kor: szoba.kor,
    korokSzama: szoba.beallitas.korokSzama,
    beallitas: szoba.beallitas,
    host: jatekos ? jatekos.host : false,
    nezo: jatekos ? Boolean(jatekos.nezo) : false,
    jatekosId,
    jatekosok: motor.rangsorol([...szoba.jatekosok.values()], szoba.beallitas).map((j) => ({
      id: j.id, nev: j.nev, pont: j.pont, host: j.host, nezo: Boolean(j.nezo),
      csapat: j.csapat ?? null, eletek: j.eletek ?? null, kiesett: j.kiesett || null,
    })),
    csapatok: szoba.csapatok || motor.ujCsapatok(szoba.beallitas),
    valaszoltakSzama: szoba.valaszok.size,
    sajatValasz: szoba.valaszok.has(jatekosId) ? szoba.valaszok.get(jatekosId).valasz : null,
  };

  if (szoba.allapot === 'kerdes' && szoba.aktualisKerdes) {
    const k = szoba.aktualisKerdes;
    // "Csak szinek" modban a kerdes szovege es a valaszok CSAK a szobavezetohoz
    // jutnak el - a tobbiek keszuleken meg a bongeszo konzoljabol sem olvashatok.
    const csakSzinek = szoba.beallitas.csakSzinek && !nezet.host;
    const mod = szoba.beallitas.jatekmod || 'klasszikus';
    nezet.kerdes = {
      tipus: k.type,
      mod,
      csakSzinek,
      szoveg: csakSzinek ? null : k.kerdes,
      valaszok: csakSzinek ? null : k.options,
      dalszoveg: csakSzinek ? null : (k.dalszoveg || null),
      evMin: k.evMin || null,
      evMax: k.evMax || null,
      valaszNyitva: Boolean(szoba.valaszNyitva),
      // Amig tart a hallgatas, ezt mutatjuk visszaszamlalasnak.
      hallgatasHatraMs: szoba.valaszNyitva ? 0 : Math.max(0, szoba.valaszIndult - Date.now()),
      hatralevoMs: szoba.valaszNyitva
        ? Math.max(0, szoba.beallitas.valaszIdoMp * 1000 - (Date.now() - szoba.valaszIndult))
        : szoba.beallitas.valaszIdoMp * 1000,
      // Alapbol csak a szobavezeto kapja meg a videoId-t - nala szol a zene.
      // Ha a szoba beallitasaban be van kapcsolva, mindenki megkapja, es minden
      // keszuleken szol. Ilyenkor a videoId elmeletileg kiolvashato a bongeszobol,
      // de a dal maga ugyis hallhato - a helyes valasz tovabbra sem kerul ki.
      videoId: mod !== 'dalszoveg' && (nezet.host || szoba.beallitas.mindenkiHallja) ? k.dal.videoId : null,
      kezdesMp: szoba.beallitas.kezdesMp,
    };
  }

  if (szoba.allapot === 'eredmeny' && szoba.aktualisKerdes) {
    const k = szoba.aktualisKerdes;
    nezet.eredmeny = {
      mod: szoba.beallitas.jatekmod || 'klasszikus',
      tipus: k.type,
      dalszoveg: k.dalszoveg || null,
      helyesIndex: k.correctIndex,
      helyesValasz: k.correctAnswer,
      valaszok: k.options,
      szoveg: k.kerdes,
      dal: {
        id: k.dal.id, eloado: k.dal.artist, cim: k.dal.title, ev: k.dal.year, videoId: k.dal.videoId,
        mufaj: k.dal.mufaj || null, nyelv: k.dal.nyelv || null, szereplok: k.dal.szereplok || null,
      },
      korEredmeny: szoba.korEredmeny || [],
      utolsoKor: motor.jatekVegeE(szoba.beallitas, [...szoba.jatekosok.values()], szoba.kor),
    };
  }

  if (szoba.allapot === 'vege') {
    nezet.vegeredmeny = motor.vegeredmeny([...szoba.jatekosok.values()], szoba.beallitas);
  }

  return nezet;
}

function kikuld(szoba) {
  for (const figyelo of szoba.figyelok) {
    try {
      const adat = JSON.stringify(allapotNezet(szoba, figyelo.jatekosId));
      figyelo.res.write(`data: ${adat}\n\n`);
    } catch {
      szoba.figyelok.delete(figyelo);
    }
  }
}

function figyeloHozzaad(szoba, jatekosId, res) {
  const figyelo = { jatekosId, res };
  szoba.figyelok.add(figyelo);
  try {
    res.write(`data: ${JSON.stringify(allapotNezet(szoba, jatekosId))}\n\n`);
  } catch { /* a kapcsolat mar bezarult */ }
  return () => szoba.figyelok.delete(figyelo);
}

// publikus szobalista + takaritas

function publikusSzobak() {
  return [...szobak.values()]
    .filter((sz) => sz.beallitas.publikus && sz.allapot === 'lobby')
    .map((sz) => ({
      kod: sz.kod,
      jatekosok: sz.jatekosok.size,
      korok: sz.beallitas.korokSzama,
      tipusok: sz.beallitas.tipusok,
      jatekmod: sz.beallitas.jatekmod || 'klasszikus',
      forma: sz.beallitas.forma,
      hostNev: [...sz.jatekosok.values()].find((j) => j.host)?.nev || '',
    }));
}

setInterval(() => {
  const most = Date.now();
  for (const sz of [...szobak.values()]) {
    if (most - sz.letrejott > SZOBA_ELAVUL_MS) szobaBezar(sz);
  }
}, 10 * 60 * 1000).unref();

module.exports = {
  songs,
  szobak,
  szobaLetrehoz,
  szobaCsatlakozas,
  jatekIndit,
  kovetkezoKor,
  valaszAd,
  korKiertekel,
  dalKidob,
  jatekosKilep,
  ujraJatszas,
  csapatValaszt,
  csapatKever,
  figyeloHozzaad,
  allapotNezet,
  publikusSzobak,
  ALAP_BEALLITAS,
};
