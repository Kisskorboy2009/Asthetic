// Dalszöveg-azonosítók keresése (LRCLIB)
//
// A dalszöveg-módhoz minden dalnál megnézzük, van-e szövege az LRCLIB nyílt
// adatbázisában. Magát a szöveget nem tároljuk: csak az LRCLIB-azonosítót írjuk
// a dalhoz (`lrclib`), a játék a kör elején ez alapján tölti le.
//
// Használat: node adatbazis/dalszoveg_kereso.js [--dalok=adatbazis/songs.json] [--mind]
//   --mind   a már ellenőrzött dalokat is újra megnézi

'use strict';

const fs = require('fs');
const path = require('path');

const kapcsolo = (nev) => { const k = process.argv.find((a) => a.startsWith(`--${nev}=`)); return k ? k.split('=').slice(1).join('=') : null; };
const DALOK = path.resolve(kapcsolo('dalok') || path.join(__dirname, 'songs.json'));
const GYORSITOTAR = path.join(__dirname, 'dalszoveg_azonositok.json');
const MIND = process.argv.includes('--mind');
const PARHUZAMOS = 4;
const UA = process.env.KERESO_UA || 'Asthetic dalszoveg-kereso (https://asthetic.hu)';

const normalizal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/\s*[(\[][^)\]]*[)\]]/g, ' ').replace(/\s+-\s+.*$/, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

function foSzereplo(dal) {
  const nev = dal.szereplok || dal.artist;
  return String(nev).split(/\s*(?:,|·| feat\.? | ft\.? | X | & | és )\s*/i)[0].trim();
}

function egyezik(talalat, dal) {
  const cim = normalizal(dal.title);
  const tcim = normalizal(talalat.trackName);
  if (!cim || !tcim) return false;
  const cimJo = cim === tcim || (cim.length >= 4 && (tcim.startsWith(cim) || cim.startsWith(tcim)));
  const eloado = normalizal(foSzereplo(dal));
  const teloado = normalizal(talalat.artistName);
  const eloadoJo = eloado && teloado && (teloado.includes(eloado) || eloado.includes(teloado));
  return cimJo && eloadoJo;
}

function hasznalhato(talalat) {
  if (!talalat || talalat.instrumental || !talalat.plainLyrics) return false;
  const sorok = talalat.plainLyrics.split('\n').map((s) => s.trim()).filter((s) => s && !/^\[.*\]$/.test(s));
  return sorok.length >= 6;
}

async function keres(parameterek) {
  for (let probalkozas = 0; probalkozas < 3; probalkozas++) {
    try {
      const v = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(parameterek), { headers: { 'User-Agent': UA } });
      if (v.status === 429) { await new Promise((k) => setTimeout(k, 3000)); continue; }
      if (!v.ok) return [];
      return await v.json();
    } catch { await new Promise((k) => setTimeout(k, 1500)); }
  }
  return null;
}

async function dalKeres(dal) {
  const eloado = foSzereplo(dal);
  let talalatok = await keres({ track_name: dal.title, artist_name: eloado });
  if (talalatok === null) return null;
  let jo = talalatok.find((t) => egyezik(t, dal) && hasznalhato(t));
  if (!jo) {
    talalatok = await keres({ q: `${eloado} ${dal.title}` });
    if (talalatok === null) return null;
    jo = (talalatok || []).find((t) => egyezik(t, dal) && hasznalhato(t));
  }
  return jo ? jo.id : 0;
}

async function main() {
  const dalok = JSON.parse(fs.readFileSync(DALOK, 'utf8'));
  const tar = fs.existsSync(GYORSITOTAR) ? JSON.parse(fs.readFileSync(GYORSITOTAR, 'utf8')) : {};
  const teendo = dalok.filter((d) => MIND || !(d.videoId in tar));
  console.log(`${dalok.length} dal, ebből ${teendo.length} ellenőrizendő`);

  let kesz = 0;
  let talalt = 0;
  const sor = teendo.slice();
  async function munkas() {
    while (sor.length) {
      const dal = sor.shift();
      const id = await dalKeres(dal);
      if (id !== null) tar[dal.videoId] = id;
      if (id) talalt++;
      if (++kesz % 100 === 0) {
        console.log(`${kesz}/${teendo.length} – találat: ${talalt}`);
        fs.writeFileSync(GYORSITOTAR, JSON.stringify(tar), 'utf8');
      }
    }
  }
  await Promise.all(Array.from({ length: PARHUZAMOS }, munkas));
  fs.writeFileSync(GYORSITOTAR, JSON.stringify(tar), 'utf8');

  let db = 0;
  for (const d of dalok) {
    if (tar[d.videoId]) { d.lrclib = tar[d.videoId]; db++; } else delete d.lrclib;
  }
  fs.writeFileSync(DALOK, JSON.stringify(dalok, null, 0).replace(/\},\{/g, '},\n{'), 'utf8');
  console.log(`Kész: ${db}/${dalok.length} dalnak van szövege (magyar: ${dalok.filter((d) => d.lrclib && d.nyelv === 'hu').length})`);
}

main().catch((e) => { console.error(e); process.exit(1); });
