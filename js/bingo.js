// Rubik-Bingó – a képernyő.
//
// Két mód, ugyanazzal a felülettel:
//   helyi  – minden ezen a készüléken fut (js/bingo-asztal.js közvetlenül)
//   online – a szobavezető készüléke vezet, a többiek a Firestore-on át
//            látják az állapotot (js/bingo-firestore.js)
//
// „Asztal” az a készülék, amelyik vezeti a játékot: ott szól a zene, és ott
// vannak a vezetői gombok.

'use strict';

const $ = (id) => document.getElementById(id);
const B = window.AstheticBingo;
const Online = window.AstheticBingoOnline;
const Fiok = window.AstheticFiok;
window.AstheticJatek.oldalOr('bingo');

const MUNKAMENET = 'asthetic-bingo';
const HELYI_MENTES = 'asthetic-bingo-helyi';

let S = null; // a futó játék: { mod, kod, jatekosId, asztal, leiratkoz }
let N = null; // a legutóbbi állapot: { p, titkos, sajatLepes }

// apróságok

function szoveg(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function toast(uzenet, fajta = '') {
  const el = document.createElement('div');
  el.className = 'toast' + (fajta ? ' toast--' + fajta : '');
  el.textContent = uzenet;
  $('toasts').appendChild(el);
  setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 350); }, 3200);
}

function rezeg(ms = 40) {
  if (navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* nem baj */ } }
}

function hibaKiir(id, uzenet) { $(id).textContent = uzenet || ''; }

function nezet(nev) {
  document.querySelectorAll('.bview').forEach((v) => v.classList.toggle('is-active', v.id === 'bv-' + nev));
  // Játék közben az alsó fülsor eltűnik, hogy az asztal kiférjen görgetés nélkül.
  document.documentElement.classList.toggle('is-jatekban', nev === 'jatek');
}

function tarol(kulcs, ertek) {
  try {
    if (ertek === null) sessionStorage.removeItem(kulcs);
    else sessionStorage.setItem(kulcs, JSON.stringify(ertek));
  } catch { /* privát mód */ }
}
function olvas(kulcs) {
  try { return JSON.parse(sessionStorage.getItem(kulcs) || 'null'); } catch { return null; }
}

const szinAdat = (szin) => (szin === B.JOKER
  ? { nev: 'joker', hex: 'var(--b-feher)' }
  : { nev: B.SZINEK[szin].nev, hex: B.SZINEK[szin].hex });

const AVATAR_SZINEK = ['#B0603A', '#2F6B8F', '#4C7A3F', '#8A4B8F', '#A8781C', '#3E6E6A', '#A33D4F', '#5A5FA8', '#7A5A3A', '#2E7D6B'];

function avatarSzin(kulcs) {
  let h = 2166136261;
  for (const c of String(kulcs || '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return AVATAR_SZINEK[(h >>> 0) % AVATAR_SZINEK.length];
}

const kezdobetu = (nev) => (String(nev || '?').trim()[0] || '?').toUpperCase();

// Kerek profilkép; ha nincs, vagy nem töltődik be, a név kezdőbetűje látszik.
function avatar(j, osztaly = 'kavatar') {
  const kep = j && j.kep ? `<img src="${szoveg(j.kep)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  return `<span class="${osztaly}" style="--av:${avatarSzin(j && (j.id || j.nev))}"><b>${szoveg(kezdobetu(j && j.nev))}</b>${kep}</span>`;
}

// Bejelentkezve a Google-fiók nevével és képével ül le a játékos, különben a
// megadott névvel (ugyanaz, mint a Kvízcsatában).
const NEV_KULCS = 'asthetic-nev';
const profil = () => Fiok.felhasznalo || {};
function nevErteke() {
  if (profil().nev) return String(profil().nev).trim().slice(0, 20);
  const mezo = document.getElementById('bNevInput');
  return String((mezo && mezo.value) || '').trim().slice(0, 20) || 'Játékos';
}
const sajatKep = () => profil().kep || null;

// ki mit lát

const asztalE = () => Boolean(S && S.asztal);
const helyiE = () => Boolean(S && S.mod === 'helyi');

function en() {
  if (!S || helyiE() || !N) return null;
  return N.p.jatekosok.find((j) => j.id === S.jatekosId) || null;
}
const jatszomE = () => { const j = en(); return Boolean(j && !j.nezo); };
const jatszok = (p) => p.jatekosok.filter((j) => !j.nezo);
const jatekosNev = (p, id) => { const j = p.jatekosok.find((x) => x.id === id); return j ? j.nev : '?'; };

// lépések: helyben az asztalnak, online a Firestore-nak

const lepes = {
  tipp(jatekosId, tipp) {
    if (asztalE()) return Promise.resolve(S.asztal.tipp(jatekosId, tipp));
    return Online.tipp(S.kod, jatekosId, N.p.kor, tipp).then(() => true);
  },
  jelol(jatekosId, mezo) {
    if (asztalE()) return Promise.resolve(S.asztal.jelol(jatekosId, mezo));
    return Online.jelol(S.kod, jatekosId, N.p.kor, mezo).then(() => true);
  },
};

// bejelentkezés és menü

function zarMutat(f) {
  nezet('zar');
  const nincs = !f;
  $('zarSzoveg').textContent = nincs
    ? 'Ez a játékmód még zárt béta. Jelentkezz be a Google-fiókoddal.'
    : `A(z) ${f.email} fiók még nem kapott hozzáférést. Szólj az adminnak, vagy jelentkezz be egy másikkal.`;
  $('zarBelepBtn').textContent = nincs ? 'Bejelentkezés Google-fiókkal' : 'Másik fiók';
  $('zarKilepBtn').hidden = nincs;
}

function menuMutat() {
  nezet('menu');
  const f = Fiok.felhasznalo;
  $('bNevMezo').hidden = Boolean(f);
  if (!f && !$('bNevInput').value) {
    try { $('bNevInput').value = localStorage.getItem(NEV_KULCS) || ''; } catch { /* privát mód */ }
  }
  $('menuProfil').innerHTML = f ? `
    ${avatar({ id: f.uid, nev: f.nev, kep: f.kep }, 'kavatar bprofil__kep')}
    <div class="bprofil__szoveg">
      <div class="bprofil__cim">Így ülsz le az asztalhoz</div>
      <div class="bprofil__nev">${szoveg(nevErteke())}</div>
    </div>` : '';
  $('menuFiok').innerHTML = f
    ? `Bejelentkezve: ${szoveg(f.email)} · <button type="button" id="menuKilepBtn">Kijelentkezés</button>`
    : 'Google-fiókkal a profilképed is látszik a többieknél · <button type="button" id="menuBelepBtn">Bejelentkezés</button>';
  const gomb = $('menuKilepBtn');
  if (gomb) gomb.addEventListener('click', () => Fiok.kijelentkezes());
  const be = $('menuBelepBtn');
  if (be) be.addEventListener('click', async () => {
    be.disabled = true;
    try { await Fiok.bejelentkezes(); } catch (e) { hibaKiir('menuHiba', 'Nem sikerült bejelentkezni: ' + (e && e.message ? e.message : e)); }
    be.disabled = false;
  });
}

let visszaallitas = false;
function fiokValtozott() {
  if (S || visszaallitas) return;
  if (folytatas()) visszaallitas = true;
  else menuMutat();
}

$('zarBelepBtn').addEventListener('click', async () => {
  const gomb = $('zarBelepBtn');
  if (gomb.disabled) return;
  gomb.disabled = true;
  hibaKiir('zarHiba', '');
  try {
    if (Fiok.felhasznalo) await Fiok.kijelentkezes();
    await Fiok.bejelentkezes((s) => { $('zarAllapot').textContent = s; });
  } catch (e) {
    hibaKiir('zarHiba', 'Nem sikerült bejelentkezni: ' + (e && e.message ? e.message : e));
  } finally {
    gomb.disabled = false;
    $('zarAllapot').textContent = '';
  }
});
$('zarKilepBtn').addEventListener('click', () => Fiok.kijelentkezes());

function nevEllenoriz() {
  if (profil().nev) return true;
  const nev = $('bNevInput').value.trim();
  if (!nev) { hibaKiir('menuHiba', 'Előbb írd be a neved.'); $('bNevInput').focus(); return false; }
  try { localStorage.setItem(NEV_KULCS, nev); } catch { /* privát mód */ }
  return true;
}

$('ujJatekBtn').addEventListener('click', () => {
  if (!nevEllenoriz()) return;
  hibaKiir('menuHiba', '');
  helyiNevekAlap();
  beallitasValtozott();
  nezet('beallit');
  window.scrollTo(0, 0);
});

$('csatlakozNezetBtn').addEventListener('click', () => {
  if (!nevEllenoriz()) return;
  hibaKiir('menuHiba', '');
  nezet('csatlakoz');
  $('kodInput').focus();
});
$('csatlakozVisszaBtn').addEventListener('click', () => nezet('menu'));
$('beallitVisszaBtn').addEventListener('click', () => nezet('menu'));

// beállítások

const radioErtek = (nev) => (document.querySelector(`input[name="${nev}"]:checked`) || {}).value;

const FELADVANY_MEZOK = [['fArtist', 'artist'], ['fTitle', 'title'], ['fYear', 'year'], ['fLyrics', 'lyrics']];

function kivalasztottFeladvanyok() {
  return FELADVANY_MEZOK.filter(([id]) => $(id).checked).map(([, m]) => m);
}

function valasztottKategoriak() {
  return [...document.querySelectorAll('input[name="kategoria"]:checked')].map((x) => x.value);
}

let dalokCache = null;
async function dalDarabFrissit() {
  if (!dalokCache) dalokCache = await Online.dalokBetolt().catch(() => null);
  if (!dalokCache) { $('dalDarab').textContent = ''; return; }
  const b = B.tisztitBeallitas(beallitasOlvas());
  // A kategóriánkénti darabszám az évtartomány szerint, a kapcsolóktól függetlenül.
  const minden = B.tisztitBeallitas({ ...b, kategoriak: B.KATEGORIAK });
  const szamlalo = {};
  for (const d of B.szobaDalai(dalokCache, minden)) { const k = B.kategoria(d); szamlalo[k] = (szamlalo[k] || 0) + 1; }
  document.querySelectorAll('[data-kat-db]').forEach((el) => { el.textContent = szamlalo[el.dataset.katDb] || 0; });
  const db = valasztottKategoriak().length ? B.szobaDalai(dalokCache, b).length : 0;
  $('dalDarab').textContent = db ? `${db} dal felel meg a feltételeknek.` : 'Ezekkel a feltételekkel egyetlen dal sincs.';
  $('dalDarab').classList.toggle('is-hiba', !db);
}

function beallitasValtozott() {
  const helyi = radioErtek('mod') === 'helyi';
  $('helyiJatekosokMezo').hidden = !helyi;
  $('vezetoJatszikMezo').hidden = helyi;
  $('kezdesBtn').textContent = helyi ? 'Kezdjük!' : 'Szoba megnyitása';
  const f = kivalasztottFeladvanyok();
  $('evTuresMezo').hidden = !f.includes('year');
  $('sorokMezo').hidden = !f.includes('lyrics');
  dalDarabFrissit();
}

document.querySelectorAll('#bv-beallit input').forEach((el) => {
  el.addEventListener('change', beallitasValtozott);
  if (el.type === 'number') el.addEventListener('input', () => { clearTimeout(el._ido); el._ido = setTimeout(dalDarabFrissit, 250); });
});

// Az utolsó bekapcsolt feladványt és dalfajtát nem lehet kikapcsolni.
FELADVANY_MEZOK.forEach(([id]) => $(id).addEventListener('change', (e) => {
  if (!kivalasztottFeladvanyok().length) {
    e.target.checked = true;
    toast('Legalább egyféle feladvány kell.', 'warn');
  }
}));
document.querySelectorAll('input[name="kategoria"]').forEach((el) => el.addEventListener('change', (e) => {
  if (!valasztottKategoriak().length) {
    e.target.checked = true;
    toast('Legalább egy dalfajtát válassz ki.', 'warn');
  }
}));

function helyiNevSor(ertek = '') {
  const sor = document.createElement('div');
  sor.className = 'bnevek__sor';
  sor.innerHTML = `<input class="kinput" type="text" maxlength="20" placeholder="Játékos neve" value="${szoveg(ertek)}">
    <button class="bnevek__torol" type="button" aria-label="Törlés">×</button>`;
  sor.querySelector('button').addEventListener('click', () => sor.remove());
  $('helyiJatekosok').appendChild(sor);
  return sor;
}

// Az első hely mindig a bejelentkezetté, a többieket be kell írni.
function helyiNevekAlap() {
  const doboz = $('helyiJatekosok');
  const enSor = doboz.querySelector('.bnevek__sor--en');
  const enHtml = `${avatar({ id: profil().uid, nev: nevErteke(), kep: sajatKep() }, 'kavatar kavatar--kicsi')}<span>${szoveg(nevErteke())}</span><em>te</em>`;
  if (enSor) { enSor.innerHTML = enHtml; return; }
  const sor = document.createElement('div');
  sor.className = 'bnevek__sor bnevek__sor--en';
  sor.innerHTML = enHtml;
  doboz.appendChild(sor);
  helyiNevSor('');
}

$('helyiUjBtn').addEventListener('click', () => {
  if ($('helyiJatekosok').children.length >= window.AstheticBingoAsztal.MAX_JATEKOS) {
    toast(`Legfeljebb ${window.AstheticBingoAsztal.MAX_JATEKOS} játékos fér az asztalhoz.`, 'warn');
    return;
  }
  helyiNevSor('').querySelector('input').focus();
});

function beallitasOlvas() {
  const szam = (id) => { const v = $(id).value.trim(); return v === '' ? undefined : Number(v); };
  return {
    mod: radioErtek('mod'),
    feladvanyok: kivalasztottFeladvanyok(),
    kategoriak: valasztottKategoriak(),
    evTures: Number(radioErtek('evTures')),
    dalszovegSorok: Number(radioErtek('dalszovegSorok')),
    nyeres: radioErtek('nyeres'),
    maxKor: Number(radioErtek('maxKor')),
    joker: $('jokerInput').checked,
    mindenkiUtanTovabb: $('mindenkiUtanInput').checked,
    vezetoJatszik: $('vezetoJatszikInput').checked,
    valaszIdoMp: szam('idoInput'),
    kezdesMp: szam('kezdesInput'),
    evTol: szam('evTolInput'),
    evIg: szam('evIgInput'),
  };
}

$('kezdesBtn').addEventListener('click', async () => {
  const gomb = $('kezdesBtn');
  if (gomb.disabled) return;
  const beallitas = beallitasOlvas();
  hibaKiir('beallitHiba', '');

  const dalok = await Online.dalokBetolt().catch(() => null);
  if (!dalok) { hibaKiir('beallitHiba', 'A dalok adatbázisa nem érhető el.'); return; }
  const b = B.tisztitBeallitas(beallitas);
  if (!B.szobaDalai(dalok, b).length) { hibaKiir('beallitHiba', 'Ezekkel a feltételekkel egyetlen dal sincs.'); return; }

  gomb.disabled = true;
  try {
    // A dalszöveg-feladványokhoz néhány szöveget már most letöltünk.
    await Promise.race([Online.szovegElotolt(b), new Promise((kesz) => setTimeout(kesz, 4000))]);
    if (beallitas.mod === 'helyi') {
      const tobbiek = [...$('helyiJatekosok').querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);
      helyiIndit(b, [{ nev: nevErteke(), kep: sajatKep() }, ...tobbiek.map((nev) => ({ nev }))], dalok);
    } else {
      const eredmeny = await Online.szobaLetrehoz(nevErteke(), b, sajatKep());
      S = { mod: 'online', kod: eredmeny.kod, jatekosId: eredmeny.jatekosId, asztal: eredmeny.asztal };
      tarol(MUNKAMENET, { mod: 'online', kod: S.kod, jatekosId: S.jatekosId });
      figyelIndit();
      ebrenTart();
    }
  } catch (e) {
    hibaKiir('beallitHiba', e && e.message ? e.message : String(e));
  } finally { gomb.disabled = false; }
});

// játék indítása és folytatása

function helyiAsztal(beallitas, dalok) {
  return new window.AstheticBingoAsztal.Asztal({
    kod: 'HELYI',
    beallitas,
    songs: dalok,
    dalszoveg: Online.dalszoveg,
    valtozas: ({ publikus, titkos }) => {
      N = { p: publikus, titkos, sajatLepes: null };
      if (S && S.asztal) tarol(HELYI_MENTES, { publikus, titkos, tippek: S.asztal.tippek });
      rajzol();
    },
  });
}

function helyiIndit(beallitas, jatekosok, dalok) {
  const asztal = helyiAsztal({ ...beallitas, mod: 'helyi' }, dalok);
  S = { mod: 'helyi', asztal };
  tarol(MUNKAMENET, { mod: 'helyi' });
  jatekosok.forEach((j) => asztal.jatekosFelvesz(j));
  asztal.indit();
  ebrenTart();
}

// Oldalfrissítés után: ha futott játék, onnan folytatjuk.
function folytatas() {
  const m = olvas(MUNKAMENET);
  if (!m) return false;

  if (m.mod === 'helyi') {
    const mentes = olvas(HELYI_MENTES);
    if (!mentes || !mentes.publikus) { tarol(MUNKAMENET, null); return false; }
    Online.dalokBetolt().then((dalok) => {
      const asztal = helyiAsztal(mentes.publikus.beallitas, dalok);
      S = { mod: 'helyi', asztal };
      asztal.visszaallit(mentes.publikus, mentes.titkos, mentes.tippek);
      ebrenTart();
    }).catch(() => { tarol(MUNKAMENET, null); menuMutat(); });
    return true;
  }

  if (m.mod === 'online' && m.kod && m.jatekosId) {
    S = { mod: 'online', kod: m.kod, jatekosId: m.jatekosId, asztal: null };
    Online.init()
      .then(() => Online.vezetesFolytat(m.kod).catch(() => null))
      .then((asztal) => {
        if (!S) return;
        S.asztal = asztal;
        figyelIndit();
        ebrenTart();
      })
      .catch((e) => jatekVege(e.message));
    return true;
  }
  return false;
}

function figyelIndit() {
  if (S.leiratkoz) S.leiratkoz();
  S.leiratkoz = Online.figyel(S.kod, S.jatekosId, (uj) => { N = uj; rajzol(); },
    (hiba) => jatekVege(hiba && hiba.message ? hiba.message : 'A kapcsolat megszakadt.'));
}

async function csatlakozas() {
  const kod = $('kodInput').value.trim().toUpperCase();
  if (kod.length !== 4) { hibaKiir('csatlakozHiba', 'A szobakód 4 karakter.'); return; }
  const gomb = $('csatlakozBtn');
  if (gomb.disabled) return;
  gomb.disabled = true;
  hibaKiir('csatlakozHiba', '');
  $('csatlakozAllapot').textContent = 'Csatlakozás… a szobavezető most vesz fel.';
  try {
    const adat = await Online.csatlakozas(kod, nevErteke(), sajatKep());
    S = { mod: 'online', kod: adat.kod, jatekosId: adat.jatekosId, asztal: null };
    tarol(MUNKAMENET, { mod: 'online', kod: S.kod, jatekosId: S.jatekosId });
    figyelIndit();
    ebrenTart();
  } catch (e) {
    hibaKiir('csatlakozHiba', e.message);
  } finally {
    gomb.disabled = false;
    $('csatlakozAllapot').textContent = '';
  }
}
$('csatlakozBtn').addEventListener('click', csatlakozas);
$('kodInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') csatlakozas(); });

// Kilépés, a szoba megszűnése vagy kijelentkezés.
function jatekVege(uzenet) {
  if (S) {
    if (S.leiratkoz) S.leiratkoz();
    if (S.asztal) S.asztal.leallit();
  }
  if (S && S.mod === 'online') Online.vezetesLeallit();
  S = null;
  N = null;
  tarol(MUNKAMENET, null);
  tarol(HELYI_MENTES, null);
  visszaallitas = false;
  lapZar();
  zeneAll();
  elozo.kor = null;
  menuMutat();
  hibaKiir('menuHiba', uzenet || '');
}

async function kilepes() {
  if (!S) return;
  const kerdes = asztalE()
    ? (helyiE() ? 'Befejezitek a játékot?' : 'Bezárod a szobát? A játék mindenkinek véget ér.')
    : 'Kilépsz a játékból?';
  if (N && N.p.allapot !== 'vege' && !window.confirm(kerdes)) return;
  if (S.mod === 'online') await Online.kilep(S.kod).catch(() => {});
  jatekVege(null);
}
['lobbyKilepBtn', 'jKilepBtn', 'vegeKilepBtn'].forEach((id) => $(id).addEventListener('click', kilepes));

// rajzolás

const elozo = { kor: null, jelolesNyitva: null, feladvanyKulcs: null, eredmenyHtml: null };

function rajzol() {
  if (!N || !N.p || !S) return;
  const p = N.p;
  if (p.allapot === 'lobby') {
    if (helyiE()) return; // helyi játékban nincs váró
    rajzolLobby(p);
  } else if (p.allapot === 'kor' || p.allapot === 'eredmeny') {
    rajzolJatek(p);
  } else if (p.allapot === 'vege') {
    rajzolVege(p);
  }
  idoKezel(p);
  zeneKezel();
  lapFrissit();
  // Az asztal a következő körök dalszövegeit a háttérben előre letölti.
  if (asztalE() && p.allapot === 'kor' && elozo.elotoltKor !== p.kor) {
    elozo.elotoltKor = p.kor;
    Online.szovegElotolt(p.beallitas, p.hasznaltDalok);
  }
}

// váró

const NYERES_NEV = { vonal: 'egy teljes vonal', ketVonal: 'két teljes vonal', sarkok: 'a négy sarok', teli: 'a teli kártya' };

function szabalyok(b) {
  const sorok = [`Feladványok: ${b.feladvanyok.map((f) => B.FELADVANY_NEV[f]).join(', ')}`];
  if (b.feladvanyok.includes('year')) sorok.push(b.evTures ? `Évszám: ±${b.evTures} év belefér` : 'Évszám: pontosan kell');
  if (b.feladvanyok.includes('lyrics')) sorok.push(`Dalszöveg: ${b.dalszovegSorok} sor`);
  sorok.push(`Nyer: ${NYERES_NEV[b.nyeres]}${b.maxKor ? `, legfeljebb ${b.maxKor} kör` : ''}`);
  sorok.push(`${b.valaszIdoMp} mp a válaszra`);
  const dalok = [];
  if (b.kategoriak.length < B.KATEGORIAK.length) dalok.push(b.kategoriak.map((k) => B.KATEGORIA_NEV[k]).join(' + '));
  if (b.evTol > 1900 || b.evIg < 2100) dalok.push(`${b.evTol}–${b.evIg}`);
  if (dalok.length) sorok.push('Dalok: ' + dalok.join(', '));
  if (b.joker) sorok.push('Joker a keréken');
  return sorok;
}

function rajzolLobby(p) {
  nezet('lobby');
  $('lobbyKod').textContent = p.kod;
  $('lobbyLetszam').textContent = jatszok(p).length;
  $('lobbyJatekosok').innerHTML = p.jatekosok
    .map((j) => `<span class="kplayer ${j.host ? 'kplayer--host' : ''}">${avatar(j, 'kavatar kavatar--kicsi')}${j.host ? '<span class="kplayer__crown">★</span>' : ''}${szoveg(j.nev)}${j.nezo ? ' <span class="kplayer__pont">(asztal)</span>' : ''}</span>`)
    .join('');
  $('lobbyBeallitas').innerHTML = szabalyok(p.beallitas).map((s) => `<li>${szoveg(s)}</li>`).join('');
  $('inditBtn').hidden = !asztalE();
  $('lobbyHint').textContent = asztalE()
    ? 'Ezt a kódot írják be a többiek az alkalmazásban vagy az asthetic.hu/bingo oldalon'
    : 'Várunk a szobavezetőre, hogy elindítsa a játékot';
}

$('inditBtn').addEventListener('click', () => {
  hibaKiir('lobbyHiba', '');
  try { S.asztal.indit(); } catch (e) { hibaKiir('lobbyHiba', e.message); }
});

// kerék

const kerek = { szegmens: 0, szog: 0, kulcs: null };

function kerekEpit(n) {
  const seg = 360 / n;
  const pont = (fok, r) => {
    const rad = (fok * Math.PI) / 180;
    return `${(100 + r * Math.sin(rad)).toFixed(2)} ${(100 - r * Math.cos(rad)).toFixed(2)}`;
  };
  let svg = '';
  for (let i = 0; i < n; i++) {
    const szin = i === B.JOKER ? 'var(--b-feher)' : B.SZINEK[i].hex;
    svg += `<path d="M100 100 L${pont(i * seg, 99)} A99 99 0 0 1 ${pont((i + 1) * seg, 99)} Z" fill="${szin}" stroke="rgba(0,0,0,.18)" stroke-width="1"/>`;
    if (i === B.JOKER) {
      const [x, y] = pont((i + 0.5) * seg, 70).split(' ');
      svg += `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="22" fill="#9A8F7E">★</text>`;
    }
  }
  $('jKerekLap').innerHTML = svg;
  kerek.szegmens = n;
}

function kerekRajzol(p) {
  const n = p.beallitas.joker ? B.SZINEK.length + 1 : B.SZINEK.length;
  if (n !== kerek.szegmens) kerekEpit(n);
  if (p.szin === null || p.szin === undefined) return;
  const kulcs = p.kor + ':' + p.szin;
  if (kulcs === kerek.kulcs) return;
  kerek.kulcs = kulcs;

  const seg = 360 / n;
  const kozep = (p.szin + 0.5) * seg + (Math.random() - 0.5) * seg * 0.5;
  const porog = p.allapot === 'kor' && p.fazis === 'porget';
  let cel = Math.ceil(kerek.szog / 360) * 360 + (porog ? 360 * 5 : 0) - kozep;
  if (cel < kerek.szog) cel += 360;
  const lap = $('jKerekLap');
  lap.classList.toggle('is-azonnal', !porog);
  lap.style.transform = `rotate(${cel}deg)`;
  kerek.szog = cel;
}

// asztal és helyek

function miniKartya(j) {
  if (!j.kartya) return '';
  return `<span class="bmini" aria-hidden="true">${j.kartya
    .map((s, i) => `<i style="--c:${B.SZINEK[s].hex}"${j.jelolt[i] ? ' class="x"' : ''}></i>`).join('')}</span>`;
}

function helyAllapot(p, j) {
  const e = p.eredmeny;
  if (p.allapot === 'vege') return p.nyertesek.includes(j.id) ? { osztaly: 'is-nyertes', jel: '★', jelFajta: 'jo' } : {};
  if (p.allapot === 'eredmeny' && e) {
    const t = e.tippek.find((x) => x.jatekosId === j.id);
    if (!t) return {};
    return t.jo ? { osztaly: 'is-jo', jel: '✓', jelFajta: 'jo' } : { osztaly: 'is-rossz', jel: '✗', jelFajta: 'rossz' };
  }
  if ((p.bekuldtek || []).includes(j.id)) return { osztaly: 'is-kuldott', jel: '✓', jelFajta: 'kuldott' };
  return {};
}

function helyekRajzol(p) {
  let sor = jatszok(p);
  // Online a saját helyünk mindig alul van, mint egy igazi asztalnál.
  const sajat = sor.findIndex((j) => S && j.id === S.jatekosId);
  if (sajat > 0) sor = [...sor.slice(sajat), ...sor.slice(0, sajat)];

  const n = sor.length;
  const html = sor.map((j, i) => {
    const szog = Math.PI / 2 + (i * 2 * Math.PI) / Math.max(n, 1);
    const x = 50 + 39 * Math.cos(szog);
    const y = 50 + 36 * Math.sin(szog);
    const a = helyAllapot(p, j);
    const enE = S && j.id === S.jatekosId && !helyiE();
    return `<button class="bhely ${a.osztaly || ''}${enE ? ' is-en' : ''}" type="button" data-id="${szoveg(j.id)}"
        style="--x:${x.toFixed(2)}%;--y:${y.toFixed(2)}%" aria-label="${szoveg(j.nev)}">
        <span class="bhely__avatar" style="--szin:${avatarSzin(j.id)}">${szoveg(kezdobetu(j.nev))}${j.kep ? `<span class="bhely__kep"><img src="${szoveg(j.kep)}" alt="" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></span>` : ''}
          <span class="bhely__jel bhely__jel--${a.jelFajta || ''}">${a.jel || ''}</span></span>
        <span class="bhely__nev">${szoveg(j.nev)}</span>
        ${miniKartya(j)}
      </button>`;
  }).join('');
  // Csak ha tényleg változott: a profilképek újratöltése és a teljes újrarajzolás
  // gyengébb telefonon (főleg iPhone-on) akadást okozott minden állapotváltozásnál.
  if (html === helyekHtml) return;
  helyekHtml = html;
  $('jHelyek').innerHTML = html;
}
let helyekHtml = '';
$('jHelyek').addEventListener('click', (e) => {
  const el = e.target.closest('.bhely');
  if (el) helyKoppintas(el.dataset.id);
});

// Helyi játékban a névre koppintva lehet válaszolni és ikszelni; egyébként a kártyát mutatja.
function helyKoppintas(id) {
  const p = N.p;
  const e = p.eredmeny;
  const sajat = S && !helyiE() && id === S.jatekosId;
  if (helyiE() || sajat) {
    if (helyiE() && p.allapot === 'kor' && p.fazis === 'szol') {
      if ((p.bekuldtek || []).includes(id)) { toast(`${jatekosNev(p, id)} már válaszolt.`, 'warn'); return; }
      lapNyit('tipp', id);
      return;
    }
    if (p.allapot === 'eredmeny' && e && e.jogok[id] && e.jelolesek[id] === undefined) { lapNyit('jeloles', id); return; }
  }
  lapNyit('kartya', id);
}

// kártya

function kartyaRajzol(doboz, j, { jelolheto = null, kiemelt = [], onValaszt = null } = {}) {
  const kiemeltMezok = new Set(kiemelt);
  const valaszt = Array.isArray(jelolheto);
  doboz.classList.toggle('is-valaszt', valaszt);
  doboz.innerHTML = j.kartya.map((s, i) => {
    const oszt = ['bmezo'];
    if (j.jelolt[i]) oszt.push('is-x');
    if (valaszt && jelolheto.includes(i)) oszt.push('is-jelolheto');
    if (kiemeltMezok.has(i)) oszt.push('is-vonal');
    return `<button class="${oszt.join(' ')}" type="button" data-i="${i}" style="--c:${B.SZINEK[s].hex}"
      aria-label="${i + 1}. mező, ${B.SZINEK[s].nev}${j.jelolt[i] ? ', kiikszelve' : ''}"
      ${valaszt && jelolheto.includes(i) ? '' : 'tabindex="-1"'}></button>`;
  }).join('');
  if (valaszt && onValaszt) {
    doboz.querySelectorAll('.bmezo.is-jelolheto').forEach((el) => {
      el.addEventListener('click', () => onValaszt(Number(el.dataset.i)), { once: true });
    });
  }
}

function jelolesFeladat(p, jatekosId) {
  const jog = p.eredmeny.jogok[jatekosId];
  if (p.szin === B.JOKER) return 'A kerék jokert dobott: bármelyik mezőt ikszelheted!';
  const j = p.jatekosok.find((x) => x.id === jatekosId);
  const szinesek = B.jelolhetoMezok(j.kartya, j.jelolt, 'szin', p.szin).filter((i) => j.kartya[i] === p.szin);
  return szinesek.length
    ? `Ikszelj egy ${szinAdat(p.szin).nev} mezőt!`
    : `Nincs több üres ${szinAdat(p.szin).nev} meződ, bármelyiket ikszelheted.`;
}

// a játék nézete

function jelolhetE(p, id) {
  const e = p.eredmeny;
  return Boolean(p.allapot === 'eredmeny' && e && e.jogok[id] && e.jelolesek[id] === undefined);
}

function rajzolJatek(p) {
  nezet('jatek');
  if (elozo.kor !== p.kor) {
    elozo.kor = p.kor;
    elozo.feladvanyKulcs = null;
    $('jTippAllapot').textContent = '';
  }

  $('jKor').textContent = p.beallitas.maxKor ? `${p.kor}/${p.beallitas.maxKor}. kör` : `${p.kor}. kör`;
  if (p.szin !== null && p.szin !== undefined && !(p.allapot === 'kor' && p.fazis === 'porget')) {
    const sz = szinAdat(p.szin);
    $('jSzin').innerHTML = `<i style="background:${sz.hex}"></i>${p.szin === B.JOKER ? 'Joker' : sz.nev[0].toUpperCase() + sz.nev.slice(1)}`;
  } else {
    $('jSzin').innerHTML = '';
  }
  $('jKilepBtn').textContent = asztalE() && !helyiE() ? 'Bezárás' : 'Kilépés';

  kerekRajzol(p);
  helyekRajzol(p);

  const enJ = en();
  const jatszom = jatszomE();
  const bekuldtek = p.bekuldtek || [];
  const kuldtem = jatszom && bekuldtek.includes(enJ.id);
  const szol = p.allapot === 'kor' && p.fazis === 'szol';

  let uzenet = '';
  if (p.allapot === 'kor') {
    if (p.fazis === 'porget') uzenet = 'Pörög a kerék…';
    else if (helyiE()) uzenet = `Koppints a nevedre, és válaszolj! <small>${bekuldtek.length}/${jatszok(p).length} válasz</small>`;
    else if (!jatszom) uzenet = `<small>${bekuldtek.length}/${jatszok(p).length} válasz érkezett</small>`;
    else if (kuldtem) uzenet = `Beküldve ✓ <small>${bekuldtek.length}/${jatszok(p).length} válasz érkezett</small>`;
  }
  $('jUzenet').innerHTML = uzenet;
  $('jUzenet').hidden = !uzenet;

  // A feladvány: a saját telefonon válaszolni lehet, az asztalon (helyi játék,
  // nem játszó vezető) csak látszik. Csak akkor rajzoljuk újra, ha tényleg
  // változott – különben a csúszka minden állapotváltozásnál visszaugrana.
  const f = szol ? p.feladvany : null;
  const valaszolhat = Boolean(f && jatszom && !helyiE() && !kuldtem);
  const enValaszom = kuldtem && sajatValasz.kor === p.kor ? sajatValasz.valasz : null;
  const kulcs = f ? `${p.kor}:${p.hasznaltDalok.length}:${valaszolhat ? 'v' : 'n'}:${enValaszom ?? ''}` : null;
  const doboz = $('jFeladvany');
  doboz.hidden = !f;
  if (kulcs !== elozo.feladvanyKulcs) {
    elozo.feladvanyKulcs = kulcs;
    if (f) {
      doboz.innerHTML = feladvanyHtml(f, { interaktiv: valaszolhat, valasztott: enValaszom });
      if (valaszolhat) feladvanyKot(doboz, f, (valasz) => valaszKuld(enJ.id, valasz));
    } else {
      doboz.innerHTML = '';
    }
  }

  // eredmény
  $('jEredmeny').hidden = p.allapot !== 'eredmeny';
  if (p.allapot === 'eredmeny') eredmenyRajzol(p);

  // Az ikszeléshez a kártya magától felugrik; ha bezárod, a gombbal visszahozható.
  const enJelolhet = jatszom && jelolhetE(p, enJ.id);
  $('jIkszelBtn').hidden = !enJelolhet;
  if (enJelolhet && elozo.jelolesNyitva !== p.kor && !lap) {
    elozo.jelolesNyitva = p.kor;
    rezeg(60);
    lapNyit('jeloles', enJ.id);
  }

  const utolso = p.beallitas.maxKor && p.kor >= p.beallitas.maxKor;
  $('jKovetkezoBtn').hidden = !(asztalE() && p.allapot === 'eredmeny');
  $('jKovetkezoBtn').textContent = utolso ? 'Végeredmény' : 'Következő kör';
  $('jKihagyBtn').hidden = !(asztalE() && szol);
  $('jKartyamBtn').hidden = !jatszom || enJelolhet;
}

// feladvány: kérdés, dalszöveg, négy válasz vagy évszám-csúszka

const VALASZ_JEL = 'ABCD';
let sajatValasz = { kor: null, valasz: null };

function feladvanyHtml(f, { interaktiv = false, valasztott = null, helyes = null } = {}) {
  let html = `<p class="bfeladvany__kerdes">${szoveg(f.kerdes)}</p>`;
  if (f.dalszoveg && f.dalszoveg.length) {
    html += `<blockquote class="kdalszoveg kdalszoveg--kicsi bfeladvany__szoveg">${f.dalszoveg.map((s) => `<span>${szoveg(s)}</span>`).join('')}</blockquote>`;
  }
  if (f.tipus === 'year') {
    if (valasztott !== null && valasztott !== undefined) {
      return html + `<p class="bfeladvany__tipp">A tipped: <b>${szoveg(valasztott)}</b></p>`;
    }
    if (!interaktiv) return html + '<p class="bfeladvany__tipp">Mindenki a saját telefonján tekeri be az évet.</p>';
    const min = f.evMin || 1950;
    const max = f.evMax || new Date().getFullYear();
    const kozep = Math.round((min + max) / 2);
    return html + `<div class="kidogep bfeladvany__ev">
        <div class="kidogep__ev">${kozep}</div>
        <div class="kidogep__sor">
          <button class="kidogep__lep" type="button" data-lep="-1" aria-label="Egy évvel korábban">−</button>
          <input class="kidogep__csuszka" type="range" min="${min}" max="${max}" step="1" value="${kozep}" aria-label="Évszám">
          <button class="kidogep__lep" type="button" data-lep="1" aria-label="Egy évvel később">+</button>
        </div>
        <div class="kidogep__skala"><span>${min}</span><span>${max}</span></div>
        <button class="btn btn--accent kidogep__kuld" type="button">Ez az év!</button>
      </div>`;
  }
  const valaszok = f.valaszok || [];
  const hosszu = f.tipus === 'lyrics' || valaszok.some((v) => String(v).length > 26);
  return html + `<div class="kvalaszok bfeladvany__valaszok${hosszu ? ' kvalaszok--hosszu' : ''}">${valaszok.map((v, i) => {
    const oszt = [`kvalasz kvalasz--${i}`];
    if (valasztott === i) oszt.push('is-valasztott');
    if (helyes === i) oszt.push('is-helyes');
    const tilt = !interaktiv || (valasztott !== null && valasztott !== undefined);
    return `<button class="${oszt.join(' ')}" type="button" data-index="${i}" ${tilt ? 'disabled' : ''}
        aria-label="${VALASZ_JEL[i]} válasz: ${szoveg(v)}">
        <span class="kvalasz__jel" aria-hidden="true">${VALASZ_JEL[i]}</span>
        <span class="kvalasz__szoveg">${szoveg(v)}</span>
      </button>`;
  }).join('')}</div>`;
}

function feladvanyKot(doboz, f, onValasz) {
  doboz.querySelectorAll('.kvalasz[data-index]').forEach((g) => g.addEventListener('click', () => {
    if (g.disabled) return;
    doboz.querySelectorAll('.kvalasz').forEach((x) => { x.disabled = true; });
    g.classList.add('is-valasztott');
    onValasz(Number(g.dataset.index));
  }));
  const cs = doboz.querySelector('.kidogep__csuszka');
  if (!cs) return;
  const kiir = doboz.querySelector('.kidogep__ev');
  const frissit = () => {
    kiir.textContent = cs.value;
    const arany = (Number(cs.value) - Number(cs.min)) / Math.max(1, Number(cs.max) - Number(cs.min));
    cs.style.setProperty('--kitolt', (arany * 100) + '%');
  };
  cs.addEventListener('input', frissit);
  doboz.querySelectorAll('[data-lep]').forEach((g) => g.addEventListener('click', () => {
    cs.value = String(Number(cs.value) + Number(g.dataset.lep));
    frissit();
  }));
  doboz.querySelector('.kidogep__kuld').addEventListener('click', (e) => {
    e.currentTarget.disabled = true;
    cs.disabled = true;
    onValasz(Number(cs.value));
  });
  frissit();
}

async function valaszKuld(jatekosId, valasz) {
  rezeg(30);
  $('jTippAllapot').textContent = 'Küldés…';
  try {
    if (N && !helyiE() && jatekosId === S.jatekosId) sajatValasz = { kor: N.p.kor, valasz };
    const ok = await lepes.tipp(jatekosId, { valasz });
    $('jTippAllapot').textContent = ok === false ? 'Most nem küldhető.' : '';
  } catch (err) {
    $('jTippAllapot').textContent = (err && err.message) || 'Nem sikerült elküldeni.';
    elozo.feladvanyKulcs = null;
    sajatValasz = { kor: null, valasz: null };
    rajzol();
  }
}

function eredmenyRajzol(p) {
  const e = p.eredmeny;
  const f = e.feladvany || {};
  const felulbiralhat = asztalE();
  const sorok = e.tippek.map((t) => {
    const jog = e.jogok[t.jatekosId];
    const jelolt = e.jelolesek[t.jatekosId] !== undefined;
    let allas = t.jo ? (jelolt ? 'ikszelt' : 'ikszel…') : 'nem talált';
    if (!t.kuldott && !t.jo) allas = 'nem válaszolt';
    const ikszelGomb = helyiE() && jog && !jelolt
      ? `<button class="btn btn--accent btn--sm" type="button" data-ikszel="${szoveg(t.jatekosId)}">Ikszel</button>` : '';
    const felulGomb = felulbiralhat
      ? `<button class="btippek__felul" type="button" data-felul="${szoveg(t.jatekosId)}" data-jo="${t.jo ? 0 : 1}" title="${t.jo ? 'Mégsem fogadom el' : 'Mégis elfogadom'}">${t.jo ? '✗' : '✓'}</button>` : '';
    const valasz = t.kuldott
      ? `<span class="${t.jo ? 'jo' : 'rossz'}">${szoveg(t.valaszSzoveg)}</span>${t.elteres ? ` <em>(${t.elteres} év eltérés)</em>` : ''}`
      : '–';
    return `<li class="${t.jo ? 'is-jo' : ''}">
      ${avatar(p.jatekosok.find((j) => j.id === t.jatekosId) || t, 'kavatar kavatar--kicsi')}
      <span class="btippek__szoveg">
        <span class="btippek__nev">${szoveg(t.nev)}</span>
        <span class="btippek__tipp">${valasz}</span>
      </span>
      <span class="btippek__allas ${t.jo ? 'jo' : 'rossz'}">${allas}</span>
      ${ikszelGomb}${felulGomb}
    </li>`;
  }).join('');

  const kep = e.dal.videoId ? `<img src="https://i.ytimg.com/vi/${szoveg(e.dal.videoId)}/mqdefault.jpg" alt="" loading="lazy" onerror="this.remove()">` : '';
  const kat = e.dal.kategoria ? B.KATEGORIA_NEV[e.dal.kategoria] : '';
  const html = `
    <div class="bdal">
      <span class="bdal__kep">${kep}</span>
      <span class="bdal__szoveg">
        <span class="bdal__cim">${szoveg(e.dal.cim)}</span>
        <span class="bdal__eloado">${szoveg(e.dal.eloado)}</span>
        <span class="bdal__meta">${[kat, e.dal.mufaj].filter(Boolean).map(szoveg).join(' · ')}</span>
      </span>
      <span class="bdal__ev">${szoveg(e.dal.ev ?? '')}</span>
    </div>
    <p class="bmegfejtes">${szoveg(B.FELADVANY_NEV[f.tipus] || '')}: <b>${szoveg(f.helyesSzoveg ?? '')}</b></p>
    ${window.AstheticHibajelzes ? window.AstheticHibajelzes.gombHtml(e.dal) : ''}
    <ul class="btippek">${sorok}</ul>
    <p class="bsugo" id="jJelolesSugo"></p>`;
  // Ugyanazt nem rajzoljuk újra (a visszaszámláló sugója külön frissül).
  if (html === elozo.eredmenyHtml) return;
  elozo.eredmenyHtml = html;
  $('jEredmeny').innerHTML = html;
  if (window.AstheticHibajelzes) window.AstheticHibajelzes.kot($('jEredmeny'), e.dal);
  $('jEredmeny').querySelectorAll('[data-ikszel]').forEach((g) => g.addEventListener('click', () => lapNyit('jeloles', g.dataset.ikszel)));
  $('jEredmeny').querySelectorAll('[data-felul]').forEach((g) => g.addEventListener('click', () => {
    S.asztal.felulbiral(g.dataset.felul, g.dataset.jo === '1');
  }));
}

// vége

function haladasSzoveg(j, nyeres) {
  const h = B.haladas(j.jelolt, nyeres);
  if (nyeres === 'ketVonal') return `két legjobb sor: ${h}/10`;
  if (nyeres === 'sarkok') return `sarkok: ${h}/4`;
  if (nyeres === 'teli') return `${h}/25 mező`;
  return `legjobb sor: ${h}/5`;
}

function haladasMax(nyeres) {
  return { ketVonal: 10, sarkok: 4, teli: 25 }[nyeres] || 5;
}

function rajzolVege(p) {
  nezet('vege');
  lapZar();
  const nyeres = p.beallitas.nyeres;
  const nyertesek = p.jatekosok.filter((j) => p.nyertesek.includes(j.id));
  const kirakta = nyertesek.some((j) => B.nyertE(j.jelolt, nyeres));
  $('vCim').textContent = kirakta ? 'BINGÓ!' : (nyertesek.length ? 'Győzelem' : 'Vége');
  $('vCim').classList.toggle('is-sima', !kirakta);
  $('vKicker').textContent = p.uzenet || `${p.kor}. kör`;
  $('vNyertes').textContent = nyertesek.length
    ? (nyertesek.length === 1 ? `${nyertesek[0].nev} nyert!` : `${nyertesek.map((j) => j.nev).join(' és ')} holtversenyben nyert!`)
    : (p.uzenet || 'A játék véget ért.');

  const kartyak = $('vKartyak');
  kartyak.innerHTML = '';
  for (const j of nyertesek) {
    if (!j.kartya) continue;
    const doboz = document.createElement('div');
    doboz.className = 'bvege__kartya';
    doboz.innerHTML = `<div class="bvege__nyertes">${avatar(j, 'kavatar kavatar--nyertes')}<span class="bvege__korona" aria-hidden="true">♛</span></div>
      <div class="bvege__nev">${szoveg(j.nev)}</div><div class="bkartya"></div>`;
    kartyak.appendChild(doboz);
    kartyaRajzol(doboz.querySelector('.bkartya'), j, { kiemelt: B.nyeroMezok(j.jelolt, nyeres) });
  }

  const max = haladasMax(nyeres);
  const sorok = jatszok(p)
    .map((j) => ({ j, h: B.haladas(j.jelolt, nyeres), x: (j.jelolt || []).filter(Boolean).length, nyert: p.nyertesek.includes(j.id) }))
    .sort((a, b) => (b.nyert - a.nyert) || (b.h - a.h) || (b.x - a.x));
  $('vTabla').innerHTML = sorok.map(({ j, h, x, nyert }, i) => `
    <li class="btoplista__sor${nyert ? ' is-nyertes' : ''}${S && j.id === S.jatekosId ? ' is-en' : ''}" style="--kesleltet:${i * 70}ms">
      <span class="btoplista__hely">${nyert ? '♛' : i + 1}</span>
      ${avatar(j, 'kavatar')}
      <span class="btoplista__nev">${szoveg(j.nev)}<small>${x} X · ${haladasSzoveg(j, nyeres)}</small></span>
      <span class="btoplista__csik" aria-hidden="true"><i style="width:${Math.round((h / max) * 100)}%"></i></span>
    </li>`).join('');

  $('ujraBtn').hidden = !asztalE();
  $('vVarunk').textContent = asztalE() ? '' : 'Ha a szobavezető új menetet indít, maradj itt: magától indul.';
}

$('ujraBtn').addEventListener('click', () => {
  if (!asztalE()) return;
  S.asztal.ujra();
  if (helyiE()) S.asztal.indit();
});

// ikszelés a saját telefonon

$('jKovetkezoBtn').addEventListener('click', () => { if (asztalE()) S.asztal.kovetkezo(); });
$('jKihagyBtn').addEventListener('click', () => { if (asztalE()) S.asztal.dalKihagy(); });
$('jIkszelBtn').addEventListener('click', () => { const j = en(); if (j) lapNyit('jeloles', j.id); });
$('jKartyamBtn').addEventListener('click', () => { const j = en(); if (j) lapNyit('kartya', j.id); });

// alsó lap: kártya, ikszelés, helyi válaszadás

let lap = null;

function lapNyit(tipus, jatekosId = null) {
  if (!N) return;
  const p = N.p;
  lap = { tipus, jatekosId, kor: p.kor };
  const tartalom = $('bLapTartalom');
  const nev = jatekosId ? jatekosNev(p, jatekosId) : '';
  const sajat = S && !helyiE() && jatekosId === S.jatekosId;
  $('bLapIdo').textContent = '';

  if (tipus === 'tipp') {
    // Egy telefon körbeadva: a soron lévő játékos itt válaszol, aztán továbbadja.
    $('bLapCim').textContent = `${nev} válaszol`;
    const f = p.feladvany;
    tartalom.innerHTML = `<div class="bfeladvany bfeladvany--lap">${feladvanyHtml(f, { interaktiv: true })}</div>`;
    feladvanyKot(tartalom, f, (valasz) => {
      lapZar();
      lepes.tipp(jatekosId, { valasz }).then((ok) => { if (ok) toast(`${nev} válaszolt – add tovább!`, 'good'); });
    });
    $('bLapMegse').hidden = false;
    $('bLapMegse').textContent = 'Mégse';
    $('bLap').hidden = false;
    return;
  }

  if (tipus === 'jeloles' || tipus === 'kartya') {
    const j = p.jatekosok.find((x) => x.id === jatekosId);
    if (!j || !j.kartya) { lap = null; return; }
    $('bLapCim').textContent = tipus === 'jeloles'
      ? (sajat ? 'Eltaláltad!' : `${nev} ikszel`)
      : (sajat ? 'A kártyád' : `${nev} kártyája`);
    const cel = `Cél: ${NYERES_NEV[p.beallitas.nyeres]} · ${haladasSzoveg(j, p.beallitas.nyeres)}`;
    tartalom.innerHTML = `<div class="bsajat">
      ${tipus === 'jeloles' ? `<p class="bsajat__cim is-feladat">${szoveg(jelolesFeladat(p, jatekosId))}</p>` : ''}
      <div class="bkartya" id="lapKartya"></div>
      <p class="bsugo" style="text-align:center">${szoveg(cel)}</p>
    </div>`;
    lapKartyaRajzol();
    $('bLapMegse').hidden = false;
    $('bLapMegse').textContent = tipus === 'jeloles' ? 'Később' : 'Bezárás';
    $('bLap').hidden = false;
  }
}

function lapKartyaRajzol() {
  if (!lap || !N) return;
  const p = N.p;
  const j = p.jatekosok.find((x) => x.id === lap.jatekosId);
  const doboz = $('lapKartya');
  if (!j || !doboz) return;
  if (lap.tipus === 'jeloles') {
    const e = p.eredmeny;
    kartyaRajzol(doboz, j, {
      jelolheto: B.jelolhetoMezok(j.kartya, j.jelolt, e.jogok[j.id], p.szin),
      onValaszt: (mezo) => {
        rezeg();
        lapZar();
        lepes.jelol(j.id, mezo).catch((err) => toast(err.message, 'bad'));
      },
    });
  } else {
    kartyaRajzol(doboz, j, {});
  }
}

function lapZar() {
  lap = null;
  $('bLap').hidden = true;
  $('bLapTartalom').innerHTML = '';
}

// Ha a játék továbblépett, a már érvénytelen lapot bezárjuk.
function lapFrissit() {
  if (!lap || !N) return;
  const p = N.p;
  const id = lap.jatekosId;
  const ervenyes = {
    tipp: p.allapot === 'kor' && p.fazis === 'szol' && p.kor === lap.kor && !(p.bekuldtek || []).includes(id),
    jeloles: jelolhetE(p, id),
    kartya: p.allapot === 'kor' || p.allapot === 'eredmeny',
  }[lap.tipus];
  if (!ervenyes) {
    if (lap.tipus === 'tipp') toast('Lejárt az idő.', 'warn');
    lapZar();
    return;
  }
  if (lap.tipus === 'kartya') lapKartyaRajzol();
}

$('bLapMegse').addEventListener('click', lapZar);
$('bLap').addEventListener('click', (e) => { if (e.target === $('bLap') && lap) lapZar(); });

// idő

const ido = { azon: null, veg: null };

function idoKezel(p) {
  if (p.idoAzon === ido.azon) return;
  ido.azon = p.idoAzon;
  ido.veg = p.hatralevoMs === null || p.hatralevoMs === undefined ? null : Date.now() + p.hatralevoMs;
  idoFrissit();
}

function idoFrissit() {
  if (!N || !N.p) return;
  const p = N.p;
  const mp = ido.veg === null ? null : Math.max(0, Math.ceil((ido.veg - Date.now()) / 1000));
  let agy = '–';
  if (p.allapot === 'kor' && p.fazis === 'porget') agy = '?';
  else if (mp !== null && (p.allapot === 'kor' || p.allapot === 'eredmeny')) agy = String(mp);
  else if (p.allapot === 'eredmeny') agy = '✓';
  // 250 ms-onként fut: csak a ténylegesen változott szöveget írjuk ki.
  irj($('jIdo'), agy);
  $('jKerek').classList.toggle('is-keves', p.fazis === 'szol' && mp !== null && mp <= 5);
  if (lap && (lap.tipus === 'tipp' || lap.tipus === 'jeloles')) irj($('bLapIdo'), mp === null ? '' : mp + ' mp');

  const sugo = $('jJelolesSugo');
  if (sugo) {
    const e = p.eredmeny;
    const hatra = e && Object.keys(e.jogok).filter((id) => e.jelolesek[id] === undefined).length;
    irj(sugo, p.allapot === 'eredmeny' && hatra && mp !== null
      ? `Ikszelésre még ${mp} mp, utána a gép választ helyettük.`
      : '');
  }
}

function irj(el, szovegErtek) {
  if (el && el.textContent !== szovegErtek) el.textContent = szovegErtek;
}
setInterval(idoFrissit, 250);

// zene: csak az asztalon szól

let lejatszo = null;
let lejatszoKesz = false;
let varakozoVideo = null;
let aktualisZene = null;
let hangEllenorzo = null;

function ytBetolt() {
  if (window.YT || document.getElementById('ytApi')) return;
  const s = document.createElement('script');
  s.id = 'ytApi';
  s.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(s);
}

window.onYouTubeIframeAPIReady = () => {
  lejatszo = new YT.Player('bYt', {
    host: 'https://www.youtube-nocookie.com',
    width: '200', height: '120',
    playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, fs: 0, iv_load_policy: 3 },
    events: {
      onReady: () => {
        lejatszoKesz = true;
        if (varakozoVideo) { const v = varakozoVideo; varakozoVideo = null; zeneIndit(v.videoId, v.kezdes); }
      },
      onStateChange: (e) => { if (e.data === 1) $('jHangGomb').hidden = true; },
      onError: () => { if (asztalE()) toast('Ez a videó nem játszható le, kérj másik dalt.', 'bad'); },
    },
  });
};

function zeneIndit(videoId, kezdesMp) {
  ytBetolt();
  if (!lejatszo || !lejatszoKesz) { varakozoVideo = { videoId, kezdes: kezdesMp }; return; }
  try { lejatszo.loadVideoById({ videoId, startSeconds: kezdesMp || 0 }); lejatszo.playVideo(); } catch { /* még nem kész */ }
  hangFigyel();
}

function hangFigyel() {
  clearTimeout(hangEllenorzo);
  hangEllenorzo = setTimeout(() => {
    let szol = false;
    try { szol = lejatszo.getPlayerState() === 1; } catch { /* nem tudjuk */ }
    $('jHangGomb').hidden = szol || !(N && (N.p.fazis === 'szol' || N.p.allapot === 'eredmeny'));
  }, 1600);
}

function zeneFolytat() {
  if (!lejatszo || !lejatszoKesz) return;
  try { if (lejatszo.getPlayerState() !== 1) { lejatszo.playVideo(); hangFigyel(); } } catch { /* nem baj */ }
}

function zeneAll() {
  clearTimeout(hangEllenorzo);
  $('jHangGomb').hidden = true;
  if (lejatszo && lejatszoKesz) { try { lejatszo.pauseVideo(); } catch { /* nem baj */ } }
}

function zeneKezel() {
  if (!asztalE() || !N) return;
  const p = N.p;
  const t = N.titkos;
  const f = p.feladvany;
  const kerdesAlatt = p.allapot === 'kor' && p.fazis === 'szol' && !(f && f.tipus === 'lyrics');
  const szolnia = (kerdesAlatt || p.allapot === 'eredmeny') && t && t.kor === p.kor && t.videoId;
  if (p.allapot === 'kor') ytBetolt();
  if (!szolnia) { zeneAll(); return; }
  if (t.zeneAzon !== aktualisZene) {
    aktualisZene = t.zeneAzon;
    zeneIndit(t.videoId, t.kezdesMp);
  } else {
    zeneFolytat();
  }
}

$('jHangGomb').addEventListener('click', () => {
  $('jHangGomb').hidden = true;
  try { lejatszo.playVideo(); } catch { /* nincs mit tenni */ }
});

// indulás

let ebrenTarto = null;
async function ebrenTart() {
  if (!('wakeLock' in navigator) || ebrenTarto || document.visibilityState !== 'visible') return;
  try {
    ebrenTarto = await navigator.wakeLock.request('screen');
    ebrenTarto.addEventListener('release', () => { ebrenTarto = null; });
  } catch { /* nem támogatott */ }
}
document.addEventListener('visibilitychange', () => { if (S) ebrenTart(); });

(async function indulas() {
  menuMutat();
  await Fiok.kesz();
  Fiok.figyel(fiokValtozott);
  fiokValtozott();
})();
