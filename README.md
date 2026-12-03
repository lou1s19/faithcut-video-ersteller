# FaithCut Video-Ersteller

Web-Projekt fuer christliche 16:9-Kurzvideos aus vielen Bildern als wiederholbarer Foto-Loop.

## Was die App kann

- Zwischen `Lokal hochladen` und `Google Drive` als Bildquelle waehlen
- Viele Bilder im Browser hochladen oder lokal beim Entwicklungsstart einen Server-Ordner angeben
- Einen oeffentlichen Google-Drive-Ordner als Bildquelle nutzen
- Bildanzahl automatisch erkennen und Vercel-sicher auf 9 Bilder begrenzen
- Einstellen, wie lange jedes Foto sichtbar ist
- Einstellen, wie oft sich die Bildfolge wiederholt
- Schnelle Bildwechsel einstellen
- Filter anwenden: `nostalgie`, `lebendig`, `clean`
- Komprimiertes MP4 in 960x540 exportieren, damit Vercel-Downloads klein und stabil bleiben

## Lokal starten

```bash
npm install
npm run dev
```

Dann im Browser oeffnen:

```text
http://127.0.0.1:5173
```

## Google Drive einrichten

Fuer Vercel ist Google Drive der empfohlene Workflow, weil grosse Uploads zu Serverless Functions schnell an Grenzen stossen.

1. Erstelle in Google Drive einen Ordner mit deinen Bildern.
2. Teile den Ordner so, dass jeder mit Link ihn ansehen kann.
3. Waehle in der App `Google Drive`.
4. Kopiere den Ordner-Link in `Google-Drive-Bilderordner`.
5. Klicke auf `Drive-Bilder laden`.
6. Exportiere erst, wenn die App anzeigt, wie viele Bilder gefunden wurden.

Der Drive-Workflow nimmt nur Bilder. Die Videolaenge ergibt sich aus:

```text
Genutzte Bilder x Sekunden pro Bild x Wiederholungen
```

Beispiel: `9` Bilder x `0.2`s x `20` Wiederholungen = `36`s Video.

Hinweis fuer Vercel: Lange Videos koennen wegen Serverless-Response-Limits zu gross werden. In dem Fall zeigt die App einen Fehler an. Fuer lange 1-2-Minuten-Videos ist spaeter ein Storage-Export wie Vercel Blob oder Cloudflare R2 besser.

Die App nutzt die Google Drive API. Dafuer brauchst du einen API-Key:

1. Google Cloud Console oeffnen.
2. Projekt erstellen oder auswaehlen.
3. `Google Drive API` aktivieren.
4. API-Key erstellen.
5. Lokal oder auf Vercel als Environment Variable setzen:

```text
GOOGLE_DRIVE_API_KEY=dein_key
```

## Auf Vercel deployen

Build Command:

```bash
npm run build
```

Output Directory:

```text
dist
```

Environment Variable:

```text
GOOGLE_DRIVE_API_KEY=dein_key
```

Wichtig: Auf Vercel funktionieren Google Drive und lokale Bild-Uploads nur fuer kurze Render. Die Serverless Function bricht sonst mit `FUNCTION_INVOCATION_TIMEOUT` ab oder das MP4 landet ueber dem ca. 4,5-MB-Limit. Die App nutzt deshalb standardmaessig `Auto`: vorhandene Bilder werden erkannt, aber Vercel-sicher auf maximal 9 Bilder begrenzt. Fuer laengere Foto-Loops ist lokales Rendern mit `npm run dev` stabiler.

Lokale Ordnerpfade wie `/Users/...` funktionieren nur, wenn du die App auf deinem Rechner mit `npm run dev` startest, weil Vercel keinen Zugriff auf deine lokalen Ordner hat.

## Empfohlene Werte

Fuer schnelle christliche Shorts:

- Bildanzahl: `Auto` (nimmt bis zu `9` Bilder)
- Sekunden pro Bild: `0.2`
- Wiederholungen: `20` (mit 9 Bildern ca. 36 Sekunden)
- Preset: `nostalgie`
- Seed: z.B. `psalm23`, wenn du dieselbe Auswahl reproduzieren willst

## Lokale Uploads

Waehle in der App `Lokal hochladen`, lade deine Bilder direkt hoch und klicke danach auf `Video erstellen`.

```bash
brew install ffmpeg
```

Die App bringt fuer Vercel eigene FFmpeg-Binaries mit. Lokal nutzt sie ebenfalls diese Binaries, aber systemweites FFmpeg ist trotzdem praktisch fuer eigene Tests.

## Ausgabe

Lokal gespeicherte Videos landen in:

```text
exports/
```

## Psalmen-Studio

Läuft komplett online, ohne lokalen Server: https://faithcut-video-ersteller.vercel.app/#psalmen

- **Speicher:** GitHub-Releases in diesem Repo. `psalmen-audio` enthält die Aufnahmen (`<id>.mp3`) und den Katalog (`catalog-<zeit>.json`, die zwei Vorversionen bleiben als Rückweg). `psalmen-media` enthält Hintergründe und Musik, `psalmen-exports` die fertigen MP4 (werden nach 14 Tagen gelöscht).
- **Rendern:** `Video erstellen` startet den Workflow `psalmen-render.yml` auf GitHub Actions (FFmpeg mit drawtext). Die Seite fragt alle 5 Sekunden den Stand ab und zeigt danach den Download.
- **Uploads:** Vercel nimmt höchstens 4,5 MB pro Anfrage, deshalb lädt der Browser in 4-MB-Teilen hoch. Größere Dateien fügt `psalmen-merge.yml` danach zu einer Datei zusammen.
- **Zugang:** Passwort-Anmeldung, Cookie gilt ein Jahr.

### Vercel-Umgebungsvariablen

```text
GITHUB_TOKEN=<fein-granulares Token nur für dieses Repo: Contents und Actions lesen+schreiben>
PSALMEN_PASSWORD=<Passwort für die Anmeldung>
```

### Ganzen Ordner importieren

```sh
node scripts/psalmen-import.mjs "<ordner>" HFA Psalmen
```

Nutzt das Token von `gh auth login`, erkennt Dubletten und ergänzt den Katalog. `PSA_023.mp3` wird als Psalm 23 erkannt.

### Tests

```sh
npm test
```
