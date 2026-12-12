# Ceriels oefenbundel (online versie)

De pagina `index.html` werkt op GitHub Pages. Aanmelden en de voortgang lopen via Google Apps Script in een Google-spreadsheet.
In deze bestanden staan geen gebruikersnamen of wachtwoorden. Die zitten alleen als gezouten hash in de scripteigenschappen van Apps Script.

## 1. Spreadsheet en script
1. Maak een nieuwe Google-spreadsheet, bv. "Ceriels oefenbundel".
2. Kies Extensies → Apps Script, vervang de inhoud van `Code.gs` door `apps-script/Code.gs` en bewaar.
3. Kies Implementeren → Nieuwe implementatie → type Web-app. Kies Uitvoeren als **Ik** en Toegang **Iedereen**. Geef toestemming.
4. Kopieer de URL van de web-app (eindigt op `/exec`).

## 2. Gebruikers
Herlaad de spreadsheet. Je ziet nu het menu **Oefenbundel**:
- *Gebruiker toevoegen of wachtwoord wijzigen*: kies 1 voor een leerling (bv. ceriel) of 2 voor een meekijker (bv. papa). Een meekijker kan meerdere leerlingen volgen (bv. `ceriel, tibo`).
- *Gebruiker verwijderen*, *Overal afmelden*, *Gebruikers bekijken*.

## 3. Pagina
1. De URL van de web-app staat al in `index.html` (`const API_URL`). Maak je een nieuwe implementatie met een andere URL, pas hem daar dan aan.
2. Zet `index.html` in een GitHub-repo en zet Pages aan (Settings → Pages → branch main, map /root).

## Oude resultaten overzetten
Open de Claude-versie, ga naar Archief → 1ste middelbaar - examenperiode 1 → Rapport en klik op "Maak een code".
Meld je in de online versie aan als ceriel, open dezelfde archiefperiode → Rapport, en plak de code bij "Resultaten van de vorige link overzetten".

## Wat waar staat
- Blad `opslag <leerling>`: alle voortgang (in stukken van 40 000 tekens, niet aanpassen).
- Blad `Toetsen <leerling>`: leesbaar overzicht met vak en periode, datum, toets en score.
