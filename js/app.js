/* Scherm: transacties bewaren, TOB per maand, posities, producten en importeren */
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SOORT = { koop: 'Kopen', verkoop: 'Verkopen', dividend: 'Dividend' };
const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const eur = v => v === null || v === undefined ? '?' : v.toLocaleString('nl-BE', { style: 'currency', currency: 'EUR' });
const bedrag = (v, m) => v.toLocaleString('nl-BE', { style: 'currency', currency: m || 'EUR', maximumFractionDigits: 2 });
const getalNl = (v, d = 6) => (+v).toLocaleString('nl-BE', { maximumFractionDigits: d });
const dag = s => { const [j, m, d] = s.split('-'); return `${+d} ${MAANDEN[m - 1].slice(0, 3)} ${j}`; };
const dagLang = s => { const [j, m, d] = s.split('-'); return `${+d} ${MAANDEN[m - 1]} ${j}`; };
const maandNaam = m => { const [j, mo] = m.split('-'); return `${MAANDEN[mo - 1][0].toUpperCase() + MAANDEN[mo - 1].slice(1)} ${j}`; };
const vandaag = () => new Date().toISOString().slice(0, 10);
const nieuwId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* ---- bewaren in de browser ---- */
const OPSLAG = 'beleggingen';
let D = { tx: [], prod: {}, brokers: {}, maanden: {} };
try { const q = JSON.parse(localStorage.getItem(OPSLAG)); if (q && Array.isArray(q.tx)) D = { ...D, ...q }; } catch (e) { }
const bewaar = () => { try { localStorage.setItem(OPSLAG, JSON.stringify(D)); } catch (e) { meld('Opslaan in de browser lukt niet. Maak een back-up.'); } };
let tab = D.tx.length ? 'tob' : 'imp', zoek = '', jaar = '', welk = '';

let meldTijd; const meld = s => { $('melding').textContent = s; clearTimeout(meldTijd); meldTijd = setTimeout(() => $('melding').textContent = '', 6000); };

/* ---- rekenen ---- */
const sleutelVan = t => t.isin || t.symbool || t.naam || '?';
const prodVan = t => D.prod[sleutelVan(t)] || {};
const eurVan = t => t.munt === 'EUR' ? t.bruto : t.koers ? t.bruto * t.koers : null;
const telt = t => (t.soort === 'koop' || t.soort === 'verkoop') && !(D.brokers[t.broker] || {}).houdtIn;
function tobTx(t) { if (!telt(t)) return 0; const b = eurVan(t); return b === null ? null : tobVan(b, prodVan(t).cat); }
const naamVan = t => { const n = prodVan(t).naam || t.naam; return n && n !== symVan(t) ? n : symVan(t) ? '' : t.isin; };
const symVan = t => prodVan(t).symbool || t.symbool || '';

function maanden() {
  const m = {}; D.tx.filter(telt).forEach(t => (m[t.datum.slice(0, 7)] = m[t.datum.slice(0, 7)] || []).push(t));
  return Object.entries(m).sort((a, b) => b[0].localeCompare(a[0])).map(([k, tx]) => {
    const per = {}; let tob = 0, mist = 0;
    tx.forEach(t => { const c = CAT[prodVan(t).cat], b = eurVan(t), v = tobTx(t); if (v === null) { mist++; return; } const r = per[c.tarief] = per[c.tarief] || { tarief: c.tarief, n: 0, basis: 0, tob: 0 }; r.n++; r.basis += b; r.tob += v; tob += v; });
    const st = D.maanden[k] || {}, deadline = termijn(k), dagen = Math.round((Date.parse(deadline) - Date.parse(vandaag())) / 864e5);
    return { k, tx, per: Object.values(per).sort((a, b) => a.tarief - b.tarief), tob: rond(tob), mist, klaar: !!st.betaald, deadline, dagen };
  });
}

/* ---- kaarten bovenaan ---- */
function kaarten() {
  const m = maanden(), open = m.filter(x => !x.klaar && x.tob > 0), volgende = open.slice().sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  const inleg = D.tx.reduce((a, t) => a + (t.soort === 'koop' ? 1 : t.soort === 'verkoop' ? -1 : 0) * (eurVan(t) || 0), 0);
  $('kaarten').innerHTML = `<div class="kaart${open.some(x => x.dagen < 0) ? ' rood' : ''}"><b>${eur(rond(open.reduce((a, x) => a + x.tob, 0)))}</b><span>TOB nog te betalen</span></div>` +
    `<div class="kaart${volgende && volgende.dagen < 0 ? ' rood' : ''}"><b>${volgende ? dag(volgende.deadline) : 'Geen'}</b><span>${volgende ? `Volgende termijn (${maandNaam(volgende.k).toLowerCase()})` : 'Geen open aangifte'}</span></div>` +
    `<div class="kaart"><b>${D.tx.length}</b><span>Transacties</span></div><div class="kaart"><b>${eur(rond(inleg))}</b><span>Netto ingelegd</span></div>`;
}

/* ---- tabbladen ---- */
function toon() {
  document.querySelectorAll('#tabs button').forEach(b => { b.classList.toggle('aan', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); b.setAttribute('role', 'tab'); });
  kaarten(); $('inhoud').innerHTML = { tob: tobTab, tx: txTab, pos: posTab, prod: prodTab, imp: impTab }[tab]();
}
$('tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; toon(); } };

const leeg = () => `<div class="uitleg"><p><b>Nog geen transacties.</b> Importeer een rekeningoverzicht (PDF of CSV) of voeg een transactie zelf toe.</p></div><div class="balk"><button class="prim" data-ga="imp">Importeren</button><button data-nieuw="1">Transactie toevoegen</button></div>`;

function tobTab() {
  if (!D.tx.length) return leeg();
  const m = maanden(), nakijken = Object.entries(D.prod).filter(([k, p]) => !p.zeker && D.tx.some(t => sleutelVan(t) === k && telt(t)));
  const tarief = v => `${String(v).replace('.', ',')}%`;
  return `<div class="uitleg"><p><b>Zo geef je de TOB aan.</b> Houdt je broker de beurstaks niet zelf in, zoals Lightyear, dan doe je de aangifte zelf via MyMinfin. Dat kan enkel nog digitaal. De termijn is de laatste werkdag van de tweede maand na de maand van de transactie.</p><p>Vul per tarief het bedrag (belastbare grondslag) en de taks in, en betaal met de gestructureerde mededeling die MyMinfin je geeft. Vink daarna de maand hieronder af.</p></div>` +
    (nakijken.length ? `<div class="uitleg let"><p><b>Kijk het tarief na van ${nakijken.length === 1 ? '1 product' : nakijken.length + ' producten'}:</b> ${nakijken.map(([k, p]) => esc(p.symbool || p.naam || (k === '?' ? 'zonder naam' : k))).join(', ')}. De app heeft het tarief geraden. <a href="#" data-ga="prod">Naar Producten</a></p></div>` : '') +
    `<div class="balk"><button data-print="1">Afdrukken / PDF</button><span class="mut">Bij een andere broker die de TOB wel inhoudt? Vink dat aan bij Producten, onder Brokers.</span></div>` +
    (m.length ? m.map(x => {
      const st = x.klaar ? ['klaar', '<span class="chip">Aangegeven en betaald</span>'] : x.dagen < 0 ? ['laat', `<span class="chip rood">Termijn ${-x.dagen} dagen voorbij</span>`] : x.dagen <= 14 ? ['bijna', `<span class="chip oranje">Nog ${x.dagen} dagen</span>`] : ['', ''];
      return `<section class="maand ${st[0]}"><header><h2>${maandNaam(x.k)}</h2>${st[1]}<span class="som">${eur(x.tob)}</span></header>
      <p class="mut">Aangeven en betalen uiterlijk op <b>${dagLang(x.deadline)}</b>.</p>
      ${x.mist ? `<p class="chip let">Van ${x.mist} transactie${x.mist > 1 ? 's' : ''} ontbreekt de wisselkoers. Pas ze aan bij Transacties.</p>` : ''}
      <div class="scroll"><table><tr><th>Tarief</th><th class="n">Transacties</th><th class="n">Belastbare grondslag</th><th class="n">TOB</th></tr>${x.per.map(r => `<tr><td>${tarief(r.tarief)}</td><td class="n">${r.n}</td><td class="n">${eur(rond(r.basis))}</td><td class="n">${eur(rond(r.tob))}</td></tr>`).join('')}<tfoot><tr><td>Totaal</td><td class="n">${x.tx.length - x.mist}</td><td class="n">${eur(rond(x.per.reduce((a, r) => a + r.basis, 0)))}</td><td class="n">${eur(x.tob)}</td></tr></tfoot></table></div>
      <details><summary>Bekijk de transacties</summary><div class="scroll"><table><tr><th>Datum</th><th>Soort</th><th>Product</th><th class="n">Tarief</th><th class="n">Bedrag in euro</th><th class="n">TOB</th></tr>${x.tx.map(t => `<tr><td>${dag(t.datum)}</td><td>${SOORT[t.soort]}</td><td>${esc(symVan(t))} <span class="mut">${esc(naamVan(t))}</span></td><td class="n">${tarief(CAT[prodVan(t).cat].tarief)}</td><td class="n">${eur(eurVan(t) === null ? null : rond(eurVan(t)))}</td><td class="n">${eur(tobTx(t))}</td></tr>`).join('')}</table></div></details>
      <p class="niet-print"><label class="vink"><input type="checkbox" data-betaald="${x.k}"${x.klaar ? ' checked' : ''}> Aangegeven en betaald</label></p></section>`;
    }).join('') : '<p>Er zijn geen aankopen of verkopen waarop je zelf TOB moet aangeven.</p>');
}

function txTab() {
  if (!D.tx.length) return leeg();
  const jaren = [...new Set(D.tx.map(t => t.datum.slice(0, 4)))].sort().reverse(), z = zoek.toLowerCase();
  const lijst = D.tx.filter(t => (!jaar || t.datum.startsWith(jaar)) && (!welk || t.soort === welk) && (!z || [t.symbool, t.isin, naamVan(t), t.broker].join(' ').toLowerCase().includes(z))).sort((a, b) => b.datum.localeCompare(a.datum));
  return `<div class="balk"><input class="rek" type="search" id="zoek" placeholder="Zoek op naam, symbool, ISIN of broker" value="${esc(zoek)}"><select id="jaar"><option value="">Alle jaren</option>${jaren.map(j => `<option${j === jaar ? ' selected' : ''}>${j}</option>`).join('')}</select><select id="welk"><option value="">Alles</option>${Object.entries(SOORT).map(([k, v]) => `<option value="${k}"${k === welk ? ' selected' : ''}>${v}</option>`).join('')}</select><button class="prim" data-nieuw="1">Toevoegen</button></div>
  <div class="scroll"><table><tr><th>Datum</th><th>Soort</th><th>Product</th><th class="n">Aantal</th><th class="n">Bedrag</th><th class="n verberg">In euro</th><th class="n">TOB</th><th></th></tr>${lijst.map(t => `<tr class="${telt(t) || t.soort === 'dividend' ? '' : 'uit'}"><td>${dag(t.datum)}</td><td>${SOORT[t.soort]}</td><td>${esc(symVan(t))} <span class="mut">${esc(naamVan(t))}</span>${t.broker ? `<br><span class="mut">${esc(t.broker)}</span>` : ''}</td><td class="n">${t.aantal ? getalNl(t.aantal) : ''}</td><td class="n">${bedrag(t.bruto, t.munt)}</td><td class="n verberg">${eur(eurVan(t) === null ? null : rond(eurVan(t)))}</td><td class="n">${t.soort === 'dividend' ? '' : eur(tobTx(t))}</td><td class="n"><button class="klein" data-bewerk="${t.id}">Wijzig</button></td></tr>`).join('')}</table></div>
  <p class="mut">${lijst.length} van ${D.tx.length} transacties. Doorgestreept: je broker houdt de TOB zelf in.</p>
  <h3>Bewaren en delen</h3><div class="balk"><button data-export="csv">Exporteren als CSV</button><button data-export="json">Back-up maken</button><button data-herstel="1">Back-up terugzetten</button><button class="weg" data-wis="1">Alles wissen</button></div>
  <p class="mut">Je gegevens staan alleen in deze browser. Maak af en toe een back-up, zeker voor je je browsergeschiedenis wist.</p>`;
}

function posTab() {
  if (!D.tx.length) return leeg();
  const p = {};
  D.tx.slice().sort((a, b) => a.datum.localeCompare(b.datum)).forEach(t => {
    const k = sleutelVan(t), q = p[k] = p[k] || { t, aantal: 0, kost: 0, div: 0, winst: 0, mist: false }, b = eurVan(t);
    if (b === null) q.mist = true;
    if (t.soort === 'koop') { q.aantal += t.aantal; q.kost += (b || 0) + (t.munt === 'EUR' ? t.kosten : (t.kosten || 0) * (t.koers || 0)); }
    if (t.soort === 'verkoop') { const deel = q.aantal ? Math.min(1, t.aantal / q.aantal) : 0, k0 = q.kost * deel; q.winst += (b || 0) - k0; q.kost -= k0; q.aantal -= t.aantal; }
    if (t.soort === 'dividend') q.div += b || 0;
  });
  const r = Object.values(p).sort((a, b) => b.kost - a.kost), open = r.filter(q => q.aantal > 1e-9);
  return `<div class="uitleg"><p>Berekend uit je transacties, met de gemiddelde aankoopprijs in euro. Ontbreken er oudere transacties, importeer dan ook je vroegere overzichten, anders kloppen de aantallen niet.</p></div>
  <div class="scroll"><table><tr><th>Product</th><th class="n">Aantal</th><th class="n">Gem. prijs</th><th class="n">Aankoopwaarde</th><th class="n verberg">Dividend</th><th class="n verberg">Resultaat verkopen</th></tr>${r.map(q => `<tr class="${q.aantal > 1e-9 ? '' : 'mut'}"><td>${esc(symVan(q.t))} <span class="mut">${esc(naamVan(q.t))}</span>${q.mist ? ' <span class="chip let">wisselkoers ontbreekt</span>' : ''}</td><td class="n">${getalNl(Math.max(0, q.aantal))}</td><td class="n">${q.aantal > 1e-9 ? eur(rond(q.kost / q.aantal)) : ''}</td><td class="n">${eur(rond(Math.max(0, q.kost)))}</td><td class="n verberg">${q.div ? eur(rond(q.div)) : ''}</td><td class="n verberg">${q.winst ? eur(rond(q.winst)) : ''}</td></tr>`).join('')}
  <tfoot><tr><td>Totaal (${open.length} open posities)</td><td></td><td></td><td class="n">${eur(rond(open.reduce((a, q) => a + q.kost, 0)))}</td><td class="n verberg">${eur(rond(r.reduce((a, q) => a + q.div, 0)))}</td><td class="n verberg">${eur(rond(r.reduce((a, q) => a + q.winst, 0)))}</td></tr></tfoot></table></div>`;
}

function prodTab() {
  const ks = [...new Set(D.tx.map(sleutelVan))];
  if (!ks.length) return leeg();
  const brokers = [...new Set(D.tx.map(t => t.broker).filter(Boolean))];
  return `<div class="uitleg"><p>Het tarief hangt af van het soort product. Bij een fonds telt of het kapitaliserend of uitkerend is, en of het in België geregistreerd is. Kijk het na met de link, of op de lijst van de FSMA.</p><p>Aandelen 0,35% (max. € 1.600), kapitaliserende fondsen geregistreerd in België 1,32% (max. € 4.000), andere fondsen en obligaties 0,12% (max. € 1.300). Het maximum geldt per transactie.</p></div>
  <div class="scroll"><table><tr><th>Product</th><th>Soort product</th><th class="n">Tarief</th><th></th></tr>${ks.map(k => { const p = D.prod[k] || {}; return `<tr><td>${esc(p.symbool || '')} <span class="mut">${esc(p.naam || '')}</span><br><span class="mut">${esc(k)}</span></td><td><select data-cat="${esc(k)}">${Object.entries(CAT).map(([c, v]) => `<option value="${c}"${c === p.cat ? ' selected' : ''}>${v.naam}</option>`).join('')}</select>${p.zeker ? '' : '<br><span class="chip let">Geraden: kijk na</span>'}</td><td class="n">${String(CAT[p.cat].tarief).replace('.', ',')}%</td><td class="n">${/^[A-Z]{2}[A-Z0-9]{10}$/.test(k) ? `<a href="https://curvo.eu/nl/beurstaks-etf-checker/${k.toLowerCase()}" target="_blank" rel="noopener">Nakijken</a>` : ''}${p.zeker ? '' : ` <button class="klein" data-zeker="${esc(k)}">Klopt</button>`}</td></tr>`; }).join('')}</table></div>
  <h3>Brokers</h3><p class="mut">Vink aan welke broker de TOB zelf inhoudt. Die transacties tellen dan niet mee in je aangifte.</p>${brokers.length ? brokers.map(b => `<p><label class="vink"><input type="checkbox" data-broker="${esc(b)}"${(D.brokers[b] || {}).houdtIn ? ' checked' : ''}> ${esc(b)} houdt de TOB zelf in</label></p>`).join('') : '<p class="mut">Je transacties hebben nog geen broker.</p>'}`;
}

function impTab() {
  return `<div id="drop" tabindex="0" role="button"><b>Sleep je bestanden hierheen</b>of klik om te kiezen. PDF-rekeningoverzichten (zoals Lightyear), CSV-bestanden van je broker of een back-up van deze app.</div>
  <input type="file" id="bestand" multiple accept=".pdf,.csv,.txt,.json" hidden>
  <div id="resultaten">${laatste}</div>
  <h3>Goed om te weten</h3><ul class="mut"><li>Je bestanden worden alleen in je browser gelezen. Ze gaan nergens naartoe en worden niet bewaard, alleen de transacties.</li><li>Een transactie die er al is, wordt niet dubbel toegevoegd. Je kunt dus gerust overlappende overzichten importeren.</li><li>Stortingen, opnames en omwisselingen van munten worden overgeslagen: daar is geen TOB op.</li><li>Is een bedrag in dollar of een andere munt, dan haalt de app de wisselkoers van die dag op bij de Europese Centrale Bank. Alleen de datum en de munt worden daarvoor verstuurd.</li><li>Herkent de app de kolommen van je CSV niet, dan kies je ze zelf.</li></ul>`;
}
let laatste = '';

/* ---- klikken ---- */
$('inhoud').addEventListener('click', e => {
  const d = e.target.closest('[data-ga],[data-nieuw],[data-bewerk],[data-export],[data-herstel],[data-wis],[data-print],[data-zeker],#drop'); if (!d) return;
  if (d.dataset.ga) { e.preventDefault(); tab = d.dataset.ga; toon(); }
  else if (d.dataset.nieuw) bewerk(null);
  else if (d.dataset.bewerk) bewerk(D.tx.find(t => t.id === d.dataset.bewerk));
  else if (d.dataset.export) exporteer(d.dataset.export);
  else if (d.dataset.herstel) $('bestand2').click();
  else if (d.dataset.wis) { if (confirm('Alle transacties en instellingen wissen? Maak eerst een back-up als je ze wilt houden.')) { D = { tx: [], prod: {}, brokers: {}, maanden: {} }; bewaar(); toon(); meld('Alles is gewist.'); } }
  else if (d.dataset.print) print();
  else if (d.dataset.zeker) { D.prod[d.dataset.zeker].zeker = true; bewaar(); toon(); }
  else if (d.id === 'drop') $('bestand').click();
});
$('inhoud').addEventListener('change', e => {
  const i = e.target;
  if (i.dataset.betaald) { D.maanden[i.dataset.betaald] = { ...(D.maanden[i.dataset.betaald] || {}), betaald: i.checked }; bewaar(); toon(); }
  else if (i.dataset.cat) { D.prod[i.dataset.cat] = { ...D.prod[i.dataset.cat], cat: i.value, zeker: true }; bewaar(); toon(); meld('Tarief aangepast. De TOB is opnieuw berekend.'); }
  else if (i.dataset.broker) { D.brokers[i.dataset.broker] = { houdtIn: i.checked }; bewaar(); toon(); }
  else if (i.id === 'jaar' || i.id === 'welk') { if (i.id === 'jaar') jaar = i.value; else welk = i.value; toon(); }
  else if (i.id === 'bestand') { leesBestanden([...i.files]); i.value = ''; }
});
$('inhoud').addEventListener('input', e => { if (e.target.id === 'zoek') { zoek = e.target.value; const p = e.target.selectionStart; toon(); const z = $('zoek'); z.focus(); z.setSelectionRange(p, p); } });
['dragover', 'dragenter'].forEach(n => document.addEventListener(n, e => { e.preventDefault(); const d = $('drop'); if (d) d.classList.add('over'); }));
document.addEventListener('dragleave', e => { const d = $('drop'); if (d && !e.relatedTarget) d.classList.remove('over'); });
document.addEventListener('drop', e => { e.preventDefault(); const d = $('drop'); if (d) d.classList.remove('over'); if (e.dataTransfer.files.length) { if (tab !== 'imp') { tab = 'imp'; toon(); } leesBestanden([...e.dataTransfer.files]); } });
document.addEventListener('keydown', e => { if (e.target.id === 'drop' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('bestand').click(); } });

/* ---- transactie toevoegen of wijzigen ---- */
function bewerk(t) {
  const n = !t; t = t || { datum: vandaag(), soort: 'koop', munt: 'EUR', aantal: '', prijs: '', bruto: '', kosten: 0, broker: (D.tx[D.tx.length - 1] || {}).broker || '' };
  const veld = (k, label, type = 'text', x = '') => `<label${x}>${label}<input name="${k}" type="${type}" value="${esc(t[k] ?? '')}"${type === 'number' ? ' step="any" min="0"' : ''}></label>`;
  $('vorm').innerHTML = `<h2>${n ? 'Transactie toevoegen' : 'Transactie wijzigen'}</h2><div class="raster">
    ${veld('datum', 'Datum', 'date')}<label>Soort<select name="soort">${Object.entries(SOORT).map(([k, v]) => `<option value="${k}"${k === t.soort ? ' selected' : ''}>${v}</option>`).join('')}</select></label>${veld('broker', 'Broker')}
    ${veld('isin', 'ISIN')}${veld('symbool', 'Symbool')}${veld('naam', 'Naam')}
    ${veld('aantal', 'Aantal', 'number')}${veld('prijs', 'Prijs per stuk', 'number')}${veld('bruto', 'Bedrag (aantal x prijs)', 'number')}
    <label>Munt<select name="munt">${['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'JPY', 'SEK', 'DKK', 'NOK', 'AUD'].map(m => `<option${m === t.munt ? ' selected' : ''}>${m}</option>`).join('')}</select></label>${veld('koers', 'Wisselkoers naar euro', 'number')}${veld('kosten', 'Kosten', 'number')}
    <p class="mut breed">Laat het bedrag leeg, dan rekent de app aantal x prijs. Laat de wisselkoers leeg, dan haalt de app de koers van die dag op.</p></div>
    <div class="knoppen">${n ? '' : '<button type="button" class="weg" id="weg">Verwijderen</button>'}<button value="nee" formnovalidate>Annuleren</button><button class="prim" value="ja">Opslaan</button></div>`;
  const f = $('vorm');
  f.onsubmit = e => {
    if (e.submitter && e.submitter.value !== 'ja') return;
    const v = k => f.elements[k].value.trim(), g = k => getal(v(k)) || 0, munt = v('munt'), aantal = g('aantal'), prijs = g('prijs'), bruto = g('bruto') || aantal * prijs;
    if (!datum(v('datum')) || !bruto && v('soort') !== 'dividend' || !(v('isin') || v('symbool') || v('naam'))) { e.preventDefault(); meld('Vul een datum, een product en een bedrag (of aantal en prijs) in.'); return; }
    const nieuw = { ...t, id: t.id || nieuwId(), datum: datum(v('datum')), soort: v('soort'), broker: v('broker'), isin: v('isin').toUpperCase(), symbool: v('symbool'), naam: v('naam'), aantal, prijs: prijs || (aantal ? bruto / aantal : 0), bruto, munt, koers: munt === 'EUR' ? 1 : g('koers') || null, kosten: g('kosten'), bron: t.bron || 'Zelf ingevuld' };
    if (n) D.tx.push(nieuw); else D.tx[D.tx.findIndex(x => x.id === t.id)] = nieuw;
    product(nieuw); bewaar(); toon(); meld(n ? 'Transactie toegevoegd.' : 'Transactie aangepast.'); koersen();
  };
  if (!n) $('weg').onclick = () => { if (confirm('Deze transactie verwijderen?')) { D.tx = D.tx.filter(x => x.id !== t.id); bewaar(); $('venster').close(); toon(); meld('Transactie verwijderd.'); } };
  $('venster').showModal();
}

/* een product aanmaken voor een nieuwe transactie; een bestaand product houdt zijn tarief */
function product(t) {
  const k = sleutelVan(t), p = D.prod[k];
  if (!p) { const r = raadCat(t.isin, t.naam); D.prod[k] = { symbool: t.symbool, naam: t.naam, cat: r.cat, zeker: r.zeker }; }
  else { if (!p.symbool && t.symbool) p.symbool = t.symbool; if (!p.naam && t.naam) p.naam = t.naam; }
}

/* ---- wisselkoersen van de ECB (via frankfurter.dev): alleen datum en munt gaan de deur uit ---- */
let bezig = false;
async function koersen() {
  if (bezig) return; const mist = D.tx.filter(t => t.munt !== 'EUR' && !t.koers); if (!mist.length) return; bezig = true; let fout = 0;
  for (const k of [...new Set(mist.map(t => t.munt + '|' + t.datum))]) {
    const [munt, d] = k.split('|');
    try { const r = await fetch(`https://api.frankfurter.dev/v1/${d}?base=${munt}&symbols=EUR`); const j = await r.json(); const v = j.rates && j.rates.EUR; if (!v) throw 0; D.tx.forEach(t => { if (t.munt === munt && t.datum === d && !t.koers) { t.koers = v; t.koersBron = 'ECB ' + j.date; } }); }
    catch (e) { fout++; }
  }
  bezig = false; bewaar(); toon(); if (fout) meld('Niet alle wisselkoersen konden opgehaald worden. Vul ze zelf in bij Transacties, of probeer later opnieuw.');
}

/* ---- importeren ---- */
const dubbel = t => [t.datum, sleutelVan(t), t.soort, (+t.aantal).toFixed(6), (+t.bruto).toFixed(2)].join('|');
/* deze brokers houden de TOB zelf in (Beleggergids, december 2026); je kunt het altijd aanpassen bij Producten */
const HOUDT_IN = ['DEGIRO', 'Bolero', 'Keytrade', 'Saxo'];
function voegToe(lijst, bron, broker) {
  if (broker && !D.brokers[broker]) D.brokers[broker] = { houdtIn: HOUDT_IN.includes(broker) };
  const al = new Set(D.tx.map(dubbel)), r = { nieuw: 0, dubbel: 0, overig: {}, soort: {} };
  lijst.forEach(t => {
    if (t.overig) { r.overig[t.overig] = (r.overig[t.overig] || 0) + 1; return; }
    if (!t.broker) t.broker = broker; const k = dubbel(t); if (al.has(k)) { r.dubbel++; return; }
    al.add(k); D.tx.push({ id: nieuwId(), ...t }); product(t); r.nieuw++; r.soort[t.soort] = (r.soort[t.soort] || 0) + 1;
  });
  r.broker = broker; return r;
}
const zin = r => `${r.broker ? `Broker: ${esc(r.broker)}${(D.brokers[r.broker] || {}).houdtIn ? ' (houdt de TOB zelf in, dus niets aan te geven)' : ''}. ` : ''}${r.nieuw ? `<b>${r.nieuw} nieuwe transacties</b> (${Object.entries(r.soort).map(([k, n]) => `${n} x ${SOORT[k].toLowerCase()}`).join(', ')})` : '<b>Geen nieuwe transacties</b>'}${r.dubbel ? `, ${r.dubbel} stonden er al` : ''}${Object.keys(r.overig).length ? `. Overgeslagen: ${Object.entries(r.overig).map(([k, n]) => `${n} x ${esc(k.toLowerCase())}`).join(', ')}` : ''}.`;
function resultaat(naam, html, fout) { laatste = `<div class="resultaat${fout ? ' fout' : ''}"><b>${esc(naam)}</b><br>${html}</div>` + laatste; const e = $('resultaten'); if (e) e.innerHTML = laatste; }

async function leesBestanden(files) {
  for (const f of files) {
    try {
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const regels = await pdfRegels(await f.arrayBuffer()), tekst = regels.map(r => r.i.map(i => i.s).join(' ')).join('\n'), tx = txUitPdfRegels(regels, f.name), namen = namenUitPdf(regels);
        tx.forEach(t => { if (!t.naam && namen[t.isin]) t.naam = namen[t.isin]; });
        Object.entries(namen).forEach(([k, v]) => { if (D.prod[k] && !D.prod[k].naam) D.prod[k].naam = v; });
        if (!tx.length) { resultaat(f.name, 'Ik vond geen tabel met transacties in deze PDF. Werkt het niet, exporteer dan een CSV bij je broker.', true); continue; }
        resultaat(f.name, zin(voegToe(tx, f.name, raadBroker(tekst + ' ' + f.name))));
      } else {
        const tekst = await f.text();
        if (/\.json$/i.test(f.name) || /^\s*\{/.test(tekst)) { herstel(tekst, f.name); continue; }
        const d = leesCsv(tekst), broker = raadBroker(tekst.slice(0, 2000) + ' ' + f.name);
        if (!d.rijen.length) { resultaat(f.name, 'Dit bestand is leeg of geen CSV.', true); continue; }
        if (kaartOk(d.kaart)) resultaat(f.name, zin(voegToe(txUitCsv(d, d.kaart, f.name), f.name, broker)));
        else await kiesKolommen(d, f.name, broker);
      }
    } catch (e) { console.error(e); resultaat(f.name, 'Dit bestand kon ik niet lezen: ' + esc(e.message || e), true); }
  }
  bewaar(); toon(); koersen();
}

/* CSV met onbekende kolommen: laat de gebruiker ze kiezen */
function kiesKolommen(d, naam, broker) {
  return new Promise(klaar => {
    const opties = sel => `<option value="">(geen)</option>` + d.kop.map((k, i) => `<option value="${i}"${sel === i ? ' selected' : ''}>${esc(k || 'kolom ' + (i + 1))} — ${esc(String((d.rijen[0] || [])[i] ?? '').slice(0, 24))}</option>`).join('');
    $('vorm').innerHTML = `<h2>Welke kolom is wat?</h2><p class="mut">${esc(naam)}: ik herken niet alle kolommen. Kies ze hieronder. Datum en een bedrag (of aantal en prijs) zijn nodig. Zonder kolom voor de soort is een negatief aantal een verkoop.</p><div class="raster">${Object.entries(VELDEN).map(([k, v]) => `<label>${v}<select name="${k}">${opties(d.kaart[k])}</select></label>`).join('')}</div><div class="knoppen"><button value="nee" formnovalidate>Overslaan</button><button class="prim" value="ja">Importeren</button></div>`;
    const f = $('vorm'); let af = false;
    $('venster').addEventListener('close', () => { if (!af) { af = true; resultaat(naam, 'Overgeslagen.', true); klaar(); } }, { once: true });
    f.onsubmit = e => {
      if (!e.submitter || e.submitter.value !== 'ja') return;
      const m = {}; Object.keys(VELDEN).forEach(k => { if (f.elements[k].value !== '') m[k] = +f.elements[k].value; });
      if (!kaartOk(m)) { e.preventDefault(); meld('Kies minstens de datum en een bedrag, of aantal en prijs.'); return; }
      af = true; resultaat(naam, zin(voegToe(txUitCsv(d, m, naam), naam, broker))); klaar();
    };
    $('venster').showModal();
  });
}

/* ---- exporteren en back-up ---- */
function bewaarBestand(naam, inhoud, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([inhoud], { type })); a.download = naam; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
function exporteer(soort) {
  if (soort === 'json') return bewaarBestand(`beleggingen-backup-${vandaag()}.json`, JSON.stringify({ app: 'beleggingen', versie: 1, ...D }, null, 1), 'application/json');
  const n = v => v === null || v === undefined ? '' : String(v).replace('.', ','), c = s => /[;"\n]/.test(s) ? `"${String(s).replace(/"/g, '""')}"` : s;
  const rijen = [['datum', 'soort', 'symbool', 'isin', 'naam', 'aantal', 'prijs', 'munt', 'bruto', 'wisselkoers', 'kosten', 'belasting', 'broker', 'tob'], ...D.tx.slice().sort((a, b) => a.datum.localeCompare(b.datum)).map(t => [t.datum, SOORT[t.soort], t.symbool, t.isin, naamVan(t), n(t.aantal), n(t.prijs), t.munt, n(t.bruto), n(t.koers), n(t.kosten), n(t.belasting), t.broker, n(tobTx(t))])];
  bewaarBestand(`transacties-${vandaag()}.csv`, '\ufeff' + rijen.map(r => r.map(x => c(x ?? '')).join(';')).join('\r\n'), 'text/csv');
}
function herstel(tekst, naam) {
  const q = JSON.parse(tekst); if (!q || !Array.isArray(q.tx)) throw Error('dit is geen back-up van deze app');
  if (D.tx.length && !confirm(`De back-up "${naam}" vervangt je huidige ${D.tx.length} transacties. Doorgaan?`)) return;
  D = { tx: q.tx, prod: q.prod || {}, brokers: q.brokers || {}, maanden: q.maanden || {} }; q.tx.forEach(product); bewaar(); toon();
  resultaat(naam, `Back-up teruggezet: ${q.tx.length} transacties.`);
}
const kies2 = document.createElement('input'); kies2.type = 'file'; kies2.accept = '.json'; kies2.id = 'bestand2'; kies2.hidden = true; document.body.appendChild(kies2);
kies2.onchange = async () => { const f = kies2.files[0]; kies2.value = ''; if (f) try { herstel(await f.text(), f.name); meld('Back-up teruggezet.'); } catch (e) { meld('Deze back-up kon ik niet lezen.'); } };

toon(); koersen();
