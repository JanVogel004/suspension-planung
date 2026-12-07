# SYSTEMDOKUMENTATION: Suspension Planung WebApp

> **Hinweis für zukünftige Entwickler & KIs / LLMs:**  
> Dieses Dokument beschreibt die gesamte Architektur, Datenstrukturen, Business-Logik, Abhängigkeiten und Eigenheiten der **Suspension Planung WebApp**. Es dient als vollständige Wissensbasis, damit jede KI oder jeder Entwickler ohne Vorwissen sofort an diesem Codebase weiterarbeiten, Fehler beheben und Features ergänzen kann.

---

## 1. Projektübersicht & Zweck

- **Projekt:** Suspension-Planung & Fertigungs-Tracking für ein Formula Student / Racing Team (CT Motorsport).
- **Technologie-Stack:** 
  - Frontend: Vanilla HTML5, Vanilla CSS3 (Custom Properties), Vanilla JavaScript (ES6+).
  - Backend / Datenbank: **Supabase REST API (PostgREST)** direkt aus dem Frontend per `fetch()`.
  - Externe Bibliotheken: Google Fonts (`Inter`), Font Awesome 6.4.0 (Icons via CDN). Keine Node-Build-Tools, kein Webpack/Vite notwendig.
- **Speicherort:** `c:\Users\vogel\OneDrive - mci4me.at\Dokumente\111_CTM\Suspension\WebApp_Planung\`
- **Git-Repository:** `https://github.com/JanVogel004/suspension-planung.git` (Branch: `main`)

---

## 2. Dateistruktur

```text
WebApp_Planung/
├── index.html               # Zentrale HTML-Datei (Modale, Nav, Tabs, Layout)
├── script.js                # Komplette Frontend-Logik (~2800 Zeilen)
├── style.css                # Gesamtes Styling & Theme (~870 Zeilen)
├── PROJECT_DOCUMENTATION.md # Diese Dokumentation
│
├── backup_tools/            # Alle Backup-Werkzeuge & Automatisierungsskripte
│   ├── auto_backup.ps1      # Automatisches Backup via PowerShell (Supabase REST -> JSON)
│   ├── auto_backup.py       # Automatisches Backup via Python
│   ├── run_backup.bat       # Starter für auto_backup.py
│   └── run_backup_silently.vbs # Silent VBScript-Wrapper (ohne Konsolenfenster)
│
├── backups/
│   └── auto/                # Automatisch abgelegte JSON-Backups (letzte 30 Tage)
│
├── .gitignore               # Ignoriert generierte Backup-JSONs & Caches
└── old_local/               # ARCHIV: Frühere lokale Flask/CSV-Version (nicht aktiv)
    ├── app.py
    ├── bauteile.csv
    ├── lieferanten.csv
    ├── normteile.csv
    └── Start_Suspension_Planung.bat
```

---

## 3. Backend & Datenbank (Supabase)

### 3.1 REST-Endpunkt
- **Base URL:** `https://dxxizztzvwnlwruxwmrw.supabase.co/rest/v1`
- **Authentifizierung:** `apikey` und `Authorization: Bearer <ANON_KEY>` (im Header über `getAuthHeaders()` in `script.js`).
- **Tabellen in Supabase:**
  1. `bauteile`: Enthält alle Fertigungsbauteile und Baugruppenzuordnungen.
  2. `lieferanten`: Lieferantendatenbank inkl. Fertigungsverfahren und Kooperation.
  3. `normteile`: Schrauben, Lager, Buchsen, Normkomponenten inkl. Lagerbestand.

### 3.2 Speicher- & Synchronisationsmuster (`saveData`)
- `saveData()` arbeitet mit einem **nicht-destruktiven, zeilenbasierten Diff-Sync per UUID** (paralleles Arbeiten mehrerer Benutzer möglich):
  1. Gezieltes `DELETE FROM {table}?id=eq.{uuid}` ausschließlich für Zeilen, die dieser Benutzer aktiv gelöscht hat (`explicitDeletedIds`).
  2. `POST {table}` ausschließlich für neu angelegte Zeilen ohne `id`.
  3. `PATCH {table}?id=eq.{uuid}` ausschließlich für Zeilen, deren Werte sich gegenüber dem Lade-Snapshot (`serverBaseline`) verändert haben.
- **Vorteil:** Zwei Teammitglieder können gleichzeitig an unterschiedlichen Bauteilen/Lieferanten arbeiten, ohne sich gegenseitig zu überschreiben, und bestehende Supabase-UUIDs bleiben dauerhaft stabil (1:1-Verknüpfung zu OpenProject `ct9 Suspension`).
- **Sicherheitsstopp:** Falls `bauteileData.length === 0`, wird das Speichern blockiert, um versehentliches Löschen zu verhindern.
- Leere Strings bei Datum-Spalten werden vor dem Senden explizit auf `null` gemappt, um Supabase-Formatierungsfehler zu vermeiden.

---

## 4. Authentifizierung & Rollen

- **Mechanismus:** Clientseitige Session (`sessionStorage`).
- **Passwort:** `'suspension'`
- **Modi:**
  1. **Bearbeitungsmodus (`suspension_auth = 'true'`):** Voller Zugriff, Bearbeitung, Speichern möglich.
  2. **Nur-Lesen-Modus (`suspension_readonly = 'true'`):** 
     - Setzt CSS-Klasse `read-only` auf `<body>`.
     - Blendet alle Add-, Delete- und Speichern-Buttons per `display: none !important` aus.
     - Deaktiviert Formular-Inputs per `pointer-events: none`.
     - Der Tab **Lieferanten** ist im Nur-Lesen-Modus komplett gesperrt und ausgeblendet.

---

## 5. Datenmodelle & Schemata

### 5.1 Tabelle: `bauteile`
Ein Datensatz repräsentiert ein Bauteil. Standard-Spalten (`isStandardBCol`):
- `Bauteil-Name` (String, Primärer Name)
- `Baugruppe` (z. B. Wheel Assembly, Wishbones, Steering, Uprights)
- `Unterbaugruppe` (Sub-Baugruppe innerhalb der Baugruppe)
- `Unterbaugruppen-Status` (`Ausstehend`, `Im Lager`, `Assembled`, `Montiert`)
- `Fertiger / Firma` (Name des Partners / "Eigenfertigung")
- `Verantwortlich` (Teammitglied)
- `Dringlichkeit` (`Hoch`, `Mittel`, `Niedrig`)
- `Status` (Phasenstatus, siehe unten)
- `Assembly Zeit` (Tage, Zahl)
- `Montage Zeit` (Tage, Zahl)
- `Fertigungsdauer` (Tage, Zahl)
- `Kontrollzeit & Puffer` (Tage, Zahl)
- `Notizen` (Freitext / Langtext)
- `Benötigte Normteile` (JSON-String, siehe Kapitel 6)
- `Fix Abschickdatum` (Optionales Datum, Typ `date` – fixiert Spät. Abschickdatum)
- `Fix Lieferdatum` (Optionales Datum, Typ `date` – fixiert Spät. Lieferdatum)

#### Status-Werte (in logischer Reihenfolge):
1. `Nicht begonnen`
2. `Designing`
3. `Fertigungszeichnung`
4. `Kontrolle`
5. `Zu bestellen`
6. `Bestellt`
7. `In Fertigung`
8. `In Lieferung`
9. `Im Lager`
10. `Assembled`
11. `Fertig montiert`

### 5.2 Tabelle: `normteile`
Standard-Spalten (`isStandardNCol`):
- `Normteil Name` (z. B. "DIN 912 M6x25")
- `Kategorie` (z. B. "Schrauben", "Muttern", "Lager")
- `Beschreibung / Norm`
- `Shop Link`
- `Bestand` (Aktueller Lagerbestand, Zahl)
- `Geprüft am (Datum)`
- `Bestellte Stückzahl (Zahl)`
- `Bestellt am (Datum)`
- `Angekommen (Check)` (`true` / `false` / Checkbox)

### 5.3 Tabelle: `lieferanten`
Standard-Spalten (`isStandardLCol`):
- `Fertigungsverfahren` (z. B. 5-Achs-Fräsen, Drehen, Laserschneiden)
- `Firma (Fertiger)`
- `Status Saison` (4-Stufen-Status direkt hinter der Firma: `⚪ Offen`, `⏳ Angefragt`, `✅ Bestätigt`, `❌ Abgesagt`; mit Farbcodierung, Quick-Filter-Pills `Alle | Bestätigt | Angefragt | Abgesagt | Offen`, Zähler-Badge im Sponsoren-Header `[✔ X Bestätigt | ⏳ Y Angefragt | ❌ Z Abgesagt]` und abwärtskompatibler Synchronisation)
- `Zusammenarbeit` (Ampel: `""`, `Zufrieden`, `Können mehr machen`, `Wollen weniger machen`)
- `Typ` (`Sponsoren`, `Zulieferer`, `Mögliche Sponsoren`, `Sonstige`)
- `Teile / Komponenten (ct8)`
- `Email`
- `Webseite`
- `Notizen` / `Kontakt & Notizen`

### 5.4 Dynamische Spalten & Typ-Suffixe
Spalten können dynamisch hinzugefügt werden. Der Spaltentyp wird über Suffixe im Spaltennamen gesteuert:
- `(Datum)`, `date`, `deadline` -> HTML `<input type="date">`
- `(Zahl)`, `bestand` -> HTML `<input type="number">`
- `(Langtext)`, `notiz`, `beschreibung` -> `<textarea>` (Doppelklick öffnet Großeditor)
- `(Check)` -> Checkbox
- Bei der Tabellenanzeige wird das Suffix mit `displayCol(col)` für den Benutzer ausgeblendet.

---

## 6. Business-Logik & Berechnungen

### 6.1 "Benötigte Normteile" Verknüpfung
In `bauteile['Benötigte Normteile']` wird ein JSON-Array serialisiert gespeichert:
```json
[
  { "cat": "Schrauben", "name": "M6x25 DIN 912", "qty": 4 },
  { "cat": "Muttern", "name": "M6 Sicherungsmutter", "qty": 4 }
]
```
- In der **Normteile-Tabelle** ermittelt das Script dynamisch über alle Bauteile hinweg:
  - Wie viele Stück insgesamt im gesamten Fahrzeug benötigt werden (`totalQty`).
  - In welchen Bauteilen die Teile verbaut sind (inkl. Tooltip und Textsuche).
- **Normteile-Statuslogik:**
  - `ready` (Auf Vorrat): `totalQty <= Bestand` ODER `(totalQty <= Bestand + Bestellt && Angekommen)`
  - `ordered` (Bestellung unterwegs): `totalQty <= Bestand + Bestellt && !Angekommen`
  - `to_order` (Muss bestellt werden): `totalQty > Bestand + Bestellt`

### 6.2 Rückwärts- & Vorwärts-Terminberechnung (`calculateDates`) & Cloud-Zieldaten
- **Globaler Cloud-Sync:** `Rolling Chassis Target` und `Design Freeze` werden in Supabase mitgespeichert (über `<!--cfg:target|df-->` in `bauteile.Notizen`), sodass alle Teammitglieder identische Zieltermine sehen.
- **Zwei explizite Bauteil-Deadlines:**
  1. `Fix Abschickdatum`: Fixiert $dAbschick$; $dLiefer$ und $dTarget$ rechnen vorwärts, $dKontrolle$ rückwärts.
  2. `Fix Lieferdatum`: Fixiert $dLiefer$; $dAbschick$ (inkl. `Fertigungsdauer / Lieferzeit`) und $dKontrolle$ rechnen rückwärts, $dTarget$ rechnet vorwärts.
  *(Sind beide ausgefüllt, werden beide fix übernommen; ist keines ausgefüllt, rechnet alles rückwärts vom globalen `targetDate`.)*

### 6.3 Kritische Bauteile & Ampelsystem
- **Kritisch (Design):** Status in (`Nicht begonnen`, `Designing`, `Fertigungszeichnung`, `Kontrolle`) und Kontrolldatum liegt innerhalb der nächsten **7 Tage** (oder ist überfällig).
- **Kritisch (Bestellung):** Status `Zu bestellen` und `Spät. Abschickdatum` liegt innerhalb der nächsten **7 Tage** (oder ist überfällig).
- **Kritisch (Lieferung):** Status in (`Bestellt`, `In Fertigung`, `In Lieferung`) und `Spät. Lieferdatum` ist überfällig (`< heute`).
- **Überfällig:** $diffDays < 0$ (Rote Kennzeichnung).
- **Gefährdet:** $0 \le diffDays \le 7$ Tage (Gelbe Kennzeichnung).

---

## 7. Wichtige UI-Features & Modale

1. **Dashboard-Kacheln mit Direktsprung & Modalen:**
   - **Gesamtfortschritt (`calculateWeightedProgress`):** Gewichtete Statusberechnung (*Nicht begonnen = 0%*, *Designing = 10%*, *Fertigungszeichnung = 25%*, *Kontrolle = 40%*, *Zu bestellen = 45%*, *Bestellt = 50%*, *In Fertigung = 60%*, *In Lieferung = 75%*, *Im Lager = 80%*, *Assembled = 90%*, *Fertig montiert = 100%*). Stellt den Gesamt-Prozentsatz als mehrfarbigen gestapelten Balken samt klickbarer Phasen-Legende dar.
   - **Status Übersicht:** Klick auf einen Status (z. B. *Designing*, *Bestellt*) öffnet `#statusModal`, gruppiert Bauteile nach Baugruppe, bietet Direktsprung zum Teil oder Tabellenfilterung (`#status:...`).
   - **Normteile Übersicht:** Klick auf *Muss bestellt werden*, *Bestellung unterwegs* oder *Auf Vorrat* öffnet `#normteileStatusModal`, gruppiert nach Kategorie, zeigt Fehlmengen und Verbauungen.
   - **Zu Bestellen (Bauteile & Normteile):** Beinhaltet Bauteile mit Status *Bestellt* (ganz oben platziert mit Hinweis „Wartet auf Bestätigung“) und *Zu bestellen* (mit Bestell-Deadline). Teile verbleiben hier, bis sie aktiv auf *In Fertigung* (oder *In Lieferung*) gesetzt werden.
   - **In Fertigung (Fertigung & Lieferung):** 6. Widget im Dashboard ("ganz hinten unten"). Listet alle Bauteile auf, die sich in Produktion/Lieferung befinden (*In Fertigung*, *In Lieferung*), mit aktuellem Status-Badge, Bestelldatum ("vor X Tagen") und voraussichtlichem Liefertermin. Sobald ein Teil *Im Lager* ist, verlässt es diese Liste.
   - **Zur Montage ready:** Enthält fertig assemblierten Unterbaugruppen sowie Einzelteile ohne Unterbaugruppe, die bereits *Im Lager* / *Assembled* sind.
   - **Unterbaugruppen Lager-Ampel:** Zeigt an, wie viele Teile einer Unterbaugruppe fehlen (rot) bzw. ob alle Teile im Lager sind (grün).
2. **Such- & Filtersyntax:**
   - Planung: Freitext oder `#status:Designing`, `#status:Zu bestellen`, `#status:Bestellt`, `#kritisch`
   - Normteile: Freitext oder `#to_order`, `#ordered`, `#ready`, `#missing`
3. **Gantt-Chart (`renderGanttChart`):**
   - Gruppiert nach Baugruppen mit Phasen: CAD (Lila), Kontrolle (Gelb), Fertigung (Blau), Assembly (Grün).
   - Enthält Linien für **Heute** (rot), **Design Freeze** (grün gestrichelt) und **Rolling Chassis Target** (grün gestrichelt).
   - Skalierung: Umschaltbar zwischen Wochen- und Monatsansicht.

---

## 8. Backup-System & Automatischer OpenProject-Sync

- **Skripte:** `backup_tools/auto_backup.py` und `backup_tools/sync_openproject.py`
- **Ablauf:**
  1. Ruft Supabase REST für `bauteile`, `normteile`, `lieferanten` ab.
  2. Speichert Zeitstempel-JSONs unter `backups/auto/{table}_backup_{timestamp}.json` und protokolliert in `backups/auto/backup_sync.log`.
  3. Löscht automatisch JSON-Backups, die älter als 30 Tage sind.
  4. Synchronisiert `bauteile` direkt und idempotent nach **OpenProject (`ct9` → `#1213 ct9 Suspension`)** anhand der stabilen `Supabase-ID` (legt neue Teile/Baugruppen an und aktualisiert nur geänderte Felder per `PATCH ?notify=false`; nutzt ausschließlich lokale Zugangsdaten aus `~/.gemini/config/mcp_config.json`).
- **Zeitplan (Windows Task Scheduler `SuspensionPlanungBackup`):** Läuft automatisch im Hintergrund (`pythonw.exe`, auch im Akkubetrieb + Nachholstart via `StartWhenAvailable`) **4× täglich um 11:00, 15:00, 19:00 und 22:30 Uhr**.
- **Download in der WebApp:** Über den `Download`-Button oben in der Kopfzeile lassen sich jederzeit Excel-kompatible CSV-Dateien (`UTF-8 BOM`, `;`-getrennt) sowie ein Komplett-JSON-Backup direkt im Browser herunterladen.

---

## 9. Bekannte Besonderheiten & Empfehlungen für Künftige Anpassungen

1. **`updateN` Funktion:**
   - In `renderNormteile` rufen `input`/`textarea`-Felder `updateN(index, col, value)` auf.
   - *Wichtig:* Sicherstellen, dass `window.updateN` parallel zu `updateB` und `updateL` stets existiert:
     ```javascript
     function updateN(index, key, value) {
         pushHistory();
         normteileData[index][key] = value;
         markDirty();
     }
     ```
2. **Undo-System (`historyStack`):**
   - `pushHistory()` speichert bis zu 30 Snapshots im Speicher.
   - Die Logik (`undo()`) ist vorhanden, ein dedizierter Undo-Button in der Navigationsleiste kann bei Bedarf eingebunden werden (`<button id="undoBtn" onclick="undo()">`).
3. **Save-Pattern (Destruktiv):**
   - Das aktuelle `DELETE` + `POST` reicht für Single-User-Nutzung völlig aus.
   - Falls mehrere Personen gleichzeitig editieren, sollte auf Supabase `UPSERT` via `id` umgestellt werden.
4. **Kein Framework / Bundler erforderlich:**
   - Änderungen können direkt in `index.html`, `script.js` oder `style.css` vorgenommen und per Git gepusht werden. Browser-Cache bei Tests via `?v=X` oder Strg+F5 umgehen.
