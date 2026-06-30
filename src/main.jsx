import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const sourceOptions = [
  { id: "local", label: "Lokal hochladen", help: "Bilder direkt vom Rechner auswaehlen." },
  { id: "drive", label: "Google Drive", help: "Oeffentlichen Drive-Ordner verwenden." }
];
const audioAccept = ".mp3,.wav,.m4a,.aac,.ogg,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg";

function friendlyError(error, fallback) {
  const message = error?.message || fallback;
  if (/FUNCTION_INVOCATION_TIMEOUT|invocation timeout|504|timeout/i.test(message)) {
    return "Der Render dauert fuer Vercel zu lange. Reduziere Bilderanzahl oder Audio-Laenge, oder rendere lokal mit npm run dev.";
  }
  if (/string did not match|expected pattern/i.test(message)) {
    return "Der Link oder die Datei passt nicht zum erwarteten Format. Bitte pruefe die Auswahl und versuche es erneut.";
  }
  return message;
}

async function readJsonResponse(response, fallback) {
  const contentType = response.headers.get("content-type") || "";
  if (response.status === 504) {
    throw new Error("FUNCTION_INVOCATION_TIMEOUT");
  }
  if (contentType.includes("application/json")) return response.json();
  const text = await response.text();
  if (!response.ok) throw new Error(text || fallback);
  return {};
}

function App() {
  const [sourceMode, setSourceMode] = useState("local");
  const [images, setImages] = useState([]);
  const [audio, setAudio] = useState(null);
  const [folderPath, setFolderPath] = useState("");
  const [driveFolderUrl, setDriveFolderUrl] = useState("");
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

  const isDriveMode = sourceMode === "drive";
  const requestedCount = Math.max(1, Number(count || 1));
  const localPreviewImages = useMemo(() => images.slice(0, 8).map((file) => URL.createObjectURL(file)), [images]);
  const drivePreviewImages = useMemo(() => driveImages.slice(0, 8).map((image) => image.thumbnailUrl), [driveImages]);
  const previewImages = isDriveMode ? drivePreviewImages : localPreviewImages;
  const localSourceReady = images.length > 0 || Boolean(folderPath.trim());
  const localNeedsMoreUploads = !isDriveMode && images.length > 0 && !folderPath.trim() && images.length < requestedCount;
  const driveSourceReady = Boolean(driveFolderUrl.trim()) && driveStatus === "loaded" && driveImages.length >= requestedCount;
  const canRender = (isDriveMode ? driveSourceReady : localSourceReady && !localNeedsMoreUploads) && status !== "rendering";
  const needsDriveCheck = isDriveMode && driveFolderUrl.trim() && driveStatus !== "loaded";
  const driveNeedsMoreImages = isDriveMode && driveStatus === "loaded" && driveImages.length < requestedCount;

  useEffect(() => {
    return () => {
      localPreviewImages.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [localPreviewImages]);

  function chooseSourceMode(mode) {
    setSourceMode(mode);
    setResult(null);
    setError("");
  }

  async function loadDriveImages() {
    setDriveStatus("loading");
    setDriveError("");
    setDriveImages([]);
    setResult(null);

    try {
      const response = await fetch("/api/drive-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driveFolderUrl: driveFolderUrl.trim() })
      });
      const data = await readJsonResponse(response, "Drive-Bilder konnten nicht geladen werden.");
      if (!response.ok) throw new Error(data.error || "Drive-Bilder konnten nicht geladen werden.");
      setDriveImages(data.images || []);
      setDriveStatus("loaded");
    } catch (err) {
      setDriveError(friendlyError(err, "Drive-Bilder konnten nicht geladen werden."));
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
      if (isDriveMode) {
        if (!driveFolderUrl.trim()) {
          throw new Error("Bitte fuege zuerst einen Google-Drive-Ordnerlink ein.");
        }
        if (driveStatus !== "loaded" || driveImages.length < requestedCount) {
          throw new Error("Bitte lade zuerst die Drive-Bilder und stelle sicher, dass genug Bilder gefunden wurden.");
        }
        const formData = new FormData();
        formData.append("driveFolderUrl", driveFolderUrl.trim());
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

      const data = await readJsonResponse(response, "Rendern fehlgeschlagen.");
      if (!response.ok) throw new Error(data.error || "Rendern fehlgeschlagen.");
      setResult(data);
      setStatus("done");
    } catch (err) {
      setError(friendlyError(err, "Rendern fehlgeschlagen."));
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
          <div className="source-toggle" role="radiogroup" aria-label="Bildquelle">
            {sourceOptions.map((option) => (
              <button
                type="button"
                className={sourceMode === option.id ? "selected" : ""}
                onClick={() => chooseSourceMode(option.id)}
                aria-pressed={sourceMode === option.id}
                key={option.id}
              >
                <span>{option.label}</span>
                <small>{option.help}</small>
              </button>
            ))}
          </div>

          {!isDriveMode && (
            <>
              <label className="dropzone">
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(event) => {
                    setImages(Array.from(event.target.files || []));
                    setResult(null);
                    setError("");
                  }}
                />
                <span>Bilder hochladen</span>
                <small>{images.length ? `${images.length} Bilder ausgewaehlt` : "JPG, PNG, WEBP oder TIFF"}</small>
              </label>

              <label className="field">
                <span>Lokaler Server-Ordner (optional)</span>
                <input
                  value={folderPath}
                  onChange={(event) => setFolderPath(event.target.value)}
                  placeholder="Optionaler Ordnerpfad"
                />
              </label>
              <p className="source-note">Fuer einfache lokale Nutzung reicht Bilder hochladen. Ein Ordnerpfad funktioniert nur beim lokalen Start mit npm run dev.</p>
            </>
          )}

          {isDriveMode && (
            <>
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
                  placeholder="Drive-Ordnerlink einfuegen"
                />
              </label>
              <button className="secondary-button" type="button" onClick={loadDriveImages} disabled={!driveFolderUrl.trim() || driveStatus === "loading"}>
                {driveStatus === "loading" ? "Lade Drive-Bilder..." : "Drive-Bilder laden"}
              </button>
              {driveStatus === "loaded" && (
                <p className={`drive-status ${driveImages.length < requestedCount ? "warn" : "ok"}`}>
                  {driveImages.length} Drive-Bilder gefunden
                  {driveImages.length < requestedCount ? ` · mindestens ${requestedCount} benoetigt` : ""}
                </p>
              )}
              {driveError && <p className="drive-status error">{driveError}</p>}
            </>
          )}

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
          {!isDriveMode && localNeedsMoreUploads && (
            <p className="message warn">Du hast {images.length} Bilder hochgeladen, aber {requestedCount} ausgewaehlt. Lade mehr Bilder hoch oder senke die Anzahl.</p>
          )}
          {needsDriveCheck && <p className="message warn">Pruefe zuerst mit `Drive-Bilder laden`, ob der Ordner gelesen werden kann.</p>}
          {driveNeedsMoreImages && <p className="message warn">Der Drive-Ordner enthaelt weniger Bilder als aktuell angefordert.</p>}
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
