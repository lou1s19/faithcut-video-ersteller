# FaithCut Video-Ersteller

Web-Projekt fuer christliche 16:9-Kurzvideos aus vielen Bildern und optionaler Audio-Datei.

## Was die App kann

- Zwischen `Lokal hochladen` und `Google Drive` als Bildquelle waehlen
- Viele Bilder im Browser hochladen oder lokal beim Entwicklungsstart einen Server-Ordner angeben
- Einen oeffentlichen Google-Drive-Ordner als Bildquelle nutzen
- Optional Audio hochladen. Der Ton startet nach 1 Sekunde, und am Ende bleibt 1 Sekunde Pause.
- Zufaellig z.B. 10 Bilder auswaehlen
- Die zufaellig ausgewaehlte Reihenfolge fixieren und bis zur Audio-Laenge wiederholen
- Schnelle Bildwechsel einstellen
- Filter anwenden: `nostalgie`, `lebendig`, `clean`
- MP4 in 1280x720 exportieren, damit Vercel-Downloads klein und stabil bleiben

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

Audio aus Google Drive wird nicht genutzt. Der Drive-Workflow nimmt nur Bilder, aber du kannst eine lokale Audio-Datei in der App hochladen.

Ohne Audio wird jedes ausgewaehlte Bild genau einmal verwendet. Es gibt also keine Wiederholung der Bildfolge. Die Videolaenge ergibt sich aus:

```text
Zufaellige Bilder x Sekunden pro Bild
```

Beispiel: `10` Bilder x `0.18`s = `1.8`s Video.

Mit Audio wird die zufaellige Bildfolge wiederholt, bis die Audio-Laenge plus 1 Sekunde Intro-Stille und 1 Sekunde Endpause erreicht ist.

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

Wichtig: Auf Vercel funktionieren Google Drive und lokale Bild-Uploads nur fuer kurze Render. Die Serverless Function bricht sonst mit `FUNCTION_INVOCATION_TIMEOUT` ab. Die App begrenzt Vercel-Render deshalb auf maximal 12 Bilder und ca. 20 Sekunden Zielvideo. Fuer laengere Videos mit Audio ist lokales Rendern mit `npm run dev` stabiler.

Lokale Ordnerpfade wie `/Users/...` funktionieren nur, wenn du die App auf deinem Rechner mit `npm run dev` startest, weil Vercel keinen Zugriff auf deine lokalen Ordner hat.

## Empfohlene Werte

Fuer schnelle christliche Shorts:

- Zufaellige Bilder: `10`
- Sekunden pro Bild: `0.16` bis `0.22`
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
