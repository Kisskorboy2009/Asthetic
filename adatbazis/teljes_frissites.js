// Teljes lista frissítése egy összesített táblázatból
//
// Bemenet: xlsx ezekkel az oszlopokkal:
//   sorszám | előadó | cím | youtube link vagy azonosító | évszám | műfaj | nyelv
// és az élő lista (Firestore dalok/lista, vagy --lista=<fájl>).
//
// Kimenet: adatbazis/songs.json – az élő lista minden dala megmarad a saját
// azonosítójával (a QR-kártyák erre hivatkoznak), kiegészítve a műfajjal; a
// táblázat új dalai új azonosítót kapnak. Az élő listában lévő évszámokhoz
// nem nyúlunk (azokat kézzel javították); az eltéréseket a jelentés sorolja fel.
//
// Használat: node adatbazis/teljes_frissites.js <tablazat.xlsx> [--lista=lista.json]

'use strict';

const fs = require('fs');
const path = require('path');
const { readSheet } = require('./lib/parse_xlsx.js');
const { mufajNev, MULATOS, ELOADO_MUFAJ, normalizal } = require('./mufajok.js');

const KIMENET = path.join(__dirname, 'songs.json');
const JELENTES = path.join(__dirname, 'teljes_frissites_jelentes.txt');
const LISTA_URL = 'https://firestore.googleapis.com/v1/projects/asthetic-798d1/databases/(default)/documents/dalok/lista';

const FILM1 = 'Hogyan tudnék élni nélküled?';
const FILM2 = 'Hogyan tudnék élni nélküled? 2';
const FILMEK = {
  [FILM1]: { artist: 'Hogyan tudnék élni nélküled? (film)', year: 2025 },
  [FILM2]: { artist: 'Hogyan tudnék élni nélküled? 2 (film)', year: 2026 },
  'Pappa Pia': { artist: 'Pappa Pia (film)', year: 2017 },
};

// A YouTube-leírásokból („Provided to YouTube…” albumnév) azonosítva.
const FILMES_VIDEOK = {
  [FILM1]: ['uqGzxekShTo', 'v6eeRSFS2uU', 'N5mtwXcGS98', 'qY7LvzZ4nQ8', 'OVqksuI8XKI', 'uTyRli7u6Qo',
    'CcVAP3-BRoM', 'P995DDq542o', 'G24cD0ztZtY', 'nBFBk9eMNA4', '9EKzh7u9qAI', '0HOdwOvMKgQ'],
  [FILM2]: ['lg20NhOUOgE', 'N1MQfVj5uVo', 'jGPrKSysyao', 'oW1Kh9ecI48', 'UFvV5qjObpA', 'ZHgZVJMEJig',
    'ZZ3yeaFzS7I', 'dwUn5fNlifg', '1BwIb3Un_wk', 'nDNs0bwF7Js', 'jB3MCStwuEI', 'GunH6jLSk2I',
    'AF0vfC6uxCo', 'ApAc-eb4aB4'],
  'Pappa Pia': ['OLhsNFnmT6s', 'Zx6w_6BSA4c', 'dgHkTbJt5rw', 'fAI0_FL27I8', '1IToQG_-vmA',
    'OHTOchQ6_eg', '8fXf-LSmER0', '8D-hqSZO17k'],
};

// Az új sorok közül ezek nem magyar előadók (a táblázatban tévesen „hu”).
const KULFOLDI = new Set(['ella henderson', 'martin solveig dragonette', 'al bano romina power',
  'ivan mladek', 'cassian yotto da hool']);

// A névből fel nem ismerhető magyar előadók (az élő listában „egyéb”-ként szerepeltek).
const MAGYAR_JAVITAS = new Set(['vini', 'vini t danny', 'mikee mykanic', 'scarcitybp mikee mykanic ketioz',
  'ketioz', 'beton hofi', 'l l junior', 'pogany indulo parno graszt', 'manuel azahriah', 'follow the flow',
  't danny byealex', 'beton hofi hundred sins', 'azahriah desh young fly']);

const ELOADO_JAVITAS = { 'Al bano, Romina power': 'Al Bano & Romina Power' };
const NAGYBETU = new Set(['ivan mladek', 'blues company', 'flm']);

function videoAzonosito(link) {
  const s = String(link || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/[?&]v=([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)
    || s.match(/youtu\.be\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)
    || s.match(/\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/);
  return m ? m[1] : null;
}

const tisztit = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const foEloado = (nev) => normalizal(String(nev || '').split(/\s*(?:,|·| feat\.? | ft\.? | X )\s*/)[0]);

async function eloLista() {
  const kapcsolo = process.argv.find((a) => a.startsWith('--lista='));
  if (kapcsolo) return JSON.parse(fs.readFileSync(kapcsolo.slice(8), 'utf8'));
  const v = await fetch(LISTA_URL);
  if (!v.ok) throw new Error('A Firestore-lista nem olvasható: HTTP ' + v.status);
  const adat = await v.json();
  return {
    lista: JSON.parse(adat.fields.json.stringValue),
    kovetkezoId: Number(adat.fields.kovetkezoId && adat.fields.kovetkezoId.integerValue) || 0,
  };
}

async function main() {
  const forras = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!forras) { console.error('Használat: node adatbazis/teljes_frissites.js <tablazat.xlsx>'); process.exit(1); }

  const elo = await eloLista();
  const lista = (Array.isArray(elo) ? elo : elo.lista).map((d) => ({ ...d }));
  let kovId = Math.max(Array.isArray(elo) ? 0 : elo.kovetkezoId, ...lista.map((d) => d.id + 1));

  const filmje = new Map();
  for (const [film, videok] of Object.entries(FILMES_VIDEOK)) for (const v of videok) filmje.set(v, film);

  const sorok = readSheet(forras).slice(1);
  const vidSzerint = new Map(lista.map((d) => [d.videoId, d]));
  const jelentes = { evElteres: [], uj: [], kimaradt: [], filmes: [], nyelv: [] };

  // 1) a táblázat sorai: műfaj a meglévőkhöz, új dalok felvétele
  const tablazatMufaj = new Map();   // videoId -> nyers műfaj
  const szereploNev = new Map();     // videoId -> a táblázatban szereplő előadók (filmeknél)
  for (const r of sorok) {
    const videoId = videoAzonosito(r[3]);
    const eloado = tisztit(r[1]);
    const cim = tisztit(r[2]);
    if (!videoId || !eloado || !cim) {
      if (eloado || cim) jelentes.kimaradt.push(`${eloado} – ${cim}: nincs használható link`);
      continue;
    }
    if (!tablazatMufaj.has(videoId) || !mufajNev(tablazatMufaj.get(videoId))) tablazatMufaj.set(videoId, r[5]);
    if (filmje.has(videoId) && !/pappa pia/i.test(eloado)) szereploNev.set(videoId, eloado.replace(/\s*·\s*/g, ', '));

    const meglevo = vidSzerint.get(videoId);
    const ev = parseInt(String(r[4] || '').trim(), 10);
    if (meglevo) {
      if (Number.isFinite(ev) && ev !== meglevo.year && !filmje.has(videoId)) {
        jelentes.evElteres.push(`#${meglevo.id} ${meglevo.artist} – ${meglevo.title}: lista ${meglevo.year}, táblázat ${ev}`);
      }
      continue;
    }
    if (!Number.isFinite(ev) || ev < 1900 || ev > new Date().getFullYear()) {
      jelentes.kimaradt.push(`${eloado} – ${cim}: rossz évszám (${r[4]})`);
      continue;
    }
    const artist = ELOADO_JAVITAS[eloado] || eloado;
    let title = cim;
    if (NAGYBETU.has(normalizal(artist))) title = title.charAt(0).toUpperCase() + title.slice(1);
    const kulfoldi = KULFOLDI.has(normalizal(artist)) || String(r[6]).trim() === 'egyeb';
    const dal = {
      id: kovId++, artist, title, titleOriginal: title, year: ev, videoId,
      nyelv: kulfoldi ? 'egyeb' : 'hu',
    };
    lista.push(dal);
    vidSzerint.set(videoId, dal);
    jelentes.uj.push(`#${dal.id} ${dal.artist} – ${dal.title} (${dal.year}, ${dal.nyelv})`);
  }

  // 2) filmzenék: az előadó maga a film, a szereplők külön mezőben
  for (const d of lista) {
    const film = filmje.get(d.videoId);
    if (!film) continue;
    const f = FILMEK[film];
    const regi = `${d.artist} (${d.year})`;
    d.artist = f.artist;
    d.year = f.year;
    d.film = film;
    d.nyelv = 'hu';
    const szereplok = szereploNev.get(d.videoId);
    if (szereplok) d.szereplok = szereplok;
    else delete d.szereplok;
    jelentes.filmes.push(`#${d.id} ${d.title}: ${regi} → ${d.artist}${szereplok ? ' · ' + szereplok : ''}`);
  }

  // 3) nyelvi javítások: a kézi lista, és ha a fő előadó többi dala magyar,
  //    akkor ez is az (pl. Follow The Flow, "T. Danny, ByeAlex")
  const foNyelv = new Map();
  for (const d of lista) {
    const k = foEloado(d.artist);
    const m = foNyelv.get(k) || { hu: 0, egyeb: 0 };
    m[d.nyelv === 'hu' ? 'hu' : 'egyeb']++;
    foNyelv.set(k, m);
  }
  for (const d of lista) {
    if (d.nyelv === 'hu') continue;
    const m = foNyelv.get(foEloado(d.artist));
    if (MAGYAR_JAVITAS.has(normalizal(d.artist)) || (m && m.hu > m.egyeb - 1 && m.hu >= 1)) {
      jelentes.nyelv.push(`#${d.id} ${d.artist} – ${d.title}: egyéb → magyar`);
      d.nyelv = 'hu';
    }
  }

  // 4) műfaj: táblázat → az előadó többi dala → kézi lista → Pop
  const eloadoMufajai = new Map();
  for (const d of lista) {
    const m = mufajNev(tablazatMufaj.get(d.videoId));
    if (!m || d.film) continue;
    const k = foEloado(d.artist);
    const db = eloadoMufajai.get(k) || {};
    db[m] = (db[m] || 0) + 1;
    eloadoMufajai.set(k, db);
  }
  const statisztika = {};
  for (const d of lista) {
    const k = foEloado(d.artist);
    let mufaj;
    if (d.film) mufaj = 'Filmzene';
    else if (MULATOS.has(normalizal(d.artist)) || MULATOS.has(k)) mufaj = 'Mulatós';
    else {
      mufaj = mufajNev(tablazatMufaj.get(d.videoId));
      const sajat = eloadoMufajai.get(k);
      // Egy magyar előadónál a "Filmzene" címke (pl. Peter Srámek) nem filmes dal.
      if (mufaj === 'Filmzene' && d.nyelv === 'hu') mufaj = null;
      if (!mufaj && sajat) {
        const legtobb = Object.entries(sajat).filter(([m]) => m !== 'Filmzene').sort((a, b) => b[1] - a[1])[0];
        if (legtobb) mufaj = legtobb[0];
      }
      if (!mufaj) mufaj = ELOADO_MUFAJ[k] || ELOADO_MUFAJ[normalizal(d.artist)] || 'Pop';
    }
    d.mufaj = mufaj;
    statisztika[mufaj] = (statisztika[mufaj] || 0) + 1;
  }

  lista.sort((a, b) => a.id - b.id);
  fs.writeFileSync(KIMENET, JSON.stringify(lista, null, 0).replace(/\},\{/g, '},\n{'), 'utf8');

  const sorokKi = [
    `Élő lista: ${lista.length - jelentes.uj.length} dal, új: ${jelentes.uj.length}, összesen: ${lista.length}`,
    `Következő azonosító: ${kovId}`,
    '', 'Műfajok:', ...Object.entries(statisztika).sort((a, b) => b[1] - a[1]).map(([m, n]) => `  ${m}: ${n}`),
    '', `Kategóriák: magyar ${lista.filter((d) => d.nyelv === 'hu' && d.mufaj !== 'Mulatós').length}, ` +
      `külföldi ${lista.filter((d) => d.nyelv !== 'hu').length}, mulatós ${lista.filter((d) => d.mufaj === 'Mulatós').length}`,
    '', `Új dalok (${jelentes.uj.length}):`, ...jelentes.uj,
    '', `Filmzenék (${jelentes.filmes.length}):`, ...jelentes.filmes,
    '', `Nyelvi javítás (${jelentes.nyelv.length}):`, ...jelentes.nyelv,
    '', `Kimaradt sorok (${jelentes.kimaradt.length}):`, ...jelentes.kimaradt,
    '', `Évszám-eltérés – a lista évszáma maradt (${jelentes.evElteres.length}):`, ...jelentes.evElteres,
  ];
  fs.writeFileSync(JELENTES, sorokKi.join('\n') + '\n', 'utf8');
  console.log(sorokKi.slice(0, 30).join('\n'));
  console.log(`\nKimenet: ${KIMENET}\nJelentés: ${JELENTES}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
