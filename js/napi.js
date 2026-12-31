// Napi kihívás (napi.html)
//
// Minden nap mindenki ugyanazt a 10 kérdést kapja: a dalokat és a kérdéseket
// a nap dátumából számolt seed választja ki (a Kvízcsata kérdésgenerátorával).
// A hét napjainak saját témája van (oldschool, magyar, dalszöveg, Időgép …),
// decemberben karácsonyi napok is jönnek. A heti rendet, a különleges napokat
// és a kérdések számát az adminok állítják (js/jatek-beallitas.js).
//
// Egyedül játszható; a bejelentkezett játékos napi ELSŐ eredménye felkerül a
// ranglistára (napi/{nap}/eredmenyek/{uid} – a szabályok csak létrehozást
// engednek). A ranglistát a Firestore REST-felületén olvassuk, így az
// oldalnak nem kell a teljes Firestore SDK a játékhoz.

(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const K = window.AstheticKerdesek;
  const M = window.AstheticMotor;
  const Fiok = window.AstheticFiok;
  const FX = window.AstheticEffektek || { hang() {}, konfetti() {}, porget(e, _, h) { e.textContent = h; } };

  const Jatek = window.AstheticJatek;
  const Profil = window.AstheticProfil;
  const beallitas = () => Jatek.most.napi;
  const ALAPPONT = 1000;
  const ZENE_KEZDES_MP = 45;
  const ZENE_VARAS_MS = 5000;   // ennyit várunk a zenére, utána mindenképp indul az óra
  const VALASZ_JEL = 'ABCD';

  const szoveg = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ───────────── A nap és a téma ─────────────

  const TEMAK = {
    oldschool: { nev: 'Oldschool hétfő', le: '1990 előtti slágerek – magyar és külföldi vegyesen.', evIg: 1989, kategoriak: ['magyar', 'kulfoldi', 'mulatos'], tipusok: ['artist', 'title', 'year'] },
    magyar: { nev: 'Magyar kedd', le: 'Csak magyar dalok, minden korszakból.', kategoriak: ['magyar'], tipusok: ['artist', 'title', 'year'] },
    dalszoveg: { nev: 'Dalszöveg-szerda', le: 'Pár sor a dalszövegből – melyik dal ez? A zene csak a válasz után szól.', kategoriak: ['magyar', 'kulfoldi'], tipusok: ['dalszoveg'] },
    idogep: { nev: 'Időgép-csütörtök', le: 'Hallgasd meg, és tekerd be az évet! Minél közelebb, annál több pont.', kategoriak: ['magyar', 'kulfoldi', 'mulatos'], tipusok: ['idogep'] },
    kulfoldi: { nev: 'Külföldi péntek', le: 'Nemzetközi slágerek a régi időktől máig.', kategoriak: ['kulfoldi'], tipusok: ['artist', 'title', 'year'] },
    mulatos: { nev: 'Mulatós szombat', le: 'Húzd rá! Csak mulatós dalok.', kategoriak: ['mulatos'], tipusok: ['artist', 'title', 'year'] },
    vegyes: { nev: 'Vegyes vasárnap', le: 'Mindenből egy kicsi: évszám, előadó és cím, minden korszakból.', kategoriak: ['magyar', 'kulfoldi', 'mulatos'], tipusok: ['artist', 'title', 'year'] },
    karacsonyi: { nev: 'Karácsonyi kihívás', le: 'Karácsonyi dalok itthonról és a nagyvilágból. Itt nincs évszám-kérdés.', kategoriak: ['karacsonyi'], tipusok: ['artist', 'title'] },
    villam: { nev: 'Villám-vasárnap', le: 'Csak egy pillanat szól a dalból. Kérhetsz hosszabbat, de akkor kevesebbet ér a jó válasz.', kategoriak: ['magyar', 'kulfoldi', 'mulatos'], tipusok: ['artist', 'title'] },
    eloado: { nev: 'Előadó-nap', le: 'Ma minden dal ugyanattól az előadótól szól. Mennyire ismered?', kategoriak: ['magyar', 'kulfoldi', 'mulatos'], tipusok: ['title', 'title', 'year'] },
  };
  // A napra szóló nevek helyett ezek jönnek, ha a téma másik napra kerül.
  const SAJAT_NAP = { oldschool: 1, magyar: 2, dalszoveg: 3, idogep: 4, kulfoldi: 5, mulatos: 6, vegyes: 0, villam: 0 };
  const MASKOR = { oldschool: 'Oldschool nap', magyar: 'Magyar nap', dalszoveg: 'Dalszöveg-nap', idogep: 'Időgép-nap', kulfoldi: 'Külföldi nap', mulatos: 'Mulatós nap', vegyes: 'Vegyes nap', villam: 'Villámnap' };

  /** A mai nap Magyarországon (éjfélkor vált), ÉÉÉÉ-HH-NN alakban. */
  function maiNap() {
    try {
      return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date());
    } catch {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }

  function napDatum(nap) {
    const [e, h, n] = nap.split('-').map(Number);
    return new Date(Date.UTC(e, h - 1, n, 12));
  }

  const temaKulcs = (nap) => Jatek.napiRend(nap, Jatek.most).tema;

  /** A téma a napra szabva: név, leírás és az esetleges admin-felirat. */
  function napiTema(kulcs, nap, rend) {
    const t = { ...TEMAK[kulcs] };
    if (MASKOR[kulcs] && SAJAT_NAP[kulcs] !== napDatum(nap).getUTCDay()) t.nev = MASKOR[kulcs];
    if (rend && rend.nev) t.nev = rend.nev;
    if (rend && rend.le) t.le = rend.le;
    return t;
  }

  // Előadó-nap: azok jöhetnek, akiktől elég dal van a listában.

  const ELOADO_MIN = 5;
  function napiEloado(songs, nap, kert) {
    const mind = M.eloadok(songs);
    const adott = kert && mind.get(K.normalize(kert));
    if (adott && adott.dalok.length >= ELOADO_MIN) return adott;
    const jok = [...mind.values()].filter((e) => e.dalok.length >= beallitas().kerdesDb).sort((a, b) => (a.kulcs < b.kulcs ? -1 : 1));
    return jok.length ? K.shuffle(jok, K.makeRng(M.hashSeed(`eloado|${nap}`)))[0] : null;
  }

  function temaDalai(songs, tema) {
    return songs.filter((d) => {
      if (!d.videoId) return false;
      if (!tema.kategoriak.includes(K.kategoria(d))) return false;
      if (tema.evIg && !(Number(d.year) <= tema.evIg)) return false;
      if (tema.tipusok.includes('dalszoveg') && !d.lrclib) return false;
      if (tema.tipusok.includes('idogep') && !Number.isFinite(Number(d.year))) return false;
      return true;
    }).sort((a, b) => a.id - b.id);
  }

  /** A nap kérdései. Dalszöveg-napon a szövegeket is letölti. */
  async function napiKerdesek(songs, nap) {
    const KERDESEK_SZAMA = beallitas().kerdesDb;
    const rend = Jatek.napiRend(nap, Jatek.most);
    let kulcs = rend.tema;
    let tema = napiTema(kulcs, nap, rend);
    const eloado = kulcs === 'eloado' ? napiEloado(songs, nap, rend.eloado) : null;
    if (eloado) {
      tema.nev = rend.nev || `${eloado.nev}-nap`;
      if (!rend.le) tema.le = `Ma minden dal tőlük szól: ${eloado.nev}. Mennyire ismered?`;
    }
    let keszlet = eloado ? eloado.dalok.slice().sort((a, b) => a.id - b.id) : kulcs === 'eloado' ? [] : temaDalai(songs, tema);
    // Ha a témához kevés dal van (pl. még nincsenek fent a karácsonyi dalok),
    // a hét napjának rendes témája jön.
    if (keszlet.length < (eloado ? ELOADO_MIN : KERDESEK_SZAMA * 2)) {
      kulcs = ['karacsonyi', 'eloado'].includes(rend.tema) ? Jatek.ALAP.napi.hetA[napDatum(nap).getUTCDay()] : 'vegyes';
      tema = napiTema(kulcs, nap);
      keszlet = temaDalai(songs, tema);
    }
    const rng = K.makeRng(M.hashSeed(`napi|${nap}|${kulcs}`));
    const sorrend = K.shuffle(keszlet, rng);
    const elterito = keszlet.length >= 20 && !eloado ? keszlet : songs;

    const evek = keszlet.map((d) => Number(d.year)).filter(Number.isFinite);
    const evAblak = evek.length
      ? { min: Math.floor(Math.min(...evek) / 10) * 10, max: Math.max(...evek) }
      : { min: 1950, max: new Date().getFullYear() };

    const kerdesek = [];
    const keszit = (dal, szovegek) => {
      const i = kerdesek.length;
      const seed = M.hashSeed(`napi|${nap}|${i}|${dal.id}`);
      let tipus = K.pickType(tema.tipusok, K.makeRng(seed));
      if (tipus === 'year' && K.kategoria(dal) === 'karacsonyi') tipus = 'title';
      const opciok = { szoveg: szovegek, darab: 2 };
      let k = K.generateQuestion(dal, elterito, tipus, seed, evAblak, opciok);
      if (!k && tipus !== 'dalszoveg' && tipus !== 'idogep') k = K.generateQuestion(dal, elterito, 'title', seed, evAblak, opciok);
      if (k) kerdesek.push({ dal, kerdes: k });
    };

    if (kulcs === 'dalszoveg') {
      // A szövegeket négyesével, párhuzamosan töltjük le, a sorrend megmarad.
      for (let i = 0; i < sorrend.length && kerdesek.length < KERDESEK_SZAMA; i += 4) {
        const csomag = sorrend.slice(i, i + 4);
        const szovegek = await Promise.all(csomag.map((d) => window.AstheticDalszoveg.letolt(d.lrclib)));
        csomag.forEach((d, j) => { if (szovegek[j] && kerdesek.length < KERDESEK_SZAMA) keszit(d, szovegek[j]); });
      }
    } else {
      for (const dal of sorrend) {
        if (kerdesek.length >= KERDESEK_SZAMA) break;
        keszit(dal, null);
      }
    }
    return { kulcs, tema, kerdesek };
  }

  // ───────────── Ranglista és mentés (Firestore REST) ─────────────

  const ertek = (m) => {
    if (!m) return null;
    if ('integerValue' in m) return Number(m.integerValue);
    if ('doubleValue' in m) return Number(m.doubleValue);
    if ('stringValue' in m) return m.stringValue;
    return null;
  };

  async function ranglistaLetolt(nap) {
    const v = await fetch(`${Fiok.restAlap()}/napi/${nap}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'eredmenyek' }],
          orderBy: [{ field: { fieldPath: 'pont' }, direction: 'DESCENDING' }],
          limit: 100,
        },
      }),
    });
    if (!v.ok) throw new Error('A ranglista most nem érhető el – próbáld újra később. (' + v.status + ')');
    const sorok = await v.json();
    return sorok.filter((s) => s.document).map((s) => {
      const f = s.document.fields || {};
      return {
        uid: s.document.name.split('/').pop(),
        nev: ertek(f.nev) || 'Játékos',
        kep: ertek(f.kep),
        pont: ertek(f.pont) || 0,
        jo: ertek(f.jo) || 0,
        osszes: ertek(f.osszes) || 10,
        idoMs: ertek(f.idoMs) || 0,
      };
    }).sort((a, b) => b.pont - a.pont || b.jo - a.jo || a.idoMs - b.idoMs);
  }

  // ───────────── Helyi napló: ki mit játszott ma ezen a készüléken ─────────────

  const NAPLO = 'asthetic-napi';
  function naplo() { try { return JSON.parse(localStorage.getItem(NAPLO) || '{}'); } catch { return {}; } }
  function naploIr(nap, adat) {
    try {
      const n = naplo();
      n[nap] = { ...(n[nap] || {}), ...adat };
      // Csak az utolsó két hetet tartjuk meg.
      const kulcsok = Object.keys(n).sort().slice(-14);
      localStorage.setItem(NAPLO, JSON.stringify(Object.fromEntries(kulcsok.map((k) => [k, n[k]]))));
    } catch { /* privát mód */ }
  }

  // ───────────── Zene ─────────────

  let lejatszo = null;
  let lejatszoKesz = false;
  let varakozo = null;
  let szolE = false;
  const ZENE_KULCS = 'asthetic-zene-nalam';
  let zeneBe = (() => { try { return localStorage.getItem(ZENE_KULCS) !== '0'; } catch { return true; } })();
  let szolFigyelo = null;

  const yt = document.createElement('script');
  yt.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(yt);
  window.onYouTubeIframeAPIReady = () => {
    lejatszo = new YT.Player('nYtFrame', {
      host: 'https://www.youtube-nocookie.com',
      width: '200', height: '120',
      playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0, playsinline: 1, fs: 0, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: () => {
          lejatszoKesz = true;
          if (varakozo) { const v = varakozo; varakozo = null; zeneIndit(v.videoId, v.kezdes, v.reszletMs); }
        },
        onStateChange: (e) => {
          szolE = e.data === 1;
          document.body.classList.toggle('is-szol', szolE);
          if (szolE) { reszletMer(); $('nHangGomb').hidden = true; if (szolFigyelo) { const f = szolFigyelo; szolFigyelo = null; f(); } }
        },
      },
    });
  };

  // Villámnapon a részlet hosszát a tényleges megszólalástól mérjük.
  let reszletMs = 0;
  let reszletIdozito = null;
  function reszletMer() {
    clearTimeout(reszletIdozito);
    if (reszletMs) reszletIdozito = setTimeout(() => { try { lejatszo.pauseVideo(); } catch { /* nem baj */ } }, reszletMs);
  }

  function zeneIndit(videoId, kezdes, reszlet = 0) {
    clearTimeout(reszletIdozito);
    reszletMs = reszlet;
    if (!zeneBe) return;
    if (!lejatszo || !lejatszoKesz) { varakozo = { videoId, kezdes, reszletMs: reszlet }; return; }
    try {
      lejatszo.loadVideoById({ videoId, startSeconds: kezdes || 0 });
      lejatszo.playVideo();
    } catch { /* még nem kész */ }
  }

  function zeneAll() {
    clearTimeout(reszletIdozito);
    varakozo = null;
    szolFigyelo = null;
    if (lejatszo && lejatszoKesz) { try { lejatszo.pauseVideo(); } catch { /* nem baj */ } }
  }

  function zeneGomb() {
    const g = $('nZeneGomb');
    g.classList.toggle('is-ki', !zeneBe);
    g.setAttribute('aria-pressed', String(zeneBe));
    g.querySelector('span').textContent = zeneBe ? 'Zene: be' : 'Némítva';
  }

  // ───────────── Játék ─────────────

  const nap = maiNap();
  let songs = [];
  let napiAdat = null;      // { kulcs, tema, kerdesek }
  let jatek = null;         // { i, pont, jo, idoMs, valaszok: [], gyakorlas }
  let kerdesIdozito = null;
  let kerdesKezdet = 0;
  let valaszolt = false;
  let rangsor = [];

  function nezet(nev) {
    document.querySelectorAll('.nnezet').forEach((n) => { n.hidden = n.id !== 'nv-' + nev; });
    window.scrollTo(0, 0);
  }

  function datumSzoveg() {
    return napDatum(nap).toLocaleDateString('hu-HU', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  }

  function sajatNapiEredmeny() {
    return naplo()[nap] || null;
  }

  function startRajzol() {
    const { tema, kerdesek } = napiAdat;
    $('nTema').textContent = tema.nev;
    $('nLeiras').textContent = tema.le;
    $('nInfo').innerHTML = [
      datumSzoveg(),
      `${kerdesek.length} kérdés`,
      `${napiAdat.kulcs === 'idogep' ? beallitas().idogepIdoMp : beallitas().idoMp} mp / kérdés`,
      'a gyorsaság is pont',
    ].map((x) => `<span>${szoveg(x)}</span>`).join('');

    sorozatRajzol();
    const sajat = sajatNapiEredmeny();
    const u = Fiok && Fiok.felhasznalo;
    const fentVan = u && rangsor.some((r) => r.uid === u.uid);
    const jatszott = Boolean(sajat && sajat.pont !== undefined) || fentVan;
    $('nIndit').textContent = jatszott ? 'Újra (gyakorlás – nem számít)' : 'Indulás';
    $('nIndit').classList.toggle('btn--accent', !jatszott);
    $('nIndit').classList.toggle('btn--outline', jatszott);
    $('nIndit').disabled = !kerdesek.length;

    let allapot = '';
    if (!kerdesek.length) allapot = 'Ma nem sikerült összeállítani a kérdéseket – próbáld újra később.';
    else if (fentVan) {
      const r = rangsor.find((x) => x.uid === u.uid);
      allapot = `Mai eredményed: <b>${r.pont} pont</b> (${r.jo}/${r.osszes}) – ${rangsor.indexOf(r) + 1}. hely. Holnap új kihívás jön!`;
    } else if (jatszott) {
      allapot = `Ma már játszottál: <b>${sajat.pont} pont</b> (${sajat.jo}/${sajat.osszes}).`
        + (u ? '' : ' Jelentkezz be, és felkerül a ranglistára.');
    } else if (!u) {
      allapot = 'Bejelentkezés nélkül is játszhatsz, de a ranglistára csak bejelentkezve kerülsz fel – a nap első játéka számít.';
    } else {
      allapot = `Szia, <b>${szoveg(u.nev)}</b>! Az első mai játékod kerül fel a ranglistára.`;
    }
    $('nAllapot').innerHTML = allapot;
    $('nBelepes').hidden = Boolean(u) || !kerdesek.length;
  }

  function ranglistaRajzol(doboz, { kiemelt = null } = {}) {
    const u = Fiok && Fiok.felhasznalo;
    if (!rangsor.length) {
      doboz.innerHTML = '<p class="nrang__ures">Ma még senki nem került fel. Legyél te az első!</p>';
      return;
    }
    doboz.innerHTML = `<ol class="nrang__lista">${rangsor.slice(0, 50).map((r, i) => {
      const sajat = (u && r.uid === u.uid) || r.uid === kiemelt;
      return `<li class="nrang__sor${sajat ? ' is-sajat' : ''}${i < 3 ? ' is-dobogo' : ''}">
        <span class="nrang__hely">${i + 1}.</span>
        ${rangKep(r)}
        <span class="nrang__nev">${szoveg(r.nev)}</span>
        <span class="nrang__jo">${r.jo}/${r.osszes}</span>
        <b class="nrang__pont">${r.pont}</b>
      </li>`;
    }).join('')}</ol>`;
  }

  /** „12 napja játszol egymás után” – és hogy ma megvan-e már. */
  function sorozatRajzol() {
    const s = Profil.helyiSorozat(nap);
    const el = $('nSorozat');
    el.hidden = s.el < 1;
    if (s.el < 1) return;
    el.classList.toggle('is-varo', !s.maMegvolt);
    const napok = Array.from({ length: 7 }, (_, i) => i < Math.min(7, s.el));
    el.innerHTML = `<span class="nsorozat__szam">${Profil.ikon('lang')}<b>${s.el}</b></span>
      <span class="nsorozat__szoveg"><b>${s.el === 1 ? 'Elkezdted a sorozatot' : `${s.el} napja játszol egymás után`}</b>
      <small>${s.maMegvolt ? 'A mai is megvan, holnap folytathatod.' : 'Játssz ma is, hogy ne szakadjon meg!'}${s.leg > s.el ? ` A rekordod ${s.leg} nap.` : ''}</small></span>
      <span class="nsorozat__napok" aria-hidden="true">${napok.map((v) => `<i class="${v ? 'is-be' : ''}"></i>`).join('')}</span>`;
  }

  // ───────────── Ranglisták: mai, heti, havi, örök ─────────────

  const RANG_NEV = { het: 'Heti ranglista', honap: 'Havi ranglista', orok: 'Örök ranglista' };
  let rangFajta = 'ma';

  async function rangValt(fajta) {
    rangFajta = fajta;
    document.querySelectorAll('#nRangFulek button').forEach((g) => g.setAttribute('aria-pressed', String(g.dataset.rang === fajta)));
    $('nRangCim').textContent = RANG_NEV[fajta] || 'Mai ranglista';
    const doboz = $('nRang');
    if (fajta === 'ma') { ranglistaRajzol(doboz); return; }
    doboz.innerHTML = '<p class="nrang__ures">Betöltés…</p>';
    let lista;
    try { lista = await Profil.rangsor(fajta, nap); } catch (e) { lista = e; }
    if (rangFajta !== fajta) return;
    if (!Array.isArray(lista)) { doboz.innerHTML = `<p class="nrang__ures">${szoveg(lista.message)}</p>`; return; }
    if (!lista.length) { doboz.innerHTML = '<p class="nrang__ures">Itt még nincs eredmény. A következő napi kihívásod már ide is számít.</p>'; return; }
    const u = Fiok && Fiok.felhasznalo;
    const bajnok = { het: 'A hét bajnoka eddig', honap: 'A hónap bajnoka eddig', orok: 'Örök első' }[fajta];
    const sor = (r, i) => `<li class="nrang__sor${u && r.uid === u.uid ? ' is-sajat' : ''}${i < 3 ? ' is-dobogo' : ''}">
        <span class="nrang__hely">${i + 1}.</span>
        ${rangKep(r)}
        <span class="nrang__nev">${szoveg(r.nev || 'Játékos')}${i === 0 ? `<small>${bajnok}</small>` : ''}</span>
        <span class="nrang__jo">${fajta === 'orok' ? `${r.napok} nap` : r.sorozat > 1 ? `${r.sorozat} napos sorozat` : ''}</span>
        <b class="nrang__pont">${r.ertek}</b>
      </li>`;
    const enyem = u ? lista.findIndex((r) => r.uid === u.uid) : -1;
    doboz.innerHTML = `<ol class="nrang__lista">${lista.slice(0, 50).map(sor).join('')}${enyem >= 50 ? sor(lista[enyem], enyem) : ''}</ol>`;
  }

  const rangKep = (r) => (r.kep
    ? `<img class="nrang__kep" src="${szoveg(r.kep)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
    : '<span class="nrang__kep nrang__kep--ures" aria-hidden="true"></span>');

  /** Másik készüléken szerzett sorozat átvétele. */
  async function sorozatFrissit() {
    const u = Fiok && Fiok.felhasznalo;
    if (!u) return;
    try { Profil.sorozatAtvesz(await Profil.osszesitett(u.uid)); } catch { return; }
    if (napiAdat) sorozatRajzol();
  }

  async function ranglistaFrissit() {
    const dobozok = [$('nRang'), $('nVegeRang')];
    try {
      rangsor = await ranglistaLetolt(nap);
    } catch (e) {
      (rangFajta === 'ma' ? dobozok : dobozok.slice(1)).forEach((d) => { d.innerHTML = `<p class="nrang__ures">${szoveg(e.message)}</p>`; });
      return;
    }
    if (rangFajta === 'ma') ranglistaRajzol(dobozok[0]); else rangValt(rangFajta);
    ranglistaRajzol(dobozok[1]);
    if (napiAdat) startRajzol();
  }

  function indit() {
    const sajat = sajatNapiEredmeny();
    const u = Fiok && Fiok.felhasznalo;
    const gyakorlas = Boolean(sajat && sajat.pont !== undefined) || Boolean(u && rangsor.some((r) => r.uid === u.uid));
    jatek = { i: 0, pont: 0, jo: 0, idoMs: 0, valaszok: [], gyakorlas };
    if (!gyakorlas) naploIr(nap, { elkezdve: true });
    // Villámnapon zene nélkül nincs mit kitalálni.
    if (napiAdat.kulcs === 'villam' && !zeneBe) { zeneBe = true; zeneGomb(); }
    jatek.sorozat = 0;
    $('nGyakorlas').hidden = !gyakorlas;
    nezet('jatek');
    kerdes();
  }

  function kerdes() {
    const { dal, kerdes: k } = napiAdat.kerdesek[jatek.i];
    valaszolt = false;
    clearTimeout(kerdesIdozito);
    $('nSorszam').textContent = `${jatek.i + 1}/${napiAdat.kerdesek.length}`;
    $('nPont').textContent = jatek.pont;
    $('nKerdes').textContent = k.kerdes;
    $('nVisszajelzes').hidden = true;
    $('nVisszajelzes').innerHTML = '';
    const ido = $('nIdo');
    ido.classList.remove('is-fut');
    ido.style.transitionDuration = '0s';
    ido.style.transform = 'scaleX(1)';

    const doboz = $('nFeladvany');
    const lyrics = k.type === 'dalszoveg';
    doboz.innerHTML = feladvanyHtml(k);
    doboz.classList.add('is-rejtett');
    feladvanyKot(doboz);
    const villam = napiAdat.kulcs === 'villam';
    jatek.szakasz = 0;
    $('nVillam').hidden = !villam;
    if (villam) villamRajzol();

    const keret = (k.type === 'idogep' ? beallitas().idogepIdoMp : beallitas().idoMp) * 1000;
    const indulj = () => {
      if (valaszolt || kerdesKezdet) return;
      clearTimeout(kerdesIdozito);
      $('nToltes').hidden = true;
      doboz.classList.remove('is-rejtett');
      kerdesKezdet = performance.now();
      // Az idősáv egyetlen CSS-átmenet – nem rajzolunk képkockánként (iPhone).
      requestAnimationFrame(() => {
        ido.style.transitionDuration = keret + 'ms';
        ido.classList.add('is-fut');
        ido.style.transform = 'scaleX(0)';
      });
      kerdesIdozito = setTimeout(() => valasz(null), keret);
    };
    kerdesKezdet = 0;
    jatek.keret = keret;

    if (lyrics || !zeneBe) {
      zeneAll();
      $('nToltes').hidden = true;
      indulj();
    } else {
      $('nToltes').hidden = false;
      szolFigyelo = indulj;
      zeneIndit(dal.videoId, ZENE_KEZDES_MP, villam ? villamHossz(0) : 0);
      // Ha a zene nem indul el (pl. iPhone-on letiltott automatikus lejátszás),
      // felajánljuk a koppintást, és néhány másodperc után mindenképp indul az óra.
      kerdesIdozito = setTimeout(() => {
        if (!szolE) $('nHangGomb').hidden = false;
        indulj();
      }, ZENE_VARAS_MS);
    }
  }

  // ───────────── Villámnap: hosszabb részlet kérése kevesebb pontért ─────────────

  const villamHossz = (szakasz) => Jatek.most.kviz.reszletMp * 1000 * 2 ** szakasz;
  const villamErtek = (szakasz) => Jatek.most.pontozas.villam[szakasz];

  function villamRajzol() {
    const sz = jatek.szakasz;
    const mp = (x) => String(villamHossz(x) / 1000).replace('.', ',');
    $('nVillam').innerHTML = `<p><b>${mp(sz)} mp</b> szólt – a jó válasz most a pont ${villamErtek(sz)}%-át éri.</p>
      ${sz < 2 && !valaszolt ? `<button class="btn btn--outline btn--sm" type="button">Kérek ${mp(sz + 1)} mp-et (${villamErtek(sz + 1)}%)</button>` : ''}`;
    const g = $('nVillam').querySelector('button');
    if (g) g.addEventListener('click', () => {
      if (valaszolt || !kerdesKezdet || jatek.szakasz >= 2) return;
      jatek.szakasz++;
      villamRajzol();
      zeneIndit(napiAdat.kerdesek[jatek.i].dal.videoId, ZENE_KEZDES_MP, villamHossz(jatek.szakasz));
    });
  }

  function feladvanyHtml(k) {
    let html = '';
    if (k.dalszoveg && k.dalszoveg.length) {
      html += `<blockquote class="kdalszoveg kdalszoveg--kicsi">${k.dalszoveg.map((s) => `<span>${szoveg(s)}</span>`).join('')}</blockquote>`;
    }
    if (k.type === 'idogep') {
      const kozep = Math.round((k.evMin + k.evMax) / 2);
      return html + `<div class="kidogep">
        <div class="kidogep__ev">${kozep}</div>
        <div class="kidogep__sor">
          <button class="kidogep__lep" type="button" data-lep="-1" aria-label="Egy évvel korábban">−</button>
          <input class="kidogep__csuszka" type="range" min="${k.evMin}" max="${k.evMax}" step="1" value="${kozep}" aria-label="Évszám">
          <button class="kidogep__lep" type="button" data-lep="1" aria-label="Egy évvel később">+</button>
        </div>
        <div class="kidogep__skala"><span>${k.evMin}</span><span>${k.evMax}</span></div>
        <button class="btn btn--accent kidogep__kuld" type="button">Ez az év!</button>
      </div>`;
    }
    const hosszu = k.type === 'dalszoveg' || k.options.some((v) => String(v).length > 26);
    return html + `<div class="kvalaszok${hosszu ? ' kvalaszok--hosszu' : ''}">${k.options.map((v, i) => `
      <button class="kvalasz kvalasz--${i}" type="button" data-index="${i}" aria-label="${VALASZ_JEL[i]} válasz: ${szoveg(v)}">
        <span class="kvalasz__jel" aria-hidden="true">${VALASZ_JEL[i]}</span>
        <span class="kvalasz__szoveg">${szoveg(v)}</span>
      </button>`).join('')}</div>`;
  }

  function feladvanyKot(doboz) {
    doboz.querySelectorAll('.kvalasz[data-index]').forEach((g) => g.addEventListener('click', () => {
      if (valaszolt || !kerdesKezdet) return;
      g.classList.add('is-valasztott');
      valasz(Number(g.dataset.index));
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
    doboz.querySelector('.kidogep__kuld').addEventListener('click', () => {
      if (valaszolt || !kerdesKezdet) return;
      valasz(Number(cs.value));
    });
    frissit();
  }

  function valasz(v) {
    if (valaszolt) return;
    valaszolt = true;
    clearTimeout(kerdesIdozito);
    const { dal, kerdes: k } = napiAdat.kerdesek[jatek.i];
    const eltelt = kerdesKezdet ? Math.min(jatek.keret, performance.now() - kerdesKezdet) : jatek.keret;
    const ido = $('nIdo');
    const most = getComputedStyle(ido).transform;
    ido.style.transitionDuration = '0s';
    ido.style.transform = most === 'none' ? 'scaleX(1)' : most;
    ido.classList.remove('is-fut');

    let jo = false;
    let pont = 0;
    let elteres = null;
    if (v !== null && k.type === 'idogep') {
      elteres = Math.abs(v - Number(dal.year));
      pont = M.idogepPont(v, dal.year, eltelt, jatek.keret, ALAPPONT, Jatek.most.pontozas.idogepEvenkent);
      jo = elteres <= 2;
    } else if (v !== null) {
      jo = v === k.correctIndex;
      if (jo && napiAdat.kulcs === 'villam') pont = Math.round(ALAPPONT * (villamErtek(jatek.szakasz) / 100) * (1 - 0.3 * (eltelt / jatek.keret)));
      else pont = jo ? M.pontSzamit(eltelt, jatek.keret, ALAPPONT, Jatek.most.pontozas.gyorsMin) : 0;
    }
    jatek.sorozat = jo ? jatek.sorozat + 1 : 0;
    // A gyakorlás nem számít bele a statisztikába – ott már ismertek a dalok.
    if (!jatek.gyakorlas) {
      Profil.valasz({
        kulcs: `napi|${nap}|${jatek.i}`, jo, mod: napiAdat.kulcs === 'villam' ? 'villam' : k.type === 'dalszoveg' || k.type === 'idogep' ? k.type : 'klasszikus',
        dal: { ev: dal.year, mufaj: dal.mufaj, nyelv: dal.nyelv }, sorozat: jatek.sorozat,
        pontos: elteres === 0, elsoReszlet: jatek.szakasz === 0,
      });
    }
    jatek.pont += pont;
    if (jo) jatek.jo++;
    jatek.idoMs += Math.round(eltelt);
    jatek.valaszok.push({ jo, pont, elteres, v });
    FX.hang(jo ? 'jo' : pont > 0 ? 'katt' : 'rossz');
    FX.porget($('nPont'), jatek.pont - pont, jatek.pont);

    // A gombokon a helyes válasz
    const doboz = $('nFeladvany');
    doboz.classList.remove('is-rejtett');
    doboz.querySelectorAll('.kvalasz').forEach((g) => {
      g.disabled = true;
      if (Number(g.dataset.index) === k.correctIndex) g.classList.add('is-helyes');
    });
    doboz.querySelectorAll('.kidogep button, .kidogep input').forEach((x) => { x.disabled = true; });

    // A zene: dalszöveg-napon most indul, egyébként szól tovább.
    if (napiAdat.kulcs === 'villam') $('nVillam').hidden = true;
    if (k.type === 'dalszoveg' || !szolE || reszletMs) zeneIndit(dal.videoId, ZENE_KEZDES_MP);

    let fej;
    if (v === null) fej = '<span class="nvissza__cim is-rossz">Lejárt az idő</span>';
    else if (k.type === 'idogep') {
      fej = `<span class="nvissza__cim ${elteres === 0 ? 'is-jo' : jo ? 'is-kozel' : 'is-rossz'}">${elteres === 0 ? 'Telitalálat!' : `${elteres} év eltérés`}</span>`;
    } else fej = `<span class="nvissza__cim ${jo ? 'is-jo' : 'is-rossz'}">${jo ? 'Helyes!' : 'Nem talált'}</span>`;

    const utolso = jatek.i >= napiAdat.kerdesek.length - 1;
    const vissza = $('nVisszajelzes');
    vissza.innerHTML = `<div class="nvissza__fej">${fej}<b class="nvissza__pont">+${pont}</b></div>
      <div class="nvissza__dal">
        <img src="https://i.ytimg.com/vi/${szoveg(dal.videoId)}/mqdefault.jpg" alt="" loading="lazy" onerror="this.remove()">
        <span><b>${szoveg(dal.title)}</b><small>${szoveg(dal.artist)}${dal.year && K.kategoria(dal) !== 'karacsonyi' ? ' · ' + szoveg(dal.year) : ''}</small></span>
      </div>
      ${window.AstheticHibajelzes ? window.AstheticHibajelzes.gombHtml({ id: dal.id, eloado: dal.artist, cim: dal.title, ev: dal.year, mufaj: dal.mufaj, nyelv: dal.nyelv }) : ''}
      <button class="btn btn--accent btn--lg nvissza__tovabb" type="button" id="nTovabb">${utolso ? 'Eredmény' : 'Következő dal'}</button>`;
    if (window.AstheticHibajelzes) window.AstheticHibajelzes.kot(vissza, { id: dal.id, eloado: dal.artist, cim: dal.title, ev: dal.year, mufaj: dal.mufaj, nyelv: dal.nyelv });
    vissza.hidden = false;
    $('nTovabb').addEventListener('click', () => {
      if (utolso) { vege(); return; }
      jatek.i++;
      kerdes();
    });
    $('nTovabb').focus({ preventScroll: true });
    vissza.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async function vege() {
    zeneAll();
    const e = { pont: jatek.pont, jo: jatek.jo, osszes: napiAdat.kerdesek.length, idoMs: jatek.idoMs };
    FX.porget($('nVegePont'), 0, e.pont, 1100);
    if (e.jo >= e.osszes / 2) { FX.konfetti(); FX.hang('vege'); }
    $('nVegeJo').textContent = `${e.jo}/${e.osszes} jó válasz`;
    $('nVegeSor').innerHTML = jatek.valaszok.map((v) => `<i class="${v.jo ? 'is-jo' : v.pont > 0 ? 'is-kozel' : ''}" title="${v.pont} pont"></i>`).join('');
    nezet('vege');

    if (!jatek.gyakorlas) {
      naploIr(nap, { ...e, mentve: false });
      const ujak = Profil.napiVege({ nap, pont: e.pont, jo: e.jo, osszes: e.osszes, sorozat: Profil.sorozatLep(nap) });
      Profil.jelvenySav($('nJelvenyek'), ujak);
      await mentesProbal();
    } else {
      $('nMentes').textContent = 'Gyakorlás volt – a ranglistán az első mai eredményed marad.';
    }
    ranglistaFrissit();
  }

  /** A mai (első) eredmény feltöltése, ha be vagy jelentkezve és még nincs fent. */
  async function mentesProbal() {
    const sajat = sajatNapiEredmeny();
    const u = Fiok && Fiok.felhasznalo;
    const allapot = $('nMentes');
    $('nVegeBelepes').hidden = true;
    if (!sajat || sajat.pont === undefined) return;
    if (sajat.mentve) { allapot.textContent = 'Az eredményed fent van a ranglistán.'; return; }
    if (!u) {
      allapot.textContent = 'Jelentkezz be, és ez az eredmény felkerül a mai ranglistára.';
      $('nVegeBelepes').hidden = false;
      return;
    }
    allapot.textContent = 'Mentés a ranglistára…';
    try {
      const r = await Profil.napiMent(nap, sajat);
      naploIr(nap, { mentve: true });
      allapot.textContent = r === 'mar'
        ? 'Ma már volt eredményed a ranglistán (másik készülékről) – az marad érvényben.'
        : `Felkerültél a ranglistára, ${u.nev}!`;
      sorozatFrissit();
    } catch (err) {
      allapot.textContent = 'Nem sikerült menteni: ' + err.message;
    }
    ranglistaFrissit();
  }

  function megosztas() {
    const e = sajatNapiEredmeny() || {};
    const sor = (jatek ? jatek.valaszok : []).map((v) => (v.jo ? '🟩' : v.pont > 0 ? '🟨' : '⬜')).join('');
    const szovegKi = `Asthetic napi kihívás – ${napiAdat.tema.nev} (${nap})\n${sor}\n${jatek ? jatek.pont : e.pont} pont · ${jatek ? jatek.jo : e.jo}/${napiAdat.kerdesek.length}\n${location.origin}${location.pathname}`;
    if (navigator.share) {
      navigator.share({ text: szovegKi }).catch(() => {});
      return;
    }
    navigator.clipboard.writeText(szovegKi).then(() => {
      $('nMegoszt').textContent = 'Kimásolva ✓';
      setTimeout(() => { $('nMegoszt').textContent = 'Megosztás'; }, 2000);
    }).catch(() => window.prompt('Másold ki:', szovegKi));
  }

  // ───────────── Indulás ─────────────

  async function main() {
    $('nIndit').addEventListener('click', indit);
    $('nMegoszt').addEventListener('click', megosztas);
    $('nUjra').addEventListener('click', () => { startRajzol(); nezet('start'); });
    $('nHangGomb').addEventListener('click', () => {
      try { lejatszo.playVideo(); } catch { /* nem baj */ }
      $('nHangGomb').hidden = true;
    });
    $('nZeneGomb').addEventListener('click', () => {
      zeneBe = !zeneBe;
      try { localStorage.setItem(ZENE_KULCS, zeneBe ? '1' : '0'); } catch { /* privát mód */ }
      zeneGomb();
      if (!zeneBe) zeneAll();
      else if (jatek && napiAdat) zeneIndit(napiAdat.kerdesek[jatek.i].dal.videoId, ZENE_KEZDES_MP);
    });
    zeneGomb();
    document.querySelectorAll('#nRangFulek button').forEach((g) => g.addEventListener('click', () => rangValt(g.dataset.rang)));
    document.querySelectorAll('[data-napi-belepes]').forEach((g) => g.addEventListener('click', async () => {
      g.disabled = true;
      try { await Fiok.bejelentkezes(); } catch (e) { window.alert('Nem sikerült bejelentkezni: ' + (e.message || e)); } finally { g.disabled = false; }
    }));

    $('nTema').textContent = 'Betöltés…';
    try {
      // A napi rendet az adminok állítják: előbb a friss beállítás kell, hogy
      // mindenki ugyanazt a tíz kérdést kapja.
      [songs] = await Promise.all([window.AstheticDalok.betolt(), Jatek.kesz()]);
      napiAdat = await napiKerdesek(songs, nap);
    } catch (e) {
      $('nTema').textContent = 'Nem sikerült betölteni';
      $('nAllapot').textContent = e.message || String(e);
      return;
    }
    startRajzol();
    ranglistaFrissit();
    sorozatFrissit();

    if (Fiok) {
      await Fiok.kesz();
      startRajzol();
      Fiok.figyel(() => {
        startRajzol();
        ranglistaFrissit();
        sorozatFrissit();
        // Bejelentkezés után a mai első (még fel nem töltött) eredmény feltöltése.
        const sajat = sajatNapiEredmeny();
        if (sajat && sajat.pont !== undefined && !sajat.mentve) mentesProbal();
      });
    }
  }

  window.AstheticNapi = { maiNap, temaKulcs, napiKerdesek, TEMAK };
  Jatek.oldalOr('napi');
  main();
})();
