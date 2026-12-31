// Admin → Játék és Játékosok
//
// Játék: minden, ami a weboldalon és az alkalmazásban kód nélkül átállítható –
// mely játékok látszanak vagy zároltak, alapértékek, pontozás, a napi kihívás
// rendje, témák, üzenősáv, karbantartás, feliratok. Egyetlen dokumentumba
// kerül (beallitasok/jatek), a játékok indulásakor olvassuk (js/jatek-beallitas.js).
//
// Játékosok: a napi eredmények és az örök ranglista karbantartása.

(function () {
  'use strict';

  const Jatek = window.AstheticJatek;
  const Profil = window.AstheticProfil;
  const Motor = window.AstheticMotor;
  const panel = $('panelJatek');
  const masol = (x) => JSON.parse(JSON.stringify(x));
  const adatbazis = () => window.ASTHETIC.firebaseIndit().firestore();
  const TEMAK = window.AstheticTema.TEMAK;

  let mentett = null;      // a kiszolgálón lévő állapot
  let szerk = null;        // amit épp szerkesztünk
  let elozo = null;        // az előző mentés (vissza lehet tölteni)
  let verzio = 0;

  // ───────────── Fülek ─────────────

  const FULEK = { jatek: 'panelJatek', dalok: 'panelDalok', jatekosok: 'panelJatekosok' };
  function fulValt(nev) {
    for (const [k, azon] of Object.entries(FULEK)) $(azon).hidden = k !== nev;
    document.querySelectorAll('#aFulek button').forEach((g) => g.setAttribute('aria-selected', String(g.dataset.ful === nev)));
    $('aCim').textContent = { jatek: 'Játék', dalok: 'Dallista', jatekosok: 'Játékosok' }[nev];
    $('av-lista').dataset.ful = nev;
    $('aMeta').hidden = nev !== 'dalok';
    try { localStorage.setItem('asthetic-admin-ful', nev); } catch { /* privát mód */ }
    if (nev === 'jatek' && !mentett) betolt();
    if (nev === 'jatekosok' && !$('orokLista').innerHTML) orokRajzol();
  }
  document.querySelectorAll('#aFulek button').forEach((g) => g.addEventListener('click', () => fulValt(g.dataset.ful)));

  // ───────────── Betöltés és mentés ─────────────

  const dokumentum = () => adatbazis().collection('beallitasok').doc('jatek');

  async function betolt() {
    panel.innerHTML = '<p class="kures">Betöltés…</p>';
    try {
      const d = await dokumentum().get();
      const x = d.exists ? d.data() : {};
      verzio = Number(x.verzio) || 0;
      elozo = x.elozo ? JSON.parse(x.elozo) : null;
      mentett = Jatek.tisztit(x.json ? JSON.parse(x.json) : null);
      szerk = masol(mentett);
      rajzol();
    } catch (e) {
      const jog = e.code === 'permission-denied';
      panel.innerHTML = `<div class="kcard"><p>${jog ? 'A beállításokhoz még nincsenek kitéve az új adatbázis-szabályok (firestore.rules).' : `Most nem sikerült betölteni: ${szoveg(e.message)}`}</p>
        <button class="btn btn--outline btn--sm" type="button">Újrapróbálom</button></div>`;
      panel.querySelector('button').addEventListener('click', betolt);
    }
  }

  const valtozott = () => Boolean(szerk) && JSON.stringify(Jatek.tisztit(szerk)) !== JSON.stringify(mentett);

  function savRajzol() {
    $('jatekSav').hidden = !valtozott();
  }

  /** Érinti-e a mentés a mai, sokaknál talán már lejátszott napi kihívást? */
  function maiValtozik(uj) {
    const nap = Jatek.ma();
    const kep = (b) => JSON.stringify([Jatek.napiRend(nap, b), b.napi.kerdesDb, b.napi.idoMp, b.napi.idogepIdoMp]);
    return kep(uj) !== kep(mentett);
  }

  async function mentes() {
    const uj = Jatek.tisztit(szerk);
    if (maiValtozik(uj) && !window.confirm('Ezzel a mai napi kihívás is megváltozik. Aki ma már játszott, annak a régi kérdésekre kapott pontja marad. Mehet?')) return;
    if (uj.karbantartas.be && !mentett.karbantartas.be && !window.confirm('Bekapcsolod a karbantartást? Rajtatok kívül senki nem tud majd játszani, amíg ki nem kapcsolod.')) return;
    $('jatekMentBtn').disabled = true;
    const fb = window.ASTHETIC.firebaseIndit();
    try {
      await adatbazis().runTransaction(async (tr) => {
        const most = await tr.get(dokumentum());
        if ((Number(most.exists && most.data().verzio) || 0) !== verzio) throw new Error('Közben valaki más is mentett. Töltsd újra az oldalt, különben felülírnád a módosításait.');
        tr.set(dokumentum(), {
          json: JSON.stringify(uj), elozo: JSON.stringify(mentett), verzio: verzio + 1,
          frissitve: fb.firestore.FieldValue.serverTimestamp(),
        });
      });
      verzio++;
      elozo = mentett;
      mentett = uj;
      szerk = masol(uj);
      Jatek.beallit(uj);
      rajzol();
      toast('Mentve. A játékosoknál a következő oldalbetöltéskor lép életbe.', 'good');
    } catch (e) {
      toast(e.code === 'permission-denied' ? 'Nincs jogosultság a mentéshez – ki vannak téve az új adatbázis-szabályok?' : e.message, 'bad');
    }
    $('jatekMentBtn').disabled = false;
  }
  $('jatekMentBtn').addEventListener('click', mentes);
  $('jatekMegseBtn').addEventListener('click', () => { szerk = masol(mentett); rajzol(); });
  window.addEventListener('beforeunload', (e) => { if (valtozott()) e.preventDefault(); });

  // ───────────── Mezők: a data-ut mondja meg, melyik beállítást írják ─────────────

  const olvas = (ut) => ut.split('.').reduce((o, k) => (o == null ? o : o[k]), szerk);
  function ir(ut, ertek) {
    const kulcsok = ut.split('.');
    const utolso = kulcsok.pop();
    kulcsok.reduce((o, k) => o[k], szerk)[utolso] = ertek;
  }

  const mezo = (cim, tartalom, le = '') => `<div class="kfield"><label>${cim}</label>${tartalom}${le ? `<p class="khint">${le}</p>` : ''}</div>`;
  const szamMezo = (cim, ut, min, max, le) => mezo(cim, `<input class="kinput" type="number" inputmode="numeric" min="${min}" max="${max}" data-ut="${ut}" value="${olvas(ut)}" aria-label="${szoveg(cim)}">`, le);
  const szovegMezo = (cim, ut, hossz, hely = '', le = '') => mezo(cim, `<input class="kinput" type="text" maxlength="${hossz}" data-ut="${ut}" value="${szoveg(olvas(ut))}" placeholder="${szoveg(hely)}" aria-label="${szoveg(cim)}">`, le);
  const napMezo = (cim, ut) => mezo(cim, `<input class="kinput" type="date" data-ut="${ut}" value="${olvas(ut)}" aria-label="${szoveg(cim)}">`);
  const kapcs = (cim, ut) => `<label class="ktoggle"><input type="checkbox" data-ut="${ut}" ${olvas(ut) ? 'checked' : ''}><span class="ktoggle__box" aria-hidden="true"></span><span class="ktoggle__label">${cim}</span></label>`;
  const lista_ = (ut, sorok, nev) => `<select class="kinput" data-ut="${ut}" aria-label="${szoveg(nev)}">${sorok.map(([k, n]) => `<option value="${k}" ${olvas(ut) === k ? 'selected' : ''}>${szoveg(n)}</option>`).join('')}</select>`;

  // ───────────── A lap ─────────────

  const ALLAPOT_NEV = { be: 'Aktív', admin: 'Csak nekünk', zarolt: 'Zárolt', rejtett: 'Rejtett' };
  const NAPI_NEV = {
    oldschool: 'Oldschool', magyar: 'Magyar', dalszoveg: 'Dalszöveg', idogep: 'Időgép', kulfoldi: 'Külföldi',
    mulatos: 'Mulatós', vegyes: 'Vegyes', karacsonyi: 'Karácsonyi', villam: 'Villám', eloado: 'Előadó-nap',
  };
  const NAPOK = ['vasárnap', 'hétfő', 'kedd', 'szerda', 'csütörtök', 'péntek', 'szombat'];
  const napiListaElemek = Object.entries(NAPI_NEV);
  const temaLista = TEMAK.map((t) => [t.id, t.nev]);

  // Ami nyitva volt, az újrarajzolás után is nyitva marad.
  const nyitva = new Set(['modulok']);
  const resz = (azon, cim, le, tartalom) => `
    <details class="kcard ares" data-resz="${azon}" ${nyitva.has(azon) ? 'open' : ''}>
      <summary><span><b>${cim}</b><small>${le}</small></span></summary>
      <div class="ares__torzs">${tartalom}</div>
    </details>`;

  function modulSor(m) {
    return `<div class="amodul">
      <span class="amodul__nev">${m.nev}</span>
      <div class="kszegmens amodul__allapot" role="radiogroup" aria-label="${m.nev} állapota">
        ${Jatek.ALLAPOTOK.map((a) => `<label><input type="radio" name="modul-${m.id}" value="${a}" data-ut="modulok.${m.id}" ${szerk.modulok[m.id] === a ? 'checked' : ''}><span class="amodul__${a}">${ALLAPOT_NEV[a]}</span></label>`).join('')}
      </div></div>`;
  }

  function hetSorok() {
    return [1, 2, 3, 4, 5, 6, 0].map((i) => `<div class="ahet"><b>${NAPOK[i]}</b>
      ${lista_(`napi.hetA.${i}`, napiListaElemek, `${NAPOK[i]}, A hét`)}${lista_(`napi.hetB.${i}`, napiListaElemek, `${NAPOK[i]}, B hét`)}</div>`).join('');
  }

  function rajzol() {
    const modulok = (cs) => Jatek.MODULOK.filter((m) => m.csoport === cs).map(modulSor).join('');
    const nemAktiv = Jatek.MODULOK.filter((m) => szerk.modulok[m.id] !== 'be').length;
    panel.innerHTML = [
      resz('modulok', 'Játékok és módok', nemAktiv ? `${nemAktiv} nem aktív` : 'Mind aktív', `
        <p class="khint"><b>Aktív</b>: mindenki játszhatja. <b>Csak nekünk</b>: csak ti ketten látjátok, próbához jó. <b>Zárolt</b>: látszik, de lakat van rajta. <b>Rejtett</b>: nem is látszik.</p>
        <h3 class="ares__al">Játékok</h3>${modulok('jatek')}
        <h3 class="ares__al">Kvízcsata módjai</h3>${modulok('mod')}
        <h3 class="ares__al">Kvízcsata formái</h3>${modulok('forma')}
        ${szovegMezo('Felirat a zárolt játékokon', 'zarSzoveg', 60, 'Hamarosan!')}`),

      resz('uzenet', 'Üzenősáv', szerk.uzenet.be ? 'Bekapcsolva' : 'Kikapcsolva', `
        <div class="ktoggles">${kapcs('Üzenet minden oldal tetején', 'uzenet.be')}</div>
        ${szovegMezo('Szöveg', 'uzenet.szoveg', 240, 'Pl. Szombaton 20:00-kor közös Kvízcsata!')}
        <div class="krow">${mezo('Stílus', lista_('uzenet.fajta', [['hir', 'Hír'], ['unnep', 'Ünnepi'], ['figyelem', 'Figyelmeztetés']], 'Az üzenet stílusa'))}
        ${napMezo('Ettől a naptól', 'uzenet.tol')}${napMezo('Eddig a napig', 'uzenet.ig')}</div>
        <div class="krow">${szovegMezo('Link (nem kötelező)', 'uzenet.link', 300, 'kahoot.html vagy https://…')}${szovegMezo('A link felirata', 'uzenet.linkSzoveg', 40, 'Megnézem')}</div>`),

      resz('kviz', 'Kvízcsata alapértékei', 'Ezzel nyílik meg egy új szoba', `
        <div class="aracs">
        ${szamMezo('Körök száma', 'kviz.korokSzama', 1, 50)}${szamMezo('Válaszidő (mp)', 'kviz.valaszIdoMp', 5, 120)}
        ${szamMezo('A dal ennyitől szól (mp)', 'kviz.kezdesMp', 0, 300)}${szamMezo('Pont körönként', 'kviz.alappont', 100, 5000)}
        ${szamMezo('Legtöbb játékos', 'kviz.maxJatekos', 2, 40, 'Ezt a szobavezető nem állíthatja.')}${szamMezo('Csapatok száma', 'kviz.csapatDb', 2, 4)}
        ${szamMezo('Életek a kieséses játékban', 'kviz.eletek', 1, 5)}${szamMezo('Villámkör első részlete (mp)', 'kviz.reszletMp', 1, 6)}</div>
        <div class="ktoggles">${kapcs('Sorozat-bónusz', 'kviz.sorozatBonusz')}${kapcs('Magától lép tovább', 'kviz.autoTovabb')}${kapcs('Mindenki telefonján szól', 'kviz.mindenkiHallja')}</div>
        <h3 class="ares__al">Csapatnevek</h3>
        <div class="aracs">${[0, 1, 2, 3].map((i) => szovegMezo(`${i + 1}. csapat`, `kviz.csapatNevek.${i}`, 24)).join('')}</div>`),

      resz('pontozas', 'Pontozás', 'Kvízcsata és napi kihívás', `
        <div class="aracs">
        ${szamMezo('Az utolsó pillanatban adott jó válasz (%)', 'pontozas.gyorsMin', 0, 100, 'Az azonnali válasz mindig 100%.')}
        ${szamMezo('Időgép: levonás évenként (%)', 'pontozas.idogepEvenkent', 1, 50)}
        ${szamMezo('Sorozat-bónusz találatonként (%)', 'pontozas.sorozatLepes', 0, 50)}
        ${szamMezo('Sorozat-bónusz legfeljebb (%)', 'pontozas.sorozatMax', 0, 100)}
        ${[0, 1, 2].map((i) => szamMezo(`Villámkör, ${i + 1}. részlet (%)`, `pontozas.villam.${i}`, 0, 100)).join('')}</div>`),

      resz('napi', 'Napi kihívás', `${szerk.napi.kerdesDb} kérdés naponta`, `
        <div class="aracs">${szamMezo('Kérdések száma', 'napi.kerdesDb', 3, 20)}${szamMezo('Idő kérdésenként (mp)', 'napi.idoMp', 5, 60)}${szamMezo('Idő Időgép-kérdésnél (mp)', 'napi.idogepIdoMp', 5, 90)}</div>
        <h3 class="ares__al">Heti rend</h3>
        <p class="khint">Az A és a B hét felváltva jön. Karácsony körül magától karácsonyi napok vannak.</p>
        <div class="ahet ahet--fej"><span></span><b>A hét</b><b>B hét</b></div>${hetSorok()}
        <h3 class="ares__al">Különleges nap</h3>
        <p class="khint">Egy adott napra más téma, saját névvel. Előadó-napnál megadhatod, ki legyen; üresen hagyva a játék választ.</p>
        <div class="aracs">
          ${mezo('Melyik nap', '<input class="kinput" type="date" id="kNap" aria-label="Melyik nap">')}
          ${mezo('Téma', `<select class="kinput" id="kTema" aria-label="A nap témája">${napiListaElemek.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>`)}
          ${mezo('Előadó', '<input class="kinput" id="kEloado" type="text" list="kEloadok" maxlength="80" placeholder="Pl. Republic" aria-label="Előadó"><datalist id="kEloadok"></datalist>')}
          ${mezo('Saját név', '<input class="kinput" id="kNev" type="text" maxlength="40" placeholder="Pl. Szülinapi kihívás" aria-label="Saját név">')}
        </div>
        ${mezo('Leírás', '<input class="kinput" id="kLe" type="text" maxlength="160" aria-label="Leírás">')}
        <button class="btn btn--outline btn--sm" id="kHozzaad" type="button">Nap hozzáadása</button>
        <div id="kulonLista"></div>
        <h3 class="ares__al">A következő két hét</h3><div class="aelore" id="napiElore"></div>`),

      resz('temak', 'Témák', `${TEMAK.length - szerk.temak.rejtett.length} választható`, `
        <div class="krow">${mezo('Alaptéma', lista_('temak.alap', [['', 'Világos vagy sötét, a készülék szerint'], ...temaLista], 'Alaptéma'), 'Azok kapják, akik nem választottak maguknak.')}</div>
        <div class="ktoggles">${kapcs('Szezonális téma', 'temak.szezon.be')}</div>
        <div class="krow">${mezo('Melyik', lista_('temak.szezon.tema', temaLista, 'Szezonális téma'))}
        ${szovegMezo('Mettől (hónap-nap)', 'temak.szezon.tol', 5, '12-01')}${szovegMezo('Meddig (hónap-nap)', 'temak.szezon.ig', 5, '12-27')}</div>
        <h3 class="ares__al">Választható témák</h3>
        <div class="ktoggles">${TEMAK.map((t) => `<label class="ktoggle"><input type="checkbox" data-tema-be="${t.id}" ${szerk.temak.rejtett.includes(t.id) ? '' : 'checked'}><span class="ktoggle__box" aria-hidden="true"></span><span class="ktoggle__label">${t.nev}</span></label>`).join('')}</div>`),

      resz('szovegek', 'Feliratok', 'Üresen hagyva az eredeti marad', `
        ${szovegMezo('Kezdőlap: nagy cím', 'szovegek.foCim', 120, 'Találd ki a dalt, mielőtt lejár a 30 másodperc.')}
        ${szovegMezo('Kezdőlap: bevezető', 'szovegek.foLe', 300)}
        ${szovegMezo('Kvízcsata: cím', 'szovegek.kvizCim', 80, 'Zenei kvíz, közösen')}
        ${szovegMezo('Kvízcsata: bevezető', 'szovegek.kvizLe', 300)}`),

      resz('karbantartas', 'Karbantartás és visszaállítás', szerk.karbantartas.be ? 'Karbantartás bekapcsolva' : 'Minden elérhető', `
        <div class="ktoggles">${kapcs('Karbantartás: rajtatok kívül senki nem játszhat', 'karbantartas.be')}</div>
        ${szovegMezo('Ezt látják közben', 'karbantartas.szoveg', 300)}
        <div class="aeszk__gombok">
          <button class="btn btn--outline btn--sm" id="elozoBtn" type="button" ${elozo ? '' : 'disabled'}>Előző mentés visszatöltése</button>
          <button class="btn btn--ghost btn--sm" id="gyariJatekBtn" type="button">Minden gyári értékre</button>
        </div>
        <p class="khint">Mindkettő csak betölti az értékeket; a Mentés gombbal lép életbe.</p>`),
    ].join('');

    panel.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => { nyitva[d.open ? 'add' : 'delete'](d.dataset.resz); }));
    $('kHozzaad').addEventListener('click', kulonHozzaad);
    $('kEloado').addEventListener('focus', eloadokListaja, { once: true });
    $('elozoBtn').addEventListener('click', () => { szerk = masol(Jatek.tisztit(elozo)); rajzol(); });
    $('gyariJatekBtn').addEventListener('click', () => { szerk = masol(Jatek.ALAP); rajzol(); });
    kulonRajzol();
    eloreRajzol();
    savRajzol();
  }

  panel.addEventListener('input', (e) => {
    const m = e.target;
    if (m.dataset.temaBe) {
      const r = new Set(szerk.temak.rejtett);
      if (m.checked) r.delete(m.dataset.temaBe); else r.add(m.dataset.temaBe);
      szerk.temak.rejtett = TEMAK.map((t) => t.id).filter((id) => r.has(id));
    } else if (m.dataset.ut) {
      ir(m.dataset.ut, m.type === 'checkbox' ? m.checked : m.type === 'number' ? (m.value === '' ? null : Number(m.value)) : m.value);
      if (m.dataset.ut.startsWith('napi.')) eloreRajzol();
    } else return;
    savRajzol();
  });
  // Kilépéskor a mező azt mutassa, amit a játék tényleg használni fog.
  panel.addEventListener('change', (e) => {
    const m = e.target;
    if (m.type !== 'number' || !m.dataset.ut) return;
    const ertek = m.dataset.ut.split('.').reduce((o, k) => o[k], Jatek.tisztit(szerk));
    ir(m.dataset.ut, ertek);
    m.value = ertek;
    savRajzol();
  });

  // ───────────── Napi kihívás: különleges napok, előnézet ─────────────

  function kulonHozzaad() {
    const nap = $('kNap').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nap)) { toast('Válassz napot.', 'bad'); return; }
    const tema = $('kTema').value;
    let eloado = tema === 'eloado' ? $('kEloado').value.trim() : '';
    if (eloado && lista.length) {
      const e = [...Motor.eloadok(lista).values()].find((x) => ekezetNelkul(x.nev) === ekezetNelkul(eloado));
      if (!e || e.dalok.length < 5) { toast(`${eloado}: ${e ? `csak ${e.dalok.length} dala van` : 'nincs ilyen előadó'} a listában, legalább 5 kell.`, 'bad'); return; }
      eloado = e.nev;
    }
    szerk.napi.kulon[nap] = { tema, nev: $('kNev').value.trim(), le: $('kLe').value.trim(), eloado };
    kulonRajzol();
    eloreRajzol();
    savRajzol();
  }

  function kulonRajzol() {
    const napok = Object.entries(szerk.napi.kulon).sort(([a], [b]) => (a < b ? -1 : 1));
    $('kulonLista').innerHTML = napok.map(([nap, x]) => `<div class="amentesSor"><span><strong>${nap}</strong> · ${szoveg(x.nev || NAPI_NEV[x.tema])}${x.eloado ? ` · ${szoveg(x.eloado)}` : ''}</span>
      <button class="btn btn--ghost btn--sm adelete" type="button" data-kulon="${nap}">Törlés</button></div>`).join('');
    $('kulonLista').querySelectorAll('[data-kulon]').forEach((g) => g.addEventListener('click', () => {
      delete szerk.napi.kulon[g.dataset.kulon];
      kulonRajzol();
      eloreRajzol();
      savRajzol();
    }));
  }

  function eloreRajzol() {
    const b = Jatek.tisztit(szerk);
    const kezd = new Date(Jatek.ma() + 'T00:00:00Z').getTime();
    $('napiElore').innerHTML = Array.from({ length: 14 }, (_, i) => {
      const nap = new Date(kezd + i * 864e5).toISOString().slice(0, 10);
      const r = Jatek.napiRend(nap, b);
      return `<div class="${r.kulon ? 'is-kulon' : ''}"><small>${nap.slice(5).replace('-', '. ')}. ${NAPOK[new Date(nap + 'T00:00:00Z').getUTCDay()]}</small><b>${szoveg(r.nev || r.eloado || NAPI_NEV[r.tema])}</b></div>`;
    }).join('');
  }

  function eloadokListaja() {
    if (!lista.length) return;
    $('kEloadok').innerHTML = [...Motor.eloadok(lista).values()].filter((e) => e.dalok.length >= 5)
      .sort((a, b) => b.dalok.length - a.dalok.length)
      .map((e) => `<option value="${szoveg(e.nev)}">${e.dalok.length} dal</option>`).join('');
  }

  // ───────────── Játékosok: örök ranglista ─────────────

  async function orokRajzol() {
    const doboz = $('orokLista');
    doboz.innerHTML = '<p class="kures">Betöltés…</p>';
    try {
      const sorok = await Profil.rangsor('orok');
      doboz.innerHTML = sorok.length ? sorok.map((r, i) => `<div class="amentesSor"><span><strong>${i + 1}. ${szoveg(r.nev)}</strong><br>
        <small>${r.pont} pont · ${r.napok} nap · sorozat: ${r.sorozat} (rekord ${r.legSorozat}) · utoljára ${szoveg(r.utolso)}</small></span>
        <button class="btn btn--ghost btn--sm adelete" type="button" data-uid="${szoveg(r.uid)}" data-nev="${szoveg(r.nev)}">Törlés</button></div>`).join('')
        : '<p class="kures">Még üres. Az újraszámolás a korábbi napok eredményeiből feltölti.</p>';
    } catch (e) { doboz.innerHTML = `<p class="kures">${szoveg(e.message)}</p>`; }
    doboz.querySelectorAll('[data-uid]').forEach((g) => g.addEventListener('click', async () => {
      if (!window.confirm(`Törlöd ${g.dataset.nev} összes pontját az örök, heti és havi ranglistáról? A napi eredményei megmaradnak.`)) return;
      g.disabled = true;
      try { await adatbazis().collection('napi_osszes').doc(g.dataset.uid).delete(); g.closest('.amentesSor').remove(); toast('Törölve.', 'good'); } catch (e) { toast('Nem sikerült: ' + e.message, 'bad'); g.disabled = false; }
    }));
  }

  // A napi kihívás indulása előtt nem lehet eredmény.
  const ELSO_NAP = '2026-12-01';

  /** Az összesítők újraszámolása a napi eredményekből – mindenkinek vagy egy játékosnak. */
  async function ujraszamol(uid) {
    const db = adatbazis();
    const fb = window.ASTHETIC.firebaseIndit();
    const napok = [];
    for (let t = new Date(ELSO_NAP + 'T00:00:00Z').getTime(), v = new Date(Jatek.ma() + 'T00:00:00Z').getTime(); t <= v; t += 864e5) napok.push(new Date(t).toISOString().slice(0, 10));
    const osszes = new Map();
    for (let i = 0; i < napok.length; i += 20) {
      const adag = napok.slice(i, i + 20);
      const q = await Promise.all(adag.map((nap) => {
        const gy = db.collection('napi').doc(nap).collection('eredmenyek');
        return uid ? gy.doc(uid).get().then((d) => (d.exists ? [d] : [])) : gy.get().then((s) => s.docs);
      }));
      q.forEach((dokok, j) => dokok.forEach((d) => osszes.set(d.id, Profil.osszesLep(osszes.get(d.id), adag[j], d.data()))));
    }
    const irasok = [...osszes].map(([id, adat]) => ({ id, adat }));
    const regiek = uid ? [uid] : (await db.collection('napi_osszes').get()).docs.map((d) => d.id);
    for (const id of regiek) if (!osszes.has(id)) irasok.push({ id, adat: null });
    for (let i = 0; i < irasok.length; i += 400) {
      const koteg = db.batch();
      for (const { id, adat } of irasok.slice(i, i + 400)) {
        const hiv = db.collection('napi_osszes').doc(id);
        if (adat) koteg.set(hiv, { ...adat, mikor: fb.firestore.FieldValue.serverTimestamp() }); else koteg.delete(hiv);
      }
      await koteg.commit();
    }
    return osszes.size;
  }

  $('ujraszamolBtn').addEventListener('click', async () => {
    const g = $('ujraszamolBtn');
    g.disabled = true;
    try { toast(`Kész, ${await ujraszamol()} játékos összesítője frissült.`, 'good'); await orokRajzol(); } catch (e) { toast('Nem sikerült: ' + e.message, 'bad'); }
    g.disabled = false;
  });

  window.AstheticAdminJatek = { ujraszamol, orokRajzol, betolt };

  let kezdo = 'jatek';
  try { kezdo = localStorage.getItem('asthetic-admin-ful') || kezdo; } catch { /* privát mód */ }
  if (new URLSearchParams(location.search).has('dal')) kezdo = 'dalok';
  // A tartalom csak bejelentkezett adminnak tölt be.
  let indult = false;
  const indul = () => { if (!indult && Fiok.admin) { indult = true; fulValt(FULEK[kezdo] ? kezdo : 'jatek'); } };
  Fiok.kesz().then(indul);
  Fiok.figyel(indul);
})();
