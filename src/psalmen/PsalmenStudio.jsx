import React, { useEffect, useState } from "react";
import Library, { MetadataEditor } from "./Library";
import Sequence from "./Sequence";
import { api, json, download } from "./api";
import "./style.css";

export default function PsalmenStudio() {
  const [rows, setRows] = useState([]);
  const [serviceError, setServiceError] = useState("");
  const [clips, setClips] = useState([]);
  const [translation, setTranslation] = useState("HFA");
  const [collection, setCollection] = useState("Psalmen");
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [background, setBackground] = useState(null);
  const [music, setMusic] = useState(null);
  const [mode, setMode] = useState("still");
  const [volume, setVolume] = useState(0.12);
  const [format, setFormat] = useState("landscape");
  const [resolution, setResolution] = useState("1080");
  const [repository, setRepository] = useState(
    "lou1s19/faithcut-video-ersteller",
  );
  const [branch, setBranch] = useState("main");
  const [syncing, setSyncing] = useState(false);
  const [jobId, setJobId] = useState(null);
  const [job, setJob] = useState(null);
  useEffect(() => {
    api("/catalog")
      .then(setRows)
      .catch((error) => setServiceError(error.message));
  }, []);
  useEffect(() => {
    if (!jobId) return;
    let stopped = false;
    const timer = setInterval(async () => {
      try {
        const result = await api("/jobs/" + jobId);
        if (stopped) return;
        setJob(result);
        if (result.status !== "running") setJobId(null);
      } catch (error) {
        if (!stopped) {
          setMessage(error.message);
          setJobId(null);
        }
      }
    }, 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [jobId]);
  const makeClip = (row) => ({
    key: crypto.randomUUID(),
    id: row.id,
    start: 0,
    end: row.duration,
    label: row.title,
  });
  function toggle(row) {
    setClips((current) =>
      current.some((clip) => clip.id === row.id)
        ? current.filter((clip) => clip.id !== row.id)
        : [...current, makeClip(row)],
    );
  }
  async function upload(files) {
    setBusy(true);
    let count = 0;
    const errors = [];
    for (const file of Array.from(files).filter((file) =>
      /\.(mp3|wav|m4a|ogg|flac)$/i.test(file.name),
    )) {
      try {
        const form = new FormData();
        form.append("file", file);
        form.append("translation", translation);
        form.append(
          "collection",
          collection === "Alle Bücher" ? "Weitere Bücher" : collection,
        );
        await api("/audio", { method: "POST", body: form });
        count++;
        setMessage(`${count} Aufnahmen importiert …`);
      } catch (error) {
        errors.push(`${file.name}: ${error.message}`);
      }
    }
    try {
      setRows(await api("/catalog"));
    } catch (error) {
      errors.push(error.message);
    }
    setMessage(
      `${count} Aufnahmen importiert.${errors.length ? " " + errors.join(" · ") : ""}`,
    );
    setBusy(false);
  }
  function random(filtered, theme, minutes) {
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 240)
      return setMessage("Bitte eine Länge zwischen 1 und 240 Minuten wählen.");
    const eligible = filtered.filter(
      (row) =>
        row.approved &&
        (!theme.trim() ||
          row.themes.some((t) =>
            t.trim().toLowerCase().includes(theme.trim().toLowerCase()),
          )),
    );
    for (let i = eligible.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
    }
    let remaining = minutes * 60;
    const selected = [];
    for (const row of eligible) {
      if (row.duration <= remaining) {
        selected.push(makeClip(row));
        remaining -= row.duration;
      }
    }
    if (!selected.length)
      return setMessage(
        "Keine freigegebene Aufnahme passt zu Thema und Länge. Öffne „Bearbeiten“, um passende Aufnahmen freizugeben.",
      );
    setClips(selected);
    setMessage(`${selected.length} passende Aufnahmen ausgewählt.`);
  }
  async function media(file, setter) {
    if (!file) return;
    try {
      const form = new FormData();
      form.append("file", file);
      setter(await api("/media", { method: "POST", body: form }));
    } catch (error) {
      setMessage(error.message);
    }
  }
  async function render() {
    try {
      setMessage("");
      setJob({
        status: "running",
        progress: 0,
        message: "Export wird gestartet",
      });
      const result = await api(
        "/render",
        json("POST", {
          clips,
          background: background?.id,
          mode,
          music: music?.id,
          volume,
          format,
          resolution,
        }),
      );
      setJobId(result.id);
    } catch (error) {
      setJob(null);
      setMessage(error.message);
    }
  }
  async function importCatalog(file) {
    if (!file) return;
    try {
      const entries = JSON.parse(await file.text());
      const result = await api("/catalog/import", json("POST", entries));
      setRows(await api("/catalog"));
      setMessage(
        `${result.updated} vorhandene Aufnahmen mit Katalogdaten aktualisiert.`,
      );
    } catch (error) {
      setMessage(error.message);
    }
  }
  async function github(action) {
    setSyncing(true);
    try {
      const result = await api(
        "/github/" + action,
        json("POST", { repository, branch }),
      );
      if (action === "load") setRows(await api("/catalog"));
      setMessage(
        action === "load"
          ? `${result.updated} Aufnahmen aus GitHub aktualisiert.`
          : `${result.saved} Aufnahmen auf GitHub gespeichert.`,
      );
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSyncing(false);
    }
  }
  if (serviceError) {
    return (
      <div className="app">
        <header>
          <span className="brand">Psalmen Studio</span>
        </header>
        <section className="panel setup-notice">
          <h2>Psalmen-Studio lokal starten</h2>
          <p>{serviceError}</p>
          <a
            href="https://github.com/lou1s19/faithcut-video-ersteller#psalmen-studio"
            target="_blank"
            rel="noreferrer"
          >
            Einrichtung auf GitHub öffnen
          </a>
          <button onClick={() => location.reload()}>
            Verbindung erneut prüfen
          </button>
        </section>
      </div>
    );
  }
  return (
    <div className="app">
      <header>
        <span className="brand">Psalmen Studio</span>
        <button
          className="primary"
          disabled={!clips.length || job?.status === "running"}
          onClick={render}
        >
          {job?.status === "running"
            ? "Video wird erstellt …"
            : "Video erstellen"}
        </button>
      </header>
      {message && (
        <div className="notice" role="status">
          {message}
          <button aria-label="Meldung schließen" onClick={() => setMessage("")}>
            Schließen
          </button>
        </div>
      )}
      {job && (
        <div className="notice" role="status">
          <span>{job.message}</span>
          {job.status === "running" && (
            <progress max="100" value={job.progress} />
          )}{" "}
          {job.url && (
            <a className="primary" href={job.url}>
              MP4 herunterladen
            </a>
          )}
        </div>
      )}
      <div className="layout">
        <Library
          rows={rows}
          selected={clips.map((clip) => clip.id)}
          toggle={toggle}
          edit={setEditing}
          upload={upload}
          busy={busy}
          translation={translation}
          setTranslation={setTranslation}
          collection={collection}
          setCollection={setCollection}
          random={random}
        />
        <div className="center">
          <Sequence
            clips={clips}
            rows={rows}
            setClips={setClips}
            background={background}
            mode={mode}
            format={format}
          />
          {editing && (
            <MetadataEditor
              key={editing.id}
              row={editing}
              onSave={(row) =>
                setRows((current) =>
                  current.map((item) => (item.id === row.id ? row : item)),
                )
              }
              onClose={() => setEditing(null)}
              report={setMessage}
            />
          )}
        </div>
        <aside className="panel settings">
          <h2>Hintergrund</h2>
          <label>
            Darstellung
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                setBackground(null);
              }}
            >
              <option value="still">Standbild</option>
              <option value="motion">Sanfte Bewegung</option>
              <option value="video">Video</option>
            </select>
          </label>
          <label className="file-button">
            Datei wählen
            <input
              key={mode}
              type="file"
              accept={
                mode === "video"
                  ? "video/mp4,video/webm,video/quicktime"
                  : "image/png,image/jpeg,image/webp"
              }
              onChange={(e) => media(e.target.files[0], setBackground)}
            />
          </label>
          {background && (
            <p className="filename">
              {background.name}{" "}
              <button onClick={() => setBackground(null)}>Entfernen</button>
            </p>
          )}
          <p className="hint">
            Ohne Datei erhält dein Video einen dunklen Hintergrund. Naturclips
            kannst du als MP4 importieren.
          </p>
          <h2>Musik</h2>
          <label className="file-button">
            Musik wählen
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => media(e.target.files[0], setMusic)}
            />
          </label>
          {music && (
            <p className="filename">
              {music.name}{" "}
              <button onClick={() => setMusic(null)}>Entfernen</button>
            </p>
          )}
          <label>
            Lautstärke Musik · {Math.round(volume * 100)} %
            <input
              type="range"
              min="0"
              max=".5"
              step=".01"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
            />
          </label>
          <h2>Format</h2>
          <label>
            Seitenverhältnis
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              <option value="landscape">YouTube · 16:9</option>
              <option value="portrait">TikTok / Shorts · 9:16</option>
            </select>
          </label>
          <label>
            Auflösung
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value)}
            >
              <option value="1080">1080p</option>
              <option value="720">720p · schneller Test</option>
            </select>
          </label>
          <p className="hint">
            Die Vorschau zeigt den Hintergrund und spielt die Lesung. Im
            exportierten MP4 werden Musik und Einblendungen zusammengeführt.
          </p>
        </aside>
      </div>
      <footer>
        <h2>Katalog</h2>
        <label className="file-button">
          Katalog importieren
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => importCatalog(e.target.files[0])}
          />
        </label>
        <button onClick={() => download(rows, "psalmen.json")}>
          Katalog exportieren
        </button>
        <p className="hint">
          JSON mit Themen, Freigaben und Versmarken für dein GitHub-Repository.
          Audiodateien werden separat auf dem Rechner gespeichert, auf dem das
          Tool läuft.
        </p>
        <details className="github">
          <summary>GitHub-Katalog verbinden</summary>
          <div className="github-fields">
            <label>
              Repository
              <input
                placeholder="lou1s19/dein-repository"
                value={repository}
                onChange={(e) => setRepository(e.target.value)}
              />
            </label>
            <label>
              Branch
              <input
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
              />
            </label>
            <button
              disabled={syncing || !repository.trim()}
              onClick={() => github("load")}
            >
              Von GitHub laden
            </button>
            <button
              disabled={syncing || !repository.trim()}
              onClick={() => github("save")}
            >
              Auf GitHub speichern
            </button>
          </div>
          <p className="hint">
            Verwendet psalmen.json. Zuerst die zugehörigen Audios importieren.
            Für private Repositories und zum Speichern benötigt der lokal
            gestartete Server GITHUB_TOKEN mit Zugriff auf dieses Repository.
          </p>
        </details>
      </footer>
    </div>
  );
}
