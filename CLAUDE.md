# FaithCut Video-Ersteller

Vite + React, Vercel-Functions in `api/`. Zwei Modi: Foto-Loops (Render in Vercel-Function, kurz) und Psalmen-Studio (komplett online über GitHub).

- `npm run build`, `npm test` (Vitest + Python-unittest), Deploy: Vercel-Projekt `faithcut-video-ersteller`.
- Psalmen-Studio: Speicher = GitHub-Releases `psalmen-audio`, `psalmen-media`, `psalmen-exports`; Render = `.github/workflows/psalmen-render.yml` (`scripts/psalmen_render.py`). Logik in `api/_lib/` (core = reine Funktionen, router = Endpunkte, github = REST).
- Louis will nichts lokal laufen lassen. Keine Lösung bauen, die einen lokalen Server braucht.
- Neue Audio-Ordner importiert Claude selbst: `node scripts/psalmen-import.mjs "<ordner>" HFA Psalmen` (iCloud-Dateien vorher mit `brctl download` bzw. `cp` herunterladen).
- Vercel-Env: `GITHUB_TOKEN` (fein-granular, nur dieses Repo), `PSALMEN_PASSWORD`, `GOOGLE_DRIVE_API_KEY`.
- Texte deutsch, echte Umlaute, keine Gedankenstriche.
