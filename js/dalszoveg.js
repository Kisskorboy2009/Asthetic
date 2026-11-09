// Dalszöveg letöltése a dalszöveg-módhoz (LRCLIB)
//
// A dalokhoz csak az LRCLIB-azonosítót tároljuk (adatbazis/dalszoveg_kereso.js
// keresi meg). A kör elején a szobavezető – vagy a helyi kiszolgáló – tölti le
// a szöveget, és ebből választ néhány sort. Node-ban és böngészőben is fut.

(function (globalis, keszit) {
  if (typeof module !== 'undefined' && module.exports) module.exports = keszit();
  else globalis.AstheticDalszoveg = keszit();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CIM = 'https://lrclib.net/api/get/';
  const tar = new Map();

  async function letolt(id) {
    if (!id) return null;
    if (tar.has(id)) return tar.get(id);
    const vezerlo = typeof AbortController === 'function' ? new AbortController() : null;
    const idozito = setTimeout(() => vezerlo && vezerlo.abort(), 7000);
    try {
      const v = await fetch(CIM + encodeURIComponent(id), vezerlo ? { signal: vezerlo.signal } : undefined);
      if (!v.ok) return null;
      const adat = await v.json();
      const szoveg = adat && !adat.instrumental && adat.plainLyrics ? String(adat.plainLyrics) : null;
      tar.set(id, szoveg);
      return szoveg;
    } catch {
      return null;
    } finally {
      clearTimeout(idozito);
    }
  }

  /**
   * A következő kör dala a szövegével. Néhány jelöltet is végigpróbál, ha egy
   * szöveg nem tölthető le, vagy nincs benne használható részlet.
   * @returns {Promise<{dal, szoveg}|null>}
   */
  async function elokeszit(motor, kerdesMotor, songs, beallitas, kizart, maxProba = 8) {
    const jeloltek = motor.dalszovegJeloltek(songs, beallitas, kizart).slice(0, maxProba);
    for (const dal of jeloltek) {
      const szoveg = await letolt(dal.lrclib);
      if (!szoveg) continue;
      const proba = kerdesMotor.dalszovegReszlet(szoveg, beallitas.dalszovegSorok, kerdesMotor.makeRng(1), dal.title);
      if (proba) return { dal, szoveg };
    }
    return null;
  }

  return { letolt, elokeszit };
});
