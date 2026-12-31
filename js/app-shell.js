// Alkalmazás-váz
//
// Csak az Android alkalmazásban fut le (a <html> elemen ott van az `is-app`
// osztály). Böngészőben azonnal kilép, tehát a weboldalt nem érinti.
//
// Felépíti a natív érzetű keretet: felül tömör sáv (cím + vissza + sötét mód),
// alul fülsor, a kezdőlapon pedig marketingszöveg helyett rögtön a játékmódok.

(function () {
  'use strict';

  if (!document.documentElement.classList.contains('is-app')) return;

  const ikon = {
    vissza: '<path d="M15 5 8 12l7 7"/>',
    kartya: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M7.5 9.5h4M7.5 13h7"/>',
    kviz: '<circle cx="12" cy="12" r="8.5"/><path d="M9.4 9.6a2.7 2.7 0 1 1 3.4 2.6v1.4"/><circle cx="12.2" cy="16.6" r=".9" fill="currentColor" stroke="none"/>',
    szabaly: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h4.5M9 12.5h6M9 16h4"/>',
    otthon: '<path d="M4 10.5 12 4l8 6.5V20h-5.5v-5h-5v5H4z"/>',
    nyil: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
    bingo: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/>',
    fiok: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.9-3.6 3.7-5.4 7-5.4s6.1 1.8 7 5.4"/>',
    paletta: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.8 1.9-1.7 0-1.2-1-1.6-1-2.8 0-1 .8-1.7 1.9-1.7h2.1a3.6 3.6 0 0 0 3.6-3.6C20.5 6.6 16.7 3.5 12 3.5Z"/><circle cx="7.6" cy="11.4" r="1.2" fill="currentColor" stroke="none"/><circle cx="10.2" cy="7.4" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="7.6" r="1.2" fill="currentColor" stroke="none"/>',
    szoveg: '<path d="M6 7.5h12M6 12h12M6 16.5h7"/><path d="M17 15.2v5.3"/><circle cx="15.6" cy="20.5" r="1.6"/>',
    villam: '<path d="M13.5 3 5.5 13.5h5.800L10.5 21l8-10.500h-5.800z"/>',
    csapat: '<circle cx="8.500" cy="8.500" r="3"/><circle cx="16" cy="9.500" r="2.500"/><path d="M3 19c.6-3.500 2.600-5.200 5.500-5.200S13.400 15.500 14 19M15 14.200c3 0 5 1.500 5.700 4.800"/>',
    sziv: '<path d="M12 20 4.700 12.700a4.700 4.700 0 0 1 6.600-6.700l.7.700.7-.7a4.700 4.700 0 0 1 6.600 6.700z"/>',
    kupa: '<path d="M7.500 4h9v5.500a4.500 4.500 0 0 1-9 0zM7.500 5.500h-3c0 3 1 4.800 3.300 5M16.500 5.500h3c0 3-1 4.800-3.300 5M12 14v3.500M8.500 20.500c0-2 1.200-3 3.500-3s3.500 1 3.500 3z"/>',
    ido: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.6 1.8M9.5 2.8h5M12 2.8v2.7"/>',
    naptar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9.2 15 1.9 1.8 3.8-3.8"/>',
  };

  function svg(tartalom, meret) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
      ${meret ? `width="${meret}" height="${meret}"` : ''}>${tartalom}</svg>`;
  }

  const OLDALAK = {
    'index.html': { cim: 'Asthetic', ful: 'kezdo', gyoker: true },
    '': { cim: 'Asthetic', ful: 'kezdo', gyoker: true },
    'jatek.html': { cim: 'Kártyás játék', ful: 'kartya', gyoker: true },
    'kahoot.html': { cim: 'Kvízcsata', ful: 'kviz', gyoker: true },
    'bingo.html': { cim: 'Rubik-Bingó', ful: 'bingo', gyoker: true },
    'napi.html': { cim: 'Napi kihívás', ful: 'napi', gyoker: true },
    'profil.html': { cim: 'Profil', ful: null },
    'admin.html': { cim: 'Admin', ful: null },
    'szabalyok.html': { cim: 'Szabályok', ful: null },
    'adatvedelem.html': { cim: 'Adatvédelem', ful: null },
    'feltetelek.html': { cim: 'Felhasználási feltételek', ful: null },
    '404.html': { cim: 'Nincs ilyen oldal', ful: null },
    'letoltes.html': { cim: 'Alkalmazás', ful: null },
  };

  const fajl = location.pathname.split('/').pop() || 'index.html';
  const oldal = OLDALAK[fajl] || { cim: 'Asthetic', ful: null };

  // felső sáv

  const sav = document.createElement('div');
  sav.className = 'appSav';
  sav.innerHTML = `
    <button class="appSav__gomb" id="appVissza" type="button" aria-label="Vissza" ${oldal.gyoker ? 'hidden' : ''}>${svg(ikon.vissza)}</button>
    <span class="appSav__cim">${oldal.cim}</span>
    <button class="appSav__gomb appSav__fiok" id="appFiok" type="button" aria-label="Fiók">${svg(ikon.fiok)}</button>
    <button class="appSav__gomb" id="appTema" type="button" aria-label="Téma választása">${svg(ikon.paletta)}</button>`;
  document.body.appendChild(sav);

  document.getElementById('appVissza').addEventListener('click', () => {
    if (history.length > 1) history.back();
    else location.href = 'index.html';
  });

  // A témaválasztó ugyanaz, mint a weboldalon (js/site.js).
  document.getElementById('appTema').addEventListener('click', () => {
    if (window.AstheticTema) window.AstheticTema.nyit();
  });

  // Google-fiók

  const Fiok = window.AstheticFiok;

  function fiokGombFrissit() {
    const f = Fiok && Fiok.felhasznalo;
    const gomb = document.getElementById('appFiok');
    gomb.classList.toggle('is-be', Boolean(f));
    gomb.innerHTML = f && f.kep
      ? `<img src="${f.kep}" alt="" referrerpolicy="no-referrer">`
      : svg(ikon.fiok);
  }

  function fiokLap() {
    const f = Fiok && Fiok.felhasznalo;
    const regi = document.getElementById('appFiokLap');
    if (regi) { regi.remove(); return; }
    const lap = document.createElement('div');
    lap.className = 'appFiokLap';
    lap.id = 'appFiokLap';
    const nev = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    lap.innerHTML = f
      ? `<div class="appFiokLap__nev">${nev(f.nev)}</div><div class="appFiokLap__email">${nev(f.email)}</div>
         ${Fiok.becenevUrlap ? Fiok.becenevUrlap(f) : ''}
         <a class="appFiokLap__link" href="profil.html">Statisztikám és jelvényeim</a>
         <a class="appFiokLap__link" href="napi.html">Napi kihívás és ranglista</a>
         ${f.admin ? '<a class="appFiokLap__link" href="admin.html">Admin: játék és dallista</a>' : ''}
         <button class="btn btn--ghost" type="button" data-muvelet="ki">Kijelentkezés</button>`
      : `<div class="appFiokLap__nev">Nem vagy bejelentkezve</div>
         <button class="btn btn--accent" type="button" data-muvelet="be">Bejelentkezés Google-fiókkal</button>
         <a class="appFiokLap__link" href="profil.html">Statisztikám és jelvényeim</a>
         <p class="appFiokLap__allapot" hidden></p>
         <p class="appFiokLap__hiba" hidden></p>`;
    document.body.appendChild(lap);
    if (window.AstheticJatek) window.AstheticJatek.alkalmaz(lap);
    if (f && Fiok.becenevKot) Fiok.becenevKot(lap);
    lap.querySelector('[data-muvelet]').addEventListener('click', async (e) => {
      const gomb = e.currentTarget;
      const allapot = lap.querySelector('.appFiokLap__allapot');
      const h = lap.querySelector('.appFiokLap__hiba');
      const jelez = (szoveg) => { if (allapot) { allapot.hidden = false; allapot.textContent = szoveg; } };
      gomb.disabled = true;
      if (h) h.hidden = true;
      try {
        if (gomb.dataset.muvelet === 'ki') await Fiok.kijelentkezes();
        else await Fiok.bejelentkezes(jelez);
        lap.remove();
      } catch (hiba) {
        if (allapot) allapot.hidden = true;
        if (h) { h.hidden = false; h.textContent = 'Nem sikerült: ' + (hiba && hiba.message ? hiba.message : hiba); }
        gomb.disabled = false;
      }
    });
    setTimeout(() => document.addEventListener('click', function zar(e) {
      if (lap.contains(e.target)) return;
      lap.remove();
      document.removeEventListener('click', zar);
    }), 0);
  }

  document.getElementById('appFiok').addEventListener('click', fiokLap);
  fiokGombFrissit();

  // alsó fülsor

  const fulSor = document.createElement('nav');
  fulSor.className = 'appFulek';
  fulSor.setAttribute('aria-label', 'Alkalmazás menü');
  document.body.appendChild(fulSor);

  function fulekRajzol() {
    const fulek = [
      { azon: 'kezdo', cim: 'Kezdőlap', hivatkozas: 'index.html', ikon: ikon.otthon },
      { azon: 'kviz', cim: 'Kvízcsata', hivatkozas: 'kahoot.html', ikon: ikon.kviz },
      { azon: 'napi', cim: 'Napi', hivatkozas: 'napi.html', ikon: ikon.naptar },
      { azon: 'bingo', cim: 'Bingó', hivatkozas: 'bingo.html', ikon: ikon.bingo },
    ];
    // A kártyás játék csak nekünk (adminoknak) működik – a pakli is csak nálunk van.
    if (Fiok && Fiok.admin) fulek.splice(3, 0, { azon: 'kartya', cim: 'Kártya', hivatkozas: 'jatek.html', ikon: ikon.kartya });
    // Az adminok által elrejtett vagy zárolt játék füle sem kell.
    const J = window.AstheticJatek;
    const latszo = fulek.filter((f) => !J || !J.most.modulok[f.azon] || J.jatszhato(f.azon));
    fulSor.style.gridTemplateColumns = `repeat(${latszo.length}, 1fr)`;
    fulSor.innerHTML = latszo
      .map((f) => `<a class="appFul${oldal.ful === f.azon ? ' is-aktiv' : ''}" href="${f.hivatkozas}">
          ${svg(f.ikon)}<span>${f.cim}</span>
        </a>`)
      .join('');
  }
  fulekRajzol();
  if (window.AstheticJatek) window.AstheticJatek.figyel(fulekRajzol);

  // keskeny kijelző: rövidebb oszlopnevek

  // A "Összesen" fejléc nem fér ki egy sorban telefonon, és csúnyán törik.
  // A weboldalon marad a teljes szó, itt rövidítjük.
  const ROVID = { 'Összesen': 'Össz.', 'Játékos': 'Név' };
  document.querySelectorAll('.ktabla th').forEach((cella) => {
    const rovid = ROVID[cella.textContent.trim()];
    if (rovid) cella.textContent = rovid;
  });

  // kezdőlap: alkalmazás-menü a marketingszöveg helyett

  if (oldal.ful === 'kezdo') {
    const fo = document.getElementById('main');
    if (fo) {
      // A weboldalas tartalom marad a DOM-ban (a keresők és a webes verzió
      // miatt), csak az alkalmazásban nem jelenítjük meg.
      Array.from(fo.children).forEach((el) => el.classList.add('appRejt'));

      const otthon = document.createElement('div');
      otthon.className = 'appHome';
      otthon.innerHTML = `
        <div class="appHome__fej">
          <img class="appHome__logo" src="assets/asthetic-logo.png" alt="">
          <div class="appHome__nev">Asthetic</div>
          <p class="appHome__alcim">Zenei társasjáték – közösen vagy egyedül</p>
        </div>
        <p class="appCsoport">Kvízcsata – közösen, telefonon</p>
        <div class="appCsempek appCsempek--racs">
          <a class="appCsempe appCsempe--nagy appCsempe--kviz" href="kahoot.html?mod=klasszikus">
            <span class="appCsempe__ikon appCsempe__ikon--negy" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
            <span class="appCsempe__cim">Klasszikus</span>
            <span class="appCsempe__alcim">Évszám, előadó, cím – négy válaszból</span>
          </a>
          <a class="appCsempe appCsempe--nagy appCsempe--szoveg" href="kahoot.html?mod=dalszoveg">
            <span class="appCsempe__ikon">${svg(ikon.szoveg)}</span>
            <span class="appCsempe__cim">Dalszöveg</span>
            <span class="appCsempe__alcim">Pár sorból találd ki a dalt</span>
          </a>
          <a class="appCsempe appCsempe--nagy appCsempe--ido" href="kahoot.html?mod=idogep">
            <span class="appCsempe__ikon">${svg(ikon.ido)}</span>
            <span class="appCsempe__cim">Időgép</span>
            <span class="appCsempe__alcim">Tekerd be, melyik évben jelent meg</span>
          </a>
          <a class="appCsempe appCsempe--nagy appCsempe--villam" href="kahoot.html?mod=villam">
            <span class="appCsempe__ikon">${svg(ikon.villam)}</span>
            <span class="appCsempe__cim">Villámkör</span>
            <span class="appCsempe__alcim">Csak 1-2 mp szól a dalból</span>
          </a>
          <a class="appCsempe appCsempe--nagy appCsempe--csapat" href="kahoot.html?forma=csapat">
            <span class="appCsempe__ikon">${svg(ikon.csapat)}</span>
            <span class="appCsempe__cim">Csapatok</span>
            <span class="appCsempe__alcim">2-4 csapat, közös pontszám</span>
          </a>
          <a class="appCsempe appCsempe--nagy appCsempe--kieses" href="kahoot.html?forma=kieseses">
            <span class="appCsempe__ikon">${svg(ikon.sziv)}</span>
            <span class="appCsempe__cim">Kieséses</span>
            <span class="appCsempe__alcim">Életekkel, a végén párbaj</span>
          </a>
        </div>
        <div class="appCsempek appCsempek--egy">
          <a class="appCsempe appCsempe--bingo" href="bingo.html">
            <span class="appCsempe__ikon">${svg(ikon.bingo)}</span>
            <span>
              <span class="appCsempe__cim">Rubik-Bingó</span>
              <span class="appCsempe__alcim">Pörgess színt, találd ki a dalt, és rakj ki öt X-et</span>
            </span>
            <span class="appCsempe__nyil">${svg(ikon.nyil)}</span>
          </a>
        </div>
        <p class="appCsoport">Egyedül is</p>
        <div class="appCsempek">
          <a class="appCsempe appCsempe--napi" href="napi.html">
            <span class="appCsempe__ikon">${svg(ikon.naptar)}</span>
            <span>
              <span class="appCsempe__cim">Napi kihívás</span>
              <span class="appCsempe__alcim">Minden nap új dalsor – ranglista bejelentkezve</span>
            </span>
            <span class="appCsempe__nyil">${svg(ikon.nyil)}</span>
          </a>
          <a class="appCsempe appCsempe--profil" href="profil.html">
            <span class="appCsempe__ikon">${svg(ikon.kupa)}</span>
            <span>
              <span class="appCsempe__cim">Statisztika és jelvények</span>
              <span class="appCsempe__alcim">Hány dalt találtál el, és melyik évtizedben vagy a legerősebb</span>
            </span>
            <span class="appCsempe__nyil">${svg(ikon.nyil)}</span>
          </a>
        </div>
        <p class="appCsoport">Továbbiak</p>
        <div class="appCsempek">
          <a class="appCsempe" href="jatek.html" data-csak-admin>
            <span class="appCsempe__ikon">${svg(ikon.kartya)}</span>
            <span>
              <span class="appCsempe__cim">Kártyás játék</span>
              <span class="appCsempe__alcim">Olvasd be a kártya QR-kódját, és szóljon a dal</span>
            </span>
            <span class="appCsempe__nyil">${svg(ikon.nyil)}</span>
          </a>
          <a class="appCsempe appCsempe--szabaly" href="szabalyok.html">
            <span class="appCsempe__ikon">${svg(ikon.szabaly)}</span>
            <span>
              <span class="appCsempe__cim">Szabályok</span>
              <span class="appCsempe__alcim">Minden játékmód, lépésről lépésre</span>
            </span>
            <span class="appCsempe__nyil">${svg(ikon.nyil)}</span>
          </a>
          <button class="appCsempe appCsempe--tema" type="button" id="appTemaCsempe">
            <span class="appCsempe__ikon">${svg(ikon.paletta)}</span>
            <span>
              <span class="appCsempe__cim">Téma</span>
              <span class="appCsempe__alcim">Neon, Bakelit, Lagzi, Pixel… – válassz kinézetet</span>
            </span>
            <span class="appCsempe__nyil">${svg(ikon.nyil)}</span>
          </button>
        </div>
        <div class="appVerzio">
          <span id="appVerzioSzam">Asthetic</span>
          <button class="appVerzio__gomb" id="appFrissitesGomb" type="button">Frissítések keresése</button>
        </div>`;
      fo.appendChild(otthon);
      document.getElementById('appTemaCsempe').addEventListener('click', () => {
        if (window.AstheticTema) window.AstheticTema.nyit();
      });

      // A telepített verzió és a kézi frissítéskeresés (js/frissites.js).
      const kiir = async () => {
        const f = window.AstheticFrissites;
        if (!f) return;
        const v = await f.verzio().catch(() => null);
        if (v) document.getElementById('appVerzioSzam').textContent = 'Verzió ' + v.versionName;
      };
      if (document.readyState === 'complete') kiir();
      else window.addEventListener('load', kiir, { once: true });

      document.getElementById('appFrissitesGomb').addEventListener('click', async (e) => {
        const gomb = e.currentTarget;
        const f = window.AstheticFrissites;
        if (!f || gomb.disabled) return;
        gomb.disabled = true;
        gomb.textContent = 'Keresés…';
        try { await f.ellenoriz({ kezi: true }); } finally {
          gomb.disabled = false;
          gomb.textContent = 'Frissítések keresése';
        }
      });
    }
  }

  function fiokValtozott() {
    fiokGombFrissit();
    fulekRajzol();
  }
  if (Fiok) {
    Fiok.figyel(fiokValtozott);
    fiokValtozott();
    // A mentett bejelentkezés visszaállítása (a Firebase-t ez tölti be).
    Fiok.kesz().then(fiokValtozott);
  }
})();
