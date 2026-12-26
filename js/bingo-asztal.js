// Rubik-Bingó: a játékvezetés
//
// Egyetlen készüléken fut, az „asztalon”: helyi játéknál ez az egyetlen
// telefon, online játéknál a szobavezetőé. Minden döntés itt születik: a kerék
// színe, a dal és a feladvány, a válaszok értékelése, az ikszelés és a győzelem.
// Kifelé csak két dolgot ad: a nyilvános állapotot (ezt mindenki látja) és a
// titkos állapotot (a dal adatai és a helyes válasz – kör közben csak az asztal
// ismeri).
//
// A feladványok ugyanazok, mint a Kvízcsatában (adatbazis/question_engine.js):
// előadó vagy cím négy válaszból, évszám csúszkával, vagy dalszöveg. Gépelni
// nem kell, és nincs lecsapás.
//
// A tárolásról nem tud: helyi játéknál a képernyő közvetlenül rajzol belőle,
// online a js/bingo-firestore.js írja ki. Az időt és az időzítőt kívülről
// kapja, így Node-ban gyorsított órával is tesztelhető.

(function (globalis, keszit) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = keszit(require('./bingomotor.js'), require('../adatbazis/question_engine.js'));
  } else {
    globalis.AstheticBingoAsztal = keszit(globalis.AstheticBingo, globalis.AstheticKerdesek);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (B, K) {
  'use strict';

  const PORGETES_MS = 4200;
  const MINDENKI_KESZ_MS = 700;
  const JELOLES_MS = 25000;
  const MAX_JATEKOS = 12;

  const valosOra = {
    most: () => Date.now(),
    utemez: (fn, ms) => setTimeout(fn, ms),
    torol: (azon) => clearTimeout(azon),
  };

  const masol = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const EVES_KERDES = 'Melyik évben jelent meg ez a dal?';

  class Asztal {
    /**
     * @param opts.songs      a daladatbázis
     * @param opts.valtozas   ({ publikus, titkos }) => void – minden változás után
     * @param opts.ora        { most, utemez, torol } – alapból a valódi óra
     * @param opts.dalszoveg  (dal) => a már letöltött dalszöveg vagy null; a
     *                        dalszöveg-feladványhoz a hívó tölti le előre
     */
    constructor({ kod, hostUid = null, beallitas, songs, valtozas, ora = valosOra, azonosito, dalszoveg, kerdesMotor }) {
      this.songs = songs;
      this.valtozas = valtozas || (() => {});
      this.ora = ora;
      this.ujAzon = azonosito || (() => Math.random().toString(36).slice(2, 10));
      this.dalszoveg = dalszoveg || (() => null);
      this.K = kerdesMotor || K;
      this.idozito = null;
      this.vegIdo = null;
      this.tippek = {};

      this.p = {
        kod,
        hostUid,
        allapot: 'lobby',
        beallitas: B.tisztitBeallitas(beallitas),
        kor: 0,
        jatekosok: [],
        fazis: null,
        szin: null,
        feladvany: null,
        idoAzon: 0,
        hatralevoMs: null,
        teljesMs: null,
        bekuldtek: [],
        eredmeny: null,
        nyertesek: [],
        hasznaltDalok: [],
        uzenet: null,
      };
      this.t = { kor: 0, dal: null };
    }

    // kifelé

    kuld() {
      const most = this.ora.most();
      if (this.vegIdo !== null) this.p.hatralevoMs = Math.max(0, this.vegIdo - most);
      this.p.iroMs = most;
      this.valtozas({ publikus: masol(this.p), titkos: masol(this.t) });
    }

    idozit(ms, fn) {
      if (this.idozito !== null) this.ora.torol(this.idozito);
      this.idozito = null;
      this.vegIdo = null;
      if (ms === null) {
        if (this.p.hatralevoMs !== null) { this.p.hatralevoMs = null; this.p.idoAzon++; }
        return;
      }
      this.vegIdo = this.ora.most() + ms;
      this.p.teljesMs = ms;
      this.p.idoAzon++;
      this.idozito = this.ora.utemez(() => { this.idozito = null; fn(); }, ms);
    }

    leallit() {
      this.idozit(null);
    }

    jatszok() {
      return this.p.jatekosok.filter((j) => !j.nezo);
    }

    jatekos(id) {
      return this.p.jatekosok.find((j) => j.id === id) || null;
    }

    // játékosok

    jatekosFelvesz({ uid = null, nev, kep = null, host = false, nezo = false }) {
      if (uid) {
        const meglevo = this.p.jatekosok.find((j) => j.uid === uid);
        if (meglevo) return meglevo.id;
      }
      if (this.p.jatekosok.length >= MAX_JATEKOS) throw new Error('Az asztal megtelt.');
      if (this.p.allapot === 'vege') throw new Error('Ez a játék már véget ért.');

      const j = { id: this.ujAzon(), uid, nev: B.tisztitNev(nev), kep: B.tisztitKep(kep), host, nezo, kartya: null, jelolt: null };
      // Játék közben érkezőnek is jár kártya – a következő körtől játszik.
      if (!nezo && this.p.allapot !== 'lobby') this.kartyatOszt(j);
      this.p.jatekosok.push(j);
      this.kuld();
      return j.id;
    }

    jatekosTorol(uid) {
      const elotte = this.p.jatekosok.length;
      this.p.jatekosok = this.p.jatekosok.filter((j) => j.uid !== uid || j.host);
      if (this.p.jatekosok.length === elotte) return;
      if (this.p.allapot === 'kor' && this.p.fazis === 'szol') this.mindenkiKeszE();
      this.kuld();
    }

    kartyatOszt(j) {
      j.kartya = B.kartyaKeszit();
      j.jelolt = Array(25).fill(0);
    }

    // feladvány

    /**
     * A következő kör dala és feladványa. A bekapcsolt feladványtípusokat
     * véletlen sorrendben próbálja: a dalszöveghez csak olyan dal jöhet,
     * aminek a szövege már le van töltve, évszámhoz csak olyan, aminek az éve
     * számít (a karácsonyi dalnál nem).
     */
    feladvanyKeszit() {
      const b = this.p.beallitas;
      const szobaDalai = B.szobaDalai(this.songs, b);
      const kizart = new Set(this.p.hasznaltDalok);
      const jeloltek = szobaDalai.filter((d) => !kizart.has(d.id));
      if (!jeloltek.length) return null;
      // Az elterelők is a szoba dalaiból jöjjenek, ha van belőlük elég.
      const elterito = szobaDalai.length >= 20 ? szobaDalai : this.songs;

      const tipusok = B.kever(b.feladvanyok.slice());
      for (const tipus of [...tipusok, 'title', 'artist']) {
        const f = this.feladvanyTipussal(tipus, jeloltek, elterito, szobaDalai);
        if (f) return f;
      }
      return null;
    }

    feladvanyTipussal(tipus, jeloltek, elterito, szobaDalai) {
      const b = this.p.beallitas;
      const seed = (dal) => B.hashSeed(`${this.p.kod}:${this.p.kor}:${dal.id}:${tipus}`);

      if (tipus === 'lyrics') {
        const lista = B.kever(jeloltek.filter((d) => d.lrclib && this.dalszoveg(d)));
        for (const dal of lista.slice(0, 8)) {
          const opciok = { szoveg: this.dalszoveg(dal), darab: b.dalszovegSorok };
          const q = this.K.generateQuestion(dal, elterito, 'dalszoveg', seed(dal), null, opciok)
            || (elterito !== this.songs ? this.K.generateQuestion(dal, this.songs, 'dalszoveg', seed(dal), null, opciok) : null);
          if (q) {
            return {
              dal,
              feladvany: { tipus: 'lyrics', kerdes: q.kerdes, valaszok: q.options, dalszoveg: q.dalszoveg },
              helyes: q.correctIndex,
              helyesSzoveg: q.correctAnswer,
            };
          }
        }
        return null;
      }

      if (tipus === 'year') {
        const lista = jeloltek.filter(B.evesE);
        if (!lista.length) return null;
        const ablak = B.evAblak(szobaDalai, b);
        if (ablak.max - ablak.min < 2) return null;
        const dal = lista[B.veletlenEgesz(lista.length)];
        return {
          dal,
          feladvany: { tipus: 'year', kerdes: EVES_KERDES, evMin: ablak.min, evMax: ablak.max },
          helyes: dal.year,
          helyesSzoveg: String(dal.year),
        };
      }

      // előadó vagy cím, négy válaszból
      for (let proba = 0; proba < 6; proba++) {
        const dal = jeloltek[B.veletlenEgesz(jeloltek.length)];
        const q = this.K.generateQuestion(dal, elterito, tipus, seed(dal))
          || (elterito !== this.songs ? this.K.generateQuestion(dal, this.songs, tipus, seed(dal)) : null);
        if (!q) continue;
        // Filmzenénél az „előadó” maga a film – ott a motor címet kérdez.
        return {
          dal,
          feladvany: { tipus: q.type === 'artist' ? 'artist' : 'title', kerdes: q.kerdes, valaszok: q.options },
          helyes: q.correctIndex,
          helyesSzoveg: q.correctAnswer,
        };
      }
      return null;
    }

    // menet

    indit() {
      if (this.p.allapot !== 'lobby') throw new Error('A játék már elindult.');
      if (!this.jatszok().length) throw new Error('Legalább egy játékos kell.');
      this.jatszok().forEach((j) => this.kartyatOszt(j));
      this.p.kor = 0;
      this.p.nyertesek = [];
      this.ujKor();
    }

    /**
     * Új kör: pörög a kerék, aztán jön a feladvány és szól a dal. Kihagyásnál
     * (rossz videó) a kör száma és a szín marad, csak másik dal jön, és nincs
     * újabb pörgetés.
     */
    ujKor({ kihagyas = false } = {}) {
      if (!kihagyas) this.p.kor += 1;
      const uj = this.feladvanyKeszit();
      if (!uj) {
        if (!kihagyas) this.p.kor -= 1;
        this.vege('Elfogytak a dalok ezekkel a beállításokkal.');
        return;
      }
      const { dal } = uj;

      this.p.hasznaltDalok.push(dal.id);
      if (!kihagyas) this.p.szin = B.szinSorsol(this.p.beallitas);
      this.t = {
        kor: this.p.kor,
        dal: {
          id: dal.id,
          eloado: dal.artist,
          cim: dal.title,
          ev: dal.year,
          mufaj: dal.mufaj || null,
          nyelv: dal.nyelv || null,
          kategoria: B.kategoria(dal),
        },
        videoId: dal.videoId,
        kezdesMp: this.p.beallitas.kezdesMp,
        zeneAzon: this.p.kor + ':' + dal.id,
        helyes: uj.helyes,
        helyesSzoveg: uj.helyesSzoveg,
      };
      this.tippek = {};
      Object.assign(this.p, {
        allapot: 'kor',
        feladvany: uj.feladvany,
        bekuldtek: [],
        eredmeny: null,
        uzenet: null,
      });

      if (kihagyas) { this.szolIndit(); return; }
      this.p.fazis = 'porget';
      this.idozit(PORGETES_MS, () => this.szolIndit());
      this.kuld();
    }

    szolIndit() {
      this.p.fazis = 'szol';
      this.kezdetMs = this.ora.most();
      this.idozit(this.p.beallitas.valaszIdoMp * 1000, () => this.korVege());
      this.kuld();
    }

    dalKihagy() {
      if (this.p.allapot !== 'kor') return;
      this.ujKor({ kihagyas: true });
    }

    // válaszok

    /** Egy válasz körönként – ahogy a Kvízcsatában, utólag nem módosítható. */
    tipp(jatekosId, { valasz } = {}) {
      if (this.p.allapot !== 'kor' || this.p.fazis !== 'szol' || !this.p.feladvany) return false;
      const j = this.jatekos(jatekosId);
      if (!j || j.nezo || this.tippek[jatekosId]) return false;
      if (!B.valaszErvenyes(this.p.feladvany.tipus, valasz)) return false;

      this.tippek[jatekosId] = { valasz: Number(valasz), mikorMs: Math.max(0, this.ora.most() - (this.kezdetMs || this.ora.most())) };
      if (!this.p.bekuldtek.includes(jatekosId)) this.p.bekuldtek.push(jatekosId);
      this.mindenkiKeszE();
      this.kuld();
      return true;
    }

    mindenkiKeszE() {
      const jatszok = this.jatszok();
      if (!this.p.beallitas.mindenkiUtanTovabb || !jatszok.length) return;
      if (jatszok.every((j) => this.p.bekuldtek.includes(j.id))) {
        this.idozit(MINDENKI_KESZ_MS, () => this.korVege());
      }
    }

    // kiértékelés és ikszelés

    korVege() {
      if (this.p.allapot !== 'kor') return;
      const f = this.p.feladvany;
      const { helyes, helyesSzoveg } = this.t;

      const tippek = [];
      const jogok = {};
      for (const j of this.jatszok()) {
        const t = this.tippek[j.id] || null;
        const jo = Boolean(t) && B.valaszJo(f.tipus, t.valasz, helyes, this.p.beallitas.evTures);
        tippek.push({
          jatekosId: j.id,
          nev: j.nev,
          valasz: t ? t.valasz : null,
          valaszSzoveg: t ? (f.tipus === 'year' ? String(t.valasz) : (f.valaszok || [])[t.valasz] || '') : '',
          elteres: t && f.tipus === 'year' ? Math.abs(t.valasz - helyes) : null,
          jo,
          kuldott: Boolean(t),
          idoMs: t ? t.mikorMs : null,
        });
        if (jo) jogok[j.id] = 'szin';
      }

      this.p.allapot = 'eredmeny';
      this.p.fazis = null;
      this.p.eredmeny = {
        dal: { ...this.t.dal, videoId: this.t.videoId },
        feladvany: { ...f, helyes, helyesSzoveg },
        szin: this.p.szin,
        tippek,
        jogok,
        jelolesek: {},
      };
      if (Object.keys(jogok).length) this.idozit(JELOLES_MS, () => this.jelolesLezar());
      else this.idozit(null);
      this.kuld();
    }

    jogosultak() {
      const e = this.p.eredmeny;
      return e ? Object.keys(e.jogok) : [];
    }

    jelol(jatekosId, mezo) {
      const e = this.p.eredmeny;
      if (this.p.allapot !== 'eredmeny' || !e) return false;
      const jog = e.jogok[jatekosId];
      const j = this.jatekos(jatekosId);
      if (!jog || !j || e.jelolesek[jatekosId] !== undefined) return false;

      const mezoSzam = Number(mezo);
      if (!B.jelolhetoMezok(j.kartya, j.jelolt, jog, this.p.szin).includes(mezoSzam)) return false;

      j.jelolt[mezoSzam] = 1;
      e.jelolesek[jatekosId] = mezoSzam;
      if (this.jogosultak().every((id) => e.jelolesek[id] !== undefined)) {
        this.idozit(null);
        if (this.nyertesKeres()) return true;
      }
      this.kuld();
      return true;
    }

    /** Aki időben nem választott, annak a legjobb mezőt ikszeljük be. */
    jelolesLezar() {
      const e = this.p.eredmeny;
      if (this.p.allapot !== 'eredmeny' || !e) return;
      for (const id of this.jogosultak()) {
        if (e.jelolesek[id] !== undefined) continue;
        const j = this.jatekos(id);
        if (!j) continue;
        const mezo = B.legjobbMezo(j.kartya, j.jelolt, e.jogok[id], this.p.szin, this.p.beallitas.nyeres);
        if (mezo === null) continue;
        j.jelolt[mezo] = 1;
        e.jelolesek[id] = mezo;
        e.automatikus = [...(e.automatikus || []), id];
      }
      this.idozit(null);
      if (this.nyertesKeres()) return;
      this.kuld();
    }

    /**
     * A szobavezető felülbírálhatja a gép döntését – pl. ha egy dal adata
     * hibás volt. Ha a játékos már ikszelt, visszavesszük.
     */
    felulbiral(jatekosId, jo) {
      const e = this.p.eredmeny;
      if (this.p.allapot !== 'eredmeny' || !e) return false;
      const sor = e.tippek.find((t) => t.jatekosId === jatekosId);
      const j = this.jatekos(jatekosId);
      if (!sor || !j) return false;

      sor.jo = Boolean(jo);
      sor.felulbiralva = true;
      if (jo && !e.jogok[jatekosId]) {
        e.jogok[jatekosId] = 'szin';
        if (this.vegIdo === null) this.idozit(JELOLES_MS, () => this.jelolesLezar());
      }
      if (!jo && e.jogok[jatekosId]) {
        delete e.jogok[jatekosId];
        const mezo = e.jelolesek[jatekosId];
        if (mezo !== undefined) { j.jelolt[mezo] = 0; delete e.jelolesek[jatekosId]; }
        if (!this.jogosultak().some((id) => e.jelolesek[id] === undefined)) this.idozit(null);
      }
      this.kuld();
      return true;
    }

    kovetkezo() {
      if (this.p.allapot !== 'eredmeny') return;
      this.jelolesLezar();
      if (this.p.allapot !== 'eredmeny') return;
      const max = this.p.beallitas.maxKor;
      if (max && this.p.kor >= max) { this.korlatVege(); return; }
      this.ujKor();
    }

    /** Elfogytak a körök: az nyer, aki a legközelebb járt (holtversenyben többen). */
    korlatVege() {
      const nyeres = this.p.beallitas.nyeres;
      const allas = this.jatszok().map((j) => ({ id: j.id, h: B.haladas(j.jelolt, nyeres) }));
      const legjobb = Math.max(0, ...allas.map((x) => x.h));
      const nyertesek = legjobb > 0 ? allas.filter((x) => x.h === legjobb).map((x) => x.id) : [];
      this.vege(`Letelt a(z) ${this.p.beallitas.maxKor} kör.`, nyertesek);
    }

    nyertesKeres() {
      const nyeres = this.p.beallitas.nyeres;
      const nyertesek = this.jatszok().filter((j) => B.nyertE(j.jelolt, nyeres)).map((j) => j.id);
      if (!nyertesek.length) return false;
      this.vege(null, nyertesek);
      return true;
    }

    vege(uzenet, nyertesek = []) {
      this.idozit(null);
      this.p.allapot = 'vege';
      this.p.fazis = null;
      this.p.nyertesek = nyertesek;
      this.p.uzenet = uzenet || null;
      this.kuld();
    }

    ujra() {
      if (this.p.allapot !== 'vege') return;
      this.idozit(null);
      this.p.jatekosok.forEach((j) => { j.kartya = null; j.jelolt = null; });
      Object.assign(this.p, {
        allapot: 'lobby', kor: 0, fazis: null, szin: null, feladvany: null, eredmeny: null,
        nyertesek: [], bekuldtek: [], uzenet: null,
      });
      this.kuld();
    }

    // újratöltés után

    /**
     * A szobavezető frissítette az oldalt: a kiírt állapotból folytatjuk. A
     * futó időzítő elveszett, ezért a hátralévő időt a kiírás pillanatából
     * számoljuk újra (ugyanazon a készüléken, tehát ugyanazzal az órával).
     */
    visszaallit(publikus, titkos, tippek) {
      this.p = masol(publikus);
      this.p.beallitas = B.tisztitBeallitas(this.p.beallitas);
      this.p.bekuldtek = this.p.bekuldtek || [];
      this.t = masol(titkos) || { kor: 0, dal: null };
      this.tippek = masol(tippek) || {};
      const eltelt = Math.max(0, this.ora.most() - (publikus.iroMs || this.ora.most()));
      const maradt = Math.max(1000, (publikus.hatralevoMs || 0) - eltelt);

      if (this.p.allapot === 'kor') {
        // Régi (gépelős) kör vagy elveszett titok: új dallal folytatjuk.
        if (!this.t.dal || this.t.kor !== this.p.kor || !this.p.feladvany || this.t.helyes === undefined) {
          this.p.kor = Math.max(0, this.p.kor - 1);
          this.ujKor();
          return;
        }
        if (this.p.fazis === 'porget') { this.szolIndit(); return; }
        this.p.fazis = 'szol';
        this.kezdetMs = this.ora.most() - Math.max(0, this.p.beallitas.valaszIdoMp * 1000 - maradt);
        this.idozit(maradt, () => this.korVege());
        this.kuld();
        return;
      }
      if (this.p.allapot === 'eredmeny' && this.jogosultak().some((id) => this.p.eredmeny.jelolesek[id] === undefined)) {
        this.idozit(maradt, () => this.jelolesLezar());
      }
      this.kuld();
    }
  }

  return { Asztal, PORGETES_MS, JELOLES_MS, MINDENKI_KESZ_MS, MAX_JATEKOS };
});
