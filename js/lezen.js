/* Bestanden lezen: rekeningoverzichten als PDF (zoals Lightyear) en CSV van brokers of van deze app.
   Alles gebeurt in de browser: het bestand gaat nergens naartoe. */
'use strict';

/* kolomnamen in kleine letters, zonder spaties en tekens */
const KOLOM = {
  datum: ['datum', 'date', 'tradedate', 'transactiondate', 'transactiedatum', 'uitvoeringsdatum', 'time', 'datetime'],
  symbool: ['symbool', 'symbol', 'ticker'],
  isin: ['isin', 'isincode'],
  naam: ['naam', 'name', 'product', 'productnaam', 'description', 'omschrijving', 'instrument', 'security'],
  soort: ['soort', 'type', 'transactiontype', 'transactietype', 'action', 'side', 'buysell', 'richting'],
  aantal: ['aantal', 'quantity', 'qty', 'shares', 'stuks', 'units'],
  prijs: ['prijs', 'prijsaandeel', 'priceshare', 'pricepershare', 'price', 'koers', 'unitprice', 'eenheidsprijs'],
  munt: ['munt', 'ccy', 'currency', 'valuta'],
  bruto: ['bruto', 'brutobedrag', 'grossamount', 'gross', 'waarde', 'lokalewaarde', 'bedrag', 'amount', 'totaalbedrag', 'value'],
  koers: ['wisselkoers', 'fxrate', 'exchangerate', 'fx'],
  kosten: ['kosten', 'fee', 'fees', 'commission', 'transactiekosten', 'transactiekosteneno', 'transactiekostenenof'],
  belasting: ['belasting', 'belastingbed', 'taxamt', 'tax', 'withholdingtax', 'bronheffing'],
  broker: ['broker']
};
const VELDEN = { datum: 'Datum', soort: 'Soort (kopen/verkopen)', symbool: 'Symbool', isin: 'ISIN', naam: 'Naam', aantal: 'Aantal', prijs: 'Prijs per stuk', munt: 'Munt', bruto: 'Bedrag', koers: 'Wisselkoers', kosten: 'Kosten', belasting: 'Belasting', broker: 'Broker' };
const sleutel = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

/* kolomnamen koppelen aan velden; een exacte naam gaat voor */
function koppel(kop) {
  const k = kop.map(sleutel), m = {};
  Object.entries(KOLOM).forEach(([veld, namen]) => { for (const n of namen) { const i = k.findIndex((v, j) => v === n && !Object.values(m).includes(j)); if (i >= 0) { m[veld] = i; break; } } });
  return m;
}

/* getal uit tekst: "€ 1.300,25", "1,300.25", "1.183885754", "-12,5", "(3,00)" */
function getal(s) {
  if (s === undefined || s === null) return null; if (typeof s === 'number') return s;
  let t = String(s).replace(/\u2212/g, '-').replace(/\s|\u00a0/g, ''); const neg = /^\(.*\)$/.test(t) || /^-|-$/.test(t.replace(/[^\d,.\-]/g, ''));
  t = t.replace(/[^\d,.]/g, ''); if (!t) return null;
  const k = t.lastIndexOf(','), p = t.lastIndexOf('.');
  if (k >= 0 && p >= 0) t = k > p ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (k >= 0) t = t.match(/,/g).length > 1 ? t.replace(/,/g, '') : t.replace(',', '.');
  else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
  const v = parseFloat(t); return Number.isFinite(v) ? (neg ? -v : v) : null;
}

/* datum naar JJJJ-MM-DD */
function datum(s) {
  s = String(s || '').trim(); let m;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s))) { let [d, mo] = [+m[1], +m[2]]; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; const j = m[3].length === 2 ? '20' + m[3] : m[3]; return `${j}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
  const d = new Date(s); return isNaN(d) ? null : d.toISOString().slice(0, 10);
}

function soortVan(t, aantal) {
  t = String(t || '').toLowerCase().trim();
  if (/^(kopen|koop|aankoop|buy|bought|purchase|achat|b)$|^(kopen|koop|aankoop|buy|purchase|market buy|limit buy)/.test(t)) return 'koop';
  if (/^(verkopen|verkoop|sell|sold|sale|vente|s)$|^(verkopen|verkoop|sell|market sell|limit sell)/.test(t)) return 'verkoop';
  if (/dividend|distribution|uitkering|uitkeringen/.test(t)) return 'dividend';
  if (!t && aantal) return aantal < 0 ? 'verkoop' : 'koop'; /* zoals bij DEGIRO: een negatief aantal is een verkoop */
  return 'overig';
}

/* een rij met gekoppelde kolommen omzetten naar een transactie, of null */
function maakTx(r, m, bron) {
  const v = k => m[k] === undefined ? '' : r[m[k]];
  const aantal0 = getal(v('aantal')), soort = soortVan(v('soort'), aantal0);
  if (soort === 'overig') return { overig: String(v('soort') || 'onbekend').trim() || 'onbekend' };
  const d = datum(v('datum')); if (!d) return null;
  let aantal = Math.abs(aantal0 || 0), prijs = Math.abs(getal(v('prijs')) || 0), bruto = Math.abs(getal(v('bruto')) || 0);
  if (!bruto && aantal && prijs) bruto = aantal * prijs; if (!prijs && aantal && bruto) prijs = bruto / aantal;
  if (!bruto && soort !== 'dividend') return null;
  const muntNa = m.munt === undefined && m.bruto !== undefined && /^[A-Z]{3}$/.test(String(r[m.bruto + 1] || '').trim()) ? String(r[m.bruto + 1]).trim() : ''; /* DEGIRO: de munt staat in de kolom zonder naam na het bedrag */
  const munt = muntNa || (String(v('munt') || '').trim().toUpperCase().match(/[A-Z]{3}/) || [/\$/.test(v('bruto') + v('prijs')) ? 'USD' : /£/.test(v('bruto') + v('prijs')) ? 'GBP' : 'EUR'])[0];
  const fx = getal(v('koers'));
  return { datum: d, soort, symbool: String(v('symbool') || '').trim(), isin: String(v('isin') || '').trim().toUpperCase(), naam: String(v('naam') || '').trim(), aantal, prijs, munt, bruto: rond(bruto * 1e4) / 1e4, koers: munt === 'EUR' ? 1 : fx && fx > 0 ? fx : null, kosten: Math.abs(getal(v('kosten')) || 0), belasting: Math.abs(getal(v('belasting')) || 0), broker: String(v('broker') || '').trim(), bron };
}

/* ---- CSV ---- */
function csvRijen(tekst) {
  tekst = tekst.replace(/^\ufeff/, ''); const eerste = tekst.split(/\r?\n/).find(l => l.trim()) || '';
  const sch = [';', ',', '\t', '|'].map(c => [c, eerste.split(c).length]).sort((a, b) => b[1] - a[1])[0][0], rijen = []; let rij = [], veld = '', q = false;
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst[i];
    if (q) { if (c === '"') { if (tekst[i + 1] === '"') { veld += '"'; i++; } else q = false; } else veld += c; }
    else if (c === '"') q = true; else if (c === sch) { rij.push(veld); veld = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && tekst[i + 1] === '\n') i++; rij.push(veld); if (rij.some(x => x.trim())) rijen.push(rij); rij = []; veld = ''; }
    else veld += c;
  }
  rij.push(veld); if (rij.some(x => x.trim())) rijen.push(rij);
  return rijen;
}
/* geeft { kop, rijen, kaart } terug; kaart kan onvolledig zijn, dan vraagt het scherm om de kolommen te kiezen */
function leesCsv(tekst) {
  const r = csvRijen(tekst); if (!r.length) return { kop: [], rijen: [], kaart: {} };
  /* de kopregel is de eerste regel met een datum- en een aantal- of bedragkolom */
  let i = r.findIndex(x => { const m = koppel(x); return m.datum !== undefined && (m.aantal !== undefined || m.bruto !== undefined); }); if (i < 0) i = 0;
  return { kop: r[i], rijen: r.slice(i + 1), kaart: koppel(r[i]) };
}
const kaartOk = m => m.datum !== undefined && (m.bruto !== undefined || m.aantal !== undefined && m.prijs !== undefined);
function txUitCsv(d, kaart, bron) { return d.rijen.map(r => maakTx(r, kaart, bron)).filter(Boolean); }

/* ---- PDF ---- */
let pdfLaden = null;
function laadPdfJs() {
  /* pdf.js pas laden als het nodig is; met het werkscript als gewone script werkt het ook vanaf je schijf */
  const s = src => new Promise((ok, nok) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = () => nok(Error('Kon ' + src + ' niet laden')); document.head.appendChild(e); });
  return pdfLaden = pdfLaden || s('lib/pdf.min.js').then(() => s('lib/pdf.worker.min.js')).then(() => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js'; });
}
/* tekst van elke pagina, gegroepeerd per regel, met de x-positie van elk stuk */
async function pdfRegels(buf) {
  await laadPdfJs();
  const doc = await pdfjsLib.getDocument({ data: buf, isEvalSupported: false }).promise, regels = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const items = (await (await doc.getPage(n)).getTextContent()).items.filter(i => i.str.trim()).map(i => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width }));
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const per = []; items.forEach(i => { const r = per.find(r => Math.abs(r.y - i.y) < 2.5); if (r) r.i.push(i); else per.push({ y: i.y, i: [i] }); });
    per.forEach(r => regels.push({ pagina: n, y: r.y, i: r.i.sort((a, b) => a.x - b.x) }));
  }
  return regels;
}
/* zoekt tabellen met een kop met datum en type, en leest de rijen eronder kolom per kolom */
/* twee kolomnamen in een stuk tekst (zoals 'Aantal CCY') splitsen, de breedte volgens het aantal letters */
const veldVan = s => Object.keys(KOLOM).find(k => KOLOM[k].includes(sleutel(s)));
function splits(items) {
  return items.flatMap(i => {
    const w = i.s.split(/\s+/); if (veldVan(i.s) || w.length < 2 || !w.every(veldVan)) return [i];
    let x = i.x; const per = i.w / i.s.length; return w.map(s => { const d = { s, x, w: s.length * per }; x += (s.length + 1) * per; return d; });
  });
}
function txUitPdfRegels(regels, bron) {
  const uit = []; let kol = null, kaart = null;
  for (const r of regels) {
    const kop = splits(r.i), m = koppel(kop.map(i => i.s));
    if (m.datum !== undefined && m.soort !== undefined && Object.keys(m).length >= 4) { kol = kop.map(i => ({ s: i.s, a: i.x, b: i.x + i.w })); kaart = m; continue; }
    if (!kol) continue;
    if (!/^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(r.i[0].s)) { if (r.i.length > 2) kol = null; continue; } /* einde van de tabel */
    const cel = kol.map(() => []);
    r.i.forEach(i => {
      const a = i.x, b = i.x + i.w; let best = 0, s = -Infinity;
      kol.forEach((k, j) => { const over = Math.min(b, k.b) - Math.max(a, k.a), sc = over > 0 ? over : -Math.abs((a + b) / 2 - (k.a + k.b) / 2); if (sc > s) { s = sc; best = j; } });
      cel[best].push(i.s);
    });
    const t = maakTx(cel.map(c => c.join(' ')), kaart, bron); if (t) uit.push(t);
  }
  return uit;
}

/* namen van producten uit een tabel met symbool, naam en ISIN (zoals het portefeuille-overzicht van Lightyear) */
function namenUitPdf(regels) {
  const uit = {}; let kol = null;
  for (const r of regels) {
    const kop = splits(r.i), m = koppel(kop.map(i => i.s));
    if (m.naam !== undefined && m.isin !== undefined && m.datum === undefined) { kol = { m, x: kop.map(i => i.x) }; continue; }
    if (!kol) continue;
    const isin = r.i.find(i => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(i.s)); if (!isin) continue;
    const naam = r.i.filter(i => i.x >= kol.x[kol.m.naam] - 3 && i.x < isin.x).map(i => i.s).join(' ').trim(); if (naam) uit[isin.s] = naam;
  }
  return uit;
}

/* broker raden uit de naam of inhoud van het bestand */
const raadBroker = tekst => /lightyear|accountstatement-ly-/i.test(tekst) ? 'Lightyear' : /degiro|flatex/i.test(tekst) ? 'DEGIRO' : /trade republic/i.test(tekst) ? 'Trade Republic' : /interactive brokers|ibkr/i.test(tekst) ? 'Interactive Brokers' : /revolut/i.test(tekst) ? 'Revolut' : /bolero/i.test(tekst) ? 'Bolero' : /saxo/i.test(tekst) ? 'Saxo' : '';
