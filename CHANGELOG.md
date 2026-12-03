# Changelog

## 2026-12-04
- Handy-Ablauf in 3 Schritten (Thema und Länge, Hintergrund, Video erstellen), Rest unter „Mehr Optionen“. Themen für alle 150 Psalmen in `src/psalmen/themes.json`, Vorgabe in `PSALMEN-STUDIO-VORGABE.md`.
- Entspannungsrender: 5 s Intro, 3 s Pause zwischen Psalmen, 8 s Outro, Musik blendet ein und aus. Diese Zeiten zählen jetzt in die gewählte Länge (`videoSeconds` in `selection.js`, Werte gleich halten mit `psalmen_render.py`).
- Offen: Probe-Render in GitHub Actions ansehen, Hintergrundbilder je Thema (Pexels/Unsplash), YouTube-Nutzung der HFA-Aufnahmen klären.

## 2026-12-03
- Psalmen-Studio auf online umgestellt: Audios, Katalog, Medien und Exporte liegen in GitHub-Releases, Videos rendert GitHub Actions. Lokaler Python-Server entfernt.
- 150 HFA-Psalmen hochgeladen (`scripts/psalmen-import.mjs`), alte `psalmen.json`-Daten in den Katalog übernommen.
- Passwort-Anmeldung, Upload in 4-MB-Teilen, Tests (Vitest, Python) und CI eingerichtet.
- Offen: Spracherkennung für Versmarken, Stock-Bildsuche.
