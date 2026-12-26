// Asthetic - karácsonyi dalok: hivatalos felvétel keresése a listához
//
// Bemenet:  karacsonyi_lista.txt (előadó | cím | év | nyelv | videó) – ebben kell
//           javítani, ha egy dal rossz.
// Kimenet:  karacsonyi_dalok.json – az admin oldalon a „Karácsonyi dalok
//           lecserélése” gomb ezt tölti be a régi karácsonyi dalok helyére.
//           A songs.json karácsonyi dalait is lecseréli.
//
// A videót a YouTube Music dalkeresőjében keresi: ott a kiadó által feltöltött
// felvételek vannak, pontos előadóval és címmel, nem véletlen feltöltések.
//
// Használat: node adatbazis/karacsonyi_dalok.js            (csak a hiányzókat keresi)
//            node adatbazis/karacsonyi_dalok.js --ujra     (mindent újrakeres)

'use strict';

const fs = require('fs');
const path = require('path');
const { keres, pont, beagyazhato, magyarorszagon, hosszMp, norm } = require('./link_kereso.js');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const LISTA = path.join(__dirname, 'karacsonyi_lista.txt');
const KI = path.join(__dirname, 'karacsonyi_dalok.json');
const SONGS = path.join(__dirname, 'songs.json');

// Más változat, mint az eredeti: csak akkor jó, ha a listában is így szerepel.
const VALTOZAT = /\b(live|elo|koncert|remix|karaoke|instrumental|cover|tribute|sped up|slowed|made famous|in the style|acoustic|demo|mix|spotify|session)\b/;

function listaBe() {
  return fs.readFileSync(LISTA, 'utf8').split(/\r?\n/)
    .filter((s) => s && !/^[#-]/.test(s))
    .map((s) => {
      const [sor, artist, title, ev, nyelv, video] = s.split('|').map((x) => x.trim());
      return { sor: Number(sor), artist, title, ev: Number(ev) || null, nyelv: nyelv || 'egyeb', video: video || null };
    });
}

async function zeneKeres(kifejezes) {
  const v = await fetch('https://music.youtube.com/youtubei/v1/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Origin: 'https://music.youtube.com' },
    body: JSON.stringify({
      context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20260915.01.00', hl: 'hu', gl: 'HU' } },
      query: kifejezes,
      params: 'EgWKAQIIAWoKEAkQBRAKEAMQBA==',   // csak a „Dalok” találatok
    }),
  });
  if (!v.ok) throw new Error('YouTube Music: HTTP ' + v.status);
  const ki = [];
  (function jar(o) {
    if (!o || typeof o !== 'object') return;
    const r = o.musicResponsiveListItemRenderer;
    if (r && r.playlistItemData) {
      const [cim, info] = (r.flexColumns || []).map((c) => ((c.musicResponsiveListItemFlexColumnRenderer.text || {}).runs || []).map((x) => x.text).join(''));
      const reszek = String(info || '').split(' • ');
      ki.push({ videoId: r.playlistItemData.videoId, cim, csatorna: reszek[0], album: reszek.slice(1, -1).join(' • '), hossz: reszek[reszek.length - 1] });
    }
    for (const k of Object.keys(o)) jar(o[k]);
  })(await v.json());
  return ki;
}

const szavak = (s) => norm(s).split(' ').filter((x) => x.length > 1 && !['and', 'the', 'es', 'az'].includes(x));

/** Az előadó bármelyik tagja minden szavával szerepel (a névsorrend mindegy). */
function eloadoStimmel(artist, csatorna) {
  const van = new Set(szavak(csatorna));
  return artist.split(/\s*(?:&|,| és )\s*/).some((t) => { const k = szavak(t); return k.length && k.every((x) => van.has(x)); });
}

function cimPont(cim, talalt) {
  const tiszta = (s) => norm(String(s).replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/ - .*$/, ' ')).replace(/ /g, '');
  const a = tiszta(cim) || norm(cim).replace(/ /g, ''), b = tiszta(talalt), teljes = norm(talalt).replace(/ /g, '');
  if (!a) return 0;
  if (a === b || norm(cim).replace(/ /g, '') === teljes) return 3;
  return teljes.includes(a) || (b.length > 5 && a.includes(b)) ? 1 : 0;
}

async function legjobb(dal) {
  const elso = dal.artist.split(/\s*(?:&|,)\s*/)[0];
  const jeloltek = (await zeneKeres(`${elso} ${dal.title}`))
    .map((t, i) => {
      const c = cimPont(dal.title, t.cim);
      const mas = VALTOZAT.test(norm(t.cim)) && !VALTOZAT.test(norm(dal.title));
      return { ...t, jo: c > 0 && eloadoStimmel(dal.artist, t.csatorna), ertek: c - (mas ? 2.5 : 0) - i * 0.1, mas };
    })
    .filter((t) => t.jo)
    .sort((a, b) => b.ertek - a.ertek);
  for (const j of jeloltek.slice(0, 5)) {
    if (!(await beagyazhato(j.videoId))) continue;
    if ((await magyarorszagon(j.videoId)) === false) continue;
    return { ...j, forras: 'zene' };
  }
  // Nincs a YouTube Musicban: a sima YouTube-keresés legjobb találata.
  const sima = (await keres(`${elso} ${dal.title}`))
    .filter((t) => { const h = hosszMp(t.hossz); return h >= 60 && h <= 10 * 60; })
    .map((t) => ({ ...t, ...pont({ artist: dal.artist, title: dal.title }, t.cim, t.csatorna) }))
    .filter((t) => t.eloado && t.cimStimmel && !t.rossz)
    .sort((a, b) => b.ertek - a.ertek);
  for (const j of sima.slice(0, 4)) {
    if (!(await beagyazhato(j.videoId))) continue;
    if ((await magyarorszagon(j.videoId)) === false) continue;
    return { ...j, forras: 'youtube' };
  }
  return null;
}

/** A felvétel ℗ éve a leírásból (a kiadói feltöltéseknél mindig benne van). */
async function kiadasEve(videoId) {
  const v = await fetch('https://www.youtube.com/youtubei/v1/player', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Origin: 'https://www.youtube.com' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20260915.01.00', hl: 'hu', gl: 'HU' } }, videoId }),
  });
  if (!v.ok) return null;
  const a = await v.json();
  const leiras = (a.videoDetails && a.videoDetails.shortDescription) || '';
  const mikro = a.microformat && a.microformat.playerMicroformatRenderer;
  const evek = [...leiras.matchAll(/(?:℗|Released on:)\s*(?:\D{0,20})?((?:19|20)\d{2})/g)].map((m) => Number(m[1]));
  if (evek.length) return Math.min(...evek);
  return mikro && mikro.publishDate ? Number(mikro.publishDate.slice(0, 4)) : null;
}

async function main() {
  const ujra = process.argv.includes('--ujra');
  const regi = !ujra && fs.existsSync(KI) ? JSON.parse(fs.readFileSync(KI, 'utf8')) : [];
  const kulcs = (d) => norm(d.artist) + '|' + norm(d.title);
  const kesz = new Map(regi.map((d) => [kulcs(d), d]));
  const lista = listaBe();
  const ki = new Array(lista.length).fill(null);

  let kov = 0;
  async function munkas() {
    while (kov < lista.length) {
      const i = kov++;
      const dal = lista[i];
      const nev = `${String(dal.sor).padStart(3)} ${dal.artist} – ${dal.title}`;
      const r = kesz.get(kulcs(dal));
      if (r && (!dal.video || dal.video === r.videoId)) { ki[i] = { ...r, year: dal.ev || r.year, nyelv: dal.nyelv }; continue; }
      try {
        const j = dal.video ? { videoId: dal.video, cim: '(kézzel megadva)', csatorna: '', forras: 'kézi' } : await legjobb(dal);
        if (!j) { console.log(`NINCS ${nev}`); continue; }
        const year = dal.ev || (await kiadasEve(j.videoId));
        ki[i] = { artist: dal.artist, title: dal.title, titleOriginal: dal.title, year, videoId: j.videoId, nyelv: dal.nyelv, mufaj: 'Karácsonyi' };
        console.log(`${j.forras === 'zene' ? (j.mas || j.ertek < 2 ? '?    ' : 'OK   ') : 'YT   '} ${nev} (${year}) → ${j.videoId} "${j.cim}" | ${j.csatorna} | ${j.album || ''} ${j.hossz || ''}`);
      } catch (e) { console.log(`HIBA  ${nev}: ${e.message}`); }
    }
  }
  await Promise.all(Array.from({ length: 6 }, munkas));

  const latott = new Map();
  const dalok = ki.filter(Boolean).filter((d) => {
    if (latott.has(d.videoId)) { console.log(`DUPLA ${d.artist} – ${d.title} = ${latott.get(d.videoId)}`); return false; }
    latott.set(d.videoId, `${d.artist} – ${d.title}`);
    return true;
  });
  fs.writeFileSync(KI, JSON.stringify(dalok, null, 1) + '\n');

  // A beépített lista: a régi karácsonyi dalok ki, az újak be (folytatódó azonosítóval).
  const songs = JSON.parse(fs.readFileSync(SONGS, 'utf8'));
  const regiKar = new Map(songs.filter((d) => d.mufaj === 'Karácsonyi').map((d) => [kulcs(d), d.id]));
  const maradok = songs.filter((d) => d.mufaj !== 'Karácsonyi');
  let id = Math.max(...songs.map((d) => d.id));
  const foglalt = new Set(maradok.map((d) => d.videoId));
  const ujak = dalok.filter((d) => !foglalt.has(d.videoId)).map((d) => ({ id: regiKar.get(kulcs(d)) || ++id, ...d }));
  fs.writeFileSync(SONGS, '[' + [...maradok, ...ujak].sort((a, b) => a.id - b.id).map((d) => JSON.stringify(d)).join(',\n') + ']');
  console.log(`\n${dalok.length}/${lista.length} dal → karacsonyi_dalok.json; songs.json: ${maradok.length + ujak.length} dal`);
}

if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
