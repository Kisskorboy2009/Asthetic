// Valódi játékképernyők felvétele kitalált játékosokkal → promo/kepek/*.png
const { indit } = require('./chrome.js'); const { spawn } = require('child_process'); const fs = require('fs'); const path = require('path');
const KI = path.join(__dirname, 'kepek'); fs.mkdirSync(KI, { recursive: true });
const PORT = 4197, B = `http://localhost:${PORT}/`;
const csak = process.argv.slice(2);
const FEL = ['kviz','szoveg','ido','villam','csapat','kieses','bingo','napi','temak']; const kell = (n) => true;
const ALAP = `
window.NEVEK=['Lili','Anna','Bence','Csilla','Dani','Eszter','Feri','Gergő','Hanna','Marci'];
window.jat=(n,extra=()=>({}))=>NEVEK.slice(0,n).map((nev,i)=>({id:'p'+i,nev,pont:0,host:i===0,nezo:false,csapat:null,eletek:null,kiesett:null,...extra(i)}));
window.all=(o)=>{const b=Motor.tisztitBeallitas({korokSzama:10,valaszIdoMp:20,...(o.b||{})});elozoAllapotNev=null;elozoKor=null;elozoTartalom=null;elozoValaszNyitva=null;elozoEredmeny=null;autoIdozito=null;
 allapot={kod:'BOCI',allapot:'lobby',kor:3,korokSzama:b.korokSzama,beallitas:b,host:true,nezo:false,jatekosId:'p0',csapatok:null,valaszoltakSzama:0,sajatValasz:null,...o};delete allapot.b;kirajzol();};
window.kerd=(k)=>({tipus:'year',mod:'klasszikus',csakSzinek:false,szoveg:'',valaszok:null,dalszoveg:null,evMin:null,evMax:null,valaszNyitva:true,hallgatasHatraMs:0,hatralevoMs:14600,videoId:null,kezdesMp:45,...k});
window.tema=async(t)=>{AstheticTema.alkalmaz(t);await new Promise(r=>setTimeout(r,250));await document.fonts.ready;await new Promise(r=>setTimeout(r,250));};
window.eredm=(k,sorok)=>({mod:'klasszikus',tipus:'title',dalszoveg:null,helyesIndex:0,valaszok:[],szoveg:'',dal:{id:1,eloado:'magyar népdal',cim:'Boci, boci tarka',ev:null,videoId:null,mufaj:'Népdal',nyelv:'hu'},utolsoKor:false,korEredmeny:sorok,...k});
`;
const STILUS = `const s=document.createElement('style');s.textContent='*{animation-duration:.001s!important;animation-delay:0s!important;transition:none!important;caret-color:transparent!important}::-webkit-scrollbar{display:none}body>canvas,.fxkonfetti,.kkonfetti{display:none!important}';document.head.append(s);window.FX&&(FX.hang=()=>{},FX.konfetti=()=>{},FX.porget=(el,a,b)=>{el.textContent=b});`;
(async () => {
  const sz = spawn('node', ['server.js', String(PORT)], { cwd: path.join(__dirname, '..'), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) { try { await fetch(B); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const c = await indit();
  const uj = async (ut, tema, dpr = 3) => {
    const l = await c.lap(null, { w: 390, h: 812, dpr, mobil: true });
    await l.k('Network.enable'); await l.k('Network.setBlockedURLs', { urls: ['*youtube*', '*ytimg*', '*firestore.googleapis*', '*identitytoolkit*'] });
    await l.k('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('asthetic-nev','Lili');localStorage.setItem('asthetic-notice-v1','1');localStorage.setItem('asthetic-tema','${tema}');}catch{}` });
    await l.nyit(B + ut); await new Promise((r) => setTimeout(r, 700)); await l.js(STILUS + 'await document.fonts.ready;');
    l.ment = async (n) => { if (!kell(n)) return; await l.js('window.scrollTo({top:window.GORG||0,behavior:"instant"});await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))'); await l.kep(path.join(KI, n + '.png')); };
    return l;
  };
  const kviz = async (tema, dpr) => { const l = await uj('kahoot.html', tema, dpr); await l.js(ALAP + `window.idez=1;await tema('${tema}')`); return l; };
  const feladat = {
    async kviz() {
      const l = await kviz('neon');
      for (const n of [1, 2, 4, 6, 8, 10]) { await l.js(`window.GORG=215;all({jatekosok:jat(${n})});qrKirajzol('https://asthetic.hu/');await new Promise(r=>setTimeout(r,250))`); await l.ment('kv-lobby' + n); }
      const q = `jatekosok:jat(8,i=>({pont:[2140,1980,1890,1650,1400,1220,900,610][i]})),kerdes:kerd({szoveg:'Melyik évben jelent meg?',valaszok:['1979','1984','1991','1987']})`;
      await l.js(`window.GORG=0;all({allapot:'kerdes',${q},valaszoltakSzama:2});clearInterval(visszaszamlaloId)`); await l.ment('kv-kerdes');
      await l.js(`all({allapot:'kerdes',${q},valaszoltakSzama:5,sajatValasz:1});clearInterval(visszaszamlaloId)`); await l.ment('kv-valasz');
      const pont = [3010, 2790, 1890, 2400, 1400, 1950, 900, 610], sz_ = [870, 810, 0, 750, 0, 730, 0, 0], v = [1, 1, 3, 1, 0, 1, 2, 3];
      await l.js(`all({allapot:'eredmeny',jatekosok:jat(8,i=>({pont:${JSON.stringify(pont)}[i]})).sort((a,b)=>b.pont-a.pont),eredmeny:eredm({tipus:'year',valaszok:['1979','1984','1991','1987'],helyesIndex:1,dal:{id:2,eloado:'Dolly Roll',cim:'Gina',ev:1984,videoId:null,mufaj:'Pop',nyelv:'hu'}},NEVEK.slice(0,8).map((nev,i)=>({id:'p'+i,nev,valaszolt:true,valasz:${JSON.stringify(v)}[i],jo:${JSON.stringify(v)}[i]===1,szerzett:${JSON.stringify(sz_)}[i],osszpont:${JSON.stringify(pont)}[i],sorozat:i===0?4:1,bonusz:i===0?150:0,sorrend:i+1})))});`); await new Promise(r=>setTimeout(r,1300));await l.ment('kv-eredmeny');
      await l.js(`all({allapot:'vege',kor:10,jatekosok:jat(8),vegeredmeny:jat(8,i=>({pont:[9120,8740,7980,7100,6420,5900,4800,3910][i],joDb:[9,8,8,7,6,6,5,4][i],legSorozat:[6,5,4,3,3,2,2,1][i],atlagMs:[2100,1900,2600,3000,3300,2900,4100,4400][i]}))});`); await l.ment('kv-vege');
    },
    async szoveg() {
      const l = await kviz('kepregeny');
      const v = `['Süss fel, nap','Kis kece lányom','Boci, boci tarka','Tavaszi szél vizet áraszt']`;
      const k = `kerdes:kerd({mod:'dalszoveg',tipus:'dalszoveg',szoveg:'Melyik dalból van ez a részlet?',dalszoveg:['Oda megyünk lakni,','ahol tejet kapni.'],valaszok:${v}})`;
      await l.js(`all({allapot:'kerdes',b:{jatekmod:'dalszoveg'},jatekosok:jat(6),${k},valaszoltakSzama:3});clearInterval(visszaszamlaloId)`); await l.ment('sz-kerdes');
      await l.js(`all({allapot:'kerdes',b:{jatekmod:'dalszoveg'},jatekosok:jat(6),${k},valaszoltakSzama:4,sajatValasz:2});clearInterval(visszaszamlaloId)`); await l.ment('sz-valasz');
    },
    async ido() {
      const l = await kviz('urhajo');
      await l.js(`all({allapot:'kerdes',b:{jatekmod:'idogep'},jatekosok:jat(6),kerdes:kerd({mod:'idogep',tipus:'idogep',szoveg:'Melyik évben jelent meg?',evMin:1913,evMax:2026}),valaszoltakSzama:2});clearInterval(visszaszamlaloId)`);
      for (const ev of [...Array.from({ length: 25 }, (_, i) => 1913 + i * 3), 1986, 1987]) { await l.js(`$('qIdogepCsuszka').value=${ev};idogepFrissit()`); await l.ment('ido-' + ev); }
      const v = [1987, 1985, 1991, 1979, 1988, 1994];
      await l.js(`all({allapot:'eredmeny',b:{jatekmod:'idogep'},jatekosok:jat(6,i=>({pont:[3000,2650,2100,1900,2800,1200][i]})),eredmeny:eredm({mod:'idogep',tipus:'idogep',dal:{id:3,eloado:'Bikini',cim:'Fagyi',ev:1987,videoId:null,mufaj:'Pop',nyelv:'hu'}},NEVEK.slice(0,6).map((nev,i)=>{const e=Math.abs(${JSON.stringify(v)}[i]-1987);return{id:'p'+i,nev,valaszolt:true,valasz:${JSON.stringify(v)}[i],elteres:e,jo:e<=2,szerzett:Math.max(0,1000-e*100),osszpont:[3000,2650,2100,1900,2800,1200][i],sorozat:1,sorrend:i+1}}))});`); await new Promise(r=>setTimeout(r,1300));await l.ment('ido-eredmeny');
    },
    async villam() {
      const l = await kviz('ejfel');
      for (const [i, ms] of [[0, 19900], [1, 13000], [2, 6000]]) { await l.js(`all({allapot:'kerdes',b:{jatekmod:'villam',reszletMp:2},jatekosok:jat(6),kerdes:kerd({mod:'villam',tipus:'title',szoveg:'Melyik dal ez?',valaszok:['Süss fel, nap','Boci, boci tarka','Érik a szőlő','Kis kece lányom'],hatralevoMs:${ms}}),valaszoltakSzama:${i}${i === 1 ? '' : ''}});clearInterval(visszaszamlaloId);villamIdozitok.forEach(clearTimeout)`); await l.ment('vi-' + i); }
    },
    async csapat() {
      const l = await kviz('kazetta');
      const cs = `csapatok:[{nev:'Dobosok',pont:4210},{nev:'Basszerek',pont:3890}]`;
      await l.js(`all({b:{forma:'csapat',csapatDb:2},jatekosok:jat(8,i=>({csapat:i%2})),${cs}});qrKirajzol('https://asthetic.hu/');await new Promise(r=>setTimeout(r,250));window.GORG=Math.max(0,$('lobbyCsapatok').getBoundingClientRect().top+scrollY-90)`); await l.ment('cs-lobby');
      await l.js(`window.GORG=0;all({allapot:'vege',kor:10,b:{forma:'csapat',csapatDb:2},jatekosok:jat(8,i=>({csapat:i%2})),${cs},vegeredmeny:jat(8,i=>({csapat:i%2,pont:[5120,4840,4380,4100,3920,3600,3400,3010][i],joDb:9-i,legSorozat:6-i>0?6-i:1,atlagMs:2000+i*200}))});`); await l.ment('cs-vege');
    },
    async kieses() {
      const l = await kviz('pixel');
      const f = (e, ki, n) => `all({allapot:'kerdes',kor:${n},b:{forma:'kieseses',eletek:3,korokSzama:30},jatekosok:jat(6,i=>({eletek:[${e},3,2,1,1,2][i],kiesett:(${ki})(i)})),kerdes:kerd({tipus:'artist',szoveg:'Melyik dal ez?',valaszok:['Érik a szőlő','Süss fel, nap','Hull a szilva','Kis kece lányom']}),valaszoltakSzama:2});clearInterval(visszaszamlaloId)`;
      await l.js(f(3, 'i=>null', 1)); await l.ment('ki-3'); await l.js(f(2, 'i=>null', 5)); await l.ment('ki-2'); await l.js(f(1, 'i=>i>1?5:null', 12)); await l.ment('ki-1');
      await l.js(`all({allapot:'vege',kor:13,b:{forma:'kieseses',eletek:3,korokSzama:30},jatekosok:jat(6),vegeredmeny:jat(6,i=>({eletek:i?0:1,kiesett:[null,13,11,9,7,5][i],pont:[8800,8100,6900,5200,4100,2500][i],joDb:[11,10,8,6,4,2][i],legSorozat:[6,4,3,2,2,1][i],atlagMs:2000+i*300}))});`); await l.ment('ki-vege');
    },
    async bingo() {
      const l = await uj('bingo.html', 'fagyi');
      await l.js(`await AstheticTema.alkalmaz('fagyi');await new Promise(r=>setTimeout(r,500));
        window.lapozo=(seed)=>{let s=seed;return()=>(s=(s*16807)%2147483647)/2147483647};
        window.jt=(n)=>['Lili','Anna','Bence','Csilla','Dani','Eszter'].slice(0,n).map((nev,i)=>{const r=lapozo(77+i*991);return{id:'p'+i,uid:'p'+i,nev,host:i===0,nezo:false,kartya:Array.from({length:25},(_,k)=>(k+Math.floor(r()*5))%5),jelolt:Array.from({length:25},()=>r()<.3)}});
        window.asz=(o)=>{S={mod:'online',jatekosId:'p0',kod:'BOCI'};N={p:{kod:'BOCI',allapot:'kor',fazis:'szol',kor:7,szin:1,beallitas:{maxKor:20,joker:true,nyeres:'vonal',valaszIdoMp:20},jatekosok:jt(6),nyertesek:[],bekuldtek:['p1','p3'],hasznaltDalok:[1],hatralevoMs:15000,teljesMs:20000,eredmeny:null,feladvany:{tipus:'title',kerdes:'Melyik dal ez?',valaszok:['Érik a szőlő','Boci, boci tarka','Süss fel, nap','Hull a szilva']},...o}};rajzolJatek(N.p);};
        asz({});$('jIdo').textContent='15';`);
      await l.ment('bi-asztal');
      await l.js(`lapNyit('kartya','p0');await new Promise(r=>setTimeout(r,400))`); await l.ment('bi-kartya');
    },
    async napi() {
      const l = await uj('napi.html', 'ujsag');
      await l.js(`await AstheticTema.alkalmaz('ujsag');await new Promise(r=>setTimeout(r,1500));
        const h=new Date(),d=n=>new Date(h-n*864e5).toISOString().slice(0,10);localStorage.setItem('asthetic-sorozat',JSON.stringify({utolso:d(1),db:12,leg:19}));`);
      await l.nyit(B + 'napi.html'); await new Promise((r) => setTimeout(r, 1500)); await l.js(STILUS);
      const sor = (n, i, p, s) => `<li class="nrang__sor${i === 1 ? ' is-sajat' : ''}${i < 3 ? ' is-dobogo' : ''}"><span class="nrang__hely">${i + 1}.</span><span class="nrang__kep nrang__kep--ures"></span><span class="nrang__nev">${n}${i ? '' : '<small>A hét bajnoka eddig</small>'}</span><span class="nrang__jo">${s} napos sorozat</span><b class="nrang__pont">${p}</b></li>`;
      await l.js(`document.getElementById('nRang').innerHTML=\`<ol class="nrang__lista">${[['Eszter', 51240, 21], ['Lili', 49870, 13], ['Marci', 47310, 9], ['Anna', 42050, 6], ['Dani', 38900, 5], ['Csilla', 31480, 4]].map(([n, p, s], i) => sor(n, i, p, s)).join('')}</ol>\`;document.getElementById('nRangCim').textContent='Heti ranglista';document.querySelectorAll('#nRangFulek button').forEach(g=>g.setAttribute('aria-pressed',String(g.dataset.rang==='het')));`);
      await l.ment('na-start');
      await l.js(`window.GORG=Math.max(0,document.getElementById('nRangCim').getBoundingClientRect().top+scrollY-90)`); await l.ment('na-rang');
      const p = await uj('profil.html', 'ujsag');
      await p.js(`const j={};['elso','tizbol','tuzben','megallithatatlan','villam','idoutazo','szoveg','mulatos','hazai','retro','nyolcvanas'].forEach(k=>j[k]='2026-12-20');localStorage.setItem('asthetic-stat',JSON.stringify({helyi:{uj:{kerdes:640,jo:431,legSorozat:11,jatek:52,pontosEv:6,elsoReszlet:12,napiTokeletes:1,jelveny:j,csoport:{magyar:[210,280],kulfoldi:[121,190],mulatos:[60,100],karacsonyi:[40,70]},mod:{klasszikus:[200,300],villam:[40,60],dalszoveg:[41,70]},evtized:{1960:[20,30],1970:[22,40],1980:[90,120],1990:[70,100],2000:[90,130],2010:[60,90]}}}}));localStorage.setItem('asthetic-stat-latott','[]')`);
      await p.nyit(B + 'profil.html'); await new Promise((r) => setTimeout(r, 900)); await p.js(STILUS); await p.ment('pr-fej');
      await p.js(`const e=[...document.querySelectorAll('h2,h3')].find(x=>/elv/.test(x.textContent));window.GORG=e?e.getBoundingClientRect().top+scrollY-80:900`); await p.ment('pr-jelveny');
    },
    async temak() {
      const l = await kviz('papir', 2);
      const T = await l.js(`return [...new Set([...document.querySelectorAll('#temaValaszto [data-tema],.temak [data-tema]')].map(e=>e.dataset.tema))]`);
      const lista = ['papir', 'ejfel', 'neon', 'bakelit', 'lagzi', 'kazetta', 'pixel', 'fagyi', 'diszko', 'tenger', 'urhajo', 'ujsag', 'kepregeny', 'karacsony']; void T;
      for (const t of lista) { await l.js(`await tema('${t}');all({allapot:'kerdes',jatekosok:jat(8,i=>({pont:[2140,1980,1890,1650,1400,1220,900,610][i]})),kerdes:kerd({szoveg:'Melyik évben jelent meg?',valaszok:['1979','1984','1991','1987']}),valaszoltakSzama:5});clearInterval(visszaszamlaloId)`); await l.ment('t-' + t); }
    },
  };
  await Promise.all(Object.entries(feladat).filter(([n]) => !csak.length || csak.includes(n) || Object.keys(feladat).every((k) => !csak.includes(k))).map(([n, f]) => f().then(() => console.log('kész', n)).catch((e) => console.log('HIBA', n, String(e).slice(0, 400)))));
  await c.zar(); sz.kill(); setTimeout(() => process.exit(), 1200);
})();
