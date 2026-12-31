// Admin: a dallista szerkesztése
//
// A lista a Firestore-ban van (dalok/lista, JSON-szövegként), a játékok
// onnan olvassák (js/dalok.js). Itt a teljes lista a memóriában szerkeszthető,
// és a „Mentés” egyszerre írja ki. Mentés előtt az előző változat a
// dalok_mentesek gyűjteménybe kerül, és onnan visszaállítható.
//
// Írni csak a két admin fiók tud – ezt a firestore.rules dönti el, nem ez a fájl.

'use strict';

const $ = (id) => document.getElementById(id);
const Fiok = window.AstheticFiok;

const OLDALMERET = 60;
const ELSO_EV = 1900;
const UTOLSO_EV = 2100;

let lista = [];            // a szerkesztett lista
let eredeti = new Map();   // id → a legutóbb mentett állapot JSON-ja (a változások jelöléséhez)
let meta = {};             // verzio, kovetkezoId, frissitve, modosito
let elozmeny = [];         // a lista korábbi állapotai (visszavonáshoz)
const jelolt = new Set();  // a kijelölt dalok id-i
const halott = new Set();  // a videó-ellenőrzésen kiesett dalok id-i
let lathato = OLDALMERET;
let szerkesztett = null;   // a szerkesztőben nyitott dal id-ja (új dalnál null)

// apróságok

function szoveg(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function toast(uzenet, fajta = '') {
  const el = document.createElement('div');
  el.className = 'toast' + (fajta ? ' toast--' + fajta : '');
  el.textContent = uzenet;
  $('toasts').appendChild(el);
  setTimeout(() => { el.classList.add('is-out'); setTimeout(() => el.remove(), 350); }, 3400);
}

function nezet(nev) {
  document.querySelectorAll('.aview').forEach((v) => v.classList.toggle('is-active', v.id === 'av-' + nev));
}

const ekezetNelkul = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function videoAzonosito(szovegErtek) {
  const v = String(szovegErtek || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.slice(1).split('/')[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(id)) return id;
    }
    if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
      const q = url.searchParams.get('v');
      if (q && /^[A-Za-z0-9_-]{11}$/.test(q)) return q;
      const m = url.pathname.match(/\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
      if (m) return m[1];
    }
  } catch { /* nem link */ }
  return null;
}

const valtozottE = (d) => eredeti.get(d.id) !== JSON.stringify(d);

/** Mi változott a legutóbbi mentés óta. */
function valtozasok() {
  const idk = new Set(lista.map((d) => d.id));
  let uj = 0;
  let mod = 0;
  for (const d of lista) { if (!eredeti.has(d.id)) uj++; else if (valtozottE(d)) mod++; }
  const torolt = [...eredeti.keys()].filter((id) => !idk.has(id)).length;
  return { uj, mod, torolt, osszes: uj + mod + torolt };
}

/** Minden módosítás ezen megy át: előtte eltesszük az állapotot, hogy visszavonható legyen. */
function modosit(nev, muvelet) {
  elozmeny.push({ nev, lista: lista.map((d) => ({ ...d })) });
  if (elozmeny.length > 30) elozmeny.shift();
  muvelet();
  const idk = new Set(lista.map((d) => d.id));
  for (const id of [...jelolt]) if (!idk.has(id)) jelolt.delete(id);
  metaKiir();
  jelzesekRajzol();
  rajzol();
}

function visszavon() {
  const e = elozmeny.pop();
  if (!e) return;
  lista = e.lista;
  jelolt.clear();
  metaKiir();
  jelzesekRajzol();
  rajzol();
  toast('Visszavonva: ' + e.nev);
}

// Belépés

function zar(szovegErtek, belepGomb) {
  nezet('zar');
  $('zarSzoveg').textContent = szovegErtek;
  $('zarBelepBtn').hidden = !belepGomb;
}

let betoltve = false;
function fiokValtozott(f) {
  if (!f) { zar('A dallistát csak az adminok szerkeszthetik. Jelentkezz be a Google-fiókoddal.', true); return; }
  if (!f.admin) { zar(`A(z) ${f.email} fióknak nincs admin jogosultsága.`, false); return; }
  nezet('lista');
  if (!betoltve) { betoltve = true; betolt().then(() => { jelzesekBetolt(); urlDalNyit(); }); }
}

$('zarBelepBtn').addEventListener('click', async () => {
  const gomb = $('zarBelepBtn');
  gomb.disabled = true;
  $('zarHiba').textContent = '';
  try { await Fiok.bejelentkezes(); } catch (e) { $('zarHiba').textContent = 'Nem sikerült: ' + (e.message || e); }
  gomb.disabled = false;
});

// Betöltés és mentés

async function betolt() {
  $('aMeta').textContent = 'Betöltés…';
  try {
    const { lista: l, meta: m } = await window.AstheticDalok.betoltReszletesen({ friss: true });
    listaBeallit(l, m);
  } catch (e) {
    $('aMeta').textContent = 'Nem sikerült betölteni: ' + e.message;
  }
}

function listaBeallit(l, m) {
  lista = l.map((d) => ({ ...d }));
  eredeti = new Map(lista.map((d) => [d.id, JSON.stringify(d)]));
  meta = m || {};
  elozmeny = [];
  jelolt.clear();
  lathato = OLDALMERET;
  metaKiir();
  rajzol();
  karacsonyHirFrissit();
}

function metaKiir() {
  const reszek = [`${lista.length} dal`];
  if (meta.forras === 'beepitett') reszek.push('még a beépített lista – az első mentéssel kerül fel');
  else if (meta.frissitve && meta.frissitve.toDate) {
    const d = meta.frissitve.toDate();
    reszek.push(`utoljára mentve: ${d.toLocaleString('hu-HU', { dateStyle: 'medium', timeStyle: 'short' })}${meta.modosito ? ' · ' + meta.modosito : ''}`);
  }
  $('aMeta').textContent = reszek.join(' · ');
}

function kovetkezoId() {
  const maxId = lista.reduce((m, d) => Math.max(m, Number(d.id) || 0), 0);
  return Math.max(maxId + 1, Number(meta.kovetkezoId) || 0);
}

async function ment() {
  const gomb = $('mentesBtn');
  if (gomb.disabled) return;
  const v = valtozasok();
  if (!v.osszes) return;
  if (v.torolt >= 20 && !window.confirm(`Ezzel a mentéssel ${v.torolt} dal kikerül a listából. Mehet? (A mostani változat a korábbi mentések közé kerül.)`)) return;
  gomb.disabled = true;
  const fb = window.ASTHETIC.firebaseIndit();
  const db = fb.firestore();
  const hiv = db.collection('dalok').doc('lista');
  const betoltottVerzio = Number(meta.verzio) || 0;
  const rendezett = lista.slice().sort((a, b) => a.id - b.id);
  const kovId = kovetkezoId();

  try {
    await db.runTransaction(async (tr) => {
      const most = await tr.get(hiv);
      const mostani = most.exists ? most.data() : null;
      if ((Number(mostani && mostani.verzio) || 0) !== betoltottVerzio) {
        throw new Error('Közben valaki más is mentett. Töltsd újra az oldalt, különben felülírnád a módosításait.');
      }
      if (mostani) {
        tr.set(db.collection('dalok_mentesek').doc(`v${mostani.verzio || 0}-${Date.now()}`), {
          ...mostani,
          archivalva: fb.firestore.FieldValue.serverTimestamp(),
        });
      }
      tr.set(hiv, {
        json: JSON.stringify(rendezett),
        darab: rendezett.length,
        verzio: betoltottVerzio + 1,
        kovetkezoId: kovId,
        frissitve: fb.firestore.FieldValue.serverTimestamp(),
        modosito: (Fiok.felhasznalo && Fiok.felhasznalo.email) || '',
      });
    });
    toast(`Mentve – ${rendezett.length} dal. A játékok mostantól ebből dolgoznak.`, 'good');
    // A már kijavított jelzéseket a mentés után töröljük.
    for (const azon of [...alkalmazottJelzesek]) await jelzesTorol(azon).catch(() => {});
    jelzesekRajzol();
    const friss = await window.AstheticDalok.betoltReszletesen({ friss: true });
    listaBeallit(friss.lista, friss.meta);
  } catch (e) {
    toast(e.message || 'Nem sikerült menteni.', 'bad');
  }
  gomb.disabled = false;
}
$('mentesBtn').addEventListener('click', ment);
$('visszavonBtn').addEventListener('click', visszavon);

window.addEventListener('beforeunload', (e) => {
  if (valtozasok().osszes) { e.preventDefault(); e.returnValue = ''; }
});

// Csoportok: ugyanaz a felosztás, mint a játékokban (magyar, külföldi,
// mulatós, karácsonyi). A „gyanús” szűrő azokat mutatja, amelyek csoportja
// valószínűleg rossz – pl. karácsonyinak jelölt, de a címe alapján nem az.

const CSOPORT_NEV = { magyar: 'magyar', kulfoldi: 'külföldi', mulatos: 'mulatós', karacsonyi: 'karácsonyi' };

function csoport(d) {
  if (d.mufaj === 'Karácsonyi') return 'karacsonyi';
  if (d.mufaj === 'Mulatós') return 'mulatos';
  return d.nyelv === 'hu' ? 'magyar' : 'kulfoldi';
}

/** A dal átrakása egy másik csoportba. (A műfajt nem töröljük: üresen a beépített listából visszajönne.) */
function csoportBeallit(d, cel) {
  if (cel === 'mulatos') { d.mufaj = 'Mulatós'; d.nyelv = 'hu'; return; }
  if (cel === 'karacsonyi') { d.mufaj = 'Karácsonyi'; return; }
  if (d.mufaj === 'Mulatós' || d.mufaj === 'Karácsonyi') d.mufaj = 'Pop';
  d.nyelv = cel === 'magyar' ? 'hu' : 'egyeb';
}

const KARACSONYI_SZO = /christmas|xmas|x-mas|karácsony|karacsony|santa|jingle|mistletoe|sleigh|reindeer|snow|winter|noel|navidad|feliz|holly|silent night|joy to the world|merry|december|jézus|szenteste|mennyből|kis karácsony|fenyő|mikulás|ünnep|angyal|bells|let it snow|rudolph/i;
const BIZTOS_KARACSONYI = /christmas|xmas|x-mas|karácsony|karacsony|santa claus|jingle bell|mikulás|szenteste|rudolph/i;

// Előadók, akiknek a dalai közt magyar és külföldi is van – ott valamelyik tévesen lehet besorolva.
let ketnyelvu = new Set();

function gyanusOka(d) {
  const cim = `${d.title} ${d.titleOriginal || ''}`;
  const k = csoport(d);
  if (k === 'karacsonyi' && !KARACSONYI_SZO.test(cim) && !beepitettKaracsonyi.has(d.videoId)) return 'karácsonyinak jelölt, de a címe nem az';
  if (k !== 'karacsonyi' && BIZTOS_KARACSONYI.test(cim)) return 'karácsonyi a címe, de nem karácsonyiként szerepel';
  if (k === 'mulatos' && d.nyelv !== 'hu') return 'mulatós, de nem magyar';
  if (d.nyelv !== 'hu' && /[őű]/i.test(`${d.artist} ${cim}`)) return 'ő/ű betű van benne, mégis külföldi';
  if (d.nyelv !== 'hu' && ketnyelvu.has(ekezetNelkul(d.artist))) return 'az előadó más dala magyarként szerepel';
  return null;
}

function hianyossag(d) {
  if (!d.videoId) return 'nincs videó';
  if (!d.artist || !d.title) return 'nincs előadó vagy cím';
  if (!Number.isInteger(d.year)) return 'nincs év';
  if (!d.mufaj) return 'nincs műfaj';
  return null;
}

/** Ugyanaz a dal többször: egyező videó, vagy egyező előadó és cím (írásjelek nélkül). */
function ismetlodok() {
  const tiszta = (s) => ekezetNelkul(s).replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[^a-z0-9]+/g, '');
  const hol = new Map();
  const ki = new Map();
  for (const d of lista) {
    const cim = tiszta(d.title);
    for (const kulcs of ['v:' + d.videoId, cim ? `s:${tiszta(d.artist)}|${cim}` : null]) {
      if (!kulcs) continue;
      const elozo = hol.get(kulcs);
      if (elozo && elozo !== d) { ki.set(d.id, elozo); if (!ki.has(elozo.id)) ki.set(elozo.id, d); } else hol.set(kulcs, d);
    }
  }
  return ki;
}

// Hibajelzések (hibajelzesek gyűjtemény, js/hibajelzes.js)

let jelzesek = [];
const alkalmazottJelzesek = new Set();
const jelzettDalok = () => new Set(jelzesek.map((j) => j.dalId));
const HIBA_NEV = { rosszDal: 'más dal szól / rossz videó', rosszEv: 'rossz az évszám', rosszNev: 'elírt cím vagy előadó' };

async function jelzesekBetolt() {
  try {
    const db = window.ASTHETIC.firebaseIndit().firestore();
    const q = await db.collection('hibajelzesek').orderBy('mikor', 'desc').limit(300).get();
    jelzesek = [];
    q.forEach((d) => jelzesek.push({ azon: d.id, ...d.data() }));
  } catch (e) {
    $('jelzesLista').innerHTML = `<li class="kures">Nem sikerült betölteni: ${szoveg(e.message)}</li>`;
    $('jelzesek').hidden = false;
    return;
  }
  jelzesekRajzol();
  rajzol();
}

function jelzesekRajzol() {
  const doboz = $('jelzesLista');
  $('jelzesek').hidden = !jelzesek.length;
  $('jelzesDb').hidden = !jelzesek.length;
  $('jelzesDb').textContent = jelzesek.length;
  doboz.innerHTML = jelzesek.map((j) => {
    const dal = lookup(j.dalId);
    const most = dal ? csoport(dal) : j.jelenlegi;
    const mikor = j.mikor && j.mikor.toDate ? j.mikor.toDate().toLocaleString('hu-HU', { dateStyle: 'short', timeStyle: 'short' }) : '';
    const alkalmazva = alkalmazottJelzesek.has(j.azon) || (j.javaslat && most === j.javaslat);
    const mit = j.javaslat
      ? `${szoveg(CSOPORT_NEV[j.jelenlegi] || j.jelenlegi)} → <b>${szoveg(CSOPORT_NEV[j.javaslat] || j.javaslat)}</b>`
      : `<b>${szoveg(HIBA_NEV[j.hiba] || j.hiba || 'hiba')}</b>`;
    return `<li class="ajelzes${alkalmazva ? ' is-kesz' : ''}">
      <span class="ajelzes__szoveg">
        <span class="ajelzes__dal">${szoveg(j.cim)} <small>– ${szoveg(j.eloado)}${j.ev ? ' · ' + szoveg(j.ev) : ''}</small></span>
        <span class="ajelzes__mit">${mit}${j.nev ? ` · jelezte: ${szoveg(j.nev)}` : ''}${mikor ? ' · ' + mikor : ''}${dal ? '' : ' · <em>ez a dal már nincs a listában</em>'}</span>
      </span>
      <span class="ajelzes__gombok">
        ${j.javaslat && dal && !alkalmazva ? `<button class="btn btn--accent btn--sm" type="button" data-atrak="${szoveg(j.azon)}">Átrakom</button>` : ''}
        ${dal ? `<button class="btn btn--outline btn--sm" type="button" data-nyit="${dal.id}">Szerkesztés</button>` : ''}
        <button class="btn btn--ghost btn--sm" type="button" data-elvet="${szoveg(j.azon)}" title="A jelzés törlése">${alkalmazva ? 'Kész ✓' : 'Elvetés'}</button>
      </span>
    </li>`;
  }).join('');
  doboz.querySelectorAll('[data-nyit]').forEach((g) => g.addEventListener('click', () => szerkNyit(Number(g.dataset.nyit))));
  doboz.querySelectorAll('[data-atrak]').forEach((g) => g.addEventListener('click', () => {
    const j = jelzesek.find((x) => x.azon === g.dataset.atrak);
    const dal = j && lookup(j.dalId);
    if (!dal) return;
    alkalmazottJelzesek.add(j.azon);
    modosit(`${dal.title} áthelyezése`, () => csoportBeallit(dal, j.javaslat));
    toast(`${dal.title}: mostantól ${CSOPORT_NEV[j.javaslat]} – ne felejtsd el menteni.`, 'good');
  }));
  doboz.querySelectorAll('[data-elvet]').forEach((g) => g.addEventListener('click', async () => {
    g.disabled = true;
    try {
      await jelzesTorol(g.dataset.elvet);
      jelzesekRajzol();
      rajzol();
    } catch (e) { toast('Nem sikerült: ' + e.message, 'bad'); g.disabled = false; }
  }));
}

const lookup = (id) => lista.find((d) => d.id === Number(id)) || null;

async function jelzesTorol(azon) {
  await window.ASTHETIC.firebaseIndit().firestore().collection('hibajelzesek').doc(azon).delete();
  jelzesek = jelzesek.filter((j) => j.azon !== azon);
  alkalmazottJelzesek.delete(azon);
}

$('jelzesFrissitBtn').addEventListener('click', jelzesekBetolt);

// Lista

let elemzes = { ismetlodo: new Map(), jelzett: new Set() };

function elemez() {
  const nyelvek = new Map();
  for (const d of lista) {
    const k = ekezetNelkul(d.artist);
    nyelvek.set(k, (nyelvek.get(k) || new Set()).add(d.nyelv));
  }
  ketnyelvu = new Set([...nyelvek].filter(([, ny]) => ny.size > 1).map(([k]) => k));
  elemzes = { ismetlodo: ismetlodok(), jelzett: jelzettDalok() };
}

const SZUROK = {
  magyar: (d) => csoport(d) === 'magyar',
  kulfoldi: (d) => csoport(d) === 'kulfoldi',
  mulatos: (d) => csoport(d) === 'mulatos',
  karacsonyi: (d) => csoport(d) === 'karacsonyi',
  jelzett: (d) => elemzes.jelzett.has(d.id),
  gyanus: (d) => Boolean(gyanusOka(d)),
  ismetlodo: (d) => elemzes.ismetlodo.has(d.id),
  hianyos: (d) => Boolean(hianyossag(d)),
  halott: (d) => halott.has(d.id),
  valtozott: valtozottE,
};

const aktivSzuro = () => (document.querySelector('input[name="nyelvSzuro"]:checked') || {}).value || '';

function szurt() {
  const szavak = ekezetNelkul($('kereso').value.trim()).split(/\s+/).filter(Boolean);
  const szuro = SZUROK[aktivSzuro()];
  const mufaj = $('mufajSzuro').value;
  const rend = $('rendezes').value;
  let l = lista.filter((d) => {
    if (szuro && !szuro(d)) return false;
    if (mufaj && d.mufaj !== mufaj) return false;
    if (!szavak.length) return true;
    const hol = ekezetNelkul(`${d.artist} ${d.title} ${d.titleOriginal || ''} ${d.year} ${d.videoId} ${d.mufaj || ''}`);
    return szavak.every((sz) => hol.includes(sz));
  });
  const hu = (a, b) => String(a).localeCompare(String(b), 'hu');
  // Az ismétlődő dalok egymás mellé kerülnek, hogy össze lehessen vetni őket.
  if (aktivSzuro() === 'ismetlodo') l.sort((a, b) => hu(a.title, b.title) || hu(a.artist, b.artist));
  else if (rend === 'id') l.sort((a, b) => b.id - a.id);
  else if (rend === 'eloado') l.sort((a, b) => hu(a.artist, b.artist) || hu(a.title, b.title));
  else if (rend === 'ev') l.sort((a, b) => a.year - b.year || hu(a.artist, b.artist));
  else if (rend === 'evCsokk') l.sort((a, b) => b.year - a.year || hu(a.artist, b.artist));
  return l;
}

function rajzol({ csakSzures = false } = {}) {
  if (!csakSzures) { elemez(); szamlalok(); }
  const l = szurt();
  $('talalat').textContent = l.length === lista.length ? `Mind a ${l.length} dal kijelölése` : `Mind a ${l.length} találat kijelölése`;
  const jeloltDb = l.filter((d) => jelolt.has(d.id)).length;
  $('mindJelol').checked = l.length > 0 && jeloltDb === l.length;
  $('mindJelol').indeterminate = jeloltDb > 0 && jeloltDb < l.length;

  $('aLista').innerHTML = l.slice(0, lathato).map((d) => {
    const uj = !eredeti.has(d.id);
    const valt = !uj && valtozottE(d);
    const gyanu = gyanusOka(d);
    const hiany = hianyossag(d);
    const dupla = elemzes.ismetlodo.get(d.id);
    const cs = csoport(d);
    const nev = szoveg(`${d.artist} – ${d.title}`);
    const jelek = [
      gyanu ? `<span class="adal__jel adal__jel--gyanus">${szoveg(gyanu)}</span>` : '',
      dupla ? `<span class="adal__jel adal__jel--gyanus">ismétlődik: ${szoveg(dupla.artist)} – ${szoveg(dupla.title)}</span>` : '',
      hiany ? `<span class="adal__jel adal__jel--gyanus">${szoveg(hiany)}</span>` : '',
      halott.has(d.id) ? '<span class="adal__jel adal__jel--gyanus">törölt videó</span>' : '',
      elemzes.jelzett.has(d.id) ? '<span class="adal__jel adal__jel--gyanus">jelezték</span>' : '',
      uj ? '<span class="adal__jel adal__jel--uj">új</span>' : valt ? '<span class="adal__jel adal__jel--valt">módosítva</span>' : '',
    ].join('');
    return `<div class="adal${uj ? ' is-uj' : valt ? ' is-valtozott' : ''}${jelolt.has(d.id) ? ' is-jelolt' : ''}" data-id="${d.id}">
      <label class="adal__pipa"><input type="checkbox" data-jelol ${jelolt.has(d.id) ? 'checked' : ''} aria-label="Kijelölés: ${nev}"></label>
      <button class="adal__kep" type="button" data-hallgat aria-label="Meghallgatás: ${nev}">
        <img src="https://i.ytimg.com/vi/${szoveg(d.videoId)}/mqdefault.jpg" alt="" loading="lazy" onerror="this.remove()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.200v13.600a1 1 0 0 0 1.530.850l10.200-6.800a1 1 0 0 0 0-1.700L9.530 4.350A1 1 0 0 0 8 5.200Z" fill="currentColor"/></svg>
      </button>
      <button class="adal__szoveg" type="button" data-nyit aria-label="Szerkesztés: ${nev}">
        <span class="adal__cim">${szoveg(d.title)}</span>
        <span class="adal__eloado">${szoveg(d.artist)} · ${szoveg(d.year || '?')}${d.mufaj && d.mufaj !== 'Karácsonyi' && d.mufaj !== 'Mulatós' ? ' · ' + szoveg(d.mufaj) : ''}</span>
        ${jelek ? `<span class="adal__jelek">${jelek}</span>` : ''}
      </button>
      <select class="adal__csoport" data-csoport aria-label="Csoport: ${nev}">
        ${Object.entries(CSOPORT_NEV).map(([k, n]) => `<option value="${k}"${k === cs ? ' selected' : ''}>${n}</option>`).join('')}
      </select>
    </div>`;
  }).join('') || '<p class="kures">Nincs találat.</p>';

  $('tobbBtn').hidden = l.length <= lathato;
  $('tobbBtn').textContent = `Mutass még (${Math.min(OLDALMERET, l.length - lathato)})`;
  tomegSavRajzol();
}

/** A csempék számai, a „Mentés” sáv és a műfajszűrő. */
function szamlalok() {
  const db = { osszes: lista.length };
  for (const [nev, felt] of Object.entries(SZUROK)) db[nev] = lista.filter(felt).length;
  const v = valtozasok();
  document.querySelectorAll('[data-db]').forEach((el) => { el.textContent = db[el.dataset.db]; });
  document.querySelectorAll('.ateendok label').forEach((el) => {
    const input = el.querySelector('input');
    el.hidden = !db[input.value] && !input.checked;
  });
  document.querySelector('.ateendok').hidden = ![...document.querySelectorAll('.ateendok label')].some((el) => !el.hidden);

  $('mentesSav').hidden = !v.osszes;
  $('valtozasDb').textContent = [v.uj && `${v.uj} új`, v.mod && `${v.mod} módosított`, v.torolt && `${v.torolt} törölt`].filter(Boolean).join(', ') + ' dal – még nincs mentve';
  const utolso = elozmeny[elozmeny.length - 1];
  $('visszavonBtn').disabled = !utolso;
  $('visszavonBtn').title = utolso ? 'Visszavonás: ' + utolso.nev : '';

  const most = $('mufajSzuro').value;
  const mufajok = new Map();
  for (const d of lista) if (d.mufaj) mufajok.set(d.mufaj, (mufajok.get(d.mufaj) || 0) + 1);
  $('mufajSzuro').innerHTML = '<option value="">Minden műfaj</option>'
    + [...mufajok].sort((a, b) => b[1] - a[1]).map(([m, n]) => `<option value="${szoveg(m)}"${m === most ? ' selected' : ''}>${szoveg(m)} (${n})</option>`).join('');
}

// Műveletek a lista sorain

$('aLista').addEventListener('click', (e) => {
  const sor = e.target.closest('.adal');
  if (!sor) return;
  const id = Number(sor.dataset.id);
  if (e.target.closest('[data-nyit]')) szerkNyit(id);
  else if (e.target.closest('[data-hallgat]')) hallgat(id);
});
$('aLista').addEventListener('change', (e) => {
  const sor = e.target.closest('.adal');
  const d = sor && lookup(sor.dataset.id);
  if (!d) return;
  if (e.target.matches('[data-jelol]')) {
    if (e.target.checked) jelolt.add(d.id); else jelolt.delete(d.id);
    rajzol({ csakSzures: true });
    const pipa = $('aLista').querySelector(`.adal[data-id="${d.id}"] [data-jelol]`);
    if (pipa) pipa.focus({ preventScroll: true });
  } else if (e.target.matches('[data-csoport]')) {
    const cel = e.target.value;
    modosit(`${d.title} áthelyezése`, () => csoportBeallit(d, cel));
    toast(`${d.title} → ${CSOPORT_NEV[cel]}`, 'good');
  }
});

$('mindJelol').addEventListener('change', () => {
  const be = $('mindJelol').checked;
  for (const d of szurt()) { if (be) jelolt.add(d.id); else jelolt.delete(d.id); }
  rajzol({ csakSzures: true });
});

function tomegSavRajzol() {
  $('tomegSav').hidden = !jelolt.size;
  $('tomegDb').textContent = `${jelolt.size} kijelölve`;
  document.querySelector('#av-lista').classList.toggle('van-sav', Boolean(jelolt.size) || !$('mentesSav').hidden);
}

const jeloltDalok = () => lista.filter((d) => jelolt.has(d.id));

$('tomegCsoport').addEventListener('change', () => {
  const cel = $('tomegCsoport').value;
  $('tomegCsoport').value = '';
  const l = jeloltDalok();
  if (!cel || !l.length) return;
  modosit(`${l.length} dal áthelyezése`, () => { l.forEach((d) => csoportBeallit(d, cel)); jelolt.clear(); });
  toast(`${l.length} dal → ${CSOPORT_NEV[cel]}`, 'good');
});
$('tomegMufaj').addEventListener('change', () => {
  const m = $('tomegMufaj').value;
  $('tomegMufaj').value = '';
  const l = jeloltDalok();
  if (!m || !l.length) return;
  modosit(`${l.length} dal műfaja`, () => { l.forEach((d) => { d.mufaj = m; if (m === 'Mulatós') d.nyelv = 'hu'; }); jelolt.clear(); });
  toast(`${l.length} dal műfaja: ${m}`, 'good');
});
$('tomegTorol').addEventListener('click', () => {
  const db = jelolt.size;
  if (!db) return;
  modosit(`${db} dal törlése`, () => { lista = lista.filter((d) => !jelolt.has(d.id)); });
  toast(`${db} dal törölve – a „Visszavonás” visszahozza, a mentéssel lesz végleges.`, 'warn');
});
$('tomegSemmi').addEventListener('click', () => { jelolt.clear(); rajzol({ csakSzures: true }); });
(function tomegMufajok() {
  const M = window.AstheticMufajok;
  $('tomegMufaj').innerHTML = '<option value="">Műfaj…</option>' + (M ? M.MUFAJOK : []).map((m) => `<option value="${szoveg(m)}">${szoveg(m)}</option>`).join('');
})();

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.target.matches('input:not([type="checkbox"]):not([type="radio"]), textarea')) return;
  if (e.key.toLowerCase() === 'z' && !e.shiftKey && $('szerk').hidden && $('imp').hidden) { e.preventDefault(); visszavon(); }
});

// Kis lejátszó: a sor képére koppintva belehallgatunk a dalba, a lista közben használható marad.
function hallgat(id) {
  const d = lookup(id);
  if (!d) return;
  const iframe = document.createElement('iframe');
  iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(d.videoId)}?start=45&autoplay=1&rel=0`;
  iframe.allow = 'autoplay; encrypted-media';
  iframe.title = 'Belehallgatás';
  $('lejatszoKep').replaceChildren(iframe);
  $('lejatszoCim').textContent = `${d.artist} – ${d.title}`;
  $('lejatszo').hidden = false;
}
$('lejatszoZar').addEventListener('click', () => { $('lejatszoKep').replaceChildren(); $('lejatszo').hidden = true; });

let keresesIdozito = null;
$('kereso').addEventListener('input', () => {
  clearTimeout(keresesIdozito);
  keresesIdozito = setTimeout(() => { lathato = OLDALMERET; rajzol({ csakSzures: true }); }, 120);
});
document.querySelectorAll('input[name="nyelvSzuro"]').forEach((el) => el.addEventListener('change', () => { lathato = OLDALMERET; rajzol(); }));
$('rendezes').addEventListener('change', () => { lathato = OLDALMERET; rajzol({ csakSzures: true }); });
$('mufajSzuro').addEventListener('change', () => { lathato = OLDALMERET; rajzol({ csakSzures: true }); });
$('tobbBtn').addEventListener('click', () => { lathato += OLDALMERET; rajzol({ csakSzures: true }); });

// Szerkesztő

function mufajNevE(nyers) {
  const M = window.AstheticMufajok;
  return M && nyers ? M.mufajNev(nyers) : null;
}

function mufajValaszto(ertek) {
  const M = window.AstheticMufajok;
  const lista = M ? M.MUFAJOK : [];
  $('fMufaj').innerHTML = '<option value="">– nincs megadva –</option>'
    + lista.map((m) => `<option value="${szoveg(m)}"${m === ertek ? ' selected' : ''}>${szoveg(m)}</option>`).join('');
}

function szerkNyit(id) {
  const d = id === null ? null : lista.find((x) => x.id === id);
  szerkesztett = d ? d.id : null;
  $('szerkCim').textContent = d ? 'Dal szerkesztése' : 'Új dal';
  $('fVideo').value = d ? `https://youtu.be/${d.videoId}` : '';
  $('fEloado').value = d ? d.artist : '';
  $('fCim').value = d ? d.title : '';
  $('fEv').value = d ? d.year : '';
  $('fEredeti').value = d && d.titleOriginal && d.titleOriginal !== d.title ? d.titleOriginal : '';
  document.querySelectorAll('input[name="fNyelv"]').forEach((r) => { r.checked = r.value === (d ? d.nyelv : 'hu'); });
  mufajValaszto(d ? d.mufaj : '');
  $('torolBtn').hidden = !d;
  $('szerkKovBtn').hidden = !(d && kovetkezoDal(d.id));
  $('szerkHiba').textContent = '';
  elonezetFrissit();
  $('szerk').hidden = false;
  document.body.classList.add('is-lapnyitva');
  setTimeout(() => (d ? $('fEloado') : $('fVideo')).focus(), 50);
}

/** A lista szerinti következő dal – a szűrt lista így sorban végigjavítható. */
function kovetkezoDal(id) {
  const l = szurt();
  const i = l.findIndex((d) => d.id === id);
  return i >= 0 && l[i + 1] ? l[i + 1].id : null;
}

function szerkZar() {
  $('szerk').hidden = true;
  document.body.classList.remove('is-lapnyitva');
  $('elonezet').querySelectorAll('iframe').forEach((f) => f.remove());
  szerkesztett = null;
}

function elonezetFrissit() {
  const id = videoAzonosito($('fVideo').value);
  const doboz = $('elonezet');
  doboz.querySelectorAll('iframe').forEach((f) => f.remove());
  $('elonezetKep').hidden = !id;
  $('lejatszBtn').hidden = !id;
  $('elonezetUres').hidden = Boolean(id);
  $('elonezetUres').textContent = $('fVideo').value.trim() && !id ? 'Ez nem tűnik YouTube-linknek' : 'Illeszd be a YouTube-linket';
  if (id) $('elonezetKep').src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

$('fVideo').addEventListener('input', elonezetFrissit);
$('lejatszBtn').addEventListener('click', () => {
  const id = videoAzonosito($('fVideo').value);
  if (!id) return;
  const iframe = document.createElement('iframe');
  iframe.src = `https://www.youtube-nocookie.com/embed/${id}?start=45&autoplay=1&rel=0&modestbranding=1`;
  iframe.allow = 'autoplay; encrypted-media';
  iframe.title = 'Előnézet';
  $('elonezet').appendChild(iframe);
  $('lejatszBtn').hidden = true;
});

$('szerkUrlap').addEventListener('submit', (e) => {
  e.preventDefault();
  const hiba = (s) => { $('szerkHiba').textContent = s; };
  const videoId = videoAzonosito($('fVideo').value);
  const artist = $('fEloado').value.trim().replace(/\s+/g, ' ');
  const title = $('fCim').value.trim().replace(/\s+/g, ' ');
  const year = Number($('fEv').value);
  const eredetiCim = $('fEredeti').value.trim().replace(/\s+/g, ' ');
  const nyelv = (document.querySelector('input[name="fNyelv"]:checked') || {}).value || 'hu';
  const mufaj = $('fMufaj').value;

  if (!videoId) return hiba('Adj meg egy érvényes YouTube-linket.');
  if (!artist) return hiba('Hiányzik az előadó.');
  if (!title) return hiba('Hiányzik a cím.');
  if (!Number.isInteger(year) || year < ELSO_EV || year > UTOLSO_EV) return hiba(`Az év ${ELSO_EV} és ${UTOLSO_EV} közötti egész szám legyen.`);
  const dupla = lista.find((d) => d.videoId === videoId && d.id !== szerkesztett);
  if (dupla) return hiba(`Ez a videó már szerepel: ${dupla.artist} – ${dupla.title}.`);

  const adat = { artist, title, titleOriginal: eredetiCim || title, year, videoId, nyelv };
  if (mufaj) adat.mufaj = mufaj;
  // A „következő” dalt a módosítás előtt keressük ki: utána ez a dal kieshet a szűrésből.
  const tovabb = e.submitter === $('szerkKovBtn') ? kovetkezoDal(szerkesztett) : null;
  if (szerkesztett === null) {
    modosit(`${title} hozzáadása`, () => lista.push({ id: kovetkezoId(), ...adat }));
    toast('Hozzáadva – ne felejtsd el menteni.', 'good');
  } else {
    const d = lookup(szerkesztett);
    const uj = { ...d, ...adat };
    if (!mufaj) delete uj.mufaj;
    // Más videó más felvétel lehet: a régi dalszöveg-azonosító csak azonos címnél marad.
    if (d.title !== title || d.artist !== artist) delete uj.lrclib;
    if (d.videoId !== videoId) halott.delete(d.id);
    if (JSON.stringify(uj) !== JSON.stringify(d)) {
      modosit(`${title} szerkesztése`, () => { lista = lista.map((x) => (x.id === uj.id ? uj : x)); });
    }
  }
  szerkZar();
  if (tovabb !== null) szerkNyit(tovabb);
});

$('torolBtn').addEventListener('click', () => {
  const d = lista.find((x) => x.id === szerkesztett);
  if (!d) return;
  szerkZar();
  modosit(`${d.title} törlése`, () => { lista = lista.filter((x) => x.id !== d.id); });
  toast('Törölve – a „Visszavonás” visszahozza, a mentéssel lesz végleges.', 'warn');
});

$('ujDalBtn').addEventListener('click', () => szerkNyit(null));
$('szerkZarBtn').addEventListener('click', szerkZar);
$('szerk').addEventListener('click', (e) => { if (e.target === $('szerk')) szerkZar(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('szerk').hidden) szerkZar(); });

// Importálás
// Excelből másolt sorok (tabulátorral elválasztva), CSV, vagy a letöltött
// JSON-lista. A már szereplő dalokat (ugyanaz a videó, vagy ugyanaz az előadó
// és cím) kihagyja; a nyelvet az ismert előadóktól örökli.

let importalando = [];

const dalKulcs = (eloado, cim) => ekezetNelkul(eloado).replace(/\s+/g, ' ').trim() + '|' + ekezetNelkul(cim).replace(/\s+/g, ' ').trim();
const sorSzereploi = (eloado) => String(eloado || '').toLowerCase()
  .split(/\s*,\s*|\s+(?:feat\.?|ft\.?|featuring|vs\.?|x|&|és|and)\s+/i)
  .map((s) => s.replace(/[^a-záéíóöőúüű0-9]+/gi, ' ').trim()).filter(Boolean);

function sorokBontasa(szovegErtek) {
  const sorok = szovegErtek.split(/\r?\n/).filter((s) => s.trim());
  const elvalaszto = sorok.some((s) => s.includes('\t')) ? '\t' : (sorok.some((s) => s.includes(';')) ? ';' : ',');
  return sorok.map((sor, i) => {
    const cellak = sor.split(elvalaszto).map((c) => c.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"'));
    // Egy 11 betűs név vagy cím („Killakikitt”) is videóazonosítónak látszik,
    // ezért a valódi link az elsődleges, a puszta azonosító csak az utolsó oszlopban.
    let linkHely = cellak.findIndex((c) => /youtu/i.test(c) && videoAzonosito(c));
    if (linkHely < 0 && videoAzonosito(cellak[cellak.length - 1])) linkHely = cellak.length - 1;
    const evHely = cellak.findLastIndex((c, j) => j !== linkHely && /^\d{4}$/.test(c) && Number(c) >= ELSO_EV);
    const szovegek = cellak.filter((c, j) => j !== linkHely && j !== evHely && c && !(j === 0 && /^\d+\.?$/.test(c)));
    return {
      sor: i + 1,
      artist: szovegek[0] || '',
      title: szovegek[1] || '',
      year: evHely >= 0 ? Number(cellak[evHely]) : NaN,
      videoId: linkHely >= 0 ? videoAzonosito(cellak[linkHely]) : null,
      // Az új táblázatban a cím után a műfaj és a nyelv (hu / egyeb) jön.
      mufaj: mufajNevE(szovegek[2]),
      nyelv: szovegek.slice(2).includes('hu') ? 'hu' : szovegek.slice(2).includes('egyeb') ? 'egyeb' : null,
      nyers: sor,
    };
  });
}

function importElemez(szovegErtek) {
  const t = szovegErtek.trim();
  let jeloltek;
  if (t.startsWith('[')) {
    const adat = JSON.parse(t);
    jeloltek = (Array.isArray(adat) ? adat : []).map((d, i) => ({
      sor: i + 1,
      artist: String(d.artist || '').trim(),
      title: String(d.title || '').trim(),
      titleOriginal: d.titleOriginal ? String(d.titleOriginal).trim() : '',
      year: Number(d.year),
      videoId: videoAzonosito(d.videoId),
      nyelv: d.nyelv === 'hu' || d.nyelv === 'egyeb' ? d.nyelv : null,
      mufaj: d.mufaj ? mufajNevE(d.mufaj) : null,
      nyers: `${d.artist || ''} – ${d.title || ''}`,
    }));
  } else {
    jeloltek = sorokBontasa(t);
  }

  const latott = new Map();
  for (const d of lista) {
    latott.set('v:' + d.videoId, d);
    latott.set('s:' + dalKulcs(d.artist, d.title), d);
  }
  const nyelvek = new Map();
  for (const d of lista) {
    for (const k of sorSzereploi(d.artist)) {
      const m = nyelvek.get(k) || { hu: 0, egyeb: 0 };
      m[d.nyelv === 'hu' ? 'hu' : 'egyeb']++;
      nyelvek.set(k, m);
    }
  }
  const ujak = [];
  const kimaradt = [];
  for (const d of jeloltek) {
    if (!d.videoId) { if (!/előadó|eloado|artist/i.test(d.nyers)) kimaradt.push({ d, ok: 'nincs benne YouTube-link' }); continue; }
    if (!d.artist || !d.title) { kimaradt.push({ d, ok: 'hiányzik az előadó vagy a cím' }); continue; }
    if (!Number.isInteger(d.year) || d.year < ELSO_EV || d.year > UTOLSO_EV) { kimaradt.push({ d, ok: 'hiányzik vagy rossz az évszám' }); continue; }
    const marVan = latott.get('v:' + d.videoId) || latott.get('s:' + dalKulcs(d.artist, d.title));
    if (marVan) {
      kimaradt.push({ d, ok: marVan.id ? `már szerepel: ${marVan.artist} – ${marVan.title}` : 'kétszer van a beillesztettek között' });
      continue;
    }
    const dal = {
      artist: d.artist.replace(/\s+/g, ' '),
      title: d.title.replace(/\s+/g, ' '),
      titleOriginal: (d.titleOriginal || d.title).replace(/\s+/g, ' '),
      year: d.year,
      videoId: d.videoId,
    };
    if (d.nyelv) dal.nyelv = d.nyelv;
    if (d.mufaj) dal.mufaj = d.mufaj;
    latott.set('v:' + dal.videoId, dal);
    latott.set('s:' + dalKulcs(dal.artist, dal.title), dal);
    ujak.push(dal);
  }

  // Az új előadókat az összes beillesztett daluk alapján soroljuk be
  // (adatbazis/nyelv_felismeres.js), az ismertek öröklik a listabeli nyelvüket.
  const N = window.AstheticNyelv;
  const besorolas = N ? N.eloadokOsztalyozasa(ujak.flatMap((d) => sorSzereploi(d.artist).map((k) => ({ artist: k, title: d.title })))) : new Map();
  const szereploNyelve = (k) => {
    const m = nyelvek.get(k);
    if (m) return m.hu >= m.egyeb ? 'hu' : 'egyeb';
    return besorolas.get(N ? N.normalizaltEloado(k) : k) || null;
  };
  for (const d of ujak) {
    if (d.nyelv) continue;
    const nyelvei = sorSzereploi(d.artist).map(szereploNyelve);
    if (nyelvei.includes('hu')) d.nyelv = 'hu';
    else if (nyelvei.includes('egyeb')) d.nyelv = 'egyeb';
    else d.nyelv = /[áéíóöőúüű]/i.test(d.artist + d.title) ? 'hu' : 'egyeb';
  }
  return { ujak, kimaradt };
}

function importOsszeg(kimarad) {
  const ujak = importalando;
  const hu = ujak.filter((d) => d.nyelv === 'hu').length;
  $('impOsszeg').textContent = ujak.length
    ? `${ujak.length} új dal (${hu} magyar, ${ujak.length - hu} külföldi)${kimarad ? ` · ${kimarad} kimarad` : ''}`
    : `Nincs új dal${kimarad ? ` – ${kimarad} sor kimarad` : ''}.`;
}

function importFrissit() {
  const szovegErtek = $('impSzoveg').value;
  importalando = [];
  $('impOkBtn').disabled = true;
  $('impOkBtn').textContent = 'Hozzáadás';
  if (!szovegErtek.trim()) { $('impEredmeny').hidden = true; return; }
  $('impEredmeny').hidden = false;

  let eredmeny;
  try {
    eredmeny = importElemez(szovegErtek);
  } catch (e) {
    $('impOsszeg').textContent = 'Nem olvasható: ' + e.message;
    $('impUjak').innerHTML = '';
    $('impKimaradtDoboz').hidden = true;
    return;
  }
  const { ujak, kimaradt } = eredmeny;
  importalando = ujak;
  importOsszeg(kimaradt.length);
  $('impUjak').innerHTML = ujak.map((d, i) => `<div class="aimp__sor">
      <button class="adal__nyelv aimp__nyelv" type="button" data-i="${i}" title="Nyelv átváltása">${d.nyelv === 'hu' ? 'HU' : 'INT'}</button>
      <span class="aimp__dal"><strong>${szoveg(d.artist)}</strong> – ${szoveg(d.title)}</span>
      <span class="aimp__ev">${d.year}</span>
    </div>`).join('');
  $('impUjak').hidden = !ujak.length;
  $('impKimaradtDoboz').hidden = !kimaradt.length;
  $('impKimaradtCim').textContent = `Kimarad: ${kimaradt.length} sor`;
  $('impKimaradt').innerHTML = kimaradt.map((k) => `<li><strong>${szoveg(k.d.nyers.replace(/\t+/g, ' · ').slice(0, 90))}</strong><br><small>${szoveg(k.ok)}</small></li>`).join('');
  $('impOkBtn').disabled = !ujak.length;
  if (ujak.length) $('impOkBtn').textContent = `Hozzáadás (${ujak.length})`;
}

function importNyit() {
  $('impSzoveg').value = '';
  $('impFajl').value = '';
  $('impFajlnev').textContent = '';
  importFrissit();
  $('imp').hidden = false;
  document.body.classList.add('is-lapnyitva');
  setTimeout(() => $('impSzoveg').focus(), 50);
}

function importZar() {
  $('imp').hidden = true;
  document.body.classList.remove('is-lapnyitva');
}

$('importBtn').addEventListener('click', importNyit);
$('impZarBtn').addEventListener('click', importZar);
$('imp').addEventListener('click', (e) => { if (e.target === $('imp')) importZar(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('imp').hidden) importZar(); });
$('impSzoveg').addEventListener('input', importFrissit);
$('impUjak').addEventListener('click', (e) => {
  const gomb = e.target.closest('.aimp__nyelv');
  if (!gomb) return;
  const d = importalando[Number(gomb.dataset.i)];
  d.nyelv = d.nyelv === 'hu' ? 'egyeb' : 'hu';
  gomb.textContent = d.nyelv === 'hu' ? 'HU' : 'INT';
  importOsszeg($('impKimaradt').children.length);
});
$('impFajl').addEventListener('change', async () => {
  const f = $('impFajl').files[0];
  if (!f) return;
  $('impFajlnev').textContent = f.name;
  $('impSzoveg').value = await f.text();
  importFrissit();
});

$('impOkBtn').addEventListener('click', () => {
  if (!importalando.length) return;
  const db = importalando.length;
  importZar();
  $('rendezes').value = 'id';
  document.querySelector('input[name="nyelvSzuro"][value="valtozott"]').checked = true;
  lathato = OLDALMERET;
  modosit(`${db} dal importálása`, () => {
    let id = kovetkezoId();
    for (const d of importalando) lista.push({ id: id++, ...d });
  });
  toast(`${db} dal hozzáadva – ne felejtsd el menteni.`, 'good');
});

// Eszközök

$('letoltBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(lista.slice().sort((a, b) => a.id - b.id), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `asthetic-dalok-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('gyariBtn').addEventListener('click', async () => {
  if (!window.confirm('Betöltöd a weboldallal kiszállított eredeti listát? Mentés után felülírja a mostanit (a mostani a korábbi mentések közé kerül).')) return;
  const l = await window.AstheticDalok.beepitett();
  modosit('a beépített lista betöltése', () => { lista = l.map((d) => ({ ...d })); });
  toast('A beépített lista betöltve – mentéssel lesz érvényes.', 'warn');
});

$('mentesekBtn').addEventListener('click', async () => {
  const doboz = $('mentesekLista');
  if (!doboz.hidden) { doboz.hidden = true; return; }
  doboz.hidden = false;
  doboz.innerHTML = '<p class="kures">Betöltés…</p>';
  try {
    const db = window.ASTHETIC.firebaseIndit().firestore();
    const q = await db.collection('dalok_mentesek').orderBy('archivalva', 'desc').limit(20).get();
    if (q.empty) { doboz.innerHTML = '<p class="kures">Még nincs korábbi mentés.</p>'; return; }
    const sorok = [];
    q.forEach((d) => {
      const x = d.data();
      const mikor = x.frissitve && x.frissitve.toDate ? x.frissitve.toDate().toLocaleString('hu-HU', { dateStyle: 'medium', timeStyle: 'short' }) : '–';
      sorok.push(`<div class="amentesSor"><span><strong>${szoveg(mikor)}</strong><br><small>${x.darab || '?'} dal · ${szoveg(x.modosito || '')}</small></span>
        <button class="btn btn--ghost btn--sm" type="button" data-mentes="${szoveg(d.id)}">Visszaállítás</button></div>`);
    });
    doboz.innerHTML = sorok.join('');
    doboz.querySelectorAll('[data-mentes]').forEach((g) => g.addEventListener('click', async () => {
      const d = await db.collection('dalok_mentesek').doc(g.dataset.mentes).get();
      if (!d.exists || !window.confirm('Betöltöd ezt a változatot? Mentéssel lesz érvényes.')) return;
      modosit('korábbi változat betöltése', () => { lista = JSON.parse(d.data().json).map((x) => ({ ...x })); });
      toast('A korábbi változat betöltve – mentéssel lesz érvényes.', 'warn');
    }));
  } catch (e) {
    doboz.innerHTML = `<p class="kures">Nem sikerült: ${szoveg(e.message)}</p>`;
  }
});

// Karácsonyi dalok lecserélése a weboldallal kiszállított listára. A többi dalhoz nem nyúl.

let beepitettKaracsonyi = new Map();   // videoId → dal

async function karacsonyHirFrissit() {
  try {
    if (!beepitettKaracsonyi.size) {
      const l = await window.AstheticDalok.beepitett();
      beepitettKaracsonyi = new Map(l.filter((d) => d.mufaj === 'Karácsonyi').map((d) => [d.videoId, d]));
      rajzol();
    }
  } catch { return; }
  // Csak akkor szólunk, ha az új lista nagyobbik fele hiányzik – a kézi igazítások után már nem.
  const megvan = lista.filter((d) => beepitettKaracsonyi.has(d.videoId)).length;
  const regi = lista.filter((d) => csoport(d) === 'karacsonyi').length;
  $('karacsonyHir').hidden = megvan >= beepitettKaracsonyi.size / 2;
  $('karacsonyHirSzoveg').textContent = `${beepitettKaracsonyi.size} dal a táblázatodból. A mostani ${regi} karácsonyi dal helyére kerülnek, a többi dal nem változik.`;
}

/** @returns az új lista: a karácsonyi dalok helyén a kapottak, az azonos videójúak megtartják az id-jüket. */
function karacsonyCsere(mostani, ujak, elsoId) {
  const regiId = new Map(mostani.map((d) => [d.videoId, d.id]));
  const ujVideok = new Set(ujak.map((d) => d.videoId));
  let id = elsoId;
  return mostani.filter((d) => csoport(d) !== 'karacsonyi' && !ujVideok.has(d.videoId))
    .concat(ujak.map((d) => ({ ...d, id: regiId.get(d.videoId) ?? id++ })));
}

document.querySelectorAll('[data-karacsony-csere]').forEach((g) => g.addEventListener('click', async () => {
  await karacsonyHirFrissit();
  if (!beepitettKaracsonyi.size) { toast('Az új karácsonyi lista most nem tölthető le.', 'bad'); return; }
  const regi = lista.filter((d) => csoport(d) === 'karacsonyi').length;
  const ujak = [...beepitettKaracsonyi.values()];
  modosit('karácsonyi dalok cseréje', () => { lista = karacsonyCsere(lista, ujak, kovetkezoId()); });
  $('karacsonyHir').hidden = true;
  document.querySelector('input[name="nyelvSzuro"][value="karacsonyi"]').checked = true;
  lathato = OLDALMERET;
  rajzol();
  toast(`${regi} karácsonyi dal helyett ${ujak.length} új – nézd át, aztán Mentés.`, 'good');
}));

// Törölt videók: a megszűnt videóknak a YouTube csak egy apró, szürke képet ad.

$('videoEllenorBtn').addEventListener('click', async () => {
  const gomb = $('videoEllenorBtn');
  gomb.disabled = true;
  halott.clear();
  const sor = lista.slice();
  let kesz = 0;
  let halozat = 0;
  const egy = (d) => new Promise((ok) => {
    const kep = new Image();
    const vege = () => { clearTimeout(ido); ok(); };
    const ido = setTimeout(() => { halozat++; kep.src = ''; ok(); }, 10000);
    kep.onload = () => { if (kep.naturalWidth <= 120) halott.add(d.id); vege(); };
    kep.onerror = () => { halozat++; vege(); };
    kep.src = `https://i.ytimg.com/vi/${encodeURIComponent(d.videoId)}/mqdefault.jpg`;
  });
  const munkas = async () => {
    while (sor.length) {
      await egy(sor.shift());
      kesz++;
      if (kesz % 25 === 0) $('eszkozAllapot').textContent = `Ellenőrzés: ${kesz} / ${lista.length}`;
    }
  };
  await Promise.all(Array.from({ length: 10 }, munkas));
  gomb.disabled = false;
  $('eszkozAllapot').textContent = `${kesz} videó átnézve, ${halott.size} törölt${halozat ? `, ${halozat} képe nem töltődött be` : ''}. (A beágyazás tiltását ez nem látja.)`;
  if (halott.size) document.querySelector('input[name="nyelvSzuro"][value="halott"]').checked = true;
  lathato = OLDALMERET;
  rajzol();
});

// Napi kihívás ranglistája: egy eredmény törlése

$('napiNap').value = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
$('napiMutatBtn').addEventListener('click', async () => {
  const nap = $('napiNap').value;
  const doboz = $('napiLista');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nap)) return;
  doboz.innerHTML = '<p class="kures">Betöltés…</p>';
  try {
    const gyujt = window.ASTHETIC.firebaseIndit().firestore().collection('napi').doc(nap).collection('eredmenyek');
    const q = await gyujt.orderBy('pont', 'desc').limit(100).get();
    if (q.empty) { doboz.innerHTML = '<p class="kures">Ezen a napon nincs eredmény.</p>'; return; }
    const sorok = [];
    q.forEach((d) => {
      const x = d.data();
      sorok.push(`<div class="amentesSor"><span><strong>${sorok.length + 1}. ${szoveg(x.nev)}</strong><br><small>${szoveg(x.pont)} pont · ${szoveg(x.jo)}/${szoveg(x.osszes)} jó válasz</small></span>
        <button class="btn btn--ghost btn--sm adelete" type="button" data-uid="${szoveg(d.id)}" data-nev="${szoveg(x.nev)}">Törlés</button></div>`);
    });
    doboz.innerHTML = sorok.join('');
    doboz.querySelectorAll('[data-uid]').forEach((g) => g.addEventListener('click', async () => {
      if (!window.confirm(`Törlöd ${g.dataset.nev} eredményét (${nap})? Ez nem vonható vissza.`)) return;
      g.disabled = true;
      try { await gyujt.doc(g.dataset.uid).delete(); g.closest('.amentesSor').remove(); toast('Törölve.', 'good');
        // Az örök, heti és havi listából is kikerüljön a törölt nap.
        await window.AstheticAdminJatek.ujraszamol(g.dataset.uid).then(() => window.AstheticAdminJatek.orokRajzol()).catch(() => {}); } catch (e) { toast('Nem sikerült: ' + e.message, 'bad'); g.disabled = false; }
    }));
  } catch (e) {
    doboz.innerHTML = `<p class="kures">Nem sikerült: ${szoveg(e.message)}</p>`;
  }
});

// A játékból „Javítás” gombbal érkezve (admin.html?dal=123) rögtön a dal szerkesztője nyílik.
function urlDalNyit() {
  const id = Number(new URLSearchParams(location.search).get('dal'));
  if (!id || !lookup(id)) return;
  szerkNyit(id);
  history.replaceState(null, '', location.pathname);
}

// indulás

(async function () {
  await Fiok.kesz();
  Fiok.figyel(fiokValtozott);
  fiokValtozott(Fiok.felhasznalo);
})();
