// Kvízcsata kliensoldal
// A szobavezető (vagy a helyi kiszolgáló) küldi az állapotot, mi csak
// megjelenítjük és visszaküldjük a műveleteket.

'use strict';

const $ = (id) => document.getElementById(id);

// munkamenet

const TAROLO = 'asthetic-kviz';

function munkamenetBetolt() {
  try { return JSON.parse(sessionStorage.getItem(TAROLO) || 'null'); } catch { return null; }
}
function munkamenetMent(adat) {
  try { sessionStorage.setItem(TAROLO, JSON.stringify(adat)); } catch { /* privát mód */ }
}
function munkamenetTorol() {
  try { sessionStorage.removeItem(TAROLO); } catch { /* privát mód */ }
}

let munkamenet = munkamenetBetolt();  // { kod, jatekosId, nev }
let allapot = null;                    // a legutóbbi állapot
let forras = null;                     // EventSource

const MOD_NEV = { klasszikus: 'Klasszikus', dalszoveg: 'Dalszöveg', idogep: 'Időgép' };
const MOD_LEIRAS = {
  klasszikus: 'Szól a dal, és négy válaszból kell kiválasztani az évszámot, az előadót vagy a címet.',
  dalszoveg: 'Nem szól zene: néhány sor látszik a dal szövegéből, és ki kell találni, melyik dal az. A megfejtésnél megszólal.',
  idogep: 'Szól a dal, és egy csúszkán kell beállítani, melyik évben jelent meg. A pontos év teljes pontot ér, minden év eltérés 10%-ot von le.',
};
const TIPUS_NEV = { year: 'évszám', artist: 'előadó', title: 'cím' };
const FX = window.AstheticEffektek || { hang() {}, kapcsol() {}, konfetti() {}, porget(e, _, h) { if (e) e.textContent = h; }, be: false };
const KAT_NEV = { magyar: 'magyar', kulfoldi: 'külföldi', mulatos: 'mulatós', karacsonyi: 'karácsonyi' };

// kommunikáció

function apiBazis() {
  return (window.ASTHETIC && window.ASTHETIC.szerver) || '';
}

/* A Kvízcsata két úton működhet, ugyanazzal a felülettel:
     'szerver'   – saját gépen/hálózaton futó server.js (SSE + /api)
     'firestore' – kiszolgáló nélkül, a Firebase ingyenes csomagján */
let mod = null;

async function modMeghataroz() {
  if (mod) return mod;

  // Az alkalmazásban a beépített kiszolgáló minden pont nélküli útvonalat az
  // index.html-re irányít 200-as státusszal, ezért natívan meg sem próbáljuk.
  const sajatCim = apiBazis();
  const probalkozzunk = sajatCim || !(window.ASTHETIC && window.ASTHETIC.natív);

  if (probalkozzunk) {
    try {
      const valasz = await fetch(sajatCim + '/api/szobak', { cache: 'no-store' });
      const adat = valasz.ok ? await valasz.json() : null;
      if (adat && Array.isArray(adat.szobak)) { mod = 'szerver'; return mod; }
    } catch { /* nincs saját kiszolgáló – jöhet a Firestore */ }
  }

  if (!window.AstheticFirestore) throw new Error('A Kvízcsata most nem érhető el.');
  await window.AstheticFirestore.init();
  mod = 'firestore';
  return mod;
}

async function hivas(ut, torzs) {
  return (await modMeghataroz()) === 'firestore'
    ? firestoreHivas(ut, torzs || {})
    : szerverHivas(ut, torzs || {});
}

async function szerverHivas(ut, torzs) {
  const valasz = await fetch(apiBazis() + '/api/' + ut, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(torzs),
  });
  const adat = await valasz.json().catch(() => ({}));
  if (!valasz.ok) throw new Error(adat.hiba || 'Ismeretlen hiba');
  return adat;
}

async function firestoreHivas(ut, torzs) {
  const FS = window.AstheticFirestore;
  const vezeto = window.AstheticVezeto;

  switch (ut) {
    case 'szoba/letrehoz': {
      const eredmeny = await FS.szobaLetrehoz(torzs.nev, torzs.beallitas, torzs.kep);
      vezeto.indit(eredmeny.kod);
      return eredmeny;
    }
    case 'szoba/csatlakoz':
      return FS.csatlakozas(torzs.kod, torzs.nev, torzs.kep);
    case 'indit':
      await vezeto.jatekIndit(torzs.kod); return { ok: true };
    case 'kovetkezo':
      await vezeto.kovetkezoKor(torzs.kod); return { ok: true };
    case 'kiertekel':
      await vezeto.korKiertekel(torzs.kod); return { ok: true };
    case 'kihagy':
      await vezeto.dalKidob(torzs.kod); return { ok: true };
    case 'ujra':
      await vezeto.ujraJatszas(torzs.kod); return { ok: true };
    case 'valasz':
      await FS.valaszAd(torzs.kod, torzs.jatekosId, torzs.valasz, torzs.kor, torzs.mod); return { ok: true };
    case 'kilep':
      vezeto.leallit();
      await FS.kilep(torzs.kod);
      return { ok: true };
    default:
      throw new Error('Ismeretlen művelet: ' + ut);
  }
}

function hibaKiir(elemId, uzenet) {
  const el = $(elemId);
  if (el) el.textContent = uzenet || '';
}

// nézetváltás

function nezet(nev) {
  document.querySelectorAll('.kview').forEach((v) => v.classList.remove('is-active'));
  const el = $('kv-' + nev);
  if (el) el.classList.add('is-active');
  document.documentElement.classList.toggle('is-kjatek', ['kerdes', 'eredmeny'].includes(nev));
}

// zene

/* Minden készüléken a játékos maga dönti el, szóljon-e nála a zene. A
   szobavezetőnél alapból szól; a többieknél csak akkor, ha a szoba engedi
   (a dal azonosítója csak akkor jut el hozzájuk). */
const ZENE_KULCS = 'asthetic-zene-nalam';
let zeneNalam = (() => { try { return localStorage.getItem(ZENE_KULCS) !== '0'; } catch { return true; } })();

function zeneElerheto() {
  return Boolean(allapot && (allapot.host || (allapot.beallitas && allapot.beallitas.mindenkiHallja)));
}

function zeneGombok() {
  const lathato = zeneElerheto();
  for (const id of ['qZeneGomb', 'lobbyZeneGomb', 'eZeneGomb']) {
    const g = $(id);
    if (!g) continue;
    g.hidden = !lathato;
    g.classList.toggle('is-ki', !zeneNalam);
    g.setAttribute('aria-pressed', String(zeneNalam));
    g.setAttribute('aria-label', zeneNalam ? 'Zene nálam: be – koppints a némításhoz' : 'Zene nálam: ki – koppints a bekapcsoláshoz');
    g.innerHTML = zeneNalam
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg><span>Zene nálam</span>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg><span>Némítva</span>';
  }
}

function effektGomb() {
  const g = $('effektGomb');
  g.classList.toggle('is-ki', !FX.be);
  g.setAttribute('aria-pressed', String(FX.be));
  g.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.500 16.500V11a5.500 5.500 0 0 1 11 0v5.500l1.500 1.500H5zM10 20.500h4"/>${FX.be ? '' : '<path d="M4 4l16 16"/>'}</svg><span>${FX.be ? 'Effektek' : 'Effektek ki'}</span>`;
}
$('effektGomb').addEventListener('click', () => { FX.kapcsol(); effektGomb(); });
effektGomb();

function zeneValt() {
  zeneNalam = !zeneNalam;
  try { localStorage.setItem(ZENE_KULCS, zeneNalam ? '1' : '0'); } catch { /* privát mód */ }
  zeneGombok();
  if (!zeneNalam) zeneLeallit();
  else if (aktualisZene) zeneIndit(aktualisZene.videoId, aktualisZene.kezdes);
}

let lejatszo = null;
let lejatszoKesz = false;
let varakozoVideo = null;
let aktualisZene = null;

const ytSzkript = document.createElement('script');
ytSzkript.src = 'https://www.youtube.com/iframe_api';
document.head.appendChild(ytSzkript);

window.onYouTubeIframeAPIReady = () => {
  lejatszo = new YT.Player('kYtFrame', {
    host: 'https://www.youtube-nocookie.com',
    width: '200', height: '120',
    playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
    events: {
      onReady: () => {
        lejatszoKesz = true;
        if (varakozoVideo) { zeneIndit(varakozoVideo.videoId, varakozoVideo.kezdes); varakozoVideo = null; }
      },
      onStateChange: (e) => { if (e.data === 1) hangGombMutat(false); },
    },
  });
};

let hangEllenorzo = null;

function hangGombMutat(mutasd) {
  const gomb = $('qHangGomb');
  if (gomb) gomb.hidden = !mutasd;
}

function zeneIndit(videoId, kezdesMp) {
  aktualisZene = { videoId, kezdes: kezdesMp };
  if (!zeneNalam) return;
  if (!lejatszo || !lejatszoKesz) { varakozoVideo = { videoId, kezdes: kezdesMp }; return; }
  try {
    lejatszo.loadVideoById({ videoId, startSeconds: kezdesMp || 0 });
    lejatszo.playVideo();
  } catch { /* a lejátszó még nem áll készen */ }

  // Mobilon a böngésző letilthatja a hang automatikus indítását: ha nem szól,
  // felajánljuk a koppintást.
  clearTimeout(hangEllenorzo);
  hangEllenorzo = setTimeout(() => {
    let jatszik = false;
    try { jatszik = lejatszo.getPlayerState() === 1; } catch { /* nem tudjuk */ }
    hangGombMutat(!jatszik && zeneNalam && allapot && allapot.allapot === 'kerdes');
  }, 1600);
}

function zeneLeallit() {
  clearTimeout(hangEllenorzo);
  hangGombMutat(false);
  varakozoVideo = null;
  if (lejatszo && lejatszoKesz) { try { lejatszo.pauseVideo(); } catch { /* nem baj */ } }
}

function zeneElfelejt() {
  aktualisZene = null;
  zeneLeallit();
}

// valós idejű kapcsolat

let firestoreLeiratkozas = null;

function kapcsolatBont() {
  if (forras) { forras.close(); forras = null; }
  if (firestoreLeiratkozas) { firestoreLeiratkozas(); firestoreLeiratkozas = null; }
}

function kapcsolatElveszett(uzenet) {
  kapcsolatBont();
  munkamenetTorol();
  munkamenet = null;
  nezet('menu');
  hibaKiir('menuHiba', uzenet);
}

async function csatlakozStream() {
  if (!munkamenet) return;
  kapcsolatBont();

  if ((await modMeghataroz()) === 'firestore') {
    const FS = window.AstheticFirestore;
    firestoreLeiratkozas = FS.figyel(
      munkamenet.kod,
      munkamenet.jatekosId,
      (uj) => {
        allapot = uj;
        // Oldalfrissítés után a szobavezetőnek újra át kell vennie a vezetést.
        if (uj.host) window.AstheticVezeto.indit(munkamenet.kod);
        kirajzol();
      },
      (hiba) => kapcsolatElveszett(hiba && hiba.message ? hiba.message : 'A kapcsolat megszakadt, vagy a szoba megszűnt.'),
    );
    return;
  }

  forras = new EventSource(`${apiBazis()}/api/stream?kod=${encodeURIComponent(munkamenet.kod)}&jatekos=${encodeURIComponent(munkamenet.jatekosId)}`);
  forras.onmessage = (e) => {
    try { allapot = JSON.parse(e.data); } catch { return; }
    kirajzol();
  };
  forras.onerror = () => {
    if (forras && forras.readyState === EventSource.CLOSED) {
      kapcsolatElveszett('A kapcsolat megszakadt, vagy a szoba megszűnt.');
    }
  };
}

// megjelenítés

let elozoAllapotNev = null;
let elozoKor = null;
let elozoTartalom = null;
let elozoZene = null;
let elozoValaszNyitva = null;
let elozoEredmeny = null;

function kirajzol() {
  if (!allapot) return;
  if (allapot.allapot === 'lobby') rajzolLobby();
  else if (allapot.allapot === 'kerdes') rajzolKerdes();
  else if (allapot.allapot === 'eredmeny') rajzolEredmeny();
  else if (allapot.allapot === 'vege') rajzolVege();
  zeneGombok();
  elozoAllapotNev = allapot.allapot;
  elozoKor = allapot.kor;
}

function szobaMod() {
  return (allapot && allapot.beallitas && allapot.beallitas.jatekmod) || 'klasszikus';
}

// --- váró ---
let lobbyLetszamElozo = 0;
function rajzolLobby() {
  nezet('lobby');
  zeneElfelejt();

  const letszam = (allapot.jatekosok || []).length;
  if (elozoAllapotNev === 'lobby' && letszam > lobbyLetszamElozo) FX.hang('belepes');
  lobbyLetszamElozo = letszam;

  $('lobbyKod').textContent = allapot.kod;
  $('lobbyLetszam').textContent = (allapot.jatekosok || []).filter((j) => !j.nezo).length;
  $('lobbyMod').textContent = MOD_NEV[szobaMod()] || '';
  $('lobbyMod').dataset.mod = szobaMod();

  $('lobbyJatekosok').innerHTML = allapot.jatekosok
    .map((j) => `<span class="kplayer ${j.host ? 'kplayer--host' : ''} ${j.id === allapot.jatekosId ? 'kplayer--en' : ''}">${avatar(j, 'kavatar kavatar--kicsi')}${szoveg(j.nev)}${j.host ? '<span class="kplayer__crown" title="Szobavezető">★</span>' : ''}</span>`)
    .join('');

  $('lobbyBeallitas').innerHTML = beallitasOsszegzes(allapot.beallitas)
    .map((r) => `<span>${szoveg(r)}</span>`).join('');

  $('inditBtn').hidden = !allapot.host;
  $('lobbyHint').textContent = allapot.host
    ? 'Ezt a kódot írják be a többiek, vagy olvassák be a QR-kódot – te indítod a játékot'
    : 'Várunk a szobavezetőre, hogy elindítsa a játékot';

  $('lobbyLinkBtn').hidden = false;
  qrKirajzol(allapot.host ? meghivoLink(allapot.kod) : null);
}

function beallitasOsszegzes(b) {
  const r = [];
  const m = b.jatekmod || 'klasszikus';
  r.push(`${b.korokSzama} kör`, `${b.valaszIdoMp} mp`);
  if (m === 'klasszikus') {
    r.push('tipp: ' + b.tipusok.map((t) => TIPUS_NEV[t]).join(', '));
    if (b.tipusok.includes('year')) r.push(b.evMod === 'pontos' ? 'pontos év' : 'évszám: időszak');
  }
  if (m === 'dalszoveg') r.push(`${b.dalszovegSorok || 2} sor szöveg`);
  if (Array.isArray(b.kategoriak) && b.kategoriak.length && b.kategoriak.length < 4) {
    r.push(b.kategoriak.map((k) => KAT_NEV[k]).join(' + '));
  }
  if (b.sorozatBonusz) r.push('sorozat-bónusz');
  if (b.evTol > 1900 || b.evIg < 2100) r.push(`${b.evTol}–${b.evIg}`);
  if (b.mindenkiHallja) r.push('zene mindenkinél');
  if (b.publikus) r.push('nyilvános');
  return r;
}

function meghivoLink(kod) {
  const alap = window.ASTHETIC && window.ASTHETIC.natív
    ? 'https://asthetic.hu/kahoot'
    : location.origin + location.pathname;
  return alap + '?kod=' + encodeURIComponent(kod);
}

let qrUtolso = null;
function qrKirajzol(link) {
  const doboz = $('lobbyQr');
  if (!link || typeof window.qrcode !== 'function') { doboz.hidden = true; return; }
  doboz.hidden = false;
  if (qrUtolso === link) return;
  qrUtolso = link;
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    doboz.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: 'QR-kód: ' + link });
  } catch { doboz.hidden = true; }
}

// --- kérdés ---
function jatszokSzama() {
  return (allapot.jatekosok || []).filter((j) => !j.nezo).length;
}

function rajzolKerdes() {
  nezet('kerdes');
  const k = allapot.kerdes;
  if (!k) return;
  const kmod = k.mod || szobaMod();
  const idogep = kmod === 'idogep';

  $('qKor').textContent = `${allapot.kor}. kör / ${allapot.korokSzama}`;
  $('qSajat').innerHTML = sajatHelyezes();
  $('qSzoveg').textContent = k.csakSzinek
    ? 'Nézd a szobavezető képernyőjét, és válassz színt!'
    : (k.szoveg || '');
  $('kihagyBtn').hidden = !allapot.host;
  $('kilepKerdesBtn').textContent = allapot.host ? 'Szoba bezárása' : 'Kilépés';
  document.body.dataset.kmod = kmod;

  const dsz = $('qDalszoveg');
  if (k.dalszoveg && k.dalszoveg.length) {
    dsz.hidden = false;
    dsz.innerHTML = k.dalszoveg.map((s) => `<span>${szoveg(s)}</span>`).join('');
  } else {
    dsz.hidden = true;
  }

  const hallgatas = k.valaszNyitva === false;
  const nezoVagyok = Boolean(allapot.nezo);

  $('qValaszok').hidden = hallgatas || nezoVagyok || idogep;
  $('qIdogep').hidden = hallgatas || nezoVagyok || !idogep;
  $('qHallgatas').hidden = !hallgatas;
  $('qNezo').hidden = !(nezoVagyok && !hallgatas);

  const ujKor = elozoAllapotNev !== 'kerdes' || elozoKor !== allapot.kor;
  const valaszokMostNyiltak = elozoValaszNyitva === false && k.valaszNyitva !== false;
  elozoValaszNyitva = k.valaszNyitva !== false;

  const tartalom = [allapot.kor, k.csakSzinek, (k.valaszok || []).join('\u0001')].join('|');
  const tartalomValtozott = tartalom !== elozoTartalom;
  elozoTartalom = tartalom;

  if (ujKor || valaszokMostNyiltak) {
    kuldesFolyamatban = false;
    idoLejart = false;
  }

  if (idogep && ujKor) idogepElokeszit(k);

  if (!idogep && (ujKor || valaszokMostNyiltak || tartalomValtozott)) {
    const doboz = $('qValaszok');
    doboz.className = 'kvalaszok' + (k.csakSzinek ? ' kvalaszok--szinek' : '') + (kmod === 'dalszoveg' ? ' kvalaszok--hosszu' : '');
    const valaszok = k.valaszok || [null, null, null, null];
    doboz.innerHTML = valaszok
      .map((v, i) => `
        <button class="kvalasz kvalasz--${i}" type="button" data-index="${i}" aria-label="${'ABCD'[i]} válasz${v ? ': ' + szoveg(v) : ''}">
          <span class="kvalasz__jel" aria-hidden="true">${'ABCD'[i]}</span>
          ${k.csakSzinek ? '' : `<span class="kvalasz__szoveg">${szoveg(v)}</span>`}
        </button>`)
      .join('');
    doboz.querySelectorAll('.kvalasz').forEach((gomb) => {
      gomb.addEventListener('click', () => valaszKuld(Number(gomb.dataset.index)));
    });
  }

  if (ujKor || valaszokMostNyiltak) {
    document.body.classList.toggle('is-szol', kmod !== 'dalszoveg');
    visszaszamlalIndit(hallgatas ? k.hallgatasHatraMs : k.hatralevoMs, hallgatas);
  }

  // A dal körönként egyszer indul, amikor az ADOTT kör dala megérkezik.
  const zene = k.videoId ? allapot.kor + ':' + k.videoId : null;
  if (zene && zene !== elozoZene) {
    elozoZene = zene;
    zeneIndit(k.videoId, k.kezdesMp);
  } else if (!k.videoId && ujKor) {
    zeneElfelejt();
  }

  const valaszoltam = allapot.sajatValasz !== null && allapot.sajatValasz !== undefined;
  const statusz = $('qStatusz');
  if (valaszoltam) {
    kuldesFolyamatban = false;
    if (idogep) {
      idogepZar(true);
      statusz.textContent = `Tipped: ${allapot.sajatValasz} · ${allapot.valaszoltakSzama}/${jatszokSzama()} játékos tippelt`;
    } else {
      document.querySelectorAll('.kvalasz').forEach((g, i) => {
        g.disabled = true;
        g.classList.toggle('is-valasztott', i === allapot.sajatValasz);
      });
      statusz.textContent = `Válaszod elküldve · ${allapot.valaszoltakSzama}/${jatszokSzama()} játékos válaszolt`;
    }
  } else {
    const tilt = kuldesFolyamatban || idoLejart;
    if (idogep) idogepZar(tilt);
    document.querySelectorAll('.kvalasz').forEach((g) => {
      g.disabled = tilt;
      if (!kuldesFolyamatban) g.classList.remove('is-valasztott');
    });
    statusz.textContent = idoLejart && !nezoVagyok
      ? 'Lejárt az idő – mindjárt jön az eredmény.'
      : `${allapot.valaszoltakSzama}/${jatszokSzama()} játékos válaszolt`;
  }
}

let kuldesFolyamatban = false;
let idoLejart = false;

/** A saját állásunk a kérdés fejlécében. */
function sajatHelyezes() {
  if (allapot.nezo) return '';
  const jatszok = (allapot.jatekosok || []).filter((j) => !j.nezo);
  const i = jatszok.findIndex((j) => j.id === allapot.jatekosId);
  if (i < 0) return '';
  return `<b>${jatszok[i].pont}</b> pont${jatszok.length > 1 ? ` · <b>${i + 1}.</b>/${jatszok.length}` : ''}`;
}

async function valaszKuld(ertek) {
  if (!allapot || allapot.nezo || allapot.allapot !== 'kerdes') return;
  if (allapot.kerdes && allapot.kerdes.valaszNyitva === false) return;
  if (kuldesFolyamatban || idoLejart) return;
  if (allapot.sajatValasz !== null && allapot.sajatValasz !== undefined) return;

  const idogep = (allapot.kerdes.mod || szobaMod()) === 'idogep';
  kuldesFolyamatban = true;
  if (idogep) idogepZar(true);
  else {
    document.querySelectorAll('.kvalasz').forEach((g, i) => {
      g.disabled = true;
      g.classList.toggle('is-valasztott', i === ertek);
    });
  }
  if (navigator.vibrate) { try { navigator.vibrate(30); } catch { /* nem baj */ } }
  FX.hang('katt');
  try {
    await hivas('valasz', {
      kod: munkamenet.kod, jatekosId: munkamenet.jatekosId, valasz: ertek, kor: allapot.kor, mod: idogep ? 'idogep' : 'klasszikus',
    });
  } catch (e) {
    kuldesFolyamatban = false;
    if (idogep) idogepZar(idoLejart);
    document.querySelectorAll('.kvalasz').forEach((g) => {
      g.disabled = idoLejart;
      g.classList.remove('is-valasztott');
    });
    $('qStatusz').textContent = (e && e.message ? e.message : 'Nem sikerült elküldeni.') + ' Próbáld újra!';
  }
}

// --- Időgép: évszám-választó ---

function idogepElokeszit(k) {
  const min = k.evMin || 1950;
  const max = k.evMax || new Date().getFullYear();
  const cs = $('qIdogepCsuszka');
  cs.min = String(min);
  cs.max = String(max);
  // A csúszka a tartomány közepéről indul – ne áruljon el semmit.
  cs.value = String(Math.round((min + max) / 2));
  $('qIdogepMin').textContent = min;
  $('qIdogepMax').textContent = max;
  idogepFrissit();
  idogepZar(false);
}

function idogepFrissit() {
  const cs = $('qIdogepCsuszka');
  $('qIdogepEv').textContent = cs.value;
  const arany = (Number(cs.value) - Number(cs.min)) / Math.max(1, Number(cs.max) - Number(cs.min));
  cs.style.setProperty('--kitolt', (arany * 100) + '%');
}

function idogepZar(zarva) {
  $('qIdogep').classList.toggle('is-zarva', zarva);
  $('qIdogepCsuszka').disabled = zarva;
  $('qIdogepKuld').disabled = zarva;
  document.querySelectorAll('.kidogep__lep').forEach((g) => { g.disabled = zarva; });
}

$('qIdogepCsuszka').addEventListener('input', idogepFrissit);
document.querySelectorAll('.kidogep__lep').forEach((g) => g.addEventListener('click', () => {
  const cs = $('qIdogepCsuszka');
  cs.value = String(Math.min(Number(cs.max), Math.max(Number(cs.min), Number(cs.value) + Number(g.dataset.lep))));
  idogepFrissit();
}));
$('qIdogepKuld').addEventListener('click', () => valaszKuld(Number($('qIdogepCsuszka').value)));

// --- visszaszámláló ---
let visszaszamlaloId = null;
function visszaszamlalIndit(hatralevoMs, hallgatasE) {
  clearInterval(visszaszamlaloId);
  const teljes = hallgatasE
    ? Math.max(1, (allapot.beallitas.elobbZeneMp || 1) * 1000)
    : (allapot.beallitas.valaszIdoMp || 30) * 1000;
  const vege = Date.now() + hatralevoMs;
  const idoEl = $('qIdo');
  const sav = $('qSav');
  let elozoMp = null;

  // Csak akkor írunk a DOM-ba, ha változott valami (iPhone-on minden írás drága).
  const frissit = () => {
    const maradt = Math.max(0, vege - Date.now());
    const mp = Math.ceil(maradt / 1000);
    if (mp !== elozoMp) {
      elozoMp = mp;
      idoEl.textContent = mp;
      idoEl.classList.toggle('is-keves', mp <= 10 && mp > 5);
      idoEl.classList.toggle('is-veszely', mp <= 5);
      const valaszoltam = allapot && allapot.sajatValasz !== null && allapot.sajatValasz !== undefined;
      if (mp <= 5 && mp > 0 && !hallgatasE && !valaszoltam) FX.hang('tik');
    }
    sav.style.transform = `scaleX(${Math.max(0, Math.min(1, maradt / teljes)).toFixed(3)})`;
    if (maradt <= 0) {
      clearInterval(visszaszamlaloId);
      if (!hallgatasE && allapot && allapot.allapot === 'kerdes' && !idoLejart) {
        idoLejart = true;
        kirajzol();
      }
    }
  };

  frissit();
  visszaszamlaloId = setInterval(frissit, 200);
}

// --- kör eredménye ---
function rajzolEredmeny() {
  nezet('eredmeny');
  clearInterval(visszaszamlaloId);
  document.body.classList.remove('is-szol');

  const e = allapot.eredmeny;
  if (!e) return;
  const emod = e.mod || szobaMod();
  const idogep = emod === 'idogep';
  const ujEredmeny = elozoEredmeny !== allapot.kor;
  elozoEredmeny = allapot.kor;

  // A dalszöveg-módban most szólal meg a dal; a többiben a kör végén elhallgat.
  if (emod === 'dalszoveg' && e.dal && e.dal.videoId && zeneElerheto()) {
    if (ujEredmeny) zeneIndit(e.dal.videoId, allapot.beallitas.kezdesMp);
  } else if (ujEredmeny) {
    zeneElfelejt();
  }

  // 1) a dal
  $('eDalCim').textContent = e.dal.cim;
  $('eDalEloado').textContent = e.dal.eloado + (e.dal.szereplok ? ' · ' + e.dal.szereplok : '');
  // A karácsonyi daloknál az év nem számít (sokszor csak a kiadásé ismert).
  $('eDalMeta').innerHTML = [e.dal.mufaj === 'Karácsonyi' ? null : e.dal.ev, e.dal.mufaj].filter(Boolean).map((x) => `<span>${szoveg(x)}</span>`).join('');

  // A dal csoportja és a „Hibás?” gomb – körönként egyszer rajzoljuk.
  if (ujEredmeny) {
    $('eLemez').innerHTML = e.dal.videoId
      ? `<img src="https://i.ytimg.com/vi/${szoveg(e.dal.videoId)}/mqdefault.jpg" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  }
  if (ujEredmeny && window.AstheticHibajelzes) {
    const hj = $('eHibajelzes');
    hj.innerHTML = window.AstheticHibajelzes.gombHtml(e.dal);
    window.AstheticHibajelzes.kot(hj, e.dal);
  }

  const dsz = $('eDalszoveg');
  if (e.dalszoveg && e.dalszoveg.length) {
    dsz.hidden = false;
    dsz.innerHTML = e.dalszoveg.map((s) => `<span>${szoveg(s)}</span>`).join('');
  } else dsz.hidden = true;

  // 2) a saját eredményünk – rögtön a dal alatt, nem kell keresni a táblázatban
  const sajat = (e.korEredmeny || []).find((r) => r.id === allapot.jatekosId);
  const sajatEl = $('eSajat');
  if (sajat && !allapot.nezo) {
    const jatszok = (allapot.jatekosok || []).filter((j) => !j.nezo);
    const helyezes = jatszok.findIndex((j) => j.id === allapot.jatekosId) + 1;
    if (ujEredmeny) FX.hang(!sajat.jo ? (sajat.szerzett > 0 ? 'katt' : 'rossz') : sajat.sorozat >= 3 ? 'sorozat' : 'jo');
    let cim;
    let fajta;
    if (!sajat.valaszolt) { cim = 'Kimaradt ez a kör'; fajta = 'semmi'; }
    else if (idogep) {
      fajta = sajat.elteres === 0 ? 'jo' : sajat.jo ? 'jo' : sajat.szerzett > 0 ? 'kozel' : 'rossz';
      cim = sajat.elteres === 0 ? 'Telitalálat!' : `${sajat.elteres} évet tévedtél`;
    } else if (sajat.jo) { cim = 'Eltaláltad!'; fajta = 'jo'; } else { cim = 'Most nem talált'; fajta = 'rossz'; }

    const reszletek = [];
    if (sajat.sorozat >= 2) reszletek.push(`<b>${sajat.sorozat}</b> találat sorozatban${sajat.bonusz ? ` (+${sajat.bonusz})` : ''}`);
    if (sajat.sorrend && jatszok.length > 1) reszletek.push(`<b>${sajat.sorrend}.</b> válaszoló`);
    reszletek.push(`<b>${sajat.osszpont}</b> pont`);
    if (jatszok.length > 1) reszletek.push(`<b>${helyezes}.</b> hely`);

    sajatEl.hidden = false;
    sajatEl.className = 'ksajat ksajat--' + fajta;
    sajatEl.innerHTML = `
      <div class="ksajat__fo"><strong>${cim}</strong>${sajat.szerzett > 0 ? `<span class="ksajat__pont">+${sajat.szerzett}</span>` : ''}</div>
      <div class="ksajat__reszlet">${reszletek.map((r) => `<span>${r}</span>`).join('')}</div>`;
  } else {
    sajatEl.hidden = true;
  }

  // 3) Időgép: idővonal a tippekkel
  const vonal = $('eIdovonal');
  if (idogep) {
    vonal.hidden = false;
    vonal.innerHTML = idovonalRajz(e, allapot);
  } else vonal.hidden = true;

  // 4) ki mit választott – a helyes válasz kiemelve
  $('eEloszlas').hidden = idogep;
  if (!idogep) $('eEloszlas').innerHTML = eloszlasRajz(e);

  // 5) az összesített állás, a kör előttihez képesti elmozdulással
  $('eTabla').innerHTML = allasRajz(e.korEredmeny || [], idogep);
  if (ujEredmeny) {
    $('eTabla').querySelectorAll('[data-pont]').forEach((el) => FX.porget(el, Number(el.dataset.elotte), Number(el.dataset.pont), 900));
  }

  $('kovetkezoBtn').hidden = !allapot.host;
  if (ujEredmeny || !autoIdozito) $('kovetkezoBtn').textContent = e.utolsoKor ? 'Végeredmény' : 'Következő kör';
  $('kilepEredmenyBtn').textContent = allapot.host ? 'Szoba bezárása' : 'Kilépés';
  $('eVarunk').textContent = allapot.host ? '' : 'Várunk a szobavezetőre…';
  $('eVezetoSav').classList.toggle('kvezetosav--host', Boolean(allapot.host));
  if (ujEredmeny) { window.scrollTo(0, 0); autoTovabbIndit(e.utolsoKor); }
}

/** A négy válasz, mellettük azok, akik rá szavaztak. */
function eloszlasRajz(e) {
  const jatekosok = allapot.jatekosok || [];
  const sajat = (e.korEredmeny || []).find((r) => r.id === allapot.jatekosId);
  return (e.valaszok || []).map((v, i) => {
    const kik = (e.korEredmeny || []).filter((r) => r.valaszolt && r.valasz === i);
    const helyes = i === e.helyesIndex;
    const enyem = Boolean(sajat && sajat.valaszolt && sajat.valasz === i);
    const kepek = kik.slice(0, 6).map((r) => avatar(jatekosok.find((x) => x.id === r.id) || r, 'kavatar kavatar--mini')).join('');
    return `<div class="kelosz kvalasz--${i} ${helyes ? 'is-helyes' : ''} ${enyem ? 'is-enyem' : ''}">
        <span class="kvalasz__jel" aria-hidden="true"></span>
        <span class="kelosz__szoveg">${szoveg(v)}${enyem ? '<small>a te válaszod</small>' : ''}</span>
        <span class="kelosz__kik" title="${szoveg(kik.map((r) => r.nev).join(', '))}">${kepek}${kik.length > 6 ? `<b>+${kik.length - 6}</b>` : ''}</span>
        ${helyes ? '<svg class="kelosz__pipa" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Helyes válasz"><path d="m5 12.500 4.500 4.500L19 7.500"/></svg>' : ''}
      </div>`;
  }).join('');
}

function allasRajz(korEredmeny, idogep) {
  // Pontegyenlőségnél a belépés sorrendje dönt – ugyanúgy, mint a végeredményben.
  const belepes = new Map((allapot.jatekosok || []).map((j, i) => [j.id, i]));
  const holtverseny = (a, b) => (belepes.get(a.id) ?? 999) - (belepes.get(b.id) ?? 999);
  const elotte = korEredmeny.slice().sort((a, b) => (b.osszpont - b.szerzett) - (a.osszpont - a.szerzett) || holtverseny(a, b));
  const elozoHely = new Map(elotte.map((r, i) => [r.id, i]));
  const volt = elotte.some((r) => r.osszpont - r.szerzett > 0);
  return korEredmeny.slice().sort((a, b) => b.osszpont - a.osszpont || holtverseny(a, b)).map((r, i) => {
    const mozgas = volt ? elozoHely.get(r.id) - i : 0;
    const j = (allapot.jatekosok || []).find((x) => x.id === r.id) || r;
    const le = !r.valaszolt ? 'nem válaszolt'
      : idogep ? `${szoveg(r.valasz)} · ${r.elteres === 0 ? 'pontos' : r.elteres + ' év eltérés'}`
        : r.sorozat >= 2 ? `${r.sorozat} találat sorozatban` : r.jo ? 'eltalálta' : 'nem talált';
    return `<li class="kallas__sor ${r.id === allapot.jatekosId ? 'is-en' : ''}">
        <span class="kallas__hely">${i + 1}.</span>
        <span class="kallas__mozgas ${mozgas > 0 ? 'fel' : mozgas < 0 ? 'le' : ''}" ${mozgas ? `aria-label="${Math.abs(mozgas)} hellyel ${mozgas > 0 ? 'előrébb' : 'hátrébb'}"` : 'aria-hidden="true"'}>${mozgas ? Math.abs(mozgas) : ''}</span>
        ${avatar(j, 'kavatar')}
        <span class="kallas__nev"><b>${szoveg(r.nev)}</b><small class="${r.jo ? 'jo' : ''}">${le}</small></span>
        <span class="kallas__pont"><b data-pont="${r.osszpont}" data-elotte="${r.osszpont - r.szerzett}">${r.osszpont}</b><small class="${r.szerzett > 0 ? 'jo' : ''}">${r.szerzett > 0 ? '+' + r.szerzett : '0'}</small></span>
      </li>`;
  }).join('');
}

// Automatikus továbblépés: a szobavezetőnél fut. Ha épp egy hibás dalt jelez,
// vagy a háttérben van az oldal, megáll az óra.
const AUTO_TOVABB_MP = 10;
let autoIdozito = null;

function autoTovabbLeallit() { clearInterval(autoIdozito); autoIdozito = null; }

function autoTovabbIndit(utolsoKor) {
  autoTovabbLeallit();
  if (!allapot.host || !allapot.beallitas.autoTovabb) return;
  let maradt = AUTO_TOVABB_MP;
  const gomb = $('kovetkezoBtn');
  const kiir = () => { gomb.textContent = `${utolsoKor ? 'Végeredmény' : 'Következő kör'} (${maradt})`; };
  kiir();
  autoIdozito = setInterval(() => {
    if (!allapot || allapot.allapot !== 'eredmeny') { autoTovabbLeallit(); return; }
    if (document.hidden || document.querySelector('#eHibajelzes .hjelzes__panel:not([hidden])')) return;
    maradt--;
    if (maradt > 0) { kiir(); return; }
    autoTovabbLeallit();
    gomb.click();
  }, 1000);
}

/** Időgép: a tippek egy idővonalon, a valódi év kiemelve. */
function idovonalRajz(e, all) {
  const ev = Number(e.dal.ev);
  const tippek = (e.korEredmeny || []).filter((r) => r.valaszolt && Number.isFinite(Number(r.valasz)));
  const ertekek = [ev, ...tippek.map((r) => Number(r.valasz))];
  let min = Math.min(...ertekek) - 3;
  let max = Math.max(...ertekek) + 3;
  if (max - min < 16) { const k = (16 - (max - min)) / 2; min -= k; max += k; }
  const hely = (x) => ((x - min) / (max - min)) * 100;
  const pin = tippek.map((r, i) => {
    const j = (all.jatekosok || []).find((x) => x.id === r.id) || r;
    return `<span class="kidovonal__tipp ${r.id === all.jatekosId ? 'is-en' : ''}" style="left:${hely(Number(r.valasz))}%;--sor:${i % 3}" title="${szoveg(r.nev)}: ${szoveg(r.valasz)}">${avatar(j, 'kavatar kavatar--kicsi')}</span>`;
  }).join('');
  return `<div class="kidovonal__sav">
      <span class="kidovonal__cel" style="left:${hely(ev)}%"><b>${ev}</b></span>
      ${pin}
    </div>
    <div class="kidovonal__skala"><span>${Math.round(min)}</span><span>${Math.round(max)}</span></div>`;
}

// --- vége ---
function rajzolVege() {
  nezet('vege');
  clearInterval(visszaszamlaloId);
  document.body.classList.remove('is-szol');
  zeneElfelejt();

  const v = allapot.vegeredmeny || [];
  const most = elozoAllapotNev !== 'vege';
  if (most) {
    window.scrollTo(0, 0);
    if (v.length && v[0].pont > 0) FX.konfetti();
    FX.hang('vege');
  }
  dijakRajzol(v);
  const dobogoSorrend = [1, 0, 2];
  $('vDobogo').style.gridTemplateColumns = v.length === 1 ? 'minmax(0, 240px)' : '';
  $('vDobogo').innerHTML = dobogoSorrend
    .filter((i) => v[i])
    .map((i) => `
      <div class="kdobogo__oszlop">
        <div class="kdobogo__fej">
          ${avatar(v[i], 'kavatar kavatar--dobogo' + (i === 0 ? ' kavatar--elso' : ''))}
          <div class="kdobogo__nev">${szoveg(v[i].nev)}</div>
          <div class="kdobogo__pont">${v[i].pont} pont</div>
        </div>
        <div class="kdobogo__hely kdobogo__hely--${i + 1}">
          <span class="kdobogo__helyszam">${i + 1}.</span>
        </div>
      </div>`)
    .join('');

  $('ujraBtn').hidden = !allapot.host;
  $('ujJatekBtn').textContent = allapot.host ? 'Szoba bezárása' : 'Kilépés';
  $('vVarunk').textContent = allapot.host
    ? 'Ugyanezzel a társasággal új menetet indíthatsz – a már lejátszott dalok nem jönnek újra.'
    : 'Ha a szobavezető új menetet indít, maradj itt: magától indul.';

  $('vTabla').innerHTML = v
    .map((j, i) => `
      <tr class="${j.id === allapot.jatekosId ? 'is-en' : ''}">
        <td class="szam ktabla__hely">${i + 1}.</td>
        <td><span class="knevcella">${avatar(j, 'kavatar kavatar--kicsi')}<span>${szoveg(j.nev)}</span></span></td>
        <td class="szam"><b>${j.pont}</b></td>
      </tr>`)
    .join('');
}

/** Kis díjak a végén: találatok, leghosszabb sorozat, leggyorsabb jó válaszok. */
function dijakRajzol(v) {
  const doboz = $('vDijak');
  const legjobb = (kulcs, kisebb) => v.filter((j) => Number.isFinite(j[kulcs]) && j[kulcs] !== null)
    .sort((a, b) => (kisebb ? a[kulcs] - b[kulcs] : b[kulcs] - a[kulcs]))[0];
  const dijak = [];
  const talalat = legjobb('joDb');
  if (talalat && talalat.joDb > 0) dijak.push(['Legtöbb találat', talalat, `${talalat.joDb} / ${allapot.korokSzama}`]);
  const sorozat = legjobb('legSorozat');
  if (sorozat && sorozat.legSorozat >= 2) dijak.push(['Leghosszabb sorozat', sorozat, `${sorozat.legSorozat} egymás után`]);
  const gyors = legjobb('atlagMs', true);
  if (gyors) dijak.push(['Leggyorsabb ujj', gyors, `átlag ${(gyors.atlagMs / 1000).toFixed(1).replace('.', ',')} mp`]);
  doboz.hidden = !dijak.length;
  doboz.innerHTML = dijak.map(([nev, j, ertek]) => `<div class="kdij">
      <span class="kdij__nev">${nev}</span>
      ${avatar(j, 'kavatar')}
      <b>${szoveg(j.nev)}</b>
      <span class="kdij__ertek">${ertek}</span>
    </div>`).join('');
}

function sajatProfil() {
  return (window.AstheticFiok && window.AstheticFiok.felhasznalo) || null;
}

/** Kerek profilkép; ha nincs, vagy nem töltődik be, a név kezdőbetűje látszik. */
function avatar(j, osztaly = 'kavatar') {
  const betu = szoveg((String((j && j.nev) || '?').trim()[0] || '?').toUpperCase());
  const kep = j && j.kep ? `<img src="${szoveg(j.kep)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  return `<span class="${osztaly}" style="--av:${avatarSzin(j && (j.id || j.nev))}"><b>${betu}</b>${kep}</span>`;
}

const AVATAR_SZINEK = ['#B0603A', '#2F6B8F', '#4C7A3F', '#8A4B8F', '#A8781C', '#3E6E6A', '#A33D4F', '#5A5FA8', '#7A5A3A', '#2E7D6B'];

function avatarSzin(kulcs) {
  let h = 2166136261;
  for (const c of String(kulcs || '')) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return AVATAR_SZINEK[(h >>> 0) % AVATAR_SZINEK.length];
}

function szoveg(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

// szobabeállítások: játékmód, kategóriák, évtartomány

let dalok = null;          // a teljes dallista (a számlálókhoz)
let evSavKesz = false;
let tartomanyMin = 1900;
let tartomanyMax = new Date().getFullYear();

function valasztottMod() {
  const r = document.querySelector('input[name="jatekmod"]:checked');
  return r ? r.value : 'klasszikus';
}

function valasztottKategoriak() {
  return [...document.querySelectorAll('input[name="kategoria"]:checked')].map((x) => x.value);
}

function modValtozott() {
  const m = valasztottMod();
  document.querySelectorAll('[data-csak]').forEach((el) => { el.hidden = el.dataset.csak !== m; });
  document.querySelectorAll('[data-nem]').forEach((el) => { el.hidden = el.dataset.nem === m; });
  $('modLeiras').textContent = MOD_LEIRAS[m];
  $('kezdesCimke').textContent = m === 'dalszoveg'
    ? 'A megfejtésnél a dal hányadik mp-től szóljon'
    : 'A dal hányadik mp-től szóljon';
  if (m === 'idogep') $('csakSzinekInput').checked = false;
  evSavKirajzol();
}

/** A beállításoknak megfelelő dalok (évtartomány nélkül). */
function szurtDalok() {
  if (!dalok) return [];
  const kat = valasztottKategoriak();
  const K = window.AstheticKerdesek;
  return dalok.filter((d) => Number.isFinite(d.year)
    && kat.includes(K.kategoria(d))
    && (valasztottMod() !== 'dalszoveg' || d.lrclib));
}

async function evSavElokeszit() {
  if (evSavKesz) { evSavKirajzol(); return; }
  try {
    dalok = window.AstheticDalok
      ? await window.AstheticDalok.betolt()
      : await fetch('adatbazis/songs.json').then((v) => { if (!v.ok) throw new Error('nem töltődött be'); return v.json(); });
    const evek = dalok.map((d) => d.year).filter(Number.isFinite);
    if (!evek.length) throw new Error('üres');
    tartomanyMin = Math.min(...evek);
    tartomanyMax = Math.max(...evek);
  } catch {
    $('evSav').hidden = true;
    evSavKesz = true;
    return;
  }

  for (const [azon, ertek] of [['evTolInput', tartomanyMin], ['evIgInput', tartomanyMax]]) {
    const el = $(azon);
    el.min = String(tartomanyMin);
    el.max = String(tartomanyMax);
    el.step = '1';
    el.value = String(ertek);
    el.addEventListener('input', () => evSavValtozott(azon));
  }
  evSavKesz = true;
  evSavKirajzol();
}

function evSavValtozott(azon) {
  const tolEl = $('evTolInput');
  const igEl = $('evIgInput');
  if (azon === 'evTolInput') tolEl.value = String(Math.min(Number(tolEl.value), Number(igEl.value)));
  else igEl.value = String(Math.max(Number(igEl.value), Number(tolEl.value)));
  evSavKirajzol();
}

function evSavErtek() {
  if (!dalok) return null;
  return { tol: Number($('evTolInput').value), ig: Number($('evIgInput').value) };
}

function evSavKirajzol() {
  const ertek = evSavErtek();
  if (!ertek) return;

  const szelesseg = Math.max(1, tartomanyMax - tartomanyMin);
  document.querySelectorAll('#korszakok button').forEach((g) => {
    const [tol, ig] = g.dataset.korszak === '-' ? [tartomanyMin, tartomanyMax] : g.dataset.korszak.split('-').map(Number);
    g.setAttribute('aria-pressed', String(ertek.tol === Math.max(tartomanyMin, tol) && ertek.ig === Math.min(tartomanyMax, ig)));
  });
  $('evTolCimke').textContent = ertek.tol;
  $('evIgCimke').textContent = ertek.ig;
  const bal = ((ertek.tol - tartomanyMin) / szelesseg) * 100;
  const jobb = ((ertek.ig - tartomanyMin) / szelesseg) * 100;
  $('evKitolt').style.left = bal + '%';
  $('evKitolt').style.width = Math.max(0, jobb - bal) + '%';

  const K = window.AstheticKerdesek;
  // Az Időgépben karácsonyi dal nem jön (ott csak az év a kérdés).
  const evbenVan = (d) => d.year >= ertek.tol && d.year <= ertek.ig && !(valasztottMod() === 'idogep' && K.kategoria(d) === 'karacsonyi');
  const tartomanyban = dalok.filter((d) => evbenVan(d)
    && (valasztottMod() !== 'dalszoveg' || d.lrclib));
  for (const kat of ['magyar', 'kulfoldi', 'mulatos', 'karacsonyi']) {
    const el = document.querySelector(`[data-kat-db="${kat}"]`);
    if (el) el.textContent = tartomanyban.filter((d) => K.kategoria(d) === kat).length;
  }

  const db = szurtDalok().filter(evbenVan).length;
  const korok = Number($('korokInput').value) || 0;
  const hint = $('evDarab');
  hint.textContent = `${db} dal játszható${valasztottMod() === 'dalszoveg' ? ' (amelyikhez van dalszöveg)' : ''}.`;
  hint.classList.toggle('is-keves', db < korok);
  if (db < korok) hint.textContent = `Csak ${db} dal felel meg a beállításoknak – kevesebb, mint a ${korok} kör.`;
}

// műveletek

const NEV_KULCS = 'asthetic-nev';

function nevErteke() {
  return $('nevInput').value.trim();
}

document.querySelectorAll('input[name="jatekmod"]').forEach((r) => r.addEventListener('change', modValtozott));
document.querySelectorAll('input[name="kategoria"]').forEach((c) => c.addEventListener('change', evSavKirajzol));
$('korokInput').addEventListener('input', () => { if (evSavKesz && dalok) evSavKirajzol(); });

function letrehozNyit(m) {
  if (!nevErteke()) { hibaKiir('menuHiba', 'Előbb írd be a neved.'); $('nevInput').focus(); return; }
  hibaKiir('menuHiba', '');
  const radio = document.querySelector(`input[name="jatekmod"][value="${m || 'klasszikus'}"]`);
  if (radio) radio.checked = true;
  modValtozott();
  nezet('letrehoz');
  window.scrollTo(0, 0);
  evSavElokeszit();
}

document.querySelectorAll('#menuModok .kmod').forEach((g) => g.addEventListener('click', () => letrehozNyit(g.dataset.mod)));

// Belépés kóddal rögtön a menüből
function menuBelep() {
  const kod = $('menuKodInput').value.trim().toUpperCase();
  if (!nevErteke()) { hibaKiir('menuHiba', 'Előbb írd be a neved.'); $('nevInput').focus(); return; }
  if (kod.length !== 4) { hibaKiir('menuHiba', 'A szobakód 4 karakter hosszú.'); $('menuKodInput').focus(); return; }
  hibaKiir('menuHiba', '');
  gombbal($('menuBelepBtn'), () => csatlakozas(kod));
}
$('menuBelepBtn').addEventListener('click', menuBelep);
$('menuKodInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') menuBelep(); });

// Számmezők − / + gombokkal: telefonon ne kelljen billentyűzet hozzájuk.
document.querySelectorAll('input[data-lepes]').forEach((mezo) => {
  const doboz = document.createElement('div');
  doboz.className = 'klepteto';
  mezo.before(doboz);
  const gomb = (irany, jel, nev) => {
    const g = document.createElement('button');
    g.type = 'button';
    g.textContent = jel;
    g.setAttribute('aria-label', nev);
    g.addEventListener('click', () => {
      const lepes = Number(mezo.dataset.lepes);
      const most = Number(mezo.value) || 0;
      // Kerek értékekre ugrik: 1 → 5 → 10, visszafelé 5 → 1.
      const uj = irany > 0 ? (Math.floor(most / lepes) + 1) * lepes : (Math.ceil(most / lepes) - 1) * lepes;
      mezo.value = String(Math.min(Number(mezo.max), Math.max(Number(mezo.min), uj)));
      mezo.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return g;
  };
  doboz.append(gomb(-1, '−', 'Kevesebb'), mezo, gomb(1, '+', 'Több'));
});

document.querySelectorAll('#korszakok button').forEach((g) => g.addEventListener('click', () => {
  if (!dalok) return;
  const [tol, ig] = g.dataset.korszak === '-' ? [tartomanyMin, tartomanyMax] : g.dataset.korszak.split('-').map(Number);
  $('evTolInput').value = String(Math.max(tartomanyMin, tol));
  $('evIgInput').value = String(Math.min(tartomanyMax, ig));
  evSavKirajzol();
}));

// Karácsonyi dalok csak szezonban (november 20. – január 6.) vannak alapból bekapcsolva.
function karacsonyiSzezon(d = new Date()) {
  const mn = (d.getMonth() + 1) * 100 + d.getDate();
  return mn >= 1120 || mn <= 106;
}

// A legutóbbi szobabeállítások megmaradnak (a karácsonyi kapcsolót a naptár dönti el).
const BEALLITAS_KULCS = 'asthetic-kviz-beallitas';
const JEGYZETT = ['tipusYear', 'tipusArtist', 'tipusTitle', 'korokInput', 'idoInput', 'kezdesInput', 'pontInput', 'elobbZeneInput',
  'sorozatInput', 'autoTovabbInput', 'mindenkiHalljaInput', 'publikusInput', 'mindenkiUtanInput', 'vezetoJatszikInput', 'csakSzinekInput'];

function beallitasMegjegyez() {
  const adat = { mezok: {}, kat: valasztottKategoriak().filter((k) => k !== 'karacsonyi') };
  for (const id of JEGYZETT) { const el = $(id); adat.mezok[id] = el.type === 'checkbox' ? el.checked : el.value; }
  for (const n of ['evMod', 'sorok']) { const r = document.querySelector(`input[name="${n}"]:checked`); if (r) adat[n] = r.value; }
  try { localStorage.setItem(BEALLITAS_KULCS, JSON.stringify(adat)); } catch { /* privát mód */ }
}

(function beallitasVisszatolt() {
  document.querySelector('input[name="kategoria"][value="karacsonyi"]').checked = karacsonyiSzezon();
  let adat = null;
  try { adat = JSON.parse(localStorage.getItem(BEALLITAS_KULCS) || 'null'); } catch { /* sérült adat */ }
  if (!adat || !adat.mezok) return;
  for (const id of JEGYZETT) {
    if (adat.mezok[id] === undefined) continue;
    if ($(id).type === 'checkbox') $(id).checked = Boolean(adat.mezok[id]); else $(id).value = adat.mezok[id];
  }
  if (Array.isArray(adat.kat) && adat.kat.length) {
    document.querySelectorAll('input[name="kategoria"]').forEach((c) => { if (c.value !== 'karacsonyi') c.checked = adat.kat.includes(c.value); });
  }
  for (const n of ['evMod', 'sorok']) { const r = document.querySelector(`input[name="${n}"][value="${adat[n]}"]`); if (r) r.checked = true; }
})();

$('letrehozVisszaBtn').addEventListener('click', () => nezet('menu'));
$('csatlakozVisszaBtn').addEventListener('click', () => nezet('menu'));

$('letrehozBtn').addEventListener('click', async () => {
  const jatekmod = valasztottMod();
  const tipusok = [];
  if ($('tipusYear').checked) tipusok.push('year');
  if ($('tipusArtist').checked) tipusok.push('artist');
  if ($('tipusTitle').checked) tipusok.push('title');

  if (jatekmod === 'klasszikus' && tipusok.length === 0) {
    hibaKiir('letrehozHiba', 'Legalább egy kérdéstípust válassz ki.');
    return;
  }
  const kategoriak = valasztottKategoriak();
  if (!kategoriak.length) {
    hibaKiir('letrehozHiba', 'Legalább egy dalfajtát (magyar, külföldi, mulatós, karácsonyi) válassz ki.');
    return;
  }

  let evek = evSavErtek();
  if (evek && evek.tol <= tartomanyMin && evek.ig >= tartomanyMax) evek = null;
  if (dalok) {
    const jatszhato = szurtDalok().filter((d) => !evek || (d.year >= evek.tol && d.year <= evek.ig)).length;
    if (jatszhato === 0) {
      hibaKiir('letrehozHiba', 'Ezekkel a beállításokkal egyetlen dal sincs – válassz szélesebb korszakot vagy több dalfajtát.');
      return;
    }
  }

  const gomb = $('letrehozBtn');
  if (gomb.disabled) return;
  beallitasMegjegyez();
  gomb.disabled = true;
  try { localStorage.setItem(NEV_KULCS, nevErteke()); } catch { /* privát mód */ }
  try {
    hibaKiir('letrehozHiba', '');
    const sorok = document.querySelector('input[name="sorok"]:checked');
    const evMod = document.querySelector('input[name="evMod"]:checked');
    const adat = await hivas('szoba/letrehoz', {
      nev: nevErteke(),
      kep: sajatProfil() ? sajatProfil().kep : null,
      beallitas: {
        jatekmod,
        kategoriak,
        evMod: evMod ? evMod.value : 'sav',
        dalszovegSorok: sorok ? Number(sorok.value) : 2,
        evTol: evek ? evek.tol : undefined,
        evIg: evek ? evek.ig : undefined,
        korokSzama: Number($('korokInput').value),
        valaszIdoMp: Number($('idoInput').value),
        kezdesMp: Number($('kezdesInput').value),
        alappont: Number($('pontInput').value),
        publikus: $('publikusInput').checked,
        mindenkiHallja: $('mindenkiHalljaInput').checked,
        mindenkiUtanTovabb: $('mindenkiUtanInput').checked,
        csakSzinek: $('csakSzinekInput').checked,
        sorozatBonusz: $('sorozatInput').checked,
        autoTovabb: $('autoTovabbInput').checked,
        vezetoJatszik: $('vezetoJatszikInput').checked,
        elobbZeneMp: Number($('elobbZeneInput').value),
        tipusok: tipusok.length ? tipusok : undefined,
      },
    });
    munkamenet = { kod: adat.kod, jatekosId: adat.jatekosId, nev: nevErteke() };
    munkamenetMent(munkamenet);
    csatlakozStream();
    ebrenTart();
  } catch (e) {
    hibaKiir('letrehozHiba', e.message);
  } finally {
    gomb.disabled = false;
  }
});

$('csatlakozBtn').addEventListener('click', csatlakozas);
$('kodInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') csatlakozas(); });
$('csatlakozNevInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') csatlakozas(); });
async function csatlakozas(kodParam) {
  const kod = (typeof kodParam === 'string' ? kodParam : $('kodInput').value).trim().toUpperCase();
  const hibaHely = $('kv-csatlakoz').classList.contains('is-active') ? 'csatlakozHiba' : 'menuHiba';
  if (kod.length !== 4) { hibaKiir(hibaHely, 'A szobakód 4 karakter hosszú.'); return; }

  if (!$('csatlakozNevMezo').hidden) {
    const nev = $('csatlakozNevInput').value.trim();
    if (!nev) { hibaKiir('csatlakozHiba', 'Előbb írd be a neved.'); $('csatlakozNevInput').focus(); return; }
    $('nevInput').value = nev;
  }
  if (!nevErteke()) { hibaKiir(hibaHely, 'Előbb írd be a neved.'); return; }
  try { localStorage.setItem(NEV_KULCS, nevErteke()); } catch { /* privát mód */ }

  const gomb = $('csatlakozBtn');
  if (csatlakozasFolyik) return;
  csatlakozasFolyik = true;
  gomb.disabled = true;
  hibaKiir(hibaHely, '');
  $('csatlakozAllapot').textContent = 'Csatlakozás… a szobavezető most vesz fel.';

  try {
    const adat = await hivas('szoba/csatlakoz', { kod, nev: nevErteke(), kep: sajatProfil() ? sajatProfil().kep : null });
    munkamenet = { kod: adat.kod, jatekosId: adat.jatekosId, nev: nevErteke() };
    munkamenetMent(munkamenet);
    csatlakozStream();
    ebrenTart();
    if (location.search) history.replaceState(null, '', location.pathname);
  } catch (e) {
    hibaKiir(hibaHely, e.message);
  } finally {
    csatlakozasFolyik = false;
    gomb.disabled = false;
    $('csatlakozAllapot').textContent = '';
  }
}

let csatlakozasFolyik = false;

// A játék alatt ne aludjon el a képernyő (ahol a böngésző engedi).
let ebrenTarto = null;
async function ebrenTart() {
  if (!('wakeLock' in navigator) || ebrenTarto || document.visibilityState !== 'visible') return;
  try {
    ebrenTarto = await navigator.wakeLock.request('screen');
    ebrenTarto.addEventListener('release', () => { ebrenTarto = null; });
  } catch { /* nem támogatott vagy nem engedélyezett */ }
}

/** A gomb a művelet idejére letiltva – egy dupla koppintás ne indítson két kört. */
async function gombbal(gomb, muvelet) {
  if (gomb.disabled) return;
  gomb.disabled = true;
  try { await muvelet(); } finally { gomb.disabled = false; }
}

$('inditBtn').addEventListener('click', () => gombbal($('inditBtn'), async () => {
  hibaKiir('lobbyHiba', '');
  try { await hivas('indit', { kod: munkamenet.kod, jatekosId: munkamenet.jatekosId }); }
  catch (e) { hibaKiir('lobbyHiba', e.message); }
}));

$('kovetkezoBtn').addEventListener('click', () => autoTovabbLeallit());
$('kovetkezoBtn').addEventListener('click', () => gombbal($('kovetkezoBtn'), async () => {
  try { await hivas('kovetkezo', { kod: munkamenet.kod, jatekosId: munkamenet.jatekosId }); }
  catch (e) { $('eVarunk').textContent = e.message; }
}));

$('qHangGomb').addEventListener('click', () => {
  hangGombMutat(false);
  try { lejatszo.playVideo(); } catch { /* nincs mit tenni */ }
});
$('qZeneGomb').addEventListener('click', zeneValt);
$('lobbyZeneGomb').addEventListener('click', zeneValt);
$('eZeneGomb').addEventListener('click', zeneValt);

$('kihagyBtn').addEventListener('click', () => gombbal($('kihagyBtn'), async () => {
  try { await hivas('kihagy', { kod: munkamenet.kod, jatekosId: munkamenet.jatekosId }); }
  catch (e) { $('qStatusz').textContent = e.message; }
}));

$('ujraBtn').addEventListener('click', () => gombbal($('ujraBtn'), async () => {
  hibaKiir('vegeHiba', '');
  try { await hivas('ujra', { kod: munkamenet.kod, jatekosId: munkamenet.jatekosId }); }
  catch (e) { hibaKiir('vegeHiba', e.message); }
}));

$('lobbyLinkBtn').addEventListener('click', async () => {
  if (!allapot) return;
  const link = meghivoLink(allapot.kod);
  const gomb = $('lobbyLinkBtn');
  try {
    if (navigator.share && window.ASTHETIC && window.ASTHETIC.natív) {
      await navigator.share({ title: 'Asthetic Kvízcsata', text: 'Gyere játszani! Szobakód: ' + allapot.kod, url: link });
      return;
    }
    await navigator.clipboard.writeText(link);
    gomb.textContent = 'Link kimásolva ✓';
  } catch {
    gomb.textContent = link;
  }
  setTimeout(() => { gomb.textContent = 'Meghívó link másolása'; }, 2500);
});

// Billentyűzet: 1–4 vagy A–D a válaszokhoz, Enter a következő körhöz.
document.addEventListener('keydown', (e) => {
  if (!allapot) return;
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (allapot.allapot === 'eredmeny' && e.key === 'Enter' && allapot.host && !$('kovetkezoBtn').hidden) {
    e.preventDefault(); $('kovetkezoBtn').click(); return;
  }
  if (allapot.allapot !== 'kerdes') return;
  if ((allapot.kerdes && allapot.kerdes.mod) === 'idogep') {
    if (e.key === 'Enter' && !$('qIdogepKuld').disabled) { e.preventDefault(); $('qIdogepKuld').click(); }
    return;
  }
  const idx = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 }[String(e.key).toLowerCase()];
  if (idx === undefined) return;
  const gomb = document.querySelector(`.kvalasz[data-index="${idx}"]`);
  if (gomb && !gomb.disabled && !$('qValaszok').hidden) { e.preventDefault(); gomb.click(); }
});

$('kilepBtn').addEventListener('click', kilepes);
$('ujJatekBtn').addEventListener('click', kilepes);
$('kilepKerdesBtn').addEventListener('click', kilepes);
$('kilepEredmenyBtn').addEventListener('click', kilepes);

async function kilepes() {
  if (allapot && allapot.host && allapot.allapot !== 'vege'
      && !window.confirm('Biztosan bezárod a szobát? A játék mindenkinek véget ér.')) return;
  try { if (munkamenet) await hivas('kilep', { kod: munkamenet.kod, jatekosId: munkamenet.jatekosId }); } catch { /* mindegy */ }
  kapcsolatBont();
  munkamenetTorol();
  munkamenet = null;
  allapot = null;
  zeneElfelejt();
  autoTovabbLeallit();
  nezet('menu');
  publikusFrissit();
}

// publikus szobák

async function publikusFrissit() {
  try {
    const adat = (await modMeghataroz()) === 'firestore'
      ? await window.AstheticFirestore.publikusSzobak()
      : await (await fetch(apiBazis() + '/api/szobak', { cache: 'no-store' })).json();
    const lista = $('publikusLista');

    if (!adat.szobak.length) {
      lista.innerHTML = '<p class="kures">Most nincs nyitott nyilvános szoba. Nyiss egyet te!</p>';
      return;
    }

    lista.innerHTML = adat.szobak
      .map((sz) => `
        <button class="kszoba" type="button" data-kod="${szoveg(sz.kod)}">
          <span>
            <span class="kszoba__kod">${szoveg(sz.kod)}</span>
            <span class="kszoba__info">${szoveg(sz.hostNev)} szobája · ${sz.jatekosok} játékos · ${sz.korok} kör</span>
          </span>
          <span class="kszoba__mod">${szoveg(MOD_NEV[sz.jatekmod] || 'Klasszikus')}</span>
        </button>`)
      .join('');

    lista.querySelectorAll('.kszoba').forEach((gomb) => {
      gomb.addEventListener('click', () => {
        if (!nevErteke()) { hibaKiir('menuHiba', 'Előbb írd be a neved.'); $('nevInput').focus(); return; }
        csatlakozas(gomb.dataset.kod);
      });
    });
  } catch {
    $('publikusLista').innerHTML = '<p class="kures">A szobalista most nem érhető el.</p>';
  }
}

// indulás

try {
  const mentettNev = localStorage.getItem(NEV_KULCS);
  if (mentettNev && !$('nevInput').value) $('nevInput').value = mentettNev;
} catch { /* privát mód */ }
if (sajatProfil() && sajatProfil().nev && !munkamenet) $('nevInput').value = sajatProfil().nev.slice(0, 20);
$('nevInput').addEventListener('change', () => {
  try { localStorage.setItem(NEV_KULCS, nevErteke()); } catch { /* privát mód */ }
});

document.addEventListener('visibilitychange', () => { if (munkamenet) ebrenTart(); });
modValtozott();

const parameterek = new URLSearchParams(location.search);
const linkKod = (parameterek.get('kod') || '').trim().toUpperCase();
const linkMod = parameterek.get('mod');
if (munkamenet && munkamenet.kod && munkamenet.jatekosId) {
  $('nevInput').value = munkamenet.nev || '';
  csatlakozStream();
  ebrenTart();
} else {
  publikusFrissit();
  setInterval(() => { if (!munkamenet) publikusFrissit(); }, 8000);

  if (/^[A-Z0-9]{4}$/.test(linkKod)) {
    // Meghívó linkről (QR-kódról) érkeztünk: a kód már ki van töltve.
    $('kodInput').value = linkKod;
    $('csatlakozNevInput').value = nevErteke();
    $('csatlakozNevMezo').hidden = false;
    nezet('csatlakoz');
    $('csatlakozNevInput').focus();
  } else if (linkMod && MOD_NEV[linkMod]) {
    // A kezdőlapról egy játékmódra kattintva érkeztünk.
    const kartya = document.querySelector(`#menuModok .kmod[data-mod="${linkMod}"]`);
    if (kartya) kartya.classList.add('is-kiemelt');
    if (nevErteke()) letrehozNyit(linkMod);
    else $('nevInput').focus();
  }
}
