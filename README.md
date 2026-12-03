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

Über die Navigation stehen jetzt **Psalmen-Studio** und **Foto-Loops** zur Verfügung. Das Psalmen-Studio verarbeitet Kapitelaufnahmen, Ausschnitte und gespeicherte Versmarken. Es erstellt MP4-Dateien mit Standbild, langsamer Bildbewegung oder einem Hintergrundvideo, optionaler Musik und automatisch wechselnden Bibelstellen. Querformat und Hochformat werden mit 720p oder 1080p unterstützt.

### Lokale Einrichtung

Zusätzlich zu Node.js werden Python 3.11 oder neuer und systemweites FFmpeg benötigt. Unter macOS lässt sich FFmpeg mit `brew install ffmpeg` installieren. Im Projektordner einmalig ausführen.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r server/psalmen/requirements.txt
npm install
npm run dev
```

Unter Windows `python` und `.venv\Scripts\python.exe` verwenden. Der Node-Server erkennt die virtuelle Umgebung und startet den Psalmen-Dienst bei Bedarf automatisch. Ein abweichender Python-Pfad lässt sich über `PYTHON` setzen. Der interne Dienst verwendet standardmäßig Port 3334, änderbar mit `PSALMEN_PORT`.

Der Foto-Loop-Modus verwendet weiterhin seine mitgelieferten Binaries. Das Psalmen-Studio verwendet systemweites FFmpeg, weil das mitgelieferte Binary den benötigten Filter `drawtext` nicht enthält. `FFMPEG_PATH` kann auf eine passende Installation zeigen. Für die Audioanalyse wird das vorhandene ffprobe verwendet, alternativ `FFPROBE_PATH`.

Auf Vercel bleibt der Foto-Loop-Export verfügbar. Die dauerhaft gespeicherte Audiothek und die langen Psalmen-Exporte laufen lokal. Der gehostete Psalmen-Modus zeigt dafür einen Einrichtungshinweis.

### Audiothek und Auswahl

Zuerst Übersetzung und Sammlung wählen und dann einen Audioordner importieren. `PSA_023.mp3` wird als Psalm 23 erkannt. Die Dateien werden auf den Rechner kopiert, auf dem der lokale Server läuft. Identische Aufnahmen innerhalb derselben Sammlung werden beim erneuten Import erkannt.

Unter „Bearbeiten“ Themen und die Freigabe für Zufallsauswahl setzen. Die Auswahl berücksichtigt Übersetzung, Sammlung, Thema und maximale Länge und verwendet jede Aufnahme höchstens einmal. Einzelne Verse benötigen geprüfte Zeitmarken. Pro Zeile `Versnummer, Startsekunde, Endsekunde` eintragen. Danach erscheinen „Ab Vers“ und „Bis Vers“ in der Sequenz. Automatische Spracherkennung und Pinterest-/Stock-Suche sind noch nicht angebunden.

Die Vorschau spielt die Lesung und zeigt den Hintergrund. Im MP4 werden Musik und Einblendungen zusammengeführt. Ein Export läuft jeweils zur Zeit. Laufende Exporte enden beim Serverneustart. Die Videozusammenstellung wird beim Neuladen zurückgesetzt, die Audiothek bleibt gespeichert.

### GitHub-Katalog

`psalmen.json` enthält die Metadaten der beiden Testkapitel. Audiodateien liegen lokal und werden von Git ignoriert. Nach dem Audioimport kann der Katalog über die Oberfläche geladen werden. Der Abgleich erfolgt über Dateiname und Übersetzung.

Unter „GitHub-Katalog verbinden“ ist `lou1s19/faithcut-video-ersteller` vorausgewählt. Laden und Speichern verwenden die GitHub Contents API. Für dieses private Repository muss der lokale Server mit `GITHUB_TOKEN` gestartet werden. Das Token benötigt Zugriff auf das Repository, zum Speichern zusätzlich Contents-Schreibrechte. Es wird ausschließlich im Python-Server verwendet und gehört in keine versionierte Datei. Alternativ lässt sich der Katalog als JSON importieren und exportieren.

Audios, Hintergrunddateien, Katalog und Exporte werden in `server/psalmen/data/` gespeichert. Für ein Backup diesen Ordner sichern. Mit `PSALMEN_DATA_DIR` lässt sich ein anderer Speicherort festlegen.
