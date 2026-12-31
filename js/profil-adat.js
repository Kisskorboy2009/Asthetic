// Statisztika, jelvények, napi sorozat és örök ranglista
//
// Minden lejátszott kör (Kvízcsata) és kérdés (napi kihívás) ide jelent. Az
// adatok a készüléken gyűlnek; bejelentkezve a fiókhoz tartozó dokumentumba
// (statok/{uid}) is felkerülnek, így másik telefonon is megvannak.
//
//   localStorage „asthetic-stat”: { [uid | 'helyi']: { alap, uj, kuldott } }
//     alap    – amit a kiszolgáló legutóbb visszaadott
//     uj      – ami azóta ezen a készüléken gyűlt
//     kuldott – épp feltöltés alatt; a sorszáma alapján félbeszakadt mentésnél
//               sem számolunk semmit kétszer
//
// Az örök, heti és havi ranglista a napi_osszes/{uid} dokumentumokból áll. Ezt
// a napi eredménnyel egy mentésben írjuk, és a szabályok ellenőrzik, hogy
// pontosan a napi pontszám került-e bele.

(function (globalis) {
  'use strict';

  const KULCS = 'asthetic-stat';
  const LATOTT_KULCS = 'asthetic-stat-latott';
  const Fiok = globalis.AstheticFiok;
  const olvas = (k, alap) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || alap; } catch { return alap; } };
  const ir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privát mód */ } };

  // ───────────── Összeadás ─────────────

  // Ezeknél nem az összeg, hanem a legnagyobb érték számít.
  const LEGNAGYOBB = new Set(['legSorozat', 'napiLegjobb', 'napiSorozat', 'legjobbJatek']);

  function osszead(a, b) {
    const ki = JSON.parse(JSON.stringify(a || {}));
    for (const [k, v] of Object.entries(b || {})) {
      if (k === 'jelveny') {
        ki.jelveny = { ...(ki.jelveny || {}) };
        for (const [j, nap] of Object.entries(v)) if (!ki.jelveny[j] || nap < ki.jelveny[j]) ki.jelveny[j] = nap;
      } else if (typeof v === 'number') ki[k] = LEGNAGYOBB.has(k) ? Math.max(ki[k] || 0, v) : (ki[k] || 0) + v;
      else if (Array.isArray(v)) ki[k] = v.map((x, i) => ((ki[k] || [])[i] || 0) + x);
      else if (v && typeof v === 'object') ki[k] = osszead(ki[k], v);
    }
    return ki;
  }

  const uid = () => (Fiok && Fiok.felhasznalo ? Fiok.felhasznalo.uid : 'helyi');

  function rekesz() {
    const mind = olvas(KULCS, {});
    return mind[uid()] || {};
  }
  function rekeszIr(azon, r) {
    const mind = olvas(KULCS, {});
    if (r) mind[azon] = r; else delete mind[azon];
    ir(KULCS, mind);
  }

  /** A teljes statisztika, ahogy most tudjuk. */
  function stat() {
    const r = rekesz();
    return osszead(osszead(r.alap, r.kuldott && r.kuldott.adat), r.uj);
  }

  function hozzaad(delta) {
    const elotte = stat();
    const r = rekesz();
    r.uj = osszead(r.uj, delta);
    const utana = osszead(elotte, delta);
    const ujak = JELVENYEK.filter((j) => !(utana.jelveny || {})[j.id] && j.van(utana) >= j.kell);
    if (ujak.length) {
      const nap = ma();
      r.uj = osszead(r.uj, { jelveny: Object.fromEntries(ujak.map((j) => [j.id, nap])) });
    }
    rekeszIr(uid(), r);
    return ujak;
  }

  /** Igaz, ha ezt az eseményt még nem számoltuk (oldalfrissítés ellen). */
  function elsoAlkalom(kulcs) {
    const lista = olvas(LATOTT_KULCS, []);
    if (lista.includes(kulcs)) return false;
    ir(LATOTT_KULCS, [...lista, kulcs].slice(-80));
    return true;
  }

  function ma() {
    try { return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' }).format(new Date()); } catch { return new Date().toISOString().slice(0, 10); }
  }

  // ───────────── Események ─────────────

  const csoport = (d) => (d.mufaj === 'Karácsonyi' ? 'karacsonyi' : d.mufaj === 'Mulatós' ? 'mulatos' : d.nyelv === 'hu' ? 'magyar' : 'kulfoldi');

  /** Egy megválaszolt kérdés. A jelvények a menet végén derülnek ki. */
  let menetJelvenyei = [];
  function valasz({ kulcs, jo, dal, mod, sorozat = 0, pontos = false, elsoReszlet = false }) {
    if (!dal || (kulcs && !elsoAlkalom(kulcs))) return;
    const j = jo ? 1 : 0;
    const cs = csoport(dal);
    const delta = { kerdes: 1, jo: j, legSorozat: sorozat, csoport: { [cs]: [j, 1] }, mod: { [mod]: [j, 1] } };
    // A karácsonyi daloknál az év nem számít, ezért évtizedbe sem kerülnek.
    const ev = Number(dal.ev);
    if (cs !== 'karacsonyi' && Number.isFinite(ev) && ev > 1900) delta.evtized = { [Math.floor(ev / 10) * 10]: [j, 1] };
    if (pontos) delta.pontosEv = 1;
    if (mod === 'villam' && jo && elsoReszlet) delta.elsoReszlet = 1;
    menetJelvenyei.push(...hozzaad(delta));
  }

  function menetVege(ujak) {
    const mind = [...menetJelvenyei, ...ujak];
    menetJelvenyei = [];
    szinkron();
    return mind;
  }

  /** Egy Kvízcsata vége. Az új jelvények listáját adja vissza. */
  function jatekVege({ kulcs, mod, forma, pont, jatekosok, nyert, hibatlan }) {
    if (kulcs && !elsoAlkalom(kulcs)) return menetVege([]);
    return menetVege(hozzaad({
      jatek: 1,
      kozos: jatekosok > 1 ? 1 : 0,
      gyozelem: nyert ? 1 : 0,
      csapatGyozelem: nyert && forma === 'csapat' ? 1 : 0,
      kiesesGyozelem: nyert && forma === 'kieseses' ? 1 : 0,
      hibatlan: hibatlan ? 1 : 0,
      legjobbJatek: pont || 0,
      jatekMod: { [mod]: 1 },
    }));
  }

  /** A nap első napi kihívása. */
  function napiVege({ nap, pont, jo, osszes, sorozat }) {
    if (!elsoAlkalom('napi|' + nap)) return menetVege([]);
    return menetVege(hozzaad({
      jatek: 1, napi: 1, napiTokeletes: jo === osszes && osszes >= 5 ? 1 : 0, napiLegjobb: pont, napiSorozat: sorozat || 0,
    }));
  }

  // ───────────── Jelvények ─────────────

  const jok = (s, csop, kulcs) => ((s[csop] || {})[kulcs] || [0])[0];
  const regiek = (s) => Object.entries(s.evtized || {}).filter(([e]) => Number(e) < 1980).reduce((o, [, v]) => o + v[0], 0);

  const JELVENYEK = [
    { id: 'elso', nev: 'Első lépés', le: 'Játssz végig egy játékot', kell: 1, van: (s) => s.jatek || 0, ikon: 'lejatszas' },
    { id: 'tizbol', nev: '10/10', le: 'Hibátlan napi kihívás', kell: 1, van: (s) => s.napiTokeletes || 0, ikon: 'celtabla' },
    { id: 'tuzben', nev: 'Tűzben', le: '5 találat egymás után', kell: 5, van: (s) => s.legSorozat || 0, ikon: 'lang' },
    { id: 'megallithatatlan', nev: 'Megállíthatatlan', le: '10 találat egymás után', kell: 10, van: (s) => s.legSorozat || 0, ikon: 'raketa' },
    { id: 'villam', nev: 'Villámkezű', le: '10 dal már az első villám-részletből', kell: 10, van: (s) => s.elsoReszlet || 0, ikon: 'villam' },
    { id: 'idoutazo', nev: 'Időutazó', le: '5 pontos év az Időgépben', kell: 5, van: (s) => s.pontosEv || 0, ikon: 'ora' },
    { id: 'szoveg', nev: 'Szövegkirály', le: '30 dal a szövegéből', kell: 30, van: (s) => jok(s, 'mod', 'dalszoveg'), ikon: 'idezet' },
    { id: 'mulatos', nev: 'Mulatós király', le: '50 eltalált mulatós dal', kell: 50, van: (s) => jok(s, 'csoport', 'mulatos'), ikon: 'korona' },
    { id: 'mano', nev: 'Karácsonyi manó', le: '25 eltalált karácsonyi dal', kell: 25, van: (s) => jok(s, 'csoport', 'karacsonyi'), ikon: 'fenyo' },
    { id: 'hazai', nev: 'Hazai pálya', le: '100 eltalált magyar dal', kell: 100, van: (s) => jok(s, 'csoport', 'magyar'), ikon: 'haz' },
    { id: 'vilag', nev: 'Világjáró', le: '100 eltalált külföldi dal', kell: 100, van: (s) => jok(s, 'csoport', 'kulfoldi'), ikon: 'fold' },
    { id: 'retro', nev: 'Retró fül', le: '30 dal 1980 előttről', kell: 30, van: regiek, ikon: 'lemez' },
    { id: 'nyolcvanas', nev: 'Nyolcvanas', le: '40 dal a 80-as évekből', kell: 40, van: (s) => jok(s, 'evtized', 1980), ikon: 'kazetta' },
    { id: 'kilencvenes', nev: 'Kilencvenes', le: '40 dal a 90-es évekből', kell: 40, van: (s) => jok(s, 'evtized', 1990), ikon: 'cd' },
    { id: 'bajnok', nev: 'Bajnok', le: 'Nyerj meg 5 közös játékot', kell: 5, van: (s) => s.gyozelem || 0, ikon: 'kupa' },
    { id: 'csapat', nev: 'Csapatjátékos', le: 'Nyerj 3 csapatversenyt', kell: 3, van: (s) => s.csapatGyozelem || 0, ikon: 'csapat' },
    { id: 'tulelo', nev: 'Túlélő', le: 'Maradj bent utoljára 3 kieséses játékban', kell: 3, van: (s) => s.kiesesGyozelem || 0, ikon: 'sziv' },
    { id: 'het', nev: 'Egy hét kitartás', le: '7 nap napi kihívás egymás után', kell: 7, van: (s) => s.napiSorozat || 0, ikon: 'naptar' },
    { id: 'honap', nev: 'Egy hónap kitartás', le: '30 nap napi kihívás egymás után', kell: 30, van: (s) => s.napiSorozat || 0, ikon: 'csillag' },
    { id: 'ezer', nev: 'Két lábon járó lemezbolt', le: '1000 eltalált dal', kell: 1000, van: (s) => s.jo || 0, ikon: 'hangjegy' },
  ];

  const IKONOK = {
    lejatszas: '<path d="M8 5.5v13l10.500-6.500z"/>',
    celtabla: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4.500"/><circle cx="12" cy="12" r=".8"/>',
    lang: '<path d="M12 3c.8 3.600 5.500 5.600 5.500 10.500a5.500 5.500 0 0 1-11 0c0-2.200 1.200-3.700 2.300-4.800.3 1.500 1 2.300 1.900 2.700C10.400 8.500 10.600 5.300 12 3Z"/>',
    raketa: '<path d="M12 3c3.200 2.200 4.700 5.500 4.500 10l-2 2h-5l-2-2C7.300 8.500 8.800 5.200 12 3ZM7.500 12 5 15.500V18l3-1.500M16.500 12l2.500 3.500V18l-3-1.500M10.500 18l1.500 3 1.500-3"/><circle cx="12" cy="9.500" r="1.500"/>',
    villam: '<path d="M13.500 3 5.500 13.500h5.800L10.500 21l8-10.500h-5.800z"/>',
    ora: '<circle cx="12" cy="13" r="7.500"/><path d="M12 9v4l2.600 1.800M9.500 2.800h5M12 2.800v2.700"/>',
    idezet: '<path d="M5 17c2.500-.8 4-2.800 4-6V7H4.500v5H7M15 17c2.500-.8 4-2.800 4-6V7h-4.500v5H17"/>',
    korona: '<path d="M4 8.500 8 12l4-6.500 4 6.500 4-3.500L18.500 18h-13z"/>',
    fenyo: '<path d="m12 3 4.500 6H14l4 5.500h-3.500L18 19H6l3.500-4.500H6L10 9H7.500zM12 19v2.500"/>',
    haz: '<path d="M4 11 12 4.500 20 11v9h-5.500v-5.500h-5V20H4z"/>',
    fold: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c2.500 2.500 3.700 5.300 3.700 8.500s-1.200 6-3.700 8.500c-2.500-2.500-3.700-5.300-3.700-8.500S9.500 6 12 3.500Z"/>',
    lemez: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.800"/><path d="M6.800 12A5.200 5.200 0 0 1 12 6.800M17.200 12a5.200 5.200 0 0 1-5.200 5.200"/>',
    kazetta: '<rect x="3" y="6" width="18" height="12.500" rx="2"/><circle cx="8.500" cy="11.500" r="1.800"/><circle cx="15.500" cy="11.500" r="1.800"/><path d="M7 18.500 8.500 15.500h7l1.500 3"/>',
    cd: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2"/><path d="m14 10.500 4-3.500M10 13.500 6 17"/>',
    kupa: '<path d="M7.500 4h9v5.500a4.500 4.500 0 0 1-9 0zM7.500 5.500H4.500c0 3 1 4.800 3.300 5M16.500 5.500h3c0 3-1 4.800-3.300 5M12 14v3.500M8.500 20.500c0-2 1.200-3 3.500-3s3.500 1 3.500 3z"/>',
    csapat: '<circle cx="8.500" cy="8.500" r="3"/><circle cx="16" cy="9.500" r="2.500"/><path d="M3 19c.6-3.500 2.600-5.200 5.500-5.200S13.400 15.500 14 19M15 14.200c3 0 5 1.500 5.700 4.800"/>',
    sziv: '<path d="M12 20 4.700 12.700a4.700 4.700 0 0 1 6.600-6.700l.7.700.7-.7a4.700 4.700 0 0 1 6.600 6.700z"/>',
    naptar: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 3v4M16 3v4M9 15l2 2 4-4"/>',
    csillag: '<path d="m12 3.500 2.600 5.500 6 .8-4.400 4.100 1.100 6-5.300-2.900-5.300 2.900 1.100-6L3.400 9.800l6-.8z"/>',
    hangjegy: '<path d="M9 17.500V5.500l10-2v12"/><circle cx="6.500" cy="17.500" r="2.500"/><circle cx="16.500" cy="15.500" r="2.500"/>',
  };
  const ikon = (nev) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKONOK[nev] || ''}</svg>`;

  /** Minden jelvény az állásával; a megszerzettek dátummal. */
  function jelvenyek(s = stat()) {
    return JELVENYEK.map((j) => {
      const van = Math.min(j.kell, j.van(s));
      const nap = (s.jelveny || {})[j.id] || null;
      return { id: j.id, nev: j.nev, le: j.le, kell: j.kell, van, nap, ikon: ikon(j.ikon) };
    });
  }

  /** „Új jelvény!” doboz egy játék végén. */
  function jelvenySav(doboz, ujak) {
    const egyedi = [...new Map((ujak || []).map((j) => [j.id, j])).values()];
    doboz.hidden = !egyedi.length;
    doboz.innerHTML = egyedi.length ? `<p class="ujjelveny__cim">Új jelvény!</p><div class="ujjelveny__sor">${egyedi.map((j) => `
      <a class="ujjelveny" href="profil.html"><span class="jelveny__ikon">${ikon(j.ikon)}</span><span><b>${j.nev}</b><small>${j.le}</small></span></a>`).join('')}</div>` : '';
  }

  // ───────────── Firestore (REST) ─────────────

  const dokNev = (ut) => `projects/${globalis.ASTHETIC.firebaseBeallitas.projectId}/databases/(default)/documents/${ut}`;

  function kibont(mezok) {
    const ki = {};
    for (const [k, m] of Object.entries(mezok || {})) {
      ki[k] = 'integerValue' in m ? Number(m.integerValue) : 'doubleValue' in m ? m.doubleValue : 'stringValue' in m ? m.stringValue : null;
    }
    return ki;
  }
  const becsomagol = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k,
    v === null ? { nullValue: null } : typeof v === 'number' ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) }]));

  async function dok(ut, token) {
    const v = await fetch(`${Fiok.restAlap()}/${ut}`, { cache: 'no-store', headers: token ? { Authorization: 'Bearer ' + token } : {} });
    if (v.status === 404) return null;
    if (!v.ok) throw new Error('Az adatok most nem érhetők el (' + v.status + ').');
    const d = await v.json();
    return { ido: d.updateTime, adat: kibont(d.fields) };
  }

  async function mentes(token, irasok) {
    const v = await fetch(`${Fiok.restAlap()}:commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({
        writes: irasok.map(({ ut, adat, ido }) => ({
          update: { name: dokNev(ut), fields: becsomagol(adat) },
          currentDocument: ido ? { updateTime: ido } : { exists: false },
          updateTransforms: [{ fieldPath: 'mikor', setToServerValue: 'REQUEST_TIME' }],
        })),
      }),
    });
    if (v.ok) return 'ok';
    const h = await v.json().catch(() => ({}));
    const kod = (h.error && h.error.status) || '';
    if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(kod)) return 'utkozes';
    const hiba = new Error((h.error && h.error.message) || 'Mentési hiba (' + v.status + ').');
    hiba.kod = kod;
    throw hiba;
  }

  // ───────────── A statisztika szinkronja ─────────────

  let szinkronFut = null;
  function szinkron() {
    if (!szinkronFut) szinkronFut = szinkronLep().catch(() => false).finally(() => { szinkronFut = null; });
    return szinkronFut;
  }

  async function szinkronLep() {
    const u = Fiok && Fiok.felhasznalo;
    if (!u) return false;
    const token = await Fiok.token();
    if (!token || uid() !== u.uid) return false;

    // Amit kijelentkezve gyűjtött ezen a készüléken, most a fiókjához kerül.
    const helyi = olvas(KULCS, {}).helyi;
    if (helyi && helyi.uj) {
      const r = rekesz();
      r.uj = osszead(r.uj, helyi.uj);
      rekeszIr(u.uid, r);
      rekeszIr('helyi', null);
    }

    for (let proba = 0; proba < 3; proba++) {
      const most = await dok('statok/' + u.uid, token);
      const tavoli = most ? JSON.parse(most.adat.json || '{}') : {};
      const r = rekesz();
      // Egy félbeszakadt mentés: ha a sorszáma már fent van, megérkezett.
      if (r.kuldott && tavoli.sorszam === r.kuldott.sorszam) r.kuldott = null;
      const { sorszam: _, ...alap } = tavoli;
      r.alap = alap;
      if (!r.kuldott && !r.uj) { rekeszIr(u.uid, r); return true; }
      r.kuldott = { sorszam: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, adat: osszead(r.kuldott && r.kuldott.adat, r.uj) };
      r.uj = null;
      rekeszIr(u.uid, r);
      const osszes = osszead(alap, r.kuldott.adat);
      const er = await mentes(token, [{ ut: 'statok/' + u.uid, ido: most && most.ido, adat: { json: JSON.stringify({ ...osszes, sorszam: r.kuldott.sorszam }) } }]);
      if (er !== 'ok') continue;
      const vegul = rekesz();
      vegul.alap = osszes;
      vegul.kuldott = null;
      rekeszIr(u.uid, vegul);
      return true;
    }
    return false;
  }

  // ───────────── Napi sorozat, heti / havi / örök ranglista ─────────────

  const ido = (nap) => { const [e, h, n] = nap.split('-').map(Number); return Date.UTC(e, h - 1, n); };
  const napSzoveg = (ms) => new Date(ms).toISOString().slice(0, 10);
  const elozoNap = (nap) => napSzoveg(ido(nap) - 864e5);
  /** A hét hétfője – ez a heti ranglista azonosítója. */
  const hetfo = (nap) => napSzoveg(ido(nap) - ((new Date(ido(nap)).getUTCDay() + 6) % 7) * 864e5);

  /** Az összesített sor a napi eredmény hozzáadása után (a szabályok ugyanezt számolják). */
  function osszesLep(regi, nap, e) {
    const r = regi || { pont: 0, napok: 0, sorozat: 0, legSorozat: 0, tokeletes: 0, utolso: '', het: '', hetPont: 0, honap: '', honapPont: 0 };
    const sorozat = r.utolso === elozoNap(nap) ? r.sorozat + 1 : 1;
    const het = hetfo(nap);
    const honap = nap.slice(0, 7);
    return {
      nev: e.nev, kep: e.kep, pont: r.pont + e.pont, napok: r.napok + 1,
      sorozat, legSorozat: Math.max(r.legSorozat, sorozat),
      tokeletes: r.tokeletes + (e.jo === e.osszes ? 1 : 0), utolso: nap,
      het, hetPont: (r.het === het ? r.hetPont : 0) + e.pont,
      honap, honapPont: (r.honap === honap ? r.honapPont : 0) + e.pont,
    };
  }

  /** A napi eredmény mentése az összesítővel együtt. 'mar': ma már volt eredménye. */
  async function napiMent(nap, e) {
    const u = Fiok.felhasznalo;
    const token = await Fiok.token();
    if (!u || !token) throw new Error('Nem vagy bejelentkezve.');
    const napi = {
      nev: String(u.nev || 'Játékos').slice(0, 40), kep: u.kep ? String(u.kep).slice(0, 500) : null,
      pont: e.pont, jo: e.jo, osszes: e.osszes, idoMs: e.idoMs,
    };
    const napiUt = `napi/${nap}/eredmenyek/${u.uid}`;
    for (let proba = 0; proba < 2; proba++) {
      try {
        const regi = await dok('napi_osszes/' + u.uid);
        if (regi && regi.adat.utolso >= nap) break;
        const uj = osszesLep(regi && regi.adat, nap, napi);
        const er = await mentes(token, [{ ut: napiUt, adat: napi }, { ut: 'napi_osszes/' + u.uid, adat: uj, ido: regi && regi.ido }]);
        if (er === 'ok') return 'ok';
      } catch { break; /* az összesítő nem ment: a napi eredmény azért kerüljön fel */ }
    }
    return (await mentes(token, [{ ut: napiUt, adat: napi }])) === 'ok' ? 'ok' : 'mar';
  }

  /** @param fajta 'het' | 'honap' | 'orok' */
  async function rangsor(fajta, nap = ma()) {
    const mezo = { het: 'hetPont', honap: 'honapPont', orok: 'pont' }[fajta];
    const lekerdezes = fajta === 'orok'
      ? { orderBy: [{ field: { fieldPath: 'pont' }, direction: 'DESCENDING' }], limit: 100 }
      // Az időszakra szűrünk, és itt rendezünk: így nem kell hozzá külön index.
      : { where: { fieldFilter: { field: { fieldPath: fajta }, op: 'EQUAL', value: { stringValue: fajta === 'het' ? hetfo(nap) : nap.slice(0, 7) } } }, limit: 500 };
    const v = await fetch(`${Fiok.restAlap()}:runQuery`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'napi_osszes' }], ...lekerdezes } }),
    });
    if (!v.ok) throw new Error('Ez a ranglista most nem érhető el – próbáld újra később.');
    return (await v.json()).filter((s) => s.document)
      .map((s) => ({ uid: s.document.name.split('/').pop(), ...kibont(s.document.fields) }))
      .map((r) => ({ ...r, ertek: r[mezo] || 0 }))
      .sort((a, b) => b.ertek - a.ertek || b.napok - a.napok);
  }

  const osszesitett = async (azon) => { const d = await dok('napi_osszes/' + azon); return d && d.adat; };

  // A sorozat a készüléken is számolódik, hogy bejelentkezés nélkül is legyen.
  const SOROZAT_KULCS = 'asthetic-sorozat';
  function helyiSorozat(nap = ma()) {
    const s = olvas(SOROZAT_KULCS, { utolso: '', db: 0, leg: 0 });
    return { ...s, el: s.utolso === nap || s.utolso === elozoNap(nap) ? s.db : 0, maMegvolt: s.utolso === nap };
  }
  function sorozatLep(nap) {
    const s = helyiSorozat(nap);
    if (s.maMegvolt) return s.db;
    const db = s.utolso === elozoNap(nap) ? s.db + 1 : 1;
    ir(SOROZAT_KULCS, { utolso: nap, db, leg: Math.max(s.leg, db) });
    return db;
  }
  /** Másik készüléken szerzett sorozat átvétele. */
  function sorozatAtvesz(o) {
    if (!o || !o.utolso) return;
    const s = olvas(SOROZAT_KULCS, { utolso: '', db: 0, leg: 0 });
    if (o.utolso > s.utolso || (o.utolso === s.utolso && o.sorozat > s.db)) {
      ir(SOROZAT_KULCS, { utolso: o.utolso, db: o.sorozat, leg: Math.max(s.leg, o.legSorozat) });
    }
  }

  const kifele = {
    stat, osszead, valasz, jatekVege, napiVege, jelvenyek, jelvenySav, szinkron, ikon, JELVENYEK,
    napiMent, rangsor, osszesitett, osszesLep, hetfo, elozoNap, helyiSorozat, sorozatLep, sorozatAtvesz, ma,
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = kifele; return; }
  globalis.AstheticProfil = kifele;
  if (Fiok) Fiok.figyel((f) => { if (f) szinkron(); });
})(typeof window !== 'undefined' ? window : globalThis);
