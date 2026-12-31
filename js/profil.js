// Profil (profil.html): statisztika és jelvények
//
// Bejelentkezés nélkül a készüléken gyűlt adatok látszanak; bejelentkezve a
// fiókhoz tartozók, több készülékről összeadva (js/profil-adat.js).

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const P = window.AstheticProfil;
  const Fiok = window.AstheticFiok;
  const szoveg = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const szam = (n) => Number(n || 0).toLocaleString('hu-HU');
  const arany = (v) => (v && v[1] ? Math.round((v[0] / v[1]) * 100) : 0);

  let osszesitett = null;

  function fej() {
    const f = Fiok.felhasznalo;
    const s = P.helyiSorozat();
    const sorozat = s.el > 0
      ? `<p class="pfej__sorozat">${P.ikon('lang')}<span><b>${s.el} napos sorozat</b> a napi kihívásban${s.maMegvolt ? '' : ' – ma még játszanod kell, hogy megmaradjon'}</span></p>`
      : '<p class="pfej__sorozat pfej__sorozat--nincs"><span>Játssz a <a href="napi.html">napi kihívással</a>, és elindul a sorozatod.</span></p>';
    $('pFej').innerHTML = f ? `
      <span class="kavatar pfej__kep"><b>${szoveg((f.nev || '?')[0].toUpperCase())}</b>${f.kep ? `<img src="${szoveg(f.kep)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</span>
      <div class="pfej__szoveg"><h1 class="h2">${szoveg(f.nev)}</h1>${sorozat}</div>
      <div class="pfej__nev">${Fiok.becenevUrlap(f)}</div>` : `
      <div class="pfej__szoveg"><h1 class="h2">A te statisztikád</h1>${sorozat}
      <p class="pfej__le">Most csak ezen a készüléken gyűlik. Bejelentkezve minden telefonodon ugyanaz látszik, és nem vész el.</p></div>
      <button class="btn btn--accent" type="button" data-belepes>Bejelentkezés Google-fiókkal</button>`;
    if (f) Fiok.becenevKot($('pFej'));
  }

  function savok(hely, sorok) {
    hely.innerHTML = sorok.map(([nev, v, szin]) => `
      <div class="psav" style="--psz:${szin}">
        <span class="psav__nev">${nev}</span>
        <span class="psav__sav"><i style="transform:scaleX(${arany(v) / 100})"></i></span>
        <span class="psav__ertek"><b>${arany(v)}%</b> <small>${szam(v[0])}/${szam(v[1])}</small></span>
      </div>`).join('');
  }

  /** A legerősebb: csak ahol már elég kérdés volt ahhoz, hogy mondjon valamit. */
  function legjobb(sorok, legalabb = 8) {
    const jok = sorok.filter(([, v]) => v[1] >= legalabb).sort((a, b) => arany(b[1]) - arany(a[1]) || b[1][1] - a[1][1]);
    return jok[0] || null;
  }

  const evtizedNev = (e) => `${e >= 2000 ? e : e % 100}-${[0, 10, 40, 50, 70, 90].includes(e % 100) ? 'es' : 'as'} évek`;

  function rajzol() {
    fej();
    const s = P.stat();
    const o = osszesitett || {};
    $('pSzamok').innerHTML = [
      ['Eltalált dal', szam(s.jo)],
      ['Találati arány', s.kerdes ? `${arany([s.jo, s.kerdes])}%` : '–'],
      ['Leghosszabb sorozat', szam(s.legSorozat)],
      ['Lejátszott játék', szam(s.jatek)],
      ['Győzelem', szam(s.gyozelem)],
      ['Napi pontok', szam(o.pont)],
    ].map(([nev, v]) => `<div class="pszam"><b>${v}</b><span>${nev}</span></div>`).join('');

    const evek = Object.entries(s.evtized || {}).map(([e, v]) => [Number(e), v]).sort((a, b) => a[0] - b[0]);
    const evSorok = evek.map(([e, v]) => [evtizedNev(e), v, 'var(--accent)']);
    savok($('pEvtizedek'), evSorok);
    const ev = legjobb(evSorok);
    $('pEvMondat').innerHTML = ev ? `A legerősebb évtizeded: <b>${ev[0]}</b>.`
      : 'Pár játék után itt látszik majd, melyik évtizedben vagy a legerősebb.';

    const CSOP = { magyar: 'Magyar', kulfoldi: 'Külföldi', mulatos: 'Mulatós', karacsonyi: 'Karácsonyi' };
    const MOD = { klasszikus: 'Klasszikus', dalszoveg: 'Dalszöveg', idogep: 'Időgép', villam: 'Villámkör' };
    const csop = Object.entries(CSOP).filter(([k]) => (s.csoport || {})[k]).map(([k, n]) => [n, s.csoport[k], 'var(--q1)']);
    const mod = Object.entries(MOD).filter(([k]) => (s.mod || {})[k]).map(([k, n]) => [n, s.mod[k], 'var(--q3)']);
    savok($('pCsoportok'), [...csop, ...mod]);
    const cs = legjobb(csop);
    $('pCsopMondat').innerHTML = cs ? `Leginkább ezekben vagy otthon: <b>${cs[0].toLowerCase()} dalok</b>.`
      : 'Itt azt látod majd, milyen dalok és módok mennek a legjobban.';

    const j = P.jelvenyek(s);
    $('pJelvDb').textContent = `${j.filter((x) => x.nap).length}/${j.length}`;
    $('pJelvenyek').innerHTML = j.map((x) => `
      <div class="jelveny${x.nap ? ' is-megvan' : ''}">
        <span class="jelveny__ikon">${x.ikon}</span>
        <b>${x.nev}</b>
        <small>${x.le}</small>
        ${x.nap ? `<em>${x.nap.split('-').join('. ')}.</em>`
          : x.kell > 1 ? `<span class="jelveny__sav" role="img" aria-label="${x.van} / ${x.kell}"><i style="transform:scaleX(${x.van / x.kell})"></i></span><em>${szam(x.van)}/${szam(x.kell)}</em>` : '<em>Még vár rád</em>'}
      </div>`).join('');
  }

  async function frissit() {
    rajzol();
    const f = Fiok.felhasznalo;
    osszesitett = null;
    if (!f) return;
    const [, o] = await Promise.all([P.szinkron(), P.osszesitett(f.uid).catch(() => null)]);
    if (!Fiok.felhasznalo || Fiok.felhasznalo.uid !== f.uid) return;
    osszesitett = o;
    P.sorozatAtvesz(o);
    rajzol();
  }

  window.AstheticJatek.oldalOr('profil');
  frissit();
  Fiok.kesz().then(frissit);
  Fiok.figyel(frissit);
})();
