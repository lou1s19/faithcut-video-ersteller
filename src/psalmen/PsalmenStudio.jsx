import React, { useEffect, useMemo, useState } from "react";
import MobileFlow from "./MobileFlow";
import { api, json, uploadFile, AuthError } from "./api";
import { choosePassages, choosePsalms, effectiveStyle, imageItems, knownStyle, platformDefaults, planBackgrounds, videoSeconds, withEditorial, sameTrack } from "./selection";
import editorialCatalog from "./themes.json";
import "./style.css";

const MUSIC_KEY = "psalmen-musik";
const PLATFORM_KEY = "psalmen-plattform";
const STYLE_KEY = "psalmen-stil";
const INTRO_KEY = "psalmen-intro";
const NO_INTRO = "ohne";
// Psalms of the last exports (newest first) and where the clip deck continues, so a new video
// neither repeats the last Psalms nor starts with the same pictures.
const RECENT_KEY = "psalmen-zuletzt";
const RECENT_MAX = 24;
const ROTATION_KEY = "psalmen-rotation";
const SHOT_SECONDS = 5;

function recentPsalms() {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch { return []; }
}

function rotationFor(style) {
  const value = Number(remembered(`${ROTATION_KEY}-${style}`));
  return Number.isInteger(value) && value >= 0 ? value : 0;
}
// Music under the TikTok styles is a little louder than under the calm YouTube look.
const DEFAULT_VOLUME = { ruhig: 0.12, jesus: 0.28, natur: 0.28 };

function rememberedPlatform() {
  try { return localStorage.getItem(PLATFORM_KEY) === "tiktok" ? "tiktok" : "youtube"; } catch { return "youtube"; }
}

function rememberedStyle() {
  try { return knownStyle(localStorage.getItem(STYLE_KEY)); } catch { return "ruhig"; }
}

function remembered(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function rememberedMusic() {
  return remembered(MUSIC_KEY);
}

export default function PsalmenStudio() {
  const [rows, setRows] = useState([]);
  const [serviceError, setServiceError] = useState("");
  const [clips, setClips] = useState([]);
  const [theme, setTheme] = useState("Ruhe");
  const [platform, setPlatform] = useState(rememberedPlatform);
  const [minutes, setMinutes] = useState(() => platformDefaults(platform).minutes);
  const [style, setStyle] = useState(rememberedStyle);
  const activeStyle = effectiveStyle(platform, style);
  const [hook, setHook] = useState("");
  const [images, setImages] = useState([]);
  const [intro, setIntro] = useState(null);
  const [introUpload, setIntroUpload] = useState(null);
  const [translation, setTranslation] = useState("HFA");
  const [collection, setCollection] = useState("Psalmen");
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [background, setBackground] = useState(null);
  const [music, setMusic] = useState(null);
  const [musicUpload, setMusicUpload] = useState(null);
  const [mode, setMode] = useState("still");
  const [chosenVolume, setVolume] = useState(null);
  const volume = chosenVolume ?? DEFAULT_VOLUME[activeStyle];
  const [format, setFormat] = useState(() => platformDefaults(platform).format);
  const [resolution, setResolution] = useState("1080");
  const [needsLogin, setNeedsLogin] = useState(false);
  const [password, setPassword] = useState("");
  const [jobId, setJobId] = useState(null);
  const [job, setJob] = useState(null);
  const [stock, setStock] = useState([]);
  const [plan, setPlan] = useState([]);
  const [tracks, setTracks] = useState([]);
  const visibleRows = useMemo(() => rows.map(withEditorial), [rows]);
  const total = videoSeconds(clips, activeStyle);
  function loadCatalog() {
    return api("/catalog")
      .then((result) => {
        setRows(result);
        setClips((current) => {
          if (current.length) return current;
          try { return choosePsalms(result, theme, minutes, Math.random, activeStyle); } catch { return current; }
        });
        setNeedsLogin(false);
        setServiceError("");
      })
      .catch((error) =>
        error instanceof AuthError
          ? setNeedsLogin(true)
          : setServiceError(error.message),
      );
  }
  useEffect(() => {
    loadCatalog();
  }, []);
  function loadExtras() {
    api("/stock")
      .then((items) => setStock(Array.isArray(items) ? items : []))
      .catch(() => setStock([]));
    api("/library")
      .then((items) => {
        const audio = (Array.isArray(items) ? items : []).filter((item) => item.type === "audio");
        setTracks(audio);
        const musicId = rememberedMusic();
        if (musicId) setMusic((current) => current || audio.find((item) => item.id === musicId) || null);
        const pictures = imageItems(items);
        setImages(pictures);
        // Without a remembered choice the first picture is the intro; only "Ohne Intro-Bild" turns it off.
        const introId = remembered(INTRO_KEY);
        if (introId !== NO_INTRO)
          setIntro((current) => current || pictures.find((item) => item.id === introId) || pictures[0] || null);
      })
      .catch(() => { setTracks([]); setImages([]); });
  }
  useEffect(() => {
    if (rows.length) loadExtras();
  }, [rows.length > 0]);
  const clipKeys = clips.map((clip) => clip.key).join();
  function replan() {
    setPlan(planBackgrounds(clips, stock, theme));
  }
  useEffect(replan, [clipKeys, stock, theme]);
  function chooseMusic(item) {
    setMusic(item);
    try { localStorage.setItem(MUSIC_KEY, item?.id || ""); } catch {}
  }
  async function addMusic(file) {
    if (!file || musicUpload) return;
    const existing = sameTrack(tracks, file.name);
    if (existing) {
      chooseMusic(existing);
      setMessage(`${file.name} ist schon in deiner Liste und jetzt ausgewählt.`);
      return;
    }
    setMusicUpload({ name: file.name, progress: 0 });
    try {
      const uploaded = await uploadFile(file, "media", {}, (progress) =>
        setMusicUpload({ name: file.name, progress }));
      const item = { ...uploaded, type: "audio", uploadedAt: new Date().toISOString() };
      setTracks((current) => [item, ...current.filter((track) => track.id !== item.id)]);
      chooseMusic(item);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setMusicUpload(null);
    }
  }
  async function deleteMusic(track) {
    try {
      await api(`/library/${encodeURIComponent(track.id)}`, { method: "DELETE" });
      setTracks((current) => current.filter((item) => item.id !== track.id));
      if (music?.id === track.id) chooseMusic(null);
    } catch (error) {
      setMessage(error.message);
    }
  }
  function chooseIntro(item) {
    setIntro(item);
    try { localStorage.setItem(INTRO_KEY, item?.id || NO_INTRO); } catch {}
  }
  async function addIntro(file) {
    if (!file || introUpload) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setMessage("Bitte ein JPG-, PNG- oder WebP-Bild wählen.");
      return;
    }
    setIntroUpload({ name: file.name, progress: 0 });
    try {
      const uploaded = await uploadFile(file, "media", {}, (progress) =>
        setIntroUpload({ name: file.name, progress }));
      const item = { ...uploaded, type: "image", uploadedAt: new Date().toISOString() };
      setImages((current) => [item, ...current.filter((image) => image.id !== item.id)]);
      chooseIntro(item);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setIntroUpload(null);
    }
  }
  async function deleteIntro(item) {
    try {
      await api(`/library/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      setImages((current) => current.filter((image) => image.id !== item.id));
      if (intro?.id === item.id) chooseIntro(null);
    } catch (error) {
      setMessage(error.message);
    }
  }
  async function deleteRecording(row) {
    try {
      await api(`/audio/${encodeURIComponent(row.id)}`, { method: "DELETE" });
      setRows((current) => current.filter((item) => item.id !== row.id));
      setClips((current) => current.filter((clip) => clip.id !== row.id));
      setEditing(null);
      setMessage(`${row.title} gelöscht.`);
    } catch (error) {
      setMessage(error.message);
    }
  }
  async function login(event) {
    event.preventDefault();
    try {
      await api("/login", json("POST", { password }));
      setPassword("");
      await loadCatalog();
    } catch (error) {
      setMessage(error.message);
    }
  }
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
    }, 5000);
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
        await uploadFile(file, "audio", {
          translation,
          collection:
            collection === "Alle Bücher" ? "Weitere Bücher" : collection,
        });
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
  function random(filtered, selectedTheme, selectedMinutes, selectedStyle = activeStyle) {
    try {
      // "Neu mischen" also avoids what is selected right now.
      const avoid = [...clips.map((clip) => clip.passage || clip.id), ...recentPsalms()];
      // Jesus and Natur take hand-picked passages, Ruhig reads whole Psalms.
      setClips(selectedStyle === "ruhig"
        ? choosePsalms(filtered, selectedTheme, selectedMinutes, Math.random, selectedStyle, avoid)
        : choosePassages(filtered, selectedTheme, selectedMinutes, Math.random, avoid));
      setMessage("");
    } catch (error) {
      setClips([]);
      setMessage(error.message);
    }
  }
  function pick(selectedTheme = theme, selectedMinutes = minutes, selectedStyle = activeStyle) {
    random(rows, selectedTheme, selectedMinutes, selectedStyle);
  }
  function choosePlatform(next) {
    const defaults = platformDefaults(next);
    setPlatform(next);
    setFormat(defaults.format);
    setMinutes(defaults.minutes);
    try { localStorage.setItem(PLATFORM_KEY, next); } catch {}
    pick(theme, defaults.minutes, effectiveStyle(next, style));
  }
  function chooseStyle(next) {
    setStyle(next);
    try { localStorage.setItem(STYLE_KEY, next); } catch {}
    // Ruhig reads whole Psalms, Jesus and Natur passages, so the selection is mixed again.
    pick(theme, minutes, effectiveStyle(platform, next));
  }
  async function saveEditorial() {
    try {
      const result = await api("/catalog/import", json("POST", editorialCatalog));
      setRows(await api("/catalog"));
      setMessage(`${result.updated} vorhandene HFA-Aufnahmen aktualisiert.`);
    } catch (error) { setMessage(error.message); }
  }
  async function media(file, setter) {
    if (!file) return;
    try {
      setMessage(`${file.name} wird hochgeladen …`);
      setter(await uploadFile(file, "media"));
      setMessage("");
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
        message: "Auftrag geht an GitHub …",
      });
      const result = await api(
        "/render",
        json("POST", {
          clips,
          style: activeStyle,
          ...(activeStyle === "ruhig"
            ? {
                background: background?.id,
                ...(!background && plan.length === clips.length ? { backgroundPlan: plan } : {}),
              }
            : activeStyle === "natur"
              ? { intro: intro?.id, hook: hook.trim() || undefined, rotation: rotationFor(activeStyle) }
              : { rotation: rotationFor(activeStyle) }),
          mode: activeStyle === "ruhig" ? mode : "still",
          music: music?.id,
          volume,
          format,
          resolution,
          relaxation: activeStyle === "ruhig",
          theme,
        }),
      );
      setJobId(result.id);
      try {
        const ids = clips.map((clip) => clip.passage || clip.id);
        localStorage.setItem(RECENT_KEY, JSON.stringify([...ids, ...recentPsalms().filter((id) => !ids.includes(id))].slice(0, RECENT_MAX)));
        if (activeStyle !== "ruhig")
          localStorage.setItem(`${ROTATION_KEY}-${activeStyle}`, String(rotationFor(activeStyle) + Math.ceil(total / SHOT_SECONDS) + 1));
      } catch {}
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
  if (needsLogin) {
    return (
      <div className="app">
        <header>
          <span className="brand">Psalmen Studio</span>
        </header>
        <form className="panel setup-notice" onSubmit={login}>
          <h2>Anmelden</h2>
          <label>
            Passwort
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="primary" disabled={!password}>
            Anmelden
          </button>
          {message && <p role="status">{message}</p>}
        </form>
      </div>
    );
  }
  if (serviceError) {
    return (
      <div className="app">
        <header>
          <span className="brand">Psalmen Studio</span>
        </header>
        <section className="panel setup-notice">
          <h2>Audiothek nicht erreichbar</h2>
          <p>{serviceError}</p>
          <button onClick={loadCatalog}>Erneut versuchen</button>
        </section>
      </div>
    );
  }
  return <MobileFlow {...{
    rows, setRows, visibleRows, clips, setClips, theme, setTheme, minutes, setMinutes, platform, choosePlatform,
    style: activeStyle, chooseStyle, hook, setHook, images, intro, chooseIntro, addIntro, introUpload, deleteIntro, pick, message, setMessage, background, setBackground, music, setMusic,
    mode, setMode, volume, setVolume, format, setFormat, resolution, setResolution,
    translation, setTranslation, collection, setCollection, editing, setEditing,
    busy, upload, media, random, render, job, importCatalog, saveEditorial, total,
    toggle, stock, plan, replan, tracks, chooseMusic, addMusic, musicUpload, deleteMusic, deleteRecording,
  }} />;
}
