/* Beurstaks (TOB): tarieven, raden van het soort product, en de termijn van de aangifte. Geen schermcode hier. */
'use strict';

/* tarief in procent en maximum per transactie in euro */
const CAT = {
  aandeel: { naam: 'Aandeel', tarief: 0.35, max: 1600 },
  kap_be: { naam: 'Kapitaliserend fonds, geregistreerd in België', tarief: 1.32, max: 4000 },
  kap: { naam: 'Kapitaliserend fonds, niet geregistreerd in België', tarief: 0.12, max: 1300 },
  dis: { naam: 'Uitkerend fonds', tarief: 0.12, max: 1300 },
  obligatie: { naam: 'Obligatie', tarief: 0.12, max: 1300 },
  andere: { naam: 'Andere (bijvoorbeeld ETC op goud of zilver)', tarief: 0.35, max: 1600 }
};

/* producten waarvan het tarief opgezocht is (Curvo-checker en Beleggergids, december 2026) */
const BEKEND = {
  IE00BFMXXD54: 'kap_be', /* Vanguard S&P 500 Acc (VUAA) */
  IE00BK5BQT80: 'kap_be', /* Vanguard FTSE All-World Acc (VWCE) */
  IE00B4L5Y983: 'kap', /* iShares Core MSCI World (IWDA) */
  IE00B5BMR087: 'kap', /* iShares Core S&P 500 (CSPX) */
  IE00BKM4GZ66: 'kap', /* iShares Core MSCI EM IMI (EMIM) */
  IE00B3RBWM25: 'dis' /* Vanguard FTSE All-World Dist (VWRL) */
};

/* geeft { cat, zeker }: zeker = false als je het tarief beter zelf nakijkt */
function raadCat(isin, naam) {
  isin = (isin || '').toUpperCase(); naam = naam || '';
  if (BEKEND[isin]) return { cat: BEKEND[isin], zeker: true };
  if (/\b(etc|etn|physical|fysiek|gold|goud|silver|zilver|bitcoin|crypto)\b/i.test(naam)) return { cat: 'andere', zeker: false };
  const fonds = /\b(etf|ucits|fund|fonds|index|tracker|vanguard|ishares|xtrackers|amundi|spdr|invesco|lyxor|wisdomtree)\b/i.test(naam);
  if (!fonds && isin && !/^(IE|LU)/.test(isin)) return { cat: 'aandeel', zeker: /^(US|BE|NL|DE|FR)/.test(isin) };
  if (/\b(dist|distributing|uitkerend|dis)\b/i.test(naam)) return { cat: 'dis', zeker: false };
  /* een onbekend fonds: het hoogste tarief tot je het nagekeken hebt, zo betaal je zeker niet te weinig */
  return { cat: 'kap_be', zeker: false };
}

const rond = v => Math.round(v * 100) / 100;
const tobVan = (bedragEur, cat) => { const c = CAT[cat]; return c ? rond(Math.min(bedragEur * c.tarief / 100, c.max)) : 0; };

/* Belgische wettelijke feestdagen, voor de laatste werkdag */
function pasen(j) { const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = Math.floor((h + l - 7 * m + 114) / 31), p = (h + l - 7 * m + 114) % 31 + 1; return new Date(Date.UTC(j, n - 1, p)); }
function feestdagen(j) {
  const p = pasen(j).getTime(), dag = 864e5, iso = d => new Date(d).toISOString().slice(0, 10);
  return new Set([`${j}-01-01`, iso(p + dag), `${j}-05-01`, iso(p + 39 * dag), iso(p + 50 * dag), `${j}-07-21`, `${j}-08-15`, `${j}-11-01`, `${j}-11-11`, `${j}-12-25`]);
}
/* maand = 'JJJJ-MM' van de transacties; termijn = laatste werkdag van de tweede maand erna */
function termijn(maand) {
  let [j, m] = maand.split('-').map(Number); m += 2; if (m > 12) { m -= 12; j++; }
  const vrij = feestdagen(j); let d = new Date(Date.UTC(j, m, 0));
  while ([0, 6].includes(d.getUTCDay()) || vrij.has(d.toISOString().slice(0, 10))) d = new Date(d.getTime() - 864e5);
  return d.toISOString().slice(0, 10);
}
