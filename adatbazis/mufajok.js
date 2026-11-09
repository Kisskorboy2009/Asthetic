// Műfajok és kategóriák
//
// A táblázatokban (iTunes-ból gyűjtött) angol műfajnevek vannak, sok
// változatban. Ezeket egy kisebb, magyar listára vonjuk össze; a kategóriát
// (magyar / külföldi / mulatós) a műfajból és a nyelvből számoljuk, így az
// admin oldalon a műfaj átírásával a kategória is változik.

(function () {
'use strict';

const MUFAJOK = [
  'Pop', 'Rock', 'Hip-hop / Rap', 'Dance / Elektronikus', 'R&B / Soul',
  'Alternatív / Indie', 'Mulatós', 'Filmzene', 'Musical', 'Metal',
  'Folk / Country', 'Latin', 'Reggae', 'Jazz / Blues', 'Disco',
  'Gyerekdal', 'Karácsonyi',
];

const ATNEVEZES = {
  'pop': 'Pop', 'vocal pop': 'Pop', 'french pop': 'Pop', 'german pop': 'Pop', 'italo pop': 'Pop',
  'k-pop': 'Pop', 'adult contemporary': 'Pop', 'singer/songwriter': 'Pop', 'christian': 'Pop',
  'vocal': 'Pop', 'classical': 'Pop', 'new wave': 'Pop', 'fitness & workout': 'Pop',
  'rock': 'Rock', 'hard rock': 'Rock', 'pop/rock': 'Rock', 'rock & roll': 'Rock', 'punk': 'Rock',
  'blues rock': 'Rock', 'folk-rock': 'Rock',
  'hip-hop/rap': 'Hip-hop / Rap', 'hip-hop': 'Hip-hop / Rap', 'rap': 'Hip-hop / Rap',
  'pop/rap': 'Hip-hop / Rap', 'alternative rap': 'Hip-hop / Rap',
  'dance': 'Dance / Elektronikus', 'house': 'Dance / Elektronikus', 'electronic': 'Dance / Elektronikus',
  'electronica': 'Dance / Elektronikus', 'electronic/dance': 'Dance / Elektronikus',
  'trance': 'Dance / Elektronikus', 'pop/dance': 'Dance / Elektronikus',
  'r&b/soul': 'R&B / Soul', 'soul': 'R&B / Soul', 'neo-soul': 'R&B / Soul',
  'alternative': 'Alternatív / Indie', 'indie pop': 'Alternatív / Indie', 'indie rock': 'Alternatív / Indie',
  'adult alternative': 'Alternatív / Indie',
  'pop / filmzene': 'Filmzene', 'pop/rock / filmzene': 'Filmzene', 'soundtrack': 'Filmzene',
  'musicals': 'Musical',
  'metal': 'Metal',
  'country': 'Folk / Country', 'folk': 'Folk / Country', 'contemporary folk': 'Folk / Country',
  'comedy/folk rock': 'Folk / Country',
  'latin': 'Latin', 'pop latino': 'Latin', 'latin urban': 'Latin', 'urbano latino': 'Latin',
  'pop in spanish': 'Latin', 'latin rap': 'Latin',
  'reggae': 'Reggae', 'calypso': 'Reggae',
  'jazz': 'Jazz / Blues', 'blues': 'Jazz / Blues', 'contemporary blues': 'Jazz / Blues',
  'disco': 'Disco',
  "children's music": 'Gyerekdal',
  'christmas': 'Karácsonyi', 'christmas: classic': 'Karácsonyi',
};

// Ezekből az iTunes-címkékből semmi nem derül ki a dal stílusáról.
const SEMMITMONDO = new Set(['worldwide', 'europe', 'gujarati', 'african', 'afro-pop', 'afro-beat']);

const normalizal = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Mulatós előadók (a fő előadó neve alapján).
const MULATOS = new Set([
  'notar mary', 'kis grofo', 'sihel ferri henna', 'sihell ferry henna', 'henna', 'dupla kave',
  'bodi guszti es a fekete szemek', 'kaczor feri', 'matyi es a hegedus', 'varga feri', 'baby gabi',
  'baby gabi lanyi lala', 'lovas rozi', 'lovas rozi csak cha cha cha', 'rostas szabika', 'mr rick',
  'patai anna', 'desperado', 'jolly', 'jolly suzy', 'zambo jimmy', 'korda gyorgy',
  'korda gyorgy balazs klari', 'mc hawer es tekkno', '3 2 egyuttes', 'l l junior',
  'notar mary l l junior', 'kis grofo notar mary', 'a jo lacibetyar', 'bunyos pityu', 'lagzi lajcsi',
  'pal s gabor m 7 es eggyuttes',
]);

// Ha egy előadónak egyik dalánál sincs használható műfaj.
const ELOADO_MUFAJ = {
  'krubi': 'Hip-hop / Rap', 'vzs': 'Hip-hop / Rap', 'mikee mykanic': 'Hip-hop / Rap',
  'pogany indulo': 'Hip-hop / Rap', 'k kevin': 'Hip-hop / Rap', 't danny': 'Hip-hop / Rap',
  'bruno x spacc': 'Hip-hop / Rap', 'sisi': 'Hip-hop / Rap', 'beton hofi': 'Hip-hop / Rap',
  'scarcitybp': 'Hip-hop / Rap', 'ketioz': 'Hip-hop / Rap', 'killakikitt': 'Hip-hop / Rap',
  'lil frakk': 'Hip-hop / Rap', 'bongor': 'Hip-hop / Rap', 'nks': 'Hip-hop / Rap', 'vini': 'Hip-hop / Rap',
  'manuel': 'Hip-hop / Rap', 'majka': 'Hip-hop / Rap', 'flo rida': 'Hip-hop / Rap', 'desh': 'Hip-hop / Rap',
  'wellhello': 'Pop', 'valmar': 'Pop', 'azahriah': 'Pop', 'byealex es a slepp': 'Pop', 'ruzsa magdi': 'Pop',
  'sofi': 'Pop', 'kelemen kabatban': 'Pop', 'homonyik sandor': 'Pop', 'exotic': 'Pop', 'united': 'Pop',
  'halott penz': 'Pop', 'the weeknd': 'Pop', 'ariana grande': 'Pop', 'demis roussos': 'Pop',
  'pat boone': 'Pop', 'barry manilow': 'Pop', 'ocho macho': 'Pop', 'nagy bogi': 'Pop', 'bsw': 'Pop',
  'peter sramek': 'Pop', 'kuplung': 'Rock', 'mehringer': 'Pop', 'republic': 'Rock',
  'girlhood': 'Alternatív / Indie', 'carpe diem': 'Dance / Elektronikus', 'balkan fanatik': 'Folk / Country',
  'fenyo ivan made in hungaria': 'Musical', 'guns n roses': 'Rock', 'dolly roll': 'Pop',
  'elso emelet': 'Pop', 'jolly suzy': 'Mulatós',
};

function mufajNev(nyers) {
  const k = String(nyers || '').trim().toLowerCase();
  if (!k || /^\d+$/.test(k) || SEMMITMONDO.has(k)) return null;
  if (MUFAJOK.includes(String(nyers).trim())) return String(nyers).trim();
  return ATNEVEZES[k] || null;
}

/** A dal kategóriája: 'mulatos' | 'magyar' | 'kulfoldi'. */
function kategoria(dal) {
  if (dal.mufaj === 'Mulatós') return 'mulatos';
  return dal.nyelv === 'hu' ? 'magyar' : 'kulfoldi';
}

const KIFELE = { MUFAJOK, mufajNev, kategoria, MULATOS, ELOADO_MUFAJ, normalizal };
if (typeof module !== 'undefined' && module.exports) module.exports = KIFELE;
else (typeof globalThis !== 'undefined' ? globalThis : window).AstheticMufajok = KIFELE;
})();
