// Asthetic - uj dalok elokeszitese egy tablazatbol a Firestore-ban levo listahoz
//
// Bemenet : xlsx ugyanazokkal az oszlopokkal, mint a KESZ_LINKES.xlsx
//           (Sorszam | Eloado | Dal cime | Evszam | YouTube link)
// Kimenet : uj_dalok.json - csak azok a dalok, amelyek meg nincsenek a listaban
//
// A mostani lista az eles Firestore-bol jon (dalok/lista, olvasni barki tudja),
// vagy a --lista=<fajl> kapcsoloval egy helyi JSON-bol. A kimenetet az admin
// oldal "Importalas" gombja tolti fel.
//
// Hasznalat: node adatbazis/uj_dalok.js <tablazat.xlsx> [--lista=lista.json]

'use strict';

const fs = require('fs');
const path = require('path');
const { readSheet } = require('./lib/parse_xlsx.js');
const { javitasokBetolt, alkalmaz } = require('./lib/javitasok.js');
const { eloadokOsztalyozasa, normalizaltEloado } = require('./nyelv_felismeres.js');

const KIMENET = path.join(__dirname, 'uj_dalok.json');
const TILTOTT = path.join(__dirname, 'tiltott_videok.json');
const LISTA_URL = 'https://firestore.googleapis.com/v1/projects/asthetic-798d1/databases/(default)/documents/dalok/lista';

function videoAzonosito(link) {
  const s = String(link || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const m = s.match(/[?&]v=([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)
    || s.match(/youtu\.be\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/)
    || s.match(/\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])/);
  return m ? m[1] : null;
}

const normalize = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s+/g, ' ').trim();

function cimTisztit(nyers) {
  let t = String(nyers || '').trim();
  t = t.replace(/\s*[\(\[][^)\]]*(remaster|remastered|official|video|audio|lyric|hd|hq|version|verzio|verzió|live|radio edit|mono|stereo)[^)\]]*[\)\]]\s*/gi, ' ');
  t = t.replace(/\s*-\s*(remaster(ed)?( \d{4})?|\d{4} remaster(ed)?|official (music )?video|lyric video|audio)\s*$/gi, '');
  return t.replace(/\s+/g, ' ').trim();
}

const dalKulcs = (eloado, cim) => normalize(eloado) + '|' + normalize(cimTisztit(cim));

const szereplok = (eloado) => String(eloado || '')
  .split(/\s*,\s*|\s+(?:feat\.?|ft\.?|featuring|vs\.?|x|&|és|and)\s+/i)
  .map(normalizaltEloado).filter(Boolean);

// Magyar előadók, akiket a név és a címek alapján nem lehet felismerni.
const ISMERT_MAGYAR = new Set(['beton hofi', 'bongor', 'vini', 'mikee mykanic', 'freddie', 'l l junior', 'scarcitybp', 'ketioz']);

async function mostaniLista() {
  const kapcsolo = process.argv.find((a) => a.startsWith('--lista='));
  if (kapcsolo) return JSON.parse(fs.readFileSync(kapcsolo.slice(8), 'utf8'));
  const v = await fetch(LISTA_URL);
  if (!v.ok) throw new Error('A Firestore-lista nem olvasható: HTTP ' + v.status);
  const adat = await v.json();
  return JSON.parse(adat.fields.json.stringValue);
}

async function main() {
  const forras = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!forras) { console.error('Használat: node adatbazis/uj_dalok.js <tablazat.xlsx>'); process.exit(1); }

  const lista = await mostaniLista();
  const tiltott = new Set(fs.existsSync(TILTOTT)
    ? (JSON.parse(fs.readFileSync(TILTOTT, 'utf8')).videok || []).map((v) => v.videoId) : []);

  const latott = new Map();
  for (const d of lista) {
    latott.set('v:' + d.videoId, d);
    latott.set('s:' + dalKulcs(d.artist, d.titleOriginal || d.title), d);
    latott.set('s:' + dalKulcs(d.artist, d.title), d);
  }

  const sorok = readSheet(forras);
  const ujak = [];
  const kimaradt = [];
  for (let i = 1; i < sorok.length; i++) {
    const r = sorok[i] || [];
    const artist = String(r[1] || '').trim().replace(/\s+/g, ' ');
    const nyersCim = String(r[2] || '').trim().replace(/\s+/g, ' ');
    const year = parseInt(String(r[3] || '').trim(), 10);
    const videoId = videoAzonosito(r[4]);
    if (!artist && !nyersCim && !r[4]) continue;
    const sor = `${i + 1}. sor: ${artist} – ${nyersCim}`;

    if (!artist || !nyersCim) { kimaradt.push({ sor, ok: 'hiányzó előadó vagy cím' }); continue; }
    if (!videoId) { kimaradt.push({ sor, ok: 'nincs YouTube-link' }); continue; }
    if (!Number.isFinite(year) || year < 1900 || year > new Date().getFullYear()) {
      kimaradt.push({ sor, ok: 'rossz évszám: ' + r[3] }); continue;
    }

    const dal = { artist, title: cimTisztit(nyersCim), titleOriginal: nyersCim, year, videoId };
    alkalmaz([dal], javitasokBetolt());
    if (tiltott.has(dal.videoId)) { kimaradt.push({ sor, ok: 'tiltólistás videó' }); continue; }

    const marVan = latott.get('v:' + dal.videoId) || latott.get('s:' + dalKulcs(dal.artist, dal.title));
    if (marVan) {
      kimaradt.push({ sor, ok: marVan.id ? `már a listában van (#${marVan.id} ${marVan.artist} – ${marVan.title})` : 'kétszer szerepel a táblázatban' });
      continue;
    }
    latott.set('v:' + dal.videoId, dal);
    latott.set('s:' + dalKulcs(dal.artist, dal.title), dal);
    ujak.push(dal);
  }

  // Nyelv előadónként, a közös dalokat szereplőkre bontva ("K. Kevin, L.L. Junior").
  // A már ismert előadó örökli a listabeli besorolását (az adminban kézzel is
  // állíthatták), az újakat az összes daluk alapján soroljuk be.
  const ismert = new Map();
  for (const d of lista) {
    for (const k of szereplok(d.artist)) {
      const m = ismert.get(k) || { hu: 0, egyeb: 0 };
      m[d.nyelv === 'hu' ? 'hu' : 'egyeb']++;
      ismert.set(k, m);
    }
  }
  const besorolas = eloadokOsztalyozasa([...lista, ...ujak]
    .flatMap((d) => szereplok(d.artist).map((k) => ({ artist: k, title: d.title }))));
  const szereploNyelve = (k) => {
    if (ISMERT_MAGYAR.has(k)) return 'hu';
    const m = ismert.get(k);
    if (m) return m.hu >= m.egyeb ? 'hu' : 'egyeb';
    return besorolas.get(k) || 'egyeb';
  };
  for (const d of ujak) {
    d.nyelv = szereplok(d.artist).some((k) => szereploNyelve(k) === 'hu') ? 'hu' : 'egyeb';
  }

  fs.writeFileSync(KIMENET, JSON.stringify(ujak, null, 2), 'utf8');

  const okok = {};
  for (const k of kimaradt) { const o = k.ok.replace(/ \(.*$/, ''); okok[o] = (okok[o] || 0) + 1; }
  console.log(`Mostani lista: ${lista.length} dal`);
  console.log(`Táblázat:      ${sorok.length - 1} sor`);
  console.log(`Új dal:        ${ujak.length}  (magyar: ${ujak.filter((d) => d.nyelv === 'hu').length}, egyéb: ${ujak.filter((d) => d.nyelv !== 'hu').length})`);
  console.log(`Kimaradt:      ${kimaradt.length}`);
  for (const [o, db] of Object.entries(okok)) console.log(`  - ${o}: ${db}`);
  if (process.argv.includes('--reszletes')) for (const k of kimaradt) console.log(`    ${k.sor}  →  ${k.ok}`);
  console.log(`\nKimenet: ${KIMENET}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
