# Changelog

## 2026-12-12 (6)
- Jesus und Natur mischen jetzt aus 60 handverlesenen, warmen Abschnitten (`src/psalmen/passagen.json`, ganze Sätze aus 39 Psalmen) statt aus ganzen Psalmen. Feind-, Rache- und Gerichtsstellen sind damit raus, ebenso die erfundenen Schlussworte der Wortzeiten. Abschnitte zum Thema kommen zuerst, andere füllen nur auf, je Video höchstens ein Abschnitt pro Psalm. Ruhig liest weiter ganze Psalmen.
- Erzeugt mit `scripts/psalm_passagen.py <words.json> <katalog.json> <starts.json>` (`--zeigen` gibt die Texte aus); die Schnittzeiten kommen aus den Wortzeiten. Sprachschnitte bekommen 0,05 s Ein- und Ausblendung.
- „Zum Kopieren“ zeigt bei TikTok eine Beschreibung: wenige Worte mit Emoji (aus dem ersten Abschnitt), Themen-Hashtag, zwei weitere, am Ende `#fyp`.
- Stilwechsel mischt die Auswahl neu.

## 2026-12-12 (5)
- Natur: Das Musikstück beginnt mit dem Video ab seiner ersten Note (kein Überspringen mehr, nur Stille davor wird gekappt), Einblendung 0,1 s, Ausblendung 0,6 s statt 4 s.

## 2026-12-12 (4)
- Natur: Musik läuft ab dem ersten Bild (0,5 s Einblendung), die ersten 4 s des Stücks werden übersprungen, weil viele Stücke leise anfangen.
- Natur-Intro: statt Überblendung blendet das Bild nach Sekunde 3 ab (0,32 s), harter Schnitt im Schwarz, der erste Clip blendet auf (0,32 s).
- Mischen merkt sich die Psalmen der letzten Exporte (`psalmen-zuletzt`, 24 Stück, im Browser) und die gerade gewählten; sie kommen erst wieder, wenn sonst nichts mehr zur Länge passt, die ältesten zuerst.
- Jesus und Natur: Die App zählt pro Export weiter (`psalmen-rotation-<stil>`, Request `rotation`), der Render läuft damit durch einen festen gemischten Stapel aller Clips. Aufeinanderfolgende Videos zeigen andere Clips und beginnen anders. Ohne `rotation` entscheidet wie bisher die Export-ID.

## 2026-12-12 (3)
- Natur-Intro: Bild blendet 2 s aus Schwarz ein, steht bis Sekunde 3 und blendet dann schnell (0,4 s statt 0,8 s) in den ersten Clip.
- Natur: Musik setzt erst bei Sekunde 2 ein (1,5 s Einblendung), die Stimme bleibt bei Sekunde 1.
- App: Musik bei Jesus und Natur standardmäßig 28 % statt 20 %.

## 2026-12-12 (2)
- Natur: Das Intro-Bild blendet 0,8 s weich in den ersten Clip über (Balken und runde Ecken blenden mit), zwischen den Clips bleiben harte Schnitte.
- Natur: Die Stimme beginnt immer nach 1 s, auch ohne Intro-Bild (`selection.js`, `core.mjs`, `psalmen_render.py`).
- Natur-Clips: Sättigung +25 %, Helligkeit leicht runter (`NATUR_GRADE`), damit die Untertitel besser stehen. Das Intro-Bild bleibt unverändert.
- App: Ohne gemerkte Wahl ist das erste Bild der Bibliothek das Intro-Bild, nur „Ohne Intro-Bild“ schaltet es ab (`psalmen-intro` = `ohne`). Schritt 3 zeigt, ob ein Intro-Bild dabei ist.
- App: Musik bei Jesus und Natur standardmäßig 20 % statt 12 %, Ruhig bleibt bei 12 %.

## 2026-12-12
- Natur nach Vorbildvideo: Fenster ist jetzt ein Quadrat über die volle Breite (1080 statt 1000 px, Clips sind 1080x1080 und werden nicht mehr skaliert), ohne Farblook und Vignette.
- Natur: harte Schnitte statt Überblendung, auch vom Intro-Bild zum ersten Clip; keine Einblendung aus Schwarz mehr (Bild eins ist das TikTok-Cover). Jesus blendet weiter über.
- Natur-Intro: Bild steht 3 s still (kein Zoom), der Satz (`hook`) steht schwarz in einem weißen Balken über dem Bild (21 % der Fensterhöhe), eckige Ecken; runde Ecken erst ab dem ersten Clip. Ohne Satz füllt das Bild das Fenster.
- Natur-Untertitel kleiner und nicht mehr fett (46 px statt 78 px, dünne Kontur), passend zum Vorbild.

## 2026-12-04 (9)
- Natur-Untertitel größer und fett (78 px, dunkle Kontur), erst ab Ende des Intro-Bilds sichtbar, damit sie nicht über Bild und Satz liegen.
- Jesus und Natur: Ton auf TikTok-Lautheit (loudnorm −16 LUFS, vorher gemessen −24 LUFS).
- Vier Naturclips lagen auf der Seite (Querformat als Hochformat gespeichert); der Render dreht sie über `SIDEWAYS_CLIPS` in `psalmen_render.py` auf. Neue liegende Clips dort nachtragen.

## 2026-12-04 (8)
- Natur: optionales Intro-Bild (Request `intro`, Bild aus der Medienbibliothek, Schritt 2 „Intro-Bild“, gemerkt in `psalmen-intro`) 3 s im Fenster mit Zoom 3 %, dann 0,8 s Überblendung in die Clips; Stimme setzt 1 s nach Beginn ein.
- Natur: Satz oben im Fenster wieder da (`hook`, max. 80 Zeichen, weiße Box mit \fad, 0,2 bis 3 s), Einblendung aus Schwarz 0,5 s.
- Jesus und Natur überspringen die gesprochene Überschrift über `psalmen-audio/starts.json` (Startzeit Text minus 150 ms). Planen liest starts.json einmal und gibt sie wie tiktok.json an Teile und Fertigstellen weiter.

## 2026-12-04 (7)
- TikTok-Stile nach Louis' Rückmeldung: Einstiegssatz (hook) komplett entfernt, den Einstieg macht er in CapCut.
- Jesus jetzt ruhig: Bild etwa alle 5 s, Zoom 4 %, 0,8 s Überblendung, keine Blitzbilder, keine Untertitel. Natur: Überblendung 0,8 s, Handle unten im Fenster, Untertitel bleiben.
- Beide Stile: 1 s Einblendung aus Schwarz, 1,5 s Ausblendung nach Schwarz (schwarze ASS-Fläche in Videozeit, hält über Teilgrenzen).

## 2026-12-04 (6)
- TikTok-Stile in Schritt 1: Ruhig (bisheriger Look in 9:16), Jesus (Gemälde aus Release `psalmen-tiktok`, 1,4 s Bild plus 0,4 s roter Blitz, Zoom 4 %), Natur (Naturvideo im abgerundeten Quadrat, Wechsel alle 5 s mit 0,4 s Überblendung). Wahl in localStorage `psalmen-stil`, Request-Feld `style`, optional `hook` (max. 80 Zeichen, Schritt 3 mit drei Vorschlägen).
- Jesus/Natur: keine Titel- und Intro/Outro-Karten, 1 s Pause zwischen Psalmen, 0,8 s Nachlauf; Untertitel Wort für Wort aus `words.json` (Release `psalmen-audio`) als eine ASS-Datei in Videozeit, damit Teile an jeder Stelle geschnitten werden können. Fehlt eine Aufnahme in words.json: Warnung, kein Abbruch.
- Überblendungen schreiben jetzt höchstens die geplante Bildzahl (FFmpeg 6.0 hängte je Blende ein Bild an).
- Offen: Probe-Render auf GitHub mit echtem `tiktok.json` und `words.json`, Renderzeit eines 5-Minuten-Videos messen.

## 2026-12-04 (5)
- Schritt 1: Plattform YouTube (16:9, 10 bis 60 Min) oder TikTok (9:16, 1 bis 5 Min); Überlänge höchstens 15 % bzw. 30 s.
- Schritt 3: Block „Zum Kopieren“ mit Thumbnail-Prompt für ChatGPT und Pinterest-Suchbegriffen (src/psalmen/prompts.js, CopyHelpers.jsx).
- Psalm-Titel mittig, Textgröße nach kurzer Bildseite; Exporte heißen Psalmen-<Thema>-<Min>min-<Datum>-<id8>.mp4.

## 2026-12-04 (4)
- Render-Absturz behoben: Foto-Schleife im Filtergraph lief auf FFmpeg 6.1 ungebremst und füllte 8 GB RAM; Fotos jetzt einmal vorbereitet (Rohbild) und als gebremster Strom gelesen.
- Render parallel: Planen → bis 17 „Teil“-Jobs (lange Psalmen werden geteilt, Zoom/Titel/Videoschleife laufen nahtlos weiter) → Fertigstellen (Ton parallel, nur Zusammenkleben). 30-Minuten-Video: vorher 38 min, jetzt ca. 3 min (gemessen 3:45, davon 75 s Warten auf einen freien Runner bei 19 Teilen).
- Runner haben 2 CPUs und 7,9 GB RAM. Offen: Musik-Check (AudD), eigene Bilder im Pinterest-Stil.

## 2026-12-04 (3)
- Musik-Upload mit Fortschrittsbalken, gleicher Dateiname wählt vorhandene Musik statt neu hochzuladen. Drei doppelte „jacob 1 hour.m4a“ gelöscht.
- Löschen: Musik in der Liste (zweimal tippen), Bibelaudio im Bearbeiten-Fenster der Audiothek (neuer Endpunkt DELETE /api/psalmen/audio/<id>).

## 2026-12-04 (2)
- Schritt 2 „Bild und Musik“: Musikliste mit Probehören (library.json im Release psalmen-media), automatische Naturbilder/-videos je Psalm von Pixabay (Release psalmen-stock, Sync `scripts/stock-sync.mjs`, Workflow psalmen-stock.yml monatlich, Secret PIXABAY_API_KEY, Sicherung in ~/.secrets/pixabay-api-key.txt). Pexels gibt keine neuen API-Schlüssel aus.
- Render: „Hoffnung für alle“ entfernt, unten „@hoffnungaufjesus“, Psalmtitel blendet ein/aus über die ganze Lesung, Überblendungen in den Pausen, einheitlicher Farblook, Ken-Burns für Fotos, Musik-Fades. Probevideo auf GitHub Actions: Länge exakt (114,01 s).
- Review-Funde behoben: Bibliothek als versionierte library-<ts>.json (nie mehr leer überschrieben, Altbestand wird nachgetragen), backgroundPlan gegen stock.json geprüft, Asset-Liste 5 min zwischengespeichert, Kanalname ohne Steuerzeichen.
- Offen: Musik-Lauf mit echter Datei testen; Tests für stock-sync main() und PsalmenStudio-Ablauf; Renderzeit des Ken-Burns bei langen Videos messen.

## 2026-12-04
- Handy-Ablauf in 3 Schritten (Thema und Länge, Hintergrund, Video erstellen), Rest unter „Mehr Optionen“. Themen für alle 150 Psalmen in `src/psalmen/themes.json`, Vorgabe in `PSALMEN-STUDIO-VORGABE.md`.
- Entspannungsrender: 5 s Intro, 3 s Pause zwischen Psalmen, 8 s Outro, Musik blendet ein und aus. Diese Zeiten zählen jetzt in die gewählte Länge (`videoSeconds` in `selection.js`, Werte gleich halten mit `psalmen_render.py`).
- Offen: Probe-Render in GitHub Actions ansehen, Hintergrundbilder je Thema (Pexels/Unsplash), YouTube-Nutzung der HFA-Aufnahmen klären.

## 2026-12-03
- Psalmen-Studio auf online umgestellt: Audios, Katalog, Medien und Exporte liegen in GitHub-Releases, Videos rendert GitHub Actions. Lokaler Python-Server entfernt.
- 150 HFA-Psalmen hochgeladen (`scripts/psalmen-import.mjs`), alte `psalmen.json`-Daten in den Katalog übernommen.
- Passwort-Anmeldung, Upload in 4-MB-Teilen, Tests (Vitest, Python) und CI eingerichtet.
- Offen: Spracherkennung für Versmarken, Stock-Bildsuche.
