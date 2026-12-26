/* Scherm: transacties, meerwaarden en TOB-tracker */
'use strict';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SOORT = { koop: 'Aankoop', verkoop: 'Verkoop', dividend: 'Dividend' }, PIJL = { koop: '↑', verkoop: '↓', dividend: '€' };
const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const eur = v => v === null || v === undefined ? '?' : v.toLocaleString('nl-BE', { style: 'currency', currency: 'EUR' });
const bedrag = (v, m) => v.toLocaleString('nl-BE', { style: 'currency', currency: m || 'EUR', maximumFractionDigits: 2 });
const getalNl = (v, d = 4) => (+v).toLocaleString('nl-BE', { minimumFractionDigits: v % 1 ? Math.min(d, 4) : 0, maximumFractionDigits: d });
const dag = s => { const [j, m, d] = s.split('-'); return `${d} ${MAANDEN[m - 1].slice(0, 3)} ${j}`; };
const dagLang = s => { const [j, m, d] = s.split('-'); return `${+d} ${MAANDEN[m - 1]} ${j}`; };
const maandNaam = m => { const [j, mo] = m.split('-'); return `${MAANDEN[mo - 1][0].toUpperCase() + MAANDEN[mo - 1].slice(1)} ${j}`; };
const vandaag = () => new Date().toISOString().slice(0, 10);
const nieuwId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const PEN = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zm17.7-10.2a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>';
const BAK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

/* ---- bewaren in de browser ---- */
const OPSLAG = 'beleggingen';
let D = { tx: [], prod: {}, brokers: {}, maanden: {}, foto: {} };
try { const q = JSON.parse(localStorage.getItem(OPSLAG)); if (q && Array.isArray(q.tx)) D = { ...D, ...q }; } catch (e) { }
const bewaar = () => { try { localStorage.setItem(OPSLAG, JSON.stringify(D)); } catch (e) { meld('Opslaan in de browser lukt niet. Maak een back-up.'); } };
let tab = 'tx', F = { type: '', periode: 'alle', van: '', tot: '', zoek: '' }, mwJaar = '';
let meldTijd; const meld = s => { $('melding').textContent = s; clearTimeout(meldTijd); meldTijd = setTimeout(() => $('melding').textContent = '', 6000); };

/* ---- rekenen ---- */
const sleutelVan = t => t.isin || t.symbool || t.naam || '?';
const prodVan = t => D.prod[sleutelVan(t)] || {};
const eurVan = t => t.munt === 'EUR' ? t.bruto : t.koers ? t.bruto * t.koers : null;
const kostEur = t => t.munt === 'EUR' ? t.kosten || 0 : (t.kosten || 0) * (t.koers || 0);
const handel = t => t.soort === 'koop' || t.soort === 'verkoop';
const ingehouden = t => !!(D.brokers[t.broker] || {}).houdtIn;
const telt = t => handel(t) && !ingehouden(t);
function tobTx(t) { if (!telt(t)) return 0; const b = eurVan(t); return b === null ? null : tobVan(b, prodVan(t).cat); }
const symVan = t => prodVan(t).symbool || t.symbool || '';
const naamVan = t => { const n = prodVan(t).naam || t.naam; return n && n !== symVan(t) ? n : symVan(t) ? '' : t.isin; };
const tarief = v => `${String(v).replace('.', ',')}%`;

function maanden() {
  const m = {}; D.tx.filter(telt).forEach(t => (m[t.datum.slice(0, 7)] = m[t.datum.slice(0, 7)] || []).push(t));
  return Object.entries(m).sort((a, b) => b[0].localeCompare(a[0])).map(([k, tx]) => {
    const per = {}; let tob = 0, mist = 0;
    tx.forEach(t => { const c = CAT[prodVan(t).cat], b = eurVan(t), v = tobTx(t); if (v === null) { mist++; return; } const r = per[c.tarief] = per[c.tarief] || { tarief: c.tarief, n: 0, basis: 0, tob: 0 }; r.n++; r.basis += b; r.tob += v; tob += v; });
    const deadline = termijn(k), dagen = Math.round((Date.parse(deadline) - Date.parse(vandaag())) / 864e5);
    return { k, tx, per: Object.values(per).sort((a, b) => a.tarief - b.tarief), tob: rond(tob), mist, klaar: !!(D.maanden[k] || {}).betaald, deadline, dagen };
  });
}
function status(t) {
  if (!handel(t)) return '';
  if (ingehouden(t)) return '<span class="st in">Ingehouden door broker</span>';
  const k = t.datum.slice(0, 7); if ((D.maanden[k] || {}).betaald) return '<span class="st klaar">Aangegeven</span>';
  return termijn(k) < vandaag() ? `<button class="st laat" data-naar="${k}">Te laat →</button>` : `<button class="st open" data-naar="${k}">In behandeling →</button>`;
}

/* meerwaarden volgens FIFO: de eerst gekochte stukken worden eerst verkocht.
   Voor stukken van voor 2026 telt de hoogste van de aankoopprijs en de koers op 31/12/2025 (fotomoment). */
function fifo() {
  const loten = {}, verkopen = [], open = {};
  D.tx.filter(handel).sort((a, b) => a.datum.localeCompare(b.datum) || (a.soort === 'koop' ? -1 : 1)).forEach(t => {
    const k = sleutelVan(t), q = loten[k] = loten[k] || [], b = eurVan(t);
    if (t.soort === 'koop') { if (t.aantal > 0) q.push({ datum: t.datum, aantal: t.aantal, per: ((b || 0) + kostEur(t)) / t.aantal, mist: b === null }); return; }
    let rest = t.aantal, kost = 0, foto = 0, mist = b === null;
    while (rest > 1e-9 && q.length) {
      const l = q[0], n = Math.min(rest, l.aantal), f = l.datum < '2026-01-01' && D.foto[k] > 0 ? Math.max(l.per, D.foto[k]) : l.per;
      kost += n * l.per; foto += n * f; if (l.mist) mist = true; l.aantal -= n; rest -= n; if (l.aantal <= 1e-9) q.shift();
    }
    const opbrengst = (b || 0) - kostEur(t);
    verkopen.push({ t, k, opbrengst, kost, basis: t.datum >= '2026-01-01' ? foto : kost, tekort: rest > 1e-6 ? rest : 0, mist, jaar: t.datum.slice(0, 4) });
  });
  verkopen.forEach(v => v.winst = v.opbrengst - v.basis);
  Object.entries(loten).forEach(([k, q]) => { const n = q.reduce((a, l) => a + l.aantal, 0); if (n > 1e-9) open[k] = { aantal: n, kost: q.reduce((a, l) => a + l.aantal * l.per, 0), oud: q.filter(l => l.datum < '2026-01-01').reduce((a, l) => a + l.aantal, 0), t: D.tx.find(t => sleutelVan(t) === k) }; });
  /* jaarlijkse vrijstelling: € 10.000, en € 1.000 extra per jaar dat je ze niet opgebruikt, tot € 15.000 */
  const jaren = {}; let extra = 0;
  [...new Set(verkopen.map(v => v.jaar))].filter(j => j >= '2026').sort().forEach(j => {
    const vs = verkopen.filter(v => v.jaar === j), plus = vs.reduce((a, v) => a + Math.max(0, v.winst), 0), min = vs.reduce((a, v) => a + Math.min(0, v.winst), 0), netto = Math.max(0, plus + min), vrij = 10000 + extra, gebruikt = Math.min(netto, vrij);
    jaren[j] = { plus, min, netto, vrij, gebruikt, mwb: rond((netto - gebruikt) * .1) };
    extra = Math.min(5000, extra + Math.min(1000, vrij - gebruikt));
  });
  return { verkopen, open, jaren };
}

/* ---- kaarten ---- */
const kaart = (b, s, c = '', k = '') => `<div class="kaart ${c}"><b>${b}</b>${k ? `<small>${k}</small>` : ''}<span>${s}</span></div>`;
function kaarten() {
  const m = maanden(), open = m.filter(x => !x.klaar && x.tob > 0), totOpen = rond(open.reduce((a, x) => a + x.tob, 0)), laat = open.some(x => x.dagen < 0);
  if (tab === 'tx') return kaart(D.tx.length, 'Transacties') + kaart(D.tx.filter(t => t.soort === 'koop').length, 'Aankopen') + kaart(D.tx.filter(t => t.soort === 'verkoop').length, 'Verkopen', 'geel') + kaart(eur(totOpen), 'TOB in behandeling', laat ? 'rood' : 'geel');
  if (tab === 'tob') { const v = open.slice().sort((a, b) => a.deadline.localeCompare(b.deadline))[0], j = vandaag().slice(0, 4); return kaart(eur(totOpen), 'TOB in behandeling', laat ? 'rood' : 'geel') + kaart(v ? dag(v.deadline) : 'Geen', v ? `Termijn ${maandNaam(v.k).toLowerCase()}` : 'Volgende termijn', v && v.dagen < 0 ? 'rood' : '') + kaart(eur(rond(m.filter(x => x.klaar && x.k.startsWith(j)).reduce((a, x) => a + x.tob, 0))), `Aangegeven in ${j}`, 'groen') + kaart(open.length, open.length === 1 ? 'Maand open' : 'Maanden open'); }
  const f = fifo(), j = mwJaar || Object.keys(f.jaren).pop() || vandaag().slice(0, 4), r = f.jaren[j] || { netto: 0, gebruikt: 0, vrij: 10000, mwb: 0 };
  return kaart(eur(rond(r.netto)), `Netto meerwaarden ${j}`) + kaart(`${eur(rond(r.gebruikt))}`, 'Gebruikte vrijstelling', '', `van ${eur(r.vrij)}`) + kaart(eur(r.mwb), 'Meerwaardebelasting (10%)', r.mwb ? 'rood' : 'groen') + kaart(Object.keys(f.open).length, 'Open posities');
}

function toon() {
  document.querySelectorAll('#segment button').forEach(b => { b.classList.toggle('aan', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); b.setAttribute('role', 'tab'); });
  $('kaarten').innerHTML = kaarten(); $('inhoud').innerHTML = { tx: txTab, mw: mwTab, tob: tobTab }[tab]();
}
$('segment').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; toon(); } };

const leeg = () => `<div class="paneel leeg"><p><b>Nog geen transacties.</b></p><p>Importeer een rekeningoverzicht (PDF of CSV) van je broker, of voeg een transactie zelf toe.</p><p><button class="knop prim" data-imp="1">Importeren</button></p></div>`;

/* ---- transacties ---- */
function inPeriode(d) {
  const nu = vandaag();
  if (F.periode === 'maand') return d.slice(0, 7) === nu.slice(0, 7);
  if (F.periode === '3m') { const x = new Date(); x.setMonth(x.getMonth() - 3); return d >= x.toISOString().slice(0, 10); }
  if (F.periode === 'jaar') return d.slice(0, 4) === nu.slice(0, 4);
  if (F.periode === 'eigen') return (!F.van || d >= F.van) && (!F.tot || d <= F.tot);
  return true;
}
function txTab() {
  if (!D.tx.length) return leeg();
  const z = F.zoek.toLowerCase(), lijst = D.tx.filter(t => (!F.type || t.soort === F.type) && inPeriode(t.datum) && (!z || [symVan(t), t.isin, naamVan(t), t.broker].join(' ').toLowerCase().includes(z))).sort((a, b) => b.datum.localeCompare(a.datum));
  const pil = (k, v) => `<button class="pil${F.periode === k ? ' aan' : ''}" data-periode="${k}">${v}</button>`;
  return `<div class="paneel"><div class="filters"><select id="ftype"><option value="">Alle types</option>${Object.entries(SOORT).map(([k, v]) => `<option value="${k}"${k === F.type ? ' selected' : ''}>${v}</option>`).join('')}</select>${pil('alle', 'Alle')}${pil('maand', 'Deze maand')}${pil('3m', 'Laatste 3M')}${pil('jaar', 'Dit jaar')}${pil('eigen', 'Aangepast ▾')}${F.periode === 'eigen' ? `<input type="date" id="fvan" value="${F.van}" aria-label="Van"><input type="date" id="ftot" value="${F.tot}" aria-label="Tot">` : ''}<input type="search" id="fzoek" placeholder="Filteren op ticker..." value="${esc(F.zoek)}"><button class="pil" data-wis-filter="1">✕ Wissen</button></div>
  <div class="scroll"><table><tr><th>Datum</th><th>Ticker</th><th>Type</th><th class="n">Aantal</th><th class="n verberg">Prijs</th><th class="n">Totaal</th><th class="n">TOB</th><th class="c verberg">TOB-status</th><th class="c">Acties</th></tr>
  ${lijst.map(t => `<tr><td>${dag(t.datum)}</td><td class="tk"><b>${esc(symVan(t) || t.isin || '?')}</b><small>${esc(naamVan(t) || t.broker)}</small></td><td class="type ${t.soort}"><i>${PIJL[t.soort]}</i>${SOORT[t.soort]}</td><td class="n">${t.aantal ? getalNl(t.aantal) : ''}</td><td class="n verberg">${t.prijs ? bedrag(t.prijs, t.munt) : ''}</td><td class="n"><b>${bedrag(t.bruto, t.munt)}</b>${t.munt !== 'EUR' ? `<br><small class="mut">${eur(eurVan(t) === null ? null : rond(eurVan(t)))}</small>` : ''}</td><td class="n">${handel(t) ? eur(tobTx(t)) : ''}</td><td class="c verberg">${status(t)}</td><td class="c" style="white-space:nowrap"><button class="ic pen" data-bewerk="${t.id}" title="Wijzigen" aria-label="Wijzigen">${PEN}</button><button class="ic bak" data-weg="${t.id}" title="Verwijderen" aria-label="Verwijderen">${BAK}</button></td></tr>`).join('') || '<tr><td colspan="9" class="leeg">Geen transacties met deze filters.</td></tr>'}</table></div>
  <div class="voet"><span class="mut">${lijst.length} van ${D.tx.length} transacties</span><span style="flex:1"></span><button class="knop klein" data-export="csv">CSV exporteren</button><button class="knop klein" data-export="json">Back-up maken</button><button class="knop klein" data-herstel="1">Back-up terugzetten</button><button class="knop klein weg" data-wis="1">Alles wissen</button></div></div>
  <p class="mut">Je gegevens staan alleen in deze browser. Maak af en toe een back-up, zeker voor je je browsergeschiedenis wist.</p>`;
}

/* ---- meerwaarden ---- */
function mwTab() {
  if (!D.tx.length) return leeg();
  const f = fifo(), jaren = [...new Set(f.verkopen.map(v => v.jaar))].sort().reverse(), j = mwJaar || jaren[0] || vandaag().slice(0, 4), vs = f.verkopen.filter(v => v.jaar === j), r = f.jaren[j];
  const oud = Object.entries(f.open).filter(([, o]) => o.oud > 1e-9).concat([...new Set(f.verkopen.filter(v => v.jaar >= '2026').map(v => v.k))].filter(k => !f.open[k] && D.tx.some(t => sleutelVan(t) === k && t.soort === 'koop' && t.datum < '2026-01-01')).map(k => [k, { t: D.tx.find(t => sleutelVan(t) === k) }]));
  return `<div class="uitleg"><p><b>Meerwaardebelasting vanaf 2026:</b> 10% op je netto meerwaarde boven de jaarlijkse vrijstelling van € 10.000. Gebruik je de vrijstelling niet op, dan komt er € 1.000 bij voor het volgende jaar, tot € 15.000. Minwaarden in hetzelfde jaar trekken je meerwaarden af.</p><p>De app rekent met FIFO: de stukken die je eerst kocht, verkoop je eerst. Dit is een schatting, geen fiscaal advies.</p></div>
  <div class="paneel"><header style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><h2>Verkopen</h2>${jaren.length ? `<select id="mwjaar" class="veld" style="width:auto">${jaren.map(x => `<option${x === j ? ' selected' : ''}>${x}</option>`).join('')}</select>` : ''}</header>
  ${vs.length ? `<div class="scroll"><table><tr><th>Datum</th><th>Ticker</th><th class="n">Aantal</th><th class="n">Verkoopwaarde</th><th class="n">Aankoopwaarde</th><th class="n">Meerwaarde</th></tr>${vs.map(v => `<tr><td>${dag(v.t.datum)}</td><td class="tk"><b>${esc(symVan(v.t) || v.k)}</b><small>${esc(naamVan(v.t))}</small></td><td class="n">${getalNl(v.t.aantal)}</td><td class="n">${eur(rond(v.opbrengst))}</td><td class="n">${eur(rond(v.basis))}${v.basis > v.kost + .005 ? '<br><small class="mut">fotomoment</small>' : ''}</td><td class="n" style="color:${v.winst < 0 ? 'var(--rood)' : 'var(--groen)'}"><b>${eur(rond(v.winst))}</b>${v.tekort ? `<br><span class="st let">${getalNl(v.tekort)} stuks zonder aankoop</span>` : ''}${v.mist ? '<br><span class="st let">wisselkoers ontbreekt</span>' : ''}</td></tr>`).join('')}
  ${r ? `<tfoot><tr><td colspan="5">Meerwaarden</td><td class="n">${eur(rond(r.plus))}</td></tr><tr><td colspan="5">Minwaarden</td><td class="n">${eur(rond(r.min))}</td></tr><tr><td colspan="5">Netto, min de vrijstelling van ${eur(r.vrij)}</td><td class="n">${eur(rond(r.netto - r.gebruikt))}</td></tr><tr><td colspan="5">Meerwaardebelasting (10%)</td><td class="n">${eur(r.mwb)}</td></tr></tfoot>` : `<tfoot><tr><td colspan="6" class="mut" style="font-weight:400">Verkopen van voor 2026 zijn niet belast.</td></tr></tfoot>`}</table></div>${vs.some(v => v.tekort) ? '<p class="mut">Voor sommige verkopen ontbreekt de aankoop. Importeer ook je oudere overzichten, anders telt de app die stukken als gratis gekregen.</p>' : ''}` : '<p class="mut">Geen verkopen in dit jaar.</p>'}</div>
  ${oud.length ? `<div class="paneel"><h2>Fotomoment 31/12/2025</h2><p class="mut">Voor stukken die je voor 2026 kocht, telt de koers op 31 december 2025 als aankoopprijs, als die hoger is. Zo betaal je geen belasting op winst van voor 2026. Vul de slotkoers in euro in.</p><div class="scroll"><table><tr><th>Ticker</th><th class="n">Stuks van voor 2026</th><th class="n">Koers 31/12/2025 (€)</th></tr>${oud.map(([k, o]) => `<tr><td class="tk"><b>${esc(symVan(o.t) || k)}</b><small>${esc(naamVan(o.t))}</small></td><td class="n">${o.oud ? getalNl(o.oud) : ''}</td><td class="n"><input class="veld foto" type="number" step="any" min="0" data-foto="${esc(k)}" value="${D.foto[k] || ''}" placeholder="0,00"></td></tr>`).join('')}</table></div></div>` : ''}
  <div class="paneel"><h2>Open posities</h2><p class="mut">Gemiddelde aankoopprijs in euro, kosten inbegrepen.</p>${Object.keys(f.open).length ? `<div class="scroll"><table><tr><th>Ticker</th><th class="n">Aantal</th><th class="n">Gem. prijs</th><th class="n">Aankoopwaarde</th></tr>${Object.entries(f.open).sort((a, b) => b[1].kost - a[1].kost).map(([k, o]) => `<tr><td class="tk"><b>${esc(symVan(o.t) || k)}</b><small>${esc(naamVan(o.t))}</small></td><td class="n">${getalNl(o.aantal)}</td><td class="n">${eur(rond(o.kost / o.aantal))}</td><td class="n">${eur(rond(o.kost))}</td></tr>`).join('')}<tfoot><tr><td colspan="3">Totaal</td><td class="n">${eur(rond(Object.values(f.open).reduce((a, o) => a + o.kost, 0)))}</td></tr></tfoot></table></div>` : '<p class="mut">Geen open posities.</p>'}</div>`;
}

/* ---- TOB-tracker ---- */
function tobTab() {
  if (!D.tx.length) return leeg();
  const m = maanden(), ks = [...new Set(D.tx.filter(handel).map(sleutelVan))], brokers = [...new Set(D.tx.map(t => t.broker).filter(Boolean))], nakijken = ks.filter(k => !(D.prod[k] || {}).zeker);
  return `<div class="uitleg"><p><b>Zo geef je de TOB aan.</b> Houdt je broker de beurstaks niet zelf in, zoals Lightyear, dan doe je de aangifte zelf via MyMinfin. Dat kan enkel nog digitaal. De termijn is de laatste werkdag van de tweede maand na de maand van de transactie.</p><p>Vul per tarief de belastbare grondslag en de taks in, betaal met de gestructureerde mededeling die MyMinfin je geeft, en vink de maand hieronder af.</p></div>
  ${nakijken.length ? `<div class="uitleg geel"><p><b>Kijk het tarief na van ${nakijken.length === 1 ? '1 product' : nakijken.length + ' producten'}</b> in de lijst onderaan: de app heeft het geraden.</p></div>` : ''}
  <div class="paneel"><header style="display:flex;justify-content:space-between;align-items:center"><h2>Aangifte per maand</h2><button class="knop klein niet-print" data-print="1">Afdrukken / PDF</button></header>
  ${m.length ? m.map(x => {
    const st = x.klaar ? ['', '<span class="st klaar">Aangegeven</span>'] : x.dagen < 0 ? ['laat', `<span class="st laat">Termijn ${-x.dagen} dagen voorbij</span>`] : x.dagen <= 14 ? ['bijna', `<span class="st let">Nog ${x.dagen} dagen</span>`] : ['', '<span class="st open">In behandeling</span>'];
    return `<section class="maand ${st[0]}" id="m${x.k}"><header><div><h2 style="font:600 17px Georgia,serif;margin:0">${maandNaam(x.k)}</h2><span class="mut">Uiterlijk op <b>${dagLang(x.deadline)}</b></span></div>${st[1]}<span class="som">${eur(x.tob)}</span></header>
    ${x.mist ? `<p><span class="st let">Van ${x.mist} transactie${x.mist > 1 ? 's' : ''} ontbreekt de wisselkoers</span></p>` : ''}
    <div class="scroll"><table><tr><th>Tarief</th><th class="n">Transacties</th><th class="n">Belastbare grondslag</th><th class="n">TOB</th></tr>${x.per.map(r => `<tr><td>${tarief(r.tarief)}</td><td class="n">${r.n}</td><td class="n">${eur(rond(r.basis))}</td><td class="n">${eur(rond(r.tob))}</td></tr>`).join('')}<tfoot><tr><td>Totaal te betalen</td><td class="n">${x.tx.length - x.mist}</td><td class="n">${eur(rond(x.per.reduce((a, r) => a + r.basis, 0)))}</td><td class="n">${eur(x.tob)}</td></tr></tfoot></table></div>
    <details><summary>Bekijk de transacties</summary><div class="scroll"><table><tr><th>Datum</th><th>Ticker</th><th>Type</th><th class="n">Tarief</th><th class="n">Bedrag</th><th class="n">TOB</th></tr>${x.tx.map(t => `<tr><td>${dag(t.datum)}</td><td class="tk"><b>${esc(symVan(t))}</b><small>${esc(naamVan(t))}</small></td><td class="type ${t.soort}"><i>${PIJL[t.soort]}</i>${SOORT[t.soort]}</td><td class="n">${tarief(CAT[prodVan(t).cat].tarief)}</td><td class="n">${eur(eurVan(t) === null ? null : rond(eurVan(t)))}</td><td class="n">${eur(tobTx(t))}</td></tr>`).join('')}</table></div></details>
    <p class="niet-print" style="margin:10px 0 0"><label class="vink"><input type="checkbox" data-betaald="${x.k}"${x.klaar ? ' checked' : ''}> Aangegeven en betaald</label></p></section>`;
  }).join('') : '<p class="mut">Geen aankopen of verkopen waarop je zelf TOB moet aangeven.</p>'}</div>
  <div class="paneel"><h2>Tarief per product</h2><p class="mut">Aandelen 0,35% (max. € 1.600), kapitaliserende fondsen geregistreerd in België 1,32% (max. € 4.000), andere fondsen en obligaties 0,12% (max. € 1.300). Het maximum geldt per transactie. Kijk een fonds na op de lijst van de FSMA of met de link.</p>
  <div class="scroll"><table><tr><th>Ticker</th><th>TOB-categorie</th><th class="n">Tarief</th><th></th></tr>${ks.map(k => { const p = D.prod[k] || {}; return `<tr><td class="tk"><b>${esc(p.symbool || k)}</b><small>${esc(p.naam || '')}${p.naam ? ' · ' : ''}${esc(k)}</small></td><td><select class="veld" data-cat="${esc(k)}">${Object.entries(CAT).map(([c, v]) => `<option value="${c}"${c === p.cat ? ' selected' : ''}>${v.naam}</option>`).join('')}</select>${p.zeker ? '' : '<br><span class="st let" style="margin-top:4px">Geraden: kijk na</span>'}</td><td class="n">${tarief(CAT[p.cat].tarief)}</td><td class="n" style="white-space:nowrap">${/^[A-Z]{2}[A-Z0-9]{10}$/.test(k) ? `<a href="https://curvo.eu/nl/beurstaks-etf-checker/${k.toLowerCase()}" target="_blank" rel="noopener">Nakijken</a>` : ''}${p.zeker ? '' : ` <button class="knop klein" data-zeker="${esc(k)}">Klopt</button>`}</td></tr>`; }).join('')}</table></div></div>
  <div class="paneel"><h2>Brokers</h2><p class="mut">Vink aan welke broker de TOB zelf inhoudt. Die transacties tellen dan niet mee in je aangifte.</p>${brokers.length ? brokers.map(b => `<p><label class="vink"><input type="checkbox" data-broker="${esc(b)}"${(D.brokers[b] || {}).houdtIn ? ' checked' : ''}> ${esc(b)} houdt de TOB zelf in</label></p>`).join('') : '<p class="mut">Je transacties hebben nog geen broker.</p>'}</div>`;
}

/* ---- klikken en invullen ---- */
$('nieuw').onclick = () => bewerk(null);
$('importeer').onclick = () => openImport();
$('inhoud').addEventListener('click', e => {
  const d = e.target.closest('[data-imp],[data-bewerk],[data-weg],[data-export],[data-herstel],[data-wis],[data-print],[data-zeker],[data-periode],[data-wis-filter],[data-naar]'); if (!d) return;
  const ds = d.dataset;
  if (ds.imp) openImport();
  else if (ds.bewerk) bewerk(D.tx.find(t => t.id === ds.bewerk));
  else if (ds.weg) { if (confirm('Deze transactie verwijderen?')) { D.tx = D.tx.filter(t => t.id !== ds.weg); bewaar(); toon(); meld('Transactie verwijderd.'); } }
  else if (ds.export) exporteer(ds.export);
  else if (ds.herstel) kies2.click();
  else if (ds.wis) { if (confirm('Alle transacties en instellingen wissen? Maak eerst een back-up als je ze wilt houden.')) { D = { tx: [], prod: {}, brokers: {}, maanden: {}, foto: {} }; bewaar(); toon(); meld('Alles is gewist.'); } }
  else if (ds.print) print();
  else if (ds.zeker) { D.prod[ds.zeker].zeker = true; bewaar(); toon(); }
  else if (ds.periode) { F.periode = ds.periode; toon(); }
  else if (ds.wisFilter) { F = { type: '', periode: 'alle', van: '', tot: '', zoek: '' }; toon(); }
  else if (ds.naar) { tab = 'tob'; toon(); const s = $('m' + ds.naar); if (s) s.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
});
$('inhoud').addEventListener('change', e => {
  const i = e.target, ds = i.dataset;
  if (ds.betaald) { D.maanden[ds.betaald] = { ...(D.maanden[ds.betaald] || {}), betaald: i.checked }; bewaar(); toon(); }
  else if (ds.cat) { D.prod[ds.cat] = { ...D.prod[ds.cat], cat: i.value, zeker: true }; bewaar(); toon(); meld('Tarief aangepast. De TOB is opnieuw berekend.'); }
  else if (ds.broker) { D.brokers[ds.broker] = { houdtIn: i.checked }; bewaar(); toon(); }
  else if (ds.foto !== undefined) { const v = getal(i.value); if (v > 0) D.foto[ds.foto] = v; else delete D.foto[ds.foto]; bewaar(); toon(); }
  else if (i.id === 'ftype') { F.type = i.value; toon(); }
  else if (i.id === 'fvan' || i.id === 'ftot') { F[i.id.slice(1)] = i.value; toon(); }
  else if (i.id === 'mwjaar') { mwJaar = i.value; toon(); }
});
$('inhoud').addEventListener('input', e => { if (e.target.id === 'fzoek') { F.zoek = e.target.value; const p = e.target.selectionStart; toon(); const z = $('fzoek'); z.focus(); z.setSelectionRange(p, p); } });

/* ---- transactie toevoegen of wijzigen ---- */
function bewerk(t) {
  const n = !t; t = t || { datum: vandaag(), soort: 'koop', munt: 'EUR', aantal: '', prijs: '', bruto: '', kosten: 0, broker: (D.tx[D.tx.length - 1] || {}).broker || '' };
  const p = n ? {} : prodVan(t), veld = (k, label, type = 'text', v = t[k]) => `<label>${label}<input name="${k}" type="${type}" value="${esc(v ?? '')}"${type === 'number' ? ' step="any" min="0"' : ''}></label>`;
  $('vorm').innerHTML = `<h2>${n ? 'Transactie toevoegen' : 'Transactie wijzigen'}</h2><div class="raster">
    ${veld('datum', 'Datum', 'date')}<label>Type<select name="soort">${Object.entries(SOORT).map(([k, v]) => `<option value="${k}"${k === t.soort ? ' selected' : ''}>${v}</option>`).join('')}</select></label>${veld('broker', 'Broker')}
    ${veld('symbool', 'Ticker', 'text', symVan(t))}${veld('naam', 'Naam van het product', 'text', naamVan(t))}${veld('isin', 'ISIN (optioneel)')}
    ${veld('aantal', 'Aantal', 'number')}${veld('prijs', 'Prijs per stuk', 'number')}${veld('bruto', 'Totaalbedrag', 'number')}
    <label>Munt<select name="munt">${['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'JPY', 'SEK', 'DKK', 'NOK', 'AUD'].map(m => `<option${m === t.munt ? ' selected' : ''}>${m}</option>`).join('')}</select></label>${veld('koers', 'Wisselkoers naar euro', 'number')}${veld('kosten', 'Kosten', 'number')}
    <label class="breed">TOB-categorie<select name="cat"><option value="">Automatisch</option>${Object.entries(CAT).map(([c, v]) => `<option value="${c}"${c === p.cat && p.zeker ? ' selected' : ''}>${v.naam} (${tarief(v.tarief)})</option>`).join('')}</select></label>
    <p class="mut breed" style="margin:0">Laat het totaal leeg, dan rekent de app aantal x prijs. Laat de wisselkoers leeg, dan haalt de app de koers van die dag op.</p></div>
    <div class="knoppen"><button value="nee" class="knop" formnovalidate>Annuleren</button><button class="knop prim" value="ja">Opslaan</button></div>`;
  const f = $('vorm');
  f.onsubmit = e => {
    if (!e.submitter || e.submitter.value !== 'ja') return;
    const v = k => f.elements[k].value.trim(), g = k => getal(v(k)) || 0, munt = v('munt'), aantal = g('aantal'), prijs = g('prijs'), bruto = g('bruto') || aantal * prijs;
    if (!datum(v('datum')) || !bruto && v('soort') !== 'dividend' || !(v('isin') || v('symbool') || v('naam'))) { e.preventDefault(); meld('Vul een datum, een ticker of naam, en een bedrag (of aantal en prijs) in.'); return; }
    const nieuw = { ...t, id: t.id || nieuwId(), datum: datum(v('datum')), soort: v('soort'), broker: v('broker'), isin: v('isin').toUpperCase(), symbool: v('symbool'), naam: v('naam'), aantal, prijs: prijs || (aantal ? bruto / aantal : 0), bruto, munt, koers: munt === 'EUR' ? 1 : g('koers') || null, kosten: g('kosten'), bron: t.bron || 'Zelf ingevuld' };
    if (n) D.tx.push(nieuw); else D.tx[D.tx.findIndex(x => x.id === t.id)] = nieuw;
    product(nieuw); const k = sleutelVan(nieuw); if (v('cat')) D.prod[k] = { ...D.prod[k], cat: v('cat'), zeker: true };
    if (!n && v('symbool')) D.prod[k].symbool = v('symbool'); if (!n && v('naam')) D.prod[k].naam = v('naam');
    bewaar(); toon(); meld(n ? 'Transactie toegevoegd.' : 'Transactie aangepast.'); koersen();
  };
  $('venster').showModal();
}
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
  bezig = false; bewaar(); toon(); if (fout) meld('Niet alle wisselkoersen konden opgehaald worden. Vul ze zelf in bij de transactie, of probeer later opnieuw.');
}

/* ---- importeren ---- */
let laatste = '';
function openImport() {
  $('impinhoud').innerHTML = `<h2>Importeren</h2><div id="drop" tabindex="0" role="button"><b>Sleep je bestanden hierheen</b>of klik om te kiezen. PDF-rekeningoverzichten (zoals Lightyear), CSV-bestanden van je broker of een back-up van deze app.</div><input type="file" id="bestand" multiple accept=".pdf,.csv,.txt,.json" hidden><div id="resultaten">${laatste}</div>
  <ul class="mut" style="padding-left:18px"><li>Je bestanden worden alleen in je browser gelezen. Ze gaan nergens naartoe en worden niet bewaard, alleen de transacties.</li><li>Een transactie die er al is, komt er niet dubbel bij. Overlappende overzichten zijn dus geen probleem.</li><li>Stortingen, opnames en omwisselingen van munten worden overgeslagen: daar is geen TOB op.</li><li>Bedragen in een andere munt rekent de app om met de koers van de ECB van die dag. Alleen de datum en de munt worden daarvoor verstuurd.</li></ul><div class="knoppen"><button class="knop prim" id="impklaar">Klaar</button></div>`;
  $('impvenster').showModal();
}
$('impvenster').addEventListener('click', e => { if (e.target.closest('#drop')) $('bestand').click(); if (e.target.id === 'impklaar') $('impvenster').close(); });
$('impvenster').addEventListener('change', e => { if (e.target.id === 'bestand') { leesBestanden([...e.target.files]); e.target.value = ''; } });
document.addEventListener('keydown', e => { if (e.target.id === 'drop' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('bestand').click(); } });
['dragover', 'dragenter'].forEach(n => document.addEventListener(n, e => { e.preventDefault(); if (!$('impvenster').open) openImport(); const d = $('drop'); if (d) d.classList.add('over'); }));
document.addEventListener('dragleave', e => { const d = $('drop'); if (d && !e.relatedTarget) d.classList.remove('over'); });
document.addEventListener('drop', e => { e.preventDefault(); const d = $('drop'); if (d) d.classList.remove('over'); if (e.dataTransfer.files.length) leesBestanden([...e.dataTransfer.files]); });

const dubbel = t => [t.datum, sleutelVan(t), t.soort, (+t.aantal).toFixed(6), (+t.bruto).toFixed(2)].join('|');
/* deze brokers houden de TOB zelf in (Beleggergids, december 2026); je kunt het altijd aanpassen bij de TOB Tracker */
const HOUDT_IN = ['DEGIRO', 'Bolero', 'Keytrade', 'Saxo'];
function voegToe(lijst, bron, broker) {
  if (broker && !D.brokers[broker]) D.brokers[broker] = { houdtIn: HOUDT_IN.includes(broker) };
  const al = new Set(D.tx.map(dubbel)), r = { nieuw: 0, dubbel: 0, overig: {}, soort: {}, broker };
  lijst.forEach(t => {
    if (t.overig) { r.overig[t.overig] = (r.overig[t.overig] || 0) + 1; return; }
    if (!t.broker) t.broker = broker; const k = dubbel(t); if (al.has(k)) { r.dubbel++; return; }
    al.add(k); D.tx.push({ id: nieuwId(), ...t }); product(t); r.nieuw++; r.soort[t.soort] = (r.soort[t.soort] || 0) + 1;
  });
  return r;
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
    $('vorm').innerHTML = `<h2>Welke kolom is wat?</h2><p class="mut">${esc(naam)}: ik herken niet alle kolommen. Kies ze hieronder. Datum en een bedrag (of aantal en prijs) zijn nodig. Zonder kolom voor het type is een negatief aantal een verkoop.</p><div class="raster">${Object.entries(VELDEN).map(([k, v]) => `<label>${v}<select name="${k}">${opties(d.kaart[k])}</select></label>`).join('')}</div><div class="knoppen"><button value="nee" class="knop" formnovalidate>Overslaan</button><button class="knop prim" value="ja">Importeren</button></div>`;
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
  const rijen = [['datum', 'soort', 'symbool', 'isin', 'naam', 'aantal', 'prijs', 'munt', 'bruto', 'wisselkoers', 'kosten', 'belasting', 'broker', 'tob'], ...D.tx.slice().sort((a, b) => a.datum.localeCompare(b.datum)).map(t => [t.datum, SOORT[t.soort], symVan(t), t.isin, naamVan(t), n(t.aantal), n(t.prijs), t.munt, n(t.bruto), n(t.koers), n(t.kosten), n(t.belasting), t.broker, n(tobTx(t))])];
  bewaarBestand(`transacties-${vandaag()}.csv`, '\ufeff' + rijen.map(r => r.map(x => c(x ?? '')).join(';')).join('\r\n'), 'text/csv');
}
function herstel(tekst, naam) {
  const q = JSON.parse(tekst); if (!q || !Array.isArray(q.tx)) throw Error('dit is geen back-up van deze app');
  if (D.tx.length && !confirm(`De back-up "${naam}" vervangt je huidige ${D.tx.length} transacties. Doorgaan?`)) return;
  D = { tx: q.tx, prod: q.prod || {}, brokers: q.brokers || {}, maanden: q.maanden || {}, foto: q.foto || {} }; q.tx.forEach(product); bewaar(); toon();
  resultaat(naam, `Back-up teruggezet: ${q.tx.length} transacties.`);
}
const kies2 = document.createElement('input'); kies2.type = 'file'; kies2.accept = '.json'; kies2.hidden = true; document.body.appendChild(kies2);
kies2.onchange = async () => { const f = kies2.files[0]; kies2.value = ''; if (f) try { herstel(await f.text(), f.name); meld('Back-up teruggezet.'); } catch (e) { meld('Deze back-up kon ik niet lezen.'); } };

toon(); koersen();
