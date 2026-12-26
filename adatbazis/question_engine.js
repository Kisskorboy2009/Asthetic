// Asthetic – kérdésgenerátor
//
// Kérdéstípusok:
//   'year'    – 4 évszám (vagy 4 időszak), mindig a szoba évtartományán belül
//   'artist'  – 4 előadó hasonló korszakból; közös dalnál egy-egy szereplő
//   'title'   – 4 dalcím; lehetőleg ugyanattól az előadótól (közös dalnál
//               bármelyik szereplőtől), különben hasonló korszakból
//   'dalszoveg' – néhány sor a dalszövegből, a dalt kell kitalálni
//   'idogep'  – nincs válaszlehetőség, az évet kell beállítani
//
// A generátor determinisztikus: ugyanaz a seed ugyanazt a kérdést adja, így a
// szoba minden játékosánál pontosan ugyanaz jelenik meg.

// véletlenszám

function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return function rng() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function normalize(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// kategória (magyar / külföldi / mulatós)

function kategoria(song) {
  if (song.mufaj === 'Karácsonyi') return 'karacsonyi';
  if (song.mufaj === 'Mulatós') return 'mulatos';
  return song.nyelv === 'hu' ? 'magyar' : 'kulfoldi';
}

// Elterelő válasz csak azonos nyelvi körből jöhet: egy angol dal mellett három
// magyar név azonnal elárulná a helyes választ (és fordítva).
function azonosNyelv(song, songs) {
  if (!song.nyelv) return songs;
  const szurt = songs.filter((s) => s.nyelv === song.nyelv);
  return szurt.length >= 8 ? szurt : songs;
}

// szereplők
//
// Egy dal előadója lehet több szereplő is ("BSW, Nagy Bogi", "Dr. Dre feat.
// Snoop Dogg"). Ilyenkor a cím-kérdés elterelői bármelyik szereplő dalaiból
// jöhetnek, az előadó-kérdésben pedig egyetlen szereplőt kérdezünk – különben
// a közös név az egyetlen kétnevű válasz lenne, és elárulná magát.
//
// A vessző és a feat. mindig elválaszt (kivéve néhány ismert zenekarnevet), az
// "&" és az "és" csak akkor, ha legalább két tag önálló előadóként is szerepel
// a listában – így marad egyben a "Simon & Garfunkel" vagy a "MC Hawer és Tekknő".

const EROS_ELVALASZTO = /\s+(?:[Ff]eat\.?|[Ff]t\.?|[Ff]eaturing)\s+|\s*·\s*|\s+X\s+/;
const NEM_BONTHATO = /^(earth, wind|crosby, stills|emerson, lake|tyler, the creator|peter, paul)/i;
const GYENGE_ELVALASZTO = /\s+(?:&|és)\s+/;

const szereploTar = typeof WeakMap === 'function' ? new WeakMap() : null;

function erosBontas(nev) {
  const reszek = [];
  for (const r of String(nev || '').split(EROS_ELVALASZTO)) {
    if (NEM_BONTHATO.test(r.trim())) { reszek.push(r.trim()); continue; }
    for (const v of r.split(/\s*,\s*/)) if (v.trim()) reszek.push(v.trim());
  }
  return reszek;
}

function szereploAdatok(songs) {
  let adat = szereploTar && szereploTar.get(songs);
  if (adat) return adat;
  const ismert = new Set();
  for (const s of songs) {
    ismert.add(normalize(s.artist));
    for (const r of erosBontas(s.artist)) ismert.add(normalize(r));
  }
  adat = { ismert, bontas: new Map() };
  if (szereploTar) szereploTar.set(songs, adat);
  return adat;
}

/** A dal szereplői (eredeti írásmóddal), a főszereplővel kezdve. */
function szereplok(artist, songs) {
  const adat = szereploAdatok(songs || []);
  const kulcs = String(artist || '');
  if (adat.bontas.has(kulcs)) return adat.bontas.get(kulcs);

  const eredmeny = [];
  for (const resz of erosBontas(kulcs)) {
    const tagok = resz.split(GYENGE_ELVALASZTO).map((t) => t.trim()).filter(Boolean);
    const ismertTagok = tagok.filter((t) => adat.ismert.has(normalize(t)) && normalize(t) !== normalize(resz));
    if (tagok.length > 1 && ismertTagok.length >= 2) eredmeny.push(...tagok);
    else eredmeny.push(resz);
  }
  const egyedi = [];
  const latott = new Set();
  for (const e of eredmeny) {
    const n = normalize(e);
    if (n && !latott.has(n)) { latott.add(n); egyedi.push(e); }
  }
  if (!egyedi.length) egyedi.push(kulcs);
  adat.bontas.set(kulcs, egyedi);
  return egyedi;
}

// Régebbi hívók (és a tesztek) számára: a fő előadó normalizálva.
function foEloado(nev) {
  return normalize(erosBontas(nev)[0] || nev);
}

// 1) évszám

const ERV_MIN = 1900;
const ERV_MAX = new Date().getFullYear();

function evAblakSzamit(evAblak) {
  let lo = ERV_MIN;
  let hi = ERV_MAX;
  if (evAblak && Number.isFinite(evAblak.min)) lo = Math.max(lo, evAblak.min);
  if (evAblak && Number.isFinite(evAblak.max)) hi = Math.min(hi, evAblak.max);
  if (lo > hi) { lo = ERV_MIN; hi = ERV_MAX; }
  return { lo, hi };
}

/**
 * Négy évszám növekvő sorrendben, a helyes véletlen helyen. Széles ablakban a
 * szomszédos évek 5–10 évre vannak egymástól; szűk ablakban (pl. 2015–2026)
 * a lépés kisebb, de egyetlen évszám sem lóghat ki a szoba tartományából.
 */
function yearOptions(correctYear, rng, minYear = ERV_MIN, maxYear = ERV_MAX) {
  const szelesseg = maxYear - minYear;
  if (szelesseg < 3) return null;

  let also = 5;
  let felso = 10;
  if (szelesseg < 30) {
    felso = Math.max(1, Math.floor(szelesseg / 3));
    also = Math.max(1, Math.min(felso, Math.ceil(felso / 2)));
  }
  const gaps = [0, 1, 2].map(() => also + Math.floor(rng() * (felso - also + 1)));

  const lehetseges = [];
  for (let slot = 0; slot < 4; slot++) {
    let ala = 0;
    for (let i = 0; i < slot; i++) ala += gaps[i];
    let fole = 0;
    for (let i = slot; i < 3; i++) fole += gaps[i];
    if (correctYear - ala >= minYear && correctYear + fole <= maxYear) lehetseges.push(slot);
  }

  if (lehetseges.length === 0) {
    const kicsi = [also, also, also];
    for (let slot = 3; slot >= 0; slot--) {
      if (correctYear - slot * also >= minYear && correctYear + (3 - slot) * also <= maxYear) {
        return buildYears(correctYear, slot, kicsi);
      }
    }
    return null;
  }

  return buildYears(correctYear, pick(lehetseges, rng), gaps);
}

function buildYears(correctYear, correctSlot, gaps) {
  const years = new Array(4);
  years[correctSlot] = correctYear;
  let y = correctYear;
  for (let i = correctSlot - 1; i >= 0; i--) { y -= gaps[i]; years[i] = y; }
  y = correctYear;
  for (let i = correctSlot + 1; i < 4; i++) { y += gaps[i - 1]; years[i] = y; }
  return { options: years.map(String), correctIndex: correctSlot };
}

/**
 * Négy egymást követő időszak (alapból 5 év, pl. "1985–1989"). Szűk szobánál
 * rövidebbek, hogy mind a négy a tartományon belül maradjon.
 */
function periodOptions(correctYear, rng, minYear = ERV_MIN, maxYear = ERV_MAX) {
  const hossz = maxYear - minYear + 1;
  let B = 5;
  if (hossz < 4 * B) B = Math.floor(hossz / 4);
  if (B < 1) return null;

  // Az első sáv kezdete: mind a négy sáv a tartományon belül legyen, és az
  // egyikbe essen a dal éve. Ötös sávoknál a kerek határokat (1985–1989)
  // választjuk, ha lehet.
  const tol = Math.max(minYear, correctYear - 4 * B + 1);
  const ig = Math.min(correctYear, maxYear - 4 * B + 1);
  if (tol > ig) return null;
  const mind = [];
  for (let s = tol; s <= ig; s++) mind.push(s);
  const kerek = B === 5 ? mind.filter((s) => s % 5 === 0) : [];
  const elso = pick(kerek.length ? kerek : mind, rng);

  const cimke = (k) => (B === 1 ? String(k) : `${k}–${k + B - 1}`);
  return {
    options: [0, 1, 2, 3].map((i) => cimke(elso + i * B)),
    correctIndex: Math.floor((correctYear - elso) / B),
  };
}

// 2) előadó

/** Egy dal szereplői a filmes dalokat kivéve – ezek nem lehetnek elterelők. */
function elteritoNevek(s, songs) {
  if (s.film) return [];
  return szereplok(s.artist, songs);
}

function artistOptions(song, songs, rng) {
  const sajat = szereplok(song.artist, songs);
  const sajatNorm = new Set(sajat.map(normalize));
  const tobbes = sajat.length > 1;
  const helyes = tobbes ? pick(sajat, rng) : song.artist;
  const jeloltDalok = azonosNyelv(song, songs);

  let candidates = [];
  for (const w of [8, 15, 25, 100]) {
    const seen = new Set([...sajatNorm, normalize(helyes)]);
    candidates = [];
    for (const s of jeloltDalok) {
      if (Math.abs(s.year - song.year) > w) continue;
      const nev = elteritoNevek(s, songs)[0];
      if (!nev) continue;
      const n = normalize(nev);
      if (seen.has(n)) continue;
      seen.add(n);
      candidates.push(nev);
    }
    if (candidates.length >= 3) break;
  }
  if (candidates.length < 3) return null;

  const distractors = shuffle(candidates, rng).slice(0, 3);
  const all = shuffle([helyes, ...distractors], rng);
  return { options: all, correctIndex: all.indexOf(helyes), source: tobbes ? 'szereplo' : 'korszak', tobbes };
}

// 3) dalcím

/** Az elterelő dalok (objektumként), hogy a dalszöveg-kérdés az előadót is ki tudja írni. */
function titleDistractors(song, songs, rng) {
  const sajatNorm = new Set(szereplok(song.artist, songs).map(normalize));
  const correctTitle = normalize(song.title);
  const seenTitles = new Set([correctTitle]);
  const kozosSzereplo = (s) => szereplok(s.artist, songs).some((n) => sajatNorm.has(normalize(n)));

  const sameArtist = [];
  for (const s of songs) {
    if (s === song || !kozosSzereplo(s)) continue;
    const n = normalize(s.title);
    if (seenTitles.has(n)) continue;
    seenTitles.add(n);
    sameArtist.push(s);
  }

  const distractors = shuffle(sameArtist, rng).slice(0, 3);
  const source = distractors.length >= 3 ? 'sajat' : (distractors.length > 0 ? 'vegyes' : 'korszak');
  for (const d of distractors) seenTitles.add(normalize(d.title));

  if (distractors.length < 3) {
    const jeloltDalok = azonosNyelv(song, songs);
    for (const w of [10, 20, 40, 200]) {
      const pool = [];
      for (const s of jeloltDalok) {
        if (Math.abs(s.year - song.year) > w) continue;
        if (kozosSzereplo(s)) continue;
        if (seenTitles.has(normalize(s.title))) continue;
        pool.push(s);
      }
      for (const s of shuffle(pool, rng)) {
        if (distractors.length >= 3) break;
        const n = normalize(s.title);
        if (seenTitles.has(n)) continue;
        seenTitles.add(n);
        distractors.push(s);
      }
      if (distractors.length >= 3) break;
    }
  }
  if (distractors.length < 3) return null;
  return { distractors, source };
}

function titleOptions(song, songs, rng) {
  const t = titleDistractors(song, songs, rng);
  if (!t) return null;
  const all = shuffle([song.title, ...t.distractors.map((d) => d.title)], rng);
  return { options: all, correctIndex: all.indexOf(song.title), source: t.source };
}

// 4) dalszöveg

const FEJLEC_SOR = /^[\[(].*[\])]$/;

/**
 * Néhány egymást követő sor a dalszövegből. Kerüljük azokat a sorokat, amelyek
 * a dal címét tartalmazzák (az túl könnyű lenne), az üres sorokat, a
 * "[Refrén]"-féle jelöléseket és az egy-két szavas felkiáltásokat.
 */
function dalszovegReszlet(szoveg, darab, rng, cim) {
  const sorok = String(szoveg || '').split(/\r?\n/).map((s) => s.trim());
  const n = Math.max(1, Math.min(4, Math.round(Number(darab) || 2)));
  const cimNorm = normalize(cim);
  const jo = (s) => s && !FEJLEC_SOR.test(s) && s.split(/\s+/).length >= 3 && s.length >= 10;
  const cimmel = (s) => cimNorm.length >= 4 && normalize(s).includes(cimNorm);

  const kezdetek = [];
  const tartalek = [];
  const latott = new Set();
  for (let i = 0; i + n <= sorok.length; i++) {
    const blokk = sorok.slice(i, i + n);
    if (!blokk.every(jo)) continue;
    const kulcs = blokk.map(normalize).join('|');
    if (latott.has(kulcs)) continue;   // az ismétlődő refrént csak egyszer vesszük
    latott.add(kulcs);
    (blokk.some(cimmel) ? tartalek : kezdetek).push(i);
  }
  const valaszthato = kezdetek.length ? kezdetek : tartalek;
  if (!valaszthato.length) return null;
  const i = pick(valaszthato, rng);
  return sorok.slice(i, i + n);
}

function dalszovegOptions(song, songs, rng) {
  const t = titleDistractors(song, songs, rng);
  if (!t) return null;
  // Ha az elterelők más előadótól vannak, az előadót is kiírjuk – különben
  // két azonos című dal között nem lehetne választani.
  const felirat = (d) => (t.source === 'sajat' ? d.title : `${d.title} – ${szereplok(d.artist, songs)[0]}`);
  const helyes = felirat(song);
  const all = shuffle([helyes, ...t.distractors.map(felirat)], rng);
  return { options: all, correctIndex: all.indexOf(helyes), source: t.source };
}

// belépési pont

const KERDES_SZOVEG = {
  year: 'Melyik évben jelent meg ez a dal?',
  yearSav: 'Melyik időszakban jelent meg ez a dal?',
  artist: 'Ki az előadója ennek a dalnak?',
  artistTobbes: 'Ki szerepel ebben a dalban?',
  title: 'Mi a címe ennek a dalnak?',
  dalszoveg: 'Melyik dalból van ez a részlet?',
  idogep: 'Melyik évben jelent meg ez a dal?',
};

/**
 * Egy kérdés előállítása.
 * @param {object} song      a dal
 * @param {Array}  songs     a válogatható dalok (elterelőkhöz)
 * @param {string} type      'year' | 'artist' | 'title' | 'dalszoveg' | 'idogep'
 * @param {number} seed      ugyanaz a seed = ugyanaz a kérdés minden játékosnál
 * @param {{min:number,max:number}} [evAblak]  a szoba évtartománya
 * @param {object} [opciok]  { evMod: 'pontos'|'sav', szoveg, sorok }
 */
function generateQuestion(song, songs, type, seed, evAblak, opciok) {
  const rng = makeRng(seed);
  const o = opciok || {};
  const { lo, hi } = evAblakSzamit(evAblak);
  let res = null;
  let kerdes = KERDES_SZOVEG[type];
  let tipus = type;

  // Filmes dalnál az "előadó" maga a film – erre nem érdemes rákérdezni.
  if (type === 'artist' && song.film) tipus = 'title';

  if (tipus === 'year') {
    if (o.evMod === 'sav') {
      res = periodOptions(song.year, rng, lo, hi);
      kerdes = KERDES_SZOVEG.yearSav;
    } else {
      res = yearOptions(song.year, rng, lo, hi);
    }
  } else if (tipus === 'artist') {
    res = artistOptions(song, songs, rng);
    if (res && res.tobbes) kerdes = KERDES_SZOVEG.artistTobbes;
  } else if (tipus === 'title') {
    res = titleOptions(song, songs, rng);
    kerdes = KERDES_SZOVEG.title;
  } else if (tipus === 'dalszoveg') {
    const reszlet = o.sorok || dalszovegReszlet(o.szoveg, o.darab, rng, song.title);
    if (!reszlet) return null;
    res = dalszovegOptions(song, songs, rng);
    if (res) res.dalszoveg = reszlet;
  } else if (tipus === 'idogep') {
    if (hi - lo < 2) return null;
    return {
      type: 'idogep',
      kerdes,
      songId: song.id,
      videoId: song.videoId,
      options: null,
      correctIndex: null,
      correctAnswer: song.year,
      evMin: lo,
      evMax: hi,
      source: null,
    };
  } else {
    throw new Error('Ismeretlen kerdestipus: ' + type);
  }

  if (!res) return null;

  return {
    type: tipus,
    kerdes,
    songId: song.id,
    videoId: song.videoId,
    options: res.options,
    correctIndex: res.correctIndex,
    source: res.source || null,
    dalszoveg: res.dalszoveg || null,
    // A helyes válasz csak a kiértékeléshez kell – a kliensnek NEM szabad
    // elküldeni, amíg a válaszadási idő le nem járt.
    correctAnswer: res.options[res.correctIndex],
  };
}

/** Véletlen kérdéstípus a szoba beállításai szerint. */
function pickType(enabledTypes, rng) {
  const list = enabledTypes && enabledTypes.length ? enabledTypes : ['year', 'artist', 'title'];
  return pick(list, rng);
}

// Node-ban és böngészőben is használjuk: a Firestore-os játékban a szobavezető
// böngészője állítja elő a kérdéseket, ezért ott globálisként kell elérni.
const KIFELE = {
  generateQuestion, pickType, makeRng, shuffle, normalize, kategoria, szereplok, foEloado,
  dalszovegReszlet, yearOptions, periodOptions, ERV_MIN, ERV_MAX,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = KIFELE;
} else {
  (typeof globalThis !== 'undefined' ? globalThis : this).AstheticKerdesek = KIFELE;
}
