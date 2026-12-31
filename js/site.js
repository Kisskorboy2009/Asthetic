// Közös felületi viselkedések

'use strict';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* Színtémák
   A kezdeti témát már a fejlécbe ágyazott kis szkript beállítja, hogy ne
   villanjon fel a rossz szín. Itt a választó ablak és a mentés van. A témák
   kinézete a css/temak.css-ben. */

const TEMA_KULCS = 'asthetic-tema';
const THEME_KEY = 'asthetic-theme';

const TEMAK = [
  { id: 'papir', nev: 'Papír', le: 'Meleg papír, tusfekete, terrakotta', mod: 'light', bg: '#F7F5F1', ink: '#23272C', f: 'Jost', w: 600, q: ['#C0392B', '#1E6FA8', '#9A6407', '#2E7D52'] },
  { id: 'ejfel', nev: 'Éjfél', le: 'Nyugodt sötét, éjszakai játékhoz', mod: 'dark', bg: 'radial-gradient(120% 90% at 50% 0,#2a221d,#15171B 70%)', ink: '#EDEAE4', f: 'Jost', w: 600, q: ['#C0392B', '#1E6FA8', '#9A6407', '#2E7D52'] },
  { id: 'neon', nev: 'Neon', le: 'Szintipop éjszaka, fénycsövek', mod: 'dark', bg: 'linear-gradient(170deg,#2a0f55,#0B0618 65%),#0B0618', ink: '#FF7AC6', f: 'Audiowide', w: 400, glow: '0 0 8px #FF2E9A', q: ['#DB1257', '#2A63F0', '#AF5D00', '#008064'] },
  { id: 'bakelit', nev: 'Bakelit', le: 'Lemezbolt, meleg barnák', mod: 'dark', bg: 'repeating-radial-gradient(circle at 110% -10%,#2b2018 0 2px,#17110D 2px 5px)', ink: '#F5E8D6', f: 'DM Serif Display', w: 400, q: ['#C8442F', '#2D6E93', '#966512', '#457E42'] },
  { id: 'lagzi', nev: 'Lagzi', le: 'Népi hímzés, piros és zöld', mod: 'light', bg: 'radial-gradient(circle at 14px 14px,rgba(200,16,46,.22) 0 3px,transparent 3.5px) 0 0/28px 28px,#FBF5EA', ink: '#C8102E', f: 'Yeseva One', w: 400, q: ['#C8102E', '#1D5BA3', '#A06200', '#2E7D32'] },
  { id: 'kazetta', nev: 'Kazetta', le: 'Retró csíkok, kemény árnyék', mod: 'light', bg: 'linear-gradient(162deg,#F6EBD8 0 58%,#F3A712 58% 66%,#E4572E 66% 74%,#14837A 74% 82%,#6A4C93 82% 90%,#F6EBD8 90%)', ink: '#2B2118', f: 'Bungee', w: 400, r: '2px', q: ['#CC4219', '#127A72', '#9C6300', '#6A4C93'] },
  { id: 'pixel', nev: 'Pixel', le: 'Régi kézi konzol, zöld kijelző', mod: 'dark', bg: 'repeating-linear-gradient(0deg,rgba(0,0,0,.2) 0 2px,transparent 2px 4px),#0F380F', ink: '#C4E05A', f: 'Press Start 2P', w: 400, fs: '11px', r: '0', q: ['#B23A2B', '#2D5BA6', '#9C6B00', '#2F7A33'] },
  { id: 'fagyi', nev: 'Fagyi', le: 'Pasztell cukrászda, kerek formák', mod: 'light', bg: 'linear-gradient(135deg,#FFE1EC,#E3F7EF 55%,#EFE6FF)', ink: '#3B2A4A', f: 'Fredoka', w: 700, r: '50%', q: ['#D42E5C', '#2F6CD2', '#A65F00', '#117D5C'] },
  { id: 'diszko', nev: 'Diszkó', le: 'Tükörgömb, mélylila éj, arany fény', mod: 'dark', bg: 'conic-gradient(from 140deg at 60% -20%,#211131 0 12deg,#5b3a12 13deg 24deg,#211131 25deg 38deg,#5a1f4c 39deg 52deg,#211131 53deg 66deg,#22366b 67deg 78deg,#211131 79deg)', ink: '#FFD36B', f: 'Righteous', w: 400, r: '50%', q: ['#CF2478', '#2966D2', '#A85500', '#0C7F62'] },
  { id: 'tenger', nev: 'Tenger', le: 'Nyári part, korall és hullámok', mod: 'light', bg: 'radial-gradient(circle at 86% 24%,#FFD27A 0 15px,transparent 16px),linear-gradient(176deg,#EAF6F8 0 54%,#A9DBE4 55% 74%,#6FBFCE 75%)', ink: '#0C2F3C', f: 'Baloo 2', w: 700, r: '50% 50% 50% 8px', q: ['#C4452E', '#0F6BA3', '#966009', '#127660'] },
  { id: 'urhajo', nev: 'Űrhajó', le: 'Vezérlőpult a csillagok között', mod: 'dark', bg: 'radial-gradient(circle at 100% 0,#24407E 0 30px,#5CC8FF 31px 32px,transparent 33px),radial-gradient(circle at 30% 60%,#fff 0 1px,transparent 1.5px),radial-gradient(circle at 60% 40%,#fff 0 1px,transparent 1.5px),#070B18', ink: '#8BD9FF', f: 'Chakra Petch', w: 700, r: '4px', q: ['#CC374F', '#2F67D8', '#9E5F00', '#257C4F'] },
  { id: 'ujsag', nev: 'Újság', le: 'Reggeli lap, fekete betű, piros szalagcím', mod: 'light', bg: 'linear-gradient(#161513,#161513) 10px 34px/calc(100% - 20px) 1px no-repeat,linear-gradient(#161513,#161513) 10px 37px/calc(100% - 20px) 1px no-repeat,#F4F1E8', ink: '#161513', f: 'Playfair Display', w: 800, r: '0', q: ['#A8141E', '#1F4272', '#7A5610', '#2F5D3A'] },
  { id: 'kepregeny', nev: 'Képregény', le: 'Pöttyös nyomat, vastag kontúr', mod: 'light', bg: 'radial-gradient(circle,rgba(228,120,20,.45) 0 2.4px,transparent 2.8px) 0 0/11px 11px,#FFE36B', ink: '#D4152A', f: 'Bangers', w: 400, r: '4px', q: ['#D4152A', '#155FCB', '#A35200', '#117438'] },
  { id: 'karacsony', nev: 'Karácsony', le: 'Fenyőzöld, arany díszek, hóesés', mod: 'dark', bg: 'radial-gradient(circle at 20% 70%,#fff 0 1.500px,transparent 2px),radial-gradient(circle at 55% 45%,#fff 0 2px,transparent 2.500px),radial-gradient(circle at 85% 65%,#fff 0 1.500px,transparent 2px),linear-gradient(#0E2A1E,#1F4834)', ink: '#F2C14E', f: 'Lobster', w: 400, r: '50%', q: ['#C62B36', '#1D6A9A', '#98600A', '#2A7B45'] },
];
const TEMA_BETU = {
  neon: 'Audiowide', bakelit: 'DM+Serif+Display', lagzi: 'Yeseva+One',
  kazetta: 'Bungee', pixel: 'Press+Start+2P', fagyi: 'Fredoka:wght@400;500;600;700',
  diszko: 'Righteous', tenger: 'Baloo+2:wght@500;600;700;800', urhajo: 'Chakra+Petch:wght@500;600;700',
  ujsag: 'Playfair+Display:ital,wght@0,600;0,800;1,600;1,800', kepregeny: 'Bangers', karacsony: 'Lobster',
};

// Aki nem választott témát, az az adminok alapértelmezett vagy szezonális
// témáját kapja (admin.html → Játék). Külön kulcsban van, hogy a saját
// választással ne keveredjen; a fejléc szkriptje is innen olvassa.
const TEMA_ALAP_KULCS = 'asthetic-tema-alap';
const temaBeallitas = () => (window.AstheticJatek ? window.AstheticJatek.most.temak : { rejtett: [] });
/** A választható témák; az éppen használt akkor is, ha közben kikapcsolták. */
const valaszthatoTemak = () => TEMAK.filter((t) => !temaBeallitas().rejtett.includes(t.id) || t.id === temaTarolt());

/** Az előnézetekhez a témák betűtípusai – csak a nevek betűi, így pár kilobájt. */
function elonezetBetuk() {
  if (document.querySelector('link[data-tema-elonezet]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.dataset.temaElonezet = '1';
  const csaladok = [...new Set(TEMAK.filter((t) => TEMA_BETU[t.id]).map((t) => `family=${t.f.replace(/ /g, '+')}${t.w === 400 ? '' : `:wght@${t.w}`}`))];
  l.href = `https://fonts.googleapis.com/css2?${csaladok.join('&')}&display=swap&text=${encodeURIComponent([...new Set(TEMAK.map((t) => t.nev).join(''))].join(''))}`;
  document.head.appendChild(l);
}

function temaKartya(t, aktiv, leiras) {
  return `
    <button class="tema-kartya${aktiv === t.id ? ' is-aktiv' : ''}" type="button" data-tema="${t.id}" aria-pressed="${aktiv === t.id}"
      style="--m-bg:${t.bg};--m-ink:${t.ink};--m-f:'${t.f}',system-ui,sans-serif;--m-w:${t.w};--m-r:${t.r || '6px'};${t.glow ? `--m-glow:${t.glow};` : ''}">
      <span class="tema-kartya__minta" aria-hidden="true"><b style="${t.fs ? `font-size:${t.fs}` : ''}">${t.nev}</b>${t.q.map((c) => `<i style="--m-c:${c}"></i>`).join('')}</span>
      <span class="tema-kartya__nev">${t.nev}</span>
      ${leiras ? `<span class="tema-kartya__le">${t.le}</span>` : ''}
    </button>`;
}

function temaTarolt() {
  try { return localStorage.getItem(TEMA_KULCS); } catch { return null; }
}

function betuBetolt(id) {
  const csalad = TEMA_BETU[id];
  if (!csalad || document.querySelector(`link[data-tema-betu="${id}"]`)) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?family=${csalad}&display=swap`;
  l.dataset.temaBetu = id;
  document.head.appendChild(l);
}

function metaSzin() {
  requestAnimationFrame(() => {
    const szin = getComputedStyle(document.body).backgroundColor;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', szin));
  });
}

function temaAlkalmaz(id) {
  const t = TEMAK.find((x) => x.id === id);
  try {
    if (t) {
      localStorage.setItem(TEMA_KULCS, t.id);
      localStorage.setItem(THEME_KEY, t.mod);
    } else {
      localStorage.removeItem(TEMA_KULCS);
      localStorage.removeItem(THEME_KEY);
    }
  } catch { /* privát mód */ }
  temaKiir(t || alapTema());
}

const alapTema = () => TEMAK.find((x) => window.AstheticJatek && x.id === window.AstheticJatek.alapTema());

/** Az admin által beállított alap vagy szezonális téma, ha nincs saját választás. */
function alapTemaFrissit() {
  const t = alapTema();
  try { if (t) localStorage.setItem(TEMA_ALAP_KULCS, t.id); else localStorage.removeItem(TEMA_ALAP_KULCS); } catch { /* privát mód */ }
  if (!temaTarolt() && (document.documentElement.getAttribute('data-tema') || '') !== (t ? t.id : '')) {
    let regi = null;
    try { regi = localStorage.getItem(THEME_KEY); } catch { /* privát mód */ }
    if (!regi) temaKiir(t);
  }
}

function temaKiir(t) {
  const d = document.documentElement;
  if (t) {
    d.setAttribute('data-tema', t.id);
    d.setAttribute('data-theme', t.mod);
    betuBetolt(t.id);
  } else {
    d.removeAttribute('data-tema');
    d.removeAttribute('data-theme');
  }
  metaSzin();
}

function temaAblak() {
  const regi = document.getElementById('temaAblak');
  if (regi) { regi.remove(); return; }

  elonezetBetuk();
  const aktiv = temaTarolt();
  const ablak = document.createElement('div');
  ablak.className = 'tema-ablak';
  ablak.id = 'temaAblak';
  ablak.innerHTML = `
    <div class="tema-ablak__panel" role="dialog" aria-modal="true" aria-labelledby="temaCim">
      <div class="tema-ablak__fej">
        <h2 class="tema-ablak__cim" id="temaCim">Válassz témát</h2>
        <button class="tema-ablak__zar" type="button" aria-label="Bezárás">×</button>
      </div>
      <p class="tema-ablak__le">A téma az egész játékot átszínezi – a weboldalon és az alkalmazásban is. Ezen a készüléken megjegyezzük.</p>
      <div class="tema-racs">
        ${valaszthatoTemak().map((t) => temaKartya(t, aktiv, true)).join('')}
      </div>
      <div class="tema-auto">
        <span>${alapTema() ? `Az oldal ajánlott témája: ${alapTema().nev}` : 'Világos vagy sötét a készülék beállítása szerint'}</span>
        <button type="button" data-tema="" class="${aktiv ? '' : 'is-aktiv'}">Automatikus</button>
      </div>
    </div>`;
  document.body.appendChild(ablak);
  requestAnimationFrame(() => ablak.classList.add('is-be'));

  const zar = () => {
    ablak.classList.remove('is-be');
    setTimeout(() => ablak.remove(), 250);
    document.removeEventListener('keydown', esc);
  };
  const esc = (e) => { if (e.key === 'Escape') zar(); };
  document.addEventListener('keydown', esc);
  ablak.addEventListener('click', (e) => { if (e.target === ablak) zar(); });
  ablak.querySelector('.tema-ablak__zar').addEventListener('click', zar);
  ablak.querySelectorAll('[data-tema]').forEach((g) => g.addEventListener('click', () => {
    temaAlkalmaz(g.dataset.tema);
    ablak.querySelectorAll('[data-tema]').forEach((x) => {
      const be = x.dataset.tema === g.dataset.tema;
      x.classList.toggle('is-aktiv', be);
      if (x.classList.contains('tema-kartya')) x.setAttribute('aria-pressed', String(be));
    });
  }));
  const elso = ablak.querySelector('.tema-kartya.is-aktiv') || ablak.querySelector('.tema-kartya');
  if (elso) elso.focus({ preventScroll: true });
}

window.AstheticTema = { nyit: temaAblak, alkalmaz: temaAlkalmaz, TEMAK };

// Témabemutató a kezdőlapon: ugyanazok a kártyák, egy koppintással váltanak.
function temaBemutato() {
  const hely = document.getElementById('temaBemutato');
  if (!hely) return;
  const aktiv = temaTarolt();
  hely.innerHTML = valaszthatoTemak().map((t) => temaKartya(t, aktiv)).join('');
  hely.querySelectorAll('[data-tema]').forEach((g) => g.addEventListener('click', () => {
    const uj = temaTarolt() === g.dataset.tema ? '' : g.dataset.tema;
    temaAlkalmaz(uj);
    hely.querySelectorAll('[data-tema]').forEach((x) => {
      x.classList.toggle('is-aktiv', x.dataset.tema === uj);
      x.setAttribute('aria-pressed', String(x.dataset.tema === uj));
    });
  }));
  elonezetBetuk();
}
temaBemutato();
if (window.AstheticJatek) window.AstheticJatek.figyel(() => { alapTemaFrissit(); temaBemutato(); });
alapTemaFrissit();

const themeToggle = document.getElementById('themeToggle');
if (themeToggle) themeToggle.addEventListener('click', temaAblak);
if (temaTarolt()) metaSzin();

// Évszám a láblécben

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// Fejléc + görgetésjelző

const header = document.getElementById('siteHeader');
const progress = document.getElementById('progress');

function onScroll() {
  const y = window.scrollY;
  if (header) header.classList.toggle('is-stuck', y > 8);
  if (progress) {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
  }
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// Mobilmenü

const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');

if (navToggle && navLinks) {
  navToggle.addEventListener('click', () => {
    const open = navLinks.classList.toggle('is-open');
    navToggle.setAttribute('aria-expanded', String(open));
  });
  navLinks.addEventListener('click', (e) => {
    if (e.target.tagName === 'A') {
      navLinks.classList.remove('is-open');
      navToggle.setAttribute('aria-expanded', 'false');
    }
  });
}

// Címsor szavakra bontása

document.querySelectorAll('[data-split]').forEach((el) => {
  if (reduceMotion) return;
  const words = el.textContent.trim().split(/\s+/);
  // Ettől a szótól kezdve kiemelt színt kap a szöveg (a data-em-from adja meg).
  const emphasisFrom = el.dataset.emFrom !== undefined ? Number(el.dataset.emFrom) : -1;

  el.textContent = '';
  words.forEach((word, i) => {
    const outer = document.createElement('span');
    outer.className = 'word';
    outer.style.setProperty('--w', i);

    const inner = document.createElement('span');
    inner.textContent = word;
    if (emphasisFrom >= 0 && i >= emphasisFrom) inner.style.color = 'var(--accent)';

    outer.appendChild(inner);
    el.appendChild(outer);
    if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
  });
});

// Görgetéses megjelenés

const revealables = document.querySelectorAll('.reveal');

if (reduceMotion || !('IntersectionObserver' in window)) {
  revealables.forEach((el) => el.classList.add('is-in'));
} else {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.05 });

  revealables.forEach((el) => observer.observe(el));

  // Biztonsági háló: ha a megfigyelő valamiért nem szólal meg (pl. a lap nem
  // rajzolódik, mert háttérben van), a képernyőn lévő tartalmat így is megmutatjuk.
  setTimeout(() => {
    revealables.forEach((el) => {
      if (el.classList.contains('is-in')) return;
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight && rect.bottom > 0) {
        el.classList.add('is-in');
        observer.unobserve(el);
      }
    });
  }, 2500);
}

// Gombhullám

document.addEventListener('pointerdown', (e) => {
  const btn = e.target.closest('.btn, .status__pill');
  if (!btn || reduceMotion) return;
  const rect = btn.getBoundingClientRect();
  const ripple = document.createElement('span');
  ripple.className = 'ripple';
  const size = Math.max(rect.width, rect.height) * 2.4;
  ripple.style.width = ripple.style.height = `${size}px`;
  ripple.style.left = `${e.clientX - rect.left}px`;
  ripple.style.top = `${e.clientY - rect.top}px`;
  btn.appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
});

// Harmonika (GYIK és szabályok)

function setupAccordion(root) {
  const buttons = root.querySelectorAll('[aria-controls]');

  buttons.forEach((button) => {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    const item = button.closest('.faq__item, .rule');
    if (!panel || !item) return;

    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', String(!open));
      item.classList.toggle('is-open', !open);
    });
  });
}

document.querySelectorAll('[data-accordion]').forEach(setupAccordion);

// Ha az URL egy szabálypontra mutat (pl. #rablas), nyissuk is ki
function openFromHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  if (!id) return;
  const target = document.getElementById(id);
  if (!target) return;
  const button = target.querySelector('[aria-controls]');
  if (button && button.getAttribute('aria-expanded') === 'false') {
    button.click();
    setTimeout(() => target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }), 60);
  }
}
window.addEventListener('hashchange', openFromHash);
openFromHash();

/* Egyszeri adatkezelési tájékoztatás
   A játék maga nem használ sütiket és nem követ. A YouTube viszont
   a lejátszás pillanatában adatot tárol, ezért erről egyszer szólunk. */

const NOTICE_KEY = 'asthetic-notice-v1';

function readNoticeFlag() {
  try { return localStorage.getItem(NOTICE_KEY); } catch { return 'skip'; }
}

if (!readNoticeFlag()) {
  const bar = document.createElement('div');
  bar.className = 'notice';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Adatkezelési tájékoztatás');
  bar.innerHTML = `
    <p>Ez az oldal nem használ követő sütiket. A dalok viszont a YouTube-ról szólnak,
       ezért a lejátszás indításakor a YouTube adatokat tárolhat a böngésződben.
       <a href="adatvedelem.html">Részletek</a></p>
    <button class="btn btn--sm" type="button">Rendben</button>`;
  document.body.appendChild(bar);

  requestAnimationFrame(() => bar.classList.add('is-in'));

  bar.querySelector('button').addEventListener('click', () => {
    try { localStorage.setItem(NOTICE_KEY, '1'); } catch { /* privát mód – nem gond */ }
    bar.classList.remove('is-in');
    bar.addEventListener('transitionend', () => bar.remove(), { once: true });
  });
}

/* Az Android alkalmazás legfrissebb kiadása
   A letöltés oldal és a kezdőlap app-sávja a GitHubon lévő legfrissebb
   kiadásból mutatja a verziót, a méretet és a változásokat. A letöltés gombja
   ettől függetlenül is működik: a "latest/download" cím mindig a legújabbra mutat. */

const appMezok = document.querySelectorAll('[data-app-verzio], [data-app-meta], [data-app-valtozasok], [data-app-datum], [data-app-meret]');

if (appMezok.length) {
  fetch('https://api.github.com/repos/Kisskorboy2009/Asthetic/releases/latest', {
    headers: { Accept: 'application/vnd.github+json' },
  })
    .then((v) => (v.ok ? v.json() : null))
    .then((kiadas) => {
      const valtozasLista = document.querySelector('[data-app-valtozasok]');
      if (!kiadas) {
        if (valtozasLista) valtozasLista.innerHTML = '<li>Az első kiadás hamarosan érkezik.</li>';
        return;
      }
      const apk = (kiadas.assets || []).find((a) => a.name === 'asthetic.apk');
      const verzio = String(kiadas.tag_name || '').replace(/^v/, '');
      const mb = apk ? (apk.size / 1048576).toFixed(1).replace('.', ',') + ' MB' : null;
      const datum = kiadas.published_at
        ? new Date(kiadas.published_at).toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' })
        : null;

      const ir = (sel, szoveg) => document.querySelectorAll(sel).forEach((el) => { if (szoveg) el.textContent = szoveg; });
      ir('[data-app-verzio]', verzio);
      ir('[data-app-meret]', mb);
      ir('[data-app-datum]', datum);
      ir('[data-app-meta]', `Verzió ${verzio}${mb ? ' · ' + mb : ''} · Android 6.0 vagy újabb · ingyenes`);

      if (valtozasLista) {
        const sorok = String(kiadas.body || '')
          .split('\n')
          .map((s) => s.replace(/^\s*[-*]\s*/, '').trim())
          .filter(Boolean)
          .slice(0, 6);
        valtozasLista.textContent = '';
        (sorok.length ? sorok : ['Kisebb javítások']).forEach((sor) => {
          const li = document.createElement('li');
          li.textContent = sor;
          valtozasLista.appendChild(li);
        });
      }
    })
    .catch(() => {
      const valtozasLista = document.querySelector('[data-app-valtozasok]');
      if (valtozasLista) valtozasLista.innerHTML = '<li>A változások listája most nem érhető el.</li>';
    });
}

// Kártyák fénykövetése

if (!reduceMotion) {
  document.querySelectorAll('.mode').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${((e.clientX - rect.left) / rect.width) * 100}%`);
      card.style.setProperty('--my', `${((e.clientY - rect.top) / rect.height) * 100}%`);
    });
  });
}

// Bemutató videó a kezdőlapon: kattintásig semmi nem töltődik be a YouTube-ról.
document.getElementById('promoIndit')?.addEventListener('click', (e) => {
  if (e.ctrlKey || e.metaKey || e.shiftKey) return; // új lapon megnyitás marad
  e.preventDefault();
  const keret = document.createElement('iframe');
  keret.className = 'promo__video';
  keret.src = 'https://www.youtube-nocookie.com/embed/lZOFio0nIMY?autoplay=1&rel=0&playsinline=1&hl=hu';
  keret.title = 'Az Asthetic Game bemutató videója';
  keret.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  keret.referrerPolicy = 'strict-origin-when-cross-origin';
  keret.allowFullscreen = true;
  e.currentTarget.parentElement.replaceChildren(keret);
  keret.focus();
});
