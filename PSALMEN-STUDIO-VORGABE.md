# Vorgabe: Psalmen-Studio für „Entspannen mit den Psalmen“

Stand: 3. Dezember 2026. Ziel: vorhandenes React/Vercel-Studio in `lou1s19/faithcut-video-ersteller` vereinfachen; MP3 und Katalog bleiben in GitHub Releases, Renderauftrag und FFmpeg in GitHub Actions. Dies ist eine Redaktions- und Produktvorgabe, kein Code.

## Video-Vorlage

**Beobachtet am Kanal** (nur Zusammenstellungen der Reihe, keine einzelnen „Bibellesung“-Videos):

| Video | Dauer | Psalmen laut Beschreibung | Aufrufe bei Sichtung |
| --- | ---: | --- | ---: |
| [Der Herr ist mein Hirte](https://www.youtube.com/watch?v=Tnh11u17yLI) | 9:41 | 23, 91, 27, 139 | 10.231 |
| [Jesus sieht dich..](https://www.youtube.com/watch?v=UroeTL4ll7g) | 20:28 | 34, 1, 62, 121, 42, 32, 37, 112, 126, 91, 100, 146, 23 | 2.139 |
| [Gott rettet mich](https://www.youtube.com/watch?v=1GVLk-R14N0) | 40:00 | 27, 63, 103, 139, 84, 19, 51, 145, 18, 30, 8, 73, 40, 133, 16 | 2.366 |
| [Ausruhen mit den Psalmen](https://www.youtube.com/watch?v=i5rh8sRA7Ds) | 30:00 | Folge öffentlich nicht ausgewiesen | 2.265 |
| [„Nichts wird mir fehlen“](https://www.youtube.com/watch?v=DJxQixUnHkI) | 21:00 | Auswahl öffentlich nicht ausgewiesen | 766 |
| Streams „Entspannen mit den Psalmen 🤍“ | 2:21:05 / 3:09 / 8:25:13 | Folgen nicht ausgewiesen | 42 / 113 / 76 |

Die Psalmen stehen in den Beschreibungen in der angegebenen Reihenfolge, die nicht numerisch ist. Die drei reichweitenstärksten sichtbaren Zusammenstellungen haben einen konkreten Trost- oder Schutzgedanken im Titel, bekannte Psalmen am Anfang und eine 16:9-Kachel; bei den 20- bis 40-Minuten-Videos erscheinen kleine, helle Jesusfiguren vor dunkler See-, Licht- oder Lagerfeuerkulisse. Die 9:41-Kachel zeigt Jesus und eine Person im stürmischen Wasser; das 30-Minuten-Video und die Streams zeigen Berge/Wiese mit zentriertem weißem Serifentitel „Entspannen mit den Psalmen“. Das 21-Minuten-Video zeigt eine helle Hirtenlandschaft. Aufrufzahlen sind Momentaufnahmen, kein Wirksamkeitsnachweis.

Die öffentlich zugänglichen Beschreibungen nennen beruhigende Naturaufnahmen beziehungsweise sanfte Musik; beim 9:41-Video ist „Jacob and the Stone (Slowed)“ als Musiktitel hinterlegt, bei „Jesus sieht dich..“ Emile Mosseri genannt. **Nicht verlässlich überprüfbar** waren Wiedergabe mit Zeitcodes, Bildwechselhäufigkeit, exakte Pausen, Schriftfamilie und Pixelgrößen im Video, Pegel sowie Ein- und Ausblendzeiten. Das folgende ist deshalb eine **konkrete neue Soll-Vorlage**, keine Behauptung über die vorhandenen Videos:

- **Format:** reguläres YouTube-Video 1920 × 1080, 16:9, 25 oder 30 fps; 9:16 nur unter „Mehr Optionen“. Voreinstellungen 10, 20, 30, 40 und 60 Minuten, Standard 30. Tatsächliche Länge nach Auswahl anzeigen; Abweichung höchstens 30 Sekunden, sonst mit Zustimmung einen Psalm wiederholen oder die erreichte Länge anzeigen. Keine Lesung abschneiden.
- **Abfolge:** 2 Sekunden dunkler Einstieg; 3 Sekunden Titel „Entspannen mit den Psalmen · [Thema]“; vollständige Aufnahmen in zufälliger, reproduzierbarer Reihenfolge (Seed intern speichern), keine direkte Wiederholung; 3 Sekunden ruhige Musikpause zwischen Psalmen; 5 Sekunden Outrotext über 8 Sekunden Musik nach der letzten Lesung; Musik in den letzten 3 Sekunden ausblenden. Bei 30 Minuten ungefähr 10–18 Psalmen je nach MP3-Längen. Für „Schlaf“ zuerst sanfte, später noch ruhigere Psalmen; Fluch- und Gewaltpassagen ausgeschlossen.
- **Bild:** ein bildschirmfüllendes, lizenziertes Landschaftsfoto je Video, keine schnellen Schnitte; optional sanfter Zoom von 100 auf 103 Prozent über mindestens 60 Sekunden. Bei mehreren Bildern nur an Psalmgrenzen weicher Übergang von 2 Sekunden, höchstens alle 3 Minuten. Thema Schlaf: dunkler, kein Lichtblitz.
- **Text:** vor jeder Lesung nur „Psalm [Nummer]“ und klein darunter „Hoffnung für alle“, mittig im unteren Drittel, 4 Sekunden ab Lesungsbeginn; 0,7 Sekunden weich ein- und ausblenden. Konkrete Designwerte: Noto Serif oder Georgia, 64 px und 28 px bei 1080p, warmweiß `#F5F0E7`, dezenter dunkler Verlauf unten; 100 px Sicherheitsabstand. Keine vollständigen Verse als Standard, keine dauernden Untertitel. Das Outro zeigt 5 Sekunden „Gute Nacht“ oder „Gott ist bei dir“ ohne Abo-Aufforderung.
- **Ton:** ruhiges instrumentales Ambient oder Klavier ohne Gesang; eigene oder eindeutig lizenzierte Aufnahme. Sprachspur als Referenz, Musik während der Lesung ungefähr 18 dB darunter, sanftes Ducking bei Sprache; zu Beginn 2 Sekunden einblenden, am Ende 3 Sekunden ausblenden. Kein hartes Loop-Ende, keine Clipping-Spitzen. Lautstärke unter „Mehr Optionen“.
- **Titel/Thumbnail/Beschreibung:** Titelmuster „[konkreter Gedanke] | Entspannen mit den Psalmen · [30 Minuten]“; Thumbnail mit einer ruhigen Szene, maximal 3–5 gut lesbaren Wörtern, warmem Lichtpunkt und dunklem Freiraum. Beschreibung: Thema, Psalmnummern in tatsächlicher Folge, Übersetzung, Sprecher-/Musik-/Bildnachweise, Kapitelmarken ab 00:00 und ein kurzer ruhiger Einladungssatz. Angaben aus dem Renderauftrag ableiten, nicht raten.

**Rechtefreigabe:** Die vorhandenen Kanalvideos nennen teils Schlachter2000. `translation: HFA` im Katalog ist eine Metadatenbehauptung und muss für jede MP3 geprüft werden. Biblica beschreibt für Aufnahmen und YouTube eine gesonderte Rechtefrage; vor Veröffentlichung mit HFA-Material die schriftlich geklärten Nutzungsrechte für Text, Vortrag und YouTube prüfen. `approved` unten bedeutet nur redaktionell geeignet, **keine** urheberrechtliche Freigabe. [Biblica-Regeln](https://www.biblica.com/permissions/).

## Themen-JSON

Feste Themenliste (12): `Ruhe`, `Schlaf`, `Trost`, `Vertrauen`, `Schutz`, `Hoffnung`, `Dank`, `Lob`, `Vergebung`, `Angst`, `Klage`, `Führung`. Zuordnung nach dem Gesamtmotiv; `approved: false` bei scharfen Gewalt-/Vergeltungspassagen oder durchgehend schwerer Klage als vorsichtige Standardauswahl. Diese Psalmen bleiben im Katalog und sind unter „Mehr Optionen“ manuell wählbar. Bei gemischten Psalmen (z. B. 139) gilt die Sperre für die ganze MP3; Versmarken können später eine redaktionell geprüfte Teilfassung erlauben.

```json
[
  {"filename":"PSA_001.mp3","translation":"HFA","title":"Psalm 1","themes":["Führung","Vertrauen"],"approved":true},
  {"filename":"PSA_002.mp3","translation":"HFA","title":"Psalm 2","themes":["Vertrauen","Hoffnung"],"approved":true},
  {"filename":"PSA_003.mp3","translation":"HFA","title":"Psalm 3","themes":["Angst","Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_004.mp3","translation":"HFA","title":"Psalm 4","themes":["Ruhe","Schlaf","Vertrauen"],"approved":true},
  {"filename":"PSA_005.mp3","translation":"HFA","title":"Psalm 5","themes":["Führung","Schutz"],"approved":true},
  {"filename":"PSA_006.mp3","translation":"HFA","title":"Psalm 6","themes":["Klage","Trost"],"approved":true},
  {"filename":"PSA_007.mp3","translation":"HFA","title":"Psalm 7","themes":["Klage","Schutz"],"approved":false},
  {"filename":"PSA_008.mp3","translation":"HFA","title":"Psalm 8","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_009.mp3","translation":"HFA","title":"Psalm 9","themes":["Dank","Schutz"],"approved":true},
  {"filename":"PSA_010.mp3","translation":"HFA","title":"Psalm 10","themes":["Klage","Schutz"],"approved":true},
  {"filename":"PSA_011.mp3","translation":"HFA","title":"Psalm 11","themes":["Vertrauen","Schutz"],"approved":true},
  {"filename":"PSA_012.mp3","translation":"HFA","title":"Psalm 12","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_013.mp3","translation":"HFA","title":"Psalm 13","themes":["Klage","Hoffnung","Vertrauen"],"approved":true},
  {"filename":"PSA_014.mp3","translation":"HFA","title":"Psalm 14","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_015.mp3","translation":"HFA","title":"Psalm 15","themes":["Führung","Vertrauen"],"approved":true},
  {"filename":"PSA_016.mp3","translation":"HFA","title":"Psalm 16","themes":["Vertrauen","Ruhe","Hoffnung"],"approved":true},
  {"filename":"PSA_017.mp3","translation":"HFA","title":"Psalm 17","themes":["Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_018.mp3","translation":"HFA","title":"Psalm 18","themes":["Dank","Schutz"],"approved":false},
  {"filename":"PSA_019.mp3","translation":"HFA","title":"Psalm 19","themes":["Lob","Führung"],"approved":true},
  {"filename":"PSA_020.mp3","translation":"HFA","title":"Psalm 20","themes":["Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_021.mp3","translation":"HFA","title":"Psalm 21","themes":["Dank","Lob"],"approved":false},
  {"filename":"PSA_022.mp3","translation":"HFA","title":"Psalm 22","themes":["Klage","Hoffnung","Trost"],"approved":true},
  {"filename":"PSA_023.mp3","translation":"HFA","title":"Psalm 23","themes":["Schutz","Vertrauen","Ruhe"],"approved":true},
  {"filename":"PSA_024.mp3","translation":"HFA","title":"Psalm 24","themes":["Lob","Führung"],"approved":true},
  {"filename":"PSA_025.mp3","translation":"HFA","title":"Psalm 25","themes":["Führung","Vergebung","Vertrauen"],"approved":true},
  {"filename":"PSA_026.mp3","translation":"HFA","title":"Psalm 26","themes":["Vertrauen","Führung"],"approved":true},
  {"filename":"PSA_027.mp3","translation":"HFA","title":"Psalm 27","themes":["Angst","Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_028.mp3","translation":"HFA","title":"Psalm 28","themes":["Klage","Schutz","Dank"],"approved":true},
  {"filename":"PSA_029.mp3","translation":"HFA","title":"Psalm 29","themes":["Lob","Ruhe"],"approved":true},
  {"filename":"PSA_030.mp3","translation":"HFA","title":"Psalm 30","themes":["Dank","Trost","Hoffnung"],"approved":true},
  {"filename":"PSA_031.mp3","translation":"HFA","title":"Psalm 31","themes":["Schutz","Klage","Vertrauen"],"approved":true},
  {"filename":"PSA_032.mp3","translation":"HFA","title":"Psalm 32","themes":["Vergebung","Dank","Ruhe"],"approved":true},
  {"filename":"PSA_033.mp3","translation":"HFA","title":"Psalm 33","themes":["Lob","Vertrauen","Hoffnung"],"approved":true},
  {"filename":"PSA_034.mp3","translation":"HFA","title":"Psalm 34","themes":["Dank","Schutz","Trost"],"approved":true},
  {"filename":"PSA_035.mp3","translation":"HFA","title":"Psalm 35","themes":["Klage","Schutz"],"approved":false},
  {"filename":"PSA_036.mp3","translation":"HFA","title":"Psalm 36","themes":["Vertrauen","Schutz"],"approved":true},
  {"filename":"PSA_037.mp3","translation":"HFA","title":"Psalm 37","themes":["Vertrauen","Ruhe","Führung"],"approved":true},
  {"filename":"PSA_038.mp3","translation":"HFA","title":"Psalm 38","themes":["Klage","Vergebung"],"approved":true},
  {"filename":"PSA_039.mp3","translation":"HFA","title":"Psalm 39","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_040.mp3","translation":"HFA","title":"Psalm 40","themes":["Dank","Hoffnung","Vertrauen"],"approved":true},
  {"filename":"PSA_041.mp3","translation":"HFA","title":"Psalm 41","themes":["Trost","Schutz"],"approved":true},
  {"filename":"PSA_042.mp3","translation":"HFA","title":"Psalm 42","themes":["Klage","Hoffnung","Trost"],"approved":true},
  {"filename":"PSA_043.mp3","translation":"HFA","title":"Psalm 43","themes":["Hoffnung","Führung"],"approved":true},
  {"filename":"PSA_044.mp3","translation":"HFA","title":"Psalm 44","themes":["Klage","Schutz"],"approved":true},
  {"filename":"PSA_045.mp3","translation":"HFA","title":"Psalm 45","themes":["Lob","Hoffnung"],"approved":true},
  {"filename":"PSA_046.mp3","translation":"HFA","title":"Psalm 46","themes":["Schutz","Ruhe","Vertrauen"],"approved":true},
  {"filename":"PSA_047.mp3","translation":"HFA","title":"Psalm 47","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_048.mp3","translation":"HFA","title":"Psalm 48","themes":["Lob","Schutz"],"approved":true},
  {"filename":"PSA_049.mp3","translation":"HFA","title":"Psalm 49","themes":["Führung","Hoffnung"],"approved":true},
  {"filename":"PSA_050.mp3","translation":"HFA","title":"Psalm 50","themes":["Dank","Führung"],"approved":true},
  {"filename":"PSA_051.mp3","translation":"HFA","title":"Psalm 51","themes":["Vergebung","Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_052.mp3","translation":"HFA","title":"Psalm 52","themes":["Vertrauen","Führung"],"approved":true},
  {"filename":"PSA_053.mp3","translation":"HFA","title":"Psalm 53","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_054.mp3","translation":"HFA","title":"Psalm 54","themes":["Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_055.mp3","translation":"HFA","title":"Psalm 55","themes":["Angst","Schutz","Klage"],"approved":true},
  {"filename":"PSA_056.mp3","translation":"HFA","title":"Psalm 56","themes":["Angst","Vertrauen","Schutz"],"approved":true},
  {"filename":"PSA_057.mp3","translation":"HFA","title":"Psalm 57","themes":["Schutz","Dank","Vertrauen"],"approved":true},
  {"filename":"PSA_058.mp3","translation":"HFA","title":"Psalm 58","themes":["Klage","Schutz"],"approved":false},
  {"filename":"PSA_059.mp3","translation":"HFA","title":"Psalm 59","themes":["Schutz","Klage"],"approved":false},
  {"filename":"PSA_060.mp3","translation":"HFA","title":"Psalm 60","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_061.mp3","translation":"HFA","title":"Psalm 61","themes":["Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_062.mp3","translation":"HFA","title":"Psalm 62","themes":["Ruhe","Vertrauen","Schutz"],"approved":true},
  {"filename":"PSA_063.mp3","translation":"HFA","title":"Psalm 63","themes":["Vertrauen","Lob","Ruhe"],"approved":true},
  {"filename":"PSA_064.mp3","translation":"HFA","title":"Psalm 64","themes":["Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_065.mp3","translation":"HFA","title":"Psalm 65","themes":["Dank","Lob"],"approved":true},
  {"filename":"PSA_066.mp3","translation":"HFA","title":"Psalm 66","themes":["Dank","Lob"],"approved":true},
  {"filename":"PSA_067.mp3","translation":"HFA","title":"Psalm 67","themes":["Dank","Lob","Hoffnung"],"approved":true},
  {"filename":"PSA_068.mp3","translation":"HFA","title":"Psalm 68","themes":["Lob","Schutz"],"approved":false},
  {"filename":"PSA_069.mp3","translation":"HFA","title":"Psalm 69","themes":["Klage","Trost"],"approved":false},
  {"filename":"PSA_070.mp3","translation":"HFA","title":"Psalm 70","themes":["Klage","Schutz"],"approved":true},
  {"filename":"PSA_071.mp3","translation":"HFA","title":"Psalm 71","themes":["Schutz","Hoffnung","Vertrauen"],"approved":true},
  {"filename":"PSA_072.mp3","translation":"HFA","title":"Psalm 72","themes":["Hoffnung","Führung"],"approved":true},
  {"filename":"PSA_073.mp3","translation":"HFA","title":"Psalm 73","themes":["Klage","Vertrauen"],"approved":true},
  {"filename":"PSA_074.mp3","translation":"HFA","title":"Psalm 74","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_075.mp3","translation":"HFA","title":"Psalm 75","themes":["Dank","Lob"],"approved":true},
  {"filename":"PSA_076.mp3","translation":"HFA","title":"Psalm 76","themes":["Schutz","Ruhe","Lob"],"approved":true},
  {"filename":"PSA_077.mp3","translation":"HFA","title":"Psalm 77","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_078.mp3","translation":"HFA","title":"Psalm 78","themes":["Führung","Dank"],"approved":true},
  {"filename":"PSA_079.mp3","translation":"HFA","title":"Psalm 79","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_080.mp3","translation":"HFA","title":"Psalm 80","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_081.mp3","translation":"HFA","title":"Psalm 81","themes":["Führung","Lob"],"approved":true},
  {"filename":"PSA_082.mp3","translation":"HFA","title":"Psalm 82","themes":["Führung","Hoffnung"],"approved":true},
  {"filename":"PSA_083.mp3","translation":"HFA","title":"Psalm 83","themes":["Schutz","Klage"],"approved":false},
  {"filename":"PSA_084.mp3","translation":"HFA","title":"Psalm 84","themes":["Ruhe","Hoffnung","Lob"],"approved":true},
  {"filename":"PSA_085.mp3","translation":"HFA","title":"Psalm 85","themes":["Vergebung","Hoffnung","Ruhe"],"approved":true},
  {"filename":"PSA_086.mp3","translation":"HFA","title":"Psalm 86","themes":["Trost","Vergebung","Vertrauen"],"approved":true},
  {"filename":"PSA_087.mp3","translation":"HFA","title":"Psalm 87","themes":["Lob","Hoffnung"],"approved":true},
  {"filename":"PSA_088.mp3","translation":"HFA","title":"Psalm 88","themes":["Klage","Angst"],"approved":false},
  {"filename":"PSA_089.mp3","translation":"HFA","title":"Psalm 89","themes":["Klage","Hoffnung","Vertrauen"],"approved":true},
  {"filename":"PSA_090.mp3","translation":"HFA","title":"Psalm 90","themes":["Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_091.mp3","translation":"HFA","title":"Psalm 91","themes":["Schutz","Vertrauen","Ruhe"],"approved":true},
  {"filename":"PSA_092.mp3","translation":"HFA","title":"Psalm 92","themes":["Dank","Lob","Ruhe"],"approved":true},
  {"filename":"PSA_093.mp3","translation":"HFA","title":"Psalm 93","themes":["Lob","Vertrauen"],"approved":true},
  {"filename":"PSA_094.mp3","translation":"HFA","title":"Psalm 94","themes":["Klage","Trost"],"approved":false},
  {"filename":"PSA_095.mp3","translation":"HFA","title":"Psalm 95","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_096.mp3","translation":"HFA","title":"Psalm 96","themes":["Lob","Hoffnung"],"approved":true},
  {"filename":"PSA_097.mp3","translation":"HFA","title":"Psalm 97","themes":["Lob","Hoffnung"],"approved":true},
  {"filename":"PSA_098.mp3","translation":"HFA","title":"Psalm 98","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_099.mp3","translation":"HFA","title":"Psalm 99","themes":["Lob","Vergebung"],"approved":true},
  {"filename":"PSA_100.mp3","translation":"HFA","title":"Psalm 100","themes":["Dank","Lob"],"approved":true},
  {"filename":"PSA_101.mp3","translation":"HFA","title":"Psalm 101","themes":["Führung","Vertrauen"],"approved":true},
  {"filename":"PSA_102.mp3","translation":"HFA","title":"Psalm 102","themes":["Klage","Trost","Hoffnung"],"approved":true},
  {"filename":"PSA_103.mp3","translation":"HFA","title":"Psalm 103","themes":["Dank","Vergebung","Trost"],"approved":true},
  {"filename":"PSA_104.mp3","translation":"HFA","title":"Psalm 104","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_105.mp3","translation":"HFA","title":"Psalm 105","themes":["Dank","Führung"],"approved":true},
  {"filename":"PSA_106.mp3","translation":"HFA","title":"Psalm 106","themes":["Vergebung","Dank","Hoffnung"],"approved":true},
  {"filename":"PSA_107.mp3","translation":"HFA","title":"Psalm 107","themes":["Dank","Schutz"],"approved":true},
  {"filename":"PSA_108.mp3","translation":"HFA","title":"Psalm 108","themes":["Dank","Vertrauen"],"approved":true},
  {"filename":"PSA_109.mp3","translation":"HFA","title":"Psalm 109","themes":["Klage","Schutz"],"approved":false},
  {"filename":"PSA_110.mp3","translation":"HFA","title":"Psalm 110","themes":["Vertrauen","Hoffnung"],"approved":false},
  {"filename":"PSA_111.mp3","translation":"HFA","title":"Psalm 111","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_112.mp3","translation":"HFA","title":"Psalm 112","themes":["Vertrauen","Hoffnung"],"approved":true},
  {"filename":"PSA_113.mp3","translation":"HFA","title":"Psalm 113","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_114.mp3","translation":"HFA","title":"Psalm 114","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_115.mp3","translation":"HFA","title":"Psalm 115","themes":["Vertrauen","Lob"],"approved":true},
  {"filename":"PSA_116.mp3","translation":"HFA","title":"Psalm 116","themes":["Dank","Schutz"],"approved":true},
  {"filename":"PSA_117.mp3","translation":"HFA","title":"Psalm 117","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_118.mp3","translation":"HFA","title":"Psalm 118","themes":["Dank","Schutz","Vertrauen"],"approved":true},
  {"filename":"PSA_119.mp3","translation":"HFA","title":"Psalm 119","themes":["Führung","Vertrauen","Hoffnung"],"approved":true},
  {"filename":"PSA_120.mp3","translation":"HFA","title":"Psalm 120","themes":["Klage","Schutz"],"approved":true},
  {"filename":"PSA_121.mp3","translation":"HFA","title":"Psalm 121","themes":["Schutz","Vertrauen","Ruhe"],"approved":true},
  {"filename":"PSA_122.mp3","translation":"HFA","title":"Psalm 122","themes":["Ruhe","Hoffnung","Lob"],"approved":true},
  {"filename":"PSA_123.mp3","translation":"HFA","title":"Psalm 123","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_124.mp3","translation":"HFA","title":"Psalm 124","themes":["Dank","Schutz"],"approved":true},
  {"filename":"PSA_125.mp3","translation":"HFA","title":"Psalm 125","themes":["Vertrauen","Schutz"],"approved":true},
  {"filename":"PSA_126.mp3","translation":"HFA","title":"Psalm 126","themes":["Dank","Hoffnung"],"approved":true},
  {"filename":"PSA_127.mp3","translation":"HFA","title":"Psalm 127","themes":["Vertrauen","Schlaf","Ruhe"],"approved":true},
  {"filename":"PSA_128.mp3","translation":"HFA","title":"Psalm 128","themes":["Dank","Führung"],"approved":true},
  {"filename":"PSA_129.mp3","translation":"HFA","title":"Psalm 129","themes":["Klage","Schutz"],"approved":false},
  {"filename":"PSA_130.mp3","translation":"HFA","title":"Psalm 130","themes":["Vergebung","Hoffnung","Vertrauen"],"approved":true},
  {"filename":"PSA_131.mp3","translation":"HFA","title":"Psalm 131","themes":["Ruhe","Vertrauen","Schlaf"],"approved":true},
  {"filename":"PSA_132.mp3","translation":"HFA","title":"Psalm 132","themes":["Hoffnung","Vertrauen"],"approved":true},
  {"filename":"PSA_133.mp3","translation":"HFA","title":"Psalm 133","themes":["Ruhe","Dank"],"approved":true},
  {"filename":"PSA_134.mp3","translation":"HFA","title":"Psalm 134","themes":["Lob","Schlaf"],"approved":true},
  {"filename":"PSA_135.mp3","translation":"HFA","title":"Psalm 135","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_136.mp3","translation":"HFA","title":"Psalm 136","themes":["Dank","Lob"],"approved":true},
  {"filename":"PSA_137.mp3","translation":"HFA","title":"Psalm 137","themes":["Klage","Angst"],"approved":false},
  {"filename":"PSA_138.mp3","translation":"HFA","title":"Psalm 138","themes":["Dank","Vertrauen"],"approved":true},
  {"filename":"PSA_139.mp3","translation":"HFA","title":"Psalm 139","themes":["Trost","Vertrauen","Schutz"],"approved":false},
  {"filename":"PSA_140.mp3","translation":"HFA","title":"Psalm 140","themes":["Schutz","Klage"],"approved":false},
  {"filename":"PSA_141.mp3","translation":"HFA","title":"Psalm 141","themes":["Führung","Schutz"],"approved":true},
  {"filename":"PSA_142.mp3","translation":"HFA","title":"Psalm 142","themes":["Klage","Hoffnung"],"approved":true},
  {"filename":"PSA_143.mp3","translation":"HFA","title":"Psalm 143","themes":["Führung","Klage","Vertrauen"],"approved":true},
  {"filename":"PSA_144.mp3","translation":"HFA","title":"Psalm 144","themes":["Schutz","Dank"],"approved":false},
  {"filename":"PSA_145.mp3","translation":"HFA","title":"Psalm 145","themes":["Lob","Dank","Vertrauen"],"approved":true},
  {"filename":"PSA_146.mp3","translation":"HFA","title":"Psalm 146","themes":["Lob","Hoffnung"],"approved":true},
  {"filename":"PSA_147.mp3","translation":"HFA","title":"Psalm 147","themes":["Lob","Trost"],"approved":true},
  {"filename":"PSA_148.mp3","translation":"HFA","title":"Psalm 148","themes":["Lob","Dank"],"approved":true},
  {"filename":"PSA_149.mp3","translation":"HFA","title":"Psalm 149","themes":["Lob","Schutz"],"approved":false},
  {"filename":"PSA_150.mp3","translation":"HFA","title":"Psalm 150","themes":["Lob","Dank"],"approved":true}
]
```

## Handy-Ablauf

1. **Thema + Länge:** große Themenkacheln, darunter 10/20/30/40/60 Minuten. Standard „Ruhe · 30 Minuten“. Zufallsauswahl nur aus HFA, vorhandenen, `approved: true` und thematisch passenden vollständigen Aufnahmen; exakte Themen-Tags statt Teilstring-Suche. Für „Schlaf“ zusätzlich `Ruhe` zulassen, wenn die Auswahl sonst zu kurz ist, diese Erweiterung anzeigen. Ziel durch Auswahl mit möglichst kleiner Längenabweichung treffen, Reihenfolge intern würfeln; „Neu mischen“ optional. Eine kompakte Vorschau zeigt Psalmfolge und wirkliche Dauer.
2. **Hintergrund:** „Automatisch passend“ ist vorausgewählt und greift auf eine vorab kuratierte, lizenzierte Motivsammlung zu. Darunter drei sichtbare Vorschaubilder und „Eigenes Bild“. Keine Datei notwendig; bei leerer Sammlung ein ruhiger dunkler Verlauf als Fallback. Musik automatisch aus lizenzierter Bibliothek oder standardmäßig aus, falls keine freigegebene Spur existiert.
3. **Video erstellen:** ein großer Button. Während GitHub Actions läuft: Status und Fortschritt, danach „MP4 herunterladen“; Fehler verständlich und mit „Erneut versuchen“. Download-Link rechtzeitig vor Ablauf sichern (bestehende Exporte laut README 14 Tage). Kein YouTube-Upload durch das Tool.

„Mehr Optionen“ als zugeklappter Bereich: Versmarken, manuelle Psalmfolge, Dubletten/Wiederholung, Musik und Pegel, Bildmodus, 9:16, Auflösung, Seed, Katalogpflege/Import. Auf 360–430 px Breite einspaltig, große Touchflächen, feste untere Aktionsfläche, keine dreispaltige Studioansicht. Bestehende Zufallslogik nimmt nur Dateien, die vollständig in die Restzeit passen, und kann deutlich zu kurz enden; sie prüft Themen bislang als Teilstring. Diese beiden Punkte ändern. Metadaten für Hintergrundmotive und Rechte in GitHub-Releases pflegen; Rendern bleibt in Actions. [Projekt-README](https://github.com/lou1s19/faithcut-video-ersteller/blob/main/README.md).

## Bildstil und Suchbegriffe

Die [erste Pinterest-Referenz](https://pin.it/2fWHJDlA6) und die [zweite](https://pin.it/Wtt8SThl5) zeigen eine kleine Jesusfigur auf oder bei stürmischem Wasser, neblige Weite, viel dunkles Blau, Grau, Braun/Olive und einen warmen goldenen Lichtschein. Stimmung: still, schützend, hoffnungsvoll, filmisch und gemäldeartig. Stockfotos können Wasser, Nebel, ferne menschliche Silhouette und Gegenlicht übernehmen; sie stellen dabei nicht zwingend Jesus dar. Keine Pinterest-Datei übernehmen. Pexels und Unsplash erlauben ihre **eigenen** Bilder grundsätzlich auch kommerziell; Foto-Detailseite und erkennbare Personen/Marken separat prüfen. [Pexels-Lizenz](https://www.pexels.com/legal-pages/license/) · [Unsplash-Lizenz](https://unsplash.com/license).

Je Zeile fünf englische Suchanfragen, geeignet für beide Plattformen:

| Thema | Suchbegriffe für Pexels/Unsplash |
| --- | --- |
| Ruhe | misty lake sunrise; calm sea horizon; quiet meadow fog; still forest lake; soft dawn mountains |
| Schlaf | moonlit ocean; dark blue night sky; quiet stars landscape; misty lake night; soft twilight clouds |
| Trost | warm light through fog; silhouette by sea sunrise; gentle sun rays forest; lonely shore golden light; peaceful rain window |
| Vertrauen | path into sunrise; lighthouse in storm; distant figure ocean; mountain trail dawn; boat calm sea |
| Schutz | sheltered cove mist; lighthouse waves dusk; forest canopy light; safe harbor sunrise; mountains after storm |
| Hoffnung | sunrise after storm; golden horizon sea; first light misty valley; sunlight through clouds; dawn over water |
| Dank | golden meadow morning; sunlit wheat field; peaceful harvest landscape; warm forest morning; flowers in sunrise |
| Lob | dramatic sun rays mountains; vast sky golden clouds; ocean sunset panorama; mountain sunrise clouds; sunlight over valley |
| Vergebung | clearing clouds over sea; fresh rain sunrise; white flowers soft light; open road dawn; gentle river morning |
| Angst | stormy sea distant light; foggy path sunrise; dark clouds breaking light; night lake horizon; lighthouse in fog |
| Klage | rain on quiet lake; solitary tree fog; overcast sea horizon; misty empty beach; blue hour mountains |
| Führung | winding path golden light; forest trail sunrise; mountain path mist; footsteps beach dawn; road through fog light |

## Offene Fragen an dich

1. Sind die 150 MP3s nachweislich eigene HFA-Lesungen, und liegt eine schriftliche Erlaubnis für Veröffentlichung auf YouTube vor? Welche Musik darf mit veröffentlicht werden?
2. Soll der Standard ausschließlich friedliche **ganze** Psalmen verwenden, oder dürfen nach geprüften Versmarken passende Ausschnitte aus gemischten Psalmen hinein?
3. Soll ein Video die gewählte Zeit möglichst genau erreichen, auch wenn ein Psalm später wiederholt wird, oder ist eine kürzere tatsächliche Dauer besser?
4. Soll das Titelbild ausdrücklich Jesus zeigen? Dann braucht es eigene beziehungsweise dafür lizenzierte Kunst; die Stockfoto-Suche liefert vor allem symbolische Naturmotive.
