// A kérdésgenerátor ellenőrzése a teljes adatbázison.
// Nem "hisszük", hogy jó – végigfuttatjuk minden dalon, és számszerűen megnézzük.

const fs = require('fs');
const path = require('path');
const Q = require('./question_engine.js');
const { generateQuestion, normalize, szereplok } = Q;

const songs = JSON.parse(fs.readFileSync(path.join(__dirname, 'songs.json'), 'utf8'));
const MOST = new Date().getFullYear();
const hibak = [];

// Melyik név melyik nyelvi körbe tartozik (szereplőnként is).
const nyelvSzerint = new Map();
for (const d of songs) {
  nyelvSzerint.set(d.artist, d.nyelv);
  for (const sz of szereplok(d.artist, songs)) if (!nyelvSzerint.has(sz)) nyelvSzerint.set(sz, d.nyelv);
}
const stat = {
  year: { ok: 0, nincs: 0 },
  artist: { ok: 0, nincs: 0, szereplo: 0, film: 0 },
  title: { ok: 0, nincs: 0, sajat: 0, vegyes: 0, korszak: 0 },
};

// 0) normalize
if (normalize('Árvíztűrő TÜKÖRFÚRÓGÉP') !== 'arvizturo tukorfurogep') hibak.push('normalize() rosszul kezeli az ékezeteket');

// 0b) szereplők bontása
const bontas = (a) => JSON.stringify(szereplok(a, songs));
const vart = [
  ['BSW, Nagy Bogi', ['BSW', 'Nagy Bogi']],
  ['Nagy Bogi X Desh', ['Nagy Bogi', 'Desh']],
  ['Dr. Dre feat. Snoop Dogg', ['Dr. Dre', 'Snoop Dogg']],
  ['Simon & Garfunkel', ['Simon & Garfunkel']],
  ['MC Hawer és Tekknő', ['MC Hawer és Tekknő']],
  ['Earth, Wind & Fire', ['Earth, Wind & Fire']],
  ['Bruno x Spacc', ['Bruno x Spacc']],
  ['Cserháti Zsuzsa & Korda György', ['Cserháti Zsuzsa', 'Korda György']],
];
for (const [a, v] of vart) if (bontas(a) !== JSON.stringify(v)) hibak.push(`szereplők: "${a}" -> ${bontas(a)} (várt: ${JSON.stringify(v)})`);

function evszamEllenoriz(song, q, lo, hi, cimke) {
  const sav = /–/.test(q.options[0]);
  const ertekek = q.options.map((o) => o.split('–').map(Number));
  for (const [a, b] of ertekek) {
    if (a < lo || (b || a) > hi) hibak.push(`#${song.id} ${cimke}: tartományon kívüli válasz (${q.options.join(', ')}; ${lo}–${hi})`);
    if ((b || a) > MOST) hibak.push(`#${song.id} ${cimke}: JÖVŐBELI évszám (${q.options.join(', ')})`);
  }
  const [a, b] = ertekek[q.correctIndex];
  if (sav ? !(song.year >= a && song.year <= b) : a !== song.year) hibak.push(`#${song.id} ${cimke}: nem a dal éve a helyes válasz (${q.options.join(', ')})`);
  for (let i = 1; i < 4; i++) if (ertekek[i][0] <= ertekek[i - 1][0]) hibak.push(`#${song.id} ${cimke}: nem növekvő sorrend`);
}

// 1) minden dalra, minden típusra
for (const song of songs) {
  for (const type of ['year', 'artist', 'title']) {
    const q = generateQuestion(song, songs, type, song.id * 7919 + type.length);
    if (!q) { stat[type].nincs++; continue; }
    stat[type].ok++;

    if (q.options.length !== 4) hibak.push(`#${song.id} ${type}: nem 4 válasz (${q.options.length})`);
    const uniq = new Set(q.options.map((o) => normalize(o)));
    if (uniq.size !== 4) hibak.push(`#${song.id} ${type}: ismétlődő válasz -> ${JSON.stringify(q.options)}`);
    if (q.correctIndex < 0 || q.correctIndex > 3) hibak.push(`#${song.id} ${type}: rossz correctIndex`);
    if (q.options[q.correctIndex] !== q.correctAnswer) hibak.push(`#${song.id} ${type}: correctIndex nem a helyes válaszra mutat`);

    if (type === 'year') {
      evszamEllenoriz(song, q, 1900, MOST, 'year');
      const ys = q.options.map(Number);
      for (let i = 1; i < 4; i++) {
        const d = ys[i] - ys[i - 1];
        if (d < 5 || d > 10) hibak.push(`#${song.id} year: szomszédos évek távolsága ${d} (5–10 kellene) -> ${ys.join(', ')}`);
      }
    }

    if (type === 'artist') {
      if (song.film) {
        stat.artist.film++;
        if (q.type !== 'title') hibak.push(`#${song.id} artist: filmes dalnál előadót kérdezett`);
        continue;
      }
      const sajat = szereplok(song.artist, songs);
      const helyes = q.options[q.correctIndex];
      if (sajat.length > 1) {
        stat.artist.szereplo++;
        if (!sajat.includes(helyes)) hibak.push(`#${song.id} artist: a helyes válasz nem szereplője a dalnak (${helyes})`);
      } else if (helyes !== song.artist) hibak.push(`#${song.id} artist: nem a dal előadója a helyes válasz`);
      // Egyik elterelő sem lehet a dal szereplője, és nem lehet két azonos fő előadó.
      const sajatNorm = new Set(sajat.map(normalize));
      q.options.forEach((o, i) => {
        if (i !== q.correctIndex && sajatNorm.has(normalize(o))) hibak.push(`#${song.id} artist: elterelőként a dal szereplője (${o})`);
        if (i !== q.correctIndex && szereplok(o, songs).length > 1) hibak.push(`#${song.id} artist: közös név elterelőként (${o})`);
      });
      for (const o of q.options) {
        const ny = nyelvSzerint.get(o);
        if (ny && song.nyelv && ny !== song.nyelv) hibak.push(`#${song.id} artist: más nyelvi körből való elterelő (${o} = ${ny}, a dal = ${song.nyelv})`);
      }
    }

    if (type === 'title') {
      if (q.source) stat.title[q.source]++;
      if (q.options[q.correctIndex] !== song.title) hibak.push(`#${song.id} title: nem a dal címe a helyes válasz`);
    }
  }
}

// 2) a szoba évtartománya: egyetlen évszám-válasz sem lóghat ki belőle
const ablakok = [[1980, 1989], [2015, 2026], [2020, 2026], [1960, 2000], [1995, 2005], [2023, 2026]];
let ablakKerdes = 0;
let ablakNincs = 0;
for (const [lo, hi] of ablakok) {
  const benne = songs.filter((s) => s.year >= lo && s.year <= hi);
  for (const song of benne) {
    for (const evMod of ['pontos', 'sav']) {
      const q = generateQuestion(song, benne, 'year', song.id * 31 + lo, { min: lo, max: hi }, { evMod });
      if (!q) { ablakNincs++; continue; }
      ablakKerdes++;
      evszamEllenoriz(song, q, lo, Math.min(hi, MOST), `${evMod} ${lo}–${hi}`);
      if (new Set(q.options).size !== 4) hibak.push(`#${song.id} ${evMod} ${lo}–${hi}: ismétlődő válasz`);
    }
  }
}
// Négy különböző év sem fér el egy 3 éves tartományban – ilyenkor nincs évszám-kérdés.
if (generateQuestion(songs.find((s) => s.year === 2024), songs, 'year', 1, { min: 2024, max: 2026 }, { evMod: 'pontos' })) {
  hibak.push('3 éves tartományban is adott évszám-kérdést');
}

// 3) közös dal címe: az elterelők a szereplők saját dalaiból jönnek
const duett = songs.find((s) => s.artist === 'BSW, Nagy Bogi') || songs.find((s) => szereplok(s.artist, songs).length > 1 && s.nyelv === 'hu');
if (duett) {
  const q = generateQuestion(duett, songs, 'title', 4242);
  const sz = szereplok(duett.artist, songs).map(normalize);
  const sajatok = q.options.filter((o, i) => i !== q.correctIndex && songs.some((s) => s.title === o
    && szereplok(s.artist, songs).some((n) => sz.includes(normalize(n)))));
  if (sajatok.length < 2) hibak.push(`közös dal (${duett.artist}): kevés elterelő a szereplők dalaiból (${q.options.join(' | ')})`);
}

// 4) dalszöveg-részlet (kitalált szöveggel)
const szoveg = [
  '[Verse 1]', 'Ez itt egy egészen hosszú első sor', 'A második sor is elég hosszú már', '',
  'Itt jön a próba cím a sorban', 'Negyedik sor ami szintén megfelel', 'Ötödik sor ami szintén megfelel', 'ja ja',
].join('\n');
const rng = Q.makeRng(7);
for (let i = 0; i < 50; i++) {
  const r = Q.dalszovegReszlet(szoveg, 2, rng, 'Próba cím');
  if (!r || r.length !== 2) { hibak.push('dalszöveg: nem 2 sort adott'); break; }
  if (r.some((s) => /^\[|^ja ja$|^$/.test(s))) hibak.push('dalszöveg: fejléc vagy rövid sor került a részletbe: ' + r.join(' / '));
  if (r.some((s) => /próba cím/i.test(s))) hibak.push('dalszöveg: a címet tartalmazó sort adta, pedig volt más');
}
if (Q.dalszovegReszlet('rövid\nsor', 1, rng, 'x') !== null) hibak.push('dalszöveg: használhatatlan szövegből is adott részletet');
const dsz = generateQuestion(songs.find((s) => s.nyelv === 'hu' && !s.film), songs, 'dalszoveg', 99, null, { szoveg, darab: 2 });
if (!dsz || dsz.dalszoveg.length !== 2 || dsz.options.length !== 4) hibak.push('dalszöveg-kérdés: hibás szerkezet');

// 5) determinisztikusság
const s = songs[42];
const a = generateQuestion(s, songs, 'year', 12345);
const b = generateQuestion(s, songs, 'year', 12345);
if (JSON.stringify(a) !== JSON.stringify(b)) hibak.push('Nem determinisztikus: ugyanaz a seed más kérdést adott!');
if (JSON.stringify(a) === JSON.stringify(generateQuestion(s, songs, 'year', 999))) hibak.push('Gyanús: különböző seed ugyanazt adta.');

// eredmények
console.log('=== Lefedettség (' + songs.length + ' dal) ===');
console.log(`évszám  : ${stat.year.ok} sikeres, ${stat.year.nincs} sikertelen`);
console.log(`előadó  : ${stat.artist.ok} sikeres, ${stat.artist.nincs} sikertelen (közös dal: ${stat.artist.szereplo}, filmes → cím: ${stat.artist.film})`);
console.log(`dalcím  : ${stat.title.ok} sikeres, ${stat.title.nincs} sikertelen (saját: ${stat.title.sajat}, vegyes: ${stat.title.vegyes}, korszak: ${stat.title.korszak})`);
console.log(`évtartomány-próbák: ${ablakKerdes} kérdés, ${ablakNincs} nem jött össze`);

console.log('\n=== Példák ===');
for (const [type, opc] of [['year', { evMod: 'sav' }], ['artist', {}], ['title', {}]]) {
  const song = duett && type !== 'year' ? duett : songs[Math.floor(songs.length / 2)];
  const q = generateQuestion(song, songs, type, 2026, { min: 1980, max: 2026 }, opc);
  console.log(`\n[${type}] ${song.artist} – ${song.title} (${song.year})\n  ${q.kerdes}`);
  q.options.forEach((o, i) => console.log(`   ${i === q.correctIndex ? '>' : ' '} ${String.fromCharCode(65 + i)}) ${o}`));
}

console.log('\n=== Hibák ===');
if (hibak.length === 0) {
  console.log('Nincs hiba.');
} else {
  console.log('HIBÁK SZÁMA: ' + hibak.length);
  hibak.slice(0, 30).forEach((h) => console.log(' - ' + h));
  if (hibak.length > 30) console.log(' ... és még ' + (hibak.length - 30));
  process.exitCode = 1;
}
