import React, { useState } from "react";
import Library, { MetadataEditor } from "./Library";
import Sequence from "./Sequence";
import { download, time } from "./api";
import { THEMES } from "./selection";

export default function MobileFlow(props) {
  const {
    rows, visibleRows, clips, setClips, theme, setTheme, minutes, setMinutes,
    pick, message, setMessage, background, setBackground, music, setMusic,
    mode, setMode, volume, setVolume, format, setFormat, resolution, setResolution,
    translation, setTranslation, collection, setCollection, editing, setEditing,
    busy, upload, media, random, render, job, importCatalog, saveEditorial, total,
  } = props;
  const [advanced, setAdvanced] = useState(false);
  return <div className="app simple-studio">
    <header><span className="brand">Psalmen Studio</span><span className="header-hint">Dein ruhiges Psalmvideo</span></header>
    {message && <div className="notice" role="status">{message}<button aria-label="Meldung schließen" onClick={() => setMessage("")}>Schließen</button></div>}
    <div className="steps">
      <section className="panel step"><span className="step-number">1</span><h2>Thema und Länge</h2>
        <div className="theme-grid" role="group" aria-label="Thema wählen">
          {THEMES.map((name) => <button key={name} type="button" className={theme === name ? "chosen" : ""} aria-pressed={theme === name} onClick={() => { setTheme(name); pick(name, minutes); }}>{name}</button>)}
        </div>
        <div className="length-grid" role="group" aria-label="Länge wählen">
          {[10, 20, 30, 40, 60].map((n) => <button key={n} type="button" className={minutes === n ? "chosen" : ""} aria-pressed={minutes === n} onClick={() => { setMinutes(n); pick(theme, n); }}>{n} Min.</button>)}
        </div>
        <div className="selection-summary"><span>{clips.length ? `${clips.length} Psalmen · ${time(total)}` : "Noch keine Auswahl"}</span>
          <button type="button" onClick={() => pick()}>Neu mischen</button></div>
        {clips.length > 0 && <p className="hint">{clips.map((clip) => clip.label).join(" · ")}</p>}
      </section>
      <section className="panel step"><span className="step-number">2</span><h2>Hintergrund</h2>
        <div className="background-choice">
          <button className={!background ? "auto-background chosen" : "auto-background"} onClick={() => { setBackground(null); setMode("still"); }} aria-pressed={!background}>
            <span className="background-swatch" aria-hidden="true" />Automatisch · ruhig und dunkel
          </button>
          <label className="file-button">Eigenes Bild oder Video wählen<input type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime" onChange={(e) => {
            const file = e.target.files[0]; if (file) { setMode(file.type.startsWith("video/") ? "video" : "still"); media(file, setBackground); }
          }} /></label>
        </div>
        {background && <p className="filename">{background.name} <button onClick={() => setBackground(null)}>Entfernen</button></p>}
      </section>
      <section className="panel step create-step"><span className="step-number">3</span><h2>Video erstellen</h2>
        <p className="hint">{format === "landscape" ? "16:9" : "9:16"} · {clips.length ? time(total) : `${minutes} Minuten`} · {music ? "mit Musik" : "ohne Hintergrundmusik"}</p>
        <button className="primary create-button" disabled={!clips.length || job?.status === "running"} onClick={render}>
          {job?.status === "running" ? "Video wird erstellt …" : "Video erstellen"}</button>
        {job && <div className="job-state" role="status"><span>{job.message}</span>
          {job.status === "running" && <progress max="100" value={job.progress} />}
          {job.url && <a className="primary" href={job.url}>MP4 herunterladen</a>}
          {job.log && <a href={job.log} target="_blank" rel="noreferrer">Protokoll öffnen</a>}
        </div>}
      </section>
    </div>
    <details className="more-options" open={advanced} onToggle={(e) => setAdvanced(e.currentTarget.open)}>
      <summary>Mehr Optionen</summary>
      <div className="layout advanced-layout">
        <Library rows={visibleRows} selected={clips.map((clip) => clip.id)} toggle={props.toggle} edit={setEditing}
          upload={upload} busy={busy} translation={translation} setTranslation={setTranslation}
          collection={collection} setCollection={setCollection} random={random} />
        <div className="center"><Sequence clips={clips} rows={visibleRows} setClips={setClips} background={background} mode={mode} format={format} />
          {editing && <MetadataEditor key={editing.id} row={editing} onSave={(row) => props.setRows((current) => current.map((item) => item.id === row.id ? row : item))} onClose={() => setEditing(null)} report={setMessage} />}
        </div>
        <aside className="panel settings"><h2>Bild und Ton</h2>
          <label>Darstellung<select value={mode} onChange={(e) => setMode(e.target.value)}><option value="still">Standbild</option><option value="motion">Sanfte Bewegung</option><option value="video">Video</option></select></label>
          <label className="file-button">Musik wählen<input type="file" accept="audio/*" onChange={(e) => media(e.target.files[0], setMusic)} /></label>
          {music && <p className="filename">{music.name} <button onClick={() => setMusic(null)}>Entfernen</button></p>}
          <label>Musiklautstärke · {Math.round(volume * 100)} %<input type="range" min="0" max=".5" step=".01" value={volume} onChange={(e) => setVolume(Number(e.target.value))} /></label>
          <label>Seitenverhältnis<select value={format} onChange={(e) => setFormat(e.target.value)}><option value="landscape">YouTube · 16:9</option><option value="portrait">Shorts · 9:16</option></select></label>
          <label>Auflösung<select value={resolution} onChange={(e) => setResolution(e.target.value)}><option value="1080">1080p</option><option value="720">720p</option></select></label>
          <h2>Katalog</h2><button onClick={saveEditorial}>Themen und Freigaben speichern</button>
          <label className="file-button">Katalog importieren<input type="file" accept="application/json,.json" onChange={(e) => importCatalog(e.target.files[0])} /></label>
          <button onClick={() => download(rows, "psalmen.json")}>Katalog exportieren</button>
        </aside>
      </div>
    </details>
  </div>;
}
