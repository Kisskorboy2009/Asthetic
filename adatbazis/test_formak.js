// Végponttól végpontig: csapatverseny, kieséses és villámkör az igazi szerveren.
//   node adatbazis/test_formak.js

const { spawn } = require('child_process');
const path = require('path');

const PORT = 4198;
const BASE = `http://127.0.0.1:${PORT}`;
let hibak = 0;
const ok = (felt, uzenet) => { console.log((felt ? '  OK   ' : '  HIBA ') + uzenet); if (!felt) hibak++; };
const var_ = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (ut, torzs) => { const v = await fetch(BASE + ut, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(torzs) }); return { status: v.status, ...(await v.json()) }; };

function figyel(kod, jatekosId, megall) {
  const f = { most: null };
  fetch(`${BASE}/api/stream?kod=${kod}&jatekos=${jatekosId}`, { signal: megall.signal }).then(async (v) => {
    let p = '';
    for await (const c of v.body.pipeThrough(new TextDecoderStream())) {
      p += c;
      for (let i; (i = p.indexOf('\n\n')) !== -1; p = p.slice(i + 2)) {
        const s = p.slice(0, i).split('\n').find((l) => l.startsWith('data: '));
        if (s) f.most = JSON.parse(s.slice(6));
      }
    }
  }).catch(() => {});
  return f;
}
async function var_ra(felt, maxMs = 6000) { for (let t = 0; t < maxMs; t += 40) { if (felt()) return true; await var_(40); } return false; }

async function szoba(beallitas, nevek, megall) {
  const h = await post('/api/szoba/letrehoz', { nev: 'Vezető', beallitas: { tipusok: ['title', 'artist'], ...beallitas } });
  const tobbi = [];
  for (const nev of nevek) tobbi.push((await post('/api/szoba/csatlakoz', { kod: h.kod, nev })).jatekosId);
  const f = figyel(h.kod, h.jatekosId, megall);
  await var_ra(() => f.most && f.most.jatekosok.length === nevek.length + 1);
  return { kod: h.kod, host: h.jatekosId, tobbi, f };
}

(async () => {
  const szerver = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), String(PORT)], { cwd: path.join(__dirname, '..'), stdio: 'ignore' });
  const megall = new AbortController();
  try {
    for (let i = 0; i < 100; i++) { if (await fetch(BASE + '/api/szobak').then(() => true, () => false)) break; await var_(100); }

    console.log('Csapatverseny');
    let s = await szoba({ forma: 'csapat', csapatDb: 2, korokSzama: 1, valaszIdoMp: 5 }, ['B', 'C', 'D'], megall);
    const letszam = () => [0, 1].map((i) => s.f.most.jatekosok.filter((j) => j.csapat === i).length).join('-');
    ok(letszam() === '2-2' && s.f.most.csapatok.length === 2, 'belépéskor egyenletesen oszlanak el');
    const b = () => s.f.most.jatekosok.find((j) => j.id === s.tobbi[0]);
    const masik = 1 - b().csapat;
    await post('/api/csapat', { kod: s.kod, jatekosId: s.tobbi[0], csapat: masik });
    ok(await var_ra(() => b().csapat === masik), 'a játékos átülhet a másik csapatba');
    const tiltott = await post('/api/csapatkever', { kod: s.kod, jatekosId: s.tobbi[0] });
    ok(tiltott.status === 403, 'keverni csak a szobavezető tud');
    await post('/api/csapatkever', { kod: s.kod, jatekosId: s.host });
    ok(await var_ra(() => letszam() === '2-2'), 'keverés után újra egyenletes');
    await post('/api/indit', { kod: s.kod, jatekosId: s.host });
    await var_ra(() => s.f.most.allapot === 'kerdes');
    for (const [i, id] of [s.host, ...s.tobbi].entries()) await post('/api/valasz', { kod: s.kod, jatekosId: id, valasz: i });
    ok(await var_ra(() => s.f.most.allapot === 'eredmeny'), 'ha mindenki válaszolt, vége a körnek');
    const pontok = s.f.most.csapatok.map((c) => c.pont);
    ok(pontok.filter((p) => p > 0).length === 1, `az eltaláló csapata kapott pontot (${pontok.join(', ')})`);
    await post('/api/kovetkezo', { kod: s.kod, jatekosId: s.host });
    ok(await var_ra(() => s.f.most.allapot === 'vege') && s.f.most.vegeredmeny.every((r) => Number.isInteger(r.csapat)), 'a végeredmény csapatokkal érkezik');

    console.log('Kieséses');
    s = await szoba({ forma: 'kieseses', eletek: 1, korokSzama: 20, valaszIdoMp: 5 }, ['B', 'C'], megall);
    await post('/api/indit', { kod: s.kod, jatekosId: s.host });
    let vegig = false;
    let kiesettValaszolt = false;
    for (let kor = 0; kor < 20 && !vegig; kor++) {
      if (!(await var_ra(() => s.f.most.allapot === 'kerdes'))) break;
      const bent = s.f.most.jatekosok.filter((j) => !j.kiesett);
      const kiesett = s.f.most.jatekosok.find((j) => j.kiesett);
      if (kiesett && (await post('/api/valasz', { kod: s.kod, jatekosId: kiesett.id, valasz: 0 })).status === 200) kiesettValaszolt = true;
      for (const [i, j] of bent.entries()) await post('/api/valasz', { kod: s.kod, jatekosId: j.id, valasz: (i + kor) % 4 });
      await var_ra(() => s.f.most.allapot === 'eredmeny');
      await post('/api/kovetkezo', { kod: s.kod, jatekosId: s.host });
      await var_ra(() => s.f.most.allapot !== 'eredmeny');
      vegig = s.f.most.allapot === 'vege';
    }
    ok(vegig, 'addig megy, amíg egy játékos marad');
    ok(!kiesettValaszolt, 'a kiesett már nem válaszolhat');
    ok(s.f.most.vegeredmeny.filter((r) => !r.kiesett).length === 1 && !s.f.most.vegeredmeny[0].kiesett, 'az első helyen a talpon maradt áll');

    console.log('Villámkör');
    s = await szoba({ jatekmod: 'villam', reszletMp: 1, korokSzama: 1, valaszIdoMp: 6 }, ['B'], megall);
    await post('/api/indit', { kod: s.kod, jatekosId: s.host });
    ok(await var_ra(() => s.f.most.allapot === 'kerdes') && s.f.most.kerdes.valaszok.length === 4, 'elindul, négy válasszal');
  } catch (e) { hibak++; console.log('  KIVÉTEL ' + e.stack); } finally { megall.abort(); szerver.kill(); }
  console.log(hibak ? `\n${hibak} HIBA` : '\nMINDEN TESZT ATMENT.');
  process.exit(hibak ? 1 : 0);
})();
