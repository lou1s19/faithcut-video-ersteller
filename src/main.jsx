import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const defaultDriveFolderUrl = "https://drive.google.com/drive/folders/1cEXf5gvFecfhSmN_2ScZKoFK7BmqGJpv?usp=sharing";
const audioAccept = ".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg";

function App() {
  const [images, setImages] = useState([]);
  const [audio, setAudio] = useState(null);
  const [folderPath, setFolderPath] = useState("");
  const [driveFolderUrl, setDriveFolderUrl] = useState(defaultDriveFolderUrl);
  const [driveImages, setDriveImages] = useState([]);
  const [driveStatus, setDriveStatus] = useState("idle");
  const [driveError, setDriveError] = useState("");
  const [count, setCount] = useState(10);
  const [imageDuration, setImageDuration] = useState(0.18);
  const [preset, setPreset] = useState("nostalgie");
  const [seed, setSeed] = useState("");
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [ffmpegReady, setFfmpegReady] = useState(null);

  useEffect(() => {
    fetch("/api/health")
      .then((response) => response.json())
      .then((data) => setFfmpegReady(data.ffmpeg))
      .catch(() => setFfmpegReady(false));
  }, []);

  const localPreviewImages = useMemo(() => images.slice(0, 8).map((file) => URL.createObjectURL(file)), [images]);
  const drivePreviewImages = useMemo(() => driveImages.slice(0, 8).map((image) => image.thumbnailUrl), [driveImages]);
  const previewImages = localPreviewImages.length ? localPreviewImages : drivePreviewImages;
  const canRender = (images.length > 0 || folderPath.trim() || driveFolderUrl.trim()) && status !== "rendering";
  const needsDriveCheck = driveFolderUrl.trim() && driveImages.length === 0;

  async function loadDriveImages() {
    setDriveStatus("loading");
    setDriveError("");
    setDriveImages([]);
    setResult(null);

    try {
      const response = await fetch("/api/drive-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driveFolderUrl })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Drive-Bilder konnten nicht geladen werden.");
      setDriveImages(data.images || []);
      setDriveStatus("loaded");
    } catch (err) {
      setDriveError(err.message);
      setDriveStatus("error");
    }
  }

  async function renderVideo(event) {
    event.preventDefault();
    setStatus("rendering");
    setResult(null);
    setError("");

    try {
      let response;
      // Lokale Uploads / Server-Ordner haben Vorrang. Nur wenn nichts Lokales
      // gewaehlt ist, wird der Google-Drive-Pfad genutzt (braucht API-Key).
      const useLocal = images.length > 0 || folderPath.trim();
      if (!useLocal && driveFolderUrl.trim()) {
        const formData = new FormData();
        formData.append("driveFolderUrl", driveFolderUrl);
        formData.append("count", count);
        formData.append("imageDuration", imageDuration);
        formData.append("audioDelay", "1");
        formData.append("tailPadding", "1");
        formData.append("preset", preset);
        formData.append("seed", seed);
        if (audio) formData.append("audio", audio);
        response = await fetch("/api/render-drive", {
          method: "POST",
          body: formData
        });
      } else {
        const formData = new FormData();
        images.forEach((file) => formData.append("images", file));
        if (audio) formData.append("audio", audio);
        formData.append("folderPath", folderPath);
        formData.append("count", count);
        formData.append("imageDuration", imageDuration);
        formData.append("audioDelay", "1");
        formData.append("tailPadding", "1");
        formData.append("preset", preset);
        formData.append("seed", seed);
        response = await fetch("/api/render", { method: "POST", body: formData });
      }

      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("video/mp4")) {
        if (!response.ok) throw new Error("Rendern fehlgeschlagen.");
        const blob = await response.blob();
        const durationHeader = response.headers.get("X-FaithCut-Duration");
        setResult({
          url: URL.createObjectURL(blob),
          duration: durationHeader || (audio ? "Audio" : Number(count) * Number(imageDuration)),
          selected: []
        });
        setStatus("done");
        return;
      }

      // Body nur EINMAL als Text lesen, dann defensiv JSON parsen.
      // Bei Plattform-Fehlern (Timeout, Crash, 413, 404) liefert Vercel eine
      // HTML-Seite. response.json() darauf wirft auf Safari/iOS die kryptische
      // Meldung "The string did not match the expected pattern." – das fangen wir hier ab.
      const raw = await response.text();
      let data = null;
      try {
        data = raw ? JSON.parse(raw) : null;
      } catch {
        // Antwort ist kein JSON (HTML-Fehlerseite o. Ae.)
      }

      if (!response.ok) {
        const detail = raw ? raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200) : "";
        throw new Error(
          (data && data.error) ||
            `Render fehlgeschlagen (HTTP ${response.status} ${response.statusText}). ` +
              `Haeufige Ursachen: Timeout (max. 60s), Datei groesser als das Vercel-Limit von 4,5 MB, ` +
              `oder FFmpeg laeuft serverseitig nicht.` +
              (detail ? ` Server-Antwort: ${detail}` : "")
        );
      }

      if (!data) throw new Error("Unerwartete Server-Antwort (kein gueltiges JSON).");
      setResult(data);
      setStatus("done");
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <h1>FaithCut</h1>
          <p>Christliche Kurzvideos aus Bildern und Audio erstellen.</p>
        </div>
        <div className={`health ${ffmpegReady ? "ok" : "warn"}`}>
          {ffmpegReady === null ? "Pruefe FFmpeg" : ffmpegReady ? "FFmpeg bereit" : "FFmpeg fehlt"}
        </div>
      </header>

      <form className="workspace" onSubmit={renderVideo}>
        <section className="panel settings-panel">
          <h2>Quellen</h2>
          <label className="dropzone">
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(event) => setImages(Array.from(event.target.files || []))}
            />
            <span>Bilder hochladen</span>
            <small>{images.length ? `${images.length} Bilder ausgewaehlt` : "JPG, PNG, WEBP oder TIFF"}</small>
          </label>

          <label className="field">
            <span>Google-Drive-Bilderordner</span>
            <input
              value={driveFolderUrl}
              onChange={(event) => {
                setDriveFolderUrl(event.target.value);
                setDriveImages([]);
                setDriveStatus("idle");
                setDriveError("");
              }}
              placeholder="https://drive.google.com/drive/folders/..."
            />
          </label>
          <button className="secondary-button" type="button" onClick={loadDriveImages} disabled={!driveFolderUrl.trim() || driveStatus === "loading"}>
            {driveStatus === "loading" ? "Lade Drive-Bilder..." : "Drive-Bilder laden"}
          </button>
          {driveStatus === "loaded" && (
            <p className={`drive-status ${driveImages.length < Number(count) ? "warn" : "ok"}`}>
              {driveImages.length} Drive-Bilder gefunden
              {driveImages.length < Number(count) ? ` · mindestens ${count} benoetigt` : ""}
            </p>
          )}
          {driveError && <p className="drive-status error">{driveError}</p>}

          <label className="field">
            <span>Oder lokaler Server-Ordner</span>
            <input
              value={folderPath}
              onChange={(event) => setFolderPath(event.target.value)}
              placeholder="/Users/louis/Pictures/christliche-bilder"
            />
          </label>

          <label className="dropzone compact">
            <input type="file" accept={audioAccept} onChange={(event) => setAudio(event.target.files?.[0] || null)} />
            <span>Audio hinzufuegen</span>
            <small>{audio ? audio.name : "Optional: MP3, WAV, M4A"}</small>
          </label>

          <h2>Video-Look</h2>
          <label className="field">
            <span>Zufaellige Bilder</span>
            <input type="number" min="1" max="80" value={count} onChange={(event) => setCount(event.target.value)} />
          </label>
          <label className="field">
            <span>Sekunden pro Bild</span>
            <input
              type="number"
              min="0.05"
              max="3"
              step="0.01"
              value={imageDuration}
              onChange={(event) => setImageDuration(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Seed nur fuer feste Reihenfolge</span>
            <input value={seed} onChange={(event) => setSeed(event.target.value)} placeholder="Leer lassen = jedes Mal random" />
          </label>
          <div className="preset-row" role="radiogroup" aria-label="Filter Preset">
            {["nostalgie", "lebendig", "clean"].map((item) => (
              <button
                type="button"
                className={preset === item ? "selected" : ""}
                onClick={() => setPreset(item)}
                key={item}
              >
                {item}
              </button>
            ))}
          </div>
        </section>

        <section className="preview-area">
          <div className="thumb-strip">
            {previewImages.length ? previewImages.map((src) => <img src={src} alt="" key={`thumb-${src}`} />) : <span>Noch keine Bilder geladen</span>}
          </div>
        </section>

        <aside className="panel render-panel">
          <h2>Export</h2>
          <p>
            Mit Audio startet der Ton nach 1 Sekunde und am Ende bleibt 1 Sekunde Pause.
            Die Bildfolge wiederholt sich bis zur Audio-Laenge.
            Ohne Audio laeuft jedes ausgewaehlte Bild genau einmal.
          </p>
          {needsDriveCheck && <p className="message warn">Pruefe zuerst mit `Drive-Bilder laden`, ob der Ordner gelesen werden kann.</p>}
          <button className="render-button" disabled={!canRender} type="submit">
            {status === "rendering" ? "Rendere Video..." : "Video erstellen"}
          </button>
          {status === "rendering" && <div className="progress"><span /></div>}
          {error && <p className="message error">{error}</p>}
          {result && (
            <div className="result">
              <video src={result.url} controls />
              <a href={result.url} download="faithcut.mp4">
                MP4 herunterladen
              </a>
              <small>
                {result.duration}s Video
                {result.selected.length ? ` · ${result.selected.length} Bilder` : ""}
              </small>
            </div>
          )}
        </aside>
      </form>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
