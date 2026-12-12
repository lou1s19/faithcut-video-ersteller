import crypto from "node:crypto";

export const TRANSLATIONS = ["HFA", "Schlachter 2000"];
export const COLLECTIONS = ["Psalmen", "Neues Testament", "Weitere Bücher"];
export const AUDIO_TAG = "psalmen-audio";
export const MEDIA_TAG = "psalmen-media";
export const EXPORT_TAG = "psalmen-exports";
export const STOCK_TAG = "psalmen-stock";
export const STOCK_MANIFEST = "stock.json";
export const LIBRARY_ASSET = "library.json";
export const CHUNK_SIZE = 4_000_000;
export const MAX_VIDEO_SECONDS = 14_400;
export const STYLES = ["ruhig", "jesus", "natur"];
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g;
const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|flac)$/i;
const MEDIA_EXT = /\.(jpg|jpeg|png|webp|mp4|mov|webm|mp3|wav|m4a|ogg)$/i;

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function titleFromFilename(filename) {
  const match = /(?:PSA|Psalm)[_\s-]*0*(\d+)/i.exec(filename);
  if (match) return `Psalm ${Number(match[1])}`;
  return filename.replace(/\.[^.]+$/, "");
}

// Same formula as the former local server, so existing catalog ids stay valid.
export function recordingId(fileSha256, translation, collection) {
  return crypto
    .createHash("sha256")
    .update(fileSha256 + translation + collection)
    .digest("hex")
    .slice(0, 24);
}

export function extension(filename, pattern) {
  const match = pattern.exec(filename || "");
  if (!match) throw new HttpError(400, "Nicht unterstütztes Dateiformat.");
  return match[0].toLowerCase();
}

export const audioExtension = (filename) => extension(filename, AUDIO_EXT);
export const mediaExtension = (filename) => extension(filename, MEDIA_EXT);

export const isAudioName = (name) => /^[a-f0-9]{24}\.[a-z0-9]+$/.test(name);
export const isMediaName = (name) => /^[a-f0-9]{32}\.[a-z0-9]+$/.test(name);
export const isStockId = (id) => /^pb-(photo|video)-\d+$/.test(String(id));
export const isStockName = (name) => /^pb-(photo|video)-\d+(-thumb)?\.(jpg|mp4)$/.test(name);

export function mediaType(name) {
  if (/\.(mp3|wav|m4a|ogg|flac)$/i.test(name)) return "audio";
  if (/\.(mp4|mov|webm)$/i.test(name)) return "video";
  return "image";
}

export function addLibraryEntry(list, entry) {
  const rows = Array.isArray(list) ? list : [];
  if (rows.some((row) => row.id === entry.id)) return rows;
  return [...rows, entry];
}

export const sortLibrary = (list) =>
  [...(Array.isArray(list) ? list : [])].sort((a, b) =>
    String(b.uploadedAt).localeCompare(String(a.uploadedAt)),
  );

export const tagForName = (name) => {
  if (isAudioName(name)) return AUDIO_TAG;
  if (isMediaName(name)) return MEDIA_TAG;
  throw new HttpError(400, "Ungültiger Dateiname.");
};

export const partName = (name, index) =>
  `${name}.part${String(index).padStart(3, "0")}`;

export function partCount(size) {
  if (!Number.isInteger(size) || size <= 0 || size > 2_000_000_000)
    throw new HttpError(400, "Ungültige Dateigröße.");
  return Math.ceil(size / CHUNK_SIZE);
}

export const catalogAssetName = (now = Date.now()) => `catalog-${now}.json`;

export function newestCatalogAsset(assets) {
  return assets
    .filter((asset) => /^catalog-\d+\.json$/.test(asset.name))
    .sort((a, b) => Number(b.name.slice(8, -5)) - Number(a.name.slice(8, -5)))[0];
}

export const libraryAssetName = (now = Date.now()) => `library-${now}.json`;

const libraryVersion = (asset) => {
  const match = /^library-(\d+)\.json$/.exec(asset.name);
  if (match) return Number(match[1]);
  return asset.name === LIBRARY_ASSET ? 0 : null;
};

export const libraryAssets = (assets) =>
  assets
    .filter((asset) => libraryVersion(asset) != null)
    .sort((a, b) => libraryVersion(b) - libraryVersion(a));

export const libraryFromAssets = (assets) =>
  assets
    .filter((asset) => isMediaName(asset.name))
    .map((asset) => ({
      id: asset.name,
      name: asset.name,
      type: mediaType(asset.name),
      uploadedAt: asset.created_at,
    }));

export function findAudioAsset(assets, id) {
  return assets.find(
    (asset) => asset.name.startsWith(id + ".") && !asset.name.includes(".part"),
  );
}

export function validateVerses(verses, length) {
  let previousEnd = 0;
  let previousNumber = 0;
  for (const verse of verses) {
    const ok =
      Number.isInteger(verse.number) &&
      verse.number > previousNumber &&
      Number.isFinite(verse.start) &&
      Number.isFinite(verse.end) &&
      previousEnd <= verse.start &&
      verse.start < verse.end &&
      verse.end <= length + 0.01;
    if (!ok)
      throw new HttpError(
        400,
        "Versmarken müssen aufsteigend, überlappungsfrei und innerhalb der Aufnahme liegen.",
      );
    previousEnd = verse.end;
    previousNumber = verse.number;
  }
}

export function cleanMetadata(input, row) {
  const title = String(input?.title ?? "").trim();
  if (!title || title.length > 80)
    throw new HttpError(400, "Bitte einen Titel mit höchstens 80 Zeichen eingeben.");
  const translation = input.translation ?? row.translation;
  const collection = input.collection ?? row.collection;
  if (!TRANSLATIONS.includes(translation) || !COLLECTIONS.includes(collection))
    throw new HttpError(400, "Unbekannte Sammlung.");
  const themes = Array.isArray(input.themes)
    ? input.themes.map((t) => String(t).trim()).filter(Boolean)
    : [];
  if (themes.length > 20) throw new HttpError(400, "Höchstens 20 Themen.");
  const verses = Array.isArray(input.verses) ? input.verses : row.verses ?? [];
  if (verses.length > 200) throw new HttpError(400, "Höchstens 200 Versmarken.");
  const cleanVerses = verses.map((v) => ({
    number: Number(v.number),
    start: Number(v.start),
    end: Number(v.end),
  }));
  validateVerses(cleanVerses, row.duration);
  return {
    title,
    translation,
    collection,
    themes,
    approved: Boolean(input.approved),
    verses: cleanVerses,
  };
}

export function mergeImport(rows, entries) {
  if (!Array.isArray(entries) || entries.length > 10_000)
    throw new HttpError(400, "Ungültiger Katalog.");
  let updated = 0;
  const next = rows.map((row) => {
    const incoming = entries.find(
      (item) =>
        item?.filename === row.filename && item?.translation === row.translation,
    );
    if (!incoming) return row;
    updated++;
    return { ...row, ...cleanMetadata(incoming, row) };
  });
  return { rows: next, updated };
}

export function validateRender(request, rowsById) {
  const clips = request?.clips;
  if (!Array.isArray(clips) || !clips.length || clips.length > 150)
    throw new HttpError(400, "Bitte 1 bis 150 Abschnitte wählen.");
  const cleanClips = clips.map((clip) => {
    const row = rowsById.get(clip?.id);
    const start = Number(clip?.start);
    const end = Number(clip?.end);
    const label = String(clip?.label ?? "").trim().slice(0, 80);
    if (!row || !(start >= 0 && start < end && end <= row.duration + 0.01) || !label)
      throw new HttpError(400, "Ungültiger Audioausschnitt.");
    return { id: row.id, start, end, label };
  });
  const total = cleanClips.reduce((sum, c) => sum + c.end - c.start, 0);
  const style = request.style ?? "ruhig";
  if (!STYLES.includes(style)) throw new HttpError(400, "Unbekannter Videostil.");
  const styled = style !== "ruhig";
  const relaxation = !styled && request.relaxation === true;
  const gaps = Math.max(0, cleanClips.length - 1);
  const lead = style === "natur" ? 1 : 0;
  if (total + (relaxation ? 13 + gaps * 3 : styled ? lead + 0.8 + gaps : 0) > MAX_VIDEO_SECONDS)
    throw new HttpError(400, "Maximale Videolänge ist vier Stunden.");
  const mode = request.mode ?? "still";
  const format = request.format ?? "landscape";
  const resolution = String(request.resolution ?? "1080");
  const volume = Number(request.volume ?? 0.12);
  if (
    !["still", "motion", "video"].includes(mode) ||
    !["landscape", "portrait"].includes(format) ||
    !["720", "1080"].includes(resolution) ||
    !(volume >= 0 && volume <= 1)
  )
    throw new HttpError(400, "Bitte Eingaben prüfen.");
  if (styled && format !== "portrait")
    throw new HttpError(400, "Diesen Stil gibt es nur im Hochformat.");
  const natur = style === "natur";
  const intro = natur && request.intro != null ? request.intro : null;
  if (intro != null && !(isMediaName(intro) && /\.(jpe?g|png|webp)$/.test(intro)))
    throw new HttpError(400, "Das Intro muss ein hochgeladenes Bild sein.");
  const hook = !natur || request.hook == null
    ? ""
    : String(request.hook).replace(CONTROL_CHARS, " ").replace(/ {2,}/g, " ").trim();
  if ([...hook].length > 80) throw new HttpError(400, "Der Einstiegssatz darf höchstens 80 Zeichen haben.");
  // Where the shots continue in the fixed deck; the app counts it up per export.
  const rotation = styled && Number.isInteger(request.rotation) && request.rotation >= 0 && request.rotation <= 1e9
    ? request.rotation
    : null;
  for (const media of [request.background, request.music])
    if (media != null && !isMediaName(media))
      throw new HttpError(400, "Ungültige Mediendatei.");
  const plan = request.backgroundPlan;
  if (plan != null && (!Array.isArray(plan) || plan.length !== cleanClips.length || !plan.every(isStockId)))
    throw new HttpError(400, "Ungültiger Bildplan.");
  const channel =
    request.channel == null
      ? null
      : String(request.channel).replace(CONTROL_CHARS, " ").replace(/ {2,}/g, " ").trim();
  if (channel != null && channel.length > 40)
    throw new HttpError(400, "Der Kanalname darf höchstens 40 Zeichen haben.");
  const theme = request.theme == null ? null : String(request.theme).trim();
  if (theme != null && !/^[\p{L} ]{1,24}$/u.test(theme))
    throw new HttpError(400, "Ungültiges Thema.");
  if (request.background) {
    const isVideo = /\.(mp4|mov|webm)$/.test(request.background);
    if ((mode === "video") !== isVideo)
      throw new HttpError(400, "Bitte ein passendes Bild oder Video zum Hintergrundmodus wählen.");
  }
  return {
    clips: cleanClips,
    style,
    intro,
    hook: hook || null,
    rotation,
    background: styled ? null : request.background || null,
    music: request.music || null,
    mode,
    format,
    resolution,
    volume,
    relaxation,
    backgroundPlan: styled ? null : plan ?? null,
    channel: channel || null,
    theme: theme || null,
    translations: Object.fromEntries(
      cleanClips.map((c) => [c.id, rowsById.get(c.id).translation]),
    ),
  };
}

export const runTitle = (job) => `Psalmen-Video ${job}`;

const FAILED = new Set(["failure", "cancelled", "timed_out", "startup_failure"]);
const UPLOAD_STEP = "Video hochladen";
const WAIT_STEP = "Teile abwarten";

const stepShare = (job) => {
  if (job.status === "completed") return 1;
  const steps = job.steps || [];
  if (job.status !== "in_progress" || !steps.length) return 0;
  return steps.filter((s) => s.status === "completed").length / steps.length;
};

const failure = (url) => ({
  status: "error",
  progress: 100,
  message: "Export fehlgeschlagen. Details stehen im GitHub-Protokoll.",
  log: url,
});

// Single-job runs from before the fan-out still report by step until they are gone.
function legacyStatus(run, steps) {
  const done = steps.filter((s) => s.status === "completed").length;
  const current = steps.find((s) => s.status === "in_progress");
  return {
    status: "running",
    progress: Math.max(steps.length ? Math.round((95 * done) / steps.length) : 5, 5),
    message: `GitHub erstellt das Video${current ? ` (${current.name})` : ""} …`,
  };
}

// jobs: GitHub jobs of the run. Workflow job names: "Planen", "Teil <n>", "Fertigstellen" (and "Ton"
// in runs from before the sound moved into "Fertigstellen").
export function jobStatus(run, jobs = []) {
  if (!run)
    return { status: "running", progress: 2, message: "Wartet auf GitHub …" };
  if (run.status === "completed" && run.conclusion === "success")
    return { status: "done", progress: 100, message: "Dein Video ist fertig." };
  // Uploaded means downloadable, even if the cleanup step after it fails or is still running.
  const last = jobs.find((job) => job.name === "Fertigstellen");
  const upload = last?.steps?.find((step) => step.name === UPLOAD_STEP);
  if (upload?.conclusion === "success")
    return { status: "done", progress: 100, message: "Dein Video ist fertig." };
  if (run.status === "completed") return failure(run.html_url);
  if (run.status === "queued")
    return { status: "running", progress: 5, message: "In der Warteschlange bei GitHub …" };
  const broken = jobs.find((job) => FAILED.has(job.conclusion));
  if (broken) return failure(broken.html_url || run.html_url);

  const parts = jobs.filter((job) => /^Teil \d+$/.test(job.name));
  const sound = jobs.find((job) => job.name === "Ton");
  const plan = jobs.find((job) => job.name === "Planen");
  if (!plan && !parts.length && !last)
    return legacyStatus(run, jobs.flatMap((job) => job.steps || []));
  // "Fertigstellen" starts next to the parts and mixes the sound while they render; it only
  // assembles once every part is done, so only its steps after the waiting step count here.
  const partsDone = parts.length > 0 && parts.every((job) => job.status === "completed");
  if (last && last.status === "in_progress" && (partsDone || !last.steps?.some((s) => s.name === WAIT_STEP))) {
    const steps = last.steps || [];
    const wait = steps.findIndex((step) => step.name === WAIT_STEP);
    const after = { status: "in_progress", steps: wait >= 0 ? steps.slice(wait + 1) : steps };
    return {
      status: "running",
      progress: 85 + Math.round(14 * stepShare(after)),
      message: "GitHub setzt das Video zusammen …",
    };
  }
  if (!parts.length)
    return { status: "running", progress: 5, message: "GitHub plant das Video …" };
  const units = sound ? [...parts, sound] : parts;
  const share = units.reduce((sum, job) => sum + stepShare(job), 0) / units.length;
  const finished = parts.filter((job) => job.status === "completed").length;
  return {
    status: "running",
    progress: 10 + Math.round(75 * share),
    message: `GitHub erstellt das Video, ${finished} von ${parts.length} Teilen fertig …`,
  };
}

export function isExportFor(name, job) {
  return name === `${job}.mp4` || name.endsWith(`-${job.slice(0, 8)}.mp4`);
}

