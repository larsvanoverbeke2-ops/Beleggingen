# Beleggingen

Houd je aankopen, verkopen en dividenden bij, en zie per maand hoeveel beurstaks (TOB) je moet aangeven. Gemaakt voor beleggers in België met een broker die de TOB niet zelf inhoudt, zoals Lightyear.

Open `index.html` in je browser. Er is geen installatie, account of server nodig.

## Wat je kunt doen

- **Transacties:** al je aankopen, verkopen en dividenden in een lijst, met de TOB en de TOB-status van elke transactie. Filter op type, periode of ticker. Wijzig of verwijder een transactie met de knoppen rechts.
- **Importeren:** sleep rekeningoverzichten als PDF (zoals die van Lightyear) of CSV-bestanden van je broker op de pagina. Een transactie die er al is, komt er niet dubbel bij. Herkent de app de kolommen van een CSV niet, dan kies je ze zelf.
- **Meerwaarden:** de meerwaardebelasting vanaf 2026 volgens FIFO, met de jaarlijkse vrijstelling en het fotomoment van 31/12/2025. Daaronder je open posities met de gemiddelde aankoopprijs.
- **TOB Tracker:** per maand de belastbare grondslag en de TOB per tarief, zoals je ze in MyMinfin invult, met de termijn. Vink een maand af als je ze betaald hebt. Kies per product de TOB-categorie en vink aan welke broker de TOB zelf inhoudt.
- Bedragen in dollar of een andere munt rekent de app om met de wisselkoers van de **Europese Centrale Bank** van die dag.
- Exporteer alles als **CSV** en maak een **back-up**.

## Tarieven (december 2026)

| Soort product | Tarief | Maximum per transactie |
| --- | --- | --- |
| Aandeel | 0,35% | € 1.600 |
| Kapitaliserend fonds, geregistreerd in België | 1,32% | € 4.000 |
| Kapitaliserend fonds, niet geregistreerd in België | 0,12% | € 1.300 |
| Uitkerend fonds of obligatie | 0,12% | € 1.300 |

Kijk het tarief van een fonds na op de lijst van de FSMA of met de [beurstaks-checker van Curvo](https://curvo.eu/nl/beurstaks-etf-checker/). Deze app geeft geen fiscaal advies.

## Privacy

Je bestanden worden alleen in je browser gelezen en nergens naartoe gestuurd. De transacties staan in de opslag van je browser. Alleen om een wisselkoers op te halen, stuurt de app een datum en een munt naar frankfurter.dev (koersen van de ECB).

## Bestanden

| Bestand | Inhoud |
| --- | --- |
| `index.html` | De pagina |
| `style.css` | De opmaak |
| `js/tob.js` | Tarieven, raden van het soort product en de termijn |
| `js/lezen.js` | PDF en CSV lezen |
| `js/app.js` | Het scherm |
| `lib/` | pdf.js van Mozilla (Apache-licentie) om PDF's te lezen |
