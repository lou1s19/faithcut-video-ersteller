# FaithCut Video-Ersteller

Vite + React, Vercel-Functions in `api/`. Zwei Modi: Foto-Loops (Render in Vercel-Function, kurz) und Psalmen-Studio (komplett online über GitHub).

- `npm run build`, `npm test` (Vitest + Python-unittest), Deploy: `npx vercel deploy --prod --yes --global-config ~/.vercel-lou1s19` (Konto louissaks@gmail.com, Team lou1s19s-projects). Git-Deploys werden blockiert (Hobby, Commit-Autor gehört zu Churchpoint).
- Psalmen-Studio: Speicher = GitHub-Releases `psalmen-audio`, `psalmen-media`, `psalmen-exports`; Render = `.github/workflows/psalmen-render.yml` (`scripts/psalmen_render.py`), aufgeteilt: Job `Planen` schneidet die Zeitleiste in bis zu 19 gleich teure Stücke (auch mitten in einem Abschnitt), Matrix `Teil <n>` rendert sein Stück samt Überblendungen als eine Datei, `Fertigstellen` startet parallel, mischt Sprache und Musik, wartet auf alle Teile, hängt sie per Stream-Copy an und lädt nach `psalmen-exports`. Die Jobnamen liest `jobStatus` für den Fortschritt, beim Umbenennen beides ändern. Logik in `api/_lib/` (core = reine Funktionen, router = Endpunkte, github = REST).
- TikTok-Stile `jesus`/`natur` (Request `style`): Bilder und Clips aus Release `psalmen-tiktok` (`tiktok.json`, Schlüssel `jesus` und `videos`), Wortzeiten für die Natur-Untertitel aus `psalmen-audio/words.json` (`scripts/psalm_words.py`); Jesus hat keine Untertitel, Text macht Louis in CapCut. Pausen in `selection.js` (STYLE_PACING) und `psalmen_render.py` (STYLE_*) gleich halten. Bildwahl hängt an der Export-ID (`JOB`), damit Planen, Teile und Fertigstellen dieselben Bilder nehmen.
- Louis will nichts lokal laufen lassen. Keine Lösung bauen, die einen lokalen Server braucht.
- Neue Audio-Ordner importiert Claude selbst: `node scripts/psalmen-import.mjs "<ordner>" HFA Psalmen` (iCloud-Dateien vorher mit `brctl download` bzw. `cp` herunterladen).
- Vercel-Env: `GITHUB_TOKEN` (fein-granular, nur dieses Repo), `PSALMEN_PASSWORD`, `GOOGLE_DRIVE_API_KEY`.
- Texte deutsch, echte Umlaute, keine Gedankenstriche.
