// Hibás dal jelzése
//
// A kör végén (Kvízcsata, Rubik-Bingó, napi kihívás) látszik, melyik
// csoportba tartozik a dal: magyar, külföldi, mulatós vagy karácsonyi. Ha
// rossz helyen van, bárki jelezheti – a jelzés a hibajelzesek gyűjteménybe
// kerül, és az admin oldalon (admin.html) egy kattintással javítható.
// Az admin a játékból közvetlenül a dal szerkesztőjébe is átugorhat.
//
// A jelzést a bejelentkezett (vagy névtelenül belépett) felhasználó írja a
// Firestore-ba; olvasni és törölni csak az adminok tudják (firestore.rules).

(function () {
  'use strict';

  const CSOPORTOK = { magyar: 'magyar', kulfoldi: 'külföldi', mulatos: 'mulatós', karacsonyi: 'karácsonyi' };
  const MAS_HIBAK = { rosszDal: 'Más dal szól / rossz videó', rosszEv: 'Rossz az évszám', rosszNev: 'Elírt cím vagy előadó' };
  const KULDOTT = 'asthetic-hibajelzesek';

  const szoveg = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function kategoria(dal) {
    if (dal.kategoria && CSOPORTOK[dal.kategoria]) return dal.kategoria;
    if (dal.mufaj === 'Karácsonyi') return 'karacsonyi';
    if (dal.mufaj === 'Mulatós') return 'mulatos';
    return dal.nyelv === 'hu' ? 'magyar' : 'kulfoldi';
  }

  function kuldottek() {
    try { return new Set(JSON.parse(localStorage.getItem(KULDOTT) || '[]')); } catch { return new Set(); }
  }
  function kuldottnekJelol(kulcs) {
    try {
      const s = kuldottek();
      s.add(kulcs);
      localStorage.setItem(KULDOTT, JSON.stringify([...s].slice(-300)));
    } catch { /* privát mód */ }
  }

  const fiok = () => window.AstheticFiok || null;
  const adminE = () => Boolean(fiok() && fiok().admin);
  // Az alkalmazásban a böngészőben nyílik: helyben megnyitva kilépnénk a futó játékból.
  const adminLink = (id) => `${window.ASTHETIC && window.ASTHETIC.natív ? 'https://asthetic.hu/admin' : 'admin.html'}?dal=${encodeURIComponent(id)}`;

  /** A dal csoportja, egy „rossz helyen van?” gomb, és adminnak egy javítás-link. */
  function gombHtml(dal) {
    if (!dal || dal.id === undefined || dal.id === null) return '';
    const kat = kategoria(dal);
    const mar = kuldottek().has(String(dal.id));
    return `<div class="hjelzes" data-hjelzes>
      <div class="hjelzes__sor">
        <span class="hjelzes__csoport">Csoport: <b>${szoveg(CSOPORTOK[kat])}</b>${dal.mufaj ? ` · ${szoveg(dal.mufaj)}` : ''}</span>
        <button type="button" class="hjelzes__gomb" data-hj-nyit ${mar ? 'disabled' : ''}>${mar ? 'Jelezve ✓' : 'Hibás?'}</button>
        ${adminE() ? `<a class="hjelzes__gomb hjelzes__gomb--admin" href="${adminLink(dal.id)}" target="_blank" rel="noopener">Javítás</a>` : ''}
      </div>
      <div class="hjelzes__panel" hidden>
        <span class="hjelzes__kerdes">Hova való ez a dal?</span>
        <div class="hjelzes__valasztok">
          ${Object.entries(CSOPORTOK).filter(([k]) => k !== kat).map(([k, n]) => `<button type="button" data-hj-csoport="${k}">${n}</button>`).join('')}
        </div>
        <span class="hjelzes__kerdes">Vagy más a baj?</span>
        <div class="hjelzes__valasztok">
          ${Object.entries(MAS_HIBAK).map(([k, n]) => `<button type="button" data-hj-mas="${k}">${n}</button>`).join('')}
        </div>
      </div>
      <p class="hjelzes__allapot" role="status"></p>
    </div>`;
  }

  async function firestore() {
    const fb = window.firebase;
    if (!fb || !fb.firestore || !window.ASTHETIC) throw new Error('A jelzés most nem küldhető el.');
    window.ASTHETIC.firebaseIndit();
    // Megvárjuk, amíg a mentett bejelentkezés visszaáll – különben a névtelen
    // belépés felülírná a Google-fiókot.
    if (fiok()) await fiok().kesz();
    const auth = fb.auth();
    if (!auth.currentUser) await auth.signInAnonymously();
    return fb.firestore();
  }

  async function kuld(dal, { javaslat = null, hiba = null }) {
    const db = await firestore();
    const f = fiok() && fiok().felhasznalo;
    await db.collection('hibajelzesek').add({
      dalId: Number(dal.id),
      eloado: String(dal.eloado ?? dal.artist ?? '').slice(0, 200),
      cim: String(dal.cim ?? dal.title ?? '').slice(0, 200),
      ev: Number.isFinite(Number(dal.ev ?? dal.year)) ? Number(dal.ev ?? dal.year) : null,
      mufaj: dal.mufaj || null,
      jelenlegi: kategoria(dal),
      javaslat,
      hiba,
      nev: f ? String(f.nev || '').slice(0, 40) : null,
      uid: window.firebase.auth().currentUser.uid,
      mikor: window.firebase.firestore.FieldValue.serverTimestamp(),
    });
  }

  function kot(doboz, dal) {
    const hely = doboz && doboz.querySelector('[data-hjelzes]');
    if (!hely || !dal) return;
    const panel = hely.querySelector('.hjelzes__panel');
    const allapot = hely.querySelector('.hjelzes__allapot');
    const nyit = hely.querySelector('[data-hj-nyit]');
    nyit.addEventListener('click', () => { panel.hidden = !panel.hidden; });
    hely.querySelectorAll('[data-hj-csoport],[data-hj-mas]').forEach((g) => g.addEventListener('click', async () => {
      hely.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      allapot.textContent = 'Küldés…';
      try {
        await kuld(dal, { javaslat: g.dataset.hjCsoport || null, hiba: g.dataset.hjMas || null });
        kuldottnekJelol(String(dal.id));
        panel.hidden = true;
        nyit.textContent = 'Jelezve ✓';
        allapot.textContent = adminE() ? 'Elküldve – az admin oldalon a Hibajelzések között látod.' : 'Köszi! Az admin megnézi és kijavítja.';
      } catch (e) {
        allapot.textContent = 'Nem sikerült: ' + (e && e.message ? e.message : e);
        hely.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      }
    }));
  }

  window.AstheticHibajelzes = { gombHtml, kot, kategoria, CSOPORTOK, MAS_HIBAK };
})();
