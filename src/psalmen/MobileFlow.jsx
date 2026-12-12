import React, { useState } from "react";
import Library, { MetadataEditor } from "./Library";
import Sequence from "./Sequence";
import { download, time } from "./api";
import MediaStep from "./MediaStep";
import CopyHelpers from "./CopyHelpers";
import { HOOK_SUGGESTIONS, PLATFORMS, STYLES, THEMES, creditText, platformDefaults, stockCredits } from "./selection";

export default function MobileFlow(props) {
  const {
    rows, visibleRows, clips, setClips, theme, setTheme, minutes, setMinutes, platform, choosePlatform,
    style, chooseStyle, hook, setHook, images, intro, chooseIntro, addIntro, introUpload, deleteIntro, pick, message, setMessage, background, setBackground, music,
    mode, setMode, volume, setVolume, format, setFormat, resolution, setResolution,
    translation, setTranslation, collection, setCollection, editing, setEditing,
    busy, upload, media, random, render, job, importCatalog, saveEditorial, total,
    stock, plan, replan, tracks, chooseMusic, addMusic, musicUpload, deleteMusic,
  } = props;
  const [advanced, setAdvanced] = useState(false);
  const credits = creditText(plan, stock);
  function copyCredits() {
    navigator.clipboard?.writeText(credits)
      .then(() => setMessage("Bildnachweise kopiert."))
      .catch(() => setMessage("Kopieren nicht möglich. Bitte den Text markieren."));
  }
  return <div className="app simple-studio">
    <header><span className="brand">Psalmen Studio</span><span className="header-hint">Dein ruhiges Psalmvideo</span></header>
    {message && <div className="notice" role="status">{message}<button aria-label="Meldung schließen" onClick={() => setMessage("")}>Schließen</button></div>}
    <div className="steps">
      <section className="panel step"><span className="step-number">1</span><h2>Plattform, Thema und Länge</h2>
        <div className="platform-grid" role="group" aria-label="Plattform wählen">
          {Object.entries(PLATFORMS).map(([id, item]) => <button key={id} type="button" className={platform === id ? "chosen" : ""} aria-pressed={platform === id} onClick={() => choosePlatform(id)}>
            {item.label}<small>{item.format === "landscape" ? "Querformat 16:9" : "Hochformat 9:16"}</small></button>)}
        </div>
        {platform === "tiktok" && <>
          <div className="style-grid" role="group" aria-label="Stil wählen">
            {Object.entries(STYLES).map(([id, item]) => <button key={id} type="button" className={style === id ? "chosen" : ""} aria-pressed={style === id} onClick={() => chooseStyle(id)}>{item.label}</button>)}
          </div>
          <p className="hint style-hint">{STYLES[style].hint}</p>
        </>}
        <div className="theme-grid" role="group" aria-label="Thema wählen">
          {THEMES.map((name) => <button key={name} type="button" className={theme === name ? "chosen" : ""} aria-pressed={theme === name} onClick={() => { setTheme(name); pick(name, minutes); }}>{name}</button>)}
        </div>
        <div className={platformDefaults(platform).lengths.length === 4 ? "length-grid short-lengths" : "length-grid"} role="group" aria-label="Länge wählen">
          {platformDefaults(platform).lengths.map((n) => <button key={n} type="button" className={minutes === n ? "chosen" : ""} aria-pressed={minutes === n} onClick={() => { setMinutes(n); pick(theme, n); }}>{n} Min.</button>)}
        </div>
        <div className="selection-summary"><span>{clips.length ? `${clips.length} ${clips.length === 1 ? "Psalm" : "Psalmen"} · ${time(total)}` : "Noch keine Auswahl"}</span>
          <button type="button" onClick={() => pick()}>Neu mischen</button></div>
        {clips.length > 0 && <p className="hint">{clips.map((clip) => clip.label).join(" · ")}</p>}
      </section>
      <MediaStep {...{ style, images, intro, chooseIntro, addIntro, introUpload, deleteIntro, background, setBackground, setMode, media, stock, plan, replan, tracks, music, chooseMusic, addMusic, musicUpload, deleteMusic }} />
      <section className="panel step create-step"><span className="step-number">3</span><h2>Video erstellen</h2>
        <p className="hint">{format === "landscape" ? "16:9" : "9:16"}{platform === "tiktok" ? ` · Stil ${STYLES[style].label}` : ""} · {clips.length ? time(total) : `${minutes} Minuten`} · {music ? `Musik: ${music.name}` : "ohne Musik"}{style === "natur" ? (intro ? ` · Intro-Bild: ${intro.name}` : " · ohne Intro-Bild (Schritt 2)") : ""}</p>
        {style === "natur" && <div className="hook-field">
          <label>Satz oben im Fenster, die ersten 3 Sekunden (leer lassen für keinen)
            <input type="text" maxLength={80} value={hook} onChange={(e) => setHook(e.target.value)} placeholder="Zum Beispiel: Hör das vor dem Einschlafen" />
          </label>
          <div className="hook-chips" role="group" aria-label="Vorschläge für den Satz">
            {HOOK_SUGGESTIONS.map((text) => <button key={text} type="button" className={hook === text ? "chosen" : ""} aria-pressed={hook === text} onClick={() => setHook(hook === text ? "" : text)}>{text}</button>)}
          </div>
        </div>}
        <button className="primary create-button" disabled={!clips.length || job?.status === "running"} onClick={render}>
          {job?.status === "running" ? "Video wird erstellt …" : "Video erstellen"}</button>
        {job && <div className="job-state" role="status"><span>{job.message}</span>
          {job.status === "running" && <progress max="100" value={job.progress} />}
          {job.url && <a className="primary" href={job.url}>MP4 herunterladen</a>}
          {job.log && <a href={job.log} target="_blank" rel="noreferrer">Protokoll öffnen</a>}
        </div>}
        <CopyHelpers platform={platform} theme={theme} minutes={minutes} psalms={clips.map((clip) => clip.label)} clips={clips} />
      </section>
    </div>
    <details className="more-options" open={advanced} onToggle={(e) => setAdvanced(e.currentTarget.open)}>
      <summary>Mehr Optionen</summary>
      <div className="layout advanced-layout">
        <Library rows={visibleRows} selected={clips.map((clip) => clip.id)} toggle={props.toggle} edit={setEditing}
          upload={upload} busy={busy} translation={translation} setTranslation={setTranslation}
          collection={collection} setCollection={setCollection} random={random} />
        <div className="center"><Sequence clips={clips} rows={visibleRows} setClips={setClips} background={background} mode={mode} format={format} />
          {editing && <MetadataEditor key={editing.id} row={editing} onSave={(row) => props.setRows((current) => current.map((item) => item.id === row.id ? row : item))} onClose={() => setEditing(null)} onDelete={props.deleteRecording} report={setMessage} />}
        </div>
        <aside className="panel settings"><h2>Bild und Ton</h2>
          <label>Darstellung<select value={mode} onChange={(e) => setMode(e.target.value)}><option value="still">Standbild</option><option value="motion">Sanfte Bewegung</option><option value="video">Video</option></select></label>
          <label>Musiklautstärke · {Math.round(volume * 100)} %<input type="range" min="0" max=".5" step=".01" value={volume} onChange={(e) => setVolume(Number(e.target.value))} /></label>
          <label>Seitenverhältnis<select value={format} onChange={(e) => setFormat(e.target.value)}><option value="landscape">YouTube · 16:9</option><option value="portrait">TikTok und Shorts · 9:16</option></select></label>
          <label>Auflösung<select value={resolution} onChange={(e) => setResolution(e.target.value)}><option value="1080">1080p</option><option value="720">720p</option></select></label>
          {!background && credits && <>
            <h2>Bildnachweise</h2>
            <p className="hint">Für die YouTube-Beschreibung.</p>
            <ul className="credit-list">{stockCredits(plan, stock).map((credit) => <li key={credit.id}>{credit.kind}: {credit.authorUrl ? <a href={credit.authorUrl} target="_blank" rel="noreferrer">{credit.author}</a> : credit.author} (Pixabay) {credit.sourceUrl && <a href={credit.sourceUrl} target="_blank" rel="noreferrer">Quelle</a>}</li>)}</ul>
            <button type="button" onClick={copyCredits}>Kopieren</button>
          </>}
          <h2>Katalog</h2><button onClick={saveEditorial}>Themen und Freigaben speichern</button>
          <label className="file-button">Katalog importieren<input type="file" accept="application/json,.json" onChange={(e) => importCatalog(e.target.files[0])} /></label>
          <button onClick={() => download(rows, "psalmen.json")}>Katalog exportieren</button>
        </aside>
      </div>
    </details>
  </div>;
}
