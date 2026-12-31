// A játék távoli beállításai (admin.html → Játék)
//
// Egyetlen dokumentum a Firestore-ban (beallitasok/jatek), benne egy JSON-
// szöveg. Bárki olvashatja, csak az adminok írhatják. Innen tudja minden
// oldal és az alkalmazás is, hogy:
//   • melyik játék és mód látszik, melyik zárolt, és melyik van elrejtve
//   • mik a Kvízcsata alapbeállításai és a pontozás számai
//   • mi a napi kihívás heti rendje, és van-e különleges nap
//   • melyik téma az alap, és van-e üzenősáv vagy karbantartás
//
// Ha a beállítás nem érhető el, a legutóbb látott (localStorage), végső soron
// a lenti alapérték marad – a játék tehát e nélkül is működik.
//
// Node-ban is betölthető (a tesztekhez): ott csak a tiszta függvények élnek.

(function (globalis, keszit) {
  const kozos = keszit();
  if (typeof module !== 'undefined' && module.exports) { module.exports = kozos; return; }
  globalis.AstheticJatek = kozos;
  kozos._bongeszoben(globalis);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ALLAPOTOK = ['be', 'admin', 'zarolt', 'rejtett'];

  const MODULOK = [
    { id: 'kviz', nev: 'Kvízcsata', csoport: 'jatek' },
    { id: 'bingo', nev: 'Rubik-Bingó', csoport: 'jatek' },
    { id: 'napi', nev: 'Napi kihívás', csoport: 'jatek' },
    { id: 'profil', nev: 'Profil és jelvények', csoport: 'jatek' },
    { id: 'klasszikus', nev: 'Klasszikus', csoport: 'mod' },
    { id: 'dalszoveg', nev: 'Dalszöveg', csoport: 'mod' },
    { id: 'idogep', nev: 'Időgép', csoport: 'mod' },
    { id: 'villam', nev: 'Villámkör', csoport: 'mod' },
    { id: 'csapat', nev: 'Csapatverseny', csoport: 'forma' },
    { id: 'kieseses', nev: 'Kieséses', csoport: 'forma' },
  ];

  const NAPI_TEMAK = ['oldschool', 'magyar', 'dalszoveg', 'idogep', 'kulfoldi', 'mulatos', 'vegyes', 'karacsonyi', 'villam', 'eloado'];

  const TEMA_IDK = ['papir', 'ejfel', 'neon', 'bakelit', 'lagzi', 'kazetta', 'pixel', 'fagyi',
    'diszko', 'tenger', 'urhajo', 'ujsag', 'kepregeny', 'karacsony'];

  const ALAP = {
    modulok: Object.fromEntries(MODULOK.map((m) => [m.id, 'be'])),
    zarSzoveg: 'Hamarosan!',
    karbantartas: { be: false, szoveg: 'Épp valami újat szerelünk be. Nézz vissza egy kicsit később!' },
    uzenet: { be: false, szoveg: '', fajta: 'hir', link: '', linkSzoveg: '', tol: '', ig: '' },
    kviz: {
      korokSzama: 10, valaszIdoMp: 30, kezdesMp: 45, alappont: 1000,
      sorozatBonusz: true, autoTovabb: false, mindenkiHallja: false,
      csapatDb: 2, eletek: 3, reszletMp: 2, maxJatekos: 40,
      csapatNevek: ['Basszerek', 'Dobosok', 'Szólógitárosok', 'Billentyűsök'],
    },
    pontozas: { gyorsMin: 10, sorozatLepes: 5, sorozatMax: 25, idogepEvenkent: 10, villam: [100, 70, 40] },
    napi: {
      kerdesDb: 10, idoMp: 20, idogepIdoMp: 25,
      // Vasárnaptól szombatig. A B hét minden második héten jön.
      hetA: ['vegyes', 'oldschool', 'magyar', 'dalszoveg', 'idogep', 'kulfoldi', 'mulatos'],
      hetB: ['villam', 'oldschool', 'magyar', 'dalszoveg', 'idogep', 'eloado', 'mulatos'],
      kulon: {},                // { 'ÉÉÉÉ-HH-NN': { tema, nev, le, eloado } }
    },
    temak: { alap: '', rejtett: [], szezon: { be: false, tema: 'karacsony', tol: '12-01', ig: '12-27' } },
    szovegek: { foCim: '', foLe: '', kvizCim: '', kvizLe: '' },
  };

  const masolat = (x) => JSON.parse(JSON.stringify(x));
  const szam = (x, min, max, alap) => {
    if (x === null || x === '' || x === undefined) return alap;
    const n = Number(x);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : alap;
  };
  const szo = (x, hossz) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, hossz);
  const logikai = (x, alap) => (x === undefined || x === null ? alap : Boolean(x));
  const NAP = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const HONAP_NAP = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

  /** Csak a saját oldalra vagy https-címre mutathat link (javascript: soha). */
  function linkTisztit(x) {
    const s = szo(x, 300);
    if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
    return /^[a-z0-9-]+(\.html)?(\?[a-z0-9=&_-]*)?(#[a-z0-9_-]*)?$/i.test(s) ? s : '';
  }

  /** Bármilyen bemenetből teljes, érvényes beállítást ad. */
  function tisztit(nyers) {
    const be = nyers && typeof nyers === 'object' ? nyers : {};
    const a = masolat(ALAP);
    const m = be.modulok || {};
    for (const { id } of MODULOK) if (ALLAPOTOK.includes(m[id])) a.modulok[id] = m[id];
    a.zarSzoveg = szo(be.zarSzoveg, 60) || ALAP.zarSzoveg;

    const kb = be.karbantartas || {};
    a.karbantartas = { be: Boolean(kb.be), szoveg: szo(kb.szoveg, 300) || ALAP.karbantartas.szoveg };

    const u = be.uzenet || {};
    a.uzenet = {
      be: Boolean(u.be), szoveg: szo(u.szoveg, 240),
      fajta: ['hir', 'unnep', 'figyelem'].includes(u.fajta) ? u.fajta : 'hir',
      link: linkTisztit(u.link), linkSzoveg: szo(u.linkSzoveg, 40),
      tol: NAP.test(u.tol) ? u.tol : '', ig: NAP.test(u.ig) ? u.ig : '',
    };

    const k = be.kviz || {};
    const ka = ALAP.kviz;
    a.kviz = {
      korokSzama: szam(k.korokSzama, 1, 50, ka.korokSzama),
      valaszIdoMp: szam(k.valaszIdoMp, 5, 120, ka.valaszIdoMp),
      kezdesMp: szam(k.kezdesMp, 0, 300, ka.kezdesMp),
      alappont: szam(k.alappont, 100, 5000, ka.alappont),
      sorozatBonusz: logikai(k.sorozatBonusz, ka.sorozatBonusz),
      autoTovabb: logikai(k.autoTovabb, ka.autoTovabb),
      mindenkiHallja: logikai(k.mindenkiHallja, ka.mindenkiHallja),
      csapatDb: szam(k.csapatDb, 2, 4, ka.csapatDb),
      eletek: szam(k.eletek, 1, 5, ka.eletek),
      reszletMp: szam(k.reszletMp, 1, 6, ka.reszletMp),
      maxJatekos: szam(k.maxJatekos, 2, 40, ka.maxJatekos),
      csapatNevek: ka.csapatNevek.map((n, i) => szo(Array.isArray(k.csapatNevek) ? k.csapatNevek[i] : '', 24) || n),
    };

    a.pontozas = pontozasTisztit(be.pontozas);

    const n = be.napi || {};
    const na = ALAP.napi;
    const het = (x, alap) => alap.map((v, i) => (Array.isArray(x) && NAPI_TEMAK.includes(x[i]) ? x[i] : v));
    a.napi = {
      kerdesDb: szam(n.kerdesDb, 3, 20, na.kerdesDb),
      idoMp: szam(n.idoMp, 5, 60, na.idoMp),
      idogepIdoMp: szam(n.idogepIdoMp, 5, 90, na.idogepIdoMp),
      hetA: het(n.hetA, na.hetA),
      hetB: het(n.hetB, na.hetB),
      kulon: {},
    };
    for (const [nap, x] of Object.entries(n.kulon || {}).slice(0, 200)) {
      if (!NAP.test(nap) || !x || !NAPI_TEMAK.includes(x.tema)) continue;
      a.napi.kulon[nap] = { tema: x.tema, nev: szo(x.nev, 40), le: szo(x.le, 160), eloado: szo(x.eloado, 80) };
    }

    const t = be.temak || {};
    const sz = t.szezon || {};
    a.temak = {
      alap: TEMA_IDK.includes(t.alap) ? t.alap : '',
      rejtett: Array.isArray(t.rejtett) ? TEMA_IDK.filter((x) => t.rejtett.includes(x)) : [],
      szezon: {
        be: Boolean(sz.be),
        tema: TEMA_IDK.includes(sz.tema) ? sz.tema : ALAP.temak.szezon.tema,
        tol: HONAP_NAP.test(sz.tol) ? sz.tol : ALAP.temak.szezon.tol,
        ig: HONAP_NAP.test(sz.ig) ? sz.ig : ALAP.temak.szezon.ig,
      },
    };

    const s = be.szovegek || {};
    a.szovegek = { foCim: szo(s.foCim, 90), foLe: szo(s.foLe, 300), kvizCim: szo(s.kvizCim, 60), kvizLe: szo(s.kvizLe, 240) };
    return a;
  }

  function pontozasTisztit(p) {
    const be = p || {};
    const a = ALAP.pontozas;
    // A későbbi részlet soha ne érjen többet a korábbinál.
    const v = a.villam.map((alap, i) => szam(Array.isArray(be.villam) ? be.villam[i] : undefined, 0, 100, alap));
    for (let i = 1; i < v.length; i++) v[i] = Math.min(v[i], v[i - 1]);
    return {
      gyorsMin: szam(be.gyorsMin, 0, 100, a.gyorsMin),
      sorozatLepes: szam(be.sorozatLepes, 0, 50, a.sorozatLepes),
      sorozatMax: szam(be.sorozatMax, 0, 100, a.sorozatMax),
      idogepEvenkent: szam(be.idogepEvenkent, 2, 100, a.idogepEvenkent),
      villam: v,
    };
  }

  // Melyik nap mi a napi kihívás témája

  const UJ_REND_KEZDETE = Date.UTC(2027, 0, 4);   // hétfő; a B hetek ettől számítva jönnek
  const napIdo = (nap) => { const [e, h, n] = nap.split('-').map(Number); return Date.UTC(e, h - 1, n); };

  /** @returns {{tema, nev, le, eloado, kulon}} a nap témája a beállítások szerint */
  function napiRend(nap, beallitas) {
    const n = (beallitas || ALAP).napi;
    if (n.kulon[nap]) return { ...n.kulon[nap], kulon: true };
    const ido = napIdo(nap);
    const d = new Date(ido);
    const ho = d.getUTCMonth() + 1;
    const x = d.getUTCDate();
    // Decemberben: advent vasárnapjai és december 18–26. karácsonyi.
    if (ho === 12 && ((x >= 18 && x <= 26) || (d.getUTCDay() === 0 && x < 26))) return { tema: 'karacsonyi', nev: '', le: '', eloado: '', kulon: false };
    const het = Math.floor((ido - UJ_REND_KEZDETE) / (7 * 864e5));
    const sor = het >= 0 && het % 2 === 1 ? n.hetB : n.hetA;
    return { tema: sor[d.getUTCDay()], nev: '', le: '', eloado: '', kulon: false };
  }

  /** A „HH-NN” alakú időszakban vagyunk-e (évfordulón átnyúló is lehet). */
  function szezonbanE(szezon, ma) {
    if (!szezon || !szezon.be) return false;
    const m = ma.slice(5);
    return szezon.tol <= szezon.ig ? m >= szezon.tol && m <= szezon.ig : m >= szezon.tol || m <= szezon.ig;
  }

  const kifele = {
    ALAP, MODULOK, ALLAPOTOK, NAPI_TEMAK, TEMA_IDK, tisztit, pontozasTisztit, napiRend, szezonbanE,
    _bongeszoben: bongeszoben,
  };
  return kifele;

  // ───────────── Böngészőben: betöltés, elrejtés, üzenősáv ─────────────

  function bongeszoben(g) {
    const KULCS = 'asthetic-jatek-beallitas';
    const figyelok = new Set();
    let aktualis = tisztit(tarolt());
    let igeret = null;

    function tarolt() { try { return JSON.parse(localStorage.getItem(KULCS) || 'null'); } catch { return null; } }

    function ma() {
      try { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date()); } catch { return new Date().toISOString().slice(0, 10); }
    }

    const adminE = () => Boolean(g.AstheticFiok && g.AstheticFiok.admin);
    const allapot = (id) => aktualis.modulok[id] || 'be';
    /** Elindítható-e. A „csak nekünk” állapotút csak az adminok érik el. */
    const jatszhato = (id) => allapot(id) === 'be' || (allapot(id) === 'admin' && adminE());
    /** Látszik-e egyáltalán (a zárolt lakattal látszik). */
    const lathato = (id) => jatszhato(id) || allapot(id) === 'zarolt';

    async function letolt() {
      const A = g.ASTHETIC;
      if (!A || !A.firebaseBeallitas) return aktualis;
      const alap = A.emulator ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
      const cim = `${alap}/v1/projects/${A.firebaseBeallitas.projectId}/databases/(default)/documents/beallitasok/jatek`;
      const megall = new AbortController();
      const ora = setTimeout(() => megall.abort(), 5000);
      try {
        const v = await fetch(cim, { cache: 'no-store', signal: megall.signal });
        // Nincs még mentett beállítás (404): az alapérték érvényes.
        if (v.status === 404) beallit(null);
        else if (v.ok) {
          const d = await v.json();
          beallit(JSON.parse((d.fields && d.fields.json && d.fields.json.stringValue) || 'null'));
        }
      } catch { /* nincs hálózat: marad a legutóbbi */ } finally { clearTimeout(ora); }
      return aktualis;
    }

    function beallit(nyers) {
      const uj = tisztit(nyers);
      const valtozott = JSON.stringify(uj) !== JSON.stringify(aktualis);
      aktualis = uj;
      try { localStorage.setItem(KULCS, JSON.stringify(uj)); } catch { /* privát mód */ }
      if (valtozott) ertesit();
      return uj;
    }

    function ertesit() {
      alkalmaz();
      figyelok.forEach((f) => { try { f(aktualis); } catch { /* egy hibás figyelő ne állítsa meg a többit */ } });
    }

    // Melyik modulhoz tartozik egy link
    const OLDAL = { kahoot: 'kviz', bingo: 'bingo', napi: 'napi', profil: 'profil' };
    function linkModuljai(a) {
      const m = /(?:^|\/)(kahoot|bingo|napi|profil)(?:\.html)?(?:\?([^#]*))?(?:#.*)?$/.exec(a.getAttribute('href') || '');
      if (!m) return null;
      const p = new URLSearchParams(m[2] || '');
      return [OLDAL[m[1]], p.get('mod'), p.get('forma')].filter((x) => x && aktualis.modulok[x]);
    }

    const LAKAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.500"/></svg>';
    const lakatJel = () => `<span class="modul-lakat">${LAKAT}<span></span></span>`;

    /** Elrejti, illetve lakattal jelöli a nem elérhető játékokra mutató elemeket. */
    function alkalmaz(gyoker = document) {
      const elemek = [...gyoker.querySelectorAll('a[href]')].map((a) => [a, linkModuljai(a)])
        .concat([...gyoker.querySelectorAll('[data-modul]')].map((e) => [e, e.dataset.modul.split(' ')]));
      for (const [el, modulok] of elemek) {
        if (!modulok || !modulok.length) continue;
        const latszik = modulok.every(lathato);
        const zart = latszik && !modulok.every(jatszhato);
        const celpont = el.tagName === 'A' && el.parentElement && el.parentElement.tagName === 'LI' ? el.parentElement : el;
        celpont.classList.toggle('modul-rejtett', !latszik);
        el.classList.toggle('modul-zart', zart);
        if (zart) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
        // Lakat csak a nagyobb kártyákra kerül, a menüpontok csak elhalványulnak.
        const kartya = el.matches('.jmod,.kmod,.appCsempe');
        let jel = el.querySelector(':scope > .modul-lakat');
        if (zart && kartya) {
          if (!jel) { el.insertAdjacentHTML('beforeend', lakatJel()); jel = el.querySelector(':scope > .modul-lakat'); }
          jel.lastElementChild.textContent = aktualis.zarSzoveg;
        } else if (jel) jel.remove();
        const csakMi = latszik && modulok.some((m) => allapot(m) === 'admin');
        el.classList.toggle('modul-csakmi', csakMi && kartya);
      }
      szovegek();
      uzenosav();
      karbantartas();
    }

    // Zárolt elemre koppintva ne induljon el semmi.
    document.addEventListener('click', (e) => {
      const z = e.target.closest && e.target.closest('.modul-zart');
      if (z) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);

    const eredetiSzoveg = new WeakMap();
    function szovegek() {
      document.querySelectorAll('[data-szoveg]').forEach((el) => {
        const uj = aktualis.szovegek[el.dataset.szoveg];
        if (!eredetiSzoveg.has(el)) {
          if (!uj) return;
          eredetiSzoveg.set(el, el.innerHTML);
        }
        if (uj) { if (el.textContent !== uj) el.textContent = uj; } else el.innerHTML = eredetiSzoveg.get(el);
      });
    }

    const UZENET_KULCS = 'asthetic-uzenet-elrejtve';
    function uzenosav() {
      const u = aktualis.uzenet;
      const nap = ma();
      let elrejtve = null;
      try { elrejtve = localStorage.getItem(UZENET_KULCS); } catch { /* privát mód */ }
      const kell = u.be && u.szoveg && (!u.tol || nap >= u.tol) && (!u.ig || nap <= u.ig) && elrejtve !== u.szoveg;
      const fo = document.querySelector('.appHome') || document.querySelector('main');
      let sav = document.getElementById('uzenosav');
      if (!kell || !fo) { if (sav) sav.remove(); return; }
      if (!sav) { sav = document.createElement('div'); sav.id = 'uzenosav'; fo.prepend(sav); }
      sav.className = 'uzenosav uzenosav--' + u.fajta;
      sav.setAttribute('role', 'status');
      sav.innerHTML = '<p></p><button type="button" aria-label="Üzenet bezárása">×</button>';
      const p = sav.firstChild;
      p.textContent = u.szoveg;
      if (u.link) {
        const a = document.createElement('a');
        a.href = u.link;
        if (/^https:/i.test(u.link)) { a.target = '_blank'; a.rel = 'noopener'; }
        a.textContent = u.linkSzoveg || 'Megnézem';
        p.append(' ', a);
      }
      sav.lastChild.addEventListener('click', () => {
        try { localStorage.setItem(UZENET_KULCS, u.szoveg); } catch { /* privát mód */ }
        sav.remove();
      });
    }

    // Karbantartás: az adminokon kívül mindenkinek egy tábla jelenik meg. Az
    // admin oldal kivétel, különben nem lehetne kikapcsolni.
    function karbantartas() {
      const kell = aktualis.karbantartas.be && !adminE() && !document.getElementById('av-zar');
      tabla('karbantartasTabla', kell, 'Mindjárt jövünk', aktualis.karbantartas.szoveg, false);
    }

    /** Teljes oldalas tábla a tartalom helyén (karbantartás, nem elérhető játék). */
    function tabla(azon, kell, cim, szoveg, vissza) {
      let t = document.getElementById(azon);
      if (!kell) { if (t) { t.remove(); document.documentElement.classList.remove('van-tabla'); } return; }
      if (!t) {
        t = document.createElement('div');
        t.id = azon;
        t.className = 'modul-tabla';
        t.innerHTML = `<div class="modul-tabla__doboz">${LAKAT}<h1 class="h2"></h1><p class="lead"></p><a class="btn btn--accent" href="index.html">Vissza a kezdőlapra</a></div>`;
        document.body.appendChild(t);
        document.documentElement.classList.add('van-tabla');
      }
      t.querySelector('h1').textContent = cim;
      t.querySelector('p').textContent = szoveg;
      t.querySelector('a').hidden = !vissza;
    }

    /** Egy játék oldala hívja: ha a játék nincs bekapcsolva, táblát tesz elé. */
    function oldalOr(modul) {
      const nez = () => {
        const nev = MODULOK.find((m) => m.id === modul).nev;
        const zart = allapot(modul) === 'zarolt';
        tabla('modulTabla', !jatszhato(modul), zart ? `${nev}: ${aktualis.zarSzoveg}` : 'Ez most nem elérhető',
          zart ? 'Ezt a játékot épp zárolva tartjuk. Addig is vár a többi!' : 'Ezt a játékot most kikapcsoltuk. Nézz körül a többi között!', true);
      };
      nez();
      figyelok.add(nez);
      if (g.AstheticFiok) g.AstheticFiok.figyel(nez);
    }

    // Téma: aki nem választott magának, az admin által megadott alapot kapja.
    function alapTema() {
      const t = aktualis.temak;
      return szezonbanE(t.szezon, ma()) ? t.szezon.tema : t.alap;
    }

    Object.assign(kifele, {
      get most() { return aktualis; },
      allapot, jatszhato, lathato, alkalmaz, beallit, oldalOr, alapTema, ma,
      /** Feloldódik, ha megjött a friss beállítás (vagy kiderült, hogy most nem jön). */
      kesz: () => (igeret || (igeret = letolt())),
      ujra: () => (igeret = letolt()),
      figyel(f) { figyelok.add(f); return () => figyelok.delete(f); },
    });
    delete kifele._bongeszoben;

    const indul = () => {
      if (g.AstheticFiok) g.AstheticFiok.figyel(() => ertesit());
      alkalmaz();
      kifele.kesz();
    };
    // A többi szkript (js/fiok.js, az alkalmazás kezdőlapja) után induljon.
    if (document.readyState === 'complete') indul(); else document.addEventListener('DOMContentLoaded', indul);
  }
});
