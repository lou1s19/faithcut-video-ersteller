import { execFile as execFileCb, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFile = promisify(execFileCb);

export const TIKTOK_TAG = "psalmen-tiktok";
export const MANIFEST = "tiktok.json";
export const MIN_CLIP_SECONDS = 3;
export const MAX_CLIP_SECONDS = 20;
export const VIDEO_SIZE = 1080;
export const PORTRAIT = { width: 1080, height: 1920 };
export const FIGURE_MAX_HEIGHT = 1400;
export const THUMB_WIDTH = 240;
const CONCURRENCY = 3;

export const CATEGORIES = [
  { key: "videos", folder: "Stock Videos", prefix: "tv", extensions: [".mp4", ".mov", ".m4v"] },
  { key: "jesus", folder: "Jesus Bilder", prefix: "tj", extensions: [".jpg", ".jpeg", ".png", ".heic", ".webp"] },
  { key: "figures", folder: "Hintergrund Personen", prefix: "tp", extensions: [".png", ".webp", ".heic", ".jpg", ".jpeg"] },
];

export const contentHash = (buffer) => createHash("sha1").update(buffer).digest("hex").slice(0, 12);

export function assetNames(prefix, hash) {
  const id = `${prefix}-${hash}`;
  const ext = prefix === "tp" ? "png" : prefix === "tv" ? "mp4" : "jpg";
  return { id, file: `${id}.${ext}`, thumb: prefix === "tp" ? null : `${id}-thumb.jpg` };
}

export const hasExtension = (name, extensions) =>
  !name.startsWith(".") && extensions.includes(path.extname(name).toLowerCase());

export const isUsableClip = (duration) => Number.isFinite(duration) && duration >= MIN_CLIP_SECONDS;

export const clipLength = (duration) => Math.min(duration, MAX_CLIP_SECONDS);

// Coarse quantization so re-encoded copies of the same picture still collide.
export const signatureOf = (pixels) => contentHash(Buffer.from(pixels.map((value) => value >> 3)));

export function emptyManifest() {
  return { version: 1, updated: null, videos: [], jesus: [], figures: [] };
}

export function mergeManifest(existing, additions, updated = new Date().toISOString()) {
  const base = existing?.version === 1 ? existing : emptyManifest();
  const result = { version: 1, updated };
  for (const key of ["videos", "jesus", "figures"]) {
    const byId = new Map();
    for (const entry of [...(base[key] || []), ...(additions[key] || [])]) {
      if (entry?.id) byId.set(entry.id, { ...byId.get(entry.id), ...entry });
    }
    result[key] = [...byId.values()];
  }
  return result;
}

export function pendingAssets(entry, releaseNames) {
  return [entry.file, entry.thumb].filter((name) => name && !releaseNames.has(name));
}

export function parseArgs(argv) {
  const dryRun = argv.includes("--dry-run");
  const source = argv.find((arg) => !arg.startsWith("--"));
  return { source, dryRun };
}

const gh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const run = (cmd, args) => execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, encoding: "buffer" });

async function probe(file) {
  const { stdout } = await execFile("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  const info = JSON.parse(stdout);
  const video = info.streams.find((s) => s.codec_type === "video");
  return { duration: Number(info.format?.duration), pixFmt: video?.pix_fmt || "" };
}

async function tinyPixels(file, seek) {
  const args = ["-v", "error", ...(seek ? ["-ss", String(seek)] : []), "-i", file, "-frames:v", "1",
    "-vf", "scale=16:16:flags=area,format=gray", "-f", "rawvideo", "-"];
  const { stdout } = await run("ffmpeg", args);
  return [...stdout];
}

export const pixFmtHasAlpha = (pixFmt) => /^(rgba|bgra|argb|abgr|ya|yuva|gbrap|rgba64|pal8)/.test(String(pixFmt));

async function hasTransparency(file) {
  if (!pixFmtHasAlpha((await probe(file)).pixFmt)) return false;
  const { stderr } = await run("ffmpeg", ["-v", "info", "-i", file, "-frames:v", "1",
    "-vf", "alphaextract,signalstats,metadata=print:key=lavfi.signalstats.YMIN", "-f", "null", "-"]);
  const match = String(stderr).match(/YMIN=(\d+)/);
  return match ? Number(match[1]) < 255 : false;
}

const ffmpeg = (args) => run("ffmpeg", ["-v", "error", "-y", ...args]);

async function renderVideo(src, out, thumb, duration) {
  const length = clipLength(duration).toFixed(3);
  await ffmpeg(["-i", src, "-t", length, "-an",
    "-vf", `crop='min(iw,ih)':'min(iw,ih)',scale=${VIDEO_SIZE}:${VIDEO_SIZE}:flags=lanczos,setsar=1,fps=25,format=yuv420p`,
    "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-movflags", "+faststart", out]);
  await ffmpeg(["-ss", String(Math.min(1, duration / 2)), "-i", out, "-frames:v", "1",
    "-vf", `scale=${THUMB_WIDTH}:-2:flags=lanczos`, "-q:v", "3", thumb]);
}

async function renderPortrait(src, out, thumb, workDir) {
  const decoded = path.join(workDir, `${path.basename(out)}.src.jpg`);
  await execFile("sips", ["-s", "format", "jpeg", src, "--out", decoded]);
  const { width, height } = PORTRAIT;
  await ffmpeg(["-i", decoded, "-frames:v", "1", "-filter_complex",
    `[0:v]split[a][b];` +
    `[a]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},gblur=sigma=40,eq=brightness=-0.15[bg];` +
    `[b]scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos[fg];` +
    `[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuvj420p`, "-q:v", "3", out]);
  await ffmpeg(["-i", out, "-frames:v", "1", "-vf", `scale=${THUMB_WIDTH}:-2:flags=lanczos`, "-q:v", "3", thumb]);
  await rm(decoded, { force: true });
}

async function renderFigure(src, out) {
  await ffmpeg(["-i", src, "-frames:v", "1",
    "-vf", `scale=-1:'min(ih,${FIGURE_MAX_HEIGHT})':flags=lanczos,format=rgba`, out]);
}

async function listSources(source, category) {
  const dir = path.join(source, category.folder);
  const names = await readdir(dir).catch(() => []);
  return names.filter((name) => hasExtension(name, category.extensions)).sort().map((name) => path.join(dir, name));
}

async function pool(items, worker) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  }));
}

function ensureRelease() {
  try {
    gh(["release", "view", TIKTOK_TAG, "--json", "tagName"]);
  } catch {
    gh(["release", "create", TIKTOK_TAG, "--prerelease", "--latest=false", "--title", TIKTOK_TAG,
      "--notes", "Normalisierte TikTok-Medien (Videos, Jesus-Bilder, Figuren) für das Psalmen-Studio. Nicht löschen."]);
  }
}

function releaseAssetNames() {
  try {
    return new Set(gh(["release", "view", TIKTOK_TAG, "--json", "assets", "--jq", ".assets[].name"]).split("\n").filter(Boolean));
  } catch {
    return new Set();
  }
}

async function readExistingManifest(dir, names) {
  if (!names.has(MANIFEST)) return emptyManifest();
  gh(["release", "download", TIKTOK_TAG, "-p", MANIFEST, "-D", dir, "--clobber"]);
  return JSON.parse(await readFile(path.join(dir, MANIFEST), "utf8"));
}

async function main() {
  const { source, dryRun } = parseArgs(process.argv.slice(2));
  if (!source) {
    console.error('Aufruf: node scripts/tiktok-assets.mjs "<ordner mit Stock Videos, Jesus Bilder, Hintergrund Personen>" [--dry-run]');
    process.exit(1);
  }
  const dir = await mkdtemp(path.join(tmpdir(), "psalmen-tiktok-"));
  const report = { uploaded: 0, kept: 0, duplicates: [], short: [], noAlpha: [], failed: [], bytes: 0 };
  try {
    if (!dryRun) ensureRelease();
    const names = releaseAssetNames();
    const existing = await readExistingManifest(dir, names);
    const known = new Map(["videos", "jesus", "figures"].flatMap((key) => (existing[key] || []).map((e) => [e.id, e])));
    const additions = { videos: [], jesus: [], figures: [] };

    for (const category of CATEGORIES) {
      const seenHashes = new Set();
      const seenSignatures = new Map();
      const jobs = [];
      for (const src of await listSources(source, category)) {
        const label = `${category.folder}/${path.basename(src)}`;
        try {
          const hash = contentHash(await readFile(src));
          const isVideo = category.key === "videos";
          const meta = isVideo ? await probe(src) : null;
          const signature = signatureOf(await tinyPixels(src, isVideo ? Math.min(1, (meta.duration || 0) / 2) : 0));
          if (seenHashes.has(hash) || seenSignatures.has(signature)) {
            report.duplicates.push(`${label} = ${seenSignatures.get(signature) || "gleicher Inhalt"}`);
            continue;
          }
          seenHashes.add(hash);
          seenSignatures.set(signature, label);
          if (isVideo && !isUsableClip(meta.duration)) {
            report.short.push(`${label} (${meta.duration} s)`);
            continue;
          }
          if (category.key === "figures" && !(await hasTransparency(src))) {
            report.noAlpha.push(label);
            continue;
          }
          jobs.push({ src, label, hash, meta });
        } catch (error) {
          report.failed.push(`${label}: ${error.message.split("\n")[0]}`);
        }
      }

      await pool(jobs, async ({ src, label, hash, meta }) => {
        const names_ = assetNames(category.prefix, hash);
        const prior = known.get(names_.id);
        if (prior && pendingAssets(names_, names).length === 0) {
          additions[category.key].push(prior);
          report.kept++;
          return;
        }
        if (dryRun) {
          console.log(`[dry-run] ${label} -> ${names_.file}`);
          return;
        }
        const out = path.join(dir, names_.file);
        const thumb = names_.thumb ? path.join(dir, names_.thumb) : null;
        try {
          let entry;
          if (category.key === "videos") {
            await renderVideo(src, out, thumb, meta.duration);
            const length = (await probe(out)).duration;
            entry = { ...names_, duration: Math.round(length * 100) / 100, width: VIDEO_SIZE, height: VIDEO_SIZE };
          } else if (category.key === "jesus") {
            await renderPortrait(src, out, thumb, dir);
            entry = names_;
          } else {
            await renderFigure(src, out);
            entry = { id: names_.id, file: names_.file };
          }
          const files = [out, thumb].filter(Boolean);
          for (const file of files) report.bytes += (await stat(file)).size;
          gh(["release", "upload", TIKTOK_TAG, ...files, "--clobber"]);
          additions[category.key].push(entry);
          report.uploaded++;
          console.log(`hochgeladen: ${label} -> ${names_.file}`);
        } catch (error) {
          report.failed.push(`${label}: ${String(error.stderr || error.message).trim().split("\n")[0]}`);
        } finally {
          await rm(out, { force: true });
          if (thumb) await rm(thumb, { force: true });
        }
      });
    }

    const manifest = mergeManifest(emptyManifest(), additions);
    console.log(`Videos ${manifest.videos.length}, Jesus ${manifest.jesus.length}, Figuren ${manifest.figures.length}`);
    console.log(`neu hochgeladen ${report.uploaded}, schon vorhanden ${report.kept}, ${(report.bytes / 1e6).toFixed(1)} MB`);
    for (const [title, list] of [["Duplikate", report.duplicates], ["zu kurz", report.short],
      ["ohne Transparenz", report.noAlpha], ["Fehler", report.failed]]) {
      if (list.length) console.log(`${title} (${list.length}):\n  ${list.join("\n  ")}`);
    }
    if (dryRun) return;
    const manifestPath = path.join(dir, MANIFEST);
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
    gh(["release", "upload", TIKTOK_TAG, manifestPath, "--clobber"]);
    console.log(`${MANIFEST} gespeichert.`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
